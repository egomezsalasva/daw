import {
  SLICE_DESCRIPTOR_PRESETS,
  findCategoryChildren,
  formatCategoryPath,
} from "./tag-taxonomy.js";

function normalizeTag(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
}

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

/** Empty / invalid / legacy freeform lists → null (clears old tags). */
function normalizeSliceTag(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const category = normalizeTagList(value.category);
  const descriptors = normalizeTagList(value.descriptors);
  if (category.length === 0 && descriptors.length === 0) {
    return null;
  }
  return { category, descriptors };
}

function readTagMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") {
    return out;
  }
  Object.entries(raw).forEach(([start, entry]) => {
    const sample = Number(start);
    const normalized = normalizeSliceTag(entry);
    if (Number.isFinite(sample) && normalized) {
      out[sample] = normalized;
    }
  });
  return out;
}

function cloneTagMap(map) {
  return Object.fromEntries(
    Object.entries(map || {})
      .map(([start, entry]) => {
        const normalized = normalizeSliceTag(entry);
        return normalized ? [start, normalized] : null;
      })
      .filter(Boolean)
  );
}

function formatSliceTag(entry) {
  const normalized = normalizeSliceTag(entry);
  if (!normalized) {
    return "";
  }
  const parts = [];
  const cat = formatCategoryPath(normalized.category);
  if (cat) {
    parts.push(cat);
  }
  if (normalized.descriptors.length > 0) {
    parts.push(normalized.descriptors.join(", "));
  }
  return parts.join(" · ");
}

/** Flat labels for a slice (path segments + descriptors) — search / counts. */
function labelsForEntry(entry) {
  const normalized = normalizeSliceTag(entry);
  if (!normalized) {
    return [];
  }
  const out = [];
  if (normalized.category.length > 0) {
    out.push(formatCategoryPath(normalized.category));
  }
  normalized.descriptors.forEach((d) => out.push(d));
  return out;
}

export {
  readTagMap,
  normalizeTag,
  normalizeTagList,
  normalizeSliceTag,
  formatSliceTag,
  labelsForEntry,
  cloneTagMap,
};

