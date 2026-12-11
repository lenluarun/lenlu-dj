#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
echo "=== Phase · Lenlu DJ (Arunesh · Lenlu Groups) — Laptop Installer ==="

if command -v cargo >/dev/null 2>&1 && [ -f "src-rust/Cargo.toml" ]; then
  echo "[1/3] Rust toolchain detected — building optimized native lenlu-dj engine..."
  cargo build --release --manifest-path src-rust/Cargo.toml
  mkdir -p bin
  if [ -f "src-rust/target/release/lenlu-dj" ]; then
    cp "src-rust/target/release/lenlu-dj" "bin/lenlu-dj"
    chmod +x "bin/lenlu-dj"
    ./bin/lenlu-dj --dsp-selftest || true
  fi
else
  echo "[1/3] Cargo not found — skipping native Rust compilation (will use Node.js runtime)."
fi

if command -v node >/dev/null 2>&1 && [ -f "package.json" ]; then
  echo "[2/3] Installing Node.js production dependencies..."
  npm install --omit=dev --no-audit --no-fund
else
  echo "[2/3] Node.js not found — ensure ./bin/lenlu-dj is built or install Node.js 20+."
fi

if command -v yt-dlp >/dev/null 2>&1; then
  echo "[3/3] yt-dlp detected ($(yt-dlp --version)) — full YouTube audio decoding ready."
else
  echo "[3/3] Optional: install yt-dlp (brew install yt-dlp / pipx install yt-dlp) for direct stream decoding."
fi

chmod +x start-lenlu-dj.sh 2>/dev/null || true
echo ""
echo "Installation complete! Launch Phase · Lenlu DJ anytime with:"
echo "  ./start-lenlu-dj.sh"
