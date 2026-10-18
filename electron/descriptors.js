const { app } = require("electron");
const fs = require("fs");
const path = require("path");

function descriptorsPath() {
  return path.join(app.getPath("userData"), "slice-descriptors.json");
}

function normalizeList(value) {
  const raw = Array.isArray(value) ? value : [];
  const out = [];
  const seen = new Set();
  raw.forEach((entry) => {
    const label = String(entry || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    if (!label) {
      return;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    out.push(label);
  });
  return out.sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" })
  );
}

function readDescriptors() {
  try {
    const raw = JSON.parse(fs.readFileSync(descriptorsPath(), "utf8"));
    return normalizeList(raw?.descriptors ?? raw);
  } catch {
    return [];
  }
}

function writeDescriptors(list) {
  const descriptors = normalizeList(list);
  fs.writeFileSync(descriptorsPath(), JSON.stringify({ descriptors }, null, 2));
  return descriptors;
}

function registerDescriptorsIpc(ipcMain) {
  ipcMain.handle("descriptors:list", async () => readDescriptors());

  ipcMain.handle("descriptors:set", async (_event, list) =>
    writeDescriptors(list)
  );

  ipcMain.handle("descriptors:add", async (_event, value) => {
    const label = String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    if (!label) {
      return readDescriptors();
    }
    const current = readDescriptors();
    if (current.some((entry) => entry.toLowerCase() === label.toLowerCase())) {
      return current;
    }
    return writeDescriptors([...current, label]);
  });

  ipcMain.handle("descriptors:remove", async (_event, value) => {
    const key = String(value || "")
      .trim()
      .toLowerCase();
    if (!key) {
      return readDescriptors();
    }
    return writeDescriptors(
      readDescriptors().filter((entry) => entry.toLowerCase() !== key)
    );
  });
}

module.exports = { registerDescriptorsIpc };
