const { app } = require("electron");
const fs = require("fs");
const path = require("path");

function packsDir() {
  const dir = path.join(app.getPath("userData"), "packs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function packName(value) {
  const name = String(value || "")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .slice(0, 60);
  return name || null;
}

function registerPacksIpc(ipcMain) {
  ipcMain.handle("pack:list", async () => {
    try {
      return fs
        .readdirSync(packsDir())
        .filter((file) => file.endsWith(".json"))
        .map((file) => file.replace(/\.json$/, ""))
        .sort();
    } catch {
      return [];
    }
  });

  ipcMain.handle("pack:save", async (_event, pack) => {
    const name = packName(pack?.name);
    if (!name) {
      return false;
    }
    fs.writeFileSync(
      path.join(packsDir(), `${name}.json`),
      JSON.stringify({
        name,
        keys: pack.keys && typeof pack.keys === "object" ? pack.keys : {},
        maps: pack.maps && typeof pack.maps === "object" ? pack.maps : {},
      })
    );
    return true;
  });

  ipcMain.handle("pack:load", async (_event, value) => {
    const name = packName(value);
    if (!name) {
      return null;
    }
    try {
      return JSON.parse(
        fs.readFileSync(path.join(packsDir(), `${name}.json`), "utf8")
      );
    } catch {
      return null;
    }
  });

  ipcMain.handle("pack:remove", async (_event, value) => {
    const name = packName(value);
    if (!name) {
      return false;
    }
    try {
      fs.unlinkSync(path.join(packsDir(), `${name}.json`));
      return true;
    } catch {
      return false;
    }
  });
}

module.exports = { registerPacksIpc };
