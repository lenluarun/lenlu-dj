"use strict";
const part = (host, key, css) => DeckPro.part(host, key, css);
const phaseRoot = document.querySelector(".phase");

/* Text controls retain native editing and selection. */
function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}
["copy", "cut", "selectstart"].forEach((evName) => {
  document.addEventListener(evName, (e) => {
    if ((evName === "copy" || evName === "selectstart") && e.target?.closest?.("#manualBody")) return;
    if (!isEditableTarget(e.target)) e.preventDefault();
  });
});

/* ── 1. Multi-Page Workspace Shuttle (Decks | Library | YouTube | EQ | FX | Layout | Manual) ── */
const WORKSPACE_PAGES = ["Decks", "Library", "YouTube", "EQ", "FX", "Layout", "Manual"];
let activeWorkspacePage = "Decks";

function switchWorkspacePage(label) {
  activeWorkspacePage = WORKSPACE_PAGES.includes(label) ? label : "Decks";
  const isBrowse = activeWorkspacePage === "Library";
  const isPerform = activeWorkspacePage === "Decks" || isBrowse;
  const isSub = !isPerform;

  phaseRoot.dataset.page = activeWorkspacePage;
  phaseRoot.classList.toggle("is-browse", isBrowse);
  phaseRoot.classList.toggle("is-subpage", isSub);

  $("overview").hidden = isSub;
  $("desk").hidden = isSub;
  $("librarySection").hidden = isSub;
  $("youtubePage").hidden = activeWorkspacePage !== "YouTube";
  if ($("eqPage")) $("eqPage").hidden = activeWorkspacePage !== "EQ";
  $("fxStudioPage").hidden = activeWorkspacePage !== "FX";
  $("layoutPage").hidden = activeWorkspacePage !== "Layout";
  $("manualPage").hidden = activeWorkspacePage !== "Manual";

  if (isBrowse) { render(); $("search")?.focus(); }
  if (activeWorkspacePage === "EQ") syncEqPageUi();
  if (activeWorkspacePage === "FX") syncFxStudioStems();
  if (activeWorkspacePage === "YouTube") window.PhaseYouTubeBridge?.syncPlayState?.();
  if (activeWorkspacePage === "Manual") window.PhaseManual?.render?.($("manualSearch")?.value || "");
  DeckPro.nav(WORKSPACE_PAGES, (_, nextLabel) => switchWorkspacePage(nextLabel), WORKSPACE_PAGES.indexOf(activeWorkspacePage));
}

DeckPro.toolbar();
decks.forEach((d,i) => {
  const host=document.createElement("div");
  document.querySelector('[data-xy-deck="'+i+'"] .xy-surface').after(host);
  DeckPro.effects(host,d);
});
DeckPro.nav(WORKSPACE_PAGES, (_, label) => switchWorkspacePage(label), 0);

$("ytQuickOpen").onclick = () => {
  switchWorkspacePage("YouTube");
  $("ytSearchInput")?.focus();
};

$("manualSearch")?.addEventListener("input", (e) => {
  window.PhaseManual?.render?.(e.target.value);
});
document.querySelectorAll("[data-manual-jump]").forEach((btn) => {
  btn.onclick = () => window.PhaseManual?.jumpToChapter?.(btn.dataset.manualJump);
});

/* ── 2. Quantize Checkboxes (pharmacist-sabot scoped inside Shadow DOM) ── */
const QUANTIZE_CSS = `
.glitch-checkbox-wrapper{padding:0;background:none;gap:0;--text-color:#f2f2f2;--font-family:var(--font-ui);}
.glitch-checkbox-container{gap:6px;padding:0;cursor:pointer;}
.checkbox-box{width:15px;height:15px;border-radius:4px;border:1.5px solid var(--primary-color);background:#0f1011;clip-path:none;}
.glitch-checkbox-container input:checked+.checkbox-box{background:var(--primary-color);}
.checkbox-mark{width:8px;height:4px;background:transparent;clip-path:none;border-left:2px solid #090a0b;border-bottom:2px solid #090a0b;transform:translate(-50%,-62%) rotate(-45deg) scale(0);animation:none!important;}
.glitch-checkbox-container input:checked+.checkbox-box .checkbox-mark{transform:translate(-50%,-62%) rotate(-45deg) scale(1);opacity:1;animation:none!important;}
.checkbox-label{font-size:10.5px;font-weight:700;letter-spacing:0.05em;color:#f2f2f2;}
.glitch-checkbox-container input:checked~.checkbox-label{color:#f2f2f2;text-shadow:none;}
.glitch-checkbox-container:hover .checkbox-box{box-shadow:0 0 8px var(--primary-color);}
.glitch-checkbox-container:hover .checkbox-label::before,.glitch-checkbox-container:hover .checkbox-label::after{display:none!important;}
`;

decks.forEach((d, i) => {
  const row = d.el.querySelector(".quantize-row");
  const nativeBtn = d.el.querySelector("[data-quantize]");
  const host = document.createElement("span");
  row.append(host);
  const accent = i === 0 ? "#25e5fe" : "#fa9a39";
  const shadow = part(
    host,
    "pharmacist-sabot",
    QUANTIZE_CSS + `\n.glitch-checkbox-wrapper{--primary-color:${accent};--secondary-color:${accent}}`
  );
  const labels = shadow.querySelectorAll("label");
  labels[1]?.remove();
  labels[2]?.remove();
  const caption = labels[0].querySelector(".checkbox-label");
  caption.dataset.text = caption.textContent = "QNT";
  const check = labels[0].querySelector("input");
  check.checked = d.quantize;
  check.onchange = () => nativeBtn.click();
});

/* ── 3. Mixer Rotary Knobs (HI/MID/LOW EQ + Gain + Filter + PFL) ── */
function createRotaryKnob({ ariaLabel, min = -24, max = 12, initial = 0, mini = false, unit = "dB", onChange }) {
  const knob = document.createElement("div");
  knob.className = "knob" + (mini ? " mini" : "");
  knob.tabIndex = 0;
  knob.setAttribute("role", "slider");
  knob.setAttribute("aria-label", ariaLabel);
  knob.setAttribute("aria-valuemax", String(max));
  knob.setAttribute("aria-valuemin", String(min));

  let val = initial;
  function setVal(next) {
    val = Math.max(min, Math.min(max, next));
    onChange(val);
    const norm = (val - min) / (max - min);
    knob.style.setProperty("--angle", -140 + norm * 280 + "deg");
    knob.setAttribute("aria-valuenow", String(Math.round(val * 10) / 10));
    knob.title = `${ariaLabel}: ${val > 0 && unit === "dB" ? "+" : ""}${val.toFixed(1)}${unit} (double-click to reset)`;
  }

  let startY = 0;
  let startVal = 0;
  knob.onpointerdown = (e) => {
    knob.setPointerCapture(e.pointerId);
    startY = e.clientY;
    startVal = val;
  };
  knob.onpointermove = (e) => {
    if (knob.hasPointerCapture(e.pointerId)) {
      const sensitivity = (max - min) / 140;
      setVal(startVal + (startY - e.clientY) * sensitivity);
    }
  };
  knob.ondblclick = () => setVal(initial);
  knob.onkeydown = (e) => {
    const step = (max - min) / (e.shiftKey ? 10 : 24);
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      setVal(val + step);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      setVal(val - step);
    } else if (e.key === "Home") setVal(min);
    else if (e.key === "End") setVal(max);
  };

  knob._setVal = setVal;
  setVal(initial);
  return knob;
}

const BANDS = [
  { label: "HI", bandIndex: 2 },
  { label: "MID", bandIndex: 1 },
  { label: "LOW", bandIndex: 0 },
];
BANDS.forEach(({ label, bandIndex }) => {
  [0, 1].forEach((deckIdx) => {
    const row = document.createElement("div");
    row.className = "eq-row";
    const lbl = document.createElement("span");
    lbl.className = "eq-label";
    lbl.textContent = label;
    const knob = createRotaryKnob({
      ariaLabel: `Deck ${deckName(deckIdx)} ${label}`,
      min: -24,
      max: 12,
      initial: 0,
      onChange: (db) => decks[deckIdx].setEq(bandIndex, db),
    });
    decks[deckIdx].knobResetters.eq.push(knob._setVal);
    row.append(lbl, knob);
    $(deckIdx === 0 ? "eqColA" : "eqColB").append(row);
  });
});

[0, 1].forEach((deckIdx) => {
  const host = $(deckIdx === 0 ? "chToolsA" : "chToolsB");
  const gainWrap = document.createElement("span");
  gainWrap.className = "mini-knob-pair";
  gainWrap.innerHTML = "<span>G</span>";
  const gainKnob = createRotaryKnob({
    ariaLabel: `Deck ${deckName(deckIdx)} Gain`,
    min: -12,
    max: 12,
    initial: 0,
    mini: true,
    onChange: (db) => decks[deckIdx].setTrimGain(db),
  });
  decks[deckIdx].knobResetters.trim = gainKnob._setVal;
  gainWrap.append(gainKnob);

  const fltWrap = document.createElement("span");
  fltWrap.className = "mini-knob-pair";
  fltWrap.innerHTML = "<span>F</span>";
  const fltKnob = createRotaryKnob({
    ariaLabel: `Deck ${deckName(deckIdx)} Filter`,
    min: -1,
    max: 1,
    initial: 0,
    mini: true,
    unit: "",
    onChange: (norm) => decks[deckIdx].setFilter(norm),
  });
  decks[deckIdx].knobResetters.filter = fltKnob._setVal;
  fltWrap.append(fltKnob);
  host.append(gainWrap, fltWrap);

  const pflBtn = $(deckIdx === 0 ? "pflA" : "pflB");
  pflBtn.onclick = () => {
    decks[deckIdx].pfl = !decks[deckIdx].pfl;
    pflBtn.setAttribute("aria-pressed", String(decks[deckIdx].pfl));
    if (nativeAudio.enabled) nativeAudio.command("pfl", deckIdx, decks[deckIdx].pfl ? 1 : 0);
  };
});

/* ── 4. DJFader Vertical Channel Faders & Horizontal Crossfader ── */
const channelFaders = ["faderA", "faderB"].map((id, i) => DeckPro.djFader($(id), v => decks[i].setLevel(v)));
window.phaseCrossFader = DeckPro.djFader($("crossfader"), crossfade);
crossfade(window.phaseCrossFader.value);

