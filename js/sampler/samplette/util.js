import { Samplette } from "./core.js";

export function selectedOptions(select) {
  if (!select) {
    return [];
  }
  return [...select.selectedOptions]
    .map((option) => option.value)
    .filter(Boolean);
}

export function selectedChecks(list) {
  if (!list) {
    return [];
  }
  return [...list.querySelectorAll('input[type="checkbox"]:checked')]
    .map((input) => input.value)
    .filter(Boolean);
}

export function fillSelect(
  select,
  values,
  { valueKey = null, labelKey = null } = {}
) {
  if (!select) {
    return;
  }
  const previous = new Set(selectedOptions(select));
  select.innerHTML = "";
  for (const entry of values) {
    const option = document.createElement("option");
    if (valueKey) {
      option.value = entry[valueKey];
      option.textContent = entry[labelKey] || entry[valueKey];
    } else {
      option.value = entry;
      option.textContent = entry;
    }
    if (previous.has(option.value)) {
      option.selected = true;
    }
    select.appendChild(option);
  }
}

export function fillCheckList(list, values, onChange) {
  if (!list) {
    return;
  }
  const previous = new Set(selectedChecks(list));
  list.innerHTML = "";
  for (const entry of values) {
    const value =
      entry && typeof entry === "object"
        ? String(entry.id ?? entry.value ?? "")
        : String(entry);
    const labelText =
      entry && typeof entry === "object"
        ? String(entry.label ?? entry.id ?? entry.value ?? "")
        : String(entry);
    if (!value) {
      continue;
    }
    const label = document.createElement("label");
    label.className = "samplette-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = previous.has(value);
    input.addEventListener("change", () => {
      onChange?.();
      Samplette.syncUi?.();
    });
    const text = document.createElement("span");
    text.textContent = labelText;
    label.append(input, text);
    list.appendChild(label);
  }
}

export function parseOptionalNumber(input) {
  if (!input || input.value.trim() === "") {
    return null;
  }
  const value = Number(input.value);
  return Number.isFinite(value) ? value : null;
}

const SAMPLETTE_NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

const SAMPLETTE_NOTE_TO_PC = {
  c: 0,
  "c#": 1,
  db: 1,
  d: 2,
  "d#": 3,
  eb: 3,
  e: 4,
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
};

export function parseSampletteKey(text) {
  if (text == null || text === "") {
    return null;
  }
  const idMatch = String(text).match(/^(\d+)-(0|1)$/);
  if (idMatch) {
    return { pc: Number(idMatch[1]) % 12, major: idMatch[2] === "1" };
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
  const pc = SAMPLETTE_NOTE_TO_PC[match[1]];
  if (pc == null) {
    return null;
  }
  return { pc, major: match[2].startsWith("maj") };
}

export function formatSampletteKey(key) {
  if (!key) {
    return null;
  }
  return `${SAMPLETTE_NOTE_NAMES[((key.pc % 12) + 12) % 12]} ${
    key.major ? "Major" : "Minor"
  }`;
}
