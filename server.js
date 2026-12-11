import express from "express";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uiDir = path.join(__dirname, "ui");

function loadPhaseCore() {
  const code = fs.readFileSync(path.join(uiDir, "phase-core.js"), "utf8");
  const mod = { exports: {} };
  const sandbox = { module: mod, exports: mod.exports, globalThis: {} };
  vm.runInNewContext(code, sandbox);
  return mod.exports && mod.exports.extractYouTubeId ? mod.exports : sandbox.globalThis.PhaseCore;
}
const PhaseCore = loadPhaseCore();

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "2mb" }));
app.use(express.static(uiDir));

// Live Network Remote bridge state & SSE subscribers
let remoteState = {
  updatedAt: Date.now(),
  masterMuted: false,
  masterVolume: 0.85,
  crossfader: 0.5,
  decks: [
    { name: "Night Transit", artist: "Mira Vale", bpm: 128, key: "F#m", playing: false, level: 0.82 },
    { name: "Soft Circuit", artist: "Kiloform", bpm: 128, key: "Am", playing: false, level: 0.82 },
  ],
  tracks: [],
};
const commandClients = new Set();
const stateClients = new Set();
let pendingCommands = [];

const resolvedStreamCache = new Map();

app.get("/health", (_req, res) => {
  res.json({ status: "ok", remoteClients: stateClients.size });
});

app.get("/remote", (_req, res) => {
  res.sendFile(path.join(uiDir, "remote.html"));
});

app.get("/api/youtube/thumb", async (req, res) => {
  const id = PhaseCore.extractYouTubeId(req.query.id);
  if (!id) return res.status(400).send("Invalid YouTube ID");
  for (const variant of ["hqdefault.jpg", "mqdefault.jpg", "default.jpg"]) {
    try {
      const resp = await fetch(`https://i.ytimg.com/vi/${id}/${variant}`, {
        signal: AbortSignal.timeout(3500),
      });
      if (!resp.ok) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      res.setHeader("Content-Type", resp.headers.get("content-type") || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.setHeader("Access-Control-Allow-Origin", "*");
      return res.send(buf);
    } catch {}
  }
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.sendFile(path.join(uiDir, "icon.png"));
});

app.get("/api/youtube/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.status(400).json({ error: "Enter a song name or artist to search YouTube." });

  const directId = PhaseCore.extractYouTubeId(q);
  if (directId) {
    return res.json({
      query: q,
      results: [
        {
          id: directId,
          title: `YouTube Link (${directId})`,
          artist: "Direct Video ID",
          duration: "LINK",
          thumbnailUrl: `/api/youtube/thumb?id=${encodeURIComponent(directId)}`,
        },
      ],
    });
  }

  // Primary: YouTube search page initial data (zero API key required)
  try {
    const ytRes = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(5500),
    });
    if (ytRes.ok) {
      const html = await ytRes.text();
      const results = PhaseCore.parseYouTubeSearchData(html, 16);
      if (results.length > 0) {
        return res.json({ query: q, results });
      }
    }
  } catch {}

  // Secondary fallback: Piped search mirrors
  const pipedMirrors = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.tokhmi.xyz",
    "https://pipedapi.moomoo.me",
  ];
  for (const host of pipedMirrors) {
    try {
      const r = await fetch(`${host}/search?q=${encodeURIComponent(q)}&filter=videos`, {
        signal: AbortSignal.timeout(3500),
      });
      if (!r.ok) continue;
      const data = await r.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const results = items
        .map((it) => {
          const id = PhaseCore.extractYouTubeId(it.url || "");
          if (!id) return null;
          const dur = typeof it.duration === "number" && it.duration > 0
            ? `${Math.floor(it.duration / 60)}:${String(it.duration % 60).padStart(2, "0")}`
            : "LIVE";
          return {
            id,
            title: it.title || `YouTube (${id})`,
            artist: it.uploaderName || "YouTube Audio",
            duration: dur,
            thumbnailUrl: `/api/youtube/thumb?id=${encodeURIComponent(id)}`,
          };
        })
        .filter(Boolean)
        .slice(0, 16);
      if (results.length > 0) return res.json({ query: q, results });
    } catch {}
  }

  return res.status(502).json({ error: "YouTube search is temporarily unreachable. Try pasting a YouTube link or ID directly." });
});

