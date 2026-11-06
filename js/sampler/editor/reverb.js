import { SampleRecordings } from "../sample-recordings/index.js";
import { SlicePack } from "../slice-pack/index.js";
import { clampReverb } from "./reverb-map.js";
import { normalizeFilter } from "./filter-map.js";

function buildImpulse(ctx) {
  const seconds = 1.8;
  const decay = 2.8;
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
    }
  }
  return impulse;
}

export const reverbApi = {
  clampReverb,
  reverbFor(start, takeId = SampleRecordings.selectedId, binding = null) {
    if (binding && binding.reverb != null) {
      return clampReverb(binding.reverb);
    }
    const id = takeId == null ? "" : String(takeId);
    if (id && id === String(SampleRecordings.selectedId || "")) {
      return clampReverb(this.sliceReverb[start]);
    }
    const item = SampleRecordings.items.find(
      (entry) => String(entry.id) === id
    );
    return clampReverb(item?.map?.sliceReverb?.[start]);
  },
  reverbForSelected() {
    if (this.selectedChunk === null) {
      return 0;
    }
    return this.reverbFor(this.selectedChunk);
  },
  writeSliceReverb(start, amount) {
    const value = clampReverb(amount);
    if (value <= 0) {
      delete this.sliceReverb[start];
    } else {
      this.sliceReverb[start] = value;
    }
    const takeId = String(SampleRecordings.selectedId || "");
    if (!takeId) {
      return value;
    }
    Object.values(SlicePack.keys).forEach((binding) => {
      if (binding.takeId === takeId && binding.start === start) {
        binding.reverb = value;
      }
    });
    return value;
  },
  setSelectedReverb(amount) {
    if (this.selectedChunk === null) {
      return;
    }
    const value = this.writeSliceReverb(this.selectedChunk, amount);
    if (
      this.playing &&
      this.playBinding &&
      this.playBinding.takeId === SampleRecordings.selectedId &&
      this.playBinding.start === this.selectedChunk
    ) {
      this.applyVoiceReverb(value);
      this.playBinding.reverb = value;
    }
    this.syncSlices();
    this.storeMap();
  },
  moveReverb(from, to) {
    if (from === to) {
      return;
    }
    const value = this.sliceReverb[from];
    delete this.sliceReverb[from];
    if (value > 0) {
      this.sliceReverb[to] = value;
    }
  },
  pruneReverb(liveStarts) {
    Object.keys(this.sliceReverb).forEach((key) => {
      if (!liveStarts.has(Number(key))) {
        delete this.sliceReverb[key];
      }
    });
  },
  ensureReverb() {
    const ctx = this.context();
    if (!this.reverb) {
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = buildImpulse(ctx);
      this.reverb.connect(this.bus());
    }
    return this.reverb;
  },
  applyVoiceReverb(amount) {
    const ctx = this.context();
    const value = this.clampReverb(amount);
    const filter = normalizeFilter(
      this.playBinding?.filterLow,
      this.playBinding?.filterHigh
    );
    const tap = this.ensureVoiceFilters(filter.low, filter.high) || this.source;
    const noteGainValue = Number.isFinite(this.voiceNoteGain)
      ? Math.max(0, Math.min(1, this.voiceNoteGain))
      : 1;
    if (!this.noteGain && tap) {
      this.noteGain = ctx.createGain();
      this.noteGain.gain.value = noteGainValue;
      tap.connect(this.noteGain);
    } else if (this.noteGain) {
      this.noteGain.gain.value = noteGainValue;
    }
    const from = this.noteGain || tap;
    if (!this.dryGain && from) {
      this.dryGain = ctx.createGain();
      from.connect(this.dryGain);
      this.dryGain.connect(this.bus());
    }
    if (this.dryGain) {
      this.dryGain.gain.value = 1 - value * 0.72;
    }
    if (value > 0 && from) {
      if (!this.wetGain) {
        this.wetGain = ctx.createGain();
        from.connect(this.wetGain);
        this.wetGain.connect(this.ensureReverb());
      }
      this.wetGain.gain.value = value;
    } else if (this.wetGain) {
      this.wetGain.gain.value = 0;
    }
  },
  disconnectVoice() {
    if (this.dryGain) {
      try {
        this.dryGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.dryGain = null;
    }
    if (this.wetGain) {
      try {
        this.wetGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.wetGain = null;
    }
    if (this.noteGain) {
      try {
        this.noteGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.noteGain = null;
    }
    if (this.voiceHighpass) {
      try {
        this.voiceHighpass.disconnect();
      } catch {
        // Already disconnected.
      }
      this.voiceHighpass = null;
    }
    if (this.voiceLowpass) {
      try {
        this.voiceLowpass.disconnect();
      } catch {
        // Already disconnected.
      }
      this.voiceLowpass = null;
    }
  },
  syncReverbKnob() {
    const knob = document.getElementById("sliceReverb");
    if (!knob) {
      return;
    }
    const enabled = Boolean(this.buffer) && this.selectedChunk !== null;
    const value = enabled ? this.reverbForSelected() : 0;
    knob.disabled = !enabled;
    knob.style.setProperty("--knob", String(value));
    const percent = Math.round(value * 100);
    const label = `${percent}%`;
    knob.setAttribute("aria-valuenow", String(percent));
    knob.setAttribute("aria-valuetext", `${percent} percent`);
    knob.title = enabled ? `Reverb ${label}` : "Select a slice to add reverb";
    const tip = knob.querySelector(".knob-tip");
    if (tip) {
      tip.textContent = label;
    }
  },
};
