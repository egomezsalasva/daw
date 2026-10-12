import { Sampler } from "../editor/core.js";
import { SlicePack } from "../slice-pack/index.js";
import { confirmModal, confirmMessage } from "./dom.js";

export const removeApi = {
  async askRemove(id) {
    const ids =
      this.selectedIds.includes(String(id)) && this.selectedIds.length > 1
        ? this.selectedIds.slice()
        : [String(id)];
    await this.askRemoveIds(ids);
  },

  async askRemoveIds(ids) {
    const unique = [...new Set(ids.map(String))].filter((id) =>
      this.items.some((entry) => entry.id === id)
    );
    if (unique.length === 0) {
      return;
    }

    const locked = [];
    for (const id of unique) {
      const packs = await SlicePack.slicePacksUsingSampleRecording(id);
      if (packs.length > 0) {
        const item = this.items.find((entry) => entry.id === id);
        locked.push({ name: item?.name || id, packs });
      }
    }
    if (locked.length > 0) {
      const first = locked[0];
      const packs = first.packs;
      const list =
        packs.length === 1
          ? packs[0]
          : packs.length === 2
            ? `${packs[0]} and ${packs[1]}`
            : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
      const extra =
        locked.length > 1
          ? ` (${locked.length - 1} more selected sample recording${locked.length === 2 ? "" : "s"} also locked)`
          : "";
      document.getElementById("clipLockedMessage").textContent =
        `Can't remove ${first.name}. It's used by ${list}. Delete the slice pack first.${extra}`;
      document.getElementById("clipLockedModal").showModal();
      return;
    }

    this.pendingRemoveFolderId = null;
    this.pendingRemoveId = null;
    this.pendingRemoveIds = unique;
    confirmMessage.textContent =
      unique.length === 1
        ? `Remove ${this.items.find((entry) => entry.id === unique[0])?.name || "sample recording"}?`
        : `Remove ${unique.length} sample recordings?`;
    confirmModal.showModal();
  },

  cancelRemove() {
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
  },

  confirmRemove() {
    const sampleRecordingId = this.pendingRemoveId;
    const sampleRecordingIds = this.pendingRemoveIds;
    const folderId = this.pendingRemoveFolderId;
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
    if (folderId) {
      this.deleteFolder(folderId);
      return;
    }
    if (sampleRecordingIds?.length) {
      this.removeMany(sampleRecordingIds);
      return;
    }
    if (sampleRecordingId) {
      this.remove(sampleRecordingId);
    }
  },

  removeMany(ids) {
    const unique = [...new Set(ids.map(String))];
    let clearedSampler = false;
    unique.forEach((id) => {
      const index = this.items.findIndex((entry) => entry.id === id);
      if (index === -1) {
        return;
      }
      const [removed] = this.items.splice(index, 1);
      SlicePack.dropSampleRecording(id);
      if (Sampler.playBinding?.sampleRecordingId === String(id)) {
        Sampler.stopPlayback();
      }
      this.forget(id);
      if (this.selectedId === id || Sampler.buffer === removed.buffer) {
        clearedSampler = true;
      }
      this.selectedIds = this.selectedIds.filter((entry) => entry !== id);
    });
    if (clearedSampler) {
      const next = this.items[0];
      if (next) {
        this.select(next.id);
      } else {
        this.selectedId = null;
        this.selectedIds = [];
        this.selectedFolderIds = [];
        this.selectionAnchor = null;
        Sampler.clear("Drop an audio file");
      }
    } else if (this.selectedId && !this.selectedIds.includes(this.selectedId)) {
      this.selectedIds = this.selectedId ? [this.selectedId] : [];
    }
    this.render();
  },

  remove(id) {
    this.removeMany([id]);
  },
};
