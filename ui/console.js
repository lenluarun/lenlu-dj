"use strict";
const widgets = [];
const waveFont = getComputedStyle(document.documentElement).getPropertyValue("--font-ui");
const METER_SEGS = 14;

function buildMeterCol(id) {
  const col = $(id);
  const segs = [];
  for (let i = METER_SEGS - 1; i >= 0; i--) {
    const seg = document.createElement("span");
    const zone = i >= 12 ? "red" : i >= 8 ? "amber" : "green";
    seg.className = "meter-seg " + zone;
    col.append(seg);
    segs.push(seg);
  }
  return segs.reverse();
}

const meterLSegs = buildMeterCol("meterL");
const meterRSegs = buildMeterCol("meterR");

function buildWidget(d, i) {
  const platter = d.el.querySelector(".platter");
  let startX = 0;
  let originPos = 0;

  platter.onpointerdown = (e) => {
    platter.setPointerCapture(e.pointerId);
    startX = e.clientX;
    originPos = d.pos();
    if (d.slipMode) d.beginSlip();
  };
  platter.onpointermove = (e) => {
    if (platter.hasPointerCapture(e.pointerId) && d.track) {
      const sens = d.vinylMode ? Number(S("jogSensitivityScratch") || 1) : Number(S("jogSensitivityBend") || 1) * 0.4;
      d.seek(originPos + ((e.clientX - startX) / 65) * sens);
    }
  };
  const endScratch = () => {
    if (d.slipMode) d.endSlip();
  };
  platter.onpointerup = endScratch;
  platter.onpointercancel = endScratch;
  platter.onkeydown = (e) => {
    if (d.track && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      d.seek(d.pos() + (e.key === "ArrowLeft" ? -0.25 : 0.25));
    }
  };

  const lane = document.createElement("div");
  lane.className = "wave-lane";
  lane.dataset.deck = deckName(i).toLowerCase();

  const hud = document.createElement("div");
  hud.className = "lane-hud";

  const badge = document.createElement("span");
  badge.className = "lane-badge";
  badge.textContent = deckName(i);

  const dotsWrap = document.createElement("div");
  dotsWrap.className = "beat-dots";
  const beatDots = [];
  for (let k = 0; k < 4; k++) {
    const dot = document.createElement("span");
    dotsWrap.append(dot);
    beatDots.push(dot);
  }
  hud.append(badge, dotsWrap);

  const wave = document.createElement("canvas");
  wave.width = 1672;
  wave.height = 74;
  lane.append(hud, wave);
  $("overview").append(lane);

  let laneStart = 0;
  let laneOrigin = 0;
  lane.onpointerdown = (e) => {
    if (!d.track) return;
    lane.setPointerCapture(e.pointerId);
    laneStart = e.clientX;
    laneOrigin = d.pos();
  };
  lane.onpointermove = (e) => {
    if (lane.hasPointerCapture(e.pointerId) && d.track) {
      const span = Math.max(2, Number(S("rhythmZoom") || 8));
      const pxPerSec = wave.clientWidth / span;
      d.seek(laneOrigin - (e.clientX - laneStart) / Math.max(20, pxPerSec));
    }
  };

  lane.addEventListener("dragover", (e) => {
    e.preventDefault();
    lane.classList.add("drag-over");
  });
  lane.addEventListener("dragleave", () => lane.classList.remove("drag-over"));
  lane.addEventListener("drop", async (e) => {
    e.preventDefault();
    lane.classList.remove("drag-over");
    const rawIdx = e.dataTransfer?.getData("text/phase-track");
    const idxNum = rawIdx !== "" && rawIdx != null ? Number(rawIdx) : window.__phaseDragTrackIndex;
    window.__phaseDragTrackIndex = -1;
    if (Number.isInteger(idxNum) && idxNum >= 0 && library[idxNum]) {
      d.load(library[idxNum]);
      return;
    }
    if (e.dataTransfer?.files?.length && typeof importAudioFiles === "function") {
      const added = await importAudioFiles(e.dataTransfer.files);
      if (added) d.load(added);
    }
  });

  return {
    platter,
    wave,
    beatDots,
    tiles: new Map(),
    bytes: new Uint8Array(256),
  };
}

decks.forEach((d, i) => widgets.push(buildWidget(d, i)));

function waveTile(widget, deck, second, color, waveType, centered) {
  const key = `${second}_${waveType}_${centered ? "c" : "b"}`;
  const tiles = widget.tiles;
  if (tiles.has(key)) return tiles.get(key);
  const tile = document.createElement("canvas");
  const w = 209;
  const h = 74;
  tile.width = w;
  tile.height = h;
  const g = tile.getContext("2d");
  const buffer = deck.track.buffer;
  const data = buffer.getChannelData(0);
  const rate = buffer.sampleRate;

  for (let x = 0; x < w; x += 2) {
    const start = Math.floor((second + x / w) * rate);
    if (start < 0 || start >= data.length) continue;
    let peak = 0;
    let prev = data[start];
    let crossings = 0;
    const end = Math.min(data.length, start + rate / 90);
    for (let j = start; j < end; j += 4) {
      const v = data[j];
      peak = Math.max(peak, Math.abs(v));
      if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) crossings++;
      prev = v;
    }

    if (waveType === "Monochrome") {
      g.fillStyle = "#d1d5db";
    } else if (waveType === "Blue/Orange") {
      g.fillStyle = crossings < 10 ? "#fa9a39" : "#25e5fe";
    } else if (waveType === "3-Band") {
      if (crossings < 6) g.fillStyle = "#ef4444";
      else if (crossings < 18) g.fillStyle = "#f59e0b";
      else g.fillStyle = "#38bdf8";
    } else if (waveType === "RGB Spectrum") {
      if (crossings < 6) g.fillStyle = "#fa9a39";
      else if (crossings < 18) g.fillStyle = "#34d399";
      else g.fillStyle = color;
    } else {
      g.fillStyle = color;
    }

    const barH = Math.max(2, peak * (h - 8));
    if (centered) {
      g.fillRect(x, h / 2 - barH / 2, 1.6, barH);
    } else {
      g.fillRect(x, h - barH - 2, 1.6, barH);
    }
  }
  if (tiles.size >= 24) tiles.delete(tiles.keys().next().value);
  tiles.set(key, tile);
  return tile;
}

