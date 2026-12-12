"use strict";
const $ = (id) => document.getElementById(id);
const S = (key) => (window.PhaseSettings ? window.PhaseSettings.get(key) : undefined);

const ctx = new AudioContext();
const masterGain = ctx.createGain();
const masterMuteGain = ctx.createGain();
const masterDuckGain = ctx.createGain();
const capture = ctx.createMediaStreamDestination();

const limiter = ctx.createDynamicsCompressor();
limiter.threshold.value = -2;
limiter.knee.value = 0;
limiter.ratio.value = 20;
limiter.attack.value = 0.003;
limiter.release.value = 0.08;

const ceiling = ctx.createWaveShaper();
ceiling.curve = new Float32Array([-1, 0, 1]);

masterMuteGain.gain.value = 1;
masterDuckGain.gain.value = 1;
masterGain.gain.value = 0.85;

masterMuteGain.connect(masterDuckGain);
masterDuckGain.connect(masterGain);
masterGain.connect(limiter);
limiter.connect(ceiling);
ceiling.connect(ctx.destination);
ceiling.connect(capture);

function buildReverbImpulseBuffer(decaySec = 1.4) {
  const dur = Math.max(0.2, Math.min(4.5, Number(decaySec) || 1.4));
  const len = Math.max(1024, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.35);
    }
  }
  return buf;
}

// Synthetic shared Reverb impulse for Deck FX
const reverbBuffer = buildReverbImpulseBuffer(1.4);

// Warm analog overdrive / crunch curve for Deck FX
const driveCurve = (() => {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * 3.2);
  }
  return curve;
})();

const decks = [];
const library = [];
let selectedTrack = null;
let activeCarouselIndex = 0;
let masterMuted = false;
let masterRampFactor = 1;
let sortKey = "";
let sortAsc = true;
let lastSmartDeckToggle = 1;
window.__phaseDragTrackIndex = -1;

const status = StudioDialogs.notify;

const deckName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
const deckColor = (i) => (i % 2 === 0 ? "#25e5fe" : "#fa9a39");

function demo({ name, artist, genre, bpm, key, root, seconds }) {
  const rate = 16000;
  const beat = 60 / bpm;
  const loopSamples = Math.round(rate * beat * 16);
  const pattern = new Float32Array(loopSamples);
  for (let i = 0; i < loopSamples; i++) {
    const t = i / rate;
    const n = Math.floor(t / beat);
    const phase = t % beat;
    const half = t % (beat / 2);
    const bass = root * [1, 1, 1.5, 1.333][Math.floor(n / 4) % 4];
    const kick = 0.48 * Math.exp(-phase * 15) * Math.sin(2 * Math.PI * (46 * phase + 2 * (1 - Math.exp(-phase * 38))));
    const sub = 0.22 * Math.sin(2 * Math.PI * bass * t) * Math.exp(-half * 8);
    const hat = 0.1 * Math.sin(i * 1.67 + Math.sin(i * 0.77) * 5) * Math.exp(-half * 75);
    const arp = 0.12 * Math.sin(2 * Math.PI * bass * (n % 2 ? 3 : 4) * t) * Math.exp(-half * 12);
    pattern[i] = kick + sub + hat + arp;
  }

  const totalSamples = Math.round(rate * seconds);
  const buffer = ctx.createBuffer(1, totalSamples, rate);
  const data = buffer.getChannelData(0);
  for (let offset = 0; offset < totalSamples; offset += loopSamples) {
    const chunkLen = Math.min(loopSamples, totalSamples - offset);
    const barGroup = Math.floor(offset / loopSamples);
    const energy = barGroup % 4 === 2 ? 0.72 : barGroup % 4 === 3 ? 1.0 : 0.9;
    for (let j = 0; j < chunkLen; j++) {
      data[offset + j] = pattern[j] * energy;
    }
  }
  return { name, artist, genre, bpm, key, buffer };
}

/* Smart Auto-BPM & Key Estimator for Imported Audio Files */
function analyzeBpmFromBuffer(buffer) {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const maxSamples = Math.min(data.length, sr * 45);
  const win = Math.max(1, Math.floor(sr * 0.02));
  const energies = [];
  for (let i = 0; i < maxSamples; i += win) {
    let sum = 0;
    const end = Math.min(maxSamples, i + win);
    for (let j = i; j < end; j += 4) sum += Math.abs(data[j]);
    energies.push(sum / Math.max(1, (end - i) / 4));
  }
  if (energies.length < 30) return 128;
  const mean = energies.reduce((a, b) => a + b, 0) / energies.length;
  const peaksIdx = [];
  for (let i = 2; i < energies.length - 2; i++) {
    if (energies[i] > mean * 1.45 && energies[i] > energies[i - 1] && energies[i] >= energies[i + 1]) {
      if (!peaksIdx.length || i - peaksIdx[peaksIdx.length - 1] > 10) peaksIdx.push(i);
    }
  }
  if (peaksIdx.length < 4) return 128;
  const counts = {};
  for (let i = 1; i < peaksIdx.length; i++) {
    const dt = ((peaksIdx[i] - peaksIdx[i - 1]) * win) / sr;
    if (dt < 0.25 || dt > 1.2) continue;
    let bpm = 60 / dt;
    while (bpm < 85) bpm *= 2;
    while (bpm > 170) bpm /= 2;
    const bucket = Math.round(bpm);
    counts[bucket] = (counts[bucket] || 0) + 1;
  }
  let best = 128;
  let bestCount = 0;
  for (const [k, v] of Object.entries(counts)) {
    if (v > bestCount) {
      bestCount = v;
      best = Number(k);
    }
  }
  return best;
}

const KEYS_LIST = ["Am", "Cm", "Dm", "Em", "F#m", "Gm", "Bbm", "C", "G", "D", "F"];
function estimateKey(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return KEYS_LIST[h % KEYS_LIST.length];
}

function peaks(buffer) {
  const data = buffer.getChannelData(0);
  const result = [];
  for (let x = 0; x < 480; x++) {
    let peak = 0;
    const end = Math.floor(((x + 1) * data.length) / 480);
    for (
      let i = Math.floor((x * data.length) / 480);
      i < end;
      i += Math.max(1, Math.floor(data.length / 48000))
    ) {
      peak = Math.max(peak, Math.abs(data[i]));
    }
    result.push(peak);
  }
  return result;
}

function makeTimingBuffer(seconds = 240) {
  // Embedded audio is played by YouTube. This clock must stay silent.
  return ctx.createBuffer(1, Math.round(8000 * Math.min(14400, seconds)), 8000);
}

function add(track) {
  track.name = StudioDialogs.friendly(track.name);
  track.artist = StudioDialogs.friendly(track.artist);
  if (!track.buffer) track.buffer = makeTimingBuffer(track.seconds || 240, track.bpm || 128);
  track.peaks = peaks(track.buffer);
  track.cues = [0, null, null, null];
  track.fav = !!track.fav;
  const idx = library.length;
  library.push(track);
  window.DeckPro?.ensureTrackArtwork?.(track, idx, () => {
    refreshCarousel();
    render();
    decks.forEach((d) => d.syncArtwork?.());
  });
}

function formatTrackTime(pos, duration) {
  const useElapsed = S("displayTime") === "elapsed";
  const val = useElapsed ? Math.max(0, pos) : Math.max(0, duration - pos);
  const mins = Math.floor(val / 60);
  const secs = val % 60;
  return (useElapsed ? "" : "-") + String(mins).padStart(2, "0") + ":" + secs.toFixed(1).padStart(4, "0");
}

const APP_START_MS = Date.now();
function updateHeaderClock() {
  const el = $("hdrClock");
  if (!el) return;
  el.textContent = "RUN " + PhaseCore.formatRuntimeHms(Date.now() - APP_START_MS);
}
setInterval(updateHeaderClock, 1000);
updateHeaderClock();

/* ── Master Mute & Fade Controls (4 separate buttons) ── */
function setMuteButtonsState(activeId) {
  ["btnInstantMute", "btnFadeOutMute", "btnFadeInUnmute", "btnInstantUnmute"].forEach((id) => {
    $(id)?.classList.toggle("active", id === activeId);
  });
}

function syncYouTubeMixVolumes() {
  window.PhaseYouTubeBridge?.syncVolumes?.();
}

let fadeTimer;
function rampMaster(target, seconds, button) {
  ctx.resume();
  clearInterval(fadeTimer);
  const gain = masterMuteGain.gain, start = ctx.currentTime, initial = gain.value;
  gain.cancelScheduledValues(start);
  gain.setValueAtTime(seconds ? initial : target, start);
  if (seconds) gain.linearRampToValueAtTime(target, start + seconds);
  masterMuted = !target;
  setMuteButtonsState(button);
  const update = () => {
    const done = ctx.currentTime >= start + seconds;
    masterRampFactor = done ? target : gain.value;
    syncYouTubeMixVolumes();
    if (done) clearInterval(fadeTimer);
  };
  if (seconds) fadeTimer = setInterval(update, 40);
  update();
  pushRemoteState();
}
function instantMute() { rampMaster(0, 0, "btnInstantMute"); }
function instantUnmute() { rampMaster(1, 0, "btnInstantUnmute"); }
function fadeOutMute() { rampMaster(0, Number(S("fadeOutSeconds")) || 7.5, "btnFadeOutMute"); }
function fadeInUnmute() { rampMaster(1, Number(S("fadeInSeconds")) || 7.5, "btnFadeInUnmute"); }

