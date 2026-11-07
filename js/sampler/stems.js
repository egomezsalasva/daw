import { encodeWav } from "../shared/audio.js";
import { SampleRecordings } from "./sample-recordings/index.js";
import { Sampler } from "./editor/core.js";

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
  const folder = SampleRecordings.addFolder({
    name: sourceName,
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
    const item = SampleRecordings.add({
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
  // Move the original take into the folder (same name, no duplicate).
  if (source?.id) {
    SampleRecordings.moveToFolder(source.id, folder.id, { silent: true });
    const index = SampleRecordings.items.findIndex(
      (entry) => entry.id === String(source.id)
    );
    if (index > 0) {
      const [row] = SampleRecordings.items.splice(index, 1);
      SampleRecordings.items.unshift(row);
    }
    focusId = String(source.id);
  }
  SampleRecordings.revealFolder(folder.id);
  if (focusId) {
    SampleRecordings.highlight(focusId);
  }
}

export async function splitSampleRecording(item) {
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
    // Electron wraps IPC failures as "Error invoking remote method 'x': …".
    const raw = String(error?.message || error || "Stem split failed.");
    const message = raw.replace(
      /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i,
      ""
    );
    document.getElementById("clipLockedMessage").textContent = message;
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
