# Lenlu DJ requirements

## Installed desktop app

| Platform | Supported build |
| --- | --- |
| Windows | x64 Windows desktop with a supported Electron runtime |
| macOS | Intel or Apple silicon. Both architectures are in the same PKG |
| Linux | x86-64 graphical desktop with glibc, GTK 3, NSS, ALSA and the standard Chromium desktop libraries. CI installs and launches the package on Ubuntu 24.04 |

Use a stereo audio output and at least 4 GB RAM. An 8 GB laptop is preferable for large decoded audio files. The desktop installer includes the Rust executable, desktop runtime, UI assets, font and platform-specific search helper. You can mix local files without installing Node.js, Rust, Python, a separate browser or yt-dlp.

YouTube search and playback need network access and depend on the media provider. Microphone talkover requires an audio input and permission. The desktop controller can open as a separate window on a second monitor.

## Build verification

The build requires Rust stable, Node.js 24, npm and Python 3.11 or newer. The workflow fetches locked JavaScript and Rust dependencies, verifies the SHA-256 digest of the search helper and tests the Rust DSP. Linux needs a graphical display or Xvfb for its installed-app test. macOS uses Xcode command-line tools and both Rust target architectures.
