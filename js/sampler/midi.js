import { SlicePack } from "./slice-pack/index.js";
import { Sampler } from "./editor/core.js";
import { isTypingTarget } from "../shared/util.js";
import { midiNoteName } from "../shared/midi-notes.js";

export { midiNoteName };

export const Midi = {
  access: null,
  inputs: [],
  selectedId: "",
  held: new Set(),

  async connect() {
    if (!navigator.requestMIDIAccess) {
      this.syncUi("MIDI not supported");
      return false;
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch {
      this.syncUi("MIDI permission denied");
      return false;
    }
    this.access.onstatechange = () => this.refreshInputs();
    this.refreshInputs();
    return true;
  },

  refreshInputs() {
    if (!this.access) {
      this.inputs = [];
      this.syncUi("No MIDI");
      return;
    }
    this.inputs = [...this.access.inputs.values()];
    this.inputs.forEach((input) => {
      input.onmidimessage = (event) => this.onMessage(event);
    });
    if (
      this.selectedId &&
      !this.inputs.some((input) => input.id === this.selectedId)
    ) {
      this.selectedId = "";
    }
    if (!this.selectedId && this.inputs.length > 0) {
      this.selectedId = this.inputs[0].id;
    }
    this.syncUi();
  },

  setInput(id) {
    this.selectedId = String(id || "");
    this.syncUi();
  },

  onMessage(event) {
    if (this.selectedId && event.target?.id !== this.selectedId) {
      return;
    }
    if (isTypingTarget(document.activeElement)) {
      return;
    }
    const [status, note, velocity = 0] = event.data || [];
    if (status == null || note == null) {
      return;
    }
    const command = status & 0xf0;
    const isNoteOn = command === 0x90 && velocity > 0;
    const isNoteOff = command === 0x80 || (command === 0x90 && velocity === 0);
    if (isNoteOn) {
      if (this.held.has(note)) {
        return;
      }
      this.held.add(note);
      try {
        Sampler.handleMidi(note, velocity);
      } catch (error) {
        // Never leave the note stuck in `held` or later presses are ignored.
        this.held.delete(note);
        console.error(error);
      }
      return;
    }
    if (isNoteOff) {
      this.held.delete(note);
    }
  },

  syncUi(message) {
    const button = document.getElementById("midiConnect");
    const select = document.getElementById("midiInput");
    const status = document.getElementById("midiStatus");
    if (button) {
      button.classList.toggle("is-on", Boolean(this.access));
      button.title = this.access
        ? "MIDI connected — select a slice, press a key to assign"
        : "Connect MIDI keyboard";
    }
    if (select) {
      select.replaceChildren();
      if (!this.access || this.inputs.length === 0) {
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = message || "No keyboard";
        select.append(empty);
        select.disabled = true;
      } else {
        select.disabled = false;
        this.inputs.forEach((input) => {
          const option = document.createElement("option");
          option.value = input.id;
          option.textContent = input.name || "MIDI keyboard";
          option.selected = input.id === this.selectedId;
          select.append(option);
        });
      }
    }
    if (status) {
      if (message) {
        status.textContent = message;
      } else if (!this.access) {
        status.textContent = "Connect a MIDI keyboard";
      } else if (this.inputs.length === 0) {
        status.textContent = "No MIDI inputs found";
      } else {
        const current = this.inputs.find(
          (input) => input.id === this.selectedId
        );
        status.textContent = current
          ? `Ready · ${current.name}`
          : "Select a MIDI input";
      }
    }
  },
};

export function bindMidi() {
  document.getElementById("midiConnect")?.addEventListener("click", () => {
    Midi.connect();
  });
  document.getElementById("midiInput")?.addEventListener("change", (event) => {
    Midi.setInput(event.target.value);
  });
  Midi.syncUi();
  if (navigator.requestMIDIAccess) {
    navigator.permissions
      ?.query?.({ name: "midi" })
      .then((result) => {
        if (result.state === "granted") {
          Midi.connect();
        }
      })
      .catch(() => {
        // permissions.query('midi') is not always available
      });
  }
}
