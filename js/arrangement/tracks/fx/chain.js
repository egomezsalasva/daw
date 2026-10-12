import { Sampler } from "../../../sampler/editor/core.js";
import { FX_TYPES, nextFxId, defaultParams } from "./types.js";
import {
  makeDistortionCurve,
  buildImpulse,
  createAutotuneNode,
} from "./nodes.js";

export const fxChainApi = {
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
};
