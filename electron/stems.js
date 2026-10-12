const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { projectRoot } = require("./paths");
const { removeDir } = require("./removeDir");

function stemsTempDir() {
  const dir = path.join(os.tmpdir(), "daw-stems");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveNodeBinary() {
  if (
    process.env.npm_node_execpath &&
    fs.existsSync(process.env.npm_node_execpath)
  ) {
    return process.env.npm_node_execpath;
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
    const send = (message) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("stems:progress", message);
      }
    };

    return new Promise((resolve, reject) => {
      const child = spawn(
        resolveNodeBinary(),
        [workerPath, inputPath, outputDir],
        {
          cwd: projectRoot,
          env: process.env,
          stdio: ["ignore", "pipe", "pipe"],
        }
      );

      let buffer = "";
      let settled = false;
      let result = null;

      const finish = (error) => {
        if (settled) {
          return;
        }
        settled = true;
        removeDir(jobDir);
        if (error) {
          reject(error);
          return;
        }
        resolve(result);
      };

      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) {
            continue;
          }
          let message;
          try {
            message = JSON.parse(line);
          } catch {
            continue;
          }
          if (message.type === "done") {
            const stems = {};
            for (const [name, file] of Object.entries(message.stems || {})) {
              try {
                stems[name] = new Uint8Array(fs.readFileSync(file));
              } catch {
                // Skip a stem that failed to write.
              }
            }
            result = { stems };
            continue;
          }
          if (message.type === "error") {
            finish(new Error(message.message || "Stem split failed"));
            child.kill();
            return;
          }
          send(message);
        }
      });

      child.stderr.on("data", () => {
        // onnxruntime prints noisy telemetry; progress comes via stdout JSON.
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
        if (code === 0 && result) {
          finish(null);
          return;
        }
        finish(
          new Error(
            code ? `Stem split exited with code ${code}` : "Stem split failed"
          )
        );
      });
    });
  });
}

module.exports = { registerStemsIpc };
