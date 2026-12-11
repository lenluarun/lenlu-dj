import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import Chips from "pack:Chips";
import { Disc3, SlidersHorizontal, LayoutPanelLeft, Library, BookOpen, TvMinimalPlay, AudioWaveform, FolderOpen, Mic, Radio, Drum, Keyboard, Settings2, Blend } from "lucide-react";
import Carousel from "pack:Carousel";
import QRCodeAssemble from "pack:QRCode";
import ScrollProgressOutline from "pack:Outline";
import ButtonMorphCard from "pack:MorphCard";
import elements from "pack:elements";
import { DJFader } from "pack:fader";

const uiFont = getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim();
const font = { fontFamily: uiFont.split(",")[0].trim() };
const fill = { width: "100%", height: "100%", minWidth: 0, minHeight: 0 };

function mount(target, element) {
  const el = typeof target === "string" ? document.getElementById(target) : target;
  if (!el) return null;
  const root = createRoot(el);
  root.render(element);
  return root;
}

const SLEEVE_PALETTES = [
  ["#071724", "#0c2d44", "#25e5fe"],
  ["#211005", "#3b1b08", "#fa9a39"],
  ["#14161b", "#272c36", "#d4d8dd"],
  ["#081b24", "#0e3140", "#38bdf8"],
  ["#190b28", "#351654", "#c084fc"],
  ["#082116", "#0e3e29", "#34d399"],
  ["#290a15", "#51142a", "#fb7185"],
];