app.get("/api/youtube/resolve", async (req, res) => {
  const id = PhaseCore.extractYouTubeId(req.query.url || req.query.id);
  if (!id) {
    return res.status(400).json({ error: "Please enter a valid YouTube link or 11-character video ID." });
  }

  let title = `YouTube Track (${id})`;
  let artist = "YouTube Audio";

  const watchUrl = `https://www.youtube.com/watch?v=${id}`;
  try {
    const oRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`, {
      signal: AbortSignal.timeout(4500),
    });
    if (oRes.ok) {
      const meta = await oRes.json();
      if (meta.title) title = meta.title;
      if (meta.author_name) artist = meta.author_name;
    }
  } catch {
    try {
      const nRes = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (nRes.ok) {
        const meta = await nRes.json();
        if (meta.title) title = meta.title;
        if (meta.author_name) artist = meta.author_name;
      }
    } catch {}
  }

  // Try resolving a direct audio-only stream via Piped/Invidious mirrors for pure ad-free Web Audio playback
  let streamUrl = null;
  const pipedMirrors = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.tokhmi.xyz",
    "https://pipedapi.moomoo.me",
  ];
  for (const host of pipedMirrors) {
    try {
      const r = await fetch(`${host}/streams/${id}`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) continue;
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) continue;
      const data = await r.json();
      const audioStreams = Array.isArray(data.audioStreams) ? data.audioStreams : [];
      const best = audioStreams.find((s) => s.url && /audio\/(mp4|webm|mpeg)/i.test(s.mimeType || "")) || audioStreams[0];
      if (best?.url) {
        resolvedStreamCache.set(id, { url: best.url, mime: best.mimeType || "audio/mp4", at: Date.now() });
        streamUrl = `/api/youtube/stream?id=${encodeURIComponent(id)}`;
        break;
      }
    } catch {}
  }

  res.json({
    id,
    title,
    artist,
    thumbnailUrl: `/api/youtube/thumb?id=${encodeURIComponent(id)}`,
    streamUrl,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1`,
    watchUrl,
  });
});

app.get("/api/youtube/stream", async (req, res) => {
  const id = extractYouTubeId(req.query.id);
  const entry = id ? resolvedStreamCache.get(id) : null;
  if (!entry) return res.status(404).send("Stream expired or unavailable");
  try {
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    const upstream = await fetch(entry.url, { headers, signal: AbortSignal.timeout(10000) });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(502).send("Upstream stream failed");
    }
    res.status(upstream.status);
    res.setHeader("Content-Type", upstream.headers.get("content-type") || entry.mime);
    const cl = upstream.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);
    const cr = upstream.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);
    res.setHeader("Accept-Ranges", "bytes");
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch {
    res.status(502).send("Stream error");
  }
});

app.get("/api/remote/state", (_req, res) => {
  res.json(remoteState);
});

app.post("/api/remote/state", (req, res) => {
  if (req.body && typeof req.body === "object") {
    remoteState = { ...remoteState, ...req.body, updatedAt: Date.now() };
    const payload = `data: ${JSON.stringify(remoteState)}\n\n`;
    for (const client of stateClients) {
      client.write(payload);
    }
  }
  res.json({ ok: true, clients: stateClients.size });
});

app.post("/api/remote/command", (req, res) => {
  const cmd = req.body;
  if (!cmd || typeof cmd.action !== "string") {
    return res.status(400).json({ error: "Invalid command" });
  }
  const event = { id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ...cmd };
  if (commandClients.size > 0) {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of commandClients) {
      client.write(payload);
    }
  } else {
    pendingCommands.push(event);
    if (pendingCommands.length > 50) pendingCommands = pendingCommands.slice(-50);
  }
  res.json({ ok: true, id: event.id });
});

app.get("/api/remote/commands", (_req, res) => {
  const list = pendingCommands;
  pendingCommands = [];
  res.json(list);
});

app.get("/api/remote/events", (req, res) => {
  const role = req.query.role === "console" ? "console" : "remote";
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(": connected\n\n");

  const set = role === "console" ? commandClients : stateClients;
  set.add(res);

  if (role === "remote") {
    res.write(`data: ${JSON.stringify(remoteState)}\n\n`);
  } else if (pendingCommands.length > 0) {
    for (const ev of pendingCommands) {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    }
    pendingCommands = [];
  }

  const ping = setInterval(() => res.write(": ping\n\n"), 20000);
  req.on("close", () => {
    clearInterval(ping);
    set.delete(res);
  });
});

app.use((_req, res) => {
  res.sendFile(path.join(uiDir, "index.html"));
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Lenlu DJ running on http://0.0.0.0:${port}`);
});
