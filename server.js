import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT) || 3000;
const uiDir = path.join(__dirname, "ui");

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

function extractYouTubeId(raw) {
  const s = String(raw || "").trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const seg = u.pathname.split("/").filter(Boolean)[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) return seg;
    }
    if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      for (const p of parts) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(p) && !["embed", "shorts", "live", "watch"].includes(p)) {
          return p;
        }
      }
      if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0]) && /^[a-zA-Z0-9_-]{11}$/.test(parts[1])) {
        return parts[1];
      }
    }
  } catch {}
  const m = s.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

const resolvedStreamCache = new Map();

app.get("/health", (_req, res) => {
  res.json({ status: "ok", remoteClients: stateClients.size });
});

app.get("/remote", (_req, res) => {
  res.sendFile(path.join(uiDir, "remote.html"));
});

app.get("/api/youtube/thumb", async (req, res) => {
  const id = extractYouTubeId(req.query.id);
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

app.get("/api/youtube/resolve", async (req, res) => {
  const id = extractYouTubeId(req.query.url || req.query.id);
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
