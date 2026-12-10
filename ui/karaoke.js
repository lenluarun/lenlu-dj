"use strict";
const singers = [];
let performanceEntry = null;
let demoLyricsPending = null;

const DEMO_LRC_TEXT = [
  "[00:00.00]Phase Stage Ready — Lights Up",
  "[00:03.00]Feel the bassline dropping through the floor",
  "[00:07.00]Cyan and Amber locked in four-by-four",
  "[00:11.00]Hands up in the booth, let the rhythm roll",
  "[00:15.00]Sync the crossfader and take control",
  "[00:20.00]Phase Engine Live — Sing Along!",
].join("\n");

function showSingers() {
  $("singers").replaceChildren();
  singers.forEach((entry, idx) => {
    const item = document.createElement("li");
    const row = document.createElement("div");
    row.className = "vk-singer-row";
    const span = document.createElement("span");
    span.textContent = `${entry.name} · ${entry.track.name}${entry.lyrics.length ? " (.LRC)" : ""}`;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "vk-singer-del";
    del.textContent = "✕";
    del.title = "Remove singer from queue";
    del.onclick = () => {
      singers.splice(idx, 1);
      showSingers();
    };
    row.append(span, del);
    item.append(row);
    $("singers").append(item);
  });
  $("nextSinger").disabled = !singers.length;
}

$("karaokeOpen").onclick = () => {
  $("karaokeTrack").replaceChildren(...library.map((track, i) => new Option(track.name, i)));
  showSingers();
  $("karaoke").showModal();
};

$("karaokeClose").onclick = () => $("karaoke").close();

$("lyricScreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $("karaoke").requestFullscreen();
  } catch (error) {
    status(error.message || "Fullscreen unavailable.");
  }
};

$("karaokeDemoLrc")?.addEventListener("click", () => {
  demoLyricsPending = PhaseCore.parseLrcLyrics(DEMO_LRC_TEXT);
  if (!performanceEntry) {
    performanceEntry = {
      name: "Stage Demo",
      track: decks[0]?.track || library[0],
      venue: "Main Room",
      key: decks[0]?.track?.key || "Am",
      lyrics: demoLyricsPending,
    };
    if (performanceEntry.track && !decks[0].track) decks[0].load(performanceEntry.track);
    if (!decks[0].node && decks[0].track) decks[0].play();
    $("onStage").textContent = `${performanceEntry.name} · ${performanceEntry.track?.name || "Deck A"} · Demo .LRC Active`;
  }
  status("Demo timed .LRC lyrics loaded.");
});

$("singerForm").onsubmit = async (e) => {
  e.preventDefault();
  const entry = {
    name: $("singer").value.trim(),
    track: library[$("karaokeTrack").value],
    venue: $("venue").value,
    key: $("songKey").value,
    lyrics: demoLyricsPending ? [...demoLyricsPending] : [],
  };
  if (!entry.name || !entry.track) return;
  const file = $("lyricFile").files[0];
  if (file) {
    try {
      entry.lyrics = PhaseCore.parseLrcLyrics(await file.text());
    } catch {
      status("Could not read the lyrics file.");
      return;
    }
    if (!entry.lyrics.length) {
      status("Choose an LRC file with timestamps.");
      return;
    }
  }
  demoLyricsPending = null;
  singers.push(entry);
  showSingers();
  $("singer").value = "";
  $("lyricFile").value = "";
};

$("nextSinger").onclick = () => {
  performanceEntry = singers.shift();
  if (!performanceEntry) return;
  decks[0].load(performanceEntry.track);
  decks[0].play();
  $("onStage").textContent = [performanceEntry.name, performanceEntry.track.name, performanceEntry.key, performanceEntry.venue]
    .filter(Boolean)
    .join(" · ");
  showSingers();
};

setInterval(() => {
  if (!$("karaoke").open) return;
  let words = "Load a karaoke singer or play decks for live visuals";
  if (performanceEntry && decks[0].track === performanceEntry.track) {
    if (performanceEntry.lyrics.length) {
      const line = PhaseCore.findActiveLyricLine(performanceEntry.lyrics, decks[0].pos(), "");
      words = line || `♪ ${performanceEntry.name} — ${performanceEntry.track.name} ♪`;
    } else {
      words = `♪ ${performanceEntry.name} — ${performanceEntry.track.name} (No .LRC file attached) ♪`;
    }
  } else if (decks[0]?.node || decks[1]?.node) {
    const active = decks[0]?.node ? decks[0].track : decks[1].track;
    words = active ? `NOW MIXING: ${active.name} — ${active.artist || "Lenlu DJ"}` : words;
  }
  if ($("lyricLine").textContent !== words) $("lyricLine").textContent = words;
}, 100);
