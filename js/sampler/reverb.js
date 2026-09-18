import { Library } from "../library.js";
import { Pack } from "../pack.js";
import { clampReverb } from "./reverb-map.js";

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
  reverbFor(start, takeId = Library.selectedId, binding = null) {
    if (binding && binding.reverb != null) {
      return clampReverb(binding.reverb);
    }
    const id = takeId == null ? "" : String(takeId);
    if (id && id === String(Library.selectedId || "")) {
      return clampReverb(this.sliceReverb[start]);
    }
    const item = Library.items.find((entry) => String(entry.id) === id);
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
    const takeId = String(Library.selectedId || "");
    if (!takeId) {
      return value;
    }
    Object.values(Pack.keys).forEach((binding) => {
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
      this.playBinding.takeId === Library.selectedId &&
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
    const value = clampReverb(amount);
    if (!this.dryGain && this.source) {
      this.dryGain = ctx.createGain();
      this.source.connect(this.dryGain);
      this.dryGain.connect(this.bus());
    }
    if (this.dryGain) {
      this.dryGain.gain.value = 1 - value * 0.72;
    }
    if (value > 0 && this.source) {
      if (!this.wetGain) {
        this.wetGain = ctx.createGain();
        this.source.connect(this.wetGain);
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
  },
  syncReverbKnob() {
    const knob = document.getElementById("sliceReverb");
    const valueEl = document.getElementById("sliceReverbValue");
    if (!knob) {
      return;
    }
    const enabled = Boolean(this.buffer) && this.selectedChunk !== null;
    const value = enabled ? this.reverbForSelected() : 0;
    knob.disabled = !enabled;
    knob.style.setProperty("--knob", String(value));
    const percent = Math.round(value * 100);
    knob.setAttribute("aria-valuenow", String(percent));
    knob.setAttribute("aria-valuetext", `${percent} percent`);
    knob.title = enabled
      ? `Reverb ${percent}%`
      : "Select a slice to add reverb";
    if (valueEl) {
      valueEl.textContent = `${percent}%`;
      valueEl.classList.toggle("is-disabled", !enabled);
    }
  },
};
