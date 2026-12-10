# Lenlu DJ — DeckPro UI resource pack

This pack contains the supplied 1536 × 864 visual reference, design measurements/tokens, a standalone HTML concept prototype, a CSS theme starting point, and an implementation prompt for integrating the design into the existing Lenlu DJ repository.

## Contents

- `reference/deckpro_reference_1536x864.png` — the supplied screenshot; visual source of truth.
- `design/design_tokens.json` — palette, target viewport, and approximate layout measurements.
- `design/design_tokens.css` — reusable CSS custom properties for the palette.
- `prototype/deckpro_dj_ui_prototype.html` — standalone browser prototype (if included).
- `integration/deckpro_gold_theme.css` — CSS override starting point (if included).
- `integration/exact_recreation_prompt.md` — detailed coding-agent prompt.

## Target size and layout

- Reference image: 1536 × 864 px, 16:9.
- Primary comparison viewport: 1536 × 864 px.
- Main regions: 40 px header, 62 px master waveform, approximately 357 px deck/mixer row, 122 px sampler/effects row, 227 px browser row, 36 px footer.
- Coordinates and region heights are approximate measurements from the screenshot. Use screenshot comparison to refine the final layout.

## Color palette

| Token | Hex |
|---|---|
| Background | `#080909` |
| Deep background | `#050606` |
| Panel | `#111211` |
| Alternate panel | `#181815` |
| Border | `#40351F` |
| Subtle border | `#302719` |
| Primary gold | `#E7B84D` |
| Bright gold | `#FFD978` |
| Dim gold | `#8D6827` |
| Selected table row | `#4A350E` |
| Main text | `#F5F1E8` |
| Secondary text | `#AAA18D` |
| Recording red | `#FF5C4C` |
| Meter green | `#65B74D` |
| Meter yellow | `#D4B63B` |
| Meter red | `#BD4B36` |

## Run the standalone prototype

1. Extract the ZIP.
2. Open `prototype/deckpro_dj_ui_prototype.html` in Chrome, Edge, or Firefox.
3. No build step is needed.

The standalone prototype is a UI demonstration. Its buttons and controls are not a replacement for Lenlu DJ's real audio engine.

## Integrate into Lenlu DJ

1. Clone/open the existing project:
   ```bash
   git clone https://github.com/lenluarun/lenlu-dj.git
   cd lenlu-dj
   ```
2. Inspect the current `ui/index.html`, `ui/style.css`, `ui/dj.js`, `ui/console.js`, `ui/native.js`, and Python/native audio bridge before changing markup.
3. Use `integration/exact_recreation_prompt.md` with your coding agent and attach the reference PNG.
4. Add the theme stylesheet after the existing stylesheet only after checking selectors and IDs:
   ```html
   <link rel="stylesheet" href="style.css">
   <link rel="stylesheet" href="deckpro_gold_theme.css">
   ```
5. Copy `integration/deckpro_gold_theme.css` into the appropriate UI directory, then adapt selectors to the actual app. The CSS is a starting point, not a guaranteed drop-in patch.
6. Install the project's dependencies using its own README/requirements and launch using the repository's documented entry point. Do not assume a specific entry point if the repository differs.

## Validation checklist

- Run at 1536 × 864.
- Compare screenshot against `reference/deckpro_reference_1536x864.png`.
- Verify both decks, play/pause, cue, sync, pitch, waveform seek, EQ, gain, channel faders, crossfader, headphone cue, sampler, effects, library, playlists, queue, recording, audio device selection, and karaoke.
- Confirm no existing DOM IDs, event listeners, native bridge calls, or audio processing paths were broken.
- Repeat screenshot comparison and adjust spacing, dimensions, typography, and colors.

## Important

The screenshot's example tracks and artwork are visual reference content. Use actual user library metadata and local assets in the real application. Do not hard-code fake tracks or fake audio meters in production.
