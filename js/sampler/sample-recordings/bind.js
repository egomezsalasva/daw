import { SampleRecordings } from "./core.js";
import {
  audioMeta,
  audioSearch,
  confirmModal,
  folderModal,
  folderNameInput,
} from "./dom.js";

export function bindSampleRecordings() {
  document.getElementById("clipLockedClose").addEventListener("click", () => {
    document.getElementById("clipLockedModal").close();
  });
  document.getElementById("confirmCancel").addEventListener("click", () => {
    SampleRecordings.cancelRemove();
  });
  document.getElementById("confirmOk").addEventListener("click", () => {
    SampleRecordings.confirmRemove();
  });
  confirmModal.addEventListener("cancel", () => {
    SampleRecordings.pendingRemoveId = null;
    SampleRecordings.pendingRemoveIds = null;
    SampleRecordings.pendingRemoveFolderId = null;
  });
  audioSearch?.addEventListener("input", () => {
    SampleRecordings.setQuery(audioSearch.value);
  });
  audioMeta?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open-samplette]");
    if (!button) {
      return;
    }
    SampleRecordings.openSampleRecordingInSamplette(
      button.dataset.openSamplette
    );
  });
  document.getElementById("folderCancel")?.addEventListener("click", () => {
    SampleRecordings.createTargetParent = undefined;
    folderModal.close();
  });
  folderModal?.addEventListener("cancel", () => {
    SampleRecordings.createTargetParent = undefined;
  });
  document.getElementById("folderOk")?.addEventListener("click", () => {
    SampleRecordings.createFolder();
  });
  folderNameInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      SampleRecordings.createFolder();
    }
  });
}