$("btnInstantMute").onclick = instantMute;
$("btnFadeOutMute").onclick = fadeOutMute;
$("btnFadeInUnmute").onclick = fadeInUnmute;
$("btnInstantUnmute").onclick = instantUnmute;

function createDeck(index) {
  const el = document.createElement("article");
  const letter = deckName(index);
  el.className = "deck";
  el.dataset.deck = letter.toLowerCase();
  el.dataset.cardId = index === 0 ? "deckA" : "deckB";
  el.dataset.cardLabel = `Deck ${letter}`;
  el.innerHTML = `
    <div class="deck-drop-overlay">Drop Song to Load Deck ${letter}</div>
    <div class="deck-head">
      <div class="deck-badge">${letter}</div>
      <img class="deck-art-thumb" src="/icon.png" alt="Deck ${letter} cover">
      <div class="deck-title-wrap">
        <h3 class="deck-title">Empty deck</h3>
        <div class="deck-meta-line">
          <span class="deck-artist">—</span>
          <span class="deck-src-tag" data-src-tag>SYN</span>
        </div>
      </div>
      <div class="deck-stats">
        <div class="stat-col"><span class="stat-label">KEY</span><span class="stat-val" data-key>—</span></div>
        <div class="stat-col">
          <span class="stat-label">BPM</span>
          <div style="display:flex;align-items:center;gap:3px">
            <input class="bpm-input" type="number" min="20" max="400" step=".1" aria-label="Deck ${letter} BPM">
            <button type="button" class="mini-chip-btn" data-sync title="Smart Sync BPM to opposite deck">SYNC</button>
          </div>
        </div>
        <div class="stat-col">
          <span class="stat-label">TIME</span>
          <div style="display:flex;align-items:center;gap:3px">
            <span class="stat-val" data-time>-00:00.0</span>
            <button type="button" class="mini-chip-btn on" data-mt title="Master Tempo (Keylock)">MT</button>
          </div>
        </div>
      </div>
    </div>
    <div class="deck-progress" role="slider" aria-label="Deck ${letter} progress" tabindex="0">
      <div class="deck-progress-fill"></div>
      <div class="deck-progress-head"></div>
    </div>
    <div class="deck-body">
      <div class="jog-wrap">
        <div class="jog-stage">
          <button class="platter" type="button" title="Drag to scrub · Hold Slip to live-return" aria-label="Scrub deck ${letter}">
            <svg class="platter-arc" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="68 240" stroke-dashoffset="18"/>
            </svg>
            <span class="platter-label">
              <img class="platter-art" src="/icon.png" alt="">
              <span class="platter-scrim" aria-hidden="true"></span>
              <span class="platter-artist">PHASE</span>
              <span class="platter-spindle"></span>
              <span class="platter-track">READY</span>
            </span>
          </button>
        </div>
        <div class="deck-telemetry-strip">
          <span class="tel-badge" data-pitch-readout>+0.0%</span>
          <span class="tel-spec" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
          <span data-loop-readout>FREE</span>
        </div>
      </div>
      <div class="deck-controls">
        <div class="pad-mode-bar" role="tablist" aria-label="Deck ${letter} pad mode">
          <button type="button" data-padmode="cue" class="active">CUE</button>
          <button type="button" data-padmode="loop">LOOP</button>
          <button type="button" data-padmode="roll">ROLL</button>
          <button type="button" data-padmode="fx">FX</button>
          <button type="button" data-padmode="stems">STEMS</button>
        </div>
        <div class="pads"></div>
        <div class="beatjump-row" hidden>
          <button type="button" data-jump="-4">◄4B</button>
          <button type="button" data-jump="-1">◄1B</button>
          <button type="button" data-loopexit>EXIT</button>
          <button type="button" data-jump="1">1B►</button>
          <button type="button" data-jump="4">4B►</button>
        </div>
        <div class="fx-depth-row" hidden>
          <span>FX</span>
          <select data-fx-beat aria-label="FX beat sync">
            <option value="0.25">1/4B</option>
            <option value="0.5" selected>1/2B</option>
            <option value="0.75">3/4B</option>
            <option value="1">1B</option>
          </select>
          <input type="range" data-fx-wet min="0" max="1" step="0.02" value="0.38">
        </div>
        <div class="deck-aids-row">
          <div class="quantize-row">
            <button data-quantize type="button" hidden aria-pressed="true">Quantize</button>
          </div>
          <div class="deck-flags">
            <button type="button" class="mini-chip-btn" data-slip title="Slip Mode">SLIP</button>
            <button type="button" class="mini-chip-btn on" data-vinyl title="Toggle Vinyl vs CDJ">VNL</button>
            <button type="button" class="mini-chip-btn" data-pitch-down title="Nudge BPM down">-</button>
            <button type="button" class="mini-chip-btn" data-pitchrange title="Cycle pitch range">±8%</button>
            <button type="button" class="mini-chip-btn" data-pitch-up title="Nudge BPM up">+</button>
          </div>
        </div>
        <div class="transport-row">
          <button class="cue-btn" data-start type="button">CUE</button>
          <button class="play" data-play type="button">
            <span class="tri-l" aria-hidden="true">◀</span>
            <span class="play-text">PLAY</span>
            <span class="tri-r" aria-hidden="true">▶</span>
          </button>
        </div>
      </div>
    </div>
  `;

  if (index === 0) $("mixer").before(el);
  else $("mixer").after(el);

  const find = (s) => el.querySelector(s);

  const trimGain = ctx.createGain();
  const filterNode = ctx.createBiquadFilter();
  filterNode.type = "allpass";
  filterNode.frequency.value = 1000;
  filterNode.Q.value = Number(S("filterDefaultResonance") || 3.2);

  const faderGain = ctx.createGain();
  const side = ctx.createGain();

  const fxDry = ctx.createGain();
  const fxWet = ctx.createGain();
  fxWet.gain.value = 0;

  const echoDelay = ctx.createDelay(2.0);
  echoDelay.delayTime.value = 0.234;
  const echoFb = ctx.createGain();
  echoFb.gain.value = 0.42;
  echoDelay.connect(echoFb);
  echoFb.connect(echoDelay);

  const conv = ctx.createConvolver();
  conv.buffer = reverbBuffer;

  const flangerDelay = ctx.createDelay(0.05);
  flangerDelay.delayTime.value = 0.005;
  const flangerLfo = ctx.createOscillator();
  const flangerDepth = ctx.createGain();
  flangerLfo.frequency.value = 0.45;
  flangerDepth.gain.value = 0.003;
  flangerLfo.connect(flangerDepth);
  flangerDepth.connect(flangerDelay.delayTime);
  flangerLfo.start();

  const driveShaper = ctx.createWaveShaper();
  driveShaper.curve = driveCurve;
  const driveGain = ctx.createGain();
  driveGain.gain.value = 0;

  const eq = ["lowshelf", "peaking", "highshelf"].map((type, i) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = [
      Number(S("equalizerLowFrequency") || 250),
      Number(S("equalizerMidFrequency") || 1100),
      Number(S("equalizerHighFrequency") || 3500),
    ][i];
    return f;
  });

  const tenBandFreqs = PhaseCore.EQ_BAND_FREQS || [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const tenBandEq = tenBandFreqs.map((freq, idx) => {
    const f = ctx.createBiquadFilter();
    f.type = idx === 0 ? "lowshelf" : idx === tenBandFreqs.length - 1 ? "highshelf" : "peaking";
    f.frequency.value = freq;
    f.Q.value = 1.41;
    f.gain.value = 0;
    return f;
  });

  const stemBassFilter = ctx.createBiquadFilter();
  stemBassFilter.type = "lowshelf";
  stemBassFilter.frequency.value = 220;

  const stemDrumsFilter = ctx.createBiquadFilter();
  stemDrumsFilter.type = "peaking";
  stemDrumsFilter.frequency.value = 110;
  stemDrumsFilter.Q.value = 0.7;

  const stemVocalFilter = ctx.createBiquadFilter();
  stemVocalFilter.type = "peaking";
  stemVocalFilter.frequency.value = 1600;
  stemVocalFilter.Q.value = 0.9;

  const stemInstFilter = ctx.createBiquadFilter();
  stemInstFilter.type = "highshelf";
  stemInstFilter.frequency.value = 3200;

  // Per-deck dedicated Studio Reverb Rack DSP
  const deckRevPre = ctx.createDelay(0.2);
  deckRevPre.delayTime.value = 0.018;
  const deckRevDamp = ctx.createBiquadFilter();
  deckRevDamp.type = "lowpass";
  deckRevDamp.frequency.value = 5400;
  const deckRevConv = ctx.createConvolver();
  deckRevConv.buffer = buildReverbImpulseBuffer(1.35);
  const deckRevWet = ctx.createGain();
  deckRevWet.gain.value = 0;

  eq[0].connect(eq[1]);
  eq[1].connect(eq[2]);
  eq[2].connect(tenBandEq[0]);
  for (let b = 0; b < tenBandEq.length - 1; b++) {
    tenBandEq[b].connect(tenBandEq[b + 1]);
  }
  tenBandEq[tenBandEq.length - 1].connect(stemBassFilter);
  stemBassFilter.connect(stemDrumsFilter);
  stemDrumsFilter.connect(stemVocalFilter);
  stemVocalFilter.connect(stemInstFilter);
  stemInstFilter.connect(trimGain);
  trimGain.connect(filterNode);

  filterNode.connect(fxDry);
  filterNode.connect(echoDelay);
  filterNode.connect(conv);
  filterNode.connect(flangerDelay);
  filterNode.connect(driveShaper);
  driveShaper.connect(driveGain);

  filterNode.connect(deckRevPre);
  deckRevPre.connect(deckRevDamp);
  deckRevDamp.connect(deckRevConv);
  deckRevConv.connect(deckRevWet);

  fxDry.connect(faderGain);
  echoDelay.connect(fxWet);
  conv.connect(fxWet);
  flangerDelay.connect(fxWet);
  driveGain.connect(fxWet);
  fxWet.connect(faderGain);
  deckRevWet.connect(faderGain);

  faderGain.connect(side);
  side.connect(masterMuteGain);

  const meter = ctx.createAnalyser();
  meter.fftSize = 256;
  side.connect(meter);

  const d = {
    index,
    el,
    eq,
    gain: faderGain,
    trimGain,
    filterNode,
    meter,
    side,
    track: null,
    node: null,
    offset: 0,
    rate: 1,
    bpm: 128,
    quantize: true,
    masterTempo: true,
    vinylMode: true,
    slipMode: false,
    slipStartWall: 0,
    slipStartPos: 0,
    pitchRange: Number(S("pitchRange") || 8),
    pfl: false,
    padMode: "cue",
    loopActive: false,
    loopStart: 0,
    loopEnd: 0,
    loopBeats: 0,
    fxActive: new Set(),
    fxWetLevel: 0.38,
    fxBeatMult: 0.5,
    stemsMuted: new Set(),
    level: 0.82,
    crossGain: 0.707,
    tenBand: PhaseCore.clampTenBandEq([]),
    tenBandEnabled: true,
    reverbState: PhaseCore.computeReverbParams({ enabled: true, decaySec: 1.35, preDelayMs: 18, dampHz: 5400, mix: 0 }),
    knobResetters: { eq: [], trim: null, filter: null },
  };

  const getChannelGain = (v) =>
    PhaseCore.computeChannelFaderGain(v, {
      curve: S("faderCurve") || "logarithmic",
      hamster: !!S("levelfaderHamster"),
    });

  faderGain.gain.value = getChannelGain(d.level);
  const specBars = Array.from(el.querySelectorAll(".tel-spec i"));

  const command = (op, a, b = 0) => nativeAudio.command(op, index, a, b);

  function syncTenBandNodes() {
    tenBandEq.forEach((f, idx) => {
      const target = d.tenBandEnabled ? d.tenBand[idx] : 0;
      f.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
    });
  }

  let lastImpulseDecay = 1.35;
  function syncDeckReverbNodes() {
    const r = d.reverbState;
    deckRevPre.delayTime.setTargetAtTime(r.preDelayMs / 1000, ctx.currentTime, 0.02);
    deckRevDamp.frequency.setTargetAtTime(r.dampHz, ctx.currentTime, 0.02);
    const quantDecay = Math.round(r.decaySec * 10) / 10;
    if (Math.abs(quantDecay - lastImpulseDecay) >= 0.09) {
      lastImpulseDecay = quantDecay;
      deckRevConv.buffer = buildReverbImpulseBuffer(quantDecay);
    }
    deckRevWet.gain.setTargetAtTime(r.enabled ? r.mix * 0.85 : 0, ctx.currentTime, 0.02);
  }

  d.setTenBandEq = (bandIndex, db) => {
    const next = [...d.tenBand];
    next[bandIndex] = db;
    d.tenBand = PhaseCore.clampTenBandEq(next);
    syncTenBandNodes();
  };
  d.setTenBandAll = (bands) => {
    d.tenBand = PhaseCore.clampTenBandEq(bands);
    syncTenBandNodes();
  };
  d.setTenBandEnabled = (on) => {
    d.tenBandEnabled = !!on;
    syncTenBandNodes();
  };
  d.setReverb = (patch) => {
    d.reverbState = PhaseCore.computeReverbParams({ ...d.reverbState, ...patch });
    syncDeckReverbNodes();
    return d.reverbState;
  };
  d.resetEqAndReverb = () => {
    d.tenBand = PhaseCore.clampTenBandEq([]);
    d.tenBandEnabled = true;
    d.reverbState = PhaseCore.computeReverbParams({ enabled: true, decaySec: 1.35, preDelayMs: 18, dampHz: 5400, mix: 0 });
    syncTenBandNodes();
    syncDeckReverbNodes();
  };

  d.setEq = (bandIndex, db) => eq[bandIndex].gain.setTargetAtTime(db, ctx.currentTime, 0.012);
  d.setTrimGain = db => { d.trimDb = db; trimGain.gain.setTargetAtTime(Math.pow(10, db / 20), ctx.currentTime, 0.012); };
  d.setFilter = (norm) => {
    d.filterPosition = norm;
    const p = PhaseCore.computeFilterParams(norm);
    filterNode.type = p.type;
    if (p.type !== "allpass") {
      filterNode.frequency.setTargetAtTime(p.frequency, ctx.currentTime, 0.015);
    }
  };
  d.setLevel = (v) => {
    d.level = Math.max(0, Math.min(1, v));
    faderGain.gain.setTargetAtTime(getChannelGain(d.level), ctx.currentTime, 0.01);
    if (S("faderStart") && d.level > 0.08 && !d.node && d.track) play();
    if (S("faderStartStop") && d.level <= 0.02 && d.node) stop();
    if (nativeAudio.enabled) command("mix", d.level, 0);
    syncYouTubeMixVolumes();
  };
  d.applyAudioSettings = () => {
    eq[0].frequency.setTargetAtTime(Number(S("equalizerLowFrequency") || 250), ctx.currentTime, 0.02);
    eq[1].frequency.setTargetAtTime(Number(S("equalizerMidFrequency") || 1100), ctx.currentTime, 0.02);
    eq[2].frequency.setTargetAtTime(Number(S("equalizerHighFrequency") || 3500), ctx.currentTime, 0.02);
    filterNode.Q.setTargetAtTime(Number(S("filterDefaultResonance") || 3.2), ctx.currentTime, 0.02);
    faderGain.gain.setTargetAtTime(getChannelGain(d.level), ctx.currentTime, 0.02);
  };
  d.enableNative = () => {
    side.disconnect(masterMuteGain);
    command("mix", d.level, 0);
  };
  d.enableWeb = () => side.connect(masterMuteGain);
  d.nativeState = (frame, playing) => {
    d.offset = frame / (d.track?.buffer.sampleRate || 1);
    d.node = playing || null;
    updatePlayBtn(!!playing);
  };

  function updateFxRouting() {
    const beatSec = 60 / Math.max(40, d.bpm);
    echoDelay.delayTime.setTargetAtTime(Math.min(1.9, beatSec * d.fxBeatMult), ctx.currentTime, 0.02);
    const anyFx = d.fxActive.size > 0;
    fxWet.gain.setTargetAtTime(anyFx ? d.fxWetLevel : 0, ctx.currentTime, 0.02);
    echoFb.gain.setTargetAtTime(d.fxActive.has("echo") ? 0.48 : 0.04, ctx.currentTime, 0.02);
    flangerDepth.gain.setTargetAtTime(d.fxActive.has("flanger") ? 0.0035 : 0, ctx.currentTime, 0.02);
    driveGain.gain.setTargetAtTime(d.fxActive.has("drive") ? 0.45 : 0, ctx.currentTime, 0.02);
    updateTelemetryLabels();
    document.dispatchEvent(new CustomEvent("fxupdated", { detail: { index } }));
  }

  function applyStemFilters() {
    stemBassFilter.gain.setTargetAtTime(d.stemsMuted.has("bass") ? -24 : 0, ctx.currentTime, 0.02);
    stemDrumsFilter.gain.setTargetAtTime(d.stemsMuted.has("drums") ? -22 : 0, ctx.currentTime, 0.02);
    stemVocalFilter.gain.setTargetAtTime(d.stemsMuted.has("vocal") ? -24 : 0, ctx.currentTime, 0.02);
    stemInstFilter.gain.setTargetAtTime(d.stemsMuted.has("inst") ? -22 : 0, ctx.currentTime, 0.02);
    document.dispatchEvent(new CustomEvent("stemsupdated", { detail: { index } }));
  }

  function updateTelemetryLabels() {
    const pct = (d.rate - 1) * 100;
    const pr = find("[data-pitch-readout]");
    if (pr) pr.textContent = (pct >= 0 ? "+" : "") + pct.toFixed(1) + "%";
    const lr = find("[data-loop-readout]");
    if (lr) {
      if (d.loopActive) lr.textContent = `LOOP ${d.loopBeats}B`;
      else if (d.slipMode) lr.textContent = "SLIP";
      else if (d.fxActive.size) lr.textContent = `FX:${Array.from(d.fxActive)[0].toUpperCase()}`;
      else lr.textContent = d.vinylMode ? "VNL" : "CDJ";
    }
  }

  function updatePlayBtn(isPlaying) {
    const btn = find("[data-play]");
    btn.classList.toggle("playing", isPlaying);
    btn.querySelector(".play-text").textContent = isPlaying ? "PAUSE" : "PLAY";
    window.PhaseYouTubeBridge?.syncPlayState?.();
  }

  function pos() {
    if (nativeAudio.enabled) return d.offset;
    let p = d.offset + (d.node ? (ctx.currentTime - d.started) * d.rate : 0);
    if (d.loopActive && d.loopEnd > d.loopStart && p >= d.loopStart) {
      const span = d.loopEnd - d.loopStart;
      p = d.loopStart + ((p - d.loopStart) % span);
    }
    return Math.min(p, d.track?.videoDuration || d.track?.buffer.duration || 0);
  }

  function stop() {
    if (nativeAudio.enabled) {
      if (d.node) command("transport", 0, d.rate);
      d.node = null;
      updatePlayBtn(false);
      return;
    }
    d.offset = pos();
    if (d.node) {
      d.node.onended = null;
      try { d.node.stop(); } catch {}
      try { d.node.disconnect(); } catch {}
      d.node = null;
    }
    if (d.track?.ytEmbedOnly) {
      window.PhaseYouTubeBridge?.commandDeck?.(index, "pauseVideo");
    }
    updatePlayBtn(false);
    pushRemoteState();
  }

  function play(logHistory = true) {
    if (!d.track || d.node) return;
    ctx.resume();
    if (d.offset >= (d.track.videoDuration || d.track.buffer.duration)) d.offset = 0;
    if (logHistory) document.dispatchEvent(new CustomEvent("trackplay", { detail: d.track }));
    if (nativeAudio.enabled) {
      if (!nativeAudio.online) return status("Reopen Audio output.");
      command("transport", 1, d.rate);
      d.node = true;
      updatePlayBtn(true);
      return;
    }
    const node = ctx.createBufferSource();
    node.buffer = d.track.buffer;
    if (d.track.ytEmbedOnly) node.loop = true;
    node.playbackRate.value = d.rate;
    if (d.loopActive && d.loopEnd > d.loopStart) {
      node.loop = true;
      node.loopStart = d.loopStart;
      node.loopEnd = d.loopEnd;
    }
    node.connect(eq[0]);
    d.node = node;
    d.started = ctx.currentTime;
    node.onended = () => {
      if (d.node === node) {
        node.disconnect();
        d.node = null;
        d.offset = 0;
        updatePlayBtn(false);
        document.dispatchEvent(new CustomEvent("deckended", { detail: d }));
        pushRemoteState();
      }
    };
    node.start(0, d.track.ytEmbedOnly ? 0 : d.offset);
    if (d.track?.ytEmbedOnly) {
      window.PhaseYouTubeBridge?.commandDeck?.(index, "seekTo", [d.offset, true]);
      window.PhaseYouTubeBridge?.commandDeck?.(index, "playVideo");
      syncYouTubeMixVolumes();
    }
    updatePlayBtn(true);
    pushRemoteState();
  }

  function seek(p) {
    if (!d.track) return;
    const clamped = Math.max(0, Math.min(d.track.videoDuration || d.track.buffer.duration, p));
    if (d.loopActive && (clamped < d.loopStart || clamped >= d.loopEnd)) exitLoop();
    if (nativeAudio.enabled) {
      command("seek", Math.max(0, Math.min(d.track.buffer.length - 1, clamped * d.track.buffer.sampleRate)));
      return;
    }
    const running = !!d.node;
    stop();
    d.offset = clamped;
    if (d.track?.ytEmbedOnly) {
      window.PhaseYouTubeBridge?.commandDeck?.(index, "seekTo", [clamped, true]);
    }
    if (running) play(false);
    d.draw(true);
  }

  function beginSlip() {
    if (!d.slipMode || !d.node || d.slipStartWall) return;
    d.slipStartWall = ctx.currentTime;
    d.slipStartPos = pos();
  }

  function endSlip() {
    if (!d.slipMode || !d.slipStartWall) return;
    const target = d.slipStartPos + (ctx.currentTime - d.slipStartWall) * d.rate;
    d.slipStartWall = 0;
    seek(target);
  }

  function anchorTransport() {
    d.offset = pos();
    d.started = ctx.currentTime;
  }
  function exitLoop() {
    anchorTransport();
    d.loopActive = false;
    d.loopBeats = 0;
    if (d.node && !nativeAudio.enabled) d.node.loop = !!d.track?.ytEmbedOnly;
    updateTelemetryLabels();
    renderPads();
  }

  function toggleLoop(beats) {
    if (!d.track) return;
    if (d.loopActive && d.loopBeats === beats) {
      exitLoop();
    } else {
      anchorTransport();
      const beatSec = 60 / (d.track.bpm || 128);
      const span = beatSec * beats;
      const p = S("quantizeLoop") && d.quantize
        ? Math.floor(d.offset / Math.min(beatSec, span)) * Math.min(beatSec, span) : d.offset;
      d.loopStart = Math.max(0, Math.min(p, d.track.buffer.duration - span));
      d.loopEnd = Math.min(d.track.buffer.duration, d.loopStart + beatSec * beats);
      d.loopBeats = beats;
      d.loopActive = d.loopEnd > d.loopStart;
      if (d.node && !nativeAudio.enabled) {
        d.node.loop = true;
        d.node.loopStart = d.loopStart;
        d.node.loopEnd = d.loopEnd;
      }
      updateTelemetryLabels();
    }
    renderPads();
  }

  function renderPads() {
    const grid = find(".pads");
    grid.replaceChildren();
    find(".fx-depth-row").hidden = d.padMode !== "fx";
    find(".beatjump-row").hidden = d.padMode !== "loop";

    if (d.padMode === "cue") {
      for (let i = 0; i < 4; i++) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = String(i + 1);
        b.classList.toggle("on", d.track?.cues[i] != null);
        b.title = "Set or jump cue · Shift-click to clear";
        b.onclick = (e) => {
          if (!d.track) return;
          if (e.shiftKey) {
            d.track.cues[i] = null;
          } else if (d.track.cues[i] == null) {
            d.track.cues[i] = cuePosition();
          } else {
            seek(d.track.cues[i]);
          }
          decks.forEach((x) => x.pads());
        };
        grid.append(b);
      }
    } else if (d.padMode === "loop") {
      [0.5, 1, 4, 8].forEach((beats) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = beats === 0.5 ? "1/2" : `${beats}B`;
        b.classList.toggle("on", d.loopActive && d.loopBeats === beats);
        b.title = `Toggle ${beats}-beat seamless loop`;
        b.onclick = () => toggleLoop(beats);
        grid.append(b);
      });
    } else if (d.padMode === "roll") {
      [0.125, 0.25, 0.5, 1].forEach((beats) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = beats < 1 ? `1/${Math.round(1 / beats)}` : "1B";
        b.title = `Hold for ${beats}-beat Loop Roll (slip-returns on release)`;
        b.onpointerdown = (e) => {
          if (!d.track) return;
          b.setPointerCapture(e.pointerId);
          b.classList.add("on");
          beginSlip();
          const p = pos();
          const beatSec = 60 / (d.track.bpm || 128);
          d.loopStart = p;
          d.loopEnd = Math.min(d.track.buffer.duration, p + beatSec * beats);
          d.loopActive = true;
          d.loopBeats = beats;
          if (d.node) {
            d.node.loop = true;
            d.node.loopStart = d.loopStart;
            d.node.loopEnd = d.loopEnd;
          }
        };
        const releaseRoll = () => {
          if (!b.classList.contains("on")) return;
          b.classList.remove("on");
          anchorTransport();
          const savedSlipWall = d.slipStartWall;
          const savedSlipPos = d.slipStartPos;
          d.loopActive = false;
          d.loopBeats = 0;
          if (d.node && !nativeAudio.enabled) d.node.loop = !!d.track?.ytEmbedOnly;
          if (d.node && savedSlipWall) {
            const ret = savedSlipPos + (ctx.currentTime - savedSlipWall) * d.rate;
            d.slipStartWall = 0;
            seek(ret);
          } else {
            d.slipStartWall = 0;
          }
          updateTelemetryLabels();
        };
        b.onpointerup = releaseRoll;
        b.onpointercancel = releaseRoll;
        grid.append(b);
      });
    } else if (d.padMode === "fx") {
      [
        ["echo", "ECHO"],
        ["reverb", "REV"],
        ["flanger", "FLNG"],
        ["drive", "DRIVE"],
      ].forEach(([key, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.classList.toggle("on", d.fxActive.has(key));
        b.onclick = () => {
          if (d.fxActive.has(key)) d.fxActive.delete(key);
          else d.fxActive.add(key);
          updateFxRouting();
          renderPads();
        };
        grid.append(b);
      });
    } else {
      [
        ["vocal", "VOCAL"],
        ["drums", "DRUMS"],
        ["bass", "BASS"],
        ["inst", "INST"],
      ].forEach(([key, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = d.stemsMuted.has(key) ? label + " ✕" : label;
        b.classList.toggle("on", d.stemsMuted.has(key));
        b.onclick = () => d.toggleStem(key);
        grid.append(b);
      });
    }
  }

  d.toggleStem = (key) => {
    if (d.stemsMuted.has(key)) d.stemsMuted.delete(key);
    else d.stemsMuted.add(key);
    applyStemFilters();
    renderPads();
  };

  d.toggleFx = (key) => {
    if (d.fxActive.has(key)) d.fxActive.delete(key);
    else d.fxActive.add(key);
    updateFxRouting();
    renderPads();
  };

  d.setFxFromXY = (normX, normY) => {
    d.setFilter(normX * 2 - 1);
    d.fxWetLevel = Math.max(0, Math.min(1, 1 - normY));
    if (d.fxWetLevel > 0.08) d.fxActive.add("echo");
    else d.fxActive.delete("echo");
    find("[data-fx-wet]").value = String(d.fxWetLevel.toFixed(2));
    updateFxRouting();
    renderPads();
  };

  d.refreshEffects = () => { updateFxRouting(); applyStemFilters(); renderPads(); };
  d.resetAllFxAndStems = () => {
    d.setFilter(0);
    d.knobResetters.filter?.(0);
    d.fxActive.clear();
    d.stemsMuted.clear();
    d.fxWetLevel = 0;
    find("[data-fx-wet]").value = "0";
    updateFxRouting();
    applyStemFilters();
    renderPads();
  };

  d.syncArtwork = () => {
    if (!d.track) return;
    const art = d.track.coverUrl || "/icon.png";
    const headArt = find(".deck-art-thumb");
    const platArt = find(".platter-art");
    if (headArt && headArt.src !== art) headArt.src = art;
    if (platArt && platArt.src !== art) platArt.src = art;
  };

  el.querySelectorAll("[data-padmode]").forEach((btn) => {
    btn.onclick = () => {
      el.querySelectorAll("[data-padmode]").forEach((x) => x.classList.remove("active"));
      btn.classList.add("active");
      d.padMode = btn.dataset.padmode;
      renderPads();
    };
  });

  el.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.onclick = () => {
      if (!d.track) return;
      const beats = Number(btn.dataset.jump);
      seek(pos() + beats * (60 / d.bpm));
    };
  });
  find("[data-loopexit]").onclick = exitLoop;

  find("[data-fx-wet]").oninput = (e) => {
    d.fxWetLevel = Number(e.target.value);
    updateFxRouting();
  };
  find("[data-fx-beat]").onchange = (e) => {
    d.fxBeatMult = Number(e.target.value);
    updateFxRouting();
  };

  d.load = (t) => {
    const keepPlay = S("keepPlayStatusOnLoadSong") && !!d.node;
    stop();
    d.track = t;
    selectedTrack = t;
    d.loopActive = false;
    d.loopBeats = 0;
    if (S("resetEqOnLoad")) {
      d.knobResetters.eq.forEach((fn) => fn(0));
      d.knobResetters.filter?.(0);
    }
    if (S("resetGainOnLoad")) {
      d.knobResetters.trim?.(0);
    }
    if (S("resetFXOnLoad")) {
      d.fxActive.clear();
      d.fxWetLevel = 0;
      updateFxRouting();
    }
    if (S("resetStemsOnLoad")) {
      d.stemsMuted.clear();
      applyStemFilters();
    }
    if (nativeAudio.enabled) nativeAudio.load(index, t.buffer);
    d.offset = 0;
    d.rate = 1;
    d.bpm = t.bpm || 128;
    find(".bpm-input").value = d.bpm.toFixed(1);
    const titleEl = find(".deck-title");
    titleEl.textContent = t.name;
    titleEl.title = t.name;
    find(".deck-artist").textContent = t.artist || "Local Audio";
    find("[data-src-tag]").textContent = t.youtubeId ? "YT" : t.imported ? "FILE" : "SYN";
    find("[data-key]").textContent = t.key || "—";
    find(".platter-artist").textContent = (t.artist || "LENLU").toUpperCase();
    find(".platter-track").textContent = t.name.toUpperCase();
    d.syncArtwork();

    if (t.youtubeId) {
      window.PhaseYouTubeBridge?.mountDeck?.(index, t);
    } else {
      window.PhaseYouTubeBridge?.clearDeckSlotUi?.(index);
    }

    if (S("autoHeadphones")) {
      const pflBtn = $(index === 0 ? "pflA" : "pflB");
      if (pflBtn) {
        d.pfl = true;
        pflBtn.setAttribute("aria-pressed", "true");
        if (nativeAudio.enabled) nativeAudio.command("pfl", index, 1);
      }
    }
    updateTelemetryLabels();
    renderPads();
    d.draw(true);
    render();
    if (keepPlay || t._autoPlayOnLoad) {
      t._autoPlayOnLoad = false;
      play(false);
    }
    pushRemoteState();
  };

  d.unload = () => {
    stop();
    d.track = null;
    window.PhaseYouTubeBridge?.clearDeckSlotUi(index);
    d.offset = 0;
    d.loopActive = false;
    d.loopBeats = 0;
    find(".deck-title").textContent = "Empty deck";
    find(".deck-artist").textContent = "—";
    find("[data-src-tag]").textContent = "—";
    find("[data-key]").textContent = "—";
    find(".bpm-input").value = "";
    find(".platter-artist").textContent = "PHASE";
    find(".platter-track").textContent = "READY";
    find(".deck-art-thumb").src = "/icon.png";
    find(".platter-art").src = "/icon.png";
    updateTelemetryLabels();
    renderPads();
    d.draw(true);
    render();
    pushRemoteState();
  };

  d.play = play;
  d.seek = seek;
  d.stop = stop;
  d.pos = pos;
  d.pads = renderPads;
  d.beginSlip = beginSlip;
  d.endSlip = endSlip;
  d.toggleLoop = toggleLoop;
  d.exitLoop = exitLoop;
  d.syncToOther = () => {
    const other = decks[index === 0 ? 1 : 0];
    if (!other || !d.track) return;
    d.bpm = other.bpm || d.bpm;
    anchorTransport();
    d.rate = d.track.bpm ? d.bpm / d.track.bpm : 1;
    if (d.node) d.node.playbackRate.setTargetAtTime(d.rate, ctx.currentTime, 0.02);
    find(".bpm-input").value = d.bpm.toFixed(1);
    updateFxRouting();
    status(`Deck ${letter} synced to ${d.bpm.toFixed(1)} BPM.`);
    pushRemoteState();
  };

  find("[data-sync]").onclick = d.syncToOther;
  find("[data-mt]").onclick = (e) => {
    d.masterTempo = !d.masterTempo;
    e.currentTarget.classList.toggle("on", d.masterTempo);
  };
  d.toggleSlip = () => {
    d.slipMode = !d.slipMode;
    find("[data-slip]")?.classList.toggle("on", d.slipMode);
    updateTelemetryLabels();
  };
  d.toggleVinyl = () => {
    d.vinylMode = !d.vinylMode;
    const btn = find("[data-vinyl]");
    if (btn) {
      btn.classList.toggle("on", d.vinylMode);
      btn.textContent = d.vinylMode ? "VNL" : "CDJ";
    }
    updateTelemetryLabels();
  };
  find("[data-slip]").onclick = d.toggleSlip;
  find("[data-vinyl]").onclick = d.toggleVinyl;

  function adjustPitch(delta) {
    if (!d.track) return;
    const baseBpm = d.track.bpm || 128;
    const res = PhaseCore.clampPitchBpm(d.bpm, baseBpm, delta, d.pitchRange);
    d.bpm = res.bpm;
    anchorTransport();
    d.rate = res.rate;
    if (d.node) d.node.playbackRate.setTargetAtTime(d.rate, ctx.currentTime, 0.02);
    find(".bpm-input").value = d.bpm.toFixed(1);
    updateFxRouting();
  }
  d.adjustPitch = adjustPitch;
  find("[data-pitch-down]").onclick = () => adjustPitch(-0.5);
  find("[data-pitch-up]").onclick = () => adjustPitch(0.5);

  const pitchRanges = [8, 16, 50];
  find("[data-pitchrange]").onclick = (e) => {
    const idx = (pitchRanges.indexOf(d.pitchRange) + 1) % pitchRanges.length;
    d.pitchRange = pitchRanges[idx];
    e.currentTarget.textContent = `±${d.pitchRange}%`;
  };

  find("[data-play]").onclick = () => {
    if (S("playMode") === "play-stutter" && d.node) {
      seek(d.track?.cues[0] ?? 0);
      return;
    }
    d.node ? stop() : play();
  };

  let cueHoldTimer = 0;
  const cueBtn = find("[data-start]");
  cueBtn.onpointerdown = () => {
    if (S("cueMode") === "cue-hold") {
      if (!d.node) play();
      cueHoldTimer = setTimeout(() => {
        cueHoldTimer = 0;
      }, 2000);
    }
  };
  cueBtn.onclick = () => {
    const mode = S("cueMode");
    if (mode === "cue-cup") {
      if (d.node) {
        stop();
        seek(d.track?.cues[0] ?? 0);
      } else {
        seek(d.track?.cues[0] ?? 0);
        play();
      }
      return;
    }
    if (mode === "cue-hold" && cueHoldTimer) {
      clearTimeout(cueHoldTimer);
      cueHoldTimer = 0;
      stop();
      seek(d.track?.cues[0] ?? 0);
      return;
    }
    stop();
    seek(d.track?.cues[0] ?? 0);
  };

  find(".bpm-input").onchange = (e) => {
    const n = Number(e.target.value);
    if (n >= 20 && n <= 400) {
      d.bpm = n;
      anchorTransport();
      d.rate = d.track?.bpm ? n / d.track.bpm : 1;
      if (d.node) d.node.playbackRate.setTargetAtTime(d.rate, ctx.currentTime, 0.02);
      e.target.value = n.toFixed(1);
      updateFxRouting();
    } else {
      e.target.value = d.bpm.toFixed(1);
    }
    pushRemoteState();
  };

  const progress = find(".deck-progress");
  progress.onpointerdown = (e) => {
    if (!d.track) return;
    progress.setPointerCapture(e.pointerId);
    const rect = progress.getBoundingClientRect();
    seek(((e.clientX - rect.left) / rect.width) * d.track.buffer.duration);
  };
  progress.onpointermove = (e) => {
    if (progress.hasPointerCapture(e.pointerId) && d.track) {
      const rect = progress.getBoundingClientRect();
      seek(((e.clientX - rect.left) / rect.width) * d.track.buffer.duration);
    }
  };

  const quantizeBtn = find("[data-quantize]");
  quantizeBtn.onclick = () => {
    d.quantize = !d.quantize;
    quantizeBtn.setAttribute("aria-pressed", String(d.quantize));
  };

  function cuePosition() {
    const position = pos();
    if (!d.quantize || !d.track) return position;
    const beat = 60 / d.bpm;
    return Math.min(
      Math.floor((d.track.buffer.duration - 0.00001) / beat) * beat,
      Math.round(position / beat) * beat
    );
  }

  let lastDrawKey = "";
  d.draw = (force) => {
    const p = pos();
    const duration = d.track?.videoDuration || d.track?.buffer.duration || 1;
    const ratio = d.track ? Math.max(0, Math.min(1, p / duration)) : 0;
    const key = Math.round(p * 10);
    if (!force && key === lastDrawKey) return;
    lastDrawKey = key;

    const pct = (ratio * 100).toFixed(2) + "%";
    find(".deck-progress-fill").style.width = pct;
    find(".deck-progress-head").style.left = pct;
    find("[data-time]").textContent = d.track ? formatTrackTime(p, duration) : "-00:00.0";
    find(".platter").style.setProperty("--rotation", p * 185 + "deg");

    if (specBars.length) {
      specBars.forEach((bar, idx) => {
        const h = d.node ? Math.round(3 + Math.abs(Math.sin(p * 8 + idx * 0.8)) * 9) : 3;
        bar.style.height = h + "px";
      });
    }
  };

  // Drag & Drop (internal library tracks, carousel covers, or external audio files) directly onto Deck
  el.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.classList.add("drag-over");
  });
  el.addEventListener("dragleave", (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove("drag-over");
  });
  el.addEventListener("drop", async (e) => {
    e.preventDefault();
    el.classList.remove("drag-over");
    const rawIdx = e.dataTransfer?.getData("text/phase-track");
    const idxNum = rawIdx !== "" && rawIdx != null ? Number(rawIdx) : window.__phaseDragTrackIndex;
    window.__phaseDragTrackIndex = -1;
    if (Number.isInteger(idxNum) && idxNum >= 0 && library[idxNum]) {
      d.load(library[idxNum]);
      status(`Loaded "${library[idxNum].name}" onto Deck ${letter}.`);
      return;
    }
    if (e.dataTransfer?.files?.length) {
      const added = await importAudioFiles(e.dataTransfer.files);
      if (added) d.load(added);
    }
  });

  renderPads();
  return d;
}

