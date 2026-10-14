const { app } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { YT_DLP_RELEASE } = require("./constants");

const audioUrlCache = new Map();
/** In-flight resolves so parallel daw-yt requests share one yt-dlp run. */
const audioUrlPending = new Map();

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
  const projectRoot = path.join(__dirname, "..", "..");
  const bundled = path.join(projectRoot, "bin", "yt-dlp");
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

/** googlevideo links die at `expire`; never keep them past that. */
function cacheExpiryFromUrl(audioUrl) {
  const fallback = Date.now() + 20 * 60 * 1000;
  try {
    const expireSec = Number(new URL(audioUrl).searchParams.get("expire"));
    if (Number.isFinite(expireSec) && expireSec > 1_000_000_000) {
      // Skew early so we refresh before Google starts returning 403.
      return Math.min(fallback, expireSec * 1000 - 90 * 1000);
    }
  } catch {
    // Ignore bad URLs.
  }
  return fallback;
}

function invalidateYoutubeAudioUrl(videoId) {
  const id = String(videoId || "");
  if (!id) {
    return;
  }
  audioUrlCache.delete(id);
}

async function resolveYoutubeAudioUrl(videoId, { force = false } = {}) {
  if (!videoId) {
    throw new Error("Missing YouTube id");
  }
  const id = String(videoId);
  if (force) {
    invalidateYoutubeAudioUrl(id);
  } else {
    const cached = audioUrlCache.get(id);
    if (cached && cached.expires > Date.now()) {
      return cached.url;
    }
  }

  const pending = audioUrlPending.get(id);
  if (pending && !force) {
    return pending;
  }

  const task = (async () => {
    const pageUrl = `https://www.youtube.com/watch?v=${id}`;
    const url = await runYtDlp([
      "-f",
      "bestaudio/best",
      "-g",
      "--no-playlist",
      "--no-cache-dir",
      pageUrl,
    ]);
    const audioUrl = url.split("\n").filter(Boolean).pop();
    if (!audioUrl) {
      throw new Error("No audio URL from YouTube");
    }
    // Only the latest in-flight resolve may write cache (force refresh race).
    if (audioUrlPending.get(id) === task) {
      const expires = cacheExpiryFromUrl(audioUrl);
      if (expires > Date.now()) {
        audioUrlCache.set(id, { url: audioUrl, expires });
      } else {
        invalidateYoutubeAudioUrl(id);
      }
    }
    return audioUrl;
  })();

  audioUrlPending.set(id, task);
  try {
    return await task;
  } finally {
    if (audioUrlPending.get(id) === task) {
      audioUrlPending.delete(id);
    }
  }
}

module.exports = {
  resolveYoutubeAudioUrl,
  invalidateYoutubeAudioUrl,
};
