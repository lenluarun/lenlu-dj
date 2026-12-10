# Lenlu DJ engine architecture

## Product architecture and thread boundaries

```text
React/TypeScript decks, mixer, library and settings (planned)
        | typed commands                         ^ meter/transport snapshots
        v                                        |
Desktop control service ---- bounded command queue ---- native device callback
        |                                                |
        |                       stereo sources -> decks -> master + PFL -> device
        +-- decoder / waveform / beat and key workers
        +-- SQLite writer and edit history
        +-- later: stem workers, controller events, recorder and network outputs
```

The pywebview desktop offers Web Audio and native deck output. In native mode the web engine decodes local files asynchronously for the library and waveforms. Each deck load copies the first two decoded channels (mono is duplicated) into interleaved float32 chunks. The desktop bridge assembles those chunks into a private bytearray. Track duration, waveform and seek use the decoded buffer's sample rate, which may differ from both the file rate and the device rate.

JavaScript sequences uploads and commands per deck. Python serializes mailbox access across pywebview worker threads. A release/acquire flag publishes one complete command to the C++ callback. Only the callback mutates the mixer while the stream runs. It publishes packed frame/playing snapshots and acknowledges the command after rendering. The UI polls snapshots at 25 Hz and discards stale observations for decks with intervening commands. EOF stops the deck and rewinds to zero. There is no second advancing native-mode UI clock.

Python holds the new PCM throughout load and retains the old immutable bytearray until the load acknowledgment. Replacement stops the deck and preserves its level and PFL. Device close joins the PortAudio callback before the bridge destroys the mixer or drops PCM. Inactive streams and a two-second callback stall produce an output error. Recovery requires explicit output selection. Settings changes stop and reload tracks.

PortAudio opens one interleaved float stream covering the highest selected pair. Its callback pointer and userdata point directly into the native module. The callback uses fixed stack scratch, lock-free atomics and the existing mixer. It zeroes unused channels, scatters master and PFL into separate adjacent stereo pairs, and discards PFL when headphones are disabled. Device enumeration, format probes, stream lifetime, base64 conversion, allocations and error reporting run outside the callback. The pinned sounddevice adapter uses its low-level stream constructor to bypass Python callback wrappers.

Use Electron with React and TypeScript for the target shell. It can host a C++ Node-API adapter without introducing Rust into the build. Keep decoding, analysis, SQLite and model inference outside the callback so a slow disk or GPU cannot block audio. Use SQLite transactions for related edits. Source-frame coordinates preserve cue positions across device sample-rate changes. Select a time-stretch library after listening tests at the target pitch extremes and a distribution license review.

## Folder layout

```text
app.py, updater.py, build.py       existing desktop entry points
ui/                               existing web interface, artwork and prototype
packaging/, .github/workflows/     existing installers and build automation
native/mixer.cpp                  render core, mailbox, snapshots and device callback
playback.py                       device settings, PCM ownership and pywebview API
ui/native.js                      output dialog, PCM upload and snapshot polling
tests/test_playback.py            deterministic device and bridge integration tests
tests/desktop_playback.py         real desktop UI with deterministic native output
library/001_core.sql              initial database schema
tests/test_mixer.py               Windows/macOS shared-library integration tests
tests/test_schema.py              schema constraints and cascade test
build/, dist/                     generated build and release output

Planned modules
desktop/{main,preload,renderer}/   desktop host, IPC bridge and React interface
native/{device,decode,dsp}/        device callbacks, media workers and deck DSP
native/{analysis,transport}/       tempo/key/waveforms, scheduling and sync
library/{migrations,repository}/   schema upgrades, transactional edits and undo
stems/{inference,cache}/           separation and cache management
performance/{pads,sampler,automix}/
plugins/{host,sdk}/
video/{compositor,karaoke}/
services/{sync,catalog,requests}/
hardware/{midi,hid,dvs,lighting,link}/
output/{record,broadcast,remote}/
customization/{skins,djscript,extensions}/
tests/{fixtures,integration,devices}/
```

## Implemented model

A Mixer owns 99 deck slots, an output rate and two crossfade gains. A Deck references immutable interleaved stereo float PCM with a source rate, fractional read head, signed playback speed, optional half-open loop, trim, channel level and pre-fader cue switch. Even and odd slots feed opposite crossfader sides. The master and cue buses each have a hard sample ceiling. Linear interpolation supports fractional positions. Key lock and production resampling still need implementation.

