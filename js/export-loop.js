import { Tracks } from "./tracks/core.js";
import { Transport } from "./transport.js";
import { Song } from "./song.js";

function floatTo16(channel) {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, channel[i]));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

function encodeMp3(buffer, kbps = 192) {
  const lame = globalThis.lamejs;
  if (!lame?.Mp3Encoder) {
    throw new Error("MP3 encoder is not loaded");
  }
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const left = floatTo16(buffer.getChannelData(0));
  const right = channels > 1 ? floatTo16(buffer.getChannelData(1)) : left;
  const encoder = new lame.Mp3Encoder(channels, sampleRate, kbps);
  const block = 1152;
  const parts = [];
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const r = right.subarray(i, i + block);
    const chunk =
      channels > 1 ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (chunk?.length) {
      parts.push(chunk);
    }
  }
  const tail = encoder.flush();
  if (tail?.length) {
    parts.push(tail);
  }
  return new Blob(parts, { type: "audio/mpeg" });
}

function safeFileName(name) {
  const base = String(name || "loop")
    .trim()
    .replace(/[^\w\-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return `${base || "loop"}.mp3`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Bounce the loop/repeat region and download as MP3. */
export async function exportLoopAsMp3() {
  const loopStart = Math.min(Transport.loopStart, Transport.loopEnd);
  const loopEnd = Math.max(Transport.loopStart, Transport.loopEnd);
  const beats = Math.max(0.25, loopEnd - loopStart);
  const bpm = Math.max(20, Number(Transport.bpm) || 120);
  const durationSec = (beats * 60) / bpm;
  const sampleRate = 44100;
  const length = Math.max(1, Math.ceil(durationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, length, sampleRate);
  const graphs = [];

  Tracks.ids.forEach((id) => {
    if (Tracks.muted[id]) {
      return;
    }
    const gain = ctx.createGain();
    gain.gain.value = Tracks.volumeGain(id);
    gain.connect(ctx.destination);
    const fx = Tracks.buildFxGraph?.(id, ctx, { offline: true }) || null;
    if (fx) {
      fx.output.connect(gain);
      graphs.push(fx);
    }
    const dest = fx ? fx.input : gain;
    const trackClips = Tracks.clips[id] || [];
    trackClips.forEach((clip) => {
      if (!clip?.buffer) {
        return;
      }
      Tracks.scheduleClipPlayback(clip, trackClips, {
        ctx,
        bpm,
        beatNow: loopStart,
        loopEnd,
        now: 0,
        dest,
        collect: false,
      });
    });
  });

  let rendered;
  try {
    rendered = await ctx.startRendering();
  } finally {
    graphs.forEach((graph) => {
      try {
        graph.dispose?.();
      } catch {
        // Ignore.
      }
    });
  }

  const blob = encodeMp3(rendered);
  downloadBlob(blob, safeFileName(Song.name || "loop"));
  return blob;
}

export function bindExportLoop() {
  const button = document.getElementById("songExportMp3");
  if (!button) {
    return;
  }
  button.addEventListener("click", async () => {
    if (button.disabled) {
      return;
    }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "…";
    try {
      await exportLoopAsMp3();
    } catch (error) {
      console.error(error);
      window.alert(error?.message || "Could not export MP3");
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
