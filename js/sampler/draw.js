import { waveformCanvas, waveformCtx } from "./dom.js";
import { Library } from "../library.js";

export const drawApi = {
  sizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = waveformCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (waveformCanvas.width !== width || waveformCanvas.height !== height) {
      waveformCanvas.width = width;
      waveformCanvas.height = height;
    }
  },
  draw() {
    this.sizeCanvas();
    const { width, height } = waveformCanvas;
    waveformCtx.clearRect(0, 0, width, height);

    if (this.buffer) {
      this.drawPeaks(this.peaksForWidth(width), width, height);
      this.drawChunks(width, height);
      this.drawTransients(width, height);
      this.drawPlayhead(width, height);
      return;
    }

    if (this.previewPeaks && this.previewPeaks.length > 0) {
      this.drawPeaks(this.previewPeaks, width, height);
      this.drawPlayhead(width, height);
    }
  },
  peaksForWidth(width) {
    const view = this.viewRange();
    if (
      this.cachedPeaks &&
      this.cachedPeaks.width === width &&
      this.cachedPeaks.buffer === this.buffer &&
      this.cachedPeaks.start === view.start &&
      this.cachedPeaks.end === view.end
    ) {
      return this.cachedPeaks.columns;
    }
    const columns = this.computePeaks(this.buffer, width, view.start, view.end);
    this.cachedPeaks = {
      width,
      buffer: this.buffer,
      start: view.start,
      end: view.end,
      columns,
    };
    return columns;
  },
  computePeaks(buffer, width, viewStart, viewEnd) {
    const channels = [];
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      channels.push(buffer.getChannelData(channel));
    }
    const span = Math.max(1, viewEnd - viewStart);
    const columns = new Array(width);
    for (let x = 0; x < width; x += 1) {
      const start = viewStart + Math.floor((x / width) * span);
      const end = Math.max(
        start + 1,
        viewStart + Math.floor(((x + 1) / width) * span)
      );
      let min = 1;
      let max = -1;
      for (let i = start; i < end && i < buffer.length; i += 1) {
        for (let channel = 0; channel < channels.length; channel += 1) {
          const value = channels[channel][i];
          if (value < min) {
            min = value;
          }
          if (value > max) {
            max = value;
          }
        }
      }
      columns[x] = { min, max };
    }
    return columns;
  },
  drawPeaks(peaks, width, height) {
    const mid = height / 2;
    waveformCtx.fillStyle = "#c45a4c";
    const exact = peaks.length === width;
    for (let x = 0; x < width; x += 1) {
      const index = exact
        ? x
        : Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length));
      const column = peaks[index];
      const top = mid + column.min * mid;
      const bottom = mid + column.max * mid;
      waveformCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  },
  drawChunks(width, height) {
    if (!this.buffer) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const ranges = this.sliceRanges();
    waveformCtx.font = `600 ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    waveformCtx.textBaseline = "top";
    const view = this.viewRange();
    for (let i = 0; i < ranges.length; i += 1) {
      const range = ranges[i];
      if (range.end <= view.start || range.start >= view.end) {
        continue;
      }
      const x = this.xOfSample(range.start, width);
      const chunkWidth = Math.max(1, this.xOfSample(range.end, width) - x);
      const selected =
        this.dragTransient && this.selectedChunk === this.dragTransient.from
          ? this.dragTransient.current
          : this.selectedChunk;
      const origin =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.dragTransient.from
          : range.start;
      const playingHere =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === Library.selectedId &&
        (this.playBinding.start === origin ||
          this.playBinding.start === range.start);
      if (selected === range.start) {
        waveformCtx.fillStyle = "rgba(232, 210, 120, 0.2)";
        waveformCtx.fillRect(x, 0, chunkWidth, height);
      }
      if (playingHere) {
        waveformCtx.fillStyle = "rgba(74, 122, 74, 0.4)";
        waveformCtx.fillRect(x, 0, chunkWidth, height);
      }
      const key = this.chunkKeys[origin] || this.chunkKeys[range.start];
      const pitches = this.pitchBindingsFor(origin);
      let textY = 4 * dpr;
      const textX = x + 4 * dpr;
      const line = 13 * dpr;
      waveformCtx.font = `500 ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const playing = playingHere && this.playBinding.start === origin;
      if (key) {
        this.drawKeyLabel(
          key.toUpperCase(),
          textX,
          textY,
          playing && !this.playBinding.pitched
        );
        textY += line;
      }
      pitches.forEach((binding) => {
        const interval =
          binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
        this.drawKeyLabel(
          `${binding.letter.toUpperCase()} (${interval})`,
          textX,
          textY,
          playing &&
            this.playBinding.pitched &&
            this.playBinding.semitone === binding.semitone
        );
        textY += line;
      });
    }
  },
  drawKeyLabel(text, x, y, active) {
    const dpr = window.devicePixelRatio || 1;
    if (active) {
      const pad = 2 * dpr;
      const width = waveformCtx.measureText(text).width;
      waveformCtx.fillStyle = "rgba(74, 122, 74, 0.55)";
      waveformCtx.fillRect(x - pad, y - pad, width + pad * 2, 12 * dpr);
    }
    waveformCtx.fillStyle = active ? "#d8f0d0" : "#c8b86a";
    waveformCtx.fillText(text, x, y);
  },
  drawTransients(width, height) {
    if (!this.buffer || this.transients.length === 0) {
      return;
    }
    const mark = Math.max(2, Math.round(width / 700));
    for (let i = 0; i < this.transients.length; i += 1) {
      const sample = this.markerSample(this.transients[i]);
      if (sample <= 0) {
        continue;
      }
      const x = Math.floor(this.xOfSample(sample, width));
      if (x < 0 || x > width) {
        continue;
      }
      const dragging =
        this.dragTransient && this.transients[i] === this.dragTransient.from;
      const selected =
        !dragging && this.selectedTransient === this.transients[i];
      waveformCtx.fillStyle = dragging
        ? "#f2e6a8"
        : selected
          ? "#f2e6a8"
          : "rgba(232, 210, 120, 0.9)";
      waveformCtx.fillRect(
        x,
        0,
        dragging || selected ? mark + 1 : mark,
        height
      );
    }
  },
  drawPlayhead(width, height) {
    if (!this.playing || !this.buffer) {
      return;
    }
    if (this.playBinding && this.playBinding.takeId !== Library.selectedId) {
      return;
    }
    const sample = this.playbackProgress() * this.buffer.length;
    const x = Math.floor(this.xOfSample(sample, width));
    if (x < 0 || x > width) {
      return;
    }
    waveformCtx.fillStyle = "#f2f2f2";
    waveformCtx.fillRect(x, 0, Math.max(2, width / 400), height);
  },
  drawLive() {
    if (!this.analyser || !this.liveData) {
      return;
    }

    this.sizeCanvas();
    const { width, height } = waveformCanvas;
    this.analyser.getFloatTimeDomainData(this.liveData);
    const data = this.liveData;
    if (this.previewSamples) {
      let min = 1;
      let max = -1;
      for (let i = 0; i < data.length; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
        if (i % 64 === 0) {
          this.previewSamples.push(value);
        }
      }
      if (this.previewPeaks) {
        this.previewPeaks.push({ min, max });
      }
    }
    waveformCtx.clearRect(0, 0, width, height);
    waveformCtx.fillStyle = "#c45a4c";

    const mid = height / 2;
    const step = data.length / width;
    for (let x = 0; x < width; x += 1) {
      const start = Math.floor(x * step);
      const end = Math.max(start + 1, Math.floor((x + 1) * step));
      let min = 1;
      let max = -1;
      for (let i = start; i < end; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
      }
      const top = mid + min * mid;
      const bottom = mid + max * mid;
      waveformCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }

    this.liveRaf = requestAnimationFrame(() => this.drawLive());
  },
};
