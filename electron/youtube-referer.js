const { session } = require("electron");

/** YouTube rejects embeds from file:// (no Referer) with error 153. */
function installYoutubeEmbedReferer() {
  const referer = "https://samplette.io/";
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        "https://www.youtube.com/embed/*",
        "https://www.youtube-nocookie.com/embed/*",
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      let hasReferer = false;
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === "referer") {
          if (headers[name]) {
            hasReferer = true;
          } else {
            delete headers[name];
          }
        }
      }
      if (!hasReferer) {
        headers.Referer = referer;
      }
      callback({ requestHeaders: headers });
    }
  );
}

module.exports = { installYoutubeEmbedReferer };
