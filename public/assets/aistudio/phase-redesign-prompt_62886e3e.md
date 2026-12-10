# Phase DJ interface redesign

## Prompt to paste into your coding assistant

Redesign my existing DJ software to match the attached Phase screenshot. Use the screenshot for placement, the measurements below for proportions, and the controls in components.txt for styling and interaction. Keep the existing framework, audio engine, transport handlers, and track data. Bind the redesigned controls to those handlers. Scope new styles under .phase so the generic button and input rules in the component collection stay local.

Design for a 1672 × 941 px desktop canvas. Fill the window edge to edge. These approximate dimensions include panel borders.

| Region | Reference dimensions | Contents |
| --- | --- | --- |
| Header | 1672 × 58 px | Phase mark at left, Browse / Perform centered with Perform active, recording dot and timer at right |
| Waveforms | 1672 × 148 px | Two stacked lanes of equal height. Cyan A above orange B, with their beat grids aligned to one white center playhead |
| Performance area | 1672 × 464 px | Deck A at left (640 px), mixer in the center (392 px), Deck B at right (640 px) |
| Library | 1672 × 271 px | Cover carousel at left (about 590 px), filters and track table at right (about 1082 px) |

**Decks.** Give each deck a shallow metadata strip with deck letter, track, artist, key, BPM, remaining time, and a thin progress bar. Below it, place a roughly 310 px grooved black jog wheel on the left and four numbered hot-cue pads, Quantize, CUE, and PLAY on the right. Use this same arrangement on both decks. Apply the deck color to the platter position arc, progress bar, selected pad, and outlined PLAY control.

**Mixer.** Arrange three rotary EQ knobs per channel, labeled HI, MID, and LOW. Place the stereo level meter between the knob columns. Below, place one vertical channel fader per deck and one horizontal A–B crossfader across the bottom. Use the supplied DJFader silhouette, recessed rails, tick marks, and beveled graphite caps. Draw the red index stripe across the direction of travel so the channel stripes are horizontal and the crossfader stripe is vertical.

**Library.** Adapt Mirror Flip Carousel to show one front-facing sleeve between two angled neighbors, with a short reflection below. Use Selenite Chips for All, House, and Techno and Charcoal Shuttle for Browse / Perform. Show Title, Artist, BPM, and Key in a compact track table. Align numeric values and highlight the selected row in graphite. Use current track data when available.

**Finish.** Use near-black graphite panels, 1 px dividers, 4–6 px panel radii, white type, and short shadows around raised controls. The reference suggests panel #131415, header #18191A, Deck A #25E5FE, Deck B #FA9A39, and text #F2F2F2. Use the component’s #FF3B3B for fader indices and the record indicator. Keep green and amber on the level meters. Use Instrument Sans or a system sans-serif, with tabular numerals for BPM and time. Target 24 px track titles, 16 px control text, and 13 px metadata labels at reference size.

**Responsive behavior.** Scale the desktop columns proportionally. On narrow screens stack the decks and mixer, keep the waveform lanes together, and allow the track list to scroll. Preserve visible focus indicators, keyboard fader adjustment, deck letters, and text labels. Check the finished screen against the reference at 1672 × 941.

## Starter CSS for the main layout

The selectors expect four direct children of .phase in this order: .toolbar, .waveforms, .performance, and .library. In .performance, use Deck A, mixer, and Deck B as the three direct children. Keep the carousel and track browser as the two children of .library.

```css
.phase {
  --panel: #131415;
  --header: #18191a;
  --line: #383a3b;
  --text: #f2f2f2;
  --muted: #adb0b1;
  --a: #25e5fe;
  --b: #fa9a39;
  --index: #ff3b3b;
  box-sizing: border-box;
  display: grid;
  grid-template-rows: 58fr 148fr 464fr 271fr;
  height: 100dvh;
  min-height: 680px;
  background: #090a0b;
  color: var(--text);
  font-family: "Instrument Sans", system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}

.phase *, .phase *::before, .phase *::after { box-sizing: inherit; }
.phase > * { min-height: 0; }

.phase .toolbar {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding-inline: clamp(12px, 2vw, 34px);
  background: var(--header);
}

.phase .toolbar > :last-child { justify-self: end; }
.phase .waveforms { display: grid; grid-template-rows: 1fr 1fr; position: relative; }
.phase .waveforms::after {
  content: "";
  position: absolute;
  inset: 0 auto 0 50%;
  width: 2px;
  background: var(--text);
  pointer-events: none;
}

.phase .performance, .phase .library { display: grid; gap: 2px; }
.phase .performance { grid-template-columns: 640fr 392fr 640fr; }
.phase .library { grid-template-columns: 590fr 1082fr; }
.phase .performance > *, .phase .library > * {
  min-width: 0;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 5px;
}

.phase [data-deck="a"] { --accent: var(--a); }
.phase [data-deck="b"] { --accent: var(--b); }
.phase .play { color: var(--accent); border: 2px solid currentColor; }
.phase .tracks { overflow: auto; }
.phase :focus-visible { outline: 2px solid var(--text); outline-offset: 3px; }

@media (max-width: 900px) {
  .phase { height: auto; min-height: 100dvh; grid-template-rows: auto 120px auto auto; }
  .phase .toolbar { min-height: 52px; gap: 8px; }
  .phase .performance, .phase .library { grid-template-columns: minmax(0, 1fr); }
}
```

## Fader example for the supplied DJFader component

Use the DJFader class, fader CSS, and equal-power crossfade function from the final section of components.txt. Place this element inside the mixer, then mount the control once after the element has a size and the deck gain nodes are ready. Use the existing mix position as the initial value when restoring a session. The class builds the rail and cap and already supports pointer dragging, arrow keys, and double-click reset.

```html
<div id="crossfader" class="fader h" data-label="Deck A to Deck B crossfade"
     data-default="0.5" data-value="0.5"></div>
```

```js
// Inside the mixer mount step, with DJFader and crossfade in scope.
const rail = document.getElementById("crossfader");
const fader = new DJFader(rail, crossfade);
crossfade(fader.value);

const resizeObserver = new ResizeObserver(() => fader.render());
resizeObserver.observe(rail);
// On mixer unmount, call resizeObserver.disconnect().
```
