const FREQ_MIN = 20;
const FREQ_MAX = 20000;
const FREQ_SPAN = Math.log(FREQ_MAX / FREQ_MIN);
const FREQ_STEPS = 1000;
/** Minimum separation between the two cutoffs (Hz). */
const FREQ_GAP = 100;

function clampHz(hz) {
  return Math.max(FREQ_MIN, Math.min(FREQ_MAX, Number(hz) || FREQ_MIN));
}

function hzToPos(hz) {
  return Math.log(clampHz(hz) / FREQ_MIN) / FREQ_SPAN;
}

function posToHz(pos) {
  const t = Math.max(0, Math.min(1, pos));
  return clampHz(FREQ_MIN * Math.exp(t * FREQ_SPAN));
}

function stepToHz(step) {
  return posToHz(Number(step) / FREQ_STEPS);
}

function hzToStep(hz) {
  return Math.round(hzToPos(hz) * FREQ_STEPS);
}

function formatHz(hz) {
  const value = clampHz(hz);
  if (value >= 1000) {
    const k = value / 1000;
    return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10} kHz`;
  }
  return `${Math.round(value)} Hz`;
}

export const filterApi = {
  filterLowHz: FREQ_MIN,
  filterHighHz: FREQ_MAX,
  highpass: null,
  lowpass: null,

  clampHz,
  hzToPos,
  posToHz,
  formatHz,

  ensureFilters() {
    const ctx = this.context();
    if (!this.highpass) {
      this.highpass = ctx.createBiquadFilter();
      this.highpass.type = "highpass";
      this.highpass.Q.value = 0.707;
    }
    if (!this.lowpass) {
      this.lowpass = ctx.createBiquadFilter();
      this.lowpass.type = "lowpass";
      this.lowpass.Q.value = 0.707;
    }
    this.applyFilterFreqs();
    return { highpass: this.highpass, lowpass: this.lowpass };
  },

  applyFilterFreqs() {
    const low = clampHz(this.filterLowHz);
    const high = clampHz(Math.max(low + FREQ_GAP, this.filterHighHz));
    this.filterLowHz = low;
    this.filterHighHz = high;
    if (this.highpass) {
      this.highpass.frequency.value = low;
    }
    if (this.lowpass) {
      this.lowpass.frequency.value = high;
    }
  },

  setFilterLow(hz) {
    const next = clampHz(hz);
    this.filterLowHz = Math.min(next, this.filterHighHz - FREQ_GAP);
    this.applyFilterFreqs();
    this.syncFilterUi();
  },

  setFilterHigh(hz) {
    const next = clampHz(hz);
    this.filterHighHz = Math.max(next, this.filterLowHz + FREQ_GAP);
    this.applyFilterFreqs();
    this.syncFilterUi();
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
    lowInput.title = `High-pass ${lowLabel}`;
    highInput.title = `Low-pass ${highLabel}`;
    if (tip && root?.dataset.tipWhich === "high") {
      tip.textContent = highLabel;
      tip.style.left = `${(highStep / FREQ_STEPS) * 100}%`;
    } else if (tip) {
      tip.textContent = lowLabel;
      tip.style.left = `${(lowStep / FREQ_STEPS) * 100}%`;
    }
  },

  showFilterTip(which) {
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

  resetFilters() {
    this.filterLowHz = FREQ_MIN;
    this.filterHighHz = FREQ_MAX;
    this.applyFilterFreqs();
    this.syncFilterUi();
  },
};