/* ── 4b. User-Editable Keyboard DJ Shortcuts (Strictly Unique, No Duplicate/Repeated Keys) ── */
const KEYMAP_STORAGE_KEY = "phase_custom_keymap_v1";
const KEY_ACTIONS = [
  { id: "deckAPlay", group: "Deck A", label: "Play", def: "q", run: () => (decks[0].node ? decks[0].stop() : decks[0].play()) },
  { id: "deckACue", group: "Deck A", label: "Cue", def: "w", run: () => { decks[0].stop(); decks[0].seek(decks[0].track?.cues[0] ?? 0); } },
  { id: "deckASync", group: "Deck A", label: "Sync", def: "e", run: () => decks[0].syncToOther() },
  { id: "deckASlip", group: "Deck A", label: "Slip", def: "r", run: () => decks[0].toggleSlip() },
  { id: "deckAVinyl", group: "Deck A", label: "Vinyl / CDJ", def: "f", run: () => decks[0].toggleVinyl() },
  { id: "deckALoop", group: "Deck A", label: "Loop 1B", def: "t", run: () => decks[0].toggleLoop(1) },
  { id: "deckAPitchDn", group: "Deck A", label: "Pitch -", def: "-", run: () => decks[0].adjustPitch(-0.5) },
  { id: "deckAPitchUp", group: "Deck A", label: "Pitch +", def: "=", run: () => decks[0].adjustPitch(0.5) },
  { id: "deckAHC1", group: "Deck A", label: "Cue 1", def: "1", run: () => triggerHotCueKey(0, 0) },
  { id: "deckAHC2", group: "Deck A", label: "Cue 2", def: "2", run: () => triggerHotCueKey(0, 1) },
  { id: "deckAHC3", group: "Deck A", label: "Cue 3", def: "3", run: () => triggerHotCueKey(0, 2) },
  { id: "deckAHC4", group: "Deck A", label: "Cue 4", def: "4", run: () => triggerHotCueKey(0, 3) },

  { id: "deckBPlay", group: "Deck B", label: "Play", def: "p", run: () => (decks[1].node ? decks[1].stop() : decks[1].play()) },
  { id: "deckBCue", group: "Deck B", label: "Cue", def: "o", run: () => { decks[1].stop(); decks[1].seek(decks[1].track?.cues[0] ?? 0); } },
  { id: "deckBSync", group: "Deck B", label: "Sync", def: "i", run: () => decks[1].syncToOther() },
  { id: "deckBSlip", group: "Deck B", label: "Slip", def: "y", run: () => decks[1].toggleSlip() },
  { id: "deckBVinyl", group: "Deck B", label: "Vinyl / CDJ", def: "h", run: () => decks[1].toggleVinyl() },
  { id: "deckBLoop", group: "Deck B", label: "Loop 1B", def: "l", run: () => decks[1].toggleLoop(1) },
  { id: "deckBPitchDn", group: "Deck B", label: "Pitch -", def: "5", run: () => decks[1].adjustPitch(-0.5) },
  { id: "deckBPitchUp", group: "Deck B", label: "Pitch +", def: "6", run: () => decks[1].adjustPitch(0.5) },
  { id: "deckBHC1", group: "Deck B", label: "Cue 1", def: "7", run: () => triggerHotCueKey(1, 0) },
  { id: "deckBHC2", group: "Deck B", label: "Cue 2", def: "8", run: () => triggerHotCueKey(1, 1) },
  { id: "deckBHC3", group: "Deck B", label: "Cue 3", def: "9", run: () => triggerHotCueKey(1, 2) },
  { id: "deckBHC4", group: "Deck B", label: "Cue 4", def: "0", run: () => triggerHotCueKey(1, 3) },

  { id: "instMute", group: "Master", label: "Mute", def: "m", run: instantMute },
  { id: "fadeOut", group: "Master", label: "Fade -", def: "n", run: fadeOutMute },
  { id: "fadeIn", group: "Master", label: "Fade +", def: "b", run: fadeInUnmute },
  { id: "instUnmute", group: "Master", label: "Unmute", def: "k", run: instantUnmute },
  { id: "xfLeft", group: "Mixer", label: "XF Left", def: "[", run: () => nudgeCross(-0.08) },
  { id: "xfRight", group: "Mixer", label: "XF Right", def: "]", run: () => nudgeCross(0.08) },
  { id: "micToggle", group: "Studio", label: "Mic", def: "v", run: () => $("micBtn").click() },
  { id: "autoToggle", group: "Studio", label: "Auto", def: "a", run: () => $("automixBtn").click() },
  { id: "sampOpen", group: "Studio", label: "Pads", def: "s", run: () => $("samplerOpen").click() },
  { id: "ytPageGo", group: "Pages", label: "YouTube", def: "g", run: () => switchWorkspacePage("YouTube") },
  { id: "keysOpen", group: "Pages", label: "Keys", def: "?", run: () => ($("keymapDialog").open ? $("keymapDialog").close() : openKeymapModal()) },
];

function triggerHotCueKey(deckIdx, pad) {
  const deck = decks[deckIdx];
  if (!deck?.track) return;
  if (deck.track.cues[pad] == null) deck.track.cues[pad] = deck.pos();
  else deck.seek(deck.track.cues[pad]);
  decks.forEach((x) => x.pads());
}

function nudgeCross(delta) {
  const next = Math.max(0, Math.min(1, currentCrossValue + delta));
  crossfade(next);
  if (window.phaseCrossFader) {
    window.phaseCrossFader.value = next;
    window.phaseCrossFader.render();
  }
}

function loadCustomKeymap() {
  const map = {};
  KEY_ACTIONS.forEach((a) => (map[a.id] = a.def));
  try {
    const saved = JSON.parse(localStorage.getItem(KEYMAP_STORAGE_KEY) || "{}");
    const used = new Set();
    // Enforce uniqueness even when loading from storage
    for (const a of KEY_ACTIONS) {
      const candidate = typeof saved[a.id] === "string" ? saved[a.id].toLowerCase() : a.def;
      if (candidate && !used.has(candidate)) {
        map[a.id] = candidate;
        used.add(candidate);
      }
    }
    for (const a of KEY_ACTIONS) {
      if (!used.has(map[a.id])) used.add(map[a.id]);
    }
  } catch {}
  return map;
}

let customKeymap = loadCustomKeymap();
let editingActionId = null;

function saveCustomKeymap() {
  try {
    localStorage.setItem(KEYMAP_STORAGE_KEY, JSON.stringify(customKeymap));
  } catch {}
}

function prettyKey(k) {
  if (k === " ") return "SPACE";
  if (k === "arrowleft") return "←";
  if (k === "arrowright") return "→";
  if (k === "arrowup") return "↑";
  if (k === "arrowdown") return "↓";
  return String(k || "").toUpperCase();
}

function renderKeymapEditor(warnMsg = "") {
  if (warnMsg) status(warnMsg);
  const grid = $("keymapEditorGrid");
  grid.replaceChildren();
  KEY_ACTIONS.forEach((act) => {
    const row = document.createElement("div");
    row.className = "keymap-row";
    const info = document.createElement("div");
    info.innerHTML = `<span>${act.group} · ${act.label}</span><small>${act.id}</small>`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "key-cap-btn" + (editingActionId === act.id ? " listening" : "");
    btn.textContent = editingActionId === act.id ? "PRESS KEY…" : prettyKey(customKeymap[act.id]);
    btn.title = "Click and press a unique key (no duplicates allowed)";
    btn.onclick = (ev) => {
      ev.currentTarget.blur();
      editingActionId = editingActionId === act.id ? null : act.id;
      renderKeymapEditor();
    };
    row.append(info, btn);
    grid.append(row);
  });
}

function openKeymapModal() {
  editingActionId = null;
  renderKeymapEditor();
  $("keymapDialog").showModal();
}

$("keymapDialog")?.addEventListener("close", () => {
  editingActionId = null;
});

function resetKeymapDefaults(noticeText = "Default keyboard shortcuts restored.") {
  editingActionId = null;
  KEY_ACTIONS.forEach((a) => (customKeymap[a.id] = a.def));
  saveCustomKeymap();
  renderKeymapEditor();
  status(noticeText);
}

$("keymapOpen").onclick = openKeymapModal;
$("layoutEditKeysBtn")?.addEventListener("click", openKeymapModal);
$("keymapResetBtn").onclick = () => resetKeymapDefaults("Default keyboard shortcuts restored.");

let lastKeyRebindAt = 0;
window.addEventListener("keyup", (e) => {
  if ($("keymapDialog")?.open && (editingActionId || Date.now() - lastKeyRebindAt < 350) && e.key === " ") {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

window.addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]:not(#keymapDialog)") || e.ctrlKey || e.metaKey || e.target.closest?.(".split-handle")) return;
  const k = e.key.toLowerCase();

  // If currently rebinding a shortcut inside Keymap Modal:
  if ($("keymapDialog")?.open && editingActionId) {
    e.preventDefault();
    e.stopPropagation();
    const check = PhaseCore.validateKeymapBinding(KEY_ACTIONS, customKeymap, editingActionId, e.key);
    if (!check.ok) {
      if (check.reason === "ignored-modifier") return;
      if (check.reason === "cancelled") {
        editingActionId = null;
        renderKeymapEditor();
        return;
      }
      if (check.reason === "duplicate" && check.conflictAction) {
        renderKeymapEditor(
          `Blocked: Key "${prettyKey(check.normalizedKey)}" is already assigned to "${check.conflictAction.group} · ${check.conflictAction.label}". Repeated keys cannot be entered.`
        );
        return;
      }
      return;
    }
    customKeymap[editingActionId] = check.normalizedKey;
    saveCustomKeymap();
    editingActionId = null;
    lastKeyRebindAt = Date.now();
    renderKeymapEditor(`Updated shortcut to "${prettyKey(check.normalizedKey)}".`);
    return;
  }

  if (document.querySelector("dialog[open]") || isEditableTarget(e.target)) return;
  const matched = KEY_ACTIONS.find((a) => customKeymap[a.id] === k);
  if (matched) {
    e.preventDefault();
    matched.run();
  }
}, true);

/* ── 5. Library Cover Carousel (Imported + Demo + YouTube Songs Swipe) & Filter Chips ── */
refreshCarousel();
$("coverCarousel").addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const sel = e.deltaY > 0 || e.deltaX > 0 ? '[data-arrow="next"]' : '[data-arrow="prev"]';
    const btn = $("coverCarousel").querySelector(sel) || $("coverCarousel").querySelectorAll("button")[e.deltaY > 0 ? 1 : 0];
    btn?.click();
  },
  { passive: false }
);

let selectedGenre = "All";
function setGenre(genre) {
  selectedGenre = genre;
  window.deckProFilter = t => genre === "All" || (genre === "Local" ? t.imported : genre === "YT" ? t.youtubeId : t.genre === genre);
  DeckPro.filters(["All","House","Techno","YT","Local"].map(label => ({label, picked: label === genre})), setGenre);
  render();
}
setGenre("All");

/* ── 6. Network Remote QR Modal ── */
let phoneLive = false;
async function pairing(action) {
  const button = $("phoneShare"), network = $("phoneNetwork"), host = $("qrHost");
  button.disabled = network.disabled = true;
  const desktop = window.studioDesktop;
  try {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const info = desktop ? await desktop.shareRemote(action, Math.max(0, network.selectedIndex))
      : { networks: [], url: local ? null : location.origin + "/remote" };
    phoneLive = !!info.url;
    network.replaceChildren(...info.networks.map(label => new Option(label)));
    network.selectedIndex = info.selected;
    network.hidden = info.networks.length < 2;
    button.hidden = !desktop;
    button.textContent = phoneLive ? "Stop sharing" : info.networks.length ? "Start sharing" : "Check again";
    button.dataset.action = phoneLive ? "stop" : info.networks.length ? "start" : "status";
    $("phoneTitle").textContent = phoneLive ? "Scan with your phone camera" : "Pair your phone";
    $("phoneHelp").textContent = phoneLive
      ? "Join the same network and open the scanned link in your browser." + (desktop ? " Sharing stays on until you stop it or quit. Changing networks disconnects phones." : "")
      : !desktop ? "Open the desktop app to pair over Wi-Fi."
      : info.networks.length ? "Connect both devices to the same trusted network. Anyone with the code can control the mix. The connection is unencrypted."
      : "Connect to Wi-Fi or Ethernet on a private IPv4 network, then check again.";
    if (phoneLive) {
      DeckPro.qr("qrHost", info.url);
      pushRemoteState();
    }
  } catch {
    if (desktop) await desktop.shareRemote("stop").catch(() => {});
    phoneLive = false;
    $("phoneHelp").textContent = "Unable to share. Check your network and firewall, then try again.";
    button.textContent = "Try again";
    button.dataset.action = "status";
  } finally {
    if (!phoneLive) {
      const img = new Image();
      img.src = "/icon.png";
      img.alt = "";
      host.replaceChildren(img);
    }
    host.classList.toggle("active", phoneLive);
    host.setAttribute("aria-label", phoneLive ? "Mobile pairing code" : "Lenlu DJ");
    $("remoteOpen").textContent = desktop && phoneLive ? "Remote • Live" : "Remote";
    button.disabled = network.disabled = false;
  }
}
$("remoteOpen").onclick = () => {
  $("remoteDialog").showModal();
  pairing("status");
};
$("phoneShare").onclick = () => pairing($("phoneShare").dataset.action);
$("phoneNetwork").onchange = () => { if (phoneLive) pairing("start"); };
$("openRemoteLink").onclick = () => window.studioDesktop ? window.studioDesktop.remote() : window.open("/remote", "_blank", "noopener");

