# Lenlu Workstation native port

The development target builds a standalone C++17 application with JUCE 8 and SQLite. The source release reference is the Python v1.4.0 desktop. See the [parity inventory](../docs/native-port-audit.md).

## Build and run

Install CMake 3.22 or newer, Git and a C++17 compiler. Configure from a Visual Studio 2022 developer shell on Windows or an Xcode command-line environment on macOS. The first configure downloads pinned JUCE and SQLite sources.

```sh
cmake -S workstation -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel
ctest --test-dir build --build-config Release --output-on-failure
```

Open Lenlu Workstation under `build/LenluWorkstation_artefacts/Release`. To exercise packaging locally use `cpack --config build/CPackConfig.cmake -C Release`. Windows packaging requires NSIS. macOS produces a disk image. These are development builds pending licensing and distribution review.

## Data flow

```
File picker / library query
  -> worker pool -> format reader, tempo analysis, SQLite
  -> message-thread ownership of a new Source
  -> bounded command queue -> audio callback selects Source

Decoder thread -> fixed stereo pages -> callback -> 4 voices -> EQ + echo
  -> level and crossfader -> master ceiling -> device 1/2
  -> pre-fader listen                       -> device 3/4
  -> master recording ring                  -> WAV/FLAC writer thread

Callback meters and positions -> atomics -> UI timer -> waveforms and stage
MIDI input -> bounded queue -> controller map -> normal deck controls
OSC input -> message-thread listener -> normal deck controls
```

Each source caches eight pages of 4096 stereo frames. The callback interpolates adjacent samples and skips unavailable pages while the decoder catches up. Allocation, database queries, decoding, file writes and component updates belong to other threads. The UI releases retired readers once the callback acknowledges the replacement. Quantization rounds source-frame positions relative to the grid origin. Sync matches the reference deck's effective BPM and fractional beat at the next callback boundary.

## Exercise the native controls

1. Load audio on two or more decks. Play each deck, drag a waveform and change pitch. The seek position and waveform should agree. Reverse, jump forward four beats, set a downbeat, store a numbered cue and recall it. Toggle a four-beat loop.
2. Sweep the crossfader. Decks 1 and 3 feed its left side and decks 2 and 4 its right side. Test each EQ band and add echo. Enable four output channels in Audio outputs and use Cue bus on one deck with its channel level at zero. Its signal should remain on outputs 3/4.
3. Search track history by a substring, select a destination deck and load the result. Two files sharing a title keep separate catalogue entries.
4. Choose a MIDI input, destination deck and action. Press Learn MIDI and send a note or CC. Reopen the app and verify that the mapping is retained. Opt into OSC reception to accept float messages on UDP port 9500. Supported addresses are /deck/1/level, /deck/1/pitch and /deck/1/play, with deck numbers 1 through 4 and values 0 through 1.
5. Record to a WAV or FLAC file, stop and reopen the file. Confirm cue-only audio is absent from the master recording. Open Stage and move the detached window to the second display. Its rings respond to the channel peaks.
6. Run render-benchmark for DSP processing-time percentiles at 48 kHz and 256 frames. The allocation fence covers the benchmarked DSP. Physical round-trip latency and driver xruns require loopback equipment.

## Phase status and acceptance gaps

| Phase | Implemented on this branch | Outstanding |
| --- | --- | --- |
| 1 | CMake, pinned dependencies, build matrix, callback ownership and thread boundaries | Wider module and parity coverage |
| 2 | Native device, buffered file playback, scrub and OpenGL-composited overview | FFmpeg fallback, scrolling detail view, decode-error recovery |
| 3 | Four decks, fixed A/B assignment, EQ, equal-power crossfader, master ceiling, cue pair and meters for Stage | Selectable curves, assign/thru, booth, split cue, physical route verification |
| 4 | Worker onset/BPM estimate, downbeat, grid BPM edit, eight session cues, loop, quantization, tempo/phase sync | Rubber Band, persistent cues/loops, slip/censor/brake, key analysis, legacy deck paging |
| 5 | SQLite history and search, worker decoding and thumbnail generation | Tags, ratings, smart crates, folders/USB watch, relinking, LUFS |
| 6 | Channel EQ and tempo echo plus per-deck and master insert chains for flanger, phaser, crusher, gate, filter sweep, reverb and beat roll | Sampler parity, reorderable slots and effect presets |
| 7 | MIDI learn with local mapping persistence, OSC input, selectable audio device and cue channels | HID, OSC output, hotplug, mapping import/export, extended routing |
| 8 | Worker WAV/FLAC recorder | ONNX stem model and inference, AutoDJ, streaming |
| 9 | Detached OpenGL-composited audio-reactive stage | GPU sharing, NDI, Spout/Syphon, lighting protocols |
| 10 | Development package definitions, regression tests and DSP benchmark | Settings/workspace parity, privacy and popup parity, installer validation, licensing, soak and hardware QA |

Use the published v1.5 desktop for performance sessions until native parity and physical-device qualification are complete.
