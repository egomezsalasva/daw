import { samplettePlay, sampletteFrame, sampletteVolume } from "./dom.js";

export const youtubeApi = {
  ytEmbedUrl(videoId, { start = 0, autoplay = false, mute = false } = {}) {
    const origin =
      window.location.origin && window.location.origin !== "null"
        ? window.location.origin
        : "https://samplette.io";
    const params = new URLSearchParams({
      rel: "0",
      modestbranding: "1",
      controls: "0",
      enablejsapi: "1",
      playsinline: "1",
      origin,
      autoplay: autoplay ? "1" : "0",
      mute: mute ? "1" : "0",
    });
    if (start > 0) {
      params.set("start", String(Math.floor(start)));
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}?${params}`;
  },

  loadYt(videoId, options = {}) {
    if (!sampletteFrame || !videoId) {
      return;
    }
    this.ytDuration =
      this.normalizeDuration(this.sample?.duration) ||
      this.normalizeDuration(this.ytDuration);
    sampletteFrame.src = this.ytEmbedUrl(videoId, options);
    sampletteFrame.dataset.videoId = videoId;
    sampletteFrame.hidden = false;
    this.startTransportTick();
  },

  ytCommand(func, args = []) {
    if (!sampletteFrame?.contentWindow || !this.sample?.youtubeId) {
      return;
    }
    if (func === "getDuration" || func === "getCurrentTime") {
      this.ytPendingGetter = func;
    }
    sampletteFrame.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      this.ytOrigin
    );
  },

  ytListen() {
    if (!sampletteFrame?.contentWindow) {
      return;
    }
    sampletteFrame.contentWindow.postMessage(
      JSON.stringify({ event: "listening", id: "samplette" }),
      this.ytOrigin
    );
    this.ytCommand("addEventListener", ["onStateChange"]);
    this.ytCommand("addEventListener", ["onVideoProgress"]);
    this.ytCommand("getDuration");
    this.applyPreviewVolume();
    this.applyMatchPlaybackRate();
  },

  startYtTimePoll() {
    this.stopYtTimePoll();
    this.ytTimePoll = setInterval(() => {
      if (this.recording || this.isLoaded() || !this.sample?.youtubeId) {
        return;
      }
      this.ytCommand("getCurrentTime");
      if (!(this.ytDuration > 0)) {
        this.ytCommand("getDuration");
      }
    }, 250);
  },

  stopYtTimePoll() {
    if (this.ytTimePoll != null) {
      clearInterval(this.ytTimePoll);
      this.ytTimePoll = null;
    }
  },

  applyPreviewVolume() {
    if (this.isLoaded() || !sampletteVolume) {
      return;
    }
    const volume = Math.round((Number(sampletteVolume.value) || 0) * 100);
    this.ytCommand("setVolume", [volume]);
    if (volume <= 0) {
      this.ytCommand("mute");
    } else {
      this.ytCommand("unMute");
    }
  },

  onYtMessage(event) {
    if (
      event.origin !== "https://www.youtube-nocookie.com" &&
      event.origin !== "https://www.youtube.com"
    ) {
      return;
    }
    let data = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (!data || typeof data !== "object" || this.isLoaded()) {
      return;
    }
    if (data.event === "onReady" || data.event === "initialDelivery") {
      this.ytListen();
      this.startYtTimePoll();
      return;
    }
    if (data.event === "infoDelivery" && data.info != null) {
      if (typeof data.info === "number") {
        if (this.ytPendingGetter === "getDuration") {
          this.ytDuration = data.info;
          this.ytPendingGetter = null;
        } else {
          this.ytCurrentTime = data.info;
          if (this.ytPendingGetter === "getCurrentTime") {
            this.ytPendingGetter = null;
          }
        }
        if (!this.scrubbing) {
          this.syncTransportUi();
        }
        return;
      }
      if (typeof data.info.currentTime === "number") {
        this.ytCurrentTime = data.info.currentTime;
        if (!this.scrubbing) {
          this.syncTransportUi();
        }
      }
      if (typeof data.info.duration === "number" && data.info.duration > 0) {
        this.ytDuration = data.info.duration;
        this.syncTransportUi();
      }
      if (typeof data.info.playerState === "number" && !this.recording) {
        this.playing = data.info.playerState === 1;
        samplettePlay?.classList.toggle("is-active", this.playing);
      }
      return;
    }
    if (data.event === "onVideoProgress" && typeof data.info === "number") {
      this.ytCurrentTime = data.info;
      if (!this.scrubbing) {
        this.syncTransportUi();
      }
      return;
    }
    if (data.event === "onStateChange" && !this.recording) {
      const state =
        typeof data.info === "number" ? data.info : data.info?.playerState;
      this.playing = state === 1;
      samplettePlay?.classList.toggle("is-active", this.playing);
      if (!(this.ytDuration > 0)) {
        this.ytCommand("getDuration");
      }
    }
  },

  /**
   * Put a download snapshot on <audio>. Partial keeps fetching/% going;
   * final clears the download UI.
   */
};
