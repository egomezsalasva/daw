import { SampleRecordings } from "../sample-recordings/index.js";
import { playbackApi } from "./playback.js";
import {
  formatSliceTag,
  labelsForEntry,
  normalizeTag,
  normalizeSliceTag,
  readTagMap,
} from "./tags.js";
import { categoryPathKey, formatCategoryPath } from "./tag-taxonomy.js";
import { samplerDrop } from "./dom.js";

export const searchApi = {
  toggleTagSearch() {
    if (this.searchOpen) {
      this.closeTagSearch();
    } else {
      this.openTagSearch();
    }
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
      return { ...fromDisk, ...readTagMap(this.sliceTags) };
    }
    return fromDisk;
  },

  /** All tagged chops across library, optionally filtered by search key. */
  collectTaggedChops(filterKey = null) {
    const want = filterKey ? String(filterKey).toLowerCase() : null;
    const out = [];
    const seen = new Set();

    SampleRecordings.items.forEach((item) => {
      const takeId = String(item.id);
      const sliceTags = this.sliceTagsForItem(item);
      Object.entries(sliceTags).forEach(([startKey, entry]) => {
        const start = Number(startKey);
        const tag = normalizeSliceTag(entry);
        if (!Number.isFinite(start) || !tag) {
          return;
        }
        if (want && !this.entryMatchesSearchKey(tag, want)) {
          return;
        }
        const key = `${takeId}:${start}`;
        if (seen.has(key)) {
          return;
        }
        seen.add(key);
        out.push({
          takeId,
          start,
          tag: formatSliceTag(tag),
          category: tag.category,
          descriptors: tag.descriptors,
          name: item.name || takeId,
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
        { sensitivity: "base" }
      );
      if (nameCmp !== 0) {
        return nameCmp;
      }
      return left.start - right.start;
    });
  },

  entryMatchesSearchKey(entry, wantLower) {
    const tag = normalizeSliceTag(entry);
    if (!tag) {
      return false;
    }
    if (wantLower.startsWith("cat:")) {
      return categoryPathKey(tag.category) === wantLower.slice(4);
    }
    if (wantLower.startsWith("desc:")) {
      const desc = wantLower.slice(5);
      return tag.descriptors.some((d) => d.toLowerCase() === desc);
    }
    // Legacy plain label match
    return labelsForEntry(tag).some(
      (label) => label.toLowerCase() === wantLower
    );
  },

  listSearchTags() {
    const counts = new Map();
    const bump = (key, label, kind) => {
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { key, tag: label, kind, count: 1 });
      }
    };

    this.collectTaggedChops().forEach((entry) => {
      if (entry.category?.length) {
        const pathKey = categoryPathKey(entry.category);
        bump(`cat:${pathKey}`, formatCategoryPath(entry.category), "category");
      }
      (entry.descriptors || []).forEach((desc) => {
        bump(`desc:${desc.toLowerCase()}`, desc, "descriptor");
      });
    });

    const filter = normalizeTag(this.searchFilter).toLowerCase();
    return [...counts.values()]
      .filter((row) => !filter || row.tag.toLowerCase().includes(filter))
      .sort((left, right) => {
        if (left.kind !== right.kind) {
          return left.kind === "category" ? -1 : 1;
        }
        return left.tag.localeCompare(right.tag, undefined, {
          sensitivity: "base",
        });
      });
  },

  chopsForSearchTag(tagKey = this.searchTag) {
    if (!tagKey) {
      return [];
    }
    return this.collectTaggedChops(tagKey);
  },

  selectSearchTag(tagKey) {
    this.searchTag = tagKey || null;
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
    this.focusSlice?.(this.selectedChunk);
    this.syncSlices?.();
    this.syncPitchKeys?.();
    this.syncChunkButtons?.();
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
        (row) =>
          String(row.key).toLowerCase() === String(this.searchTag).toLowerCase()
      )
    ) {
      this.searchTag = tags[0]?.key || null;
    } else if (!this.searchTag && tags.length > 0) {
      this.searchTag = tags[0].key;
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
        let lastKind = null;
        tags.forEach((row) => {
          if (row.kind !== lastKind) {
            lastKind = row.kind;
            const heading = document.createElement("p");
            heading.className = "tag-search-group";
            heading.textContent =
              row.kind === "category" ? "Categories" : "Descriptors";
            tagsEl.append(heading);
          }
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tag-search-tag";
          btn.classList.toggle(
            "is-active",
            Boolean(
              this.searchTag &&
              String(row.key).toLowerCase() ===
                String(this.searchTag).toLowerCase()
            )
          );
          const name = document.createElement("span");
          name.className = "tag-search-tag-name";
          name.textContent = row.tag;
          const count = document.createElement("span");
          count.className = "tag-search-tag-count";
          count.textContent = String(row.count);
          btn.append(name, count);
          btn.addEventListener("click", () => this.selectSearchTag(row.key));
          tagsEl.append(btn);
        });
      }
    }

    const chops = this.chopsForSearchTag(this.searchTag);
    const activeLabel =
      tags.find(
        (row) =>
          this.searchTag &&
          String(row.key).toLowerCase() === String(this.searchTag).toLowerCase()
      )?.tag || null;
    const resultsLabel = document.getElementById("tagSearchResultsLabel");
    if (resultsLabel) {
      resultsLabel.textContent = activeLabel
        ? `Results · ${activeLabel} (${chops.length})`
        : "Results";
    }
    if (empty) {
      empty.hidden = chops.length > 0 || tags.length === 0;
      empty.textContent = activeLabel
        ? `No chops for “${activeLabel}”`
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
