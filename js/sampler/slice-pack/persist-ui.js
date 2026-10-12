export const slicePackPersistUiApi = {
  openSave() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    input.value = this.name || "";
    modal.showModal();
    input.focus();
    input.select();
  },

  async saveNamed() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    const name = input.value.trim();
    if (!name || !window.daw?.slicePack) {
      return;
    }
    const saved = await window.daw.slicePack.save({
      name,
      keys: this.keys,
      midi: this.midi,
      maps: this.snapshotMaps(),
    });
    if (saved) {
      this.name = name;
      modal.close();
    }
  },

  closeSave() {
    document.getElementById("packSaveModal").close();
  },

  pendingRemoveName: null,

  async openLoader() {
    if (!window.daw?.slicePack) {
      return;
    }
    const names = await window.daw.slicePack.list();
    const list = document.getElementById("packList");
    const modal = document.getElementById("packLoadModal");
    list.replaceChildren();
    if (names.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No saved slice packs";
      empty.style.cursor = "default";
      list.append(empty);
    }
    names.forEach((name) => {
      const row = document.createElement("li");
      const title = document.createElement("span");
      title.className = "pack-list-name";
      title.textContent = name;
      const bin = document.createElement("button");
      bin.type = "button";
      bin.className = "audio-item-remove";
      bin.setAttribute("aria-label", `Remove ${name}`);
      bin.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        this.askRemove(name);
      });
      row.append(title, bin);
      row.addEventListener("click", async () => {
        const data = await window.daw.slicePack.load(name);
        if (data) {
          this.apply(data);
        }
        modal.close();
      });
      list.append(row);
    });
    if (!modal.open) {
      modal.showModal();
    }
  },

  askRemove(name) {
    this.pendingRemoveName = name;
    document.getElementById("packDeleteMessage").textContent =
      `Remove ${name}?`;
    document.getElementById("packDeleteModal").showModal();
  },

  cancelRemove() {
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
  },

  async confirmRemove() {
    const name = this.pendingRemoveName;
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
    if (!name || !window.daw?.slicePack) {
      return;
    }
    await window.daw.slicePack.remove(name);
    if (this.name === name) {
      this.name = "";
    }
    await this.openLoader();
  },

  askReset() {
    document.getElementById("packResetModal").showModal();
  },

  closeReset() {
    const modal = document.getElementById("packResetModal");
    if (modal.open) {
      modal.close();
    }
  },

  sampleRecordingInKeys(sampleRecordingId, keys) {
    const id = String(sampleRecordingId);
    return Object.values(keys || {}).some((binding) => {
      const bindingId = binding.sampleRecordingId ?? binding.takeId;
      return String(bindingId) === id;
    });
  },

  async slicePacksUsingSampleRecording(sampleRecordingId) {
    const names = [];
    if (
      this.sampleRecordingInKeys(sampleRecordingId, this.keys) ||
      this.sampleRecordingInKeys(sampleRecordingId, this.midi)
    ) {
      names.push(this.name || "the current pack");
    }
    if (!window.daw?.slicePack) {
      return names;
    }
    const saved = await window.daw.slicePack.list();
    for (const name of saved) {
      if (names.includes(name)) {
        continue;
      }
      const data = await window.daw.slicePack.load(name);
      if (
        this.sampleRecordingInKeys(sampleRecordingId, data?.keys) ||
        this.sampleRecordingInKeys(sampleRecordingId, data?.midi)
      ) {
        names.push(name);
      }
    }
    return names;
  },
};
