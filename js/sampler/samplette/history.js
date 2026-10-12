import { sampletteHistory } from "./dom.js";

export const historyApi = {
  stopHistoryMarquee() {
    for (const row of this.historyMarqueeRows) {
      try {
        row.anim?.cancel();
      } catch {
        // Ignore.
      }
      row.anim = null;
      row.wrap.classList.remove("is-sliding");
      row.text.style.display = "";
      row.text.style.maxWidth = "";
      row.text.style.overflow = "";
      row.text.style.textOverflow = "";
      row.text.style.transform = "";
    }
    this.historyMarqueeRows = [];
    this.historyMarqueeItem = null;
  },

  startHistoryMarquee(item) {
    if (!item || this.historyMarqueeItem === item) {
      return;
    }
    this.stopHistoryMarquee();
    this.historyMarqueeItem = item;
    const rows = [
      {
        wrap: item.querySelector(".samplette-history-item-title"),
        text: item.querySelector(".samplette-history-item-title-text"),
        anim: null,
      },
      {
        wrap: item.querySelector(".samplette-history-item-sub"),
        text: item.querySelector(".samplette-history-item-sub-text"),
        anim: null,
      },
    ].filter((row) => row.wrap && row.text);

    for (const row of rows) {
      row.wrap.classList.add("is-sliding");
      row.text.style.display = "inline-block";
      row.text.style.maxWidth = "none";
      row.text.style.overflow = "visible";
      row.text.style.textOverflow = "clip";
      const overflow = Math.ceil(row.text.scrollWidth - row.wrap.clientWidth);
      if (overflow <= 1) {
        row.wrap.classList.remove("is-sliding");
        row.text.style.display = "";
        row.text.style.maxWidth = "";
        row.text.style.overflow = "";
        row.text.style.textOverflow = "";
        continue;
      }
      const duration = Math.max(2200, Math.min(12000, (overflow / 40) * 1000));
      row.anim = row.text.animate(
        [
          { transform: "translateX(0)" },
          { transform: `translateX(-${overflow}px)` },
        ],
        {
          duration,
          delay: 200,
          easing: "linear",
          direction: "alternate",
          iterations: Infinity,
        }
      );
      this.historyMarqueeRows.push(row);
    }
  },

  syncHistory() {
    if (!sampletteHistory) {
      return;
    }
    const show = !this.filtersOpen && this.history.length > 0;
    const currentId = this.sample?.id;
    const fingerprint = `${show ? 1 : 0}|${currentId ?? ""}|${this.history
      .map(
        (entry) =>
          `${entry.id}\t${entry.title || ""}\t${entry.artist || ""}\t${entry.channel || ""}\t${entry.release || ""}`
      )
      .join("\n")}`;
    if (fingerprint === this.historyFingerprint) {
      sampletteHistory.toggleAttribute("hidden", !show);
      return;
    }
    this.historyFingerprint = fingerprint;
    this.stopHistoryMarquee();
    sampletteHistory.toggleAttribute("hidden", !show);
    if (!show) {
      sampletteHistory.innerHTML = "";
      return;
    }
    const items = this.history
      .map((entry) => {
        const title = this.escapeHtml(entry.title || "Untitled");
        const sub = this.escapeHtml(
          entry.artist || entry.channel || entry.release || ""
        );
        const current = entry.id === currentId ? " is-current" : "";
        return `<button type="button" class="samplette-history-item${current}" data-history-id="${this.escapeHtml(String(entry.id))}" title="${title}">
          <span class="samplette-history-item-title"><span class="samplette-history-item-title-text">${title}</span></span>
          ${sub ? `<span class="samplette-history-item-sub"><span class="samplette-history-item-sub-text">${sub}</span></span>` : ""}
        </button>`;
      })
      .join("");
    sampletteHistory.innerHTML = `<div class="samplette-history-title">History</div><div class="samplette-history-list">${items}</div>`;
  },

  rememberSample(sample) {
    if (!sample?.id) {
      return;
    }
    this.recentIds = [
      sample.id,
      ...this.recentIds.filter((id) => id !== sample.id),
    ].slice(0, 64);
    this.history = [
      sample,
      ...this.history.filter((entry) => entry.id !== sample.id),
    ].slice(0, 40);
  },
};
