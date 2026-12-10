import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../ui/phase-core.js");

test("clampMasterVolume clamps values and handles invalid inputs", () => {
  assert.equal(core.clampMasterVolume(0.85), 0.85);
  assert.equal(core.clampMasterVolume(-0.4), 0);
  assert.equal(core.clampMasterVolume(1.5), 1);
  assert.equal(core.clampMasterVolume("bad"), 0.85);
  assert.equal(core.clampMasterVolume(undefined), 0.85);
  assert.equal(core.masterGainToDbText(1), "+0.0 dB");
  assert.equal(core.masterGainToDbText(0), "-∞ dB");
});

test("computeCrossfaderGains supports all 4 curves, hamster reverse, and disable bypass", () => {
  const eq = core.computeCrossfaderGains(0.5, { curve: "equal-power" });
  assert.ok(Math.abs(eq.gainA - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(eq.gainB - Math.SQRT1_2) < 1e-6);

  const lin = core.computeCrossfaderGains(0.25, { curve: "linear" });
  assert.equal(lin.gainA, 0.75);
  assert.equal(lin.gainB, 0.25);

  const cutMid = core.computeCrossfaderGains(0.5, { curve: "cut" });
  assert.equal(cutMid.gainA, 1);
  assert.equal(cutMid.gainB, 1);

  const cutEdge = core.computeCrossfaderGains(0.04, { curve: "cut" });
  assert.equal(cutEdge.gainA, 1);
  assert.ok(Math.abs(cutEdge.gainB - 0.5) < 1e-6);

  const smooth = core.computeCrossfaderGains(0.2, { curve: "smooth" });
  assert.ok(smooth.gainA > smooth.gainB);

  const hamster = core.computeCrossfaderGains(0.2, { curve: "linear", hamster: true });
  assert.ok(Math.abs(hamster.gainA - 0.2) < 1e-9);
  assert.ok(Math.abs(hamster.gainB - 0.8) < 1e-9);

  const disabled = core.computeCrossfaderGains(0.0, { disable: true });
  assert.equal(disabled.gainA, 1);
  assert.equal(disabled.gainB, 1);
});

test("computeChannelFaderGain computes logarithmic, linear, exponential, and hamster tapers", () => {
  assert.equal(core.computeChannelFaderGain(0.5, { curve: "linear" }), 0.5);
  const logMid = core.computeChannelFaderGain(0.5, { curve: "logarithmic" });
  const expMid = core.computeChannelFaderGain(0.5, { curve: "exponential" });
  assert.ok(logMid < 0.5 && expMid < logMid);
  assert.equal(core.computeChannelFaderGain(0, { curve: "linear", hamster: true }), 1);
});

test("computeFilterParams maps center deadzone to allpass, left to LPF, right to HPF", () => {
  assert.equal(core.computeFilterParams(0).type, "allpass");
  assert.equal(core.computeFilterParams(0.03).type, "allpass");
  const lpf = core.computeFilterParams(-0.8);
  assert.equal(lpf.type, "lowpass");
  assert.ok(lpf.frequency >= 120 && lpf.frequency < 2000);
  const hpf = core.computeFilterParams(0.8);
  assert.equal(hpf.type, "highpass");
  assert.ok(hpf.frequency > 500 && hpf.frequency <= 6000);
});

test("clampPitchBpm stays within configured pitch range percentage", () => {
  const up = core.clampPitchBpm(128, 128, 25, 8);
  assert.ok(Math.abs(up.bpm - 128 * 1.08) < 1e-6);
  assert.ok(Math.abs(up.rate - 1.08) < 1e-6);
  const down = core.clampPitchBpm(128, 128, -25, 8);
  assert.ok(Math.abs(down.bpm - 128 * 0.92) < 1e-6);
});

test("extractYouTubeId handles watch, short, embed, shorts, live, and raw 11-char IDs", () => {
  assert.equal(core.extractYouTubeId("jfKfPfyJRdk"), "jfKfPfyJRdk");
  assert.equal(core.extractYouTubeId("https://www.youtube.com/watch?v=jfKfPfyJRdk&t=12s"), "jfKfPfyJRdk");
  assert.equal(core.extractYouTubeId("https://youtu.be/4xDzrJKXOOY?si=abc"), "4xDzrJKXOOY");
  assert.equal(core.extractYouTubeId("https://www.youtube.com/shorts/DWcJFNfaw9c"), "DWcJFNfaw9c");
  assert.equal(core.extractYouTubeId("https://www.youtube-nocookie.com/embed/4xDzrJKXOOY"), "4xDzrJKXOOY");
  assert.equal(core.extractYouTubeId("not-a-valid-link"), null);
});

test("parseLrcLyrics and findActiveLyricLine parse timestamps, multi-tag lines, and offsets", () => {
  const sample = [
    "[ti:Phase Test]",
    "[offset:500]",
    "[00:05.00]First line here",
    "[00:10.50][00:20.00]Chorus line",
  ].join("\n");
  const parsed = core.parseLrcLyrics(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].time, 4.5);
  assert.equal(parsed[0].words, "First line here");
  assert.equal(parsed[1].time, 10);
  assert.equal(parsed[2].time, 19.5);
  assert.equal(core.findActiveLyricLine(parsed, 2, "Waiting..."), "");
  assert.equal(core.findActiveLyricLine(parsed, 6, "Waiting..."), "First line here");
  assert.equal(core.findActiveLyricLine(parsed, 12, "Waiting..."), "Chorus line");
});

test("validateKeymapBinding prevents duplicate keys and allows unique rebinding", () => {
  const actions = [
    { id: "deckAPlay", group: "Deck A", label: "Play" },
    { id: "deckBPlay", group: "Deck B", label: "Play" },
  ];
  const map = { deckAPlay: "q", deckBPlay: "p" };
  const dup = core.validateKeymapBinding(actions, map, "deckAPlay", "P");
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, "duplicate");
  assert.equal(dup.conflictAction.id, "deckBPlay");

  const ok = core.validateKeymapBinding(actions, map, "deckAPlay", "Z");
  assert.equal(ok.ok, true);
  assert.equal(ok.normalizedKey, "z");
});

test("escapeHtml safely escapes markup characters", () => {
  assert.equal(core.escapeHtml(`<script>"a"&'b'</script>`), "&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;");
});
