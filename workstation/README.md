# Lenlu Workstation native port

The development target builds a standalone C++17 application with JUCE 8 and SQLite. The source release reference is the Python v1.4.0 desktop. See the [parity inventory](../docs/native-port-audit.md).

## Build and run

Install CMake 3.22 or newer, Git and a C++17 compiler. Configure from a Visual Studio 2022 developer shell on Windows or an Xcode command-line environment on macOS. The first configure downloads pinned JUCE and SQLite sources.

```sh
cmake -S workstation -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel
ctest --test-dir build --build-config Release --output-on-failure
```

Open Lenlu Workstation under `build/LenluWorkstation_artefacts/Release`. To exercise packaging locally use `cpack --config build/CPackConfig.cmake -C Release`. Windows CPack uses NSIS. The Windows CI job uses Inno Setup 6 instead, installs in a temporary directory, verifies the installed executable against the build and checks uninstall. To reproduce the Inno build from the repository root, run `ISCC.exe /DAppVersion=0.1.0 workstation/windows.iss`. macOS CI verifies and mounts the DMG. Ubuntu CI extracts the Debian package and checks dynamic dependencies. The Linux package requires system libraries through the Debian package manager. These are development builds pending licensing and distribution review.

## Data flow

```
File picker / library query
  -> worker pool -> format reader, tempo analysis, SQLite
  -> message-thread ownership of a new Source
  -> bounded command queue -> audio callback selects Source

Decoder thread -> fixed stereo pages -> callback -> 4 voices -> EQ + echo
  -> level and crossfader + sampler -> master inserts -> linked limiter -> master 1/2
  -> limited bus before master volume       -> booth 5/6
  -> pre-fader listen and cue/master blend -> headphones 3/4
  -> master recording ring                  -> WAV/FLAC writer thread

Callback meters and positions -> atomics -> UI timer -> waveforms and stage
MIDI input -> bounded queue -> controller map -> normal deck controls
OSC input -> message-thread listener -> normal deck controls
```

Each source caches eight pages of 4096 stereo frames plus a separate four-page cache for loop boundaries. The callback interpolates adjacent samples and skips unavailable pages while the decoder catches up. Allocation, database queries, decoding, file writes and component updates belong to other threads. The UI releases retired readers once the callback acknowledges the replacement. Quantization rounds source-frame positions relative to the grid origin. Sync matches the reference deck's effective BPM and fractional beat at the next callback boundary.

## Exercise the native controls

1. Load audio on two or more decks. Play each deck, drag a waveform and change pitch. The seek position and waveform should agree. Reverse, jump forward four beats, set a downbeat, store a numbered cue and recall it. Change the beat menu from 1/32 through 32 and verify both jump directions and Loop. Select Grid / pitch to shift the origin by 10 ms, halve/double BPM within the slider limits or choose a pitch range.
   - Press an empty pad while looping to store both boundaries. Exit the loop, seek away and recall the pad. Shift-click clears it. Undo and Redo cover the last 32 pad edits on this deck. Reload the same file to check persistence. Simultaneously loaded copies have independent snapshots and share the same database record on disk.
   - The title shows estimated key, Camelot and Open Key when the chroma profile has a sufficiently strong match. Test C major (8B / 1d) and A minor (8A / 1m). Estimates use quarter-second samples every two seconds from the first 45 seconds. BPM uses onset autocorrelation. Neither estimate is guaranteed for changing tempos, percussion or modulating tracks.