/* ── Library Table & Carousel Sync + Slider Options ── */
function updateCarouselBar() {
  const t = library[activeCarouselIndex % Math.max(1, library.length)];
  if (!t) return;
  if ($("carouselCoverThumb")) $("carouselCoverThumb").src = t.coverUrl || "/icon.png";
  if ($("carouselTitle")) {
    $("carouselTitle").textContent = t.name;
    $("carouselTitle").title = t.name;
  }
  if ($("carouselSub")) {
    $("carouselSub").textContent = `${t.artist || "Local Audio"} · ${(t.bpm || 128).toFixed(1)} BPM · ${t.key || "—"}`;
  }
}

function startCustomCarouselDrag(trackIdx, startEvent) {
  const track = library[trackIdx];
  if (!track) return;
  const ghost = $("dragGhost");
  if ($("dragGhostImg")) $("dragGhostImg").src = track.coverUrl || "/icon.png";
  if ($("dragGhostTitle")) $("dragGhostTitle").textContent = `${track.name} — Drop on Deck A or B`;
  ghost.hidden = false;
  ghost.style.left = startEvent.clientX + 12 + "px";
  ghost.style.top = startEvent.clientY - 18 + "px";

  const deckEls = Array.from(document.querySelectorAll(".deck, .wave-lane"));

  function move(ev) {
    ghost.style.left = ev.clientX + 12 + "px";
    ghost.style.top = ev.clientY - 18 + "px";
    deckEls.forEach((zone) => {
      const r = zone.getBoundingClientRect();
      const over = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      zone.classList.toggle("drag-over", over);
    });
  }

  function up(ev) {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    ghost.hidden = true;
    let targetDeckIdx = -1;
    deckEls.forEach((zone) => {
      zone.classList.remove("drag-over");
      const r = zone.getBoundingClientRect();
      if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
        targetDeckIdx = zone.dataset.deck === "b" ? 1 : 0;
      }
    });
    if (targetDeckIdx >= 0 && decks[targetDeckIdx]) {
      decks[targetDeckIdx].load(track);
      status(`Dragged "${track.name}" from song slider to Deck ${deckName(targetDeckIdx)}.`);
    }
  }

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function refreshCarousel() {
  $("coverCarouselStage").hidden = !library.length;
  if (!library.length) {
    $("carouselTitle").textContent = "Library empty";
    $("carouselSub").textContent = "Import a track to begin";
    $("carouselCoverThumb").src = "/icon.png";
  }
  if (window.DeckPro?.gallery && library.length) {
    DeckPro.gallery(
      library,
      (idx) => {
        activeCarouselIndex = idx % library.length;
        selectedTrack = library[activeCarouselIndex];
        updateCarouselBar();
        render();
      },
      (cardIdx, pointerEv) => {
        const idx = cardIdx % library.length;
        activeCarouselIndex = idx;
        updateCarouselBar();
        startCustomCarouselDrag(idx, pointerEv);
      },
      activeCarouselIndex
    );
    updateCarouselBar();
  }
}

