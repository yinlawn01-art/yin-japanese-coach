const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");

function python() {
  const win = process.platform === "win32";
  const devVenv = path.join(root, "backend", ".venv", win ? "Scripts/python.exe" : "bin/python");
  const local = path.join(
    process.env.LOCALAPPDATA || "",
    "LocalAIImageStudio",
    "venv",
    win ? "Scripts/python.exe" : "bin/python",
  );
  const home = path.join(process.env.HOME || "", ".local-ai-image-studio", "venv", "bin/python");
  if (fs.existsSync(devVenv)) return { command: devVenv, prefix: [] };
  if (win && fs.existsSync(local)) return { command: local, prefix: [] };
  if (!win && fs.existsSync(home)) return { command: home, prefix: [] };
  if (win) return { command: "py", prefix: ["-3"] };
  return { command: "python3", prefix: [] };
}

const py = python();
const child = spawn(
  py.command,
  [...py.prefix, "-m", "uvicorn", "app.main:app", "--app-dir", "backend", "--host", "127.0.0.1", "--port", "8765", "--reload"],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, STUDIO_ROOT: root, STUDIO_HOST: "127.0.0.1", STUDIO_PORT: "8765" },
  },
);

child.on("exit", (code) => process.exit(code ?? 0));
