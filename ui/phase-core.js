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

  return {
    clamp,
    clampMasterVolume,
    masterGainToDbText,
    computeCrossfaderGains,
    computeChannelFaderGain,
    computeFilterParams,
    clampPitchBpm,
    extractYouTubeId,
    parseLrcLyrics,
    findActiveLyricLine,
    validateKeymapBinding,
    escapeHtml,
  };
});