$("carouselCoverThumb")?.addEventListener("dragstart", (e) => {
  const idx = activeCarouselIndex % Math.max(1, library.length);
  window.__phaseDragTrackIndex = idx;
  e.dataTransfer?.setData("text/phase-track", String(idx));
});

$("carouselLoadA").onclick = () => {
  const t = library[activeCarouselIndex % library.length];
  if (!t || !decks[0]) return;
  const opt = $("sliderTargetOpt")?.value || "choose";
  if (opt === "playB" && decks[1]) {
    t._autoPlayOnLoad = true;
    decks[1].load(t);
    return;
  }
  if (opt === "playA") t._autoPlayOnLoad = true;
  decks[0].load(t);
};

$("carouselLoadB").onclick = () => {
  const t = library[activeCarouselIndex % library.length];
  if (!t || !decks[1]) return;
  const opt = $("sliderTargetOpt")?.value || "choose";
  if (opt === "playB") t._autoPlayOnLoad = true;
  if (opt === "auto") {
    lastSmartDeckToggle = lastSmartDeckToggle === 0 ? 1 : 0;
    decks[lastSmartDeckToggle].load(t);
    return;
  }
  decks[1].load(t);
};

$("sliderTargetOpt")?.addEventListener("change", (e) => {
  const v = e.target.value;
  $("carouselLoadA").textContent = v === "playA" ? "▶ Deck A" : "Deck A";
  $("carouselLoadB").textContent = v === "playB" ? "▶ Deck B" : v === "auto" ? "Auto" : "Deck B";
});

