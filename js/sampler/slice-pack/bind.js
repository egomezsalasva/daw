import { Sampler } from "../editor/core.js";
import { SlicePack } from "./core.js";

export function bindSlicePack() {
  document.getElementById("packSave").addEventListener("click", () => {
    SlicePack.openSave();
  });
  document.getElementById("packLoad").addEventListener("click", () => {
    SlicePack.openLoader();
  });
  document.getElementById("packReset").addEventListener("click", () => {
    SlicePack.askReset();
  });
  document.getElementById("packSearch")?.addEventListener("click", () => {
    Sampler.toggleTagSearch?.();
  });
  document.getElementById("packResetCancel").addEventListener("click", () => {
    SlicePack.closeReset();
  });
  document.getElementById("packResetOk").addEventListener("click", () => {
    SlicePack.reset();
  });
  document.getElementById("packSaveOk").addEventListener("click", () => {
    SlicePack.saveNamed();
  });
  document.getElementById("packSaveCancel").addEventListener("click", () => {
    SlicePack.closeSave();
  });
  document
    .getElementById("packNameInput")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        SlicePack.saveNamed();
      }
    });
  document.getElementById("packLoadClose").addEventListener("click", () => {
    document.getElementById("packLoadModal").close();
  });
  document.getElementById("packDeleteCancel").addEventListener("click", () => {
    SlicePack.cancelRemove();
  });
  document.getElementById("packDeleteOk").addEventListener("click", () => {
    SlicePack.confirmRemove();
  });
  document.getElementById("packDeleteModal").addEventListener("cancel", () => {
    SlicePack.pendingRemoveName = null;
  });
}
