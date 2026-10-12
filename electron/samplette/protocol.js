const { net, protocol } = require("electron");
const { resolveYoutubeAudioUrl } = require("./ytdlp");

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
      const audioUrl = await resolveYoutubeAudioUrl(videoId);
      const headers = {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: "https://www.youtube.com/",
      };
      // Forward Range so the <audio> element can seek / buffer progressively.
      const range = request.headers.get("Range");
      if (range) {
        headers.Range = range;
      }
      const upstream = await net.fetch(audioUrl, { headers });
      const outHeaders = new Headers(upstream.headers);
      outHeaders.set("Access-Control-Allow-Origin", "*");
      outHeaders.set("Access-Control-Allow-Headers", "*");
      outHeaders.set("Accept-Ranges", "bytes");
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: outHeaders,
      });
    } catch (error) {
      return new Response(String(error.message || error), { status: 502 });
    }
  });
}

module.exports = {
  registerSampletteProtocol,
};