const SORT_LABELS = { name: "TITLE", artist: "ARTIST", bpm: "BPM", key: "KEY" };
function updateSortHeaders() {
  document.querySelectorAll(".sort-btn").forEach((btn) => {
    const k = btn.dataset.sort;
    const active = sortKey === k;
    btn.classList.toggle("active", active);
    btn.textContent = SORT_LABELS[k] + (active ? (sortAsc ? " ▲" : " ▼") : "");
  });
}

document.querySelectorAll(".sort-btn").forEach((btn) => {
  btn.onclick = () => {
    const k = btn.dataset.sort;
    if (sortKey === k) sortAsc = !sortAsc;
    else {
      sortKey = k;
      sortAsc = true;
    }
    updateSortHeaders();
    render();
  };
});

function previewSelection(items) {
  const track = items.includes(selectedTrack) ? selectedTrack : items[0];
  const preview = $("libraryPreview");
  preview.hidden = !track;
  if (!track) return;
  preview.dataset.trackIndex = library.indexOf(track);
  $("previewTitle").textContent = track.name;
  $("previewArtist").textContent = track.artist;
  $("previewArt").src = track.coverUrl || "/icon.png";
  $("previewMetadata").textContent = [track.genre, Number(track.bpm || 128).toFixed(1)+" BPM",track.key].filter(Boolean).join("   ·   ");
  $("previewA").onclick = () => decks[0].load(track);
  $("previewB").onclick = () => decks[1].load(track);
  const canvas = $("previewWave");
  canvas.hidden = !!track.ytEmbedOnly;
  const g = canvas.getContext("2d");
  g.clearRect(0,0,canvas.width,canvas.height);
  const colors = getComputedStyle(document.querySelector(".phase"));
  const gradient = g.createLinearGradient(0,0,canvas.width,0);
  gradient.addColorStop(0,colors.getPropertyValue("--a").trim() || "#60deeb");
  gradient.addColorStop(1,colors.getPropertyValue("--b").trim() || "#ffac51");
  g.fillStyle = gradient;
  track.peaks.forEach((v,i) => {
    const h = Math.max(2,Math.min(98,v*100));
    g.fillRect(i*2,50-h/2,1.5,h);
  });
}

