import { SampleRecordings } from "../sample-recordings/index.js";
import { SlicePack } from "../slice-pack/index.js";
import {
  FREQ_GAP,
  FREQ_MAX,
  FREQ_MIN,
  FREQ_STEPS,
  clampHz,
  formatHz,
  hzToPos,
  hzToStep,
  isDefaultFilter,
  normalizeFilter,
  posToHz,
  readFilterMap,
} from "./filter-map.js";
import { clampReverb } from "./reverb-map.js";

function buildOfflineImpulse(ctx) {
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

export const filterApi = {
  filterLowHz: FREQ_MIN,
  filterHighHz: FREQ_MAX,
  sliceFilter: {},
  voiceHighpass: null,
  voiceLowpass: null,

  clampHz,
  hzToPos,
  posToHz,
  formatHz,
  normalizeFilter,
  isDefaultFilter,
  readFilterMap,

  filterFor(start, takeId = SampleRecordings.selectedId, binding = null) {
    if (binding && (binding.filterLow != null || binding.filterHigh != null)) {
      return normalizeFilter(binding.filterLow, binding.filterHigh);
    }
    const id = takeId == null ? "" : String(takeId);
    if (id && id === String(SampleRecordings.selectedId || "")) {
      const local = this.sliceFilter[start];
      if (local) {
        return normalizeFilter(local.low, local.high);
      }
      return normalizeFilter(FREQ_MIN, FREQ_MAX);
    }
    const item = SampleRecordings.items.find(
      (entry) => String(entry.id) === id
    );
    const stored = item?.map?.sliceFilter?.[start];
    if (stored) {
      return normalizeFilter(stored.low, stored.high);
    }
    return normalizeFilter(FREQ_MIN, FREQ_MAX);
  },

  filterForSelected() {
    if (this.selectedChunk === null) {
      return normalizeFilter(FREQ_MIN, FREQ_MAX);
    }
    return this.filterFor(this.selectedChunk);
  },

  writeSliceFilter(start, low, high) {
    const filter = normalizeFilter(low, high);
    if (isDefaultFilter(filter.low, filter.high)) {
      delete this.sliceFilter[start];
    } else {
      this.sliceFilter[start] = filter;
    }
    const takeId = String(SampleRecordings.selectedId || "");
    if (!takeId) {
      return filter;
    }
    Object.values(SlicePack.keys).forEach((binding) => {
      if (binding.takeId === takeId && binding.start === start) {
        if (isDefaultFilter(filter.low, filter.high)) {
          delete binding.filterLow;
          delete binding.filterHigh;
        } else {
          binding.filterLow = filter.low;
          binding.filterHigh = filter.high;
        }
      }
    });
    Object.values(SlicePack.midi || {}).forEach((binding) => {
      if (binding.takeId === takeId && binding.start === start) {
        if (isDefaultFilter(filter.low, filter.high)) {
          delete binding.filterLow;
          delete binding.filterHigh;
        } else {
          binding.filterLow = filter.low;
          binding.filterHigh = filter.high;
        }
      }
    });
    return filter;
  },

  loadSelectedFilter() {
    const filter = this.filterForSelected();
    this.filterLowHz = filter.low;
    this.filterHighHz = filter.high;
    this.syncFilterUi();
  },

  setFilterLow(hz) {
    if (this.selectedChunk === null) {
      return;
    }
    const next = clampHz(hz);
    this.filterLowHz = Math.min(next, this.filterHighHz - FREQ_GAP);
    const filter = this.writeSliceFilter(
      this.selectedChunk,
      this.filterLowHz,
      this.filterHighHz
    );
    this.filterLowHz = filter.low;
    this.filterHighHz = filter.high;
    this.applyVoiceFilter(filter.low, filter.high);
    this.syncFilterUi();
    this.syncSlices();
    this.storeMap();
  },

  setFilterHigh(hz) {
    if (this.selectedChunk === null) {
      return;
    }
    const next = clampHz(hz);
    this.filterHighHz = Math.max(next, this.filterLowHz + FREQ_GAP);
    const filter = this.writeSliceFilter(
      this.selectedChunk,
      this.filterLowHz,
      this.filterHighHz
    );
    this.filterLowHz = filter.low;
    this.filterHighHz = filter.high;
    this.applyVoiceFilter(filter.low, filter.high);
    this.syncFilterUi();
    this.syncSlices();
    this.storeMap();
  },

  resetFilters() {
    if (this.selectedChunk === null) {
      this.filterLowHz = FREQ_MIN;
      this.filterHighHz = FREQ_MAX;
      this.syncFilterUi();
      return;
    }
    this.filterLowHz = FREQ_MIN;
    this.filterHighHz = FREQ_MAX;
    this.writeSliceFilter(this.selectedChunk, FREQ_MIN, FREQ_MAX);
    this.applyVoiceFilter(FREQ_MIN, FREQ_MAX);
    this.syncFilterUi();
    this.syncSlices();
    this.storeMap();
  },

  moveFilter(from, to) {
    if (from === to) {
      return;
    }
    const value = this.sliceFilter[from];
    delete this.sliceFilter[from];
    if (value) {
      this.sliceFilter[to] = value;
    }
  },

  pruneFilter(liveStarts) {
    Object.keys(this.sliceFilter).forEach((key) => {
      if (!liveStarts.has(Number(key))) {
        delete this.sliceFilter[key];
      }
    });
  },

  ensureVoiceFilters(low, high) {
    const ctx = this.context();
    if (!this.source) {
      return null;
    }
    const filter = normalizeFilter(low, high);
    if (!this.voiceHighpass) {
      this.voiceHighpass = ctx.createBiquadFilter();
      this.voiceHighpass.type = "highpass";
      this.voiceHighpass.Q.value = 0.707;
      this.voiceLowpass = ctx.createBiquadFilter();
      this.voiceLowpass.type = "lowpass";
      this.voiceLowpass.Q.value = 0.707;
      this.source.connect(this.voiceHighpass);
      this.voiceHighpass.connect(this.voiceLowpass);
    }
    this.voiceHighpass.frequency.value = filter.low;
    this.voiceLowpass.frequency.value = filter.high;
    return this.voiceLowpass;
  },

  applyVoiceFilter(low, high) {
    if (
      !this.playing ||
      !this.playBinding ||
      this.playBinding.takeId !== SampleRecordings.selectedId ||
      this.playBinding.start !== this.selectedChunk
    ) {
      return;
    }
    const filter = normalizeFilter(low, high);
    if (this.voiceHighpass) {
      this.voiceHighpass.frequency.value = filter.low;
    }
    if (this.voiceLowpass) {
      this.voiceLowpass.frequency.value = filter.high;
    }
    this.playBinding.filterLow = filter.low;
    this.playBinding.filterHigh = filter.high;
  },

  syncFilterUi() {
    const lowInput = document.getElementById("freqLow");
    const highInput = document.getElementById("freqHigh");
    const fill = document.getElementById("freqFill");
    const tip = document.getElementById("freqTip");
    const root = document.getElementById("freqSlider");
    if (!lowInput || !highInput) {
      return;
    }
    const enabled = Boolean(this.buffer) && this.selectedChunk !== null;
    lowInput.disabled = !enabled;
    highInput.disabled = !enabled;
    root?.classList.toggle("is-disabled", !enabled);
    if (!enabled) {
      this.filterLowHz = FREQ_MIN;
      this.filterHighHz = FREQ_MAX;
    }
    const lowStep = hzToStep(this.filterLowHz);
    const highStep = hzToStep(this.filterHighHz);
    if (Number(lowInput.value) !== lowStep) {
      lowInput.value = String(lowStep);
    }
    if (Number(highInput.value) !== highStep) {
      highInput.value = String(highStep);
    }
    if (fill) {
      const lowPct = (lowStep / FREQ_STEPS) * 100;
      const highPct = (highStep / FREQ_STEPS) * 100;
      fill.style.left = `${lowPct}%`;
      fill.style.right = `${100 - highPct}%`;
    }
    const lowLabel = formatHz(this.filterLowHz);
    const highLabel = formatHz(this.filterHighHz);
    lowInput.setAttribute("aria-valuetext", lowLabel);
    highInput.setAttribute("aria-valuetext", highLabel);
    lowInput.title = enabled
      ? `High-pass ${lowLabel}`
      : "Select a slice to set frequency";
    highInput.title = enabled
      ? `Low-pass ${highLabel}`
      : "Select a slice to set frequency";
    if (root) {
      root.title = enabled
        ? `${lowLabel} – ${highLabel}`
        : "Select a slice to set frequency";
    }
    if (tip && root?.dataset.tipWhich === "high") {
      tip.textContent = highLabel;
      tip.style.left = `${(highStep / FREQ_STEPS) * 100}%`;
    } else if (tip) {
      tip.textContent = lowLabel;
      tip.style.left = `${(lowStep / FREQ_STEPS) * 100}%`;
    }
  },

  showFilterTip(which) {
    if (this.selectedChunk === null) {
      return;
    }
    const root = document.getElementById("freqSlider");
    const tip = document.getElementById("freqTip");
    if (!root || !tip) {
      return;
    }
    if (root._tipHide) {
      clearTimeout(root._tipHide);
      root._tipHide = null;
    }
    root.dataset.tipWhich = which;
    this.syncFilterUi();
    root.classList.add("is-tip");
  },

  hideFilterTip(_which, delay = 600) {
    const root = document.getElementById("freqSlider");
    if (!root) {
      return;
    }
    if (root._tipHide) {
      clearTimeout(root._tipHide);
    }
    root._tipHide = setTimeout(() => {
      root.classList.remove("is-tip");
      root._tipHide = null;
    }, delay);
  },

  /**
   * Bounce a slice through the same filter/reverb/rate chain used for audition,
   * so key-record clips match what was heard.
   */
  async renderProcessedSlice({
    buffer,
    offset = 0,
    duration,
    rate = 1,
    filterLow,
    filterHigh,
    reverb = 0,
    gain = 1,
  } = {}) {
    if (!buffer) {
      return null;
    }
    const playRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const clipOffset = Math.max(0, Math.min(offset, buffer.duration));
    const srcDuration = Math.max(
      0.05,
      Number.isFinite(duration)
        ? Math.min(duration, buffer.duration - clipOffset)
        : buffer.duration - clipOffset
    );
    const filter = normalizeFilter(filterLow, filterHigh);
    const amount = clampReverb(reverb);
    const noteGain = Math.max(0, Math.min(1, Number.isFinite(gain) ? gain : 1));
    const outDuration = srcDuration / playRate;
    const tail = amount > 0 ? Math.min(1.2, 0.35 + amount * 0.9) : 0;
    const sampleRate = buffer.sampleRate;
    const length = Math.max(1, Math.ceil((outDuration + tail) * sampleRate));
    const offline = new OfflineAudioContext(
      buffer.numberOfChannels || 1,
      length,
      sampleRate
    );
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playRate;

    const highpass = offline.createBiquadFilter();
    highpass.type = "highpass";
    highpass.Q.value = 0.707;
    highpass.frequency.value = filter.low;
    const lowpass = offline.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.Q.value = 0.707;
    lowpass.frequency.value = filter.high;

    source.connect(highpass);
    highpass.connect(lowpass);

    const voice = offline.createGain();
    voice.gain.value = noteGain;
    lowpass.connect(voice);

    const dry = offline.createGain();
    dry.gain.value = 1 - amount * 0.72;
    voice.connect(dry);
    dry.connect(offline.destination);

    if (amount > 0) {
      const wet = offline.createGain();
      wet.gain.value = amount;
      const conv = offline.createConvolver();
      conv.buffer = buildOfflineImpulse(offline);
      voice.connect(wet);
      wet.connect(conv);
      conv.connect(offline.destination);
    }

    source.start(0, clipOffset, srcDuration);
    const rendered = await offline.startRendering();
    const keep = Math.min(
      rendered.length,
      Math.ceil(
        (outDuration + (amount > 0 ? Math.min(tail, 0.6) : 0)) * sampleRate
      )
    );
    if (keep >= rendered.length) {
      return rendered;
    }
    const trimmed = this.context().createBuffer(
      rendered.numberOfChannels,
      keep,
      rendered.sampleRate
    );
    for (let ch = 0; ch < rendered.numberOfChannels; ch += 1) {
      trimmed
        .getChannelData(ch)
        .set(rendered.getChannelData(ch).subarray(0, keep));
    }
    return trimmed;
  },
};
