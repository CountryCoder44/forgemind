import path from "node:path";
// Named ESM imports of "electron" (e.g. `import { app } from "electron"`) crash Node's CJS
// named-export pre-parser when the main process itself is loaded as ESM - electron's special
// module shape isn't a normal CJS module.exports object. Default-import + destructure instead;
// this file builds to CommonJS (see package.json), so __dirname is also a native CJS global.
import electron, { type BrowserWindow as BrowserWindowType } from "electron";
import { registerIpcHandlers } from "./ipc.js";

const { app, BrowserWindow, shell } = electron;

let mainWindow: BrowserWindowType | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.on("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url);
    return { action: "deny" };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  registerIpcHandlers(() => mainWindow);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