The SQL migration identifies media by SHA-256 and maps multiple paths to one track. Grid anchors store source frame, beat and BPM. Hot cues use a per-track slot, while loops have independent IDs and exclusive end frames. The schema is available for a fresh database. The desktop host still needs migration dispatch, edit validation against track length, autosave, undo and recovery.

## Build and verify

Install Python 3.11 dependencies with `python -m pip install -r requirements.txt`. Run `python build.py` from the repository root, then `python app.py` for a source run. Windows uses an x64 MSVC developer shell or Zig. macOS uses Apple command line tools and the native Python architecture. The build compiles the library, runs mixer, schema and bridge tests, then invokes PyInstaller. Run `python tests/desktop_playback.py` in a desktop session for the WebView2/WebKit control test. Use Inno Setup 6 with `packaging/LenluDJ.iss` on Windows or `bash packaging/macos.sh` on a Mac for the installers.

### Milestone verification

Windows x64, Python 3.11.9, Zig and PyInstaller 6.22.3. Four existing mixer tests, one schema test and five playback bridge tests passed. The desktop test used the actual WebView2 file-import handler with two stereo WAV fixtures, clicked library load and transport buttons, moved the level slider, toggled PFL, compared every captured output sample and checked the waveform position against rendered frames. The Windows one-file executable and Inno Setup installer built. Archive inspection found the updated UI, Python playback module, mixer DLL, PortAudio DLL and SQLite schema.

PortAudio enumerated two stereo WDM-KS headphone endpoints (indices 23 and 27), each advertising 44.1 kHz among the offered rates. Both failed to start at 256 frames with PortAudio error -9999. No four-channel interface was available. Physical routing, actual latency, dropout behavior and physical unplug remain unverified. The GitHub Actions Windows, Intel Mac and Apple Silicon jobs built the installers and passed the desktop playback test using a deterministic device. The Windows job also installed setup and verified the desktop shortcut target and executable hash. [Cross-platform verification](https://github.com/lenluarun/lenlu-dj/actions/runs/48537814775).

### Physical acceptance procedure

1. On Windows select the four-channel endpoint exposed by the interface driver. On macOS select its four-output Core Audio device. Connect speakers or a recorder to outputs 1/2 and configure the interface headphone socket to monitor 3/4. Disable interface direct monitoring and software mirroring.
2. Open **Audio output**, choose master 1/2 and headphones 3/4, select a probed rate and request a buffer size. Apply. Load two identifiable stereo files. Center the crossfader, raise A, lower B fully, enable only B's **Headphones**, and play both.
3. Listen to or capture all four outputs. Master should contain only A and headphones only B. Toggle B's headphones off while it plays. Headphones should fall silent while A continues. Repeat with the pairs swapped. Check pause/resume, waveform seek, EOF and replacing B during playback.
4. Disconnect the interface during playback. Confirm the app reports the stopped device and remains responsive. Reconnect and reselect the output (restart if the host device list is stale). On a stereo device verify the independent-headphones limitation and disabled PFL control.
5. Record OS, interface model, driver/host API, channel mapping, sample rate, requested buffer frames and elapsed test duration. Measure latency with an external loopback capture and report the measurement method. Inspect a continuous capture for discontinuities before reporting dropout performance.

## Phase 1 acceptance checklist

- [x] Windows native library builds. Offline tests compare actual output samples for PFL isolation, simultaneous 99-deck summing, stereo ceiling, reverse looping over block boundaries, sample-rate conversion, pause, seek and end of stream.
- [x] SQLite accepts a high-numbered cue, rejects an empty loop and deletes cues with their track.
- [x] Route desktop deck commands through the native callback and verify independent PFL with a deterministic multichannel device.
- [ ] Validate physical output changes and native audio-input capture.
- [ ] Deliver native EQ, filter, smoothed controls, automatic gain, peak limiter, jog/nudge and high-quality key lock. Evaluate loop boundary clicks on discontinuous material.
- [ ] Test BPM/key estimates against labeled tracks and live inputs. Validate editable grids, sync, quantized actions, layered graphs, cue/loop persistence, rolls, flip and smart loops from the UI.
- [ ] Publish a decoder coverage matrix using actual fixtures for the requested formats. Exercise large tracks, damaged media, restart recovery and edit undo.
- [ ] Validate macOS and Windows hardware. Measure round-trip latency by loopback, log callback overruns and soak-test at each supported deck count. An offline test cannot establish a sub-10 ms hardware result.
