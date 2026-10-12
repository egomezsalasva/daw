export const Samplette = {
  sample: null,
  playing: false,
  recording: false,
  loading: false,
  fetching: false,
  endingRecord: false,
  /** 0–1 byte download progress. 1 = file fully downloaded + attached. */
  downloadRatio: 1,
  /** @type {AbortController | null} */
  downloadAbort: null,
  downloadToken: 0,
  /** Scrub time captured at Fetch (or updated while waiting). */
  playFromAt: 0,
  /** User hit Play while fetch still running / wants continue across chunks. */
  pendingPlay: false,
  /** Bytes in the blob currently on <audio> (playable while fetching). */
  attachedBytes: 0,
  /** Content-Length / estimated total for the in-flight download. */
  downloadTotalBytes: 0,
  /** Newest download snapshot (for grow-when-paused). */
  latestPartial: null,
  attachLock: false,
  /** @type {null | "preview" | "loaded"} */
  audioMode: null,
  streamUrl: null,
  blobUrl: null,
  scrubbing: false,
  filtersOpen: false,
  filterCategory: "genre",
  /** Skip history DOM rebuild when unchanged (syncUi hits this often). */
  historyFingerprint: "",
  /** @type {HTMLElement | null} */
  historyMarqueeItem: null,
  /** @type {{ wrap: HTMLElement, text: HTMLElement, anim: Animation | null }[]} */
  historyMarqueeRows: [],
  recorder: null,
  chunks: [],
  recordStartedAt: 0,
  recordTimer: null,
  /** Song meta captured when recording starts */
  pendingTakeMeta: null,
  waveRaf: null,
  transportRaf: null,
  recentIds: [],
  history: [],
  lovs: null,
  recordStartAt: 0,
  ytCurrentTime: 0,
  ytDuration: 0,
  ytPendingGetter: null,
  ytOrigin: "https://www.youtube-nocookie.com",
  ytTimePoll: null,
  /** While recording, keep playback at original tempo. */
  auditionRatePaused: false,
  /** User toggled Match BPM audition on the controls button. */
  auditionMatchOn: false,
};