function render() {
  const container = $("tracks");
  container.replaceChildren();
  updateSortHeaders();
  const q = ($("search")?.value || "").toLowerCase();
  let items = library
    .filter((t) => !window.collectionFilter || window.collectionFilter(t))
    .filter((t) => !window.deckProFilter || window.deckProFilter(t))
    .filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        (t.artist || "").toLowerCase().includes(q) ||
        (t.key || "").toLowerCase().includes(q)
    );

  if (sortKey) {
    items = [...items].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      if (typeof av === "number" && typeof bv === "number") return sortAsc ? av - bv : bv - av;
      return sortAsc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
  }

  previewSelection(items);
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "tracks-empty";
    empty.innerHTML = `<span>No matching tracks found in Library.</span>`;
    if (q) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "import-btn";
      clearBtn.textContent = "Clear Search";
      clearBtn.onclick = () => {
        if ($("search")) $("search").value = "";
        render();
      };
      empty.append(clearBtn);
    }
    container.append(empty);
    return;
  }

  items.forEach((t) => {
    const libIdx = library.indexOf(t);
    const row = document.createElement("div");
    const active = selectedTrack === t || decks.some((d) => d.track === t);
    row.className = "row" + (active ? " active" : "");
    row.dataset.trackIndex = libIdx;
    row.draggable = true;
    row.title = `${t.name} — Drag onto Deck A or B`;

    row.addEventListener("dragstart", (e) => {
      window.__phaseDragTrackIndex = libIdx;
      e.dataTransfer?.setData("text/phase-track", String(libIdx));
    });

    const art = document.createElement("img");
    art.className = "t-art";
    art.src = t.coverUrl || "/icon.png";
    art.alt = "";

    const star = document.createElement("button");
    star.type = "button";
    star.className = "star-btn" + (t.fav ? " on" : "");
    star.textContent = t.fav ? "★" : "☆";
    star.title = "Toggle favorite";
    star.onclick = (e) => {
      e.stopPropagation();
      t.fav = !t.fav;
      render();
    };

    const title = document.createElement("span");
    title.className = "t-title";
    title.textContent = t.name;

    const artist = document.createElement("span");
    artist.className = "t-artist";
    artist.textContent = t.artist || "Local Audio";

    const bpm = document.createElement("span");
    bpm.className = "num";
    bpm.textContent = (t.bpm || 120).toFixed(1);

    const keyCol = document.createElement("span");
    keyCol.className = "num";
    keyCol.textContent = t.key || "—";

    const loads = document.createElement("div");
    loads.className = "loads";
    [0, 1].forEach((idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.load = String(idx);
      b.textContent = deckName(idx);
      b.title = "Move onto Deck " + deckName(idx);
      b.onclick = (e) => {
        e.stopPropagation();
        decks[idx].load(t);
      };
      loads.append(b);
    });

    row.onclick = () => {
      selectedTrack = t;
      activeCarouselIndex = Math.max(0, libIdx);
      refreshCarousel();
      render();
    };
    row.ondblclick = () => {
      const opt = $("sliderTargetOpt")?.value;
      const targetIdx = opt === "playB" ? 1 : opt === "auto" ? (lastSmartDeckToggle = lastSmartDeckToggle === 0 ? 1 : 0) : 0;
      decks[targetIdx].load(t);
    };

    row.append(art, star, title, artist, bpm, keyCol, loads);
    container.append(row);
  });
}