function paintMeter(segs, level) {
  if (S("vuMeter") === false) {
    segs.forEach((seg) => seg.classList.remove("on"));
    return;
  }
  const lit = Math.round(Math.max(0, Math.min(1, level * 1.45)) * METER_SEGS);
  segs.forEach((seg, idx) => seg.classList.toggle("on", idx < lit));
}

function update() {
  if (document.hidden) return;
  const peaksOut = [0, 0];
  const colored = S("coloredWaveforms") !== false;
  const waveType = colored ? (S("skinWaveformType") || "RGB Spectrum") : "Flat";
  const centered = S("waveformCenter") !== false;
  const overviewEl = $("overview");
  if (overviewEl) {
    const ovType = S("skinOverviewType") || "Stacked Dual";
    overviewEl.classList.toggle("side-by-side", ovType === "Side-by-Side");
    overviewEl.classList.toggle("no-playhead-shadow", S("skinPlayheadShadow") === false);
  }

  decks.forEach((d, i) => {
    const w = widgets[i];
    if (!w) return;
    d.draw();

    const pos = d.pos();
    const beatIdx = Math.floor((pos * d.bpm) / 60) % 4;
    w.beatDots.forEach((dot, idx) => dot.classList.toggle("on", !!d.node && idx === beatIdx));

    d.meter.getByteTimeDomainData(w.bytes);
    let peak = 0;
    for (const b of w.bytes) peak = Math.max(peak, Math.abs(b - 128) / 128);
    peaksOut[i] = d.node ? Math.max(0.08, peak) : peak;

    const span = Math.max(2, Number(S("rhythmZoom") || 8));
    const halfSpan = span / 2;
    if (w.track !== d.track) {
      w.tiles.clear();
      w.track = d.track;
      w.lastPos = undefined;
    }
    if (!d.node && !w.running && w.lastPos === pos && w.bpm === d.bpm && w.span === span && w.loopActive === d.loopActive && w.waveType === waveType && w.centered === centered) return;
    w.running = !!d.node;
    w.lastPos = pos;
    w.bpm = d.bpm;
    w.span = span;
    w.loopActive = d.loopActive;
    w.waveType = waveType;
    w.centered = centered;

    const g = w.wave.getContext("2d");
    const width = w.wave.width;
    const height = w.wave.height;
    g.clearRect(0, 0, width, height);

    if (centered) {
      g.fillStyle = "rgba(255,255,255,0.1)";
      g.fillRect(0, height / 2, width, 1);
    }

    if (!d.track) return;
    const pxPerSec = width / span;
    const left = pos - halfSpan;

    if (d.loopActive && d.loopEnd > d.loopStart) {
      const lx0 = (d.loopStart - left) * pxPerSec;
      const lx1 = (d.loopEnd - left) * pxPerSec;
      g.fillStyle = i === 0 ? "rgba(37,229,254,0.18)" : "rgba(250,154,57,0.18)";
      g.fillRect(lx0, 0, Math.max(2, lx1 - lx0), height);
    }

    for (
      let second = Math.max(0, Math.floor(left));
      second < Math.min(pos + halfSpan, d.track.buffer.duration);
      second++
    ) {
      g.drawImage(
        waveTile(w, d, second, deckColor(i), waveType, centered),
        Math.round((second - left) * pxPerSec),
        0,
        Math.ceil(pxPerSec),
        height
      );
    }

    // Hot Cue Flag Markers on Waveform
    (d.track.cues || []).forEach((cueSec, idx) => {
      if (cueSec == null || cueSec < left || cueSec > pos + halfSpan) return;
      const cx = Math.round((cueSec - left) * pxPerSec);
      g.fillStyle = deckColor(i);
      g.fillRect(cx, 0, 2, height);
      g.fillRect(cx, 0, 12, 12);
      g.fillStyle = "#090a0b";
      g.font = `bold 12px ${waveFont}`;
      g.fillText(String(idx + 1), cx + 3, 9);
    });

    if (S("showGridLines") !== false) {
      g.fillStyle = "rgba(255,255,255,0.14)";
      for (
        let beat = Math.ceil((left * d.bpm) / 60);
        (beat * 60) / d.bpm <= pos + halfSpan;
        beat++
      ) {
        const bx = Math.round((((beat * 60) / d.bpm - left) * width) / span);
        g.fillRect(bx, 0, beat % 4 === 0 ? 1.5 : 1, height);
      }
    }
  });

  const masterScale = masterMuted ? 0 : masterRampFactor * Number($("master")?.value ?? 0.85);
  const stereo = Math.max(peaksOut[0], peaksOut[1]);
  paintMeter(meterLSegs, masterScale * Math.min(1, peaksOut[0] * 0.7 + stereo * 0.45));
  paintMeter(meterRSegs, masterScale * Math.min(1, peaksOut[1] * 0.7 + stereo * 0.45));
}

let lastFrameTs = 0;
function loop(ts) {
  if (!document.hidden && ts - lastFrameTs >= 32) {
    lastFrameTs = ts;
    update();
  }
  requestAnimationFrame(loop);
}
update();
requestAnimationFrame(loop);
