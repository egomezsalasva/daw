const { app } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { YT_DLP_RELEASE } = require("./constants");

const audioUrlCache = new Map();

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

module.exports = {
  resolveYoutubeAudioUrl,
};
