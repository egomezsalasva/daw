import { formatSeconds } from "../../shared/util.js";
import { Sampler } from "../editor/core.js";
import { samplerTime } from "../editor/dom.js";
import { Rack } from "../rack.js";
import { ROOT } from "./util.js";

export const samplerApi = {
  dayFolderName(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  },

  /** Root folder for today's recordings; creates it if missing. */
  ensureDayFolder(date = new Date()) {
    const name = this.dayFolderName(date);
    const existing = this.childFolders(ROOT).find(
      (folder) => folder.name === name
    );
    if (existing) {
      return existing;
    }
    return this.addFolder({ name, parentId: ROOT });
  },

  loadIntoSampler(id) {
    const item = this.items.find((entry) => entry.id === String(id));
    if (!item) {
      return;
    }
    if (this.selectedId === item.id && Sampler.buffer === item.buffer) {
      this.paintSelection();
      return;
    }
    this.stash();
    this.setSampleRecordingSelection([item.id], item.id);
    Sampler.stopPlayback();
    Sampler.buffer = item.buffer;
    Sampler.sampleName = item.name;
    Sampler.previewPeaks = item.buffer ? null : item.peaks;
    Sampler.cachedPeaks = null;
    Sampler.preferSample = true;
    samplerTime.textContent = formatSeconds(item.duration);
    Sampler.showRecorded();
    this.paintSelection();
  },

  openInSampler(id) {
    this.loadIntoSampler(id);
    Sampler.closeBatchPanel?.();
    Rack.setTab("sampler");
  },

  select(id) {
    this.loadIntoSampler(id);
  },
};
