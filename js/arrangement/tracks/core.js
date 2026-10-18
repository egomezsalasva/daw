export const Tracks = {
  ids: ["1", "2"],
  nextId: 3,
  nextClip: 1,
  activeId: "1",
  listWidth: 180,
  heights: { 1: 80, 2: 80 },
  muted: {},
  /** Volume in dB per track id (0 = unity). */
  volumeDb: { 1: 0, 2: 0 },
  /** Per-track input: "sampler" | "audio" (mic/line). */
  inputMode: { 1: "sampler", 2: "sampler" },
  /** Per-track insert FX chain. */
  fxChains: { 1: [], 2: [] },
  trackGains: {},
  /** Active FX graphs during playback (for dispose). */
  trackFxGraphs: {},
  /** FX rack panel opened via track FX button (sampler or audio). */
  fxPanelOpen: false,
  clips: { 1: [], 2: [] },
  recording: false,
  /** Snap clip/playhead moves to the arrangement grid. */
  snapEnabled: false,
  /** Grid step in beats (default 1/2 beat). */
  snapGrid: 0.5,
  /** Waiting for metronome count-in before capture/key drops. */
  pendingCapture: false,
  /** When true, each key drops a full-sample clip; otherwise bus capture. */
  keyRecordMode: false,
  recordStartBeat: 0,
  recordStartTime: 0,
  /** performance.now() when the sampler key/MIDI that may punch the clip was pressed. */
  recordHitKeyAt: null,
  recordFirstHitBeat: null,
  recordFirstHitTime: null,
  pcmChunks: [],
  captureNode: null,
  captureMute: null,
  /** MediaStream for mic/line audio recording. */
  inputStream: null,
  inputSource: null,
  playSources: [],
  selected: null,
  /** Clip ids multi-selected on the same track as `selected`. */
  selectedClipIds: [],
  /** Anchor clip id for Shift range-select on a track. */
  selectionAnchorId: null,
  clipMenu: null,
  clipMenuBound: false,
  clipDrag: null,
  transientDrag: null,
};
