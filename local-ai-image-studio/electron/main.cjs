/**
 * Electron shell. It opens the React UI and, outside of `npm run dev`,
 * starts the FastAPI backend with the local Python environment.
 * ComfyUI is not started and is not bundled.
 */

const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PORT = process.env.STUDIO_PORT || "8765";
const DEV_URL = process.env.VITE_DEV_SERVER_URL || "";

let backend = null;
let windowRef = null;

function studioRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "studio");
  }
  return path.join(__dirname, "..");
}

function pythonCommand() {
  const packagedVenv = path.join(
    process.env.LOCALAPPDATA || "",
    "LocalAIImageStudio",
    "venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const homeVenv = path.join(
    process.env.HOME || "",
    ".local-ai-image-studio",
    "venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const devVenv = path.join(
    studioRoot(),
    "backend",
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  for (const candidate of [packagedVenv, homeVenv, devVenv]) {
    if (candidate && fs.existsSync(candidate)) {
      return { command: candidate, prefix: [] };
    }
  }
  if (process.platform === "win32") {
    return { command: "py", prefix: ["-3"] };
  }
  return { command: "python3", prefix: [] };
}

function startBackend() {
  const root = studioRoot();
  const python = pythonCommand();
  const env = {
    ...process.env,
    STUDIO_ROOT: root,
    STUDIO_HOST: "127.0.0.1",
    STUDIO_PORT: PORT,
  };
  if (app.isPackaged) {
    env.STUDIO_DATA_DIR = path.join(app.getPath("userData"), "data");
  }
  backend = spawn(
    python.command,
    [...python.prefix, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(PORT)],
    {
      cwd: path.join(root, "backend"),
      env,
      windowsHide: true,
      stdio: "pipe",
    },
  );
  backend.stderr?.on("data", (chunk) => {
    console.error(String(chunk));
  });
}

function stopBackend() {
  if (!backend || backend.killed) return;
  if (process.platform === "win32" && backend.pid) {
    spawn("taskkill", ["/pid", String(backend.pid), "/t", "/f"], { windowsHide: true });
    return;
  }
  backend.kill("SIGTERM");
}

function waitForHealth(timeoutMs) {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const request = http.get(`http://127.0.0.1:${PORT}/health`, (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      });
      request.on("error", () => {
        if (Date.now() - started > timeoutMs) {
          resolve(false);
          return;
        }
        setTimeout(tick, 300);
      });
    };
    tick();
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#12110f",
    title: "Local AI Image Studio",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  windowRef = window;
  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  if (DEV_URL) {
    window.loadURL(DEV_URL);
    return;
  }
  window.loadFile(path.join(__dirname, "..", "frontend", "dist", "index.html"));
}

app.whenReady().then(async () => {
  const managesBackend = !DEV_URL;
  if (managesBackend) {
    startBackend();
    const healthy = await waitForHealth(20000);
    if (!healthy) {
      dialog.showErrorBox(
        "Local API did not start",
        "Python or the backend dependencies were not found. Install Python 3.11 or newer from python.org and include the py launcher. Then run resources\\studio\\scripts\\windows-setup.ps1 once from the install folder, and open the app again. ComfyUI is separate and is not bundled.",
      );
    }
  }
  createWindow();
});

app.on("before-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  stopBackend();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
