import { Nts } from "../nts.js";
import { Sampler } from "../editor/core.js";
import { formatSeconds } from "../../shared/util.js";
import {
  sampletteAudio,
  samplettePlay,
  sampletteTime,
  sampletteFrame,
  samplettePos,
} from "./dom.js";

export const playbackApi = {
  waitForAudioEvent(type, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn) => (event) => {
        if (done) {
          return;
        }
        done = true;
        sampletteAudio.removeEventListener(type, onOk);
        sampletteAudio.removeEventListener("error", onErr);
        clearTimeout(timer);
        fn(event);
      };
      const onOk = finish(() => resolve());
      const onErr = finish(() => reject(new Error("Samplette audio failed")));
      const timer = setTimeout(
        finish(() => reject(new Error("Samplette audio timed out"))),
        timeoutMs
      );
      sampletteAudio.addEventListener(type, onOk);
      sampletteAudio.addEventListener("error", onErr);
    });
  },

  async seekAudioTo(time) {
    const target = Math.max(0, Number(time) || 0);
    if (!sampletteAudio) {
      return;
    }
    if (sampletteAudio.readyState < 1) {
      await Promise.race([
        this.waitForAudioEvent("loadedmetadata", 8000).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);
    }
    if (Math.abs((sampletteAudio.currentTime || 0) - target) < 0.05) {
      return;
    }
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) {
          return;
        }
        done = true;
        sampletteAudio.removeEventListener("seeked", finish);
        resolve();
      };
      sampletteAudio.addEventListener("seeked", finish);
      try {
        sampletteAudio.currentTime = target;
      } catch {
        finish();
        return;
      }
      setTimeout(finish, 1200);
    });
    this.syncTransportUi();
  },

  startTransportTick() {
    this.stopTransportTick();
    const tick = () => {
      if (
        !this.scrubbing &&
        (this.isLoaded() || this.audioMode === "preview" || this.fetching)
      ) {
        this.syncTransportUi();
      } else if (this.fetching) {
        this.syncBufferedUi();
      }
      this.transportRaf = requestAnimationFrame(tick);
    };
    this.transportRaf = requestAnimationFrame(tick);
  },

  stopTransportTick() {
    if (this.transportRaf != null) {
      cancelAnimationFrame(this.transportRaf);
      this.transportRaf = null;
    }
  },

  async playLoaded(seekTo) {
    if (!this.canUseLoadedAudio()) {
      return false;
    }
    if (!(await this.ensureAudioCanPlay())) {
      this.setStatus("Audio not ready yet");
      return false;
    }
    const duration = Number(sampletteAudio.duration) || 0;
    let target = Math.max(0, Number(seekTo) || 0);
    // Stay inside the currently attached chunk.
    if (!(duration > 0) || target >= duration - 0.05) {
      target = 0;
    } else {
      target = Math.min(target, Math.max(0, duration - 0.05));
    }
    try {
      if (Math.abs((Number(sampletteAudio.currentTime) || 0) - target) > 0.15) {
        await this.seekAudioTo(target);
      }
      await Sampler.context().resume();
      Sampler.connectElement(sampletteAudio);
      this.applyMatchPlaybackRate();
      await sampletteAudio.play();
      this.playing = true;
      this.startWave();
      this.startTransportTick();
      const pct = Math.round(Math.max(0, this.downloadRatio) * 100);
      const rate =
        this.auditionMatchOn && !this.auditionRatePaused
          ? this.matchPlaybackRate()
          : null;
      const rateNote =
        rate != null && Math.abs(rate - 1) > 0.005
          ? ` · ×${rate.toFixed(2)}→${Math.round(this.matchTargetBpm())}`
          : "";
      this.setStatus(
        this.fetching
          ? `Playing · ${pct}%${rateNote} · ${this.sampleLabel()}`
          : `Playing${rateNote} · ${this.sampleLabel()}`
      );
      this.syncUi();
      return true;
    } catch (error) {
      this.playing = false;
      this.setStatus(error.message || "Playback failed");
      this.syncUi();
      return false;
    }
  },

  async play() {
    if (this.recording) {
      return;
    }
    Nts.stopRadio();
    this.pendingPlay = true;
    samplettePlay?.classList.toggle("is-active", true);

    // Force-attach whatever bytes we already have, then play that slice.
    if (
      this.fetching &&
      !this.canUseLoadedAudio() &&
      this.latestPartial &&
      !this.attachLock
    ) {
      await this.maybeAttachPartial(this.latestPartial, this.sample?.youtubeId);
    }

    if (this.canUseLoadedAudio()) {
      // Play the attached slice from the start of what's available (or resume).
      const t = Number(sampletteAudio.currentTime) || 0;
      const duration = Number(sampletteAudio.duration) || 0;
      const startAt = t > 0.05 && t < duration - 0.1 ? t : 0;
      await this.playLoaded(startAt);
      return;
    }

    if (this.fetching) {
      this.setStatus(`Fetching · play when ready… · ${this.sampleLabel()}`);
      this.syncUi();
      return;
    }

    this.pendingPlay = false;
    if (this.sample?.youtubeId) {
      this.audioMode = "preview";
      if (
        !sampletteFrame?.src ||
        sampletteFrame.dataset.videoId !== this.sample.youtubeId
      ) {
        this.loadYt(this.sample.youtubeId, {
          start: this.ytCurrentTime || 0,
          autoplay: true,
          mute: false,
        });
      } else {
        this.ytCommand("playVideo");
      }
      this.applyMatchPlaybackRate();
      this.playing = true;
      this.syncUi();
    }
  },

  stopPlayback() {
    this.pendingPlay = false;
    if (this.isLoaded()) {
      try {
        sampletteAudio?.pause();
      } catch {
        // Ignore.
      }
      this.stopWave();
      // While paused, pull in any newer downloaded chunk.
      if (this.latestPartial && this.latestPartial.size > this.attachedBytes) {
        const at = Number(sampletteAudio.currentTime) || this.playFromAt;
        Promise.resolve(
          this.attachBlob(this.latestPartial, {
            videoId: this.sample?.youtubeId,
            startAt: at,
            final: this.downloadRatio >= 0.995 && !this.fetching,
          })
        ).catch(() => {});
      }
    } else {
      this.ytCommand("pauseVideo");
    }
    this.playing = false;
    this.syncTransportUi();
    this.syncUi();
  },

  async togglePlay() {
    if (this.recording) {
      await this.toggleRecord();
      return;
    }
    // One click pauses whether we're playing or only queued (pendingPlay).
    if (this.playing || this.pendingPlay || !sampletteAudio?.paused) {
      this.stopPlayback();
      return;
    }
    await this.play();
  },

  async pause() {
    if (this.recording) {
      await this.stopRecord();
    }
    this.stopPlayback();
  },

  scrubToRatio(ratio) {
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    let { duration } = this.currentPlayback();
    if (!(duration > 0)) {
      if (this.audioMode === "preview") {
        this.ytCommand("getDuration");
      }
      duration =
        this.normalizeDuration(this.ytDuration) ||
        this.normalizeDuration(this.sample?.duration);
    }
    if (!(duration > 0)) {
      return;
    }
    const next = clamped * duration;
    this.playFromAt = next;
    if (this.isLoaded() && sampletteAudio) {
      try {
        sampletteAudio.currentTime = next;
      } catch {
        // Ignore.
      }
    } else if (this.fetching) {
      this.ytCurrentTime = next;
    } else if (this.audioMode === "preview" || this.sample?.youtubeId) {
      this.ytCurrentTime = next;
      this.ytCommand("seekTo", [next, true]);
      if (this.playing) {
        this.ytCommand("playVideo");
      }
    }
    if (samplettePos) {
      samplettePos.textContent = `${formatSeconds(next)} / ${formatSeconds(duration)}`;
    }
    if (sampletteTime && !this.recording) {
      sampletteTime.textContent = formatSeconds(next);
    }
  },

  waitUntilPlaying() {
    if (!sampletteAudio.paused && sampletteAudio.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const onPlaying = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Samplette audio failed"));
      };
      const cleanup = () => {
        sampletteAudio.removeEventListener("playing", onPlaying);
        sampletteAudio.removeEventListener("error", onError);
      };
      sampletteAudio.addEventListener("playing", onPlaying);
      sampletteAudio.addEventListener("error", onError);
    });
  },
};
