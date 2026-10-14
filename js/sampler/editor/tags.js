import { SampleRecordings } from "../sample-recordings/index.js";

function normalizeTag(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
}

/** Normalize one slice's tags; accepts legacy single string. */
function normalizeTagList(value) {
  const raw = Array.isArray(value)
    ? value
    : value != null && value !== ""
      ? [value]
      : [];
  const out = [];
  const seen = new Set();
  raw.forEach((entry) => {
    const label = normalizeTag(entry);
    if (!label) {
      return;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    out.push(label);
  });
  return out;
}

function readTagMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") {
    return out;
  }
  Object.entries(raw).forEach(([start, tags]) => {
    const sample = Number(start);
    const list = normalizeTagList(tags);
    if (Number.isFinite(sample) && list.length > 0) {
      out[sample] = list;
    }
  });
  return out;
}

function cloneTagMap(map) {
  return Object.fromEntries(
    Object.entries(map || {}).map(([start, tags]) => [
      start,
      normalizeTagList(tags),
    ])
  );
}

export { readTagMap, normalizeTag, normalizeTagList };

export const tagsApi = {
  tagsFor(start) {
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return [];
    }
    return normalizeTagList(
      this.sliceTags?.[sample] ?? this.sliceTags?.[String(sample)]
    );
  },

  /** @deprecated use tagsFor — kept for callers expecting a display string */
  tagFor(start) {
    return this.tagsFor(start).join(", ");
  },

  setSliceTags(start, tags) {
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return;
    }
    const list = normalizeTagList(tags);
    delete this.sliceTags[sample];
    delete this.sliceTags[String(sample)];
    if (list.length > 0) {
      this.sliceTags[sample] = list;
    }
    this.storeMap?.();
  },

  moveTag(from, to) {
    if (from === to) {
      return;
    }
    const value = normalizeTagList(
      this.sliceTags[from] ?? this.sliceTags[String(from)]
    );
    delete this.sliceTags[from];
    delete this.sliceTags[String(from)];
    if (value.length > 0) {
      this.sliceTags[to] = value;
    }
  },

  pruneTags(liveStarts) {
    Object.keys(this.sliceTags || {}).forEach((key) => {
      if (!liveStarts.has(Number(key))) {
        delete this.sliceTags[key];
      }
    });
  },

  /** Unique tags across all samples for autocomplete. */
  knownSliceTags() {
    const tags = new Set();
    const add = (map) => {
      Object.values(map || {}).forEach((value) => {
        normalizeTagList(value).forEach((tag) => tags.add(tag));
      });
    };
    add(this.sliceTags);
    SampleRecordings.items.forEach((item) => add(item.map?.sliceTags));
    return [...tags].sort((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: "base" })
    );
  },

  ensureTagModal() {
    return document.getElementById("sliceTagModal");
  },

  openTagModal(start) {
    const modal = this.ensureTagModal();
    const input = document.getElementById("sliceTagInput");
    if (!modal || !input) {
      return;
    }
    this.tagModalStart = Number(start);
    this.tagModalDraft = this.tagsFor(this.tagModalStart);
    input.value = "";
    this.renderTagChips();
    this.renderTagSuggestions("");
    modal.showModal();
    input.focus();
  },

  closeTagModal() {
    const modal = this.ensureTagModal();
    if (modal?.open) {
      modal.close();
    }
    this.tagModalStart = null;
    this.tagModalDraft = null;
    const list = document.getElementById("sliceTagSuggestions");
    if (list) {
      list.replaceChildren();
      list.hidden = true;
    }
    const chips = document.getElementById("sliceTagChips");
    if (chips) {
      chips.replaceChildren();
    }
  },

  renderTagChips() {
    const chips = document.getElementById("sliceTagChips");
    if (!chips) {
      return;
    }
    const draft = Array.isArray(this.tagModalDraft) ? this.tagModalDraft : [];
    chips.replaceChildren();
    chips.hidden = draft.length === 0;
    draft.forEach((tag) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "slice-tag-chip";
      chip.title = `Remove ${tag}`;
      const label = document.createElement("span");
      label.textContent = tag;
      const remove = document.createElement("span");
      remove.setAttribute("aria-hidden", "true");
      remove.textContent = "×";
      chip.append(label, remove);
      chip.addEventListener("click", () => {
        this.tagModalDraft = (
          Array.isArray(this.tagModalDraft) ? this.tagModalDraft : []
        ).filter((entry) => entry.toLowerCase() !== tag.toLowerCase());
        this.renderTagChips();
        this.renderTagSuggestions(
          document.getElementById("sliceTagInput")?.value || ""
        );
      });
      chips.append(chip);
    });
  },

  addTagToDraft(tag) {
    const label = normalizeTag(tag);
    if (!label) {
      return false;
    }
    const draft = Array.isArray(this.tagModalDraft) ? this.tagModalDraft : [];
    if (draft.some((entry) => entry.toLowerCase() === label.toLowerCase())) {
      return false;
    }
    this.tagModalDraft = [...draft, label];
    this.renderTagChips();
    return true;
  },

  renderTagSuggestions(query) {
    const list = document.getElementById("sliceTagSuggestions");
    if (!list) {
      return;
    }
    const q = normalizeTag(query).toLowerCase();
    const draft = new Set(
      (Array.isArray(this.tagModalDraft) ? this.tagModalDraft : []).map((tag) =>
        tag.toLowerCase()
      )
    );
    const matches = this.knownSliceTags()
      .filter((tag) => {
        const lower = tag.toLowerCase();
        if (draft.has(lower)) {
          return false;
        }
        return !q || lower.includes(q);
      })
      .slice(0, 12);
    list.replaceChildren();
    if (matches.length === 0) {
      list.hidden = true;
      return;
    }
    list.hidden = false;
    matches.forEach((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "slice-tag-suggestion";
      button.textContent = tag;
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        this.addTagToDraft(tag);
        const input = document.getElementById("sliceTagInput");
        if (input) {
          input.value = "";
          this.renderTagSuggestions("");
          input.focus();
        }
      });
      list.append(button);
    });
  },

  saveTagModal() {
    const input = document.getElementById("sliceTagInput");
    if (this.tagModalStart == null) {
      return;
    }
    // Commit any text still in the input as another tag.
    if (input?.value) {
      this.addTagToDraft(input.value);
      input.value = "";
    }
    this.setSliceTags(this.tagModalStart, this.tagModalDraft || []);
    this.closeTagModal();
    this.syncSlices?.();
    if (this.searchOpen) {
      this.syncTagSearchUi?.();
    }
    this.draw?.();
  },

  bindTagModal() {
    const modal = this.ensureTagModal();
    const input = document.getElementById("sliceTagInput");
    const save = document.getElementById("sliceTagSave");
    const cancel = document.getElementById("sliceTagCancel");
    const clear = document.getElementById("sliceTagClear");
    if (!modal || modal.dataset.bound === "1") {
      return;
    }
    modal.dataset.bound = "1";
    input?.addEventListener("input", () => {
      this.renderTagSuggestions(input.value);
    });
    input?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        const value = input.value;
        if (normalizeTag(value)) {
          this.addTagToDraft(value);
          input.value = "";
          this.renderTagSuggestions("");
        } else {
          this.saveTagModal();
        }
      } else if (event.key === "Backspace" && !input.value) {
        const draft = Array.isArray(this.tagModalDraft)
          ? this.tagModalDraft
          : [];
        if (draft.length > 0) {
          this.tagModalDraft = draft.slice(0, -1);
          this.renderTagChips();
          this.renderTagSuggestions("");
        }
      }
    });
    save?.addEventListener("click", () => this.saveTagModal());
    cancel?.addEventListener("click", () => this.closeTagModal());
    clear?.addEventListener("click", () => {
      this.tagModalDraft = [];
      if (input) {
        input.value = "";
      }
      this.renderTagChips();
      this.renderTagSuggestions("");
      input?.focus();
    });
    modal.addEventListener("close", () => {
      this.tagModalStart = null;
      this.tagModalDraft = null;
    });
  },
};

export { cloneTagMap };
