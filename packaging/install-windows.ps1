$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

Write-Host "=== Phase · Lenlu DJ (Arunesh · Lenlu Groups) — Windows Laptop Installer ===" -ForegroundColor Cyan

$cargo = Get-Command cargo -ErrorAction SilentlyContinue
if ($cargo -and (Test-Path "src-rust\Cargo.toml")) {
    Write-Host "[1/3] Rust Cargo detected - building native lenlu-dj.exe..."
    cargo build --release --manifest-path src-rust\Cargo.toml
    New-Item -ItemType Directory -Force -Path "bin" | Out-Null
    if (Test-Path "src-rust\target\release\lenlu-dj.exe") {
        Copy-Item "src-rust\target\release\lenlu-dj.exe" "bin\lenlu-dj.exe" -Force
        & ".\bin\lenlu-dj.exe" --dsp-selftest
    }
} else {
    Write-Host "[1/3] Cargo not found - skipping native Rust compilation."
}

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node -and (Test-Path "package.json")) {
    Write-Host "[2/3] Installing Node.js production dependencies..."
    npm install --omit=dev --no-audit --no-fund
} else {
    Write-Host "[2/3] Node.js not found - install Node.js LTS from https://nodejs.org or use bin\lenlu-dj.exe."
}

$ytdlp = Get-Command yt-dlp -ErrorAction SilentlyContinue
if ($ytdlp) {
    Write-Host "[3/3] yt-dlp detected - direct YouTube decoding enabled."
} else {
    Write-Host "[3/3] Optional: install yt-dlp (winget install yt-dlp.yt-dlp) for direct stream decoding."
}

Write-Host ""
Write-Host "Setup complete! Double-click start-lenlu-dj.bat or run .\start-lenlu-dj.bat" -ForegroundColor Green
