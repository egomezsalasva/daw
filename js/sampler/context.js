export const contextApi = {
  context() {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    return this.audioCtx;
  },
  bus() {
    const ctx = this.context();
    if (!this.output) {
      this.output = ctx.createGain();
      this.output.gain.value = this.volumeLinear();
      const { highpass, lowpass } = this.ensureFilters();
      this.output.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(ctx.destination);
    }
    return this.output;
  },
  volumeLinear() {
    return Math.pow(10, (Number(this.volumeDb) || 0) / 20);
  },
  clampVolumeDb(db) {
    return Math.max(-12, Math.min(12, Number(db) || 0));
  },
  setVolumeDb(db) {
    this.volumeDb = this.clampVolumeDb(db);
    if (this.output) {
      this.output.gain.value = this.volumeLinear();
    } else {
      this.bus();
    }
    this.syncVolumeKnob();
  },
  syncVolumeKnob() {
    const knob = document.getElementById("sampleVolume");
    if (!knob) {
      return;
    }
    const db = this.clampVolumeDb(this.volumeDb);
    // -12…+12 so 0 dB sits at the visual center of the knob.
    const amount = (db + 12) / 24;
    knob.style.setProperty("--knob", String(amount));
    knob.setAttribute("aria-valuenow", String(Math.round(db * 10) / 10));
    const label = db === 0 ? "0 dB" : `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
    knob.setAttribute("aria-valuetext", label);
    knob.title = `Volume ${label}`;
    const tip = knob.querySelector(".knob-tip");
    if (tip) {
      tip.textContent = label;
    }
  },
};
