# Phase · Lenlu DJ — System & Laptop Requirements

**Developer:** Arunesh  
**Studio:** Lenlu Groups  

---

## 1. Recommended Laptop Hardware (for Smooth 60 FPS Waveforms & Live Web Audio)

- **Operating System:** Windows 10/11 (64-bit), macOS 12+ (Apple Silicon / Intel), or Ubuntu / Fedora / Arch Linux (64-bit)
- **Processor:** Dual-core 2.0 GHz+ (Intel i3 / AMD Ryzen 3 / Apple M1 or newer)
- **Memory (RAM):** 4 GB minimum (8 GB recommended when mixing uncompressed FLAC/WAV files + live YouTube embeds)
- **Audio Hardware:** Built-in laptop speakers/headphones or external USB/ASIO/CoreAudio DJ audio interface
- **Browser:** Latest Google Chrome, Microsoft Edge, Brave, or Safari (Web Audio API + WebGL/Canvas 2D)

---

## 2. Runtime Options (Choose Either One)

### Option A — Native Rust Launcher (Fastest, Zero Node Runtime Required)
When launching via the compiled **`lenlu-dj`** Rust binary (included in platform release packages or built from `/src-rust/`):
- **Rust Toolchain (only if building from source):** `rustc` & `cargo` 1.75+ (`https://rustup.rs`)
- Zero crates.io downloads needed — built purely on the Rust standard library (`std`) for fast compilation and instant cold startup.
- Includes built-in **10-Band Peaking EQ + Schroeder Stereo Reverb DSP self-check** (`lenlu-dj --dsp-selftest`).

### Option B — Portable Node.js Server (Cross-Platform Universal Mode)
- **Node.js:** v18.18+ or v20+ / v22 LTS (`https://nodejs.org`)
- **npm packages:** `express`, `react`, `react-dom`, `framer-motion`, `esbuild` (installed automatically by the bundle installer)

---

## 3. Optional Extras

- **`yt-dlp` (Recommended for native YouTube search & direct audio stream decoding):**  
  Install via `brew install yt-dlp`, `winget install yt-dlp.yt-dlp`, or `pipx install yt-dlp`.  
  If `yt-dlp` is not present, Phase · Lenlu DJ still runs YouTube song search & privacy-enhanced embeds seamlessly at unmuted 100% default volume.
- **Microphone / Line-In Permission:** Required only if engaging the top-bar **Mic** talkover button.

---

## 4. Quick Install & Launch on Any Laptop

### Linux & macOS
```bash
chmod +x install-linux-macos.sh
./install-linux-macos.sh
./start-lenlu-dj.sh
```

### Windows (PowerShell)
```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
.\install-windows.ps1
.\start-lenlu-dj.bat
```
