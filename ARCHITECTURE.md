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

The shipped pywebview interface still uses Web Audio. The first native increment is a standalone C++17 shared library. Its test host calls the same exported entry points that a device adapter will call. All deck mutations must run on the render owner. The eventual adapter must marshal UI requests at block boundaries and retire sample buffers after acknowledgment. Passing an unowned or prematurely released PCM pointer to the mixer is unsafe.

Use Electron with React and TypeScript for the target shell. It can host a C++ Node-API adapter without introducing Rust into the build. Keep decoding, analysis, SQLite and model inference outside the callback so a slow disk or GPU cannot block audio. Use SQLite transactions for related edits. Source-frame coordinates preserve cue positions across device sample-rate changes. Select a time-stretch library after listening tests at the target pitch extremes and a distribution license review.

## Folder layout

```text
app.py, updater.py, build.py       existing desktop entry points
ui/                               existing web interface, artwork and prototype
packaging/, .github/workflows/     existing installers and build automation
native/mixer.cpp                  native render core and C calling interface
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

Run from the repository root. On Windows with Zig installed:

```powershell
New-Item -ItemType Directory -Force build
zig c++ -std=c++17 -O2 -shared native/mixer.cpp -o build/mixer.dll
python tests/test_mixer.py build/mixer.dll -v
python tests/test_schema.py -v
```

On macOS with Apple command line tools (commands await macOS validation):

```sh
mkdir -p build
clang++ -std=c++17 -O2 -dynamiclib native/mixer.cpp -o build/libmixer.dylib
python3 tests/test_mixer.py build/libmixer.dylib -v
python3 tests/test_schema.py -v
```

Run the existing desktop prototype with the instructions in README.md. It does not load the native library yet.

## Phase 1 acceptance checklist

- [x] Windows native library builds. Offline tests compare actual output samples for PFL isolation, simultaneous 99-deck summing, stereo ceiling, reverse looping over block boundaries, sample-rate conversion, pause, seek and end of stream.
- [x] SQLite accepts a high-numbered cue, rejects an empty loop and deletes cues with their track.
- [ ] Wire the native engine to a device and one visible deck end to end. Exercise device changes, multi-output routing, sample rates, buffer changes and audio-input capture.
- [ ] Deliver native EQ, filter, smoothed controls, automatic gain, peak limiter, jog/nudge and high-quality key lock. Evaluate loop boundary clicks on discontinuous material.
- [ ] Test BPM/key estimates against labeled tracks and live inputs. Validate editable grids, sync, quantized actions, layered graphs, cue/loop persistence, rolls, flip and smart loops from the UI.
- [ ] Publish a decoder coverage matrix using actual fixtures for the requested formats. Exercise large tracks, damaged media, restart recovery and edit undo.
- [ ] Validate macOS and Windows hardware. Measure round-trip latency by loopback, log callback overruns and soak-test at each supported deck count. An offline test cannot establish a sub-10 ms hardware result.