/* ── 7. 8-Pad Live Sampler Modal + Embedded FX Studio Sampler ── */
const SAMPLER_BANKS = {
  club: [
    { name: "Kick Slam", freq: 58, decay: 0.32, kind: "kick" },
    { name: "Clap Snap", freq: 1200, decay: 0.18, kind: "noise" },
    { name: "Hi-Hat Open", freq: 6500, decay: 0.25, kind: "noise" },
    { name: "Sub Drop", freq: 44, decay: 0.9, kind: "kick" },
    { name: "Chord Stab", freq: 261.6, decay: 0.45, kind: "chord" },
    { name: "Air Horn", freq: 440, decay: 0.6, kind: "horn" },
    { name: "Snare Roll", freq: 340, decay: 0.22, kind: "noise" },
    { name: "Laser Zap", freq: 980, decay: 0.28, kind: "zap" },
  ],
  perc: [
    { name: "Rim Shot", freq: 880, decay: 0.1, kind: "zap" },
    { name: "Tom Low", freq: 92, decay: 0.35, kind: "kick" },
    { name: "Tom High", freq: 165, decay: 0.28, kind: "kick" },
    { name: "Shaker", freq: 5200, decay: 0.14, kind: "noise" },
    { name: "Cowbell", freq: 540, decay: 0.24, kind: "chord" },
    { name: "Crash", freq: 4200, decay: 0.85, kind: "noise" },
    { name: "Conga", freq: 210, decay: 0.3, kind: "kick" },
    { name: "Snap", freq: 2200, decay: 0.08, kind: "noise" },
  ],
  fx: [
    { name: "Riser Up", freq: 220, decay: 1.2, kind: "zap" },
    { name: "Sub Impact", freq: 40, decay: 1.1, kind: "kick" },
    { name: "Minor Stab", freq: 220, decay: 0.55, kind: "chord" },
    { name: "White Wash", freq: 2400, decay: 0.9, kind: "noise" },
    { name: "Siren", freq: 660, decay: 0.7, kind: "horn" },
    { name: "Bell Hit", freq: 880, decay: 0.65, kind: "chord" },
    { name: "Dub Chord", freq: 196, decay: 0.8, kind: "chord" },
    { name: "Power Down", freq: 320, decay: 0.8, kind: "zap" },
  ],
};
const customPadBuffers = new Map();
const activePadHandles = new Map();
let targetImportPad = null;

function stopPadEntry(padName) {
  const handle = activePadHandles.get(padName);
  if (!handle) return;
  clearTimeout(handle.timer);
  handle.nodes.forEach((n) => {
    try { n.stop(); } catch {}
    try { n.disconnect(); } catch {}
  });
  handle.btn?.classList.remove("active");
  activePadHandles.delete(padName);
}

function startSamplePad(padCfg, padBtn, mode) {
  ctx.resume();
  stopPadEntry(padCfg.name);
  const loopOn = !!$("samplerLoopToggle")?.checked;
  const custom = customPadBuffers.get(padCfg.name);
  const nodes = [];

  if (custom) {
    const src = ctx.createBufferSource();
    src.buffer = custom;
    src.loop = loopOn || mode === "hold" || mode === "unmute";
    src.connect(masterMuteGain);
    src.start();
    nodes.push(src);
    padBtn.classList.add("active");
    const entry = { nodes, btn: padBtn, timer: 0 };
    activePadHandles.set(padCfg.name, entry);
    src.onended = () => {
      if (activePadHandles.get(padCfg.name) === entry) {
        padBtn.classList.remove("active");
        activePadHandles.delete(padCfg.name);
      }
    };
    return;
  }

  const now = ctx.currentTime;
  const g = ctx.createGain();
  const sustainDur = loopOn || mode === "hold" ? Math.max(0.6, padCfg.decay) : padCfg.decay;
  g.gain.setValueAtTime(0.45, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + sustainDur);
  g.connect(masterMuteGain);
  nodes.push(g);

  if (padCfg.kind === "noise") {
    const len = Math.floor(ctx.sampleRate * sustainDur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = padCfg.freq;
    src.connect(f);
    f.connect(g);
    src.start(now);
    nodes.push(src);
  } else {
    const osc = ctx.createOscillator();
    osc.type = padCfg.kind === "chord" ? "sawtooth" : padCfg.kind === "horn" ? "square" : "sine";
    osc.frequency.setValueAtTime(padCfg.freq, now);
    if (padCfg.kind === "kick") osc.frequency.exponentialRampToValueAtTime(28, now + sustainDur);
    if (padCfg.kind === "zap") osc.frequency.exponentialRampToValueAtTime(padCfg.freq * 0.25, now + sustainDur);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + sustainDur);
    nodes.push(osc);
  }

  padBtn.classList.add("active");
  const uiMs = mode === "stutter" ? 120 : sustainDur * 1000;
  const timer = setTimeout(() => {
    if (loopOn && mode === "on/off" && activePadHandles.has(padCfg.name)) {
      startSamplePad(padCfg, padBtn, mode);
    } else {
      padBtn.classList.remove("active");
      activePadHandles.delete(padCfg.name);
    }
  }, uiMs);
  activePadHandles.set(padCfg.name, { nodes, btn: padBtn, timer });
}

function renderSamplerGridInto(hostEl, showShiftHint = true, bankOverride = null) {
  if (!hostEl) return;
  const bankKey = bankOverride || $("samplerBankSelect")?.value || "club";
  const bank = SAMPLER_BANKS[bankKey] || SAMPLER_BANKS.club;
  hostEl.replaceChildren();
  bank.forEach((pad, idx) => {
    const hasCustom = customPadBuffers.has(pad.name);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "s-pad" + (activePadHandles.has(pad.name) ? " active" : "");
    b.innerHTML = `<strong>${PhaseCore.escapeHtml(pad.name)}${hasCustom ? " ★" : ""}</strong><small>Pad ${idx + 1}${hasCustom ? " · Custom (Alt-click clear)" : showShiftHint ? " · Shift-click load" : ""}</small>`;

    b.dataset.sampleName = pad.name;
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const mode = $("samplerTriggerSelect")?.value || "on/off";
      if (showShiftHint && e.shiftKey) return;
      if (e.altKey && hasCustom) return;
      if (mode === "hold") {
        b.setPointerCapture(e.pointerId);
        startSamplePad(pad, b, mode);
      } else if (mode === "unmute") {
        stopPadEntry(pad.name);
      }
    };
    const releaseHold = e => {
      if (e.button > 0) return;
      const mode = $("samplerTriggerSelect")?.value || "on/off";
      if (mode === "hold") stopPadEntry(pad.name);
      else if (mode === "unmute") startSamplePad(pad, b, mode);
    };
    b.onpointerup = releaseHold;
    b.onpointercancel = releaseHold;

    b.onclick = (e) => {
      if (e.altKey && hasCustom) {
        customPadBuffers.delete(pad.name);
        renderSamplerGrid();
        if (!$("fxStudioPage").hidden) syncFxStudioStems();
        status(`Cleared custom sample on ${pad.name}`);
        return;
      }
      if (showShiftHint && e.shiftKey) {
        targetImportPad = pad.name;
        $("samplerFileInput").click();
        return;
      }
      const mode = $("samplerTriggerSelect")?.value || "on/off";
      if (mode === "hold" || mode === "unmute") return;
      if (mode === "on/off" && activePadHandles.has(pad.name)) {
        stopPadEntry(pad.name);
        return;
      }
      startSamplePad(pad, b, mode);
    };
    hostEl.append(b);
  });
}

function renderSamplerGrid() {
  renderSamplerGridInto($("samplerPadsGrid"), true, $("samplerBankSelect")?.value || "club");
}

function stopAllSampler() {
  Array.from(activePadHandles.keys()).forEach((name) => stopPadEntry(name));
  document.querySelectorAll(".s-pad.active").forEach((el) => el.classList.remove("active"));
}

$("samplerBankSelect").onchange = renderSamplerGrid;
$("studioSamplerBank")?.addEventListener("change", () => {
  renderSamplerGridInto($("studioSamplerHost"), false, $("studioSamplerBank").value);
});
$("samplerOpen").onclick = () => {
  renderSamplerGrid();
  $("samplerDialog").showModal();
};
$("samplerStopAll").onclick = stopAllSampler;
$("studioSamplerStop").onclick = stopAllSampler;
$("samplerFileInput").onchange = async (e) => {
  const f = e.target.files[0];
  if (f && targetImportPad) {
    const done = StudioDialogs.loading();
    try {
      customPadBuffers.set(targetImportPad, await ctx.decodeAudioData(await f.arrayBuffer()));
      renderSamplerGrid();
      if (!$("fxStudioPage").hidden) syncFxStudioStems();
      status(`Loaded custom sample onto ${targetImportPad}`);
    } catch {
      status("Could not decode custom sample.");
    } finally {done();}
  }
  e.target.value = "";
};

/* ── 8. YouTube Deck Player Bridge ── */
const YT_STORAGE_KEY = "phase_yt_saved_v1";
const ytDeckFrames = [null, null];
const DEFAULT_YT_SUGGESTIONS = [
  { id: "jfKfPfyJRdk", title: "Lofi Beats Radio · Chill Session", artist: "Lofi Girl" },
  { id: "4xDzrJKXOOY", title: "Synthwave Chill Mix · Night Drive", artist: "Synthwave Radio" },
  { id: "DWcJFNfaw9c", title: "Deep Ambient Focus Loop", artist: "Chilled Studio" },
];

function loadSavedYtList() {
  try {
    const saved = JSON.parse(localStorage.getItem(YT_STORAGE_KEY) || "null");
    if (Array.isArray(saved)) {
      return saved.map((x) => (x.id === "5qap5aO4i9A" ? DEFAULT_YT_SUGGESTIONS[0] : x));
    }
  } catch {}
  return DEFAULT_YT_SUGGESTIONS;
}
let ytNetworkActive = false;
let ytSavedItems = loadSavedYtList();

function saveYtList() {
  try {
    localStorage.setItem(YT_STORAGE_KEY, JSON.stringify(ytSavedItems));
  } catch {}
}

function ytPostMessage(deckIdx, func, args = []) {
  const iframe = ytDeckFrames[deckIdx];
  if (!iframe || !iframe.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "https://www.youtube-nocookie.com"
    );
  } catch {}
}

window.PhaseYouTubeBridge = {
  mountDeck(deckIdx, track) {
    const host = $(deckIdx === 0 ? "ytFrameHostA" : "ytFrameHostB");
    const titleEl = $(deckIdx === 0 ? "ytDeckATitle" : "ytDeckBTitle");
    if (!host) return;
    if (titleEl) {
      titleEl.textContent = `${track.name} — ${track.artist}${track.ytEmbedOnly ? "" : " (Web Audio Stream)"}`;
    }
    host.replaceChildren();
    const iframe = document.createElement("iframe");
    const url = new URL("https://www.youtube-nocookie.com/embed/" + encodeURIComponent(track.youtubeId));
    url.search = new URLSearchParams({enablejsapi:1, playsinline:1, rel:0, mute:track.ytEmbedOnly?0:1});
    if (/^https?:$/.test(location.protocol)) url.searchParams.set("origin", location.origin);
    iframe.src = url.href;
    host.classList.add("player-loading");
    iframe.allow = "autoplay; encrypted-media; picture-in-picture";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.title = track.name;
    host.append(iframe);
    ytDeckFrames[deckIdx] = iframe;
    iframe.onload = () => {
      if (ytDeckFrames[deckIdx] !== iframe) return;
      host.classList.remove("player-loading");
      const listen = () => iframe.contentWindow?.postMessage(JSON.stringify({event:"listening",id:deckIdx+1}),
        "https://www.youtube-nocookie.com");
      listen();
      setTimeout(listen, 500);
    };
    window.PhaseYouTubeBridge.syncPlayState();
  },
  commandDeck(deckIdx, func, args = []) {
    ytPostMessage(deckIdx, func, args);
    if (func === "playVideo") {
      setTimeout(() => window.PhaseYouTubeBridge.syncVolumes(), 120);
    }
  },
  syncVolumes() {
    const masterVal = Number($("master")?.value ?? 0.85);
    [0, 1].forEach((idx) => {
      const d = decks[idx];
      if (!d || !ytDeckFrames[idx]) return;
      if (d.track && !d.track.ytEmbedOnly) {
        ytPostMessage(idx, "mute");
        return;
      }
      const res = PhaseCore.computeYouTubeEmbedVolume({
        level: d.level,
        crossGain: d.crossGain,
        masterRampFactor,
        masterVolume: masterVal,
        muted: masterRampFactor <= .001,
      });
      if (res.muted) {
        ytPostMessage(idx, "mute");
        ytPostMessage(idx, "setVolume", [0]);
      } else {
        ytPostMessage(idx, "unMute");
        ytPostMessage(idx, "setVolume", [res.volume]);
      }
    });
  },
  syncPlayState() {
    [0, 1].forEach((idx) => {
      const d = decks[idx];
      const btn = $(idx === 0 ? "ytPlayA" : "ytPlayB");
      const clr = $(idx === 0 ? "ytClearA" : "ytClearB");
      const hasYt = !!d?.track?.youtubeId;
      if (btn) {
        btn.disabled = !hasYt;
        btn.textContent = hasYt && d.node ? "Pause" : "Play";
      }
      if (clr) {
        clr.disabled = !hasYt;
      }
    });
  },
  clearDeckSlotUi(deckIdx) {
    const host = $(deckIdx === 0 ? "ytFrameHostA" : "ytFrameHostB");
    const titleEl = $(deckIdx === 0 ? "ytDeckATitle" : "ytDeckBTitle");
    ytDeckFrames[deckIdx] = null;
    if (titleEl) titleEl.textContent = `Empty`;
    if (host) {
      host.classList.remove("player-loading");
      host.innerHTML = `<div class="yt-empty">Load a video on Deck ${deckName(deckIdx)}.</div>`;
    }
    window.PhaseYouTubeBridge.syncPlayState();
  },
  clearDeck(deckIdx) {
    if (decks[deckIdx]?.track?.youtubeId) {
      decks[deckIdx].unload?.();
    }
    window.PhaseYouTubeBridge.clearDeckSlotUi(deckIdx);

    status(`Cleared Deck ${deckName(deckIdx)}`);
  },
};

