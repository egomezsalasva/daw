export const ROOT = null;

/** Mouse/keyboard modifiers for Audio panel selection. */
export function pointerModifiers(event) {
  return {
    shiftKey: Boolean(event.shiftKey),
    altKey: Boolean(event.altKey),
    // Browser ⌘ / Windows-key flag.
    cmdKey: Boolean(event["meta" + "Key"]),
    ctrlKey: Boolean(event.ctrlKey),
  };
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatMetaValue(value) {
  if (value == null || value === "") {
    return "";
  }
  if (Array.isArray(value)) {
    return value.filter(Boolean).join(", ");
  }
  return String(value);
}

export function formatRecordedAt(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) {
    return "";
  }
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/** Keep only useful, serializable sample recording meta fields. */
export function normalizeSampleRecordingMeta(input) {
  if (!input || typeof input !== "object") {
    return null;
  }
  const text = (value) => {
    if (value == null || value === "") {
      return undefined;
    }
    if (Array.isArray(value)) {
      const joined = value.filter(Boolean).map(String).join(", ");
      return joined || undefined;
    }
    return String(value);
  };
  const meta = {
    title: text(input.title),
    artist: text(input.artist),
    release: text(input.release),
    year: text(input.year),
    key: text(input.key),
    bpm: (() => {
      const raw =
        input.bpm != null && input.bpm !== ""
          ? input.bpm
          : input.tempo != null && input.tempo !== ""
            ? input.tempo
            : null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    })(),
    genres: text(input.genres),
    styles: text(input.styles),
    country: text(input.country),
    label: text(input.label ?? input.labels),
    channel: text(input.channel),
    cover: text(input.cover ?? input.coverImage ?? input.thumb),
    source: text(input.source),
    youtubeId: text(input.youtubeId),
    discogsUri: text(input.discogsUri),
    sampletteId: text(
      input.sampletteId ??
        (input.source === "samplette" || input.youtubeId ? input.id : null)
    ),
    duration:
      input.duration != null && Number.isFinite(Number(input.duration))
        ? Number(input.duration)
        : undefined,
    url: text(input.url),
  };
  const cleaned = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value !== undefined && value !== null && value !== "") {
      cleaned[key] = value;
    }
  }
  return Object.keys(cleaned).length ? cleaned : null;
}

export const FOLDER_ICON =
  '<svg class="audio-row-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.2 1.5H14.5v8H1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
export const AUDIO_ICON =
  '<svg class="audio-row-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8.5h1.5l1.5-3 2 6 2-8 1.5 5H14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const BIN_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';

export function rowIcon(html) {
  const wrap = document.createElement("span");
  wrap.className = "audio-row-icon-wrap";
  wrap.innerHTML = html;
  return wrap;
}

export function binButton({ className, label, onClick }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = BIN_ICON;
  button.addEventListener("click", onClick);
  return button;
}
