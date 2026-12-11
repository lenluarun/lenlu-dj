# Phase 0 · Native workstation parity audit

The Python reference is the tagged v1.4.0 tree. The separately packaged v1.5.0 desktop uses Rust, Electron and Web Audio. The inventory below describes the Python release and identifies acceptance tests for a future C++ port. None of the proposed C++ modules have passed parity testing. Browser-owned behavior is attributed to its actual source.

## Feature inventory

| ID | Feature | Current Python-release behavior | Owning module or function | Limit or hidden behavior | Proposed C++ owner | Parity test and expected result |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | Device setup | Enumerates endpoints, rates, buffers and stereo output pairs | playback.py · PortAudio, Playback.audio_open | One device clock, four candidate rates, private sounddevice stream API | AudioEngine | Reject overlapping pairs, reopen a supported device and recover after unplug |
| 02 | Decode and load | Browser decodes media, uploads stereo float chunks to native playback | ui/native.js, Playback.audio_chunk and audio_load | Whole decoded files occupy RAM and cross the Python bridge | Deck reader | Load a long file, seek near EOF and measure bounded resident memory |
| 03 | Transport | Play, pause, seek, cue, reverse and loop in native mixer | Playback.audio_command, native/mixer.cpp | Browser and callback have different clocks | Deck | Port test_sample_rates_pause_seek_and_eof and test_reverse_loop_crosses_callback_boundary |
| 04 | Deck count | 2–99 selectable decks with paging and background playback | ui/dj.js · layout, createDeck | The new four-deck spec changes a legacy capacity | UI, Mixer | Play deck five, page away and verify uninterrupted output |
| 05 | Pitch, grid and sync | Pitch changes rate, sync aligns with a playing deck, beat jumps and quantization use the track grid | ui/dj.js · createDeck | Grid originates at file start, original BPM matters | Deck, Analyzer | Align two synthetic click tracks and measure sample offsets after seeks |
| 06 | Hot cues and loops | Eight cue slots, recall and shift-clear, selectable loop lengths | ui/dj.js · add, createDeck | Cue data tied to session tracks | Deck, Library | Store eight positions, recall each and verify loop boundaries |
| 07 | Mixer and monitoring | Channel levels, EQ, filter, crossfade, pre-fader headphone cue and master ceiling | native/mixer.cpp, ui/dj.js, ui/native.js | Independent native cue needs separate physical channels on one interface | Mixer, Output | Port test_headphones_before_channel_and_crossfader and test_sum_ceiling_and_invalid_inputs |
| 08 | Effects and inputs | Browser echo/filter controls, line input feeds master and recording | ui/console.js, ui/deckpro.js · refreshFX | Native deck path and browser FX/recording have different coverage | FX, Output | Record an impulse with echo enabled and verify repeats and input routing |
| 09 | Library | Import, find tracks, favorite, history and named crates | ui/dj.js · render, ui/console.js · listing, crates | Collection keys use names. SQL schema exists, browser collection uses local storage | Library | Import same-name files from two locations and verify independent metadata |
| 10 | Queue | Enqueue, show duration, start on A, advance and stop | ui/console.js · enqueueTrack, nextQueued | Queue lifetime is session scoped | Library, Deck | Queue two short clips and verify order, duration and stop |
| 11 | Live sampler | Eight initial banks of eight pads, expansion, replace, one-shot, stutter and loop | ui/console.js · samplePads, bankOption | Session buffers, separate browser output | FX, Mixer | Retrigger and loop, switch banks, replace one slot and record output |
| 12 | Visual transport | Scrolling waveforms, overview seek, platter scrub, channel meters | ui/console.js · buildWidget, waveTile, update | Rendering on UI thread, no GPU frame-time guarantee | Visuals | Compare seek markers to sample offsets, measure frame times while resizing |
| 13 | Recording | Browser records the mix and opens native save dialog | app.py · RecordingFiles.save_recording, ui/dj.js | Codec depends on browser, recording buffered until stop | Output | Capture known tone, cancel save, then save and decode to verify duration |
| 14 | Karaoke | Singer queue, song/key/venue, timed lyrics and fullscreen stage | ui/karaoke.js | Display timing depends on playing transport | Visuals, Library | Queue two singers and verify lyrics advance at LRC timestamps |
| 15 | Console controls | Deck options, shortcuts, track filters, sampler setup, workspace navigation, about/gallery, clock and fullscreen | ui/deckpro.js · wireDeck, syncDecks, clockTick, ui/index.html | Artwork and controls depend on the development-time React bundle | UI, Settings | Exercise controls by keyboard and pointer, verify the intended deck changes |
| 16 | Updates and installers | Background version check, digest check and apply on exit | updater.py · ReleaseUpdater, build.py | Filename and writable-install assumptions, older clients expect legacy assets | Output, installer | Stage a valid update, corrupt one download and verify only the valid one applies |
| 17 | Device health | Tracks callback progress and polls deck state | Playback.audio_state, ui/native.js | Callback progress alone cannot establish physical round-trip latency | AudioEngine, diagnostics | Disconnect output while playing, reconnect, verify state and xrun counters |
| 18 | Demo and fallback | Generated loops and Web Audio mode work without native device setup | ui/dj.js · demo, ui/native.js | Mode switch reloads transports. Python bridge code is dormant in the Rust/Electron release | AudioEngine, UI | Start offline, audition demos, change backend and verify audio and control state |