window.addEventListener("message", event => {
  if (event.origin !== "https://www.youtube-nocookie.com") return;
  const i = ytDeckFrames.findIndex(frame => frame && frame.contentWindow === event.source);
  if (i < 0) return;
  const deck = decks[i], frame = ytDeckFrames[i];
  if (!deck.track?.ytEmbedOnly) return;
  let msg;
  try { msg = JSON.parse(event.data); } catch { return; }
  if (msg?.event === "onReady" || msg?.event === "initialDelivery") {
    if (!frame.dataset.ready) {
      frame.dataset.ready = "true";
      for (const eventName of ["onStateChange","onError"]) ytPostMessage(i,"addEventListener",[eventName]);
      if (deck.node) {
        ytPostMessage(i,"seekTo",[deck.offset,true]);
        ytPostMessage(i,"playVideo");
      }
      window.PhaseYouTubeBridge.syncVolumes();
    }
  }
  if (msg?.event === "onError") {
    deck.stop();
    status("YouTube playback unavailable (" + msg.info + "). Try another video.");
    return;
  }
  const info = msg?.info;
  const state = msg?.event === "onStateChange" ? info : info?.playerState;
  if (state === 0 && deck.node) {
    if (deck.loopActive) { deck.seek(deck.loopStart); return; }
    deck.stop(); deck.offset = 0;
    document.dispatchEvent(new CustomEvent("deckended",{detail:deck}));
    return;
  }
  if (Number.isFinite(info?.duration) && info.duration > 0) deck.track.videoDuration = info.duration;
  if (Number.isFinite(info?.currentTime) && deck.node) {
    if (deck.loopActive && info.currentTime >= deck.loopEnd) {
      ytPostMessage(i,"seekTo",[deck.loopStart,true]);
      deck.offset = deck.loopStart;
    } else deck.offset = info.currentTime;
    deck.started = ctx.currentTime;
  }
});

function renderYtSavedList() {
  const list = $("ytSavedList");
  if (!list) return;
  list.replaceChildren();
  ytSavedItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "yt-saved-item";
    row.dataset.videoId = item.id;
    const safeTitle = PhaseCore.escapeHtml(item.title);
    const safeArtist = PhaseCore.escapeHtml(item.artist || "YouTube Audio");
    row.innerHTML = `
      <img loading="lazy" src="${ytNetworkActive ? "https://i.ytimg.com/vi/" + encodeURIComponent(item.id) + "/hqdefault.jpg" : "/icon.png"}" alt="" onerror="this.src='/icon.png'">
      <div style="min-width:0">
        <strong>${safeTitle}</strong>
        <small>${safeArtist}</small>
      </div>
      <div class="yt-item-btns">
        <button type="button" data-yt-a title="Load on Deck A">A</button>
        <button type="button" data-yt-b title="Load on Deck B">B</button>
        <button type="button" class="yt-del-btn" data-yt-del title="Remove from Queue">✕</button>
      </div>
    `;
    row.querySelector("[data-yt-a]").onclick = () => resolveAndLoadYouTube(item.id, "0");
    row.querySelector("[data-yt-b]").onclick = () => resolveAndLoadYouTube(item.id, "1");
    row.querySelector("[data-yt-del]").onclick = () => {
      ytSavedItems = ytSavedItems.filter((x) => x.id !== item.id);
      saveYtList();
      renderYtSavedList();
    };
    list.append(row);
  });
}

async function resolveAndLoadYouTube(urlOrId, targetVal) {
  ytNetworkActive = true;
  const done = StudioDialogs.loading();
  try {
    const res = await fetch(`/api/youtube/resolve?url=${encodeURIComponent(urlOrId)}`);
    const data = await res.json();
    if (!res.ok || data.error) {
      status(data.error || "Invalid link");
      return;
    }

    let decodedBuffer = null;
    if (data.streamUrl) {
      try {
        const audioRes = await fetch(data.streamUrl);
        if (audioRes.ok) {
          decodedBuffer = await ctx.decodeAudioData(await audioRes.arrayBuffer());
        }
      } catch {}
    }

    const bpm = decodedBuffer ? analyzeBpmFromBuffer(decodedBuffer) : 128;
    const meta = [...ytSearchItems,...ytSavedItems].find(x => x.id === data.id);
    const track = library.find(t => t.youtubeId === data.id) || {
      name: meta?.title || data.title || `YouTube (${data.id})`,
      artist: meta?.artist || data.artist || "YouTube Audio",
      genre: "YouTube",
      youtubeId: data.id,
      ytEmbedOnly: !decodedBuffer,
      embedUrl: data.embedUrl,
      photoSrc: data.thumbnailUrl,
      bpm,
      key: estimateKey(data.title || data.id),
      seconds: decodedBuffer ? decodedBuffer.duration : 240,
      buffer: decodedBuffer || makeTimingBuffer(240, bpm),
    };

    if (!library.includes(track)) add(track);
    activeCarouselIndex = library.indexOf(track);
    selectedTrack = track;
    refreshCarousel();
    render();
    pushRemoteState();

    ytSavedItems = [{ id: data.id, title: track.name, artist: track.artist }, ...ytSavedItems.filter((x) => x.id !== data.id)];
    saveYtList();
    renderYtSavedList();

    if (targetVal === "0" || targetVal === "1") {
      const idx = Number(targetVal);
      track._autoPlayOnLoad = true;
      decks[idx].load(track);
      status(`Loaded on Deck ${deckName(idx)}`);
    } else {
      status("Added to Library & Song Slider");
    }
  } catch (err) {
    status("Failed: " + err.message);
  } finally { done(); }
}

let ytSearchItems = [];
let ytPanelMode = "queue";

function setYtPanelMode(mode) {
  ytPanelMode = mode === "search" ? "search" : "queue";
  $("ytTabSearch")?.classList.toggle("active", ytPanelMode === "search");
  $("ytTabQueue")?.classList.toggle("active", ytPanelMode === "queue");
  $("ytTabSearch")?.setAttribute("aria-selected", String(ytPanelMode === "search"));
  $("ytTabQueue")?.setAttribute("aria-selected", String(ytPanelMode === "queue"));
  if ($("ytSearchResults")) $("ytSearchResults").hidden = ytPanelMode !== "search";
  if ($("ytSavedList")) $("ytSavedList").hidden = ytPanelMode !== "queue";
}

function renderYtSearchResults() {
  const host = $("ytSearchResults");
  if (!host) return;
  host.replaceChildren();
  if (!ytSearchItems.length) {
    host.innerHTML = `<div class="yt-empty">Search any song name, remix, or artist above to play on Deck A or Deck B.</div>`;
    return;
  }
  ytSearchItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "yt-saved-item";
    row.dataset.videoId = item.id;
    const safeTitle = PhaseCore.escapeHtml(item.title);
    const safeArtist = PhaseCore.escapeHtml(item.artist || "YouTube");
    const safeDur = PhaseCore.escapeHtml(item.duration || "");
    row.innerHTML = `
      <img loading="lazy" src="${ytNetworkActive ? "https://i.ytimg.com/vi/" + encodeURIComponent(item.id) + "/hqdefault.jpg" : "/icon.png"}" alt="" onerror="this.src='/icon.png'">
      <div style="min-width:0">
        <strong>${safeTitle}</strong>
        <small>${safeArtist}${safeDur ? " · " + safeDur : ""}</small>
      </div>
      <div class="yt-item-btns">
        <button type="button" data-yt-play-a title="Play on Deck A">A</button>
        <button type="button" data-yt-play-b title="Play on Deck B">B</button>
        <button type="button" class="yt-add-btn" data-yt-q title="Add to Mix Queue">+Q</button>
      </div>
    `;
    row.querySelector("[data-yt-play-a]").onclick = () => resolveAndLoadYouTube(item.id, "0");
    row.querySelector("[data-yt-play-b]").onclick = () => resolveAndLoadYouTube(item.id, "1");
    row.querySelector("[data-yt-q]").onclick = () => {
      ytSavedItems = [{ id: item.id, title: item.title, artist: item.artist }, ...ytSavedItems.filter((x) => x.id !== item.id)];
      saveYtList();
      renderYtSavedList();
      status(`Saved "${item.title}" to Queue`);
    };
    host.append(row);
  });
}

let ytQuery = "", ytOffset = 0, ytMore = false, ytPending;
function moreResultsButton() {
  if (!ytMore) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "yt-more";
  button.textContent = "Load more results";
  button.onclick = () => searchYouTubeSongs(ytQuery, true);
  $("ytSearchResults").append(button);
}
async function searchYouTubeSongs(rawQuery, append = false) {
  const q = String(rawQuery || "").trim();
  if (!q) { $("ytSearchInput").focus(); return status("Enter a song or artist."); }
  if (append && ytPending) return;
  ytNetworkActive = true;
  setYtPanelMode("search");
  ytPending?.abort();
  const request = ytPending = new AbortController();
  const host = $("ytSearchResults");
  const done = StudioDialogs.loading();
  if (!append) {
    ytQuery = q; ytOffset = 0; ytSearchItems = []; ytMore = false;
    host.replaceChildren(); host.scrollTop = 0;
  }
  host.setAttribute("aria-busy","true");
  try {
    const res = await fetch("/api/youtube/search?" + new URLSearchParams({q,offset:ytOffset}), {signal:request.signal});
    const data = await res.json();
    if (request !== ytPending) return;
    if (!res.ok || !Array.isArray(data.results)) throw Error(data.error || "Search unavailable");
    const seen = new Set(ytSearchItems.map(t => t.id));
    for (const item of data.results) {
      if (!/^[\w-]{11}$/.test(item.id) || seen.has(item.id)) continue;
      seen.add(item.id); ytSearchItems.push(item);
    }
    ytOffset += data.results.length;
    ytMore = !!data.hasMore && data.results.length > 0;
    const top = host.scrollTop;
    renderYtSearchResults();
    moreResultsButton();
    host.scrollTop = top;
    if (!ytSearchItems.length) host.textContent = "No videos found. Try another search.";
  } catch (error) {
    if (!request.signal.aborted) {
      if (!append) host.textContent = "Search unavailable. Retry or paste a link.";
      status(error.message);
    }
  } finally {
    done();
    if (ytPending === request) { ytPending = null; host.removeAttribute("aria-busy"); }
  }
}

$("ytTabSearch")?.addEventListener("click", () => setYtPanelMode("search"));
$("ytTabQueue")?.addEventListener("click", () => setYtPanelMode("queue"));
$("ytSearchBtn")?.addEventListener("click", () => searchYouTubeSongs($("ytSearchInput")?.value));
$("ytSearchInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("ytSearchBtn")?.click();
});

$("ytLoadBtn").onclick = () => {
  const val = $("ytUrlInput").value.trim();
  if (!val) {
    status("Paste a YouTube link or 11-character ID first.");
    $("ytUrlInput")?.focus();
    return;
  }
  resolveAndLoadYouTube(val, $("ytTargetSelect").value);
};
$("ytUrlInput").onkeydown = (e) => {
  if (e.key === "Enter") $("ytLoadBtn").click();
};
$("ytPlayA").onclick = () => decks[0]?.track?.youtubeId && (decks[0].node ? decks[0].stop() : decks[0].play());
$("ytPlayB").onclick = () => decks[1]?.track?.youtubeId && (decks[1].node ? decks[1].stop() : decks[1].play());
$("ytClearA").onclick = () => window.PhaseYouTubeBridge.clearDeck(0);
$("ytClearB").onclick = () => window.PhaseYouTubeBridge.clearDeck(1);
renderYtSavedList();
renderYtSearchResults();
setYtPanelMode("queue");
window.PhaseYouTubeBridge.syncPlayState();

