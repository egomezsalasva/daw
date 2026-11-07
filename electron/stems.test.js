import { describe, expect, it } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  usefulStderr,
  formatStemSplitError,
  workerEnv,
  consumeStdoutLines,
  isNodeBinary,
  resolveNodeBinary,
} = require("./stems.js");

describe("isNodeBinary / resolveNodeBinary", () => {
  it("rejects pnpm and other package-manager shims", () => {
    expect(isNodeBinary("/opt/homebrew/bin/node")).toBe(true);
    expect(isNodeBinary("/usr/local/bin/node.exe")).toBe(true);
    expect(
      isNodeBinary(
        "/Users/kike/Library/pnpm/package-manager-store/v11/links/@pnpm/exe/10.25.0/bin/pnpm"
      )
    ).toBe(false);
    expect(isNodeBinary("/usr/local/bin/npm")).toBe(false);
  });

  it("ignores npm_node_execpath when it points at pnpm", () => {
    const prev = process.env.npm_node_execpath;
    process.env.npm_node_execpath =
      "/Users/x/Library/pnpm/package-manager-store/v11/links/@pnpm/exe/pnpm";
    try {
      const resolved = resolveNodeBinary();
      expect(resolved).not.toMatch(/pnpm$/i);
      expect(isNodeBinary(resolved) || resolved === "node").toBe(true);
    } finally {
      if (prev === undefined) {
        delete process.env.npm_node_execpath;
      } else {
        process.env.npm_node_execpath = prev;
      }
    }
  });
});

describe("usefulStderr", () => {
  it("drops onnx telemetry noise", () => {
    expect(
      usefulStderr(
        "2026 [W:onnxruntime:onnxruntime-node, telemetry.cc] Failed to persist telemetry device ID\nFatal: boom\n"
      )
    ).toBe("Fatal: boom");
  });
});

describe("formatStemSplitError", () => {
  it("includes exit code, stderr detail, and node path", () => {
    expect(
      formatStemSplitError({
        code: 243,
        stderr: "dlopen failed: library not loaded",
        nodeBinary: "/opt/homebrew/bin/node",
      })
    ).toBe(
      "Stem split exited with code 243 — dlopen failed: library not loaded — (node: /opt/homebrew/bin/node)"
    );
  });

  it("still reports the code when stderr is only telemetry", () => {
    expect(
      formatStemSplitError({
        code: 243,
        stderr:
          "[W:onnxruntime:onnxruntime-node, telemetry.cc] Failed to persist telemetry device ID",
        nodeBinary: "/opt/homebrew/bin/node",
      })
    ).toBe("Stem split exited with code 243 — (node: /opt/homebrew/bin/node)");
  });
});

describe("workerEnv", () => {
  it("uses a minimal env without Electron flags", () => {
    process.env.ELECTRON_RUN_AS_NODE = "1";
    process.env.ELECTRON_NO_ASAR = "1";
    try {
      const env = workerEnv();
      expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
      expect(env.ELECTRON_NO_ASAR).toBeUndefined();
      expect(env.PATH).toContain("/opt/homebrew/bin");
      expect(env.HOME).toBeTruthy();
      expect(env.NODE_OPTIONS).toContain("--max-old-space-size=8192");
    } finally {
      delete process.env.ELECTRON_RUN_AS_NODE;
      delete process.env.ELECTRON_NO_ASAR;
    }
  });
});

describe("consumeStdoutLines", () => {
  it("keeps an incomplete trailing line in the buffer", () => {
    const lines = [];
    const rest = consumeStdoutLines(
      "",
      '{"type":"status"}\n{"type":"pro',
      (line) => lines.push(line)
    );
    expect(lines).toEqual(['{"type":"status"}']);
    expect(rest).toBe('{"type":"pro');
  });
});
