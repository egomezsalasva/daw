function hasFilters(filters) {
  if (!filters || typeof filters !== "object") {
    return false;
  }
  const lists = ["genres", "styles", "countries", "keys", "keywords"];
  if (lists.some((key) => Array.isArray(filters[key]) && filters[key].length)) {
    return true;
  }
  for (const key of [
    "min-bpm",
    "max-bpm",
    "min-views",
    "max-views",
    "min-year",
    "max-year",
  ]) {
    if (filters[key] != null && filters[key] !== "") {
      return true;
    }
  }
  if (filters["match-key"] && Number(filters["match-bpm"]) > 0) {
    return true;
  }
  return Boolean(filters.topic);
}

const KEY_NOTE_TO_PC = {
  c: 0,
  "c#": 1,
  db: 1,
  d: 2,
  "d#": 3,
  eb: 3,
  e: 4,
  fb: 4,
  f: 5,
  "f#": 6,
  gb: 6,
  g: 7,
  "g#": 8,
  ab: 8,
  a: 9,
  "a#": 10,
  bb: 10,
  b: 11,
  cb: 11,
};

function parseKeyId(id) {
  const match = String(id || "").match(/^(\d+)-(0|1)$/);
  if (!match) {
    return null;
  }
  return { pc: Number(match[1]) % 12, major: match[2] === "1" };
}

function keyToId(key) {
  if (!key) {
    return null;
  }
  return `${((key.pc % 12) + 12) % 12}-${key.major ? 1 : 0}`;
}

function parseKeyLabel(text) {
  if (text == null || text === "") {
    return null;
  }
  if (typeof text === "object" && text.pc != null) {
    return text;
  }
  const fromId = parseKeyId(text);
  if (fromId) {
    return fromId;
  }
  const normalized = String(text)
    .trim()
    .toLowerCase()
    .replace(/♯/g, "#")
    .replace(/♭/g, "b")
    .replace(/\s+/g, " ");
  const match = normalized.match(/^([a-g](?:#|b)?)\s*(major|minor|maj|min)$/);
  if (!match) {
    return null;
  }
  const pc = KEY_NOTE_TO_PC[match[1]];
  if (pc == null) {
    return null;
  }
  const major = match[2].startsWith("maj");
  return { pc, major };
}

function transposeKey(key, semitones) {
  if (!key) {
    return null;
  }
  return {
    pc: (((key.pc + Math.round(semitones)) % 12) + 12) % 12,
    major: key.major,
  };
}

function matchesKeyAtTempo(sample, match) {
  if (!match?.targetKeyId || !(match.targetBpm > 0)) {
    return false;
  }
  const sampleKey = parseKeyLabel(sample?.key);
  const sampleBpm = Number(sample?.tempo);
  if (!sampleKey || !(sampleBpm > 0)) {
    return false;
  }
  const shift = Math.round(12 * Math.log2(match.targetBpm / sampleBpm));
  // Ignore extreme rate jumps (more than 7 semitones ≈ far from target tempo).
  if (Math.abs(shift) > 7) {
    return false;
  }
  return keyToId(transposeKey(sampleKey, shift)) === match.targetKeyId;
}

/**
 * Match filter: for target key K @ BPM Bt, each semitone shift s maps to a
 * source track that is transpose(K, -s) at ≈ Bt / 2^(s/12). Query those
 * calculated pairs (plus any other non-key/BPM filters).
 */
function prepareKeyAtTempoMatch(filters) {
  const targetKeyId = String(filters?.["match-key"] || "");
  const targetBpm = Number(filters?.["match-bpm"]);
  const target = parseKeyId(targetKeyId);
  if (!target || !(targetBpm > 0)) {
    return { filters, match: null, candidates: [] };
  }

  const candidates = [];
  for (let shift = -7; shift <= 7; shift += 1) {
    const sourceKey = transposeKey(target, -shift);
    const idealBpm = targetBpm / 2 ** (shift / 12);
    candidates.push({
      keyId: keyToId(sourceKey),
      "min-bpm": Math.max(40, Math.floor(idealBpm - 3)),
      "max-bpm": Math.min(240, Math.ceil(idealBpm + 3)),
      shift,
    });
  }

  // Key/BPM come from each candidate; keep genre/style/country/year/views.
  const baseFilters = {
    ...filters,
    keys: [],
    "min-bpm": null,
    "max-bpm": null,
    "exclude-key": false,
  };

  return {
    filters: baseFilters,
    match: {
      targetKeyId: keyToId(target),
      targetBpm,
    },
    candidates,
  };
}

function shuffleInPlace(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function buildGetSamplePayload(
  filters,
  exclude = [],
  previousIds = [],
  options = {}
) {
  const filtered = hasFilters(filters);
  const excludeIds = exclude
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id));
  const prevIds = previousIds
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id));
  const count = Number(options.count);
  const payload = {
    "include-previously-seen": false,
    exclude: excludeIds.slice(0, 10000),
    "previous-ids": prevIds.slice(0, 10000),
    kind: filtered ? "filter" : "random",
    count: Number.isFinite(count) && count > 0 ? count : filtered ? 10 : 1,
    "repeat-between-sessions": false,
  };
  if (!filtered) {
    payload.id = null;
  }
  if (filtered) {
    payload.filters = {
      genres: [...(filters.genres || [])],
      styles: [...(filters.styles || [])],
      countries: [...(filters.countries || [])],
      keys: [...(filters.keys || [])],
      "min-bpm": filters["min-bpm"] ?? null,
      "max-bpm": filters["max-bpm"] ?? null,
      "min-views": filters["min-views"] ?? null,
      "max-views": filters["max-views"] ?? null,
      "min-year": filters["min-year"] ?? null,
      "max-year": filters["max-year"] ?? null,
      "strict-genre": Boolean(filters["strict-genre"]),
      "exclude-genre": Boolean(filters["exclude-genre"]),
      "strict-style": Boolean(filters["strict-style"]),
      "exclude-style": Boolean(filters["exclude-style"]),
      "strict-keywords": Boolean(filters["strict-keywords"]),
      "exclude-keywords": Boolean(filters["exclude-keywords"]),
      "exclude-country": Boolean(filters["exclude-country"]),
      "exclude-key": Boolean(filters["exclude-key"]),
      topic: Boolean(filters.topic),
      keywords: [...(filters.keywords || [])],
    };
  }
  return payload;
}

module.exports = {
  hasFilters,
  matchesKeyAtTempo,
  prepareKeyAtTempoMatch,
  shuffleInPlace,
  buildGetSamplePayload,
};