/* ── 9. FX & Live Studio Page (XY Filter+FX Pads + FX Toggles + Stems + Embedded Sampler) ── */
function setupXYPad(padId, dotId, readoutId, deckIdx) {
  const pad = $(padId);
  const dot = $(dotId);
  const readout = $(readoutId);
  if (!pad) return;

  function applyXY(e) {
    const r = pad.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    dot.style.left = (nx * 100).toFixed(1) + "%";
    dot.style.top = (ny * 100).toFixed(1) + "%";
    decks[deckIdx]?.setFxFromXY(nx, ny);
    const fltLabel = nx < 0.44 ? `LPF ${Math.round((0.5 - nx) * 200)}%` : nx > 0.56 ? `HPF ${Math.round((nx - 0.5) * 200)}%` : "Neutral";
    readout.textContent = `${fltLabel} · FX ${Math.round((1 - ny) * 100)}%`;
  }

  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
    applyXY(e);
  };
  pad.onpointermove = (e) => {
    if (pad.hasPointerCapture(e.pointerId)) applyXY(e);
  };
  pad.ondblclick = () => {
    dot.style.left = "50%";
    dot.style.top = "100%";
    decks[deckIdx]?.setFxFromXY(0.5, 1.0);
    readout.textContent = "Neutral · FX 0%";
  };
}

function syncFxStudioStems() {
  [0, 1].forEach((deckIdx) => {
    const fxHost = $(deckIdx === 0 ? "fxMatrixA" : "fxMatrixB");
    if (fxHost && decks[deckIdx]) {
      fxHost.replaceChildren();
      [
        ["echo", "ECHO"],
        ["reverb", "REV"],
        ["flanger", "FLNG"],
        ["drive", "DRIVE"],
      ].forEach(([key, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        const on = decks[deckIdx].fxActive.has(key);
        b.classList.toggle("on", on);
        b.textContent = label;
        b.onclick = () => {
          decks[deckIdx].toggleFx(key);
          syncFxStudioStems();
        };
        fxHost.append(b);
      });
    }

    const host = $(deckIdx === 0 ? "stemMatrixA" : "stemMatrixB");
    if (!host || !decks[deckIdx]) return;
    host.replaceChildren();
    [
      ["vocal", "Vocal"],
      ["drums", "Drums"],
      ["bass", "Bass"],
      ["inst", "Inst"],
    ].forEach(([key, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      const on = decks[deckIdx].stemsMuted.has(key);
      b.classList.toggle("on", on);
      b.textContent = on ? `${label} ✕` : label;
      b.onclick = () => {
        decks[deckIdx].toggleStem(key);
        syncFxStudioStems();
      };
      host.append(b);
    });
  });
  renderSamplerGridInto($("studioSamplerHost"), false, $("studioSamplerBank")?.value || "club");
}

setupXYPad("xyPadA", "xyDotA", "xyReadoutA", 0);
setupXYPad("xyPadB", "xyDotB", "xyReadoutB", 1);
document.addEventListener("stemsupdated", () => {
  if (!$("fxStudioPage").hidden) syncFxStudioStems();
});
document.addEventListener("fxupdated", () => {
  if (!$("fxStudioPage").hidden) syncFxStudioStems();
});
$("fxResetAllBtn").onclick = () => {
  decks.forEach((d) => d.resetAllFxAndStems());
  [
    ["xyDotA", "xyReadoutA"],
    ["xyDotB", "xyReadoutB"],
  ].forEach(([dotId, readId]) => {
    if ($(dotId)) {
      $(dotId).style.left = "50%";
      $(dotId).style.top = "100%";
    }
    if ($(readId)) $(readId).textContent = "Neutral · FX 0%";
  });
  syncFxStudioStems();
};

/* ── 9b. 10-Band Equalizer & Per-Deck Studio Reverb Controller (Persisted) ── */
const EQ_REV_STORAGE_KEY = "phase_eq_reverb_v1";
const EQ_BAND_LABELS = ["31", "62", "125", "250", "500", "1K", "2K", "4K", "8K", "16K"];

function defaultEqRevState() {
  return [0, 1].map(() => ({
    eqEnabled: true,
    eqPreset: "flat",
    bands: PhaseCore.clampTenBandEq([]),
    revPreset: "club",
    reverb: PhaseCore.computeReverbParams({ enabled: true, decaySec: 1.35, preDelayMs: 18, dampHz: 5400, mix: 0 }),
  }));
}

function loadEqRevPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(EQ_REV_STORAGE_KEY) || "null");
    if (Array.isArray(raw) && raw.length === 2) {
      return [0, 1].map((i) => ({
        eqEnabled: raw[i]?.eqEnabled !== false,
        eqPreset: String(raw[i]?.eqPreset || "flat"),
        bands: PhaseCore.clampTenBandEq(raw[i]?.bands),
        revPreset: String(raw[i]?.revPreset || "club"),
        reverb: PhaseCore.computeReverbParams(raw[i]?.reverb || {}),
      }));
    }
  } catch {}
  return defaultEqRevState();
}

let eqRevState = loadEqRevPrefs();

function saveEqRevPrefs() {
  try {
    localStorage.setItem(EQ_REV_STORAGE_KEY, JSON.stringify(eqRevState));
  } catch {}
}

function pushEqRevToDecks() {
  [0, 1].forEach((idx) => {
    const d = decks[idx];
    const st = eqRevState[idx];
    if (!d || !st) return;
    d.setTenBandAll?.(st.bands);
    d.setTenBandEnabled?.(st.eqEnabled);
    d.setReverb?.(st.reverb);
  });
}

function formatDbShort(v) {
  const n = Math.round(Number(v) * 10) / 10;
  return (n > 0 ? "+" : "") + n.toFixed(n % 1 === 0 ? 0 : 1);
}

function buildEqBank(deckIdx) {
  const host = $(deckIdx === 0 ? "eqBankA" : "eqBankB");
  if (!host) return;
  host.replaceChildren();
  const st = eqRevState[deckIdx];
  EQ_BAND_LABELS.forEach((hzLabel, bandIdx) => {
    const col = document.createElement("div");
    col.className = "eq-band-col";

    const dbReadout = document.createElement("span");
    dbReadout.className = "eq-band-db";
    dbReadout.dataset.eqReadout = String(bandIdx);
    dbReadout.textContent = formatDbShort(st.bands[bandIdx]);

    const wrap = document.createElement("div");
    wrap.className = "eq-band-slider-wrap";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "eq-band-slider";
    slider.min = "-12";
    slider.max = "12";
    slider.step = "0.5";
    slider.value = String(st.bands[bandIdx]);
    slider.dataset.eqSlider = String(bandIdx);
    slider.setAttribute("aria-label", `Deck ${deckName(deckIdx)} ${hzLabel} Hz EQ`);
    slider.title = `${hzLabel} Hz: drag or double-click to flatten (0 dB)`;

    slider.oninput = (e) => {
      const val = Number(e.target.value);
      eqRevState[deckIdx].bands[bandIdx] = val;
      eqRevState[deckIdx].eqPreset = "custom";
      dbReadout.textContent = formatDbShort(val);
      const pSel = $(deckIdx === 0 ? "eqPresetA" : "eqPresetB");
      if (pSel) pSel.value = "custom";
      decks[deckIdx]?.setTenBandEq?.(bandIdx, val);
      saveEqRevPrefs();
    };
    slider.ondblclick = () => {
      slider.value = "0";
      eqRevState[deckIdx].bands[bandIdx] = 0;
      eqRevState[deckIdx].eqPreset = "custom";
      dbReadout.textContent = "0";
      decks[deckIdx]?.setTenBandEq?.(bandIdx, 0);
      saveEqRevPrefs();
    };

    const hz = document.createElement("span");
    hz.className = "eq-band-hz";
    hz.textContent = hzLabel;

    wrap.append(slider);
    col.append(dbReadout, wrap, hz);
    host.append(col);
  });
}

function syncEqPageUi() {
  [0, 1].forEach((idx) => {
    const s = idx === 0 ? "A" : "B";
    const st = eqRevState[idx];
    const bank = $(`eqBank${s}`);
    if (bank) {
      if (!bank.children.length) buildEqBank(idx);
      bank.querySelectorAll("[data-eq-slider]").forEach((inp) => {
        const bi = Number(inp.dataset.eqSlider);
        inp.value = String(st.bands[bi]);
      });
      bank.querySelectorAll("[data-eq-readout]").forEach((el) => {
        const bi = Number(el.dataset.eqReadout);
        el.textContent = formatDbShort(st.bands[bi]);
      });
    }
    const pSel = $(`eqPreset${s}`);
    if (pSel) pSel.value = st.eqPreset || "custom";
    const eqBtn = $(`eqBypass${s}`);
    if (eqBtn) {
      eqBtn.classList.toggle("on", !!st.eqEnabled);
      eqBtn.setAttribute("aria-pressed", String(!!st.eqEnabled));
      eqBtn.textContent = st.eqEnabled ? "EQ ON" : "BYPASS";
    }

    const r = st.reverb;
    const revPresetSel = $(`revPreset${s}`);
    if (revPresetSel && st.revPreset) revPresetSel.value = st.revPreset;
    const revBtn = $(`revEnable${s}`);
    if (revBtn) {
      revBtn.classList.toggle("on", !!r.enabled);
      revBtn.setAttribute("aria-pressed", String(!!r.enabled));
      revBtn.textContent = r.enabled ? "REV ON" : "BYPASS";
    }
    if ($(`revMix${s}`)) $(`revMix${s}`).value = String(r.mix);
    if ($(`revMixVal${s}`)) $(`revMixVal${s}`).textContent = `${Math.round(r.mix * 100)}%`;
    if ($(`revDecay${s}`)) $(`revDecay${s}`).value = String(r.decaySec);
    if ($(`revDecayVal${s}`)) $(`revDecayVal${s}`).textContent = `${r.decaySec.toFixed(2)}s`;
    if ($(`revPre${s}`)) $(`revPre${s}`).value = String(r.preDelayMs);
    if ($(`revPreVal${s}`)) $(`revPreVal${s}`).textContent = `${r.preDelayMs}ms`;
    if ($(`revDamp${s}`)) $(`revDamp${s}`).value = String(r.dampHz);
    if ($(`revDampVal${s}`)) $(`revDampVal${s}`).textContent = `${(r.dampHz / 1000).toFixed(1)}k`;
  });
}

function resetEqForDeck(idx) {
  eqRevState[idx].bands = PhaseCore.clampTenBandEq([]);
  eqRevState[idx].eqEnabled = true;
  eqRevState[idx].eqPreset = "flat";
  pushEqRevToDecks();
  saveEqRevPrefs();
  syncEqPageUi();
}

function resetReverbForDeck(idx) {
  eqRevState[idx].revPreset = "club";
  eqRevState[idx].reverb = PhaseCore.computeReverbParams({ enabled: true, decaySec: 1.35, preDelayMs: 18, dampHz: 5400, mix: 0 });
  pushEqRevToDecks();
  saveEqRevPrefs();
  syncEqPageUi();
}

function resetAllEqAndReverbs() {
  eqRevState = defaultEqRevState();
  pushEqRevToDecks();
  saveEqRevPrefs();
  syncEqPageUi();
  status("Reset 10-band EQ and Reverbs on Deck A & Deck B.");
}

[0, 1].forEach((idx) => {
  const s = idx === 0 ? "A" : "B";
  buildEqBank(idx);

  $(`eqPreset${s}`)?.addEventListener("change", (e) => {
    const pName = e.target.value;
    const presetArr = PhaseCore.EQ_PRESETS?.[pName];
    if (!presetArr) return;
    eqRevState[idx].eqPreset = pName;
    eqRevState[idx].bands = PhaseCore.clampTenBandEq(presetArr);
    pushEqRevToDecks();
    saveEqRevPrefs();
    syncEqPageUi();
  });

  $(`eqBypass${s}`)?.addEventListener("click", () => {
    eqRevState[idx].eqEnabled = !eqRevState[idx].eqEnabled;
    pushEqRevToDecks();
    saveEqRevPrefs();
    syncEqPageUi();
  });

  $(`eqReset${s}`)?.addEventListener("click", () => resetEqForDeck(idx));

  $(`revPreset${s}`)?.addEventListener("change", (e) => {
    const pName = e.target.value;
    const rp = PhaseCore.REVERB_PRESETS?.[pName];
    if (!rp) return;
    eqRevState[idx].revPreset = pName;
    eqRevState[idx].reverb = PhaseCore.computeReverbParams({ ...rp, enabled: true });
    pushEqRevToDecks();
    saveEqRevPrefs();
    syncEqPageUi();
  });

  $(`revEnable${s}`)?.addEventListener("click", () => {
    eqRevState[idx].reverb.enabled = !eqRevState[idx].reverb.enabled;
    pushEqRevToDecks();
    saveEqRevPrefs();
    syncEqPageUi();
  });

  $(`revReset${s}`)?.addEventListener("click", () => resetReverbForDeck(idx));

  const bindRevInput = (domId, prop) => {
    $(domId)?.addEventListener("input", (e) => {
      eqRevState[idx].reverb = PhaseCore.computeReverbParams({
        ...eqRevState[idx].reverb,
        [prop]: Number(e.target.value),
      });
      pushEqRevToDecks();
      saveEqRevPrefs();
      syncEqPageUi();
    });
  };
  bindRevInput(`revMix${s}`, "mix");
  bindRevInput(`revDecay${s}`, "decaySec");
  bindRevInput(`revPre${s}`, "preDelayMs");
  bindRevInput(`revDamp${s}`, "dampHz");
});

