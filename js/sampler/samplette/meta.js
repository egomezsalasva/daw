import { sampletteStatus, sampletteMeta } from "./dom.js";

export const metaApi = {
  sampleLabel() {
    if (!this.sample) {
      return "Samplette";
    }
    return this.sample.title || "Samplette";
  },

  /** Plain take metadata from the current Samplette song. */

  takeMetaFromSample(sample = this.sample) {
    if (!sample) {
      return { source: "samplette" };
    }
    const artist =
      sample.artist ||
      (Array.isArray(sample.artists)
        ? sample.artists.filter(Boolean).join(", ")
        : "") ||
      null;
    return {
      id: sample.id ?? null,
      sampletteId: sample.id ?? null,
      title: sample.title || null,
      artist,
      release: sample.release || null,
      year: sample.year ?? null,
      key: sample.key || null,
      tempo: sample.tempo ?? sample.bpm ?? null,
      genres: sample.genres || null,
      styles: sample.styles || null,
      country: sample.country || null,
      label: sample.label || sample.labels || null,
      channel: sample.channel || null,
      coverImage: sample.coverImage || sample.thumb || null,
      thumb: sample.thumb || sample.coverImage || null,
      youtubeId: sample.youtubeId || null,
      discogsUri: sample.discogsUri || null,
      duration: Number(sample.duration) || 0,
      url: sample.url || null,
      source: "samplette",
    };
  },

  /** Rebuild a Samplette sample entry from persisted take meta. */

  sampleFromTakeMeta(meta) {
    if (!meta?.youtubeId) {
      return null;
    }
    const id = meta.sampletteId || meta.id || meta.youtubeId;
    return {
      id,
      title: meta.title || "Samplette",
      artist: meta.artist || null,
      release: meta.release || null,
      year: meta.year ?? null,
      key: meta.key || null,
      tempo: meta.bpm ?? meta.tempo ?? null,
      genres: meta.genres || null,
      styles: meta.styles || null,
      country: meta.country || null,
      label: meta.label || null,
      channel: meta.channel || "",
      coverImage: meta.cover || meta.coverImage || null,
      thumb:
        meta.thumb ||
        meta.cover ||
        `https://i.ytimg.com/vi/${meta.youtubeId}/hqdefault.jpg`,
      youtubeId: meta.youtubeId,
      discogsUri: meta.discogsUri || null,
      duration: Number(meta.duration) || 0,
      url: meta.url || `https://www.youtube.com/watch?v=${meta.youtubeId}`,
    };
  },

  setStatus(text) {
    if (sampletteStatus) {
      sampletteStatus.textContent = text;
    }
  },

  formatViews(views) {
    if (views == null || views === "") {
      return null;
    }
    const n = Number(views);
    if (!Number.isFinite(n)) {
      return String(views);
    }
    return n.toLocaleString();
  },

  escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  metaRow(label, value, { href = null, title = null } = {}) {
    if (value == null || value === "") {
      return "";
    }
    const text = Array.isArray(value)
      ? value.filter(Boolean).join(", ")
      : value;
    if (!text && text !== 0) {
      return "";
    }
    const display = this.escapeHtml(text);
    const safeTitle = this.escapeHtml(title || text);
    const content = href
      ? `<a class="samplette-meta-link" href="${this.escapeHtml(href)}" target="_blank" rel="noreferrer noopener">${display}</a>`
      : display;
    return `<div class="samplette-meta-row" title="${safeTitle}">
      <span class="samplette-meta-label">${label}</span>
      <span class="samplette-meta-value">${content}</span>
    </div>`;
  },

  syncMeta() {
    if (!sampletteMeta) {
      return;
    }
    const show = Boolean(this.sample) && !this.filtersOpen;
    sampletteMeta.toggleAttribute("hidden", !show);
    if (!show || !this.sample) {
      sampletteMeta.innerHTML = "";
      this.syncHistory();
      return;
    }
    const s = this.sample;
    const cover = s.coverImage || s.thumb;
    let coverHtml = "";
    if (cover) {
      const img = `<img class="samplette-meta-cover" src="${this.escapeHtml(cover)}" alt="" />`;
      coverHtml = s.discogsUri
        ? `<a class="samplette-meta-cover-link" href="${this.escapeHtml(s.discogsUri)}" target="_blank" rel="noreferrer noopener">${img}</a>`
        : `<div class="samplette-meta-cover-link">${img}</div>`;
    }
    const bodyHtml = [
      `<div class="samplette-meta-title" title="${this.escapeHtml(s.title || "")}">${this.escapeHtml(s.title || "")}</div>`,
      this.metaRow("Artist", s.artist),
      this.metaRow("Release", s.release),
      this.metaRow("Year", s.year),
      this.metaRow("Channel", s.channel, { href: s.channelUrl }),
      this.metaRow("Views", this.formatViews(s.views)),
      this.metaRow("Key", s.key),
      this.metaRow("Tempo", s.tempo != null ? `${s.tempo} BPM` : null),
      (() => {
        if (!this.auditionMatchOn) {
          return "";
        }
        const rate = this.matchPlaybackRate();
        const target = this.matchTargetBpm();
        if (!(rate > 0) || !(target > 0) || Math.abs(rate - 1) < 0.005) {
          return "";
        }
        const landed = this.matchLandedKeyLabel();
        const label = landed
          ? `${landed} @ ${Math.round(target)} BPM`
          : `${Math.round(target)} BPM`;
        return this.metaRow("At match", `${label} · ×${rate.toFixed(2)}`);
      })(),
      this.metaRow("Genre", s.genres),
      this.metaRow("Style", s.styles),
      this.metaRow("Region", s.country),
      this.metaRow("Label", s.label || s.labels),
      this.metaRow("Copyright", s.copyright),
    ]
      .filter(Boolean)
      .join("");
    sampletteMeta.innerHTML = `${coverHtml}<div class="samplette-meta-body">${bodyHtml}</div>`;
    this.syncHistory();
  },
};
