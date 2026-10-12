import { FX_TYPES, NOTE_NAMES } from "./types.js";

export const fxUiApi = {
  syncFxChainUi() {
    const root = document.getElementById("fxChain");
    const empty = document.getElementById("fxChainEmpty");
    const list = document.getElementById("fxChainList");
    const label = document.getElementById("fxChainTrackLabel");
    if (!root || !list) {
      return;
    }
    const trackId = this.activeId;
    const chain = this.fxChain(trackId);
    if (label) {
      const index = this.ids.indexOf(String(trackId));
      label.textContent = index >= 0 ? `Track ${index + 1} FX` : "Track FX";
    }
    list.innerHTML = "";
    const showEmpty = chain.length === 0;
    empty?.toggleAttribute("hidden", !showEmpty);
    list.toggleAttribute("hidden", showEmpty);

    chain.forEach((module, index) => {
      const card = document.createElement("div");
      card.className = "fx-module";
      card.dataset.fxId = module.id;
      const typeLabel =
        FX_TYPES.find((entry) => entry.type === module.type)?.label ||
        module.type;
      const head = document.createElement("div");
      head.className = "fx-module-head";
      head.innerHTML = `<span class="fx-module-title">${index + 1}. ${typeLabel}</span>`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "fx-module-remove";
      remove.setAttribute("aria-label", `Remove ${typeLabel}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        this.removeFx(trackId, module.id);
      });
      head.append(remove);
      card.append(head);

      const body = document.createElement("div");
      body.className = "fx-module-body";
      if (module.type === "filter") {
        body.append(
          this.fxRangeControl(trackId, module, "low", "HP", 20, 2000, 1),
          this.fxRangeControl(trackId, module, "high", "LP", 200, 20000, 1)
        );
      } else if (module.type === "compressor") {
        body.append(
          this.fxRangeControl(
            trackId,
            module,
            "threshold",
            "Thresh",
            -60,
            0,
            1
          ),
          this.fxRangeControl(trackId, module, "ratio", "Ratio", 1, 20, 0.5)
        );
      } else if (module.type === "reverb") {
        body.append(
          this.fxRangeControl(trackId, module, "mix", "Mix", 0, 1, 0.01)
        );
      } else if (module.type === "distortion") {
        body.append(
          this.fxRangeControl(trackId, module, "drive", "Drive", 0, 1, 0.01),
          this.fxRangeControl(trackId, module, "tone", "Tone", 200, 12000, 1),
          this.fxRangeControl(trackId, module, "mix", "Mix", 0, 1, 0.01)
        );
      } else if (module.type === "autotune") {
        body.append(
          this.fxSelectControl(
            trackId,
            module,
            "key",
            "Key",
            NOTE_NAMES.map((label, value) => ({ value, label }))
          ),
          this.fxSelectControl(trackId, module, "scale", "Scale", [
            { value: "major", label: "Major" },
            { value: "minor", label: "Minor" },
            { value: "chromatic", label: "Chromatic" },
          ]),
          this.fxRangeControl(trackId, module, "speed", "Speed", 0.05, 1, 0.01),
          this.fxRangeControl(trackId, module, "amount", "Amount", 0, 1, 0.01)
        );
      }
      card.append(body);
      list.append(card);
    });

    // Trailing add button when chain has modules.
    if (!showEmpty) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "fx-add fx-add-more";
      add.textContent = "+";
      add.title = "Add effect";
      add.addEventListener("click", () => this.openFxMenu(add));
      list.append(add);
    }
  },

  fxRangeControl(trackId, module, key, label, min, max, step) {
    const wrap = document.createElement("label");
    wrap.className = "fx-param";
    const name = document.createElement("span");
    name.textContent = label;
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(module.params[key] ?? min);
    input.addEventListener("input", () => {
      this.updateFxParam(trackId, module.id, key, Number(input.value));
    });
    wrap.append(name, input);
    return wrap;
  },

  fxSelectControl(trackId, module, key, label, options) {
    const wrap = document.createElement("label");
    wrap.className = "fx-param";
    const name = document.createElement("span");
    name.textContent = label;
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    options.forEach((option) => {
      const entry = document.createElement("option");
      entry.value = String(option.value);
      entry.textContent = option.label;
      select.append(entry);
    });
    const current = module.params[key];
    select.value =
      current == null ? String(options[0]?.value ?? "") : String(current);
    select.addEventListener("change", () => {
      const raw = select.value;
      const asNum = Number(raw);
      this.updateFxParam(
        trackId,
        module.id,
        key,
        Number.isFinite(asNum) && String(asNum) === raw ? asNum : raw
      );
    });
    wrap.append(name, select);
    return wrap;
  },

  openFxMenu(anchor) {
    let menu = document.getElementById("fxAddMenu");
    if (menu) {
      menu.remove();
    }
    menu = document.createElement("div");
    menu.id = "fxAddMenu";
    menu.className = "fx-add-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    FX_TYPES.forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = entry.label;
      button.addEventListener("click", () => {
        this.addFx(this.activeId, entry.type);
        menu.hidden = true;
      });
      menu.append(button);
    });
    document.body.append(menu);
    if (!this._fxMenuOutsideBound) {
      this._fxMenuOutsideBound = true;
      window.addEventListener(
        "pointerdown",
        (event) => {
          const open = document.getElementById("fxAddMenu");
          if (!open || open.hidden || open.contains(event.target)) {
            return;
          }
          if (event.target.closest?.("#fxAddFirst, .fx-add-more")) {
            return;
          }
          open.hidden = true;
        },
        true
      );
    }
    menu.hidden = false;
    // Center inside the track input panel so the menu isn't clipped by the rack edge.
    const panel =
      document.getElementById("trackInputPanel") ||
      document.querySelector(".sampler-rack");
    const panelRect = panel?.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const width = menuRect.width || 140;
    const height = menuRect.height || 160;
    let left;
    let top;
    if (panelRect) {
      left = panelRect.left + (panelRect.width - width) / 2;
      top = panelRect.top + (panelRect.height - height) / 2;
    } else {
      const rect = anchor.getBoundingClientRect();
      left = rect.left + (rect.width - width) / 2;
      top = rect.top - height - 4;
    }
    const pad = 8;
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  },

  bindFxChainUi() {
    const emptyBtn = document.getElementById("fxAddFirst");
    emptyBtn?.addEventListener("click", () => this.openFxMenu(emptyBtn));
    this.syncFxChainUi();
  },
};