$("eqResetAllBtn")?.addEventListener("click", () => {
  [0, 1].forEach(resetEqForDeck);
  status("10-band EQ flattened on both decks.");
});
$("revResetAllBtn")?.addEventListener("click", () => {
  [0, 1].forEach(resetReverbForDeck);
  status("Studio Reverbs reset on both decks.");
});
$("eqRevResetAllBtn")?.addEventListener("click", resetAllEqAndReverbs);

pushEqRevToDecks();
syncEqPageUi();

/* ── 10. Customizable Layout Studio (Persisted) ── */
const LAYOUT_STORAGE_KEY = "phase_layout_prefs_v1";
const DEFAULT_LAYOUT = {
  order: "standard",
  preset: "pro",
  showWaveforms: true,
  showCarousel: true,
  showPlatterArt: true,
  showRowArt: true,
  showTelemetry: true,
  showCardHandles: true,
  skin: "Phase Dark",
  platterSize: "standard",
  fontScale: "1",
  waveSize: "standard",
};

function loadLayoutPrefs() {
  try {
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || "{}")) };
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}

let layoutPrefs = loadLayoutPrefs();

function applyLayoutPrefs() {
  phaseRoot.dataset.layoutOrder = layoutPrefs.order;
  phaseRoot.dataset.layoutPreset = layoutPrefs.preset;
  phaseRoot.dataset.platterSize = layoutPrefs.platterSize;
  phaseRoot.dataset.waveSize = layoutPrefs.waveSize;
  phaseRoot.style.setProperty("--ui-scale", layoutPrefs.fontScale || "1");
  phaseRoot.classList.toggle("is-hide-waves", !layoutPrefs.showWaveforms);
  phaseRoot.classList.toggle("is-hide-carousel", !layoutPrefs.showCarousel);
  phaseRoot.classList.toggle("is-hide-platter-art", !layoutPrefs.showPlatterArt);
  phaseRoot.classList.toggle("is-hide-row-art", !layoutPrefs.showRowArt);
  phaseRoot.classList.toggle("is-hide-telemetry", !layoutPrefs.showTelemetry);
  phaseRoot.classList.toggle("is-hide-card-handles", layoutPrefs.showCardHandles === false);

  if (layoutPrefs.skin && S("skin") !== layoutPrefs.skin) {
    window.PhaseSettings.set("skin", layoutPrefs.skin);
  } else {
    phaseRoot.setAttribute("data-skin", layoutPrefs.skin || "Phase Dark");
  }

  document.querySelectorAll("#layoutOrderBtns button").forEach((b) => {
    b.classList.toggle("active", b.dataset.order === layoutPrefs.order);
  });
  document.querySelectorAll("#layoutPresetBtns button").forEach((b) => {
    b.classList.toggle("active", b.dataset.preset === layoutPrefs.preset);
  });
  $("layShowWaveforms").checked = !!layoutPrefs.showWaveforms;
  $("layShowCarousel").checked = !!layoutPrefs.showCarousel;
  $("layShowPlatterArt").checked = !!layoutPrefs.showPlatterArt;
  $("layShowRowArt").checked = !!layoutPrefs.showRowArt;
  $("layShowTelemetry").checked = !!layoutPrefs.showTelemetry;
  if ($("layShowCardHandles")) $("layShowCardHandles").checked = layoutPrefs.showCardHandles !== false;
  $("laySkinSelect").value = layoutPrefs.skin;
  $("layPlatterSize").value = layoutPrefs.platterSize;
  $("layFontScale").value = layoutPrefs.fontScale;
  $("layWaveSize").value = layoutPrefs.waveSize;

  if (typeof applyAllCardPrefs === "function") applyAllCardPrefs();

  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layoutPrefs));
  } catch {}
}

document.querySelectorAll("#layoutOrderBtns button").forEach((b) => {
  b.onclick = () => {
    layoutPrefs.order = b.dataset.order;
    applyLayoutPrefs();
  };
});
document.querySelectorAll("#layoutPresetBtns button").forEach((b) => {
  b.onclick = () => {
    layoutPrefs.preset = b.dataset.preset;
    applyLayoutPrefs();
  };
});
$("layShowWaveforms").onchange = (e) => { layoutPrefs.showWaveforms = e.target.checked; applyLayoutPrefs(); };
$("layShowCarousel").onchange = (e) => { layoutPrefs.showCarousel = e.target.checked; applyLayoutPrefs(); };
$("layShowPlatterArt").onchange = (e) => { layoutPrefs.showPlatterArt = e.target.checked; applyLayoutPrefs(); };
$("layShowRowArt").onchange = (e) => { layoutPrefs.showRowArt = e.target.checked; applyLayoutPrefs(); };
$("layShowTelemetry").onchange = (e) => { layoutPrefs.showTelemetry = e.target.checked; applyLayoutPrefs(); };
$("layShowCardHandles")?.addEventListener("change", (e) => { layoutPrefs.showCardHandles = e.target.checked; applyLayoutPrefs(); });
$("laySkinSelect").onchange = (e) => { layoutPrefs.skin = e.target.value; applyLayoutPrefs(); };
$("layPlatterSize").onchange = (e) => { layoutPrefs.platterSize = e.target.value; applyLayoutPrefs(); };
$("layFontScale").onchange = (e) => { layoutPrefs.fontScale = e.target.value; applyLayoutPrefs(); };
$("layWaveSize").onchange = (e) => { layoutPrefs.waveSize = e.target.value; applyLayoutPrefs(); };
$("layoutResetBtn").onclick = () => {
  layoutPrefs = { ...DEFAULT_LAYOUT };
  applyLayoutPrefs();
};