2. Sweep the crossfader. Decks 1 and 3 feed its left side and decks 2 and 4 its right side. Test each EQ band and add echo. Enable four output channels in Audio outputs and use Cue bus on one deck with its channel level at zero. Its signal should remain on outputs 3/4. Assign Thru to bypass the crossfader. Compare all three curves. Try Filter left for low-pass, right for high-pass, and double-click for bypass. Set each EQ to zero for a band kill. Enable six contiguous channels to check booth 5/6 at zero master. Split cue puts mono cue on the left and mono mix on the right. With split disabled, the blend slider goes from cue to mix.
3. Search track history by a substring, select a destination deck and load the result. Two files sharing a title keep separate catalogue entries.
4. Choose a MIDI input, destination deck and action. Press Learn MIDI and send a note or CC. Reopen the app and verify that the mapping is retained. Opt into OSC reception to accept float messages on UDP port 9500. Supported addresses are /deck/1/level, /deck/1/pitch and /deck/1/play, with deck numbers 1 through 4 and values 0 through 1.
5. Record to a WAV or FLAC file, stop and reopen the file. Confirm cue-only audio is absent from the master recording. Open Stage and move the detached window to the second display. Its rings respond to the channel peaks.
6. Click an empty sampler pad and choose an audio clip up to 10 seconds and 960,000 frames. One shot restarts on each press. Loop repeats the whole clip. Stutter repeats its first 125 ms. Press a running loop or stutter again to stop it. Use Load pad to replace a sample. Switch banks during playback and check that Stop pads silences all banks. Record a pad with the decks paused and check for it in the saved master file. Eight banks are available initially. The + button expands to 16 banks. The sampler plays up to 16 voices, with a 256 MiB loaded audio budget. Clips are session-only.
7. Run render-benchmark for DSP processing-time percentiles at 48 kHz and 256 frames. The allocation fence covers the benchmarked DSP. Physical round-trip latency and driver xruns require loopback equipment.

## Phase status and acceptance gaps

| Phase | Implemented on this branch | Outstanding |
| --- | --- | --- |
| 1 | CMake, pinned dependencies, build matrix, callback ownership and thread boundaries | Wider module and parity coverage |
| 2 | Native device, buffered file playback, scrub and OpenGL-composited overview | FFmpeg fallback, scrolling detail view, decode-error recovery |
| 3 | Four decks, A/B/thru assignment, EQ, trim, filter, three fader curves, stereo peak limiter, split cue, booth and meters | Physical route verification, gain smoothing |
| 4 | Worker BPM and key estimates, grid editing, eight saved cues or loops per track, quantization, tempo/phase sync, pad undo/redo | Rubber Band, slip/censor/brake, nudge, legacy deck paging |
| 5 | SQLite history and search, worker decoding and thumbnail generation | Tags, ratings, smart crates, folders/USB watch, relinking, LUFS |
| 6 | Channel EQ and tempo echo plus per-deck and master insert chains for flanger, phaser, crusher, gate, filter sweep, reverb and beat roll, 8–16 banks of eight sampler pads | Persistent sampler assignments, reorderable slots and effect presets |
| 7 | MIDI learn with local mapping persistence, OSC input, selectable audio device and cue channels | HID, OSC output, hotplug, mapping import/export, extended routing |
| 8 | Worker WAV/FLAC recorder | ONNX stem model and inference, AutoDJ, streaming |
| 9 | Detached OpenGL-composited audio-reactive stage | GPU sharing, NDI, Spout/Syphon, lighting protocols |
| 10 | Development package checks, regression tests, driver health readouts and DSP benchmark | Settings/workspace parity, privacy and popup parity, signing, licensing, soak and hardware QA |

Use the published v1.5 desktop for performance sessions until native parity and physical-device qualification are complete.


## Developer verification

The automated checks cover parts of inventory 03, 05, 06, 07, 08, 09, 11, 16 and 17. They do not establish full live playback or installer parity.

| Source | Regression coverage |
| --- | --- |
| `src/Engine.h`, `tests/engine.cpp` | Queue overflow, grid rounding and loop pages that alias the current read page |
| `src/Mixer.h`, `tests/mixer.cpp` | Three gain curves, through assignment, stereo ratio under limiting, release, split cue and booth independence |
| `src/Pads.h`, `src/Library.h`, `tests/library.cpp` | Path isolation, eight slots, shortened files, clearing, bounded undo and redo invalidation |
| `src/Channel.h`, `src/Effects.h`, `src/Analyzer.h`, `tests/dsp.cpp` | EQ path, delay timing, filter attenuation, insert stability, synthetic tempo and chord estimates |
| `src/Sampler.h`, `src/SamplerPanel.h`, `tests/sampler.cpp` | Sample-rate conversion, retrigger, concurrent banks, stutter, replacement, global stop and master routing |
| `tests/render-benchmark.cpp`, `tests/allocation-fence.cpp` | Four channels of EQ and delay at 48 kHz with 256-frame blocks. The fence excludes device, decoder and UI code. |

The message thread in `src/Main.cpp` owns source lifetimes. Audio edits go back through a fixed queue. The UI copies the path before releasing retired sources, and the worker serializes writes to SQLite. The device health line reports driver output latency, xruns and late source frames. Seek-related cache misses can increment the last counter. Measure round-trip latency separately with a physical loopback.
