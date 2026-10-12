export const recordInputApi = {
  trackInputMode(trackId) {
    const id = String(trackId);
    return this.inputMode?.[id] === "audio" ? "audio" : "sampler";
  },

  isAudioTrack(trackId = this.activeId) {
    return this.trackInputMode(trackId) === "audio";
  },

  setTrackInputMode(trackId, mode) {
    const id = String(trackId);
    const next = mode === "audio" ? "audio" : "sampler";
    if (!this.inputMode) {
      this.inputMode = {};
    }
    this.inputMode[id] = next;
    const { header } = this.els(id);
    const select = header?.querySelector(".track-mode");
    if (select && select.value !== next) {
      select.value = next;
    }
    if (String(this.activeId) === id) {
      this.syncRecordUi();
      this.syncInputPanelMode();
    }
  },

  /** Show independent audio/FX panel; leave Sources/Sampler alone. */
  syncInputPanelMode() {
    const audio = this.isAudioTrack(this.activeId);
    document
      .querySelector(".sampler-rack")
      ?.classList.toggle("is-track-input", audio);
    document
      .getElementById("trackInputPanel")
      ?.toggleAttribute("hidden", !audio);
    const name = document.getElementById("trackInputName");
    if (name) {
      const index = this.ids.indexOf(String(this.activeId));
      name.textContent = index >= 0 ? `Track ${index + 1}` : "Input";
    }
    this.syncFxChainUi?.();
  },

  volumeGain(trackId) {
    if (this.muted[trackId]) {
      return 0;
    }
    const db = Number.isFinite(this.volumeDb[trackId])
      ? this.volumeDb[trackId]
      : 0;
    return Math.pow(10, db / 20);
  },

  clampVolumeDb(db) {
    return Math.max(-12, Math.min(12, Number(db) || 0));
  },

  formatVolumeDb(db) {
    const value = this.clampVolumeDb(db);
    if (value === 0) {
      return "0 dB";
    }
    return `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
  },

  syncRecordUi() {
    const button = document.getElementById("trackRecord");
    const audioTrack = this.isAudioTrack(this.activeId);
    if (button) {
      button.classList.toggle("is-recording", this.recording);
      button.setAttribute("aria-pressed", this.recording ? "true" : "false");
      button.title = audioTrack
        ? "Record mic / line input onto the active track"
        : "Record sampler onto the active track";
      button.setAttribute(
        "aria-label",
        audioTrack
          ? "Record audio input onto the active track"
          : "Record sampler onto the active track"
      );
    }
    const modeButton = document.getElementById("trackRecordMode");
    if (modeButton) {
      modeButton.classList.toggle("is-active", this.keyRecordMode);
      modeButton.setAttribute(
        "aria-pressed",
        this.keyRecordMode ? "true" : "false"
      );
      // Key-drop mode only applies to sampler tracks.
      modeButton.disabled = this.recording || audioTrack;
      modeButton.hidden = audioTrack;
    }
    this.ids.forEach((id) => {
      const { header } = this.els(id);
      header?.classList.toggle(
        "is-recording",
        this.recording && id === this.activeId
      );
      header?.classList.toggle("is-audio-track", this.isAudioTrack(id));
      const select = header?.querySelector(".track-mode");
      if (select) {
        select.disabled = this.recording && id === this.activeId;
        select.value = this.trackInputMode(id);
      }
    });
  },
};