/* Crossfader Curve & Hamster Support */
let currentCrossValue = 0.5;
function crossfade(v) {
  const res = PhaseCore.computeCrossfaderGains(v, {
    disable: !!S("crossfaderDisable"),
    hamster: !!S("crossfaderHamster"),
    curve: S("crossfaderCurve") || "equal-power",
  });
  currentCrossValue = res.value;
  if (nativeAudio.enabled) nativeAudio.command("cross", 0, res.effectivePosition);
  if (decks[0]) {
    decks[0].crossGain = res.gainA;
    decks[0].side.gain.setTargetAtTime(res.gainA, ctx.currentTime, 0.01);
  }
  if (decks[1]) {
    decks[1].crossGain = res.gainB;
    decks[1].side.gain.setTargetAtTime(res.gainB, ctx.currentTime, 0.01);
  }
  syncYouTubeMixVolumes();
}

function cross() {
  crossfade((Number($("xf")?.value || 0) + 1) / 2);
}

async function importAudioFiles(fileList) {
  if (!await StudioDialogs.permit("files")) return;
  const finishLoading = StudioDialogs.loading();
  const failed = [];
  let firstAdded = null;
  let firstNewIdx = -1;
  for (const f of fileList) {
    try {
      const base = f.name.replace(/\.[^.]+$/, "");
      const parts = base.split(" - ");
      const artist = parts.length > 1 ? parts[0].trim() : "Local Audio";
      const name = parts.length > 1 ? parts.slice(1).join(" - ").trim() : base;
      const buffer = await ctx.decodeAudioData(await f.arrayBuffer());
      const bpm = analyzeBpmFromBuffer(buffer);
      const track = {
        name,
        artist,
        genre: "House",
        imported: true,
        mediaId: await StudioMedia.remember(f),
        bpm,
        key: estimateKey(name),
        buffer,
      };
      add(track);
      if (!firstAdded) {
        firstAdded = track;
        firstNewIdx = library.length - 1;
      }
    } catch {
      failed.push(f.name);
    }
  }
  finishLoading();
  if (firstNewIdx >= 0) {
    activeCarouselIndex = firstNewIdx;
    selectedTrack = library[firstNewIdx];
    refreshCarousel();
    render();
    pushRemoteState();
  }
  status(failed.length ? "Could not decode " + failed.join(", ") : "Imported tracks analyzed & added to carousel.");
  return firstAdded;
}

decks.push(createDeck(0), createDeck(1));

add(demo({ name: "Night Transit", artist: "Mira Vale", genre: "House", bpm: 128, key: "F#m", root: 55, seconds: 232.7 }));
add(demo({ name: "Soft Circuit", artist: "Kiloform", genre: "Techno", bpm: 128, key: "Am", root: 65.406, seconds: 258.9 }));
add(demo({ name: "Static Garden", artist: "Vennor", genre: "Techno", bpm: 128, key: "Em", root: 82.407, seconds: 214.0 }));
add(demo({ name: "River Phase", artist: "Ari Kato", genre: "House", bpm: 128, key: "Dm", root: 73.416, seconds: 242.0 }));

decks[0].load(library[0]);
decks[1].load(library[1]);
crossfade(0.5);
render();

$("search")?.addEventListener("input", render);
$("import").onclick = () => $("files").click();
$("files").onchange = async (e) => {
  await importAudioFiles(e.target.files);
  e.target.value = "";
};