/* ── 10b. Universal Resizable & Customizable Card Engine ── */
const CARD_PREFS_KEY = "phase_card_prefs_v1";
function loadCardPrefs() {
  try {
    return JSON.parse(localStorage.getItem(CARD_PREFS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}
let cardPrefs = loadCardPrefs();
let activePopoverCardId = null;

function saveCardPrefs() {
  try {
    localStorage.setItem(CARD_PREFS_KEY, JSON.stringify(cardPrefs));
  } catch {}
}

function getCardPref(id) {
  return cardPrefs[id] || {};
}

function setCardPref(id, patch) {
  const merged = PhaseCore.clampCardDimensions({ ...getCardPref(id), ...patch });
  cardPrefs[id] = merged;
  saveCardPrefs();
  applyAllCardPrefs();
}

function resetSingleCardPref(id) {
  delete cardPrefs[id];
  saveCardPrefs();
  applyAllCardPrefs();
}

function applyAllCardPrefs(refreshManager = true) {
  const perfSlots = {
    standard: ["deckA", "mixer", "deckB"],
    reverse: ["deckB", "mixer", "deckA"],
    "mixer-left": ["mixer", "deckA", "deckB"],
    "mixer-right": ["deckA", "deckB", "mixer"],
  }[layoutPrefs.order || "standard"] || ["deckA", "mixer", "deckB"];

  const baseWeight = id => getCardPref(id).hidden ? 0 : id === "mixer" ? 392 : 640;
  perfSlots.forEach((id, i) => {
    const scale = getCardPref(id).widthScale ?? 1;
    phaseRoot.style.setProperty(`--perf-col-${i + 1}`, `${Math.round(baseWeight(id) * scale)}fr`);
  });

  const cScale = getCardPref("carousel").hidden ? 0 : getCardPref("carousel").widthScale ?? 1;
  const bScale = getCardPref("browser").hidden ? 0 : getCardPref("browser").widthScale ?? 1;
  phaseRoot.style.setProperty("--col-carousel", `${Math.round(610 * cScale)}fr`);
  phaseRoot.style.setProperty("--col-browser", `${Math.round(1062 * bScale)}fr`);

  phaseRoot.style.setProperty("--yt-height", getCardPref("ytDeckA").heightPx ? getCardPref("ytDeckA").heightPx+"px" : "");
  const ytDeckScale = ((getCardPref("ytDeckA").widthScale ?? 1) + (getCardPref("ytDeckB").widthScale ?? 1)) / 2;
  const ytQueueScale = getCardPref("ytQueue").widthScale ?? 1;
  const ytPct = Math.max(20, Math.min(50, Math.round(40 * ytDeckScale / ytQueueScale)));
  phaseRoot.style.setProperty("--col-yt-decks", `${ytPct}%`);
  phaseRoot.style.setProperty("--col-yt-queue", `${(1.38 * ytQueueScale).toFixed(2)}fr`);

  phaseRoot.style.setProperty("--col-eq-a", `${(1 * (getCardPref("eqDeckA").widthScale ?? 1)).toFixed(2)}fr`);
  phaseRoot.style.setProperty("--col-eq-b", `${(1 * (getCardPref("eqDeckB").widthScale ?? 1)).toFixed(2)}fr`);

  phaseRoot.style.setProperty("--col-fx-a", `${(1 * (getCardPref("fxPadA").widthScale ?? 1)).toFixed(2)}fr`);
  phaseRoot.style.setProperty("--col-fx-b", `${(1 * (getCardPref("fxPadB").widthScale ?? 1)).toFixed(2)}fr`);
  phaseRoot.style.setProperty("--col-fx-sampler", `${(1.1 * (getCardPref("fxSampler").widthScale ?? 1)).toFixed(2)}fr`);

  const ovH = getCardPref("overview").heightPx;
  const dkH = Math.max(getCardPref("deckA").heightPx || 0, getCardPref("deckB").heightPx || 0, getCardPref("mixer").heightPx || 0);
  const lbH = Math.max(getCardPref("carousel").heightPx || 0, getCardPref("browser").heightPx || 0);
  if (ovH) phaseRoot.style.setProperty("--row-waves", `${ovH}fr`);
  else phaseRoot.style.removeProperty("--row-waves");
  if (dkH) phaseRoot.style.setProperty("--row-decks", `${dkH}fr`);
  else phaseRoot.style.removeProperty("--row-decks");
  if (lbH) phaseRoot.style.setProperty("--row-lib", `${lbH}fr`);
  else phaseRoot.style.removeProperty("--row-lib");

  document.querySelectorAll("[data-card-id]").forEach((el) => {
    const id = el.dataset.cardId;
    const pref = getCardPref(id);
    el.classList.toggle("card-compact", !!pref.compact);
    el.classList.toggle("card-user-hidden", !!pref.hidden);
    if (pref.accent) el.dataset.cardAccent = pref.accent;
    else delete el.dataset.cardAccent;

    const isRootRowCard = ["overview", "deckA", "mixer", "deckB", "carousel", "browser"].includes(id);
    if (!isRootRowCard) {
      if (pref.heightPx) {
        el.style.minHeight = `min(${pref.heightPx}px, 75vh)`;
        if (el.classList.contains("yt-deck-slot")) el.style.flex = `0 0 ${pref.heightPx}px`;
      } else {
        el.style.minHeight = "";
        if (el.classList.contains("yt-deck-slot")) el.style.flex = "";
      }
      if (el.classList.contains("layout-card") && pref.widthScale && pref.widthScale > 1.25) {
        el.style.gridColumn = "span 2";
      } else if (el.classList.contains("layout-card")) {
        el.style.gridColumn = "";
      }
    }
  });

  for (const el of document.querySelectorAll("[data-local-pane]")) {
    const p = getCardPref(el.dataset.cardId);
    const base = Number(el.dataset.localPane);
    el.parentElement.style.setProperty("--sidebar-size", p.hidden ? "0px" : `min(${Math.round(base * (p.widthScale ?? 1))}px, 46%)`);
    el.style.height = p.heightPx ? `min(${p.heightPx}px, 70vh)` : "";
  }
  if (refreshManager) renderLayoutCardManager();
}

function renderLayoutCardManager() {
  const mgr = $("layoutCardManager");
  if (!mgr) return;
  mgr.replaceChildren();
  document.querySelectorAll("[data-card-id]").forEach((el) => {
    const id = el.dataset.cardId;
    const label = el.dataset.cardLabel || id;
    const pref = getCardPref(id);
    const row = document.createElement("div");
    row.className = "card-mgr-item";
    const title = document.createElement("span");
    title.textContent = label;
    const btnWrap = document.createElement("div");
    btnWrap.style.display = "flex";
    btnWrap.style.gap = "4px";
    const visBtn = document.createElement("button");
    visBtn.type = "button";
    visBtn.className = pref.hidden ? "off" : "";
    visBtn.textContent = pref.hidden ? "Show" : "Hide";
    visBtn.onclick = () => setCardPref(id, { hidden: !pref.hidden });
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "Edit";
    editBtn.onclick = (ev) => openCardPopover(id, ev.currentTarget);
    btnWrap.append(visBtn, editBtn);
    row.append(title, btnWrap);
    mgr.append(row);
  });
}

function openCardPopover(cardId, anchorEl) {
  const pop = $("cardCustomizePopover");
  const target = document.querySelector(`[data-card-id="${cardId}"]`);
  if (!pop || !target) return;
  activePopoverCardId = cardId;
  const pref = getCardPref(cardId);
  $("cardPopTitle").textContent = target.dataset.cardLabel || cardId;
  const wScale = pref.widthScale ?? 1;
  $("cardPopWidth").value = String(wScale);
  $("cardPopWVal").textContent = `${Math.round(wScale * 100)}%`;
  const hasH = typeof pref.heightPx === "number" && pref.heightPx > 0;
  $("cardPopAutoHeight").checked = !hasH;
  $("cardPopHeight").disabled = !hasH;
  $("cardPopHeight").value = String(hasH ? pref.heightPx : Math.round(target.getBoundingClientRect().height || 240));
  $("cardPopHVal").textContent = hasH ? `${pref.heightPx}px` : "Auto";
  $("cardPopCompact").checked = !!pref.compact;
  $("cardPopAccent").value = pref.accent || "";
  $("cardPopHide").textContent = pref.hidden ? "Show Card" : "Hide Card";

  pop.hidden = false;
  const r = anchorEl.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - 260, r.right - 248));
  const top = Math.max(8, Math.min(window.innerHeight - 280, r.top - 260));
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function attachCardHandles() {
  document.querySelectorAll("[data-card-id]").forEach((el) => {
    const id = el.dataset.cardId;
    if (el.querySelector(":scope > .card-cfg-btn")) return;

    const cfg = document.createElement("button");
    cfg.type = "button";
    cfg.className = "card-cfg-btn";
    cfg.textContent = "⚙";
    cfg.title = `Customize ${el.dataset.cardLabel || id} card`;
    cfg.setAttribute("aria-label", `Customize ${el.dataset.cardLabel || id} card`);
    cfg.onclick = (e) => {
      e.stopPropagation();
      openCardPopover(id, cfg);
    };

    el.append(cfg);
    const sides = ["carousel", "browser", "sources", "manualNav", "settingsNav", "ytQueue", "history"];
    const axes = id === "overview" || id === "ytDeckA" ? ["y"] :
      id === "ytDeckB" ? [] : ["x", "y"];
    axes.forEach(axis => {
      const key = axis === "x" ? "widthScale" : "heightPx";
      new Resizable(el, axis, {
        reverse: axis === "x" && ["ytQueue"].includes(id),
        read: () => ({ ...getCardPref(id) }),
        update: (pref, size, delta) => {
          const value = axis === "x" ? (pref.widthScale ?? 1) * (1 + 2 * delta / Math.max(1, size))
            : Math.min(innerHeight * 0.75, (pref.heightPx ?? size) + delta);
          cardPrefs[id] = PhaseCore.clampCardDimensions({ ...pref, [key]: value });
          applyAllCardPrefs(false);
        },
        commit: () => { saveCardPrefs(); renderLayoutCardManager(); },
        reset: () => { delete getCardPref(id)[key]; saveCardPrefs(); applyAllCardPrefs(); },
        collapse: sides.includes(id) ? () => setCardPref(id, { hidden: true }) : null
      });
    });
  });
}

$("cardPopClose")?.addEventListener("click", () => { $("cardCustomizePopover").hidden = true; });
$("cardPopWidth")?.addEventListener("input", (e) => {
  if (!activePopoverCardId) return;
  const val = Number(e.target.value);
  $("cardPopWVal").textContent = `${Math.round(val * 100)}%`;
  setCardPref(activePopoverCardId, { widthScale: val });
});
$("cardPopAutoHeight")?.addEventListener("change", (e) => {
  if (!activePopoverCardId) return;
  const auto = e.target.checked;
  $("cardPopHeight").disabled = auto;
  if (auto) {
    $("cardPopHVal").textContent = "Auto";
    setCardPref(activePopoverCardId, { heightPx: null });
  } else {
    const h = Number($("cardPopHeight").value || 240);
    $("cardPopHVal").textContent = `${h}px`;
    setCardPref(activePopoverCardId, { heightPx: h });
  }
});
$("cardPopHeight")?.addEventListener("input", (e) => {
  if (!activePopoverCardId || $("cardPopAutoHeight")?.checked) return;
  const h = Number(e.target.value);
  $("cardPopHVal").textContent = `${h}px`;
  setCardPref(activePopoverCardId, { heightPx: h });
});
$("cardPopCompact")?.addEventListener("change", (e) => {
  if (activePopoverCardId) setCardPref(activePopoverCardId, { compact: e.target.checked });
});
$("cardPopAccent")?.addEventListener("change", (e) => {
  if (activePopoverCardId) setCardPref(activePopoverCardId, { accent: e.target.value });
});
$("cardPopHide")?.addEventListener("click", () => {
  if (!activePopoverCardId) return;
  const cur = !!getCardPref(activePopoverCardId).hidden;
  setCardPref(activePopoverCardId, { hidden: !cur });
  $("cardCustomizePopover").hidden = true;
});
$("cardPopReset")?.addEventListener("click", () => {
  if (!activePopoverCardId) return;
  resetSingleCardPref(activePopoverCardId);
  $("cardCustomizePopover").hidden = true;
});
$("cardsResetAllBtn")?.addEventListener("click", () => {
  cardPrefs = {};
  saveCardPrefs();
  applyAllCardPrefs();
  status("All card sizes & custom styles reset.");
});
$("resetLayoutOnlyBtn")?.addEventListener("click", () => {
  layoutPrefs = { ...DEFAULT_LAYOUT };
  applyLayoutPrefs();
  status("Console layout & skin reset to default.");
});
$("resetKeymapOnlyBtn")?.addEventListener("click", () => {
  resetKeymapDefaults("All keyboard shortcuts reset to defaults.");
});
$("resetEqReverbOnlyBtn")?.addEventListener("click", resetAllEqAndReverbs);
$("resetSettingsOnlyBtn")?.addEventListener("click", () => {
  window.PhaseSettings.resetAll();
  if ($("settingsSearch")) $("settingsSearch").value = "";
  renderSettingsTabs();
  renderSettingsBody();
  status("All Phase Settings restored to defaults.");
});
$("workspaceFactoryResetBtn")?.addEventListener("click", () => {
  cardPrefs = {};
  saveCardPrefs();
  layoutPrefs = { ...DEFAULT_LAYOUT };
  applyLayoutPrefs();
  resetKeymapDefaults("Workspace defaults restored.");
  resetAllEqAndReverbs();
  window.PhaseSettings.resetAll();
  if ($("settingsSearch")) $("settingsSearch").value = "";
  renderSettingsTabs();
  renderSettingsBody();
  $("fxResetAllBtn")?.click();
  setMasterVolume(0.85, false);
  instantUnmute();
  status("Factory reset complete: workspace cards, layout, keys, EQ/Reverb, and preferences restored.");
});
document.addEventListener("pointerdown", (e) => {
  const pop = $("cardCustomizePopover");
  if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest?.(".card-cfg-btn")) {
    pop.hidden = true;
  }
});

// Keep handles outside containers whose contents are rebuilt by the view.
for (const [id, card, label, width] of [["manualToc","manualNav","Manual chapters",260],["settingsTabs","settingsNav","Settings categories",230]]) {
  const content = $(id);
  if (!content) continue;
  const frame = document.createElement("aside");
  Object.assign(frame.dataset, { cardId: card, cardLabel: label, localPane: width });
  content.before(frame); frame.append(content);
}
$("browserTree").dataset.localPane = "170";
$("historyPanel").dataset.localPane = "400";
attachCardHandles();
applyLayoutPrefs();

/* ── 11. Live Video Mixing + Lenlu Logo Visualizer inside #karaoke ── */
const logoImg = new Image();
logoImg.src = "/icon.png";
let videoTick = 0;

function drawVideoMixer() {
  if (!$("karaoke")?.open) return;
  const cv = $("videoMixCanvas");
  if (!cv) return;
  const g = cv.getContext("2d");
  const w = cv.width;
  const h = cv.height;
  videoTick += 0.04;

  const xf = Number($("videoXfRange").value || 0.5);
  const tr = $("videoTransitionSel")?.value || "Fade";
  const fx = $("videoFxSel")?.value || "Spectrum";
  g.fillStyle = "#070809";
  g.fillRect(0, 0, w, h);

  // Deck A visual layer (respecting Fade/Wipe/Zoom/Pulse transitions)
  g.save();
  if (tr === "Wipe") {
    g.beginPath();
    g.rect(0, 0, w * (1 - xf), h);
    g.clip();
  } else if (tr === "Zoom") {
    const sA = 1 + xf * 0.45;
    g.translate(w / 2, h / 2);
    g.scale(sA, sA);
    g.translate(-w / 2, -h / 2);
    g.globalAlpha = 1 - xf * 0.85;
  } else if (tr === "Pulse") {
    g.globalAlpha = (1 - xf * 0.75) * (0.7 + 0.3 * Math.sin(videoTick * 3));
  } else {
    g.globalAlpha = 1 - xf * 0.85;
  }
  for (let i = 0; i < 24; i++) {
    const bh = 24 + Math.abs(Math.sin(videoTick + i * 0.45)) * (decks[0]?.node ? 160 : 48);
    g.fillStyle = "#25e5fe";
    g.fillRect(i * (w / 24), h / 2 - bh / 2, w / 28, bh);
  }
  g.restore();

  // Deck B visual layer
  g.save();
  if (tr === "Wipe") {
    g.beginPath();
    g.rect(w * (1 - xf), 0, w * xf, h);
    g.clip();
  } else if (tr === "Zoom") {
    const sB = 0.65 + xf * 0.45;
    g.translate(w / 2, h / 2);
    g.scale(sB, sB);
    g.translate(-w / 2, -h / 2);
    g.globalAlpha = xf;
  } else if (tr === "Pulse") {
    g.globalAlpha = xf * (0.7 + 0.3 * Math.cos(videoTick * 3));
  } else {
    g.globalAlpha = xf;
  }
  for (let r = 1; r <= 7; r++) {
    g.strokeStyle = "#fa9a39";
    g.lineWidth = 3;
    g.beginPath();
    const rad = r * 28 + (decks[1]?.node ? Math.sin(videoTick * 2 + r) * 16 : 0);
    g.arc(w / 2, h / 2, Math.max(10, rad), videoTick + r, videoTick + r + Math.PI * 1.4);
    g.stroke();
  }
  g.restore();

  // Video FX Layer
  if (fx === "Tunnel") {
    g.save();
    for (let ring = 1; ring <= 8; ring++) {
      const z = ((videoTick * 40 + ring * 45) % 360);
      g.strokeStyle = `rgba(37, 229, 254, ${(1 - z / 360) * 0.35})`;
      g.lineWidth = 2;
      g.strokeRect(w / 2 - z, h / 2 - z * 0.52, z * 2, z * 1.04);
    }
    g.restore();
  } else if (fx === "Kaleido") {
    g.save();
    g.translate(w / 2, h / 2);
    for (let k = 0; k < 8; k++) {
      g.rotate(Math.PI / 4);
      g.strokeStyle = k % 2 === 0 ? "rgba(37,229,254,0.28)" : "rgba(250,154,57,0.28)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(140 + Math.sin(videoTick * 2 + k) * 35, 36);
      g.stroke();
    }
    g.restore();
  }

  if ($("videoLogoCheck").checked && logoImg.complete) {
    g.drawImage(logoImg, w - 58, 16, 42, 42);
  }
}

let lastVideoTs = 0;
function videoLoop(ts) {
  if (!document.hidden && $("karaoke")?.open && ts - lastVideoTs >= 40) {
    lastVideoTs = ts;
    drawVideoMixer();
  }
  requestAnimationFrame(videoLoop);
}
requestAnimationFrame(videoLoop);

/* ── 12. Full Settings Studio Modal ── */
let activeSettingsTab = window.PhaseSettings.CATEGORIES[0].id;

function applySettingToUI(key) {
  if (key === "skin" || key === "*") {
    const sVal = S("skin") || "Phase Dark";
    phaseRoot.setAttribute("data-skin", sVal);
    if (layoutPrefs.skin !== sVal) {
      layoutPrefs.skin = sVal;
      if ($("laySkinSelect")) $("laySkinSelect").value = sVal;
      try { localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layoutPrefs)); } catch {}
    }
  }
  if (key === "clockDisplay" || key === "*") updateHeaderClock();
  if (key === "crossfaderCurve" || key === "crossfaderHamster" || key === "crossfaderDisable" || key === "*") {
    crossfade(currentCrossValue);
  }
  if (
    key === "equalizerLowFrequency" ||
    key === "equalizerMidFrequency" ||
    key === "equalizerHighFrequency" ||
    key === "filterDefaultResonance" ||
    key === "faderCurve" ||
    key === "levelfaderHamster" ||
    key === "*"
  ) {
    decks.forEach((d) => d.applyAudioSettings?.());
  }
  if (key === "displayTime" || key === "*") decks.forEach((d) => d.draw(true));
}

