import { Sampler } from "../../sampler/editor/core.js";

let fxUid = 1;

const NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

function nextFxId() {
  const id = `fx-${fxUid}`;
  fxUid += 1;
  return id;
}

function defaultParams(type) {
  if (type === "filter") {
    return { low: 20, high: 20000 };
  }
  if (type === "compressor") {
    return { threshold: -24, ratio: 4, attack: 0.01, release: 0.2 };
  }
  if (type === "reverb") {
    return { mix: 0.25 };
  }
  if (type === "autotune") {
    return { key: 0, scale: "major", speed: 0.85, amount: 1 };
  }
  if (type === "distortion") {
    return { drive: 0.45, tone: 4200, mix: 0.7 };
  }
  return {};
}

function makeDistortionCurve(drive) {
  const amount = Math.max(0.01, Math.min(1, Number(drive) || 0.45));
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 2 + amount * 48;
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function buildImpulse(ctx) {
  const seconds = 1.6;
  const decay = 2.6;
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

function detectPitchHz(samples, sampleRate) {
  const size = samples.length;
  let energy = 0;
  for (let i = 0; i < size; i += 1) {
    energy += samples[i] * samples[i];
  }
  if (Math.sqrt(energy / size) < 0.012) {
    return 0;
  }
  const minLag = Math.max(2, Math.floor(sampleRate / 700));
  const maxLag = Math.min(size - 2, Math.floor(sampleRate / 75));
  let bestCorr = 0;
  let bestLag = 0;
  let norm = 0;
  for (let i = 0; i < size; i += 1) {
    norm += samples[i] * samples[i];
  }
  if (norm < 1e-8) {
    return 0;
  }
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let corr = 0;
    for (let i = 0; i < size - lag; i += 1) {
      corr += samples[i] * samples[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag < 1 || bestCorr / norm < 0.35) {
    return 0;
  }
  return sampleRate / bestLag;
}

function snapMidi(midi, keyRoot, scaleName) {
  const intervals = SCALE_INTERVALS[scaleName] || SCALE_INTERVALS.major;
  const root = ((Number(keyRoot) % 12) + 12) % 12;
  let best = midi;
  let bestDist = Infinity;
  const base = Math.round(midi);
  for (let delta = -24; delta <= 24; delta += 1) {
    const candidate = base + delta;
    const pc = ((candidate % 12) + 12) % 12;
    const rel = (pc - root + 12) % 12;
    if (!intervals.includes(rel)) {
      continue;
    }
    const dist = Math.abs(candidate - midi);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

/** Realtime pitch snap (delay-line shifter). Reads live params from module. */
function createAutotuneNode(ctx, module) {
  const block = 1024;
  const node = ctx.createScriptProcessor(block, 1, 1);
  const delaySize = 8192;
  const delay = new Float32Array(delaySize);
  const lag = 2048;
  let writePos = 0;
  let readPos = delaySize - lag;
  let ratio = 1;
  let latchedPitch = 0;

  const readSample = (pos) => {
    let p = pos % delaySize;
    if (p < 0) {
      p += delaySize;
    }
    const i0 = Math.floor(p) % delaySize;
    const i1 = (i0 + 1) % delaySize;
    const frac = p - Math.floor(p);
    return delay[i0] * (1 - frac) + delay[i1] * frac;
  };

  node.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    const output = event.outputBuffer.getChannelData(0);
    const params = module.params || {};
    const amount = Math.max(0, Math.min(1, Number(params.amount) || 0));
    const speed = Math.max(0.05, Math.min(1, Number(params.speed) || 0.85));
    const key = Number(params.key) || 0;
    const scale = params.scale || "major";
    const sampleRate = ctx.sampleRate;

    for (let i = 0; i < input.length; i += 1) {
      delay[writePos] = input[i];
      writePos = (writePos + 1) % delaySize;
    }

    const pitch = detectPitchHz(input, sampleRate);
    if (pitch > 0) {
      latchedPitch = pitch;
      const midi = 69 + 12 * Math.log2(pitch / 440);
      const targetMidi = snapMidi(midi, key, scale);
      const targetHz = 440 * 2 ** ((targetMidi - 69) / 12);
      const targetRatio = Math.max(0.5, Math.min(2, targetHz / pitch));
      const slew = 0.12 + speed * 0.88;
      ratio += (targetRatio - ratio) * slew;
    } else {
      ratio += (1 - ratio) * 0.1;
      if (Math.abs(ratio - 1) < 0.01) {
        latchedPitch = 0;
      }
    }

    const period = Math.max(
      32,
      Math.min(
        delaySize >> 2,
        Math.floor(sampleRate / Math.max(latchedPitch || 160, 80))
      )
    );

    for (let i = 0; i < output.length; i += 1) {
      const dry = input[i];
      if (amount < 0.001) {
        output[i] = dry;
        continue;
      }
      readPos += ratio;
      while (readPos >= delaySize) {
        readPos -= delaySize;
      }
      while (readPos < 0) {
        readPos += delaySize;
      }
      // Keep the read head near writePos - lag so the buffer stays filled.
      const targetRead = (writePos - lag + delaySize) % delaySize;
      let drift = readPos - targetRead;
      if (drift > delaySize / 2) {
        drift -= delaySize;
      }
      if (drift < -delaySize / 2) {
        drift += delaySize;
      }
      if (Math.abs(drift) > lag) {
        readPos = targetRead;
      }
      const wet =
        readSample(readPos) * (1 - (readPos % period) / period) +
        readSample(readPos - period) * ((readPos % period) / period);
      output[i] = dry * (1 - amount) + wet * amount;
    }
  };

  return node;
}

export const FX_TYPES = [
  { type: "filter", label: "Filter" },
  { type: "compressor", label: "Comp" },
  { type: "reverb", label: "Reverb" },
  { type: "distortion", label: "Distort" },
  { type: "autotune", label: "Autotune" },
];

export const fxApi = {
  /** @type {Record<string, Array<{ id: string, type: string, params: object }>>} */
  fxChains: {},

  fxChain(trackId) {
    const id = String(trackId);
    if (!Array.isArray(this.fxChains[id])) {
      this.fxChains[id] = [];
    }
    return this.fxChains[id];
  },

  setFxChain(trackId, chain) {
    this.fxChains[String(trackId)] = Array.isArray(chain)
      ? chain.map((entry) => ({
          id: entry.id || nextFxId(),
          type: entry.type,
          params: { ...defaultParams(entry.type), ...(entry.params || {}) },
        }))
      : [];
  },

  addFx(trackId, type) {
    if (!FX_TYPES.some((entry) => entry.type === type)) {
      return null;
    }
    const module = {
      id: nextFxId(),
      type,
      params: defaultParams(type),
    };
    this.fxChain(trackId).push(module);
    this.syncFxChainUi();
    return module;
  },

  removeFx(trackId, fxId) {
    const id = String(trackId);
    this.fxChains[id] = this.fxChain(id).filter((entry) => entry.id !== fxId);
    this.syncFxChainUi();
  },

  updateFxParam(trackId, fxId, key, value) {
    const module = this.fxChain(trackId).find((entry) => entry.id === fxId);
    if (!module) {
      return;
    }
    module.params[key] = value;
  },

  /**
   * Build input→…→output graph for a track chain.
   * @returns {{ input: AudioNode, output: AudioNode, dispose: () => void } | null}
   */
  buildFxGraph(trackId, ctx = Sampler.context(), { offline = false } = {}) {
    const chain = this.fxChain(trackId);
    if (!chain.length) {
      return null;
    }
    const nodes = [];
    const input = ctx.createGain();
    let cursor = input;
    nodes.push(input);

    const append = (node) => {
      cursor.connect(node);
      nodes.push(node);
      cursor = node;
    };

    chain.forEach((module) => {
      if (module.type === "filter") {
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = Math.max(20, Number(module.params.low) || 20);
        hp.Q.value = 0.7;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = Math.min(
          20000,
          Number(module.params.high) || 20000
        );
        lp.Q.value = 0.7;
        append(hp);
        append(lp);
        return;
      }
      if (module.type === "compressor") {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = Number(module.params.threshold) || -24;
        comp.knee.value = 6;
        comp.ratio.value = Number(module.params.ratio) || 4;
        comp.attack.value = Number(module.params.attack) || 0.01;
        comp.release.value = Number(module.params.release) || 0.2;
        append(comp);
        return;
      }
      if (module.type === "reverb") {
        const split = ctx.createGain();
        const dry = ctx.createGain();
        const wet = ctx.createGain();
        const conv = ctx.createConvolver();
        const merge = ctx.createGain();
        conv.buffer = buildImpulse(ctx);
        const mix = Math.max(0, Math.min(1, Number(module.params.mix) || 0));
        dry.gain.value = 1 - mix * 0.85;
        wet.gain.value = mix;
        cursor.connect(split);
        split.connect(dry);
        split.connect(conv);
        conv.connect(wet);
        dry.connect(merge);
        wet.connect(merge);
        nodes.push(split, dry, wet, conv, merge);
        cursor = merge;
        return;
      }
      if (module.type === "distortion") {
        const driveIn = ctx.createGain();
        const shaper = ctx.createWaveShaper();
        const tone = ctx.createBiquadFilter();
        const dry = ctx.createGain();
        const wet = ctx.createGain();
        const merge = ctx.createGain();
        const drive = Math.max(
          0,
          Math.min(1, Number(module.params.drive) || 0)
        );
        const mix = Math.max(0, Math.min(1, Number(module.params.mix) || 0));
        driveIn.gain.value = 0.35 + drive * 1.4;
        shaper.curve = makeDistortionCurve(drive);
        shaper.oversample = "2x";
        tone.type = "lowpass";
        tone.frequency.value = Math.max(
          200,
          Math.min(16000, Number(module.params.tone) || 4200)
        );
        tone.Q.value = 0.7;
        dry.gain.value = 1 - mix;
        wet.gain.value = mix;
        cursor.connect(dry);
        cursor.connect(driveIn);
        driveIn.connect(shaper);
        shaper.connect(tone);
        tone.connect(wet);
        dry.connect(merge);
        wet.connect(merge);
        nodes.push(driveIn, shaper, tone, dry, wet, merge);
        cursor = merge;
        return;
      }
      if (module.type === "autotune") {
        // ScriptProcessor does not run under OfflineAudioContext.
        if (offline) {
          return;
        }
        const tune = createAutotuneNode(ctx, module);
        append(tune);
      }
    });

    return {
      input,
      output: cursor,
      dispose() {
        nodes.forEach((node) => {
          try {
            node.disconnect();
          } catch {
            // Already disconnected.
          }
        });
      },
    };
  },

  syncFxChainUi() {
    const root = document.getElementById("fxChain");
    const empty = document.getElementById("fxChainEmpty");
    const list = document.getElementById("fxChainList");
    const label = document.getElementById("fxChainTrackLabel");
    if (!root || !list) {
      return;
    }
    const trackId = this.activeId;
    const chain = this.fxChain(trackId);
    if (label) {
      const index = this.ids.indexOf(String(trackId));
      label.textContent = index >= 0 ? `Track ${index + 1} FX` : "Track FX";
    }
    list.innerHTML = "";
    const showEmpty = chain.length === 0;
    empty?.toggleAttribute("hidden", !showEmpty);
    list.toggleAttribute("hidden", showEmpty);

    chain.forEach((module, index) => {
      const card = document.createElement("div");
      card.className = "fx-module";
      card.dataset.fxId = module.id;
      const typeLabel =
        FX_TYPES.find((entry) => entry.type === module.type)?.label ||
        module.type;
      const head = document.createElement("div");
      head.className = "fx-module-head";
      head.innerHTML = `<span class="fx-module-title">${index + 1}. ${typeLabel}</span>`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "fx-module-remove";
      remove.setAttribute("aria-label", `Remove ${typeLabel}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        this.removeFx(trackId, module.id);
      });
      head.append(remove);
      card.append(head);

      const body = document.createElement("div");
      body.className = "fx-module-body";
      if (module.type === "filter") {
        body.append(
          this.fxRangeControl(trackId, module, "low", "HP", 20, 2000, 1),
          this.fxRangeControl(trackId, module, "high", "LP", 200, 20000, 1)
        );
      } else if (module.type === "compressor") {
        body.append(
          this.fxRangeControl(
            trackId,
            module,
            "threshold",
            "Thresh",
            -60,
            0,
            1
          ),
          this.fxRangeControl(trackId, module, "ratio", "Ratio", 1, 20, 0.5)
        );
      } else if (module.type === "reverb") {
        body.append(
          this.fxRangeControl(trackId, module, "mix", "Mix", 0, 1, 0.01)
        );
      } else if (module.type === "distortion") {
        body.append(
          this.fxRangeControl(trackId, module, "drive", "Drive", 0, 1, 0.01),
          this.fxRangeControl(trackId, module, "tone", "Tone", 200, 12000, 1),
          this.fxRangeControl(trackId, module, "mix", "Mix", 0, 1, 0.01)
        );
      } else if (module.type === "autotune") {
        body.append(
          this.fxSelectControl(
            trackId,
            module,
            "key",
            "Key",
            NOTE_NAMES.map((label, value) => ({ value, label }))
          ),
          this.fxSelectControl(trackId, module, "scale", "Scale", [
            { value: "major", label: "Major" },
            { value: "minor", label: "Minor" },
            { value: "chromatic", label: "Chromatic" },
          ]),
          this.fxRangeControl(trackId, module, "speed", "Speed", 0.05, 1, 0.01),
          this.fxRangeControl(trackId, module, "amount", "Amount", 0, 1, 0.01)
        );
      }
      card.append(body);
      list.append(card);
    });

    // Trailing add button when chain has modules.
    if (!showEmpty) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "fx-add fx-add-more";
      add.textContent = "+";
      add.title = "Add effect";
      add.addEventListener("click", () => this.openFxMenu(add));
      list.append(add);
    }
  },

  fxRangeControl(trackId, module, key, label, min, max, step) {
    const wrap = document.createElement("label");
    wrap.className = "fx-param";
    const name = document.createElement("span");
    name.textContent = label;
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(module.params[key] ?? min);
    input.addEventListener("input", () => {
      this.updateFxParam(trackId, module.id, key, Number(input.value));
    });
    wrap.append(name, input);
    return wrap;
  },

  fxSelectControl(trackId, module, key, label, options) {
    const wrap = document.createElement("label");
    wrap.className = "fx-param";
    const name = document.createElement("span");
    name.textContent = label;
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    options.forEach((option) => {
      const entry = document.createElement("option");
      entry.value = String(option.value);
      entry.textContent = option.label;
      select.append(entry);
    });
    const current = module.params[key];
    select.value =
      current == null ? String(options[0]?.value ?? "") : String(current);
    select.addEventListener("change", () => {
      const raw = select.value;
      const asNum = Number(raw);
      this.updateFxParam(
        trackId,
        module.id,
        key,
        Number.isFinite(asNum) && String(asNum) === raw ? asNum : raw
      );
    });
    wrap.append(name, select);
    return wrap;
  },

  openFxMenu(anchor) {
    let menu = document.getElementById("fxAddMenu");
    if (menu) {
      menu.remove();
    }
    menu = document.createElement("div");
    menu.id = "fxAddMenu";
    menu.className = "fx-add-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    FX_TYPES.forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = entry.label;
      button.addEventListener("click", () => {
        this.addFx(this.activeId, entry.type);
        menu.hidden = true;
      });
      menu.append(button);
    });
    document.body.append(menu);
    if (!this._fxMenuOutsideBound) {
      this._fxMenuOutsideBound = true;
      window.addEventListener(
        "pointerdown",
        (event) => {
          const open = document.getElementById("fxAddMenu");
          if (!open || open.hidden || open.contains(event.target)) {
            return;
          }
          if (event.target.closest?.("#fxAddFirst, .fx-add-more")) {
            return;
          }
          open.hidden = true;
        },
        true
      );
    }
    menu.hidden = false;
    // Center inside the track input panel so the menu isn't clipped by the rack edge.
    const panel =
      document.getElementById("trackInputPanel") ||
      document.querySelector(".sampler-rack");
    const panelRect = panel?.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const width = menuRect.width || 140;
    const height = menuRect.height || 160;
    let left;
    let top;
    if (panelRect) {
      left = panelRect.left + (panelRect.width - width) / 2;
      top = panelRect.top + (panelRect.height - height) / 2;
    } else {
      const rect = anchor.getBoundingClientRect();
      left = rect.left + (rect.width - width) / 2;
      top = rect.top - height - 4;
    }
    const pad = 8;
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  },

  bindFxChainUi() {
    const emptyBtn = document.getElementById("fxAddFirst");
    emptyBtn?.addEventListener("click", () => this.openFxMenu(emptyBtn));
    this.syncFxChainUi();
  },
};
