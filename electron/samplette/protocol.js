const { net, protocol } = require("electron");
const {
  invalidateYoutubeAudioUrl,
  resolveYoutubeAudioUrl,
} = require("./ytdlp");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "daw-yt",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
]);

function youtubeAudioHeaders(range) {
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: "https://www.youtube.com/",
    Origin: "https://www.youtube.com",
    Accept: "*/*",
  };
  if (range) {
    headers.Range = range;
  }
  return headers;
}

function passthroughResponse(upstream) {
  const outHeaders = new Headers(upstream.headers);
  outHeaders.set("Access-Control-Allow-Origin", "*");
  outHeaders.set("Access-Control-Allow-Headers", "*");
  outHeaders.set("Accept-Ranges", "bytes");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

async function fetchYoutubeAudio(videoId, range, { force = false } = {}) {
  const audioUrl = await resolveYoutubeAudioUrl(videoId, { force });
  return net.fetch(audioUrl, { headers: youtubeAudioHeaders(range) });
}

function registerSampletteProtocol() {
  protocol.handle("daw-yt", async (request) => {
    try {
      const parsed = new URL(request.url);
      const videoId =
        parsed.searchParams.get("v") ||
        parsed.hostname ||
        parsed.pathname.replace(/\//g, "");
      if (!videoId || videoId === "youtube") {
        return new Response("Missing video id", { status: 400 });
      }
      const range = request.headers.get("Range");
      let upstream = await fetchYoutubeAudio(videoId, range);

      // Signed googlevideo URLs expire / get revoked — drop cache and retry once.
      if (
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 410
      ) {
        try {
          await upstream.body?.cancel?.();
        } catch {
          // Ignore.
        }
        invalidateYoutubeAudioUrl(videoId);
        upstream = await fetchYoutubeAudio(videoId, range, { force: true });
      }

      return passthroughResponse(upstream);
    } catch (error) {
      return new Response(String(error.message || error), { status: 502 });
    }
  });
}

module.exports = {
  registerSampletteProtocol,
};