function renderSettingsTabs() {
  const nav = $("settingsTabs");
  nav.replaceChildren();
  window.PhaseSettings.CATEGORIES.forEach((cat) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${cat.title} (${cat.items.length})`;
    b.classList.toggle("active", activeSettingsTab === cat.id && !$("settingsSearch").value.trim());
    b.onclick = () => {
      $("settingsSearch").value = "";
      activeSettingsTab = cat.id;
      renderSettingsTabs();
      renderSettingsBody();
    };
    nav.append(b);
  });
}

function renderSettingsBody() {
  const body = $("settingsBody");
  body.replaceChildren();
  const q = $("settingsSearch").value.trim().toLowerCase();
  const list = q
    ? window.PhaseSettings.CATEGORIES.flatMap((c) => c.items.filter((i) => i.key.toLowerCase().includes(q) || i.label.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)))
    : (window.PhaseSettings.CATEGORIES.find((c) => c.id === activeSettingsTab)?.items || []);

  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "settings-empty";
    empty.innerHTML = `<span>No settings match "${PhaseCore.escapeHtml(q)}".</span>`;
    const clr = document.createElement("button");
    clr.type = "button";
    clr.textContent = "Clear Filter";
    clr.onclick = () => {
      $("settingsSearch").value = "";
      renderSettingsTabs();
      renderSettingsBody();
    };
    empty.append(clr);
    body.append(empty);
    return;
  }

  list.forEach((item) => {
    const row = document.createElement("div");
    row.className = "setting-row";
    const info = document.createElement("div");
    info.innerHTML = `<strong>${PhaseCore.escapeHtml(item.label)}</strong>${item.desc ? `<small>${PhaseCore.escapeHtml(item.desc)}</small>` : ""}`;

    const cur = window.PhaseSettings.get(item.key);
    let ctrl;
    if (item.type === "info") {
      ctrl = document.createElement("span");
      ctrl.className = "setting-info-pill";
      ctrl.textContent = String(item.def || "");
    } else if (item.type === "action") {
      ctrl = document.createElement("button");
      ctrl.type = "button";
      ctrl.className = "setting-action-btn";
      ctrl.textContent = item.buttonLabel || "Open";
      ctrl.onclick = () => {
        $("settingsDialog").close();
        if (item.actionId === "openKeymap") openKeymapModal();
        else if (item.actionId === "openLayoutReset") switchWorkspacePage("Layout");
      };
    } else if (item.type === "bool") {
      ctrl = document.createElement("input");
      ctrl.type = "checkbox";
      ctrl.checked = !!cur;
      ctrl.style.width = "18px";
      ctrl.style.height = "18px";
      ctrl.style.justifySelf = "end";
      ctrl.onchange = () => window.PhaseSettings.set(item.key, ctrl.checked);
    } else if (item.type === "select") {
      ctrl = document.createElement("select");
      item.options.forEach((opt) => ctrl.add(new Option(opt, opt, false, opt === cur)));
      ctrl.onchange = () => window.PhaseSettings.set(item.key, ctrl.value);
    } else if (item.type === "number") {
      ctrl = document.createElement("input");
      ctrl.type = "number";
      ctrl.min = item.min;
      ctrl.max = item.max;
      ctrl.step = item.step;
      ctrl.value = cur;
      ctrl.onchange = () => {
        const value = ctrl.value === "" ? item.def : Math.max(item.min,Math.min(item.max,Number(ctrl.value)));
        ctrl.value = value;
        window.PhaseSettings.set(item.key, value);
      };
    } else {
      ctrl = document.createElement("input");
      ctrl.type = "text";
      ctrl.value = StudioDialogs.friendly(cur);
      ctrl.onchange = () => { ctrl.value = StudioDialogs.friendly(ctrl.value); window.PhaseSettings.set(item.key, ctrl.value); };
    }

    row.append(info, ctrl);
    body.append(row);
  });
}

window.PhaseSettings.onChange((k) => applySettingToUI(k));
applySettingToUI("*");

$("settingsOpen").onclick = () => {
  renderSettingsTabs();
  renderSettingsBody();
  $("settingsDialog").showModal();
};
$("settingsSearch").oninput = () => {
  renderSettingsTabs();
  renderSettingsBody();
};
$("settingsResetBtn").onclick = () => {
  window.PhaseSettings.resetAll();
  if ($("settingsSearch")) $("settingsSearch").value = "";
  renderSettingsTabs();
  renderSettingsBody();
};
$("settingsOpenManualBtn")?.addEventListener("click", () => {
  $("settingsDialog").close();
  switchWorkspacePage("Manual");
});

/* ── 13. About Modal & User Manual Link ── */
let aboutBuilt = false;
$("brand").onclick = () => {
  $("about").showModal();
  if (!aboutBuilt) {
    aboutBuilt = true;
    DeckPro.outline(
      "outlineHost",
      "Phase · Built by Arunesh · Lenlu Groups",
      [
        "Drag & Drop Decks",
        "- Drag cover art or library rows onto Deck A / B",
        "10-Band EQ & Reverbs",
        "- Dedicated per-deck 10-band EQ & convolution reverbs",
        "YouTube & Manual",
        "- Mix YouTube unmuted at 100%, customize cards & shortcuts",
      ],
      (row) => {
        $("about").close();
        if (row <= 1) switchWorkspacePage("Decks");
        else if (row <= 3) switchWorkspacePage("EQ");
        else switchWorkspacePage("Manual");
      }
    );
  }
};
$("aboutOpenManualBtn")?.addEventListener("click", () => {
  $("about").close();
  switchWorkspacePage("Manual");
});

// The menu holds track objects, so sorting the table cannot retarget an action.
(() => {
  const menu = document.createElement("div");
  menu.className = "track-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  phaseRoot.append(menu);
  let origin;
  function close() {
    menu.hidden = true;
    menu.replaceChildren();
  }
  function action(label, run, danger = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role","menuitem");
    button.textContent = label;
    if (danger) button.className = "danger";
    button.onclick = () => { close(); run(); };
    menu.append(button);
  }
  function removeTrack(track) {
    const i = library.indexOf(track);
    if (i < 0) return;
    library.splice(i,1);
    if (selectedTrack === track) selectedTrack = library[Math.min(i,library.length-1)] || null;
    activeCarouselIndex = Math.max(0,library.indexOf(selectedTrack));
    refreshCarousel(); render(); pushRemoteState();
    status("Removed from library. Original file kept.");
  }
  document.addEventListener("contextmenu", e => {
    close();
    const sample = e.target.closest("[data-sample-name]");
    if (isEditableTarget(e.target) || (e.target.closest("dialog") && !sample)) return;
    (e.target.closest("dialog") || phaseRoot).append(menu);
    const row = e.target.closest("[data-track-index]");
    const yt = e.target.closest("[data-video-id]");
    const slot = e.target.closest("[data-yt-deck],.deck[data-deck]");
    const index = slot ? Number(slot.dataset.ytDeck ?? (slot.dataset.deck === "a" ? 0 : 1)) : -1;
    const deck = decks[index];
    if (slot?.hasAttribute("data-yt-deck") && !deck.track?.youtubeId) return;
    const track = row ? library[Number(row.dataset.trackIndex)] :
      e.target.closest("#coverCarousel") ? library[activeCarouselIndex] : deck?.track;
    if (sample) {
      const name = sample.dataset.sampleName;
      action("Load sample", () => {targetImportPad = name; $("samplerFileInput").click();});
      action("Stop sample", () => stopPadEntry(name));
      if (customPadBuffers.has(name)) {
        for (const i of [0,1]) action("Load on Deck " + deckName(i), () => {
          const buffer = customPadBuffers.get(name);
          const track = library.find(t=>t.buffer===buffer) ||
            {name,artist:"Sampler",genre:"Sample",buffer,bpm:analyzeBpmFromBuffer(buffer),key:estimateKey(name)};
          if (!library.includes(track)) { add(track); refreshCarousel(); }
          decks[i].load(track);
        });
        action("Delete custom sample", () => { stopPadEntry(name); sample.dispatchEvent(new MouseEvent("click",{altKey:true})); },true);
      }
    } else if (deck?.padMode === "cue" && e.target.closest(".pads button") && track) {
      const pad = e.target.closest(".pads button");
      action("Set or recall cue", () => pad.click());
      action("Delete cue", () => pad.dispatchEvent(new MouseEvent("click",{shiftKey:true})),true);
    } else if (yt) {
      const videoId = yt.dataset.videoId;
      for (const i of [0,1]) action("Load on Deck " + deckName(i), () => resolveAndLoadYouTube(videoId,String(i)));
      if (yt.closest("#ytSavedList")) {
        action("Delete from queue", () => { yt.querySelector("[data-yt-del]").click(); render(); }, true);
      } else {
        action("Add to mix queue", () => yt.querySelector("[data-yt-q]").click());
        action("Hide result", () => { ytSearchItems = ytSearchItems.filter(t => t.id !== videoId); yt.remove(); });
      }
    } else if (track) {
      if (deck) {
        action(deck.node ? "Pause" : "Play", () => deck.node ? deck.stop() : deck.play());
        action("Move to Deck " + deckName(1-index), () => {
          const target = decks[1-index], position = deck.pos(), playing = !!deck.node;
          target.stop(); deck.unload(); target.load(track); target.seek(position);
          if (playing) target.play();
        });
        action("Unload deck", () => deck.unload(), true);
      } else {
        for (const i of [0,1]) action("Load on Deck " + deckName(i), () => decks[i].load(track));
        action(track.fav ? "Remove from favorites" : "Add to favorites", () => { track.fav = !track.fav; render(); });
        action("Delete from library", () => removeTrack(track), true);
      }
    } else if (slot && selectedTrack) {
      action("Load selected track", () => deck.load(selectedTrack));
    } else if (e.target.closest("#librarySection")) {
      action("Import tracks", () => $("files").click());
      action("Search library", () => $("search").focus());
    } else return;
    e.preventDefault();
    origin = document.activeElement;
    menu.hidden = false;
    menu.style.left = Math.max(4, Math.min(e.clientX,innerWidth-menu.offsetWidth-8))+"px";
    menu.style.top = Math.max(4, Math.min(e.clientY,innerHeight-menu.offsetHeight-8))+"px";
    menu.firstElementChild.focus({preventScroll:true});
  });
  document.addEventListener("pointerdown", e => { if (!menu.contains(e.target)) close(); },true);
  window.addEventListener("blur",close);
  window.addEventListener("resize",close);
  document.addEventListener("wheel",close,{passive:true,capture:true});
  menu.onkeydown = e => {
    if (e.key === "Escape" || e.key === "Tab") { close(); origin?.focus(); }
    else if (e.key === "ArrowDown") (e.target.nextElementSibling || menu.firstElementChild).focus();
    else if (e.key === "ArrowUp") (e.target.previousElementSibling || menu.lastElementChild).focus();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
})();