export const tagsApi = {
  sliceTagFor(start) {
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return null;
    }
    return normalizeSliceTag(
      this.sliceTags?.[sample] ?? this.sliceTags?.[String(sample)]
    );
  },

  /** Display labels (category path + descriptors). */
  tagsFor(start) {
    return labelsForEntry(this.sliceTagFor(start));
  },

  tagFor(start) {
    return formatSliceTag(this.sliceTagFor(start));
  },

  setSliceTag(start, entry) {
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return;
    }
    const normalized = normalizeSliceTag(entry);
    delete this.sliceTags[sample];
    delete this.sliceTags[String(sample)];
    if (normalized) {
      this.sliceTags[sample] = normalized;
    }
    this.storeMap?.();
  },

  /** @deprecated prefer setSliceTag — accepts {category,descriptors} or clears */
  setSliceTags(start, tags) {
    if (tags && typeof tags === "object" && !Array.isArray(tags)) {
      this.setSliceTag(start, tags);
      return;
    }
    this.setSliceTag(start, null);
  },

  moveTag(from, to) {
    if (from === to) {
      return;
    }
    const value = normalizeSliceTag(
      this.sliceTags[from] ?? this.sliceTags[String(from)]
    );
    delete this.sliceTags[from];
    delete this.sliceTags[String(from)];
    if (value) {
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

  ensureTagModal() {
    return document.getElementById("sliceTagModal");
  },

  async openTagModal(start) {
    const modal = this.ensureTagModal();
    if (!modal) {
      return;
    }
    await this.loadCustomDescriptors();
    this.tagModalStart = Number(start);
    const existing = this.sliceTagFor(this.tagModalStart);
    this.tagModalDraft = {
      category: existing?.category ? [...existing.category] : [],
      descriptors: existing?.descriptors ? [...existing.descriptors] : [],
    };
    this.renderTagCategoryUi();
    this.renderTagDescriptorUi();
    modal.showModal();
    document.getElementById("sliceTagDescriptorInput")?.focus();
  },

  closeTagModal() {
    const modal = this.ensureTagModal();
    if (modal?.open) {
      modal.close();
    }
    this.tagModalStart = null;
    this.tagModalDraft = null;
  },

  renderTagCategoryUi() {
    const pathEl = document.getElementById("sliceTagCategoryPath");
    const optionsEl = document.getElementById("sliceTagCategoryOptions");
    if (!pathEl || !optionsEl || !this.tagModalDraft) {
      return;
    }

    const path = this.tagModalDraft.category || [];
    pathEl.replaceChildren();

    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "slice-tag-crumb";
    rootBtn.textContent = "All";
    rootBtn.classList.toggle("is-active", path.length === 0);
    rootBtn.addEventListener("click", () => {
      this.tagModalDraft.category = [];
      this.renderTagCategoryUi();
    });
    pathEl.append(rootBtn);

    path.forEach((label, index) => {
      const sep = document.createElement("span");
      sep.className = "slice-tag-crumb-sep";
      sep.textContent = "›";
      const crumb = document.createElement("button");
      crumb.type = "button";
      crumb.className = "slice-tag-crumb";
      crumb.textContent = label;
      crumb.classList.toggle("is-active", index === path.length - 1);
      crumb.addEventListener("click", () => {
        this.tagModalDraft.category = path.slice(0, index + 1);
        this.renderTagCategoryUi();
      });
      pathEl.append(sep, crumb);
    });

    const children = findCategoryChildren(path);
    optionsEl.replaceChildren();
    if (children.length === 0) {
      const done = document.createElement("p");
      done.className = "slice-tag-hint";
      done.textContent = path.length
        ? `Selected: ${formatCategoryPath(path)}`
        : "Pick a category";
      optionsEl.append(done);
      return;
    }

    children.forEach((node) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slice-tag-option";
      btn.textContent = node.label;
      if (node.children?.length) {
        btn.classList.add("has-children");
      }
      btn.addEventListener("click", () => {
        this.tagModalDraft.category = [...path, node.label];
        this.renderTagCategoryUi();
      });
      optionsEl.append(btn);
    });
  },

  isPresetDescriptor(label) {
    const key = normalizeTag(label).toLowerCase();
    return SLICE_DESCRIPTOR_PRESETS.some((p) => p.toLowerCase() === key);
  },

  /** Presets + user-added descriptors (deduped, presets first). */
  allDescriptors() {
    const out = [];
    const seen = new Set();
    const push = (label) => {
      const name = normalizeTag(label);
      if (!name) {
        return;
      }
      const key = name.toLowerCase();
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      out.push(name);
    };
    SLICE_DESCRIPTOR_PRESETS.forEach(push);
    (this.customDescriptors || []).forEach(push);
    return out;
  },

  async loadCustomDescriptors() {
    try {
      const list = await window.daw?.descriptors?.list?.();
      this.customDescriptors = normalizeTagList(list);
    } catch {
      this.customDescriptors = Array.isArray(this.customDescriptors)
        ? this.customDescriptors
        : [];
    }
  },

  async registerCustomDescriptor(label) {
    const name = normalizeTag(label);
    if (!name || this.isPresetDescriptor(name)) {
      return name;
    }
    const existing = (this.customDescriptors || []).some(
      (entry) => entry.toLowerCase() === name.toLowerCase()
    );
    if (!existing) {
      this.customDescriptors = normalizeTagList([
        ...(this.customDescriptors || []),
        name,
      ]);
    }
    try {
      const saved = await window.daw?.descriptors?.add?.(name);
      if (Array.isArray(saved)) {
        this.customDescriptors = normalizeTagList(saved);
      }
    } catch {
      // Keep in-memory list if persist fails.
    }
    return name;
  },

  async removeCustomDescriptor(label) {
    const name = normalizeTag(label);
    if (!name || this.isPresetDescriptor(name)) {
      return;
    }
    this.customDescriptors = (this.customDescriptors || []).filter(
      (entry) => entry.toLowerCase() !== name.toLowerCase()
    );
    if (this.tagModalDraft) {
      this.tagModalDraft.descriptors = (
        this.tagModalDraft.descriptors || []
      ).filter((entry) => entry.toLowerCase() !== name.toLowerCase());
    }
    try {
      const saved = await window.daw?.descriptors?.remove?.(name);
      if (Array.isArray(saved)) {
        this.customDescriptors = normalizeTagList(saved);
      }
    } catch {
      // Keep in-memory list if persist fails.
    }
    this.renderTagDescriptorUi();
  },

  renderTagDescriptorUi() {
    const presetsEl = document.getElementById("sliceTagDescriptors");
    const input = document.getElementById("sliceTagDescriptorInput");
    if (!presetsEl || !this.tagModalDraft) {
      return;
    }

    const selected = new Set(
      (this.tagModalDraft.descriptors || []).map((d) => d.toLowerCase())
    );

    presetsEl.replaceChildren();
    this.allDescriptors().forEach((label) => {
      const custom = !this.isPresetDescriptor(label);
      const wrap = document.createElement("div");
      wrap.className = "slice-tag-descriptor-wrap";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slice-tag-descriptor";
      btn.classList.toggle("is-active", selected.has(label.toLowerCase()));
      btn.textContent = label;
      btn.title = custom ? `${label} (custom — right-click to remove)` : label;
      btn.addEventListener("click", () => {
        this.toggleDescriptor(label);
      });
      if (custom) {
        btn.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          this.removeCustomDescriptor(label);
        });
      }
      wrap.append(btn);

      if (custom) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "slice-tag-descriptor-remove";
        remove.title = `Remove “${label}” from descriptors`;
        remove.setAttribute("aria-label", `Remove ${label}`);
        remove.textContent = "×";
        remove.addEventListener("click", (event) => {
          event.stopPropagation();
          this.removeCustomDescriptor(label);
        });
        wrap.append(remove);
      }

      presetsEl.append(wrap);
    });

    if (input && document.activeElement !== input) {
      input.value = "";
    }
  },

  toggleDescriptor(label) {
    const name = normalizeTag(label);
    if (!name || !this.tagModalDraft) {
      return;
    }
    const list = Array.isArray(this.tagModalDraft.descriptors)
      ? [...this.tagModalDraft.descriptors]
      : [];
    const idx = list.findIndex((d) => d.toLowerCase() === name.toLowerCase());
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(name);
    }
    this.tagModalDraft.descriptors = list;
    this.renderTagDescriptorUi();
  },

  async addDescriptorFromInput() {
    const input = document.getElementById("sliceTagDescriptorInput");
    const value = normalizeTag(input?.value);
    if (!value) {
      return false;
    }
    await this.registerCustomDescriptor(value);
    const list = Array.isArray(this.tagModalDraft?.descriptors)
      ? this.tagModalDraft.descriptors
      : [];
    if (!list.some((d) => d.toLowerCase() === value.toLowerCase())) {
      this.tagModalDraft.descriptors = [...list, value];
    }
    if (input) {
      input.value = "";
    }
    this.renderTagDescriptorUi();
    input?.focus();
    return true;
  },

  async saveTagModal() {
    const start = this.tagModalStart;
    if (start == null) {
      return;
    }
    await this.addDescriptorFromInput();
    const draft = this.tagModalDraft;
    this.setSliceTag(start, draft);
    this.closeTagModal();
    this.syncSlices?.();
    if (this.searchOpen) {
      this.syncTagSearchUi?.();
    }
    this.draw?.();
  },

  bindTagModal() {
    const modal = this.ensureTagModal();
    const save = document.getElementById("sliceTagSave");
    const cancel = document.getElementById("sliceTagCancel");
    const clear = document.getElementById("sliceTagClear");
    const input = document.getElementById("sliceTagDescriptorInput");
    const add = document.getElementById("sliceTagDescriptorAdd");
    if (!modal || modal.dataset.bound === "1") {
      return;
    }
    modal.dataset.bound = "1";
    this.loadCustomDescriptors?.();
    input?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.addDescriptorFromInput();
      }
    });
    add?.addEventListener("click", () => this.addDescriptorFromInput());
    save?.addEventListener("click", () => this.saveTagModal());
    cancel?.addEventListener("click", () => this.closeTagModal());
    clear?.addEventListener("click", () => {
      this.tagModalDraft = { category: [], descriptors: [] };
      this.renderTagCategoryUi();
      this.renderTagDescriptorUi();
    });
    modal.addEventListener("close", () => {
      this.tagModalStart = null;
      this.tagModalDraft = null;
    });
  },
};
