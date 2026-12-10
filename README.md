# Lenlu DJ

Lenlu DJ is a local-file performance mixer and a digital product of Lenlu Groups. Start with the two synthesized demo loops or import music from your computer. The desktop offers native deck playback with independent headphone cueing alongside the existing Web Audio mode.

## Run

Open `dist/Lenlu DJ.exe` on Windows. To run from source with Python 3.11, install the dependencies with `python -m pip install -r requirements.txt` and launch `python app.py`. To build a standalone distribution, run `python build.py` on the target operating system. macOS builds require a Mac. The builds are unsigned.

On Windows, run `Lenlu-DJ-Setup.exe` and leave **Create a desktop shortcut** selected to add Lenlu DJ to your desktop. Clear the checkbox to keep only the Start menu shortcut.

## Native playback and headphone cueing

From source, run `python build.py` once before `python app.py` to compile the native engine. In the desktop app, open **Audio output**, select the interface, sample rate and requested buffer size, then choose **Use native output**. For a four-output interface, assign master to **1 / 2** and headphones to **3 / 4**. Connect the headphone monitor to that second pair. A stereo endpoint supports master only.

Import two local tracks and use **Load A** and **Load B**. Center the crossfader, raise A’s Level, lower B’s Level to zero, enable **Headphones** on B, and play both decks. Toggling B’s headphones changes only the pre-fader cue bus. Clicking the waveform seeks the native transport.

Output settings last for the session. Applying settings stops and reloads decks. **Use Web Audio** restores browser deck effects, meters and recording. Sampler and line-in remain on the browser output. Native files are decoded in memory, and loading a long track can take time and additional memory. Separate devices with independent clocks are outside this milestone. See [architecture, verification results and hardware procedure](ARCHITECTURE.md).

## Perform

- Click **Play** on a deck. Click its waveform to seek. **Cue** stops playback and returns to the beginning.
- Choose a loop length and click **Loop** to repeat the selected number of beats. For imported music, enter the track's original BPM first. The beat grid starts at the beginning of the file.
- Enable **Quantize** to snap new hot cues to the nearest beat on the deck grid. The **Filter** slider controls the channel low-pass cutoff, and **Echo** blends in a tempo-synced one-beat delay.
- Click an empty numbered pad to store a cue, click again to recall it, or Shift-click to clear it. Cues and imported tracks last for the session.
- Click **Sync** to match the tempo and beat phase of the first other playing deck. Playback-rate changes also affect pitch.
- Choose 2–99 decks. Above four decks, use the deck page selector to change the visible controls. Playback continues on other pages. Reducing the count stops decks outside the selected count. The crossfader alternates left and right by deck index.
- Click **Record**, then **Stop recording** to save the master mix. Recording format and decoding support depend on the platform web engine. Tracks are decoded in memory and recordings are buffered until stopped.

Use **+ Queue** on a library track and **Play queue on A** for consecutive playback. The queue shows the duration of waiting tracks and advances when the current track ends. **Line in** routes the default system audio input to the master and recording after microphone permission is granted. Use headphones when monitoring a microphone. The master path includes a peak compressor and a hard output ceiling.

## Performance console

The scrolling waveform lanes share an eight-second time window centered on each deck's current playback position. The full-track waveform remains available for seeking. Drag a platter horizontally to scrub, or focus it and use the arrow keys. The mixer displays each channel's instantaneous peak after its channel gain and crossfader.

The sampler starts with eight banks of eight slots. Add banks and pads as needed. Choose One shot, Stutter to retrigger, or Loop to toggle repeating playback. Click an empty pad to import a sample, click a loaded pad to play it, or Shift-click it to replace it. Samples feed the master output and recording. Sample assignments last for the session.

The library sidebar supports favorites, play history and named crates. Create a crate, then use the track row's crate menu to add a track. Membership is stored locally by track name. Imported audio needs to be reopened after restarting. Files with identical names share collection metadata.

## Remaining product scope

| Area | Outstanding work |
| --- | --- |
| Decks and audio | Keylock, independent pitch shift, scratch audio, beat analysis and flexible grids, persistent sync, leader selection, pitch nudging, slip, rolls, censor, ReplayGain and configurable EQ curves |
| Effects and inputs | Chainable DSP effects, mapping and presets, per-stem effects, microphone and auxiliary inputs, input latency compensation and headphone routing |
| Stems and phrasing | Source separation, segment detection, phrase-aligned sync, phrase loops, slicer, cue suggestions and live edits |
| Library and automation | Persistent media database and cues, vendor library import, tag lookup, smart crates, track recommendations and automatic transitions |
| Hardware | MIDI/HID support, device mappings, DVS, CDJ integration, USB export, OSC, DMX and Ableton Link |
| Services and output | Licensed streaming integrations, cloud sync, radio broadcasting, social uploads, additional recording codecs and streaming recording restrictions |
| Video and timeline | Video decks and export, karaoke queues, visualizations, multitrack timeline, transition automation, plugin hosting and DAW interchange |
| Distribution | macOS build and runtime validation, signed installers, device compatibility tests, localization and skins |

## Releases and automatic updates

Packaged builds from 1.1.0 check the latest stable GitHub release at startup. A newer matching binary downloads in the background and is checked against GitHub's SHA-256 digest. Close the app normally after the download to apply it. Windows keeps the executable at its current location. On macOS a writable app bundle is replaced in place. Protected or translocated Mac installations open the native package installer, which can prompt for authorization. Older builds require a one-time manual installation.

To publish, set VERSION in updater.py, commit the source and push the corresponding vMAJOR.MINOR.PATCH tag. The desktop workflow builds all three targets before publishing the release assets. Keep the asset filenames stable for existing clients.