function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || "").trim().split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function drawReflectionComposite(sqCanvas) {
  const cv = document.createElement("canvas");
  cv.width = 808;
  cv.height = 1024;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#131415";
  ctx.fillRect(0, 0, 808, 1024);
  ctx.drawImage(sqCanvas, 0, 0);

  ctx.save();
  ctx.translate(0, 808 + 808 + 14);
  ctx.scale(1, -1);
  ctx.globalAlpha = 0.34;
  ctx.drawImage(sqCanvas, 0, 0);
  ctx.restore();

  const fade = ctx.createLinearGradient(0, 810, 0, 1024);
  fade.addColorStop(0, "rgba(19,20,21,0.15)");
  fade.addColorStop(0.65, "rgba(19,20,21,0.88)");
  fade.addColorStop(1, "rgba(19,20,21,1)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 808, 808, 216);
  return cv.toDataURL("image/png");
}

/* Generate crisp 808x808 square cover art + 808x1024 reflected carousel sleeve */
function makeTrackVisuals(title, artist, accent, kind, sub = "", photoImg = null) {
  const sq = document.createElement("canvas");
  sq.width = 808;
  sq.height = 808;
  const g = sq.getContext("2d");
  const pal = SLEEVE_PALETTES[Math.abs(kind) % SLEEVE_PALETTES.length];
  const rimColor = accent || pal[2];

  g.fillStyle = "#0b0d10";
  g.fillRect(0, 0, 808, 808);

  if (photoImg && photoImg.naturalWidth > 0) {
    const iw = photoImg.naturalWidth;
    const ih = photoImg.naturalHeight;
    const k = Math.max(808 / iw, 808 / ih);
    const dw = iw * k;
    const dh = ih * k;
    g.drawImage(photoImg, (808 - dw) / 2, (808 - dh) / 2, dw, dh);
  } else {
    const mode = Math.abs(kind) % 4;
    if (mode === 0) {
      const bg = g.createLinearGradient(0, 0, 808, 808);
      bg.addColorStop(0, pal[0]);
      bg.addColorStop(0.5, pal[1]);
      bg.addColorStop(1, "#060b10");
      g.fillStyle = bg;
      g.fillRect(0, 0, 808, 808);
      for (let i = 0; i < 24; i++) {
        const y = 180 + i * 20;
        g.strokeStyle = i % 3 === 0 ? rimColor : "rgba(255,255,255,0.22)";
        g.lineWidth = i % 3 === 0 ? 4 : 1.8;
        g.beginPath();
        g.moveTo(0, y + (i - 12) * 8);
        g.lineTo(404, 410);
        g.lineTo(808, y - (i - 12) * 8);
        g.stroke();
      }
      const glow = g.createRadialGradient(404, 410, 10, 404, 410, 290);
      glow.addColorStop(0, "rgba(255,255,255,0.65)");
      glow.addColorStop(0.35, "rgba(37,229,254,0.28)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, 808, 808);
    } else if (mode === 1) {
      const bg = g.createLinearGradient(0, 0, 808, 808);
      bg.addColorStop(0, pal[0]);
      bg.addColorStop(0.55, pal[1]);
      bg.addColorStop(1, "#0d0907");
      g.fillStyle = bg;
      g.fillRect(0, 0, 808, 808);
      for (let r = 0; r < 18; r++) {
        g.strokeStyle = r % 2 === 0 ? rimColor : "rgba(255,255,255,0.22)";
        g.lineWidth = 3;
        g.beginPath();
        for (let x = 0; x <= 808; x += 16) {
          const y = 260 + r * 18 + Math.sin(x * 0.012 + r * 0.45) * 44;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
    } else if (mode === 2) {
      const bg = g.createRadialGradient(280, 620, 40, 404, 404, 620);
      bg.addColorStop(0, pal[1]);
      bg.addColorStop(0.5, pal[0]);
      bg.addColorStop(1, "#090a0c");
      g.fillStyle = bg;
      g.fillRect(0, 0, 808, 808);
      g.strokeStyle = "rgba(255,255,255,0.24)";
      g.lineWidth = 2;
      for (let i = 1; i <= 14; i++) {
        g.beginPath();
        g.arc(404, 404, i * 38, 0, Math.PI * 2);
        g.stroke();
      }
    } else {
      const bg = g.createLinearGradient(0, 0, 808, 808);
      bg.addColorStop(0, pal[0]);
      bg.addColorStop(1, pal[1]);
      g.fillStyle = bg;
      g.fillRect(0, 0, 808, 808);
      for (let i = 0; i < 14; i++) {
        g.strokeStyle = i % 2 === 0 ? rimColor : "rgba(255,255,255,0.24)";
        g.lineWidth = 2.5;
        g.beginPath();
        for (let x = 0; x <= 808; x += 16) {
          const y = 180 + i * 32 + Math.cos(x * 0.014 - i * 0.3) * 32;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
  }

  // Clean bottom band so track art remains vivid and title/artist never overlap
  const vig = g.createLinearGradient(0, 0, 0, 808);
  vig.addColorStop(0, "rgba(0,0,0,0.18)");
  vig.addColorStop(0.55, "rgba(0,0,0,0)");
  vig.addColorStop(0.75, "rgba(0,0,0,0.68)");
  vig.addColorStop(1, "rgba(0,0,0,0.92)");
  g.fillStyle = vig;
  g.fillRect(0, 0, 808, 808);

  g.textAlign = "center";
  g.fillStyle = "#ffffff";
  g.font = `700 32px ${uiFont}`;
  const lines = wrapLines(g, title || "TRACK", 680, 1);
  g.fillText(lines[0] || "TRACK", 404, 684);

  g.fillStyle = "rgba(242,242,242,0.84)";
  g.font = `500 24px ${uiFont}`;
  const artistLines = wrapLines(g, artist || "LENLU DJ", 680, 1);
  g.fillText(artistLines[0] || "LENLU DJ", 404, 724);

  if (sub) {
    g.fillStyle = rimColor;
    g.font = `600 20px ${uiFont}`;
    g.fillText(sub.slice(0, 32), 404, 764);
  }

  g.strokeStyle = rimColor;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 802, 802);

  return {
    squareUrl: photoImg && photoImg.naturalWidth > 0 ? photoImg.src : sq.toDataURL("image/png"),
    sleeveUrl: drawReflectionComposite(sq),
  };
}

const pageIcons = { Decks: Disc3, Library, YouTube: TvMinimalPlay, EQ: SlidersHorizontal, FX: AudioWaveform, Layout: LayoutPanelLeft, Manual: BookOpen };
function WorkspaceTabs({ labels, selectedIndex, onChange }) {
  return <div className="workspace-tabs">{labels.map((label,i) => {
    const Icon = pageIcons[label];
    return <button type="button" key={label} aria-current={i === selectedIndex ? "page" : undefined}
      onClick={() => onChange(i,label)}><Icon size={15} aria-hidden="true"/>{label}</button>;
  })}</div>;
}

function EffectBank({deck}) {
  const [effects,setEffects] = useState(() => [...deck.fxActive]);
  React.useEffect(() => {
    const sync = event => { if (!event || event.detail.index === deck.index) setEffects([...deck.fxActive]); };
    document.addEventListener("fxupdated",sync);
    sync();
    return () => document.removeEventListener("fxupdated",sync);
  },[deck]);
  return <div className="effect-bank" role="group" aria-label={"Deck "+(deck.index ? "B":"A")+" effects"}>
    {["echo","reverb","flanger","drive"].map(fx=><button type="button" key={fx} aria-pressed={effects.includes(fx)}
      onClick={()=>deck.toggleFx(fx)}>{fx}</button>)}
  </div>;
}

function PhaseChips({ items, onChange }) {
  const [list, setList] = useState(items);
  const handle = (picked) => {
    const prevOn = list.find((c) => c.picked)?.label;
    const nextLabel = picked.find((l) => l !== prevOn) || picked[0] || "All";
    setList(list.map((c) => ({ ...c, picked: c.label === nextLabel })));
    onChange?.(nextLabel);
  };
  return (
    <Chips
      items={list}
      font={{ ...font, fontWeight: 600 }}
      style={fill}
      scale={275}
      radius={14}
      cover="glass"
      background="transparent"
      textColor="#b8bbbd"
      chipColor="#18191a"
      borderColor="#383a3b"
      dotColor="rgba(255, 255, 255, 0.07)"
      glassColor="rgba(255, 255, 255, 0.22)"
      solidColor="#2d3033"
      activeTextColor="#ffffff"
      onChange={handle}
    />
  );
}

function PhaseCarousel({ covers, targetCard, onCardChange, onDragToDeck }) {
  return (
    <Carousel
      font={font}
      images={covers}
      targetCard={targetCard}
      style={fill}
      background="#131415"
      autoplay={false}
      arrows={true}
      loop={true}
      rounded={4}
      curve={36}
      scale={90}
      advanced={{
        cardAspect: 79,
        slotGap: 142,
        sideScale: 66,
        offsetY: 5,
        arrowSize: 26,
        arrowGap: 12,
        tilt: 0,
        hoverTilt: 5,
      }}
      onCardChange={onCardChange}
      onDragToDeck={onDragToDeck}
    />
  );
}

function tracksToCovers(tracks) {
  return tracks.map((t, i) => {
    const accent = t.youtubeId ? "#ef4444" : t.imported ? "#a855f7" : i % 2 === 0 ? "#25e5fe" : "#fa9a39";
    const sub = `${(t.bpm || 128).toFixed(1)} BPM${t.key && t.key !== "—" ? " · " + t.key : ""}${t.youtubeId ? " · YOUTUBE" : t.imported ? " · IMPORTED" : ""}`;
    if (!t._sleeveUrl) {
      const vis = makeTrackVisuals(t.name, t.artist || "Local Audio", accent, i, sub, t._photoImg || null);
      t._sleeveUrl = vis.sleeveUrl;
      if (!t.coverUrl) t.coverUrl = vis.squareUrl;
    }
    return { image: { src: t._sleeveUrl, alt: t.name }, offsetY: 0 };
  });
}

let filtersRoot;
let navRoot = null;
let galleryRoot = null;
let galleryHandler = null;
let dragToDeckHandler = null;
let lastTargetCard = 0;

window.DeckPro = {
  effects(host, deck) { return mount(host,<EffectBank deck={deck}/>); },
  toolbar() {
    const icons = {workspaceMenu:FolderOpen,samplerOpen:Drum,karaokeOpen:TvMinimalPlay,micBtn:Mic,automixBtn:Blend,remoteOpen:Radio,keymapOpen:Keyboard,settingsOpen:Settings2};
    for (const [id, Icon] of Object.entries(icons)) {
      const host=document.createElement("span"); document.getElementById(id).prepend(host);
      mount(host,<Icon aria-hidden="true" size={14} strokeWidth={1.8}/>);
    }
  },
  nav(labels, onChange, selectedIndex = 0) {
    if (!navRoot) {
      navRoot = mount("workspaceNav", <WorkspaceTabs labels={labels} selectedIndex={selectedIndex} onChange={onChange} />);
    } else {
      navRoot.render(<WorkspaceTabs labels={labels} selectedIndex={selectedIndex} onChange={onChange} />);
    }
    return navRoot;
  },
  filters(items, onChange) {
    const element = <PhaseChips key={items.find(i => i.picked)?.label} items={items} onChange={onChange} />;
    if (filtersRoot) filtersRoot.render(element);
    else filtersRoot = mount("trackFilters", element);
    return filtersRoot;
  },
  ensureTrackArtwork(track, idx, onReady) {
    if (!track) return;
    const accent = track.youtubeId ? "#ef4444" : track.imported ? "#a855f7" : idx % 2 === 0 ? "#25e5fe" : "#fa9a39";
    const sub = `${(track.bpm || 128).toFixed(1)} BPM${track.key && track.key !== "—" ? " · " + track.key : ""}`;
    if (!track.coverUrl || !track._sleeveUrl) {
      const vis = makeTrackVisuals(track.name, track.artist || "Local Audio", accent, idx, sub, null);
      if (!track.coverUrl) track.coverUrl = vis.squareUrl;
      if (!track._sleeveUrl) track._sleeveUrl = vis.sleeveUrl;
    }
    if (track.photoSrc && !track._photoLoaded) {
      track._photoLoaded = true;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        track._photoImg = img;
        const vis = makeTrackVisuals(track.name, track.artist || "Local Audio", accent, idx, sub, img);
        track._sleeveUrl = vis.sleeveUrl;
        track.coverUrl = track.photoSrc;
        onReady?.();
      };
      img.src = track.photoSrc;
    }
  },
  gallery(tracksOrCb, onCardChange, onDragToDeck, targetCard) {
    if (typeof onCardChange === "function") galleryHandler = onCardChange;
    if (typeof onDragToDeck === "function") dragToDeckHandler = onDragToDeck;
    if (typeof targetCard === "number") lastTargetCard = targetCard;
    const covers = Array.isArray(tracksOrCb) ? tracksToCovers(tracksOrCb) : [];
    if (!galleryRoot) {
      galleryRoot = mount(
        "coverCarouselStage",
        <PhaseCarousel covers={covers} targetCard={lastTargetCard} onCardChange={galleryHandler} onDragToDeck={dragToDeckHandler} />
      );
    } else {
      galleryRoot.render(<PhaseCarousel covers={covers} targetCard={lastTargetCard} onCardChange={galleryHandler} onDragToDeck={dragToDeckHandler} />);
    }
    return galleryRoot;
  },
  qr(host, text) {
    return mount(
      host,
      <QRCodeAssemble
        text={text}
        variant="fan"
        background="#18191a"
        color="#f2f2f2"
        theme="dark"
        size={200}
        speed={65}
        spread={40}
        showButton={true}
        loop={false}
        style={fill}
      />
    );
  },
  outline(host, title, items, onSelect) {
    return mount(
      host,
      <ScrollProgressOutline
        title={title}
        items={items}
        background="#18191a"
        activeColor="#25e5fe"
        textColor="#adb0b1"
        lineColor="#383a3b"
        font={{ ...font, fontSize: 15 }}
        size={22}
        trigger="manual"
        autoplay={false}
        style={fill}
        onSelect={onSelect}
      />
    );
  },
  morphCard(host, label, releaseText) {
    return mount(
      host,
      <ButtonMorphCard
        size={340}
        label={label}
        preset="release"
        background="#18191a"
        font={{ ...font, fontSize: 16, fontWeight: 600 }}
        rounded={12}
        autoplay={false}
        style={fill}
        colors={{
          button: "#25e5fe",
          text: "#f2f2f2",
          card: "#131415",
          muted: "#adb0b1",
          status: "#22c55e",
        }}
        releaseText={releaseText}
      />
    );
  },
  part(host, key, overrides = "") {
    const part = elements[key];
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      "<style>" +
      part.css +
      "\n:host{display:inline-flex;align-items:center;justify-content:center;color:inherit}*{box-sizing:border-box}button,input,label{cursor:pointer} :focus-visible{outline:2px solid #f2f2f2} @media(prefers-reduced-motion:reduce){*,*::after,*::before{animation-duration:.001ms!important;transition-duration:.001ms!important}}" +
      overrides +
      "</style>" +
      part.html;
    return root;
  },
  djFader(el, onChange) {
    const f = new DJFader(el, onChange);
    new ResizeObserver(() => f.render()).observe(el);
    return f;
  },
  fader(input, label, vertical) {
    const host = document.createElement("div");
    host.className = "fader " + (vertical ? "v" : "h");
    host.dataset.label = label;
    const min = Number(input.min);
    const span = Number(input.max) - min;
    host.dataset.default = host.dataset.value = (Number(input.value) - min) / span;
    input.after(host);
    input.hidden = true;
    const f = new DJFader(host, (v) => {
      input.value = min + span * v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    input.addEventListener("input", () => {
      f.value = (Number(input.value) - min) / span;
      f.render();
    });
    new ResizeObserver(() => f.render()).observe(host);
    return f;
  },
};
