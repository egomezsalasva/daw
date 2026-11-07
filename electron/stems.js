const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { projectRoot } = require("./paths");
const { removeDir } = require("./removeDir");

const STDERR_CAP = 8 * 1024;

function stemsTempDir() {
  const dir = path.join(os.tmpdir(), "daw-stems");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function lastErrorPath() {
  return path.join(stemsTempDir(), "last-error.txt");
}

function writeLastError(text) {
  try {
    fs.writeFileSync(lastErrorPath(), String(text || ""), "utf8");
  } catch {
    // Best-effort diagnostics.
  }
}

/** True only for a real node binary — pnpm sets npm_node_execpath to itself. */
function isNodeBinary(candidate) {
  if (!candidate) {
    return false;
  }
  const base = path.basename(candidate).toLowerCase();
  return base === "node" || base === "node.exe";
}

function resolveNodeBinary() {
  const fromNpm = process.env.npm_node_execpath;
  // pnpm start sets npm_node_execpath to the pnpm executable (exit 243).
  if (isNodeBinary(fromNpm) && fs.existsSync(fromNpm)) {
    return fromNpm;
  }
  const candidates = [
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "node";
}

/** Drop onnxruntime telemetry noise; keep lines that explain a crash. */
function usefulStderr(stderr) {
  return String(stderr || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) => !/telemetry|device ID|onnxruntime-node, telemetry/i.test(line)
    )
    .join("\n")
    .trim();
}

function formatStemSplitError({ code, stderr, nodeBinary }) {
  const detail = usefulStderr(stderr);
  const base = code
    ? `Stem split exited with code ${code}`
    : "Stem split failed";
  const parts = [base];
  if (detail) {
    parts.push(detail.slice(0, 500));
  }
  if (nodeBinary) {
    parts.push(`(node: ${nodeBinary})`);
  }
  return parts.join(" — ");
}

/**
 * Minimal env for the worker. Copying Electron's full process.env can break
 * native Node addons (onnxruntime) with odd exit codes.
 */
function workerEnv() {
  const env = {
    HOME: process.env.HOME || os.homedir(),
    TMPDIR: process.env.TMPDIR || os.tmpdir(),
    USER: process.env.USER || "",
    LOGNAME: process.env.LOGNAME || "",
    LANG: process.env.LANG || "en_US.UTF-8",
    PATH: [
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
      process.env.PATH || "",
    ]
      .filter(Boolean)
      .join(":"),
  };
  // Give HTDemucs headroom; keep any existing non-Electron NODE_OPTIONS.
  const prior = String(process.env.NODE_OPTIONS || "")
    .split(/\s+/)
    .filter((flag) => flag && !flag.includes("electron"));
  if (!prior.some((flag) => flag.startsWith("--max-old-space-size"))) {
    prior.push("--max-old-space-size=8192");
  }
  env.NODE_OPTIONS = prior.join(" ");
  // Ensure every value is a string (spawn requirement).
  for (const key of Object.keys(env)) {
    if (env[key] == null) {
      delete env[key];
    } else {
      env[key] = String(env[key]);
    }
  }
  return env;
}

function consumeStdoutLines(buffer, chunk, onLine) {
  let next = buffer + chunk;
  const lines = next.split("\n");
  next = lines.pop() || "";
  for (const line of lines) {
    if (line.trim()) {
      onLine(line);
    }
  }
  return next;
}

/** Copy file bytes into a standalone Uint8Array safe for Electron IPC. */
function readStemBytes(file) {
  const buf = fs.readFileSync(file);
  return Uint8Array.from(buf);
}

function registerStemsIpc(ipcMain) {
  ipcMain.handle("stems:split", async (event, payload) => {
    if (!payload?.wav) {
      throw new Error("Missing audio data");
    }
    const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = path.join(stemsTempDir(), jobId);
    const inputPath = path.join(jobDir, "input.wav");
    const outputDir = path.join(jobDir, "out");
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(inputPath, Buffer.from(payload.wav));

    const workerPath = path.join(
      projectRoot,
      "js",
      "sampler",
      "stems-worker.mjs"
    );
    if (!fs.existsSync(workerPath)) {
      removeDir(jobDir);
      throw new Error(`Stem worker missing at ${workerPath}`);
    }

    const nodeBinary = resolveNodeBinary();
    const send = (message) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("stems:progress", message);
      }
    };

    return new Promise((resolve, reject) => {
      const child = spawn(nodeBinary, [workerPath, inputPath, outputDir], {
        cwd: projectRoot,
        env: workerEnv(),
        stdio: ["ignore", "pipe", "pipe"],
      });

      let buffer = "";
      let stderr = "";
      let settled = false;
      let result = null;
      let jsonError = null;

      const finish = (error) => {
        if (settled) {
          return;
        }
        settled = true;
        removeDir(jobDir);
        if (error) {
          writeLastError(
            `${error.message || error}\n\nstderr:\n${stderr}\nnode: ${nodeBinary}\n`
          );
          reject(error);
          return;
        }
        resolve(result);
      };

      const handleLine = (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message.type === "done") {
          const stems = {};
          for (const [name, file] of Object.entries(message.stems || {})) {
            try {
              stems[name] = readStemBytes(file);
            } catch {
              // Skip a stem that failed to write.
            }
          }
          result = { stems };
          return;
        }
        if (message.type === "error") {
          jsonError = message.message || "Stem split failed";
          finish(new Error(jsonError));
          child.kill();
          return;
        }
        send(message);
      };

      child.stdout.on("data", (chunk) => {
        buffer = consumeStdoutLines(buffer, chunk.toString("utf8"), handleLine);
      });

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
        if (stderr.length > STDERR_CAP) {
          stderr = stderr.slice(stderr.length - STDERR_CAP);
        }
      });

      child.on("error", (error) => {
        if (error.code === "ENOENT") {
          finish(
            new Error(
              "Stem split needs Node.js on your PATH (onnxruntime cannot run inside Electron)."
            )
          );
          return;
        }
        finish(error);
      });

      child.on("close", (code) => {
        if (buffer.trim()) {
          handleLine(buffer.trim());
          buffer = "";
        }
        if (settled) {
          return;
        }
        if (code === 0 && result) {
          finish(null);
          return;
        }
        if (jsonError) {
          finish(new Error(jsonError));
          return;
        }
        finish(new Error(formatStemSplitError({ code, stderr, nodeBinary })));
      });
    });
  });
}

module.exports = {
  registerStemsIpc,
  resolveNodeBinary,
  isNodeBinary,
  usefulStderr,
  formatStemSplitError,
  workerEnv,
  consumeStdoutLines,
  lastErrorPath,
};