// Drag & Drop files onto Library or Carousel
document.querySelectorAll(".browser-panel, .carousel-panel").forEach((zone) => {
  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("drag-over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
  zone.addEventListener("drop", async (e) => {
    e.preventDefault();
    zone.classList.remove("drag-over");
    if (e.dataTransfer?.files?.length) await importAudioFiles(e.dataTransfer.files);
  });
});

function setMasterVolume(rawValue, skipRemotePush = false) {
  const vol = PhaseCore.clampMasterVolume(rawValue);
  if ($("master")) {
    $("master").value = String(vol.toFixed(2));
    $("master").title = `Master Volume: ${Math.round(vol * 100)}% (${PhaseCore.masterGainToDbText(vol)})`;
  }
  if ($("masterVolVal")) {
    $("masterVolVal").textContent = `${Math.round(vol * 100)}%`;
  }
  if (nativeAudio.enabled) nativeAudio.command("master", 0, vol);
  masterGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.01);
  syncYouTubeMixVolumes();
  if (!skipRemotePush) pushRemoteState();
}

$("master").oninput = (e) => setMasterVolume(e.target.value);
$("masterVolReset")?.addEventListener("click", () => setMasterVolume(0.85));
$("masterVolReset")?.addEventListener("dblclick", () => setMasterVolume(0.85));
setMasterVolume(0.85, true);

/* ── Mic / Talkover Engine (auto-ducks music -8 dB) ── */
let micStream = null;
let micSource = null;
let micGain = null;
$("micBtn").onclick = async () => {
  const on = $("micBtn").getAttribute("aria-pressed") !== "true";
  if (on) {
    try {
      if (!await StudioDialogs.permit("mic")) return;
      await ctx.resume();
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micSource = ctx.createMediaStreamSource(micStream);
      micGain = ctx.createGain();
      micGain.gain.value = 0.9;
      micSource.connect(micGain);
      micGain.connect(masterGain);
      masterDuckGain.gain.setTargetAtTime(0.4, ctx.currentTime, 0.08);
      $("micBtn").setAttribute("aria-pressed", "true");
      status("Mic Talkover active (music ducked).");
    } catch (err) {
      localStorage.setItem("studio.permission.mic", "deny");
      status("Microphone input is unavailable.", true);
    }
  } else {
    micStream?.getTracks().forEach((tr) => tr.stop());
    micSource?.disconnect();
    micGain?.disconnect();
    masterDuckGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.12);
    $("micBtn").setAttribute("aria-pressed", "false");
    status("Mic Talkover off.");
  }
};

/* ── Automix Engine ── */
let automixTimer = null, autoIndex = 0, transition = null, libraryCursor = 0;
function nextLibraryTrack() {
  for (let i = 0; i < library.length; i++) {
    const track = library[libraryCursor++ % library.length];
    if (!decks.some(d => d.track === track)) return track;
  }
}
function autoCross(value) {
  const position = S("crossfaderHamster") ? 1 - value : value;
  crossfade(position);
  if (window.phaseCrossFader) {
    window.phaseCrossFader.value = position;
    window.phaseCrossFader.render();
  }
}
function endAuto() {
  clearInterval(automixTimer);
  automixTimer = transition = null;
  $("automixBtn").setAttribute("aria-pressed", "false");
}
function prepareNext(next) {
  if (!next.track) {
    const track = nextLibraryTrack();
    if (!track) return false;
    next.load(track);
  }
  if (!next.node) {
    if (S("autoMixBeatMatchOnFade") && !next.track.youtubeId) next.syncToOther();
    next.play();
  }
  return !!next.node;
}
function handoff() {
  const old = decks[autoIndex], next = decks[1-autoIndex];
  if (!prepareNext(next)) { endAuto(); return; }
  autoIndex = 1-autoIndex;
  autoCross(autoIndex);
  transition = null;
  old.stop();
  const fresh = nextLibraryTrack();
  if (fresh) old.load(fresh);
  else if (old.track) old.seek(0);
}
document.addEventListener("deckended", e => {
  if (automixTimer && e.detail === decks[autoIndex]) handoff();
});
function autoTick() {
  const active = decks[autoIndex], next = decks[1-autoIndex];
  if (!active.node || active.loopActive || active.track.live) return;
  if (active.track.ytEmbedOnly && !active.track.videoDuration) return;
  const remaining = ((active.track.videoDuration || active.track.buffer.duration) - active.pos()) / active.rate;
  if (!transition) {
    const duration = Math.min(Number(S("fadeLength")) || 7.5, active.track.buffer.duration / active.rate / 2,
      (next.track?.buffer.duration || Infinity) / 2);
    if (remaining > duration || !prepareNext(next)) return;
    transition = {duration: Math.max(remaining, .001)};
  }
  if (!next.node) { transition = null; autoCross(autoIndex); return; }
  const t = Math.min(1, Math.max(0, 1 - remaining / transition.duration));
  autoCross(autoIndex ? 1-t : t);
}
$("automixBtn").onclick = () => {
  if (automixTimer) { endAuto(); return; }
  autoIndex = decks[1].node && !decks[0].node ? 1 : 0;
  const active = decks[autoIndex];
  if (!active.track) {
    const first = nextLibraryTrack();
    if (first) active.load(first);
    else if (decks[1].track) autoIndex = 1;
    else return status("Add tracks to start Auto.");
  }
  autoCross(autoIndex);
  if (!decks[autoIndex].node) decks[autoIndex].play();
  $("automixBtn").setAttribute("aria-pressed", "true");
  automixTimer = setInterval(autoTick, 50);
};

/* ── Mix Recording & Header Timer ── */
let recorder;
let recSeconds = 0;
let recInterval = null;
function formatClock(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

$("rec").onclick = async () => {
  try {
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    await ctx.resume();
    const chunks = [];
    recorder = new MediaRecorder(capture.stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(recInterval);
      recInterval = null;
      $("rec").classList.remove("recording");
      $("rec").setAttribute("aria-pressed", "false");
      const type = recorder.mimeType;
      const blob = new Blob(chunks, { type });
      const ext = S("recordFormat") || (type.includes("mp4") ? "mp4" : "webm");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (S("recordFile") || "Phase Mix") + "." + ext;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    recorder.start();
    recSeconds = 0;
    $("recTimer").textContent = "00:00:00";
    $("rec").classList.add("recording");
    $("rec").setAttribute("aria-pressed", "true");
    recInterval = setInterval(() => {
      recSeconds += 1;
      $("recTimer").textContent = formatClock(recSeconds);
    }, 1000);
  } catch (e) {
    status("Recording unavailable: " + e.message);
  }
};

/* ── Network Remote Sync Bridge ── */
function pushRemoteState() {
  try {
    fetch("/api/remote/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        masterMuted,
        masterVolume: PhaseCore.clampMasterVolume($("master")?.value),
        crossfader: currentCrossValue,
        decks: decks.map((d) => ({
          name: d.track?.name || "Empty",
          artist: d.track?.artist || "—",
          bpm: d.bpm,
          key: d.track?.key || "—",
          playing: !!d.node,
        })),
        tracks: library.map((t) => ({ name: t.name, artist: t.artist || "Local", bpm: t.bpm, key: t.key || "—" })),
      }),
    }).catch(() => {});
  } catch {}
}

function handleRemoteCommand(cmd) {
  if (!cmd || !cmd.action) return;
  const deck = decks[cmd.deck || 0];
  if (cmd.action === "instantMute") instantMute();
  else if (cmd.action === "fadeOutMute") fadeOutMute();
  else if (cmd.action === "fadeInUnmute") fadeInUnmute();
  else if (cmd.action === "instantUnmute") instantUnmute();
  else if (cmd.action === "masterVolume") setMasterVolume(Number(cmd.value), true);
  else if (cmd.action === "crossfader") {
    crossfade(Number(cmd.value));
    if (window.phaseCrossFader) {
      window.phaseCrossFader.value = Number(cmd.value);
      window.phaseCrossFader.render();
    }
  } else if (cmd.action === "play" && deck) deck.node ? deck.stop() : deck.play();
  else if (cmd.action === "cue" && deck) {
    deck.stop();
    deck.seek(deck.track?.cues[0] ?? 0);
  } else if (cmd.action === "sync" && deck) deck.syncToOther();
  else if (cmd.action === "load" && deck && library[cmd.index]) deck.load(library[cmd.index]);
  else if (cmd.action === "hotcue" && deck && deck.track) {
    const p = deck.track.cues[cmd.pad];
    if (p == null) deck.track.cues[cmd.pad] = deck.pos();
    else deck.seek(p);
    decks.forEach((x) => x.pads());
  }
}

try {
  const remoteEv = new EventSource("/api/remote/events?role=console");
  remoteEv.onmessage = (e) => {
    try {
      handleRemoteCommand(JSON.parse(e.data));
    } catch {}
  };
  remoteEv.onopen = () => {
    if ($("remoteBridgeStatus")) $("remoteBridgeStatus").textContent = "Live Bridge Active (/api/remote/events)";
  };
} catch {}
setTimeout(pushRemoteState, 300);
