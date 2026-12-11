"use strict";
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PhaseCore = api;
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function clampMasterVolume(rawValue) {
    if (rawValue === undefined || rawValue === null || rawValue === "") return 0.85;
    const n = Number(rawValue);
    if (!Number.isFinite(n)) return 0.85;
    return Math.max(0, Math.min(1, n));
  }

  function masterGainToDbText(gain) {
    const g = clampMasterVolume(gain);
    if (g <= 0.001) return "-∞ dB";
    const db = 20 * Math.log10(g);
    return (db >= 0 ? "+" : "") + db.toFixed(1) + " dB";
  }

  function computeCrossfaderGains(rawValue, options = {}) {
    const value = clamp(rawValue, 0, 1);
    if (options.disable) {
      return { value, effectivePosition: 0.5, gainA: 1, gainB: 1 };
    }
    const pos = options.hamster ? 1 - value : value;
    const curve = options.curve || "equal-power";
    let gainA = Math.cos((pos * Math.PI) / 2);
    let gainB = Math.cos(((1 - pos) * Math.PI) / 2);

    if (curve === "linear") {
      gainA = 1 - pos;
      gainB = pos;
    } else if (curve === "cut") {
      gainA = pos < 0.92 ? 1 : (1 - pos) / 0.08;
      gainB = pos > 0.08 ? 1 : pos / 0.08;
    } else if (curve === "smooth") {
      const s = pos * pos * (3 - 2 * pos);
      gainA = Math.cos((s * Math.PI) / 2);
      gainB = Math.cos(((1 - s) * Math.PI) / 2);
    }

    return {
      value,
      effectivePosition: pos,
      gainA: Math.max(0, Math.min(1, gainA)),
      gainB: Math.max(0, Math.min(1, gainB)),
    };
  }

  function computeChannelFaderGain(rawValue, options = {}) {
    let t = clamp(rawValue, 0, 1);
    if (options.hamster) t = 1 - t;
    const curve = options.curve || "logarithmic";
    if (curve === "linear") return t;
    if (curve === "exponential") return t <= 0 ? 0 : Math.pow(t, 2.6);
    // default "logarithmic" hardware fader taper
    return t <= 0 ? 0 : Math.pow(t, 1.75);
  }

  function computeFilterParams(norm) {
    const n = clamp(norm, -1, 1);
    if (Math.abs(n) < 0.06) {
      return { type: "allpass", frequency: 1000 };
    }
    if (n < 0) {
      return {
        type: "lowpass",
        frequency: Math.max(120, 200 * Math.pow(90, 1 + n)),
      };
    }
    return {
      type: "highpass",
      frequency: Math.min(6000, 80 * Math.pow(60, n)),
    };
  }

  function clampPitchBpm(currentBpm, baseBpm, delta, pitchRangePct) {
    const base = Math.max(20, Number(baseBpm) || 128);
    const maxPct = Math.max(0.01, Math.min(1, (Number(pitchRangePct) || 8) / 100));
    const minBpm = base * (1 - maxPct);
    const maxBpm = base * (1 + maxPct);
    const bpm = Math.max(minBpm, Math.min(maxBpm, Number(currentBpm || base) + Number(delta || 0)));
    return { bpm, rate: bpm / base };
  }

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
        if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0]) && /^[a-zA-Z0-9_-]{11}$/.test(parts[1])) {
          return parts[1];
        }
        for (const p of parts) {
          if (/^[a-zA-Z0-9_-]{11}$/.test(p) && !["embed", "shorts", "live", "watch"].includes(p)) {
            return p;
          }
        }
      }
    } catch {}
    const m = s.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function parseLrcLyrics(text) {
    const lines = [];
    const src = String(text || "");
    const offset = Number(src.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
    for (const row of src.split(/\r?\n/)) {
      const times = [...row.matchAll(/\[(\d+):(\d{2}(?:\.\d+)?)\]/g)];
      if (!times.length) continue;
      const words = row.replace(/\[[^\]]*\]/g, "").trim();
      for (const match of times) {
        const time = Math.max(0, Number(match[1]) * 60 + Number(match[2]) - offset);
        lines.push({ time, words });
      }
    }
    return lines.sort((a, b) => a.time - b.time);
  }

  function findActiveLyricLine(lyrics, timeSec, fallbackText = "") {
    if (!Array.isArray(lyrics) || !lyrics.length) return fallbackText;
    let low = 0;
    let high = lyrics.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (lyrics[mid].time <= timeSec) low = mid + 1;
      else high = mid;
    }
    return lyrics[low - 1]?.words || "";
  }

  const BLOCKED_REBIND_KEYS = new Set(["shift", "control", "alt", "meta", "capslock", "tab"]);

  function validateKeymapBinding(actions, currentMap, actionId, rawKey) {
    const normalizedKey = String(rawKey || "").toLowerCase();
    if (!normalizedKey || BLOCKED_REBIND_KEYS.has(normalizedKey)) {
      return { ok: false, reason: "ignored-modifier", normalizedKey, conflictAction: null };
    }
    if (normalizedKey === "escape") {
      return { ok: false, reason: "cancelled", normalizedKey, conflictAction: null };
    }
    const conflict = (actions || []).find((a) => a.id !== actionId && currentMap?.[a.id] === normalizedKey) || null;
    if (conflict) {
      return { ok: false, reason: "duplicate", normalizedKey, conflictAction: conflict };
    }
    return { ok: true, reason: "ok", normalizedKey, conflictAction: null };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseYouTubeSearchData(htmlOrJson, maxResults = 16) {
    let data = htmlOrJson;
    if (typeof htmlOrJson === "string") {
      const m = htmlOrJson.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (!m) return [];
      try {
        data = JSON.parse(m[1]);
      } catch {
        return [];
      }
    }
    if (!data || typeof data !== "object") return [];
    const results = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== "object" || results.length >= maxResults) return;
      if (node.videoRenderer && typeof node.videoRenderer === "object") {
        const v = node.videoRenderer;
        const id = v.videoId;
        if (id && /^[a-zA-Z0-9_-]{11}$/.test(id) && !seen.has(id)) {
          seen.add(id);
          const title =
            (Array.isArray(v.title?.runs) ? v.title.runs.map((r) => r.text).join("") : v.title?.simpleText) ||
            `YouTube (${id})`;
          const artist =
            v.ownerText?.runs?.[0]?.text ||
            v.longBylineText?.runs?.[0]?.text ||
            v.shortBylineText?.runs?.[0]?.text ||
            "YouTube Audio";
          const duration =
            v.lengthText?.simpleText ||
            (Array.isArray(v.lengthText?.runs) ? v.lengthText.runs.map((r) => r.text).join("") : "") ||
            "LIVE";
          results.push({
            id,
            title: title.trim(),
            artist: artist.trim(),
            duration: duration.trim(),
            thumbnailUrl: `/api/youtube/thumb?id=${encodeURIComponent(id)}`,
          });
        }
        return;
      }
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          if (results.length >= maxResults) break;
          walk(node[i]);
        }
      } else {
        const vals = Object.values(node);
        for (let i = 0; i < vals.length; i++) {
          if (results.length >= maxResults) break;
          walk(vals[i]);
        }
      }
    };
    walk(data);
    return results;
  }

  function clampCardDimensions(dims = {}) {
    const out = {};
    if (dims.widthScale !== undefined) out.widthScale = clamp(dims.widthScale, 0.45, 1.85);
    if (dims.heightPx !== undefined && dims.heightPx !== null) out.heightPx = Math.round(clamp(dims.heightPx, 92, 820));
    if (dims.compact !== undefined) out.compact = !!dims.compact;
    if (dims.hidden !== undefined) out.hidden = !!dims.hidden;
    if (dims.accent !== undefined) out.accent = String(dims.accent || "");
    return out;
  }

  function formatRuntimeHms(elapsedMs) {
    const totalSec = Math.max(0, Math.floor((Number(elapsedMs) || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
  }

  function computeYouTubeEmbedVolume({
    level = 0.82,
    crossGain = 0.707,
    masterRampFactor = 1,
    masterVolume = 0.85,
    muted = false,
  } = {}) {
    if (muted || masterRampFactor <= 0.001 || level <= 0.001 || masterVolume <= 0.001) {
      return { muted: true, volume: 0 };
    }
    // Normalize against default mix position (level 0.82, center xf 0.707, master 0.85) so YouTube starts unmuted at full 100% volume
    const normLevel = clamp(level / 0.82, 0, 1.2);
    const normCross = clamp(crossGain / 0.707, 0, 1.2);
    const normMaster = clamp(masterVolume / 0.85, 0, 1.2);
    const scaled = Math.round(clamp(normLevel * normCross * masterRampFactor * normMaster, 0, 1) * 100);
    return { muted: scaled === 0, volume: scaled };
  }

  const EQ_BAND_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    club: [4.5, 3.5, 1.5, -1, -1.5, 0, 1.5, 3, 3.5, 2.5],
    bass: [7, 5.5, 3.5, 1.5, 0, -1, -1, 0.5, 1, 1],
    vocal: [-3, -2, -0.5, 1, 2.5, 4, 4.5, 3, 1.5, 0.5],
    crisp: [-1, 0, 0, 0, 0.5, 1.5, 3, 4.5, 5.5, 5],
  };

  function clampTenBandEq(bands) {
    const arr = Array.isArray(bands) ? bands : [];
    return EQ_BAND_FREQS.map((_, idx) => {
      const n = Number(arr[idx]);
      if (!Number.isFinite(n)) return 0;
      return Math.round(clamp(n, -12, 12) * 10) / 10;
    });
  }

  const REVERB_PRESETS = {
    room: { decaySec: 0.75, preDelayMs: 12, dampHz: 7200, mix: 0.22 },
    club: { decaySec: 1.35, preDelayMs: 18, dampHz: 5400, mix: 0.34 },
    plate: { decaySec: 1.9, preDelayMs: 8, dampHz: 8600, mix: 0.4 },
    hall: { decaySec: 2.8, preDelayMs: 32, dampHz: 4200, mix: 0.48 },
    arena: { decaySec: 4.1, preDelayMs: 48, dampHz: 3400, mix: 0.58 },
  };

  function computeReverbParams(cfg = {}) {
    return {
      enabled: cfg.enabled !== false,
      decaySec: Math.round(clamp(cfg.decaySec ?? 1.4, 0.2, 4.5) * 100) / 100,
      preDelayMs: Math.round(clamp(cfg.preDelayMs ?? 18, 0, 120)),
      dampHz: Math.round(clamp(cfg.dampHz ?? 5400, 1200, 12000)),
      mix: Math.round(clamp(cfg.mix ?? 0, 0, 1) * 100) / 100,
    };
  }

  return {
    clamp,
    clampMasterVolume,
    masterGainToDbText,
    computeCrossfaderGains,
    computeChannelFaderGain,
    computeFilterParams,
    clampPitchBpm,
    extractYouTubeId,
    parseYouTubeSearchData,
    parseLrcLyrics,
    findActiveLyricLine,
    validateKeymapBinding,
    clampCardDimensions,
    formatRuntimeHms,
    computeYouTubeEmbedVolume,
    EQ_BAND_FREQS,
    EQ_PRESETS,
    clampTenBandEq,
    REVERB_PRESETS,
    computeReverbParams,
    escapeHtml,
  };
});

