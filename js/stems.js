import { encodeWav } from "./audio.js";
import { Library } from "./library.js";
import { Sampler } from "./sampler/core.js";

const STEM_ORDER = ["drums", "bass", "other", "vocals"];
const STEM_LABELS = {
  drums: "drums",
  bass: "bass",
  other: "other",
  vocals: "vocals",
};

const splitModal = document.getElementById("stemSplitModal");
const splitMessage = document.getElementById("stemSplitMessage");
const splitDetail = document.getElementById("stemSplitDetail");
const splitBar = document.getElementById("stemSplitBar");

let splitting = false;

function setProgress({ message, detail, ratio }) {
  if (message) {
    splitMessage.textContent = message;
  }
  if (detail != null) {
    splitDetail.textContent = detail;
  }
  if (Number.isFinite(ratio)) {
    splitBar.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  }
}

function openProgress() {
  setProgress({
    message: "Splitting stems…",
    detail: "Starting",
    ratio: 0,
  });
  if (!splitModal.open) {
    splitModal.showModal();
  }
}

function closeProgress() {
  if (splitModal.open) {
    splitModal.close();
  }
}

async function placeStems(stems, source) {
  const sourceName = source?.name || "Take";
  const parentId = source?.folderId ?? null;
  const folder = Library.addFolder({
    name: `${sourceName} - split`,
    parentId,
  });
  if (!folder) {
    return;
  }

  let focusId = null;
  for (const name of STEM_ORDER) {
    const wav = stems[name];
    if (!wav) {
      continue;
    }
    const bytes = wav.buffer.slice(
      wav.byteOffset,
      wav.byteOffset + wav.byteLength
    );
    const buffer = await Sampler.context().decodeAudioData(bytes);
    const label = STEM_LABELS[name] || name;
    const item = Library.add({
      buffer,
      name: `${sourceName} - sp - ${label}`,
      peaks: null,
      duration: buffer.duration,
      folderId: folder.id,
      meta: source?.meta
        ? { ...source.meta, title: `${sourceName} - ${label}` }
        : { title: `${sourceName} - ${label}`, source: "stems" },
      recordedAt: source?.recordedAt,
    });
    if (!focusId) {
      focusId = item.id;
    }
  }
  // Add last so unshift puts "full" at the top of the folder.
  if (source?.buffer) {
    const full = Library.add({
      buffer: source.buffer,
      name: `${sourceName} - full`,
      peaks: source.peaks ? source.peaks.slice() : null,
      duration: source.duration || source.buffer.duration,
      folderId: folder.id,
      meta: source.meta
        ? { ...source.meta, title: `${sourceName} - full` }
        : { title: `${sourceName} - full`, source: "stems" },
      recordedAt: source.recordedAt,
    });
    focusId = full.id;
  }
  Library.revealFolder(folder.id);
  if (focusId) {
    Library.highlight(focusId);
  }
}

export async function splitTake(item) {
  if (!item?.buffer || splitting) {
    return;
  }
  if (!window.daw?.stems?.split) {
    document.getElementById("clipLockedMessage").textContent =
      "Stem splitting is not available in this build.";
    document.getElementById("clipLockedModal").showModal();
    return;
  }

  splitting = true;
  openProgress();
  const stopProgress = window.daw.stems.onProgress((message) => {
    if (message.type === "progress" && message.total > 0) {
      setProgress({
        message: "Separating stems…",
        detail: `${message.step} / ${message.total}`,
        ratio: message.step / message.total,
      });
      return;
    }
    if (message.type === "status") {
      setProgress({
        message: message.message || "Working…",
        detail: "",
      });
    }
  });

  try {
    setProgress({ message: "Encoding audio…", detail: "", ratio: 0.02 });
    const result = await window.daw.stems.split({
      wav: new Uint8Array(encodeWav(item.buffer)),
    });
    setProgress({
      message: "Adding stems…",
      detail: "",
      ratio: 1,
    });
    await placeStems(result?.stems || {}, item);
    closeProgress();
  } catch (error) {
    closeProgress();
    document.getElementById("clipLockedMessage").textContent =
      error?.message || "Stem split failed.";
    document.getElementById("clipLockedModal").showModal();
  } finally {
    stopProgress?.();
    splitting = false;
  }
}

export function bindStems() {
  splitModal?.addEventListener("cancel", (event) => {
    if (splitting) {
      event.preventDefault();
    }
  });
}
