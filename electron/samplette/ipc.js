const { sampletteGet, samplettePost } = require("./http");
const {
  hasFilters,
  matchesKeyAtTempo,
  prepareKeyAtTempoMatch,
  shuffleInPlace,
  buildGetSamplePayload,
} = require("./match");
const { normalizeSample } = require("./normalize");
const { resolveYoutubeAudioUrl } = require("./ytdlp");

function registerSampletteIpc(ipcMain) {
  ipcMain.handle("samplette:lovs", async () => {
    const [genres, styles, countries] = await Promise.all([
      sampletteGet("/genres_lov"),
      sampletteGet("/styles_lov"),
      sampletteGet("/countries_lov"),
    ]);
    return {
      genres: genres.genres || [],
      styles: styles.styles || [],
      countries: countries.countries || [],
      keys: [
        ["0-1", "C Major"],
        ["0-0", "C Minor"],
        ["1-1", "C♯ Major"],
        ["1-0", "C♯ Minor"],
        ["2-1", "D Major"],
        ["2-0", "D Minor"],
        ["3-1", "D♯ Major"],
        ["3-0", "D♯ Minor"],
        ["4-1", "E Major"],
        ["4-0", "E Minor"],
        ["5-1", "F Major"],
        ["5-0", "F Minor"],
        ["6-1", "F♯ Major"],
        ["6-0", "F♯ Minor"],
        ["7-1", "G Major"],
        ["7-0", "G Minor"],
        ["8-1", "G♯ Major"],
        ["8-0", "G♯ Minor"],
        ["9-1", "A Major"],
        ["9-0", "A Minor"],
        ["10-1", "A♯ Major"],
        ["10-0", "A♯ Minor"],
        ["11-1", "B Major"],
        ["11-0", "B Minor"],
      ].map(([id, label]) => ({ id, label })),
    };
  });

  ipcMain.handle(
    "samplette:random",
    async (_event, { filters, exclude, previousIds } = {}) => {
      const prepared = prepareKeyAtTempoMatch(filters || {});
      const baseFilters = prepared.filters;
      const match = prepared.match;
      const candidates = prepared.candidates;
      const excludeIds = Array.isArray(exclude) ? exclude : [];
      const prevIds = Array.isArray(previousIds) ? previousIds : [];
      let lastError = "No tracks match the selected filters";

      if (match && candidates.length) {
        const order = shuffleInPlace([...candidates]);
        // Try several calculated source key+BPM pairs.
        for (const candidate of order.slice(0, 8)) {
          const apiFilters = {
            ...baseFilters,
            keys: [candidate.keyId],
            "min-bpm": candidate["min-bpm"],
            "max-bpm": candidate["max-bpm"],
          };
          const payload = buildGetSamplePayload(
            apiFilters,
            excludeIds,
            prevIds,
            {
              count: 10,
            }
          );
          const data = await samplettePost("/get_sample", payload);
          if (data?.error) {
            lastError =
              data.error === true || data.error === "forbidden"
                ? "No tracks match that key at the selected tempo"
                : String(data.error);
            continue;
          }
          const list = (Array.isArray(data) ? data : data ? [data] : [])
            .filter((entry) => entry && !entry.error)
            .map((entry) => normalizeSample(entry))
            .filter((entry) => entry?.youtubeId)
            .filter((sample) => matchesKeyAtTempo(sample, match));
          if (list.length) {
            return list[Math.floor(Math.random() * list.length)];
          }
          lastError = "No tracks match that key at the selected tempo";
        }
        throw new Error(lastError);
      }

      const batchCount = hasFilters(baseFilters) ? 10 : 1;
      const payload = buildGetSamplePayload(baseFilters, excludeIds, prevIds, {
        count: batchCount,
      });
      const data = await samplettePost("/get_sample", payload);
      if (data?.error) {
        throw new Error(
          data.error === true || data.error === "forbidden"
            ? "No tracks match the selected filters"
            : String(data.error)
        );
      }
      const list = (Array.isArray(data) ? data : data ? [data] : [])
        .filter((entry) => entry && !entry.error)
        .map((entry) => normalizeSample(entry))
        .filter((entry) => entry?.youtubeId);
      if (!list.length) {
        throw new Error("No tracks match the selected filters");
      }
      return list[Math.floor(Math.random() * list.length)];
    }
  );

  ipcMain.handle("samplette:audioUrl", async (_event, videoId) => {
    const id = String(videoId || "");
    if (!/^[\w-]{6,}$/.test(id)) {
      throw new Error("Invalid YouTube id");
    }
    await resolveYoutubeAudioUrl(id);
    return `daw-yt://youtube/?v=${encodeURIComponent(id)}`;
  });
}

module.exports = {
  registerSampletteIpc,
};
