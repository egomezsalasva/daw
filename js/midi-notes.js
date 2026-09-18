const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

/** MIDI note number → label (60 = C4). */
export function midiNoteName(note) {
  const n = Math.max(0, Math.min(127, Number(note) || 0));
  return `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
}
