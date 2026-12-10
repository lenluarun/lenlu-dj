# LENLU DJ — EXACT SCREENSHOT RECREATION TASK

Repository: https://github.com/lenluarun/lenlu-dj

REFERENCE IMAGE:
Use the user-provided DeckPro screenshot (1536 × 864) as the single visual source of truth. Recreate its interface as closely as possible in the existing Lenlu DJ application. Do not redesign, reinterpret, simplify, or substitute a generic DJ dashboard.

## Absolute requirement
At a 1536 × 864 viewport, the application should match the reference screenshot's:
- exact overall panel arrangement and proportions
- black / charcoal surfaces and warm metallic-gold accents
- compact typography and spacing
- thin gold/gray borders and subtle highlights
- deck, mixer, sampler, effects, library, and queue positions
- control sizes, alignment, and visual hierarchy

Treat the screenshot as a pixel-level visual specification. Do not add new panels, cards, gradients, labels, icons, or controls that are not in the reference. Use the exact visible text and labels from the screenshot wherever applicable. Use CSS layout, not a screenshot as the application background.

## Reference layout, top to bottom

1. Header: 40 px high. Left DeckPro-style gold audio mark and wordmark. Center navigation: DJ, LIBRARY, FX, SAMPLER, SETTINGS. Right side: headphone icon, red REC indicator, clock, minimize, maximize, close.
2. Master waveform: full width directly below header, approximately 62 px high, black background, gold waveform, thin playhead markers.
3. Main deck/mixer row: from about y=109 to y=466.
   - Left deck occupies about 35% width.
   - Center mixer occupies about 29% width.
   - Right deck occupies about 35% width.
   - Decks: cover art and track title/artist at top; BPM and time aligned right; gold waveform below; CUE / PLAY / SYNC and small navigation buttons; large gold-ring jog wheel; pitch slider on outer edge.
   - Center mixer: tabs MIXER / EQ / FX / SAMPLER; eight EQ/gain knobs; channel faders; dual vertical level meters; bottom crossfader; headphone cue icons.
4. Sampler/effects row: about y=470 to 592.
   - Left sampler: seven compact pads in one horizontal row.
   - Center effects panel: effect dropdown, three knobs (Mix, Size, Decay), gold ON toggle.
   - Right sampler: matching seven compact pads.
5. Bottom browser row: about y=600 to 827.
   - Left navigation rail about 190 px: Library, Playlists, Queue with count, History, Favorites, Crates, Online Music.
   - Center track table takes most width: columns #, Title, Artist, Genre, BPM, Key, Duration, Rating. Selected first row has gold-brown highlight. Six visible tracks.
   - Right queue panel about 300 px: title Queue, close icon, five visible queue rows with artwork, title/artist and duration, bottom reorder/delete/clear controls.
6. Footer/status bar: about 36 px high. Gold settings icon and “Ready to mix...” at left.

## Implementation rules
- First inspect the repository and identify its actual UI framework, DOM structure, CSS selectors, event handlers, and native bridge.
- Work inside the existing project. Do not scaffold a new app or replace the Python/C++ audio engine.
- Preserve all working features: playback, cue, sync, pitch, waveform seeking, EQ, gain, channel faders, crossfader, headphone cue, sampler, effects, library, playlists, queue, recording, device selection, and karaoke.
- Preserve existing DOM IDs and JS hooks wherever possible. If markup must change, update every dependent selector and event binding consistently.
- Use the existing audio engine and real track metadata/artwork. Do not fake playback, waveform data, meters, or controls.
- Do not add arbitrary demo track names if the user's library is available. The screenshot's track names are visual examples only.
- Keep the app usable at smaller sizes, but prioritize exact 1536 × 864 fidelity.
- Use local bundled assets or existing project assets; do not hotlink random artwork.
- Keep text crisp and controls aligned; no overlap, clipping, or unnecessary scrollbars at 1536 × 864.

## Required workflow
1. Inspect all relevant files before editing.
2. Make a short implementation plan based on the actual code.
3. Implement the redesign in the existing HTML/CSS/JS.
4. Run the app and inspect a screenshot at 1536 × 864.
5. Compare it side-by-side with the reference image.
6. Iterate on dimensions, spacing, fonts, colors, borders, and alignment until close.
7. Test each existing control and audio feature after styling.
8. Run tests and report any limitations honestly.

## Acceptance criteria
- At 1536 × 864, the UI layout and visual styling closely reproduce the supplied screenshot.
- The app remains a working DJ application, not a static mockup.
- Existing features and native audio integration continue to work.
- Deliver a concise list of changed files, test results, and launch instructions.

Do not stop after writing a plan or producing a mockup. Implement and verify the changes in the repository.