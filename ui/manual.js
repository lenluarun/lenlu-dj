"use strict";
(function () {
  const CHAPTERS = [
    {
      id: "quickstart",
      number: "01",
      title: "Quick Start & Audio Engine",
      subtitle: "First-run checklist, loading music, gain staging, and live mix recording.",
      blocks: [
        {
          type: "p",
          text: "Phase · Lenlu DJ is a dual-deck live mixing console built on Web Audio, real-time scrolling beat waveforms, 3D cover-flow browsing, stem isolation, multi-FX routing, embedded YouTube playback, a live video/karaoke stage, and a LAN QR remote control.",
        },
        {
          type: "steps",
          title: "Start Mixing in 60 Seconds",
          items: [
            "Check Master Volume in the center mixer (default 85%) and make sure none of the four red/green Mute buttons are engaged in Mute state.",
            "Click PLAY on Deck A (Cyan) — your first browser click automatically unlocks the Web Audio engine cleanly.",
            "Move the horizontal Crossfader toward the center or use Channel A & Channel B vertical faders to audition both decks.",
            "Click SYNC on Deck B to beat-match Deck B's BPM to Deck A, then blend smoothly with EQ knobs (LOW / MID / HI) and the Crossfader.",
            "Drag any audio file (.mp3, .wav, .flac, .opus, .aiff, .m4a) from your computer directly onto Deck A, Deck B, a waveform lane, or the Library table.",
          ],
        },
        {
          type: "callout",
          kind: "tip",
          title: "Recording Your Live Mix",
          text: "Click the red REC timer button at the far right of the top toolbar to start recording the post-limiter master output. Click REC again to stop and automatically download your mix file. Configure filename prefix, format (.webm / .mp4 / .wav), and bitrate in Setup → Automix, Network, Remote & Record.",
        },
      ],
    },
    {
      id: "toolbar",
      number: "02",
      title: "Top Toolbar & Workspace Navigation",
      subtitle: "Instant switching between all six workspace pages and studio modals.",
      blocks: [
        {
          type: "table",
          headers: ["Control", "Location", "Function"],
          rows: [
            ["Phase Brand Button", "Top-left", "Opens the About Phase DJ & Lenlu Groups credits dialog with quick navigation shortcuts and manual link."],
            ["Software Runtime", "Left of Nav", "Displays continuous elapsed session runtime (RUN HH:MM:SS) since launch."],
            ["Workspace Shuttle", "Center", "Switches between Decks, Library, YouTube, EQ, FX, Layout, and Manual without interrupting audio."],
            ["Pads", "Top-right", "Opens the 8-Pad Live Sampler modal with selectable trigger modes and custom audio loading."],
            ["Video", "Top-right", "Opens the Video Mixing & Karaoke Stage modal with .LRC lyric sync and visualizers."],
            ["Mic", "Top-right", "Toggles microphone talkover input and automatically ducks music decks by -8 dB while active."],
            ["Auto", "Top-right", "Engages Smart Automix, automatically cueing, beat-matching, and crossfading between Deck A and B."],
            ["QR", "Top-right", "Opens the Network Remote QR modal for controlling decks, faders, and Master Volume from a phone or second tab."],
            ["Keys (?)", "Top-right", "Opens the Keyboard Shortcut Editor (also accessible via Setup & Layout) with duplicate-key protection."],
            ["Setup", "Top-right", "Opens Settings Studio across 6 tabs (Developer & Credits, Transport, Loops/FX, Skins, Audio/Video, Automix/Network)."],
            ["Audio (Native)", "Top-right (PyWebView)", "Appears when running inside the native desktop audio bridge to route independent Master & Headphone hardware channel pairs."],
            ["REC Timer", "Far-right", "Starts/stops live stereo mix capture and displays elapsed recording duration (HH:MM:SS)."],
          ],
        },
      ],
    },
    {
      id: "waveforms",
      number: "03",
      title: "Scrolling Waveforms & Beat Grid",
      subtitle: "Visualizing frequencies, scrubbing timelines, and reading beat alignment.",
      blocks: [
        {
          type: "p",
          text: "Directly below the top toolbar sits the dual-deck scrolling waveform scope centered on the crisp white playhead line. The top lane corresponds to Deck A and the bottom lane corresponds to Deck B.",
        },
        {
          type: "table",
          headers: ["Element", "Behavior & Visual Meaning"],
          rows: [
            ["RGB Spectrum Colors", "Warm Orange indicates low-frequency bass/kicks, Emerald Green shows vocals/midrange, and Deck Accent (Cyan/Amber) highlights hi-hats/transients."],
            ["Other Waveform Modes", "Switch between RGB Spectrum, Blue/Orange, 3-Band, or Monochrome in Setup → Skins, Waveforms & Display → skinWaveformType."],
            ["Center Playhead Line", "Exact instantaneous playback position. Drag left or right anywhere inside a waveform lane to scratch/scrub."],
            ["4-Beat LED Dots", "Located under each lane's A/B badge; pulses through beats 1-2-3-4 in real time while a deck is playing."],
            ["Hot Cue Flags", "Numbered flags (1–4) appear directly on the waveform timeline at saved Hot Cue timestamps."],
            ["Active Loop Shading", "Highlights the active loop region across the waveform between Loop In and Loop Out boundaries."],
            ["Drag-to-Load", "Drop any library row, carousel sleeve, or desktop audio file onto a waveform lane to load that deck immediately."],
          ],
        },
      ],
    },
    {
      id: "decks",
      number: "04",
      title: "Dual Performance Decks (A & B)",
      subtitle: "Transport controls, jog platter physics, Slip mode, pitch/keylock, and beat telemetry.",
      blocks: [
        {
          type: "table",
          headers: ["Deck Control", "How It Works"],
          rows: [
            ["Source Tag (SYN / FILE / YT)", "Shows whether the loaded track is a built-in synth demo (SYN), imported local file (FILE), or resolved YouTube track (YT)."],
            ["Musical Key & Editable BPM", "Click the BPM number to type an exact tempo (20–400 BPM). Press Enter or click outside to apply immediately."],
            ["SYNC", "Instantly matches this deck's BPM and playback rate to the opposite deck."],
            ["MT (Master Tempo)", "Preserves harmonic pitch stability and keylock status while shifting tempo."],
            ["Time Display", "Click/configure in Setup → displayTime to toggle between Remaining (-MM:SS.t) and Elapsed (MM:SS.t)."],
            ["Track Progress Bar", "Full-track overview bar below the deck header. Click or drag anywhere along it to jump instantly."],
            ["Jog Platter", "Drag horizontally to scrub (Vinyl scratch mode) or pitch-bend (CDJ mode). Arrow Left/Right keys scrub cleanly when focused."],
            ["SLIP", "When engaged, the timeline advances silently in the background while you scratch or hold a Loop Roll, snapping back seamlessly on release."],
            ["VNL / CDJ", "Switches jog wheel behavior between Vinyl Touch Scratch (VNL) and CDJ Pitch Bend (CDJ)."],
            ["Pitch - / ±8% / +", "Nudges tempo by ±0.5 BPM. Click the ±8% pill to cycle pitch slider range between ±8%, ±16%, and ±50%."],
            ["QNT (Quantize)", "Snaps hot cues and loop triggers cleanly to the nearest beat boundary."],
            ["CUE & PLAY/PAUSE", "Supports Play-Pause / Play-Stutter and Cue / Cue-Hold (>2s latches play) / Cue-Cup (play on press) modes via Setup."],
          ],
        },
      ],
    },
    {
      id: "pads",
      number: "05",
      title: "Performance Pads (5 Modes per Deck)",
      subtitle: "Hot Cues, Seamless Loops + Beatjump, Momentary Rolls, Multi-FX, and Stems.",
      blocks: [
        {
          type: "table",
          headers: ["Pad Mode", "Pad Actions & Tips"],
          rows: [
            ["CUE", "Click an empty pad (dim) to store the current playback position (quantized when QNT is on). Click a lit pad to jump instantly. Shift-click a lit pad to clear it."],
            ["LOOP", "Select 1/2, 1B, 4B, or 8B for a seamless quantized audio loop. Use the Beatjump row underneath (◄4B, ◄1B, EXIT, 1B►, 4B►) to shift the playhead or exit the loop."],
            ["ROLL", "Press and hold 1/8, 1/4, 1/2, or 1B to loop a momentary beat slice while Slip timeline runs underneath; release to snap back on beat."],
            ["FX", "Combine ECHO, REV (Reverb), FLNG (Flanger), and DRIVE (Warm Saturation). Use the FX Beat Sync dropdown (1/4B–1B) and Wet slider below the pads."],
            ["STEMS", "Real-time stem isolation buttons (VOCAL, DRUMS, BASS, INST). Muted stems show an ✕ indicator and run on dedicated audio filters separate from your EQ knobs."],
          ],
        },
      ],
    },
    {
      id: "mixer",
      number: "06",
      title: "Center Mixer, Master Volume & Crossfader",
      subtitle: "3-Band EQ, Gain/Filter knobs, PFL Cueing, Master Volume slider, VU meter, and Mute/Fade bar.",
      blocks: [
        {
          type: "p",
          text: "The center mixer column merges audio from Deck A and Deck B through independent channel strips into the Master bus limiter.",
        },
        {
          type: "table",
          headers: ["Mixer Control", "Details & Shortcuts"],
          rows: [
            ["HI / MID / LOW EQ Knobs", "Drag vertically up/down to boost (+12 dB) or cut (-24 dB). Double-click any knob to reset instantly to 0.0 dB. Keyboard arrow keys adjust focused knobs."],
            ["Stereo Peak VU Meter", "14-segment L/R meter calibrated from -24 dB to +6 dB (Green / Amber / Red headroom zones), scaled live by Master Volume and Mute state."],
            ["PFL / G (Gain) / F (Filter)", "PFL toggles headphone pre-fade cue. G trims input gain (-12 to +12 dB). F sweeps a resonant low-pass (left) or high-pass (right) filter; double-click resets to neutral."],
            ["Channel Faders (A & B)", "Vertical hardware faders controlling channel output. Supports Logarithmic, Linear, Exponential, and Hamster-reversed curves in Setup."],
            ["MASTER Volume Slider", "Located above the Mute/Fade bar. Sets master bus level from 0% (-∞ dB) to 100% (+0.0 dB), syncing Web Audio, YouTube decks, VU meters, and QR Remote. Click/double-click MASTER to reset to 85%."],
            ["Mute / Fade - / Fade + / Unmute", "Mute cuts master output immediately (0 ms). Fade - and Fade + use independent times in Setup, each defaulting to 7.5 seconds. Unmute restores 100% immediately."],
            ["Crossfader (A ↔ B)", "Hardware horizontal slider blending Deck A and Deck B. Supports Equal-Power, Linear, Cut, Smooth S-Curve, Hamster reverse, and Crossfader Disable in Setup."],
          ],
        },
      ],
    },
    {
      id: "library",
      number: "07",
      title: "Library Browser, 3D Cover Flow & Automix",
      subtitle: "Searching, sorting, genre filtering, importing tracks, and Automix.",
      blocks: [
        {
          type: "table",
          headers: ["Feature", "Usage"],
          rows: [
            ["3D Cover Flow Carousel", "Scroll with mouse wheel, click side sleeves or arrows, and drag the active cover upward directly onto Deck A, Deck B, or a waveform lane."],
            ["Slider Target Selector", "Choose A / B (manual load), ▶ A / ▶ B (load and auto-play), or Auto (alternates Deck A and B automatically)."],
            ["Filter Chips", "Filter instantly by All, House, Techno, YT (YouTube), or Local (imported files)."],
            ["Search & Column Sorting", "Search by title, artist, or musical key. Click TITLE, ARTIST, BPM, or KEY column headers to toggle ascending/descending sort (▲/▼)."],
            ["+ Add & Drag-and-Drop", "Click + Add or drop local audio files anywhere in the browser/carousel. Imported files are automatically analyzed for BPM and Key."],
            ["Mic Talkover & Automix", "Mic captures microphone input and ducks decks by -8 dB. Auto hands playback to the other deck, then loads another library track on the finished deck. Set the transition time in Setup."],
          ],
        },
      ],
    },
    {
      id: "youtube",
      number: "08",
      title: "YouTube Decks & Song Search",
      subtitle: "Searching by song title, pasting links, full-volume unmuted defaults, compact cards, and fader sync.",
      blocks: [
        {
          type: "steps",
          title: "How to Search & Mix YouTube Tracks",
          items: [
            "Open the YouTube workspace tab (or click + YT in the Library bar).",
            "Search any song name or artist in the YouTube search bar and click Search, or paste a watch/youtu.be/Shorts URL or 11-character video ID and click Load Link.",
            "Click Deck A, Deck B, or + Queue on any search result or saved track card.",
            "YouTube decks initialize unmuted at 100% nominal output and obey Master Volume, Channel Faders, Crossfader, and Mute/Fade controls automatically.",
            "Select Load more results to keep browsing. Drag the three dots between panels to resize them.",
          ],
        },
        {
          type: "callout",
          kind: "info",
          title: "Search Results & Saved Mix Queue",
          text: "Switch cleanly between the Search Results tab and Mix Queue tab on the right panel. Tracks loaded via link or search are stored in your local Mix Queue for 1-click reload.",
        },
      ],
    },
    {
      id: "eq-reverb",
      number: "09",
      title: "10-Band Graphic EQ & Studio Reverbs",
      subtitle: "Independent 10-band shaping (31 Hz – 16 kHz) and convolution reverb rack per deck.",
      blocks: [
        {
          type: "table",
          headers: ["Deck Processor", "Controls & Details"],
          rows: [
            ["10-Band Graphic EQ (Deck A & B)", "Ten peaking bands (31 Hz, 62 Hz, 125 Hz, 250 Hz, 500 Hz, 1 kHz, 2 kHz, 4 kHz, 8 kHz, 16 kHz) ranging from -12 dB to +12 dB. Double-click any vertical slider to reset that band to 0 dB."],
            ["EQ Presets & Bypass", "Load Flat, Club Curve, Bass Boost, Vocal Clarity, or Crisp Highs per deck, toggle EQ ON/OFF without losing your curve, or click Flat to zero all bands."],
            ["Studio Reverb Rack (Deck A & B)", "Independent stereo convolution reverb bus per deck with Wet Mix (0–100%), Room Decay (0.2s–4.5s), Pre-Delay (0–120ms), and High-Frequency Damping (1.2k–12k Hz)."],
            ["Reverb Presets & Bypass", "Choose Room, Club, Plate, Hall, or Arena spaces per deck, toggle REV ON/OFF, or use Reset EQ / Reset Reverbs / Reset Both in the page header."],
          ],
        },
      ],
    },
    {
      id: "fxstudio",
      number: "10",
      title: "FX & Stem Studio Page",
      subtitle: "Expressive 2D XY Filter/FX pads, Stem isolation matrix, and embedded Quick Sampler.",
      blocks: [
        {
          type: "table",
          headers: ["Studio Module", "Interactive Controls"],
          rows: [
            ["XY Filter & FX Pads (A & B)", "Drag horizontally for Low-Pass Filter (left) ↔ Neutral (center) ↔ High-Pass Filter (right). Drag vertically to dial FX Wet mix from 0% (bottom) to 100% (top). Double-click any XY pad to reset to Neutral · FX 0%."],
            ["Active FX Toggles", "Enable or combine ECHO, REV, FLNG, and DRIVE per deck directly beneath each XY pad."],
            ["Stem Matrix", "Mute/unmute Vocal, Drums, Bass, and Instrument layers cleanly in sync with the main Deck STEMS pads."],
            ["Quick Sampler Card", "Switch between Club, Percussion, and Risers & FX banks, trigger one-shot/looped synth drums, or click Stop to silence all pads."],
            ["Global Reset", "Click Reset in the FX Studio header to clear all filters, FX wetness, active FX, stems, and XY crosshairs across both decks."],
          ],
        },
      ],
    },
    {
      id: "layout",
      number: "11",
      title: "Console Layout, Card Resizing & Workspace Reset",
      subtitle: "Reordering decks, card sizing, keyboard rebinding access, and granular workspace resets.",
      blocks: [
        {
          type: "table",
          headers: ["Layout Setting", "Options & Effect"],
          rows: [
            ["1. Deck Order", "Reorder performance columns: A · Mix · B (standard), B · Mix · A (reverse), Mix · A · B, or A · B · Mix."],
            ["2. Density Preset", "Pro (balanced), Minimal (hides Library on Decks view for maximum deck space), Waves (tall waveform scope), Crate (expands track browser)."],
            ["3. Visible Modules & Artwork", "Independently toggle Top Dual Waveforms, 3D Song Cover Slider, Platter Cover Art, Track List Thumbnails, and Deck Telemetry Strips."],
            ["4. Skins, Sizing & Text Scale", "Switch between 8 console skins, 3 Platter sizes, 3 UI text scales (92%–108%), and 3 Waveform heights."],
            ["5. Card Resizing & Workspace Resets", "Drag the three dots between panels (or click ⚙) to resize width/height cleanly. Use Workspace Reset buttons to reset Cards, Layout, Shortcuts, EQ & Reverb, Preferences, or Factory Reset everything."],
          ],
        },
      ],
    },
    {
      id: "sampler-karaoke",
      number: "12",
      title: "8-Pad Sampler, Video Mixer & Karaoke Stage",
      subtitle: "Trigger modes, custom audio pads, transitions, visual FX, and timed .LRC lyrics.",
      blocks: [
        {
          type: "table",
          headers: ["Modal", "Capabilities & Controls"],
          rows: [
            ["8-Pad Live Sampler", "Switch between Club, Percussion, and Risers & FX banks. Trigger Mode supports Toggle (click starts/stops), Hold (plays while held), Stutter (restarts immediately), and Unmute. Enable Loop for continuous grooves."],
            ["Custom Pad Audio", "Shift-click any pad in the Sampler modal to load a custom WAV/MP3/OGG audio file onto that pad. Alt-click (or Right-click) clears a custom sample back to the built-in synth engine."],
            ["Video Mixing Stage", "Real-time audio-reactive canvas combining Deck A & Deck B with 4 Transitions (Fade, Wipe, Zoom, Pulse), 4 Video FX (Spectrum, Tunnel, Kaleido, None), Video Crossfader, and optional Lenlu Watermark."],
            ["Karaoke Queue & .LRC Sync", "Enter a singer name, choose a track, optionally attach a timestamped .LRC file (or click Demo .LRC to preview synchronized lyrics immediately), add to queue, and click Next Singer to launch Deck A."],
          ],
        },
      ],
    },
    {
      id: "remote-keys",
      number: "13",
      title: "Network QR Remote & Keyboard Shortcuts",
      subtitle: "Controlling Phase wirelessly from mobile and complete customizable keybindings.",
      blocks: [
        {
          type: "p",
          text: "Connect both devices to the same trusted network. Open Remote, select Start sharing and scan the code with your phone camera. Open the link in your browser. Stop sharing disconnects all phones. Open controller here launches a separate desktop window. Use it to control Play/Pause, Cue, Sync, Hot Cues 1–4, Crossfader, Master Volume, Instant Mute/Fade, and Library Track Loading.",
        },
        {
          type: "table",
          headers: ["Default Key", "Deck / Group", "Action", "Default Key (Cont.)", "Deck / Group", "Action"],
          rows: [
            ["Q / P", "Deck A / B", "Play / Pause", "1–4 / 7–0", "Deck A / B", "Hot Cues 1–4 (Set / Jump)"],
            ["W / O", "Deck A / B", "Cue (Return / Play)", "- / = and 5 / 6", "Deck A / B", "Pitch -0.5 / +0.5 BPM"],
            ["E / I", "Deck A / B", "Sync BPM to opposite deck", "[ / ]", "Mixer", "Nudge Crossfader Left / Right"],
            ["R / Y", "Deck A / B", "Toggle Slip Mode", "M / N / B / K", "Master", "Mute / Fade - / Fade + / Unmute"],
            ["F / H", "Deck A / B", "Toggle Vinyl / CDJ Mode", "V / A / S", "Studio", "Mic Talkover / Automix / Sampler"],
            ["T / L", "Deck A / B", "Toggle 1-Beat Loop", "G / ?", "Pages", "Open YouTube / Keyboard Map"],
          ],
        },
        {
          type: "callout",
          kind: "tip",
          title: "Unique-Key Rebinding Protection",
          text: "Open Keys (?), Layout → Edit Keys, or Setup → Developer & Credits to click any key badge and press a new key (including Space). Phase prevents duplicate assignments across all 35 actions so one keypress never accidentally triggers two decks.",
        },
      ],
    },
    {
      id: "settings-troubleshooting",
      number: "14",
      title: "Settings, Developer Credits & Troubleshooting",
      subtitle: "Developer credits (Arunesh · Lenlu Groups), laptop packages, and quick solutions.",
      blocks: [
        {
          type: "table",
          headers: ["Settings Category", "Highlights"],
          rows: [
            ["Developer & Credits", "Developer: Arunesh · Studio: Lenlu Groups · Quick access to Edit Shortcuts and Workspace Reset Options."],
            ["Transport, Smart & Matching", "Play/Cue modes, Hot Cue behaviors, Auto BPM/Gain/Key matching, Quantize flags, Reset EQ/Gain/FX/Stems on Load, PFL automation."],
            ["Loops, Pitch, EQ, Faders & FX", "Default loop & beatjump sizes, Vinyl mode, Master Tempo, Pitch range, 3-band/4-band/Isolator EQ, Fader Start, Crossfader Curve & Hamster."],
            ["Skins, Waveforms & Display", "Waveform colors, Overview layout, Playhead shadow, Beat grid lines, Rhythm Zoom span, 8 Console Skins, Remaining/Elapsed time."],
            ["Audio, Video & Lyrics Censoring", "Channel Fader curve (Log/Linear/Exp), Mute Fade durations (ms), EQ crossover Hz, Filter resonance Q, Video Transitions/FX, Watermark placement."],
            ["Karaoke, Sampler, Browser & Network", "Trigger modes, Automix fade length, Remote bridge options, Recording file prefix, format, and quality presets."],
          ],
        },
        {
          type: "table",
          headers: ["Symptom", "How to Resolve"],
          rows: [
            ["No sound when clicking PLAY", "Check that Master Volume is above 0%, Channel Fader A/B is raised, Crossfader is not parked fully on the opposite side, and Master Unmute is active (not muted)."],
            ["YouTube track says embed-only or blocked by browser", "Click Play inside the embedded player once if your browser blocks unmuted autoplay, or paste a standard music video URL without age/region restrictions."],
            ["Microphone button reports unavailable", "Grant browser microphone permission in site settings; HTTPS or localhost is required by browser security policies for mic capture."],
            ["Audio crackles on older devices", "Close unused browser tabs, disable heavy video FX while mixing, or raise audio buffer block size (512/1024) in Native Audio settings when using PyWebView."],
          ],
        },
      ],
    },
  ];

  function renderBlock(block) {
    if (block.type === "p") {
      const p = document.createElement("p");
      p.className = "manual-p";
      p.textContent = block.text;
      return p;
    }
    if (block.type === "steps") {
      const wrap = document.createElement("div");
      wrap.className = "manual-steps-card";
      if (block.title) {
        const h = document.createElement("h4");
        h.textContent = block.title;
        wrap.append(h);
      }
      const ol = document.createElement("ol");
      block.items.forEach((step) => {
        const li = document.createElement("li");
        li.textContent = step;
        ol.append(li);
      });
      wrap.append(ol);
      return wrap;
    }
    if (block.type === "callout") {
      const box = document.createElement("div");
      box.className = "manual-callout " + (block.kind || "info");
      const strong = document.createElement("strong");
      strong.textContent = block.title;
      const p = document.createElement("p");
      p.textContent = block.text;
      box.append(strong, p);
      return box;
    }
    if (block.type === "table") {
      const wrap = document.createElement("div");
      wrap.className = "manual-table-wrap";
      const table = document.createElement("table");
      table.className = "manual-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      block.headers.forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        htr.append(th);
      });
      thead.append(htr);
      const tbody = document.createElement("tbody");
      block.rows.forEach((row) => {
        const tr = document.createElement("tr");
        row.forEach((cell, idx) => {
          const td = document.createElement("td");
          if (idx === 0 || (block.headers.length === 6 && idx === 3)) {
            td.className = "manual-key-col";
          }
          td.textContent = cell;
          tr.append(td);
        });
        tbody.append(tr);
      });
      table.append(thead, tbody);
      wrap.append(table);
      return wrap;
    }
    return document.createTextNode("");
  }

  let activeChapterId = CHAPTERS[0].id;

  function chapterMatches(ch, q) {
    if (!q) return true;
    const hay = [
      ch.title,
      ch.subtitle,
      ...ch.blocks.flatMap((b) => {
        if (b.text) return [b.title || "", b.text];
        if (b.items) return [b.title || "", ...b.items];
        if (b.rows) return b.rows.flat();
        return [];
      }),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }

  function renderManual(query = "") {
    const toc = document.getElementById("manualToc");
    const body = document.getElementById("manualBody");
    const countEl = document.getElementById("manualMatchCount");
    if (!toc || !body) return;

    const q = String(query || "").trim().toLowerCase();
    const visible = CHAPTERS.filter((ch) => chapterMatches(ch, q));

    toc.replaceChildren();
    CHAPTERS.forEach((ch) => {
      const match = visible.includes(ch);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "manual-toc-btn" + (ch.id === activeChapterId ? " active" : "");
      if (q && !match) btn.classList.add("dim");
      btn.innerHTML = `<span class="m-num">${ch.number}</span><span class="m-title">${ch.title}</span>`;
      btn.onclick = () => {
        activeChapterId = ch.id;
        if (q && !match && document.getElementById("manualSearch")) {
          document.getElementById("manualSearch").value = "";
          renderManual("");
        } else {
          renderManual(document.getElementById("manualSearch")?.value || "");
        }
        const target = document.getElementById("man-ch-" + ch.id);
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      toc.append(btn);
    });

    if (countEl) {
      countEl.textContent = q ? `${visible.length} of ${CHAPTERS.length} chapters match` : `${CHAPTERS.length} chapters · Complete Reference`;
    }

    body.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "manual-empty";
      empty.innerHTML = `<p>No manual sections match "<strong>${q.replace(/[<>&"]/g, "")}</strong>".</p>`;
      const clr = document.createElement("button");
      clr.type = "button";
      clr.className = "import-btn";
      clr.textContent = "Clear Search";
      clr.onclick = () => {
        const s = document.getElementById("manualSearch");
        if (s) s.value = "";
        renderManual("");
      };
      empty.append(clr);
      body.append(empty);
      return;
    }

    visible.forEach((ch) => {
      const art = document.createElement("article");
      art.className = "manual-chapter";
      art.id = "man-ch-" + ch.id;
      const head = document.createElement("header");
      head.className = "manual-ch-head";
      head.innerHTML = `<span class="manual-ch-num">CHAPTER ${ch.number}</span><h3>${ch.title}</h3><p>${ch.subtitle}</p>`;
      art.append(head);
      ch.blocks.forEach((b) => art.append(renderBlock(b)));
      body.append(art);
    });
  }

  function jumpToChapter(chapterId) {
    if (CHAPTERS.some((c) => c.id === chapterId)) {
      activeChapterId = chapterId;
    }
    const s = document.getElementById("manualSearch");
    if (s) s.value = "";
    renderManual("");
    const target = document.getElementById("man-ch-" + activeChapterId);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  window.PhaseManual = {
    CHAPTERS,
    render: renderManual,
    jumpToChapter,
  };
})();
