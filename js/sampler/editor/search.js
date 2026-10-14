import { SampleRecordings } from "../sample-recordings/index.js";
import { playbackApi } from "./playback.js";
import { normalizeTag, normalizeTagList, readTagMap } from "./tags.js";
import { samplerDrop } from "./dom.js";

export const searchApi = {
  toggleTagSearch() {
    if (this.searchOpen) {
      this.closeTagSearch();
      return;
    }
    this.openTagSearch();
  },

  openTagSearch() {
    this.closeBatchPanel?.();
    this.searchOpen = true;
    SampleRecordings.stash?.();
    this.searchTag = null;
    this.syncTagSearchUi();
  },

  closeTagSearch() {
    if (!this.searchOpen) {
      return;
    }
    this.searchOpen = false;
    this.syncTagSearchUi();
  },

  /** Slice-tag map for one library item (live editor wins for the open sample). */
  sliceTagsForItem(item) {
    if (!item) {
      return {};
    }
    const fromDisk = readTagMap(item.map?.sliceTags);
    if (String(item.id) === String(SampleRecordings.selectedId)) {
      // Live overrides per-start; disk fills gaps if editor was cleared by chop edits.
      return { ...fromDisk, ...readTagMap(this.sliceTags) };
    }
    return fromDisk;
  },

  /** All tagged chops across library, optionally filtered by tag label. */
  collectTaggedChops(tag = null) {
    const want = tag ? normalizeTag(tag).toLowerCase() : null;
    const out = [];
    const seen = new Set();

    SampleRecordings.items.forEach((item) => {
      const takeId = String(item.id);
      const sliceTags = this.sliceTagsForItem(item);
      Object.entries(sliceTags).forEach(([startKey, tags]) => {
        const start = Number(startKey);
        const list = normalizeTagList(tags);
        if (!Number.isFinite(start) || list.length === 0) {
          return;
        }
        list.forEach((label) => {
          if (want && label.toLowerCase() !== want) {
            return;
          }
          const key = `${takeId}:${start}:${label.toLowerCase()}`;
          if (seen.has(key)) {
            return;
          }
          seen.add(key);
          out.push({
            takeId,
            start,
            tag: label,
            name: item.name || takeId,
          });
        });
      });
    });

    return out.sort((left, right) => {
      const tagCmp = left.tag.localeCompare(right.tag, undefined, {
        sensitivity: "base",
      });
      if (tagCmp !== 0) {
        return tagCmp;
      }
      const nameCmp = String(left.name).localeCompare(
        String(right.name),
        undefined,
        {
          sensitivity: "base",
        }
      );
      if (nameCmp !== 0) {
        return nameCmp;
      }
      return left.start - right.start;
    });
  },

  listSearchTags() {
    const counts = new Map();
    this.collectTaggedChops().forEach((entry) => {
      const key = entry.tag.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { tag: entry.tag, count: 1 });
      }
    });
    const filter = normalizeTag(this.searchFilter).toLowerCase();
    return [...counts.values()]
      .filter((row) => !filter || row.tag.toLowerCase().includes(filter))
      .sort((left, right) =>
        left.tag.localeCompare(right.tag, undefined, { sensitivity: "base" })
      );
  },

  chopsForSearchTag(tag = this.searchTag) {
    if (!tag) {
      return [];
    }
    const want = normalizeTag(tag).toLowerCase();
    const seen = new Set();
    return this.collectTaggedChops(tag).filter((entry) => {
      if (entry.tag.toLowerCase() !== want) {
        return false;
      }
      const key = `${entry.takeId}:${entry.start}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  },

  selectSearchTag(tag) {
    this.searchTag = normalizeTag(tag) || null;
    this.syncTagSearchUi();
  },

  goToSearchSlice(entry) {
    if (!entry) {
      return;
    }
    this.closeTagSearch();
    if (String(SampleRecordings.selectedId) !== String(entry.takeId)) {
      SampleRecordings.select(entry.takeId);
    }
    this.selectedChunk = Number(entry.start);
    this.selectedPitch = null;
    this.syncSlices?.();
    this.syncPitchKeys?.();
    this.draw?.();
  },

  playSearchSlice(entry) {
    if (!entry) {
      return;
    }
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === String(entry.takeId)
    );
    if (!item?.buffer) {
      return;
    }
    const ranges =
      String(SampleRecordings.selectedId) === String(entry.takeId)
        ? this.sliceRanges?.() || []
        : this.rangeCacheFor?.(item) || [];
    const range =
      ranges.find((row) => row.start === entry.start) ||
      (item.buffer ? { start: entry.start, end: item.buffer.length } : null);
    playbackApi.playBinding.call(this, item, {
      takeId: entry.takeId,
      start: entry.start,
      end: range?.end,
      random: false,
      pitched: false,
      semitone: 0,
    });
    this.syncPlayingHighlights?.();
  },

  syncTagSearchUi() {
    const panel = document.getElementById("tagSearchPanel");
    const button = document.getElementById("packSearch");
    const tagsEl = document.getElementById("tagSearchTags");
    const grid = document.getElementById("tagSearchGrid");
    const filterInput = document.getElementById("tagSearchFilter");
    const empty = document.getElementById("tagSearchEmpty");

    if (button) {
      button.classList.toggle("is-active", this.searchOpen);
      button.setAttribute("aria-pressed", this.searchOpen ? "true" : "false");
    }

    if (panel) {
      panel.hidden = !this.searchOpen;
    }
    samplerDrop?.classList.toggle("is-search", this.searchOpen);

    if (filterInput && document.activeElement !== filterInput) {
      filterInput.value = this.searchFilter || "";
    }

    if (!this.searchOpen) {
      return;
    }

    SampleRecordings.stash?.();

    const tags = this.listSearchTags();
    if (
      this.searchTag &&
      !tags.some(
        (row) => row.tag.toLowerCase() === String(this.searchTag).toLowerCase()
      )
    ) {
      this.searchTag = tags[0]?.tag || null;
    } else if (!this.searchTag && tags.length > 0) {
      this.searchTag = tags[0].tag;
    }

    if (tagsEl) {
      tagsEl.replaceChildren();
      if (tags.length === 0) {
        const none = document.createElement("p");
        none.className = "batch-empty";
        none.textContent = this.searchFilter
          ? "No matching tags"
          : "No tags yet — right-click a slice to add some";
        tagsEl.append(none);
      } else {
        tags.forEach((row) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tag-search-tag";
          btn.classList.toggle(
            "is-active",
            Boolean(
              this.searchTag &&
              row.tag.toLowerCase() === this.searchTag.toLowerCase()
            )
          );
          const name = document.createElement("span");
          name.className = "tag-search-tag-name";
          name.textContent = row.tag;
          const count = document.createElement("span");
          count.className = "tag-search-tag-count";
          count.textContent = String(row.count);
          btn.append(name, count);
          btn.addEventListener("click", () => this.selectSearchTag(row.tag));
          tagsEl.append(btn);
        });
      }
    }

    const chops = this.chopsForSearchTag(this.searchTag);
    const resultsLabel = document.getElementById("tagSearchResultsLabel");
    if (resultsLabel) {
      resultsLabel.textContent = this.searchTag
        ? `Results · ${this.searchTag} (${chops.length})`
        : "Results";
    }
    if (empty) {
      empty.hidden = chops.length > 0 || tags.length === 0;
      empty.textContent = this.searchTag
        ? `No chops for “${this.searchTag}”`
        : "Select a tag";
    }
    if (grid) {
      this.renderSearchGrid(grid, chops);
    }
  },

  renderSearchGrid(grid, chops) {
    const playing =
      this.playing && this.playBinding
        ? {
            takeId: String(this.playBinding.takeId || ""),
            start: Number(this.playBinding.start),
          }
        : null;

    grid.replaceChildren();
    chops.forEach((entry, index) => {
      const item = SampleRecordings.items.find(
        (row) => String(row.id) === String(entry.takeId)
      );
      const ranges = !item?.buffer
        ? []
        : String(SampleRecordings.selectedId) === String(entry.takeId)
          ? this.sliceRanges?.() || []
          : this.rangeCacheFor?.(item) || [];
      const range =
        ranges.find((row) => row.start === entry.start) ||
        (item?.buffer ? { start: entry.start, end: item.buffer.length } : null);

      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "batch-tile";
      tile.dataset.takeId = entry.takeId;
      tile.dataset.start = String(entry.start);
      tile.title = `${item?.name || "Sample"} · right-click to go to slice`;
      if (
        playing &&
        playing.takeId === entry.takeId &&
        playing.start === entry.start
      ) {
        tile.classList.add("is-playing");
      }

      const canvas = document.createElement("canvas");
      canvas.className = "batch-tile-wave";
      canvas.width = 120;
      canvas.height = 44;
      this.drawBatchTile?.(canvas, range, item?.buffer || null, entry.takeId);

      const meta = document.createElement("span");
      meta.className = "batch-tile-meta";
      meta.textContent = item?.name
        ? `${index + 1} · ${item.name}`
        : String(index + 1);

      tile.append(canvas, meta);
      tile.addEventListener("click", () => {
        this.playSearchSlice(entry);
      });
      tile.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.goToSearchSlice(entry);
      });
      grid.append(tile);
    });
  },

  bindTagSearch() {
    const close = document.getElementById("tagSearchClose");
    const filter = document.getElementById("tagSearchFilter");
    if (close && close.dataset.bound !== "1") {
      close.dataset.bound = "1";
      close.addEventListener("click", () => this.closeTagSearch());
    }
    if (filter && filter.dataset.bound !== "1") {
      filter.dataset.bound = "1";
      filter.addEventListener("input", () => {
        this.searchFilter = filter.value;
        this.syncTagSearchUi();
      });
    }
  },
};
