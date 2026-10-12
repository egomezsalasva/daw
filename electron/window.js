const { BrowserWindow } = require("electron");
const path = require("path");
const { projectRoot } = require("./paths");

function createWindow() {
  const win = new BrowserWindow({
    width: 1300,
    height: 800,
    backgroundColor: "#111111",
    title: "DAW",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.maximize();
  win.loadFile(path.join(projectRoot, "index.html"));
}

module.exports = { createWindow };
