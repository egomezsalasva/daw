import { Rack } from "../rack.js";
import { formatSeconds } from "../../shared/util.js";
import { audioMeta } from "./dom.js";
import { escapeHtml, formatMetaValue, formatRecordedAt } from "./util.js";

export const metaPanelApi = {
  metaRowHtml(label, value, { href = null } = {}) {
    const text = formatMetaValue(value);
    if (!text && text !== "0") {
      return "";
    }
    const content = href
      ? `<a class="audio-meta-link" href="${escapeHtml(href)}" target="_blank" rel="noreferrer noopener">${escapeHtml(text)}</a>`
      : escapeHtml(text);
    return `<div class="audio-meta-row" title="${escapeHtml(text)}">
      <span class="audio-meta-label">${escapeHtml(label)}</span>
      <span class="audio-meta-value">${content}</span>
    </div>`;
  },

  syncMetaPanel() {
    if (!audioMeta) {
      return;
    }
    const item = this.items.find(
      (entry) => String(entry.id) === String(this.selectedId)
    );
    if (!item) {
      audioMeta.innerHTML = `<p class="audio-meta-empty">Select a sample recording</p>`;
      return;
    }
    const meta = item.meta || {};
    const recorded =
      formatRecordedAt(item.recordedAt) ||
      (item.recordedAt ? String(item.recordedAt) : "");
    const bpm = meta.bpm != null && meta.bpm !== "" ? `${meta.bpm} BPM` : null;
    const cover = meta.cover
      ? `<img class="audio-meta-cover" src="${escapeHtml(meta.cover)}" alt="" />`
      : "";
    const title = meta.title || item.name;
    const openLink = meta.youtubeId
      ? `<button type="button" class="audio-meta-open" data-open-samplette="${escapeHtml(String(item.id))}">View source</button>`
      : "";
    const rows = [
      this.metaRowHtml("Artist", meta.artist),
      this.metaRowHtml("Release", meta.release),
      this.metaRowHtml("Year", meta.year),
      this.metaRowHtml("Key", meta.key),
      this.metaRowHtml("Tempo", bpm),
      this.metaRowHtml("Genre", meta.genres),
      this.metaRowHtml("Style", meta.styles),
      this.metaRowHtml("Region", meta.country),
      this.metaRowHtml("Label", meta.label),
      this.metaRowHtml("Channel", meta.channel),
      this.metaRowHtml("Source", meta.source),
      this.metaRowHtml("Length", formatSeconds(item.duration || 0)),
      this.metaRowHtml("Recorded", recorded || "—"),
    ]
      .filter(Boolean)
      .join("");
    audioMeta.innerHTML = `${cover}
      <div class="audio-meta-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
      <div class="audio-meta-sample-recording" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
      ${openLink}
      <div class="audio-meta-body">${rows}</div>`;
  },

  async openSampleRecordingInSamplette(sampleRecordingId) {
    const item = this.items.find(
      (entry) => String(entry.id) === String(sampleRecordingId)
    );
    if (!item?.meta?.youtubeId) {
      return;
    }
    Rack.setTab("sources");
    Rack.setSource("samplette");
    const { Samplette } = await import("../samplette/index.js");
    await Samplette.openFromSampleRecordingMeta(item.meta);
  },
};
