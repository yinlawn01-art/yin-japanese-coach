const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const win = process.platform === "win32";
const devVenv = path.join(root, "backend", ".venv", win ? "Scripts/python.exe" : "bin/python");
const command = fs.existsSync(devVenv) ? devVenv : win ? "py" : "python3";
const prefix = command === "py" ? ["-3"] : [];
const child = spawn(command, [...prefix, ...process.argv.slice(2)], {
  cwd: path.join(root, "backend"),
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code) => process.exit(code ?? 1));
