const { app, net, protocol } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");

const SAMPLETTE_ORIGIN = "https://samplette.io";
const YT_DLP_RELEASE =
  "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos";

let sampletteSession = null;
const audioUrlCache = new Map();

function httpRequest(
  method,
  urlPath,
  { body, headers = {}, cookies = "" } = {}
) {
  return new Promise((resolve, reject) => {
    const data = body != null ? JSON.stringify(body) : null;
    const req = https.request(
      {
        hostname: "samplette.io",
        path: urlPath,
        method,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "*/*",
          Origin: SAMPLETTE_ORIGIN,
          Referer: `${SAMPLETTE_ORIGIN}/`,
          ...(cookies ? { Cookie: cookies } : {}),
          ...(data
            ? {
                "Content-Type": "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(data),
                "X-Requested-With": "XMLHttpRequest",
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: buf,
          });
        });
      }
    );
    req.on("error", reject);
    if (data) {
      req.write(data);
    }
    req.end();
  });
}

function parseSetCookies(setCookie) {
  if (!setCookie) {
    return "";
  }
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((cookie) => cookie.split(";")[0]).join("; ");
}

function metaContent(html, name) {
  const re = new RegExp(
    `<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
    "i"
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
    "i"
  );
  return (html.match(re) || html.match(re2) || [])[1] || null;
}

async function ensureSampletteSession(force = false) {
  if (!force && sampletteSession?.csrf && sampletteSession?.appVersion) {
    return sampletteSession;
  }
  const home = await httpRequest("GET", "/");
  if (home.status >= 400) {
    throw new Error("Could not reach Samplette");
  }
  sampletteSession = {
    cookies: parseSetCookies(home.headers["set-cookie"]),
    csrf: metaContent(home.body, "csrf-token"),
    appVersion: metaContent(home.body, "app-version"),
  };
  if (!sampletteSession.csrf || !sampletteSession.appVersion) {
    throw new Error("Samplette session tokens missing");
  }
  return sampletteSession;
}

async function samplettePost(urlPath, payload) {
  let session = await ensureSampletteSession();
  const send = () =>
    httpRequest("POST", urlPath, {
      body: payload,
      cookies: session.cookies,
      headers: {
        "X-CSRFToken": session.csrf,
        "App-Version": session.appVersion,
      },
    });

  let response = await send();
  if (response.status === 400 || response.status === 403) {
    session = await ensureSampletteSession(true);
    response = await send();
  }
  if (response.status >= 400) {
    throw new Error(`Samplette request failed (${response.status})`);
  }
  try {
    return JSON.parse(response.body);
  } catch {
    throw new Error("Invalid Samplette response");
  }
}

async function sampletteGet(urlPath) {
  const session = await ensureSampletteSession();
  const response = await httpRequest("GET", urlPath, {
    cookies: session.cookies,
  });
  if (response.status >= 400) {
    throw new Error(`Samplette request failed (${response.status})`);
  }
  return JSON.parse(response.body);
}

function hasFilters(filters) {
  if (!filters || typeof filters !== "object") {
    return false;
  }
  const lists = ["genres", "styles", "countries", "keys", "keywords"];
  if (lists.some((key) => Array.isArray(filters[key]) && filters[key].length)) {
    return true;
  }
  for (const key of [
    "min-bpm",
    "max-bpm",
    "min-views",
    "max-views",
    "min-year",
    "max-year",
  ]) {
    if (filters[key] != null && filters[key] !== "") {
      return true;
    }
  }
  return Boolean(filters.topic);
}

function buildGetSamplePayload(filters, exclude = [], previousIds = []) {
  const filtered = hasFilters(filters);
  const excludeIds = exclude
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id));
  const prevIds = previousIds
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id));
  const payload = {
    "include-previously-seen": false,
    exclude: excludeIds.slice(0, 10000),
    "previous-ids": prevIds.slice(0, 10000),
    kind: filtered ? "filter" : "random",
    count: filtered ? 10 : 1,
    "repeat-between-sessions": false,
  };
  if (!filtered) {
    payload.id = null;
  }
  if (filtered) {
    payload.filters = {
      genres: [...(filters.genres || [])],
      styles: [...(filters.styles || [])],
      countries: [...(filters.countries || [])],
      keys: [...(filters.keys || [])],
      "min-bpm": filters["min-bpm"] ?? null,
      "max-bpm": filters["max-bpm"] ?? null,
      "min-views": filters["min-views"] ?? null,
      "max-views": filters["max-views"] ?? null,
      "min-year": filters["min-year"] ?? null,
      "max-year": filters["max-year"] ?? null,
      "strict-genre": Boolean(filters["strict-genre"]),
      "exclude-genre": Boolean(filters["exclude-genre"]),
      "strict-style": Boolean(filters["strict-style"]),
      "exclude-style": Boolean(filters["exclude-style"]),
      "strict-keywords": Boolean(filters["strict-keywords"]),
      "exclude-keywords": Boolean(filters["exclude-keywords"]),
      "exclude-country": Boolean(filters["exclude-country"]),
      "exclude-key": Boolean(filters["exclude-key"]),
      topic: Boolean(filters.topic),
      keywords: [...(filters.keywords || [])],
    };
  }
  return payload;
}

function youtubeIdFromUrl(url) {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) {
      return parsed.pathname.replace(/^\//, "") || null;
    }
    return parsed.searchParams.get("v");
  } catch {
    const match = String(url).match(/[?&]v=([\w-]{6,})/);
    return match ? match[1] : null;
  }
}

function commandExists(command) {
  return new Promise((resolve) => {
    const child = spawn("which", [command]);
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.on("close", (code) => {
      resolve(code === 0 ? out.trim() : null);
    });
    child.on("error", () => resolve(null));
  });
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const file = fs.createWriteStream(dest);
    const get = url.startsWith("https") ? https.get : http.get;
    get(url, (res) => {
      if (
        res.statusCode >= 300 &&
        res.statusCode < 400 &&
        res.headers.location
      ) {
        file.close();
        fs.unlink(dest, () => {});
        downloadFile(res.headers.location, dest).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.unlink(dest, () => {});
        reject(new Error(`Download failed (${res.statusCode})`));
        return;
      }
      res.pipe(file);
      file.on("finish", () => {
        file.close(() => {
          fs.chmodSync(dest, 0o755);
          resolve(dest);
        });
      });
    }).on("error", (error) => {
      file.close();
      fs.unlink(dest, () => {});
      reject(error);
    });
  });
}

async function ensureYtDlp() {
  const fromPath = await commandExists("yt-dlp");
  if (fromPath) {
    return fromPath;
  }
  const bundled = path.join(__dirname, "bin", "yt-dlp");
  if (fs.existsSync(bundled)) {
    return bundled;
  }
  const cached = path.join(app.getPath("userData"), "bin", "yt-dlp");
  if (fs.existsSync(cached)) {
    return cached;
  }
  await downloadFile(YT_DLP_RELEASE, cached);
  return cached;
}

function runYtDlp(args) {
  return new Promise(async (resolve, reject) => {
    let bin;
    try {
      bin = await ensureYtDlp();
    } catch (error) {
      reject(error);
      return;
    }
    const child = spawn(bin, args, { env: process.env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && stdout.trim()) {
        resolve(stdout.trim());
        return;
      }
      const raw =
        stderr.trim().split("\n").pop() ||
        `yt-dlp failed${code != null ? ` (${code})` : ""}`;
      reject(new Error(friendlyYtError(raw)));
    });
  });
}

function friendlyYtError(raw) {
  const text = String(raw || "");
  const lower = text.toLowerCase();
  if (
    lower.includes("not available") ||
    lower.includes("private video") ||
    lower.includes("video has been removed") ||
    lower.includes("is unavailable") ||
    lower.includes("copyright") ||
    lower.includes("who has blocked it")
  ) {
    return "This YouTube video is unavailable";
  }
  if (lower.includes("sign in to confirm") || lower.includes("age")) {
    return "This YouTube video is age-restricted";
  }
  // Strip yt-dlp / Electron IPC noise from the status line.
  return (
    text
      .replace(/^ERROR:\s*/i, "")
      .replace(/^\[youtube\]\s*[\w-]+:\s*/i, "")
      .replace(/^Error invoking remote method '[^']+':\s*Error:\s*/i, "")
      .trim() || "YouTube audio failed"
  );
}

async function resolveYoutubeAudioUrl(videoId) {
  if (!videoId) {
    throw new Error("Missing YouTube id");
  }
  const cached = audioUrlCache.get(videoId);
  if (cached && cached.expires > Date.now()) {
    return cached.url;
  }
  const pageUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const url = await runYtDlp([
    "-f",
    "bestaudio/best",
    "-g",
    "--no-playlist",
    pageUrl,
  ]);
  const audioUrl = url.split("\n").filter(Boolean).pop();
  if (!audioUrl) {
    throw new Error("No audio URL from YouTube");
  }
  audioUrlCache.set(videoId, {
    url: audioUrl,
    expires: Date.now() + 1000 * 60 * 60 * 4,
  });
  return audioUrl;
}

function normalizeSample(entry) {
  if (!entry || entry.error) {
    return null;
  }
  const youtubeId = youtubeIdFromUrl(entry.url);
  const artists = entry.discogs?.artist_array || [];
  const labels = (entry.discogs?.label_array || [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter(Boolean);
  const title =
    entry.best_title ||
    entry.title ||
    (artists.length ? artists.join(", ") : "Samplette");
  const channelId = entry.channel_id || null;
  const mbid = entry.acousticbrainz?.mbid || null;
  const coverImage = entry.discogs?.cover_image || entry.discogs?.thumb || null;
  return {
    id: entry.id,
    title,
    artists,
    artist: artists.join(", ") || null,
    release: entry.discogs?.title || null,
    channel: entry.channel || "",
    channelId,
    channelUrl: channelId
      ? `https://www.youtube.com/channel/${channelId}`
      : null,
    url: entry.url,
    youtubeId,
    duration: Number(entry.duration) || 0,
    views: entry.views ?? null,
    year: entry.discogs?.year ?? null,
    genres: entry.discogs?.genre_array || [],
    styles: entry.discogs?.style_array || [],
    country: entry.discogs?.country || null,
    labels,
    label: labels.join(", ") || null,
    copyright: entry.discogs?.copyright || null,
    discogsUri: entry.discogs?.uri || null,
    acousticbrainzMbid: mbid,
    acousticbrainzUrl: mbid ? `https://acousticbrainz.org/${mbid}` : null,
    coverImage,
    thumb: youtubeId
      ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
      : coverImage,
    tempo: entry.acousticbrainz?.tempo ?? null,
    key:
      entry.acousticbrainz?.tonality ||
      (entry.acousticbrainz?.key && entry.acousticbrainz?.scale
        ? `${entry.acousticbrainz.key} ${entry.acousticbrainz.scale}`
        : null),
  };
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
      const payload = buildGetSamplePayload(
        filters,
        Array.isArray(exclude) ? exclude : [],
        Array.isArray(previousIds) ? previousIds : []
      );
      const data = await samplettePost("/get_sample", payload);
      if (data?.error) {
        throw new Error(
          data.error === true || data.error === "forbidden"
            ? "No tracks match the selected filters"
            : String(data.error)
        );
      }
      const list = (Array.isArray(data) ? data : data ? [data] : []).filter(
        (entry) => entry && !entry.error
      );
      if (list.length === 0) {
        throw new Error("No tracks match the selected filters");
      }
      const sample = normalizeSample(
        list[Math.floor(Math.random() * list.length)]
      );
      if (!sample?.youtubeId) {
        throw new Error("Samplette returned no playable track");
      }
      return sample;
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

module.exports = {
  registerSampletteIpc,
  registerSampletteProtocol,
};
