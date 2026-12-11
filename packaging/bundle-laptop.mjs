#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "dist-laptop", "phase-lenlu-dj-portable");

const copyItems = [
  "ui",
  "public",
  "frontend",
  "src-rust",
  "tests",
  "server.js",
  "package.json",
  "package-lock.json",
  "metadata.json",
  "README.md",
  "ARCHITECTURE.md",
  "REQUIREMENTS.md",
];

function copyRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    const base = path.basename(src);
    if (base === "node_modules" || base === "target" || base === ".git") return;
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const item of copyItems) {
  copyRecursive(path.join(rootDir, item), path.join(outDir, item));
}

// Copy installer & portable start scripts
fs.copyFileSync(
  path.join(__dirname, "install-linux-macos.sh"),
  path.join(outDir, "install-linux-macos.sh")
);
fs.chmodSync(path.join(outDir, "install-linux-macos.sh"), 0o755);

fs.copyFileSync(
  path.join(__dirname, "install-windows.ps1"),
  path.join(outDir, "install-windows.ps1")
);

// Include precompiled Rust release binary if available
const binDir = path.join(outDir, "bin");
fs.mkdirSync(binDir, { recursive: true });
for (const exeName of ["lenlu-dj", "lenlu-dj.exe"]) {
  const candidate = path.join(rootDir, "src-rust", "target", "release", exeName);
  if (fs.existsSync(candidate)) {
    const dest = path.join(binDir, exeName);
    fs.copyFileSync(candidate, dest);
    if (!exeName.endsWith(".exe")) fs.chmodSync(dest, 0o755);
  }
}

const startSh = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ -x "./bin/lenlu-dj" ]; then
  exec "./bin/lenlu-dj" --root "." --port "\${PORT:-3000}"
fi
echo "Starting Phase · Lenlu DJ on http://127.0.0.1:\${PORT:-3000} ..."
if command -v node >/dev/null 2>&1; then
  if [ ! -d "node_modules/express" ]; then
    npm install --omit=dev --no-audit --no-fund
  fi
  exec node server.js
fi
echo "Error: Neither native ./bin/lenlu-dj nor Node.js was found. Run ./install-linux-macos.sh first." >&2
exit 1
`;
fs.writeFileSync(path.join(outDir, "start-lenlu-dj.sh"), startSh, { mode: 0o755 });

const startBat = `@echo off
setlocal
cd /d "%~dp0"
if exist "bin\\lenlu-dj.exe" (
  "bin\\lenlu-dj.exe" --root "." --port 3000
  exit /b %ERRORLEVEL%
)
where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
  if not exist "node_modules\\express" (
    call npm install --omit=dev --no-audit --no-fund
  )
  start "" "http://127.0.0.1:3000"
  node server.js
  exit /b %ERRORLEVEL%
)
echo Neither bin\\lenlu-dj.exe nor Node.js was found. Run install-windows.ps1 first.
pause
exit /b 1
`;
fs.writeFileSync(path.join(outDir, "start-lenlu-dj.bat"), startBat);

console.log(`Portable laptop bundle created at: ${outDir}`);
