let fxUid = 1;

export const NOTE_NAMES = [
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

export const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const FX_TYPES = [
  { type: "filter", label: "Filter" },
  { type: "compressor", label: "Comp" },
  { type: "reverb", label: "Reverb" },
  { type: "distortion", label: "Distort" },
  { type: "autotune", label: "Autotune" },
];

export function nextFxId() {
  const id = `fx-${fxUid}`;
  fxUid += 1;
  return id;
}

export function defaultParams(type) {
  if (type === "filter") {
    return { low: 20, high: 20000 };
  }
  if (type === "compressor") {
    return { threshold: -24, ratio: 4, attack: 0.01, release: 0.2 };
  }
  if (type === "reverb") {
    return { mix: 0.25 };
  }
  if (type === "autotune") {
    return { key: 0, scale: "major", speed: 0.85, amount: 1 };
  }
  if (type === "distortion") {
    return { drive: 0.45, tone: 4200, mix: 0.7 };
  }
  return {};
}
