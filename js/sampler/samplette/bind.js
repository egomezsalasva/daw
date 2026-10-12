import { Samplette } from "./core.js";
import {
  sampletteAudio,
  sampletteRandom,
  samplettePlay,
  sampletteFetch,
  sampletteRecord,
  sampletteFiltersBtn,
  sampletteFrame,
  sampletteScrub,
  sampletteMatchTempo,
  sampletteVolume,
  sampletteHistory,
  sampletteGenreSearch,
  sampletteStrictGenre,
  sampletteExcludeGenre,
  sampletteStyleSearch,
  sampletteStrictStyle,
  sampletteExcludeStyle,
  sampletteCountrySearch,
  sampletteExcludeCountry,
  sampletteKeySearch,
  sampletteExcludeKey,
  sampletteMatchKey,
  sampletteMatchBpm,
  sampletteMinBpm,
  sampletteMaxBpm,
  sampletteMinYear,
  sampletteMaxYear,
  sampletteMinViews,
  sampletteMaxViews,
  sampletteResetFilters,
} from "./dom.js";

export function bindSamplette() {
  sampletteRandom?.addEventListener("click", () => Samplette.random());
  samplettePlay?.addEventListener("click", () => Samplette.togglePlay());
  sampletteFetch?.addEventListener("click", () => Samplette.fetchAudio());
  sampletteRecord?.addEventListener("click", () => Samplette.toggleRecord());
  sampletteMatchTempo?.addEventListener("click", () =>
    Samplette.toggleMatchTempo()
  );
  sampletteFiltersBtn?.addEventListener("click", () =>
    Samplette.toggleFilters()
  );
  document.querySelectorAll(".samplette-filter-cat").forEach((button) => {
    button.addEventListener("click", () =>
      Samplette.setFilterCategory(button.dataset.filterCat)
    );
  });
  sampletteResetFilters?.addEventListener("click", () =>
    Samplette.resetFilters()
  );
  sampletteGenreSearch?.addEventListener("input", (event) => {
    Samplette.filterGenres(event.target.value);
  });
  sampletteStyleSearch?.addEventListener("input", (event) => {
    Samplette.filterStyles(event.target.value);
  });
  sampletteCountrySearch?.addEventListener("input", (event) => {
    Samplette.filterCountries(event.target.value);
  });
  sampletteKeySearch?.addEventListener("input", (event) => {
    Samplette.filterKeys(event.target.value);
  });
  for (const input of [
    sampletteMinBpm,
    sampletteMaxBpm,
    sampletteMinYear,
    sampletteMaxYear,
    sampletteMinViews,
    sampletteMaxViews,
    sampletteStrictGenre,
    sampletteExcludeGenre,
    sampletteStrictStyle,
    sampletteExcludeStyle,
    sampletteExcludeCountry,
    sampletteExcludeKey,
    sampletteMatchKey,
    sampletteMatchBpm,
  ]) {
    input?.addEventListener("change", () => Samplette.syncUi());
    input?.addEventListener("input", () => Samplette.syncUi());
  }

  sampletteScrub?.addEventListener("pointerdown", () => {
    Samplette.scrubbing = true;
    if (
      Samplette.audioMode === "preview" &&
      !(Samplette.currentPlayback().duration > 0)
    ) {
      Samplette.ytCommand("getDuration");
    }
  });
  sampletteScrub?.addEventListener("input", () => {
    Samplette.scrubbing = true;
    const ratio = Number(sampletteScrub.value) / 1000;
    Samplette.scrubToRatio(ratio);
  });
  const endScrub = () => {
    if (!Samplette.scrubbing) {
      return;
    }
    const ratio = Number(sampletteScrub.value) / 1000;
    Samplette.scrubToRatio(ratio);
    Samplette.scrubbing = false;
    Samplette.syncTransportUi();
  };
  sampletteScrub?.addEventListener("pointerup", endScrub);
  sampletteScrub?.addEventListener("pointercancel", endScrub);
  sampletteScrub?.addEventListener("change", endScrub);
  window.addEventListener("pointerup", () => {
    if (Samplette.scrubbing) {
      endScrub();
    }
  });

  sampletteVolume?.addEventListener("input", () => {
    const value = Number(sampletteVolume.value) || 0;
    if (sampletteAudio) {
      sampletteAudio.volume = value;
    }
    Samplette.applyPreviewVolume();
  });
  if (sampletteAudio && sampletteVolume) {
    sampletteAudio.volume = Number(sampletteVolume.value) || 1;
  }

  sampletteAudio?.addEventListener("ended", () => {
    if (Samplette.recording) {
      Samplette.stopRecord();
      return;
    }
    // Finished this slice — if more bytes exist, attach them and keep playing.
    if (
      Samplette.pendingPlay &&
      Samplette.latestPartial &&
      Samplette.latestPartial.size > Samplette.attachedBytes
    ) {
      const at = Number(sampletteAudio.currentTime) || 0;
      Promise.resolve(
        Samplette.attachBlob(Samplette.latestPartial, {
          videoId: Samplette.sample?.youtubeId,
          startAt: Math.max(0, at - 0.05),
          final: !Samplette.fetching && Samplette.downloadRatio >= 0.995,
        })
      ).then((ok) => {
        if (ok && Samplette.pendingPlay) {
          return Samplette.playLoaded(Math.max(0, at - 0.05));
        }
        // More download still coming — stay armed.
        if (Samplette.fetching && Samplette.pendingPlay) {
          Samplette.playing = true;
          samplettePlay?.classList.toggle("is-active", true);
          Samplette.setStatus(
            `Fetching · play when ready… · ${Samplette.sampleLabel()}`
          );
        }
        return null;
      });
      return;
    }
    if (Samplette.fetching && Samplette.pendingPlay) {
      // Waiting for the next bytes — don't drop play intent.
      Samplette.playing = true;
      samplettePlay?.classList.toggle("is-active", true);
      Samplette.setStatus(
        `Fetching · play when ready… · ${Samplette.sampleLabel()}`
      );
      return;
    }
    Samplette.playing = false;
    Samplette.pendingPlay = false;
    Samplette.stopWave();
    Samplette.syncUi();
  });
  sampletteAudio?.addEventListener("play", () => {
    if (!Samplette.recording) {
      Samplette.playing = true;
      Samplette.syncUi();
    }
  });
  sampletteAudio?.addEventListener("pause", () => {
    if (Samplette.recording || Samplette.scrubbing) {
      return;
    }
    Samplette.playing = false;
    Samplette.stopWave();
    Samplette.syncUi();
  });
  for (const eventName of ["loadeddata", "canplay", "durationchange"]) {
    sampletteAudio?.addEventListener(eventName, () => {
      Samplette.syncBufferedUi();
    });
  }
  sampletteHistory?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-history-id]");
    if (!button) {
      return;
    }
    Samplette.openHistory(button.dataset.historyId);
  });
  sampletteHistory?.addEventListener("pointerover", (event) => {
    const item = event.target.closest?.(".samplette-history-item");
    if (!item || !sampletteHistory.contains(item)) {
      return;
    }
    Samplette.startHistoryMarquee(item);
  });
  sampletteHistory?.addEventListener("pointerout", (event) => {
    const item = Samplette.historyMarqueeItem;
    if (!item) {
      return;
    }
    const related = event.relatedTarget;
    if (related instanceof Node && item.contains(related)) {
      return;
    }
    Samplette.stopHistoryMarquee();
  });
  sampletteFrame?.addEventListener("load", () => {
    Samplette.ytListen();
    Samplette.startYtTimePoll();
  });
  window.addEventListener("message", (event) => Samplette.onYtMessage(event));
  Samplette.syncUi();
  Samplette.loadLovs();
}
