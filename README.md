# Lenlu DJ

Lenlu DJ is a two-deck performance mixer from Lenlu Groups. The installers bundle the Rust engine, Electron desktop runtime, Web Audio console, Inter variable font and yt-dlp search helper. Local mixing works offline.

## Install

Download the file for your computer from [GitHub Releases](https://github.com/lenluarun/lenlu-dj/releases/latest).

| Platform | Installer | Launch |
| --- | --- | --- |
| Windows x64 | Run the setup EXE | Open **Lenlu DJ** from Start |
| macOS, Apple silicon or Intel | Open the universal PKG | Open **Lenlu DJ** in Applications |
| Linux x64 desktop | Run `sudo sh ./Lenlu-DJ-1.5.3-Linux-x64.run` | Open **Lenlu DJ** from the applications menu or run `lenlu-dj` |

Windows and macOS installers ship without publisher certificates. The Mac app is ad-hoc signed. Each release includes SHA-256 checksums.

## Mix

Start with the demo tracks or use **+ Add** to import local audio. Use **Deck A** and **Deck B** in the library to load a track. Click **Play** to start a deck, drag its platter to scrub and use the crossfader to blend the channels. Store hot cues on the numbered pads. Shift-click a pad to clear its cue.

Open **FX** to toggle echo, reverb, flanger and drive independently on each deck. Use the XY pad or deck FX depth control to change the mix. Open **EQ** for the ten-band equalizer and studio reverb. **Record** captures the master mix. **Pads**, **Video**, **Mic** and **Remote** open the sampler, karaoke stage, talkover input and detached controller.

**Phone remote** — On a trusted private IPv4 network, choose **Remote → Start sharing** and scan the code with your phone camera. Allow private network access if prompted. If scanning fails, check the network selector and firewall. Anyone with the link on the network can control playback and view track information over unencrypted HTTP. Closing the panel keeps sharing on. **Stop sharing** or quit to revoke the link.

Use **Setup** to search for “Fade in”, “Fade out” or “Automix transition”. Times are in seconds. Master fades default to 7.5 seconds. **Auto** blends into the other deck near the end, then loads another library track on the finished deck. An active loop holds the current song. Right-click tracks, deck cards, cues and samples for context actions. Removing a library entry leaves the original audio file and loaded decks intact.

The desktop **YouTube** page loads 25 results at a time. Select **Load more results** to continue until the provider returns no further page. Embedded playback depends on YouTube availability and publisher permissions. Local master recording excludes embedded audio.

Choose **Neon RGB**, **Royal Gold** or **Royal Silver** in **Layout**. The Library preview shows the selected track and its waveform for local audio.

## Workspaces

Open **File** to create, open or save a workspace. **Ctrl+S** or **Cmd+S** saves changes. A `.djworkspace` file stores the deck assignments, cues, mixer, effects, panels, theme, library view and desktop window placement. Imported media is cached in the app profile. Moving the workspace to another computer can require importing the audio there. Missing tracks are listed together when opening the workspace.

Drag the three dots between panels to resize them. Focus the edge and press arrow keys for keyboard adjustments. Double-click to reset. **File → Panels** opens the visibility controls. Routine updates appear for one second without taking focus. **File → Notification history** shows recent messages.

The desktop writes a recovery file every 30 seconds while changes are pending. After an interrupted session, the last recovery snapshot opens automatically. The desktop prompts before closing a changed workspace or interrupting playback.

## Build from source

Use Node.js 24, npm and stable Rust. These are development dependencies. For a browser session using the Rust server, run:

```sh
npm ci --prefix frontend
npm run build --prefix frontend
cargo run --locked --manifest-path src-rust/Cargo.toml
```

For the optional Node server, run `npm ci` and `npm start`. Native desktop file dialogs and multi-window management are provided by the bundled desktop runtime.

For a native installer, install the desktop build dependencies with `npm ci --prefix desktop`, then run `python3 packaging/installer.py` on the target OS with Python 3.11 or later. The macOS builder also requires Xcode command-line tools. The output is in `dist-release`.

## Releases

The GitHub Actions workflow tests the console and Rust DSP, builds one installer per platform and launches each installed application. A push to `main` with a new version publishes the three verified desktop installers and their checksums under the matching `vMAJOR.MINOR.PATCH` tag. You can also run **Rust desktop installers** manually on `main` or push a matching tag. Reruns preserve published assets. Pull requests only test builds. The separate C++ workstation has its own CI checks. Installer versions are defined in the Rust, root and desktop package manifests. Install this desktop generation manually when upgrading from the earlier Python desktop releases.