## Risks and decisions before implementation

- Keeping 99-deck session compatibility and exposing four primary decks requires an explicit product decision. Existing projects may contain a fifth deck.
- At 48 kHz, two 256-sample buffers consume 10.67 ms before conversion and driver overhead. Measure the requested 12 ms with physical loopback, recording device, rate, buffer, percentiles and xruns.
- Validate four-channel cue isolation and eight-hour soak behavior on Windows and macOS hardware. Hosted installer launch tests cover neither measurement.
- Reserve read-ahead buffers per deck. Stress simultaneous seeks, USB removal and cancellation during analysis before adding stems. Model inference and disk writes must stay outside the callback.
- Treat the v1.5.0 saved-workspace, privacy, font, permission and popup rules as additional acceptance criteria. The native port still needs tests for round-trip restoration and interruption during playback.
- New functionality needing independent acceptance includes keylock/key shift, editable beat grids, saved loops, brake/censor, booth/split cue, FX chains, stem models, intelligent transitions, streaming, MIDI/HID/OSC, texture and lighting output, localization and undo.

## Distribution licence review

| Dependency | Distribution decision or obligation |
| --- | --- |
| JUCE | Lock the exact version. JUCE 7 and JUCE 8 have different open-source licensing terms. Confirm eligible commercial licence or comply with the applicable copyleft licence before distributing. |
| FFmpeg | Record the configure flags and linked codecs. LGPL builds require notices, corresponding source and relinking rights as applicable. GPL components change obligations. Exclude nonredistributable builds. |
| Rubber Band and aubio | GPL licensing can affect the distributed application. Rubber Band offers commercial licensing. Verify aubio terms or choose a separately implemented analyzer. |
| ONNX Runtime and models | Retain MIT notice for the runtime. Select a model with explicit weight redistribution and commercial-use terms separately. |
| SQLite | Core is public domain. Audit bundled extensions individually. |
| NDI SDK and ASIO SDK | Confirm current SDK redistribution, attribution and branding conditions. Distribute only the allowed runtime files. |
| Spout and Syphon | Retain the notices for the selected upstream versions and their dependencies. Verify SDK and OS minimums per target. |
| Art-Net, sACN, OSC, MIDI and HID | Protocol choice does not license an implementation. Review library notices, Art-Net attribution and any vendor mappings. |
| Catch2 or doctest | Retain the applicable Boost Software License or MIT notices when redistributing test components. |

## Build and verification scope

Phase 0 changes documentation only. The current Rust desktop build and installer verification commands are in the repository README and release workflow. Windows verifies the installed EXE. macOS verifies the installed app, including both Mach-O architectures. No C++ build instructions or new executable tests apply to this audit. Each row above supplies a test for the later implementation. All 18 IDs remain open for C++ parity.

Approval is required before Phase 1. The licence plan, targeted audio hardware and the four-versus-99-deck compatibility decision affect dependency and engine design.
