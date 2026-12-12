const http = require("node:http");
const os = require("node:os");
const { randomBytes } = require("node:crypto");

function networks() {
  const choices = [];
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const { address, internal, family } of entries || []) {
      if (internal || family !== "IPv4" || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) continue;
      const label = /wi-?fi|wlan|^wl/i.test(name) ? "Wi-Fi" : /ethernet|^eth|^en/i.test(name) ? "Ethernet / LAN" : "Network";
      choices.push({ address, label });
    }
  }
  return choices.sort((a,b) => Number(b.label === "Wi-Fi") - Number(a.label === "Wi-Fi"));
}

function validCommand(cmd) {
  if (!cmd || typeof cmd !== "object") return false;
  const { action, deck, pad, index, value } = cmd;
  if (["instantMute","instantUnmute","fadeOutMute","fadeInUnmute"].includes(action)) return true;
  if (["masterVolume","crossfader"].includes(action)) return Number.isFinite(value) && value >= 0 && value <= 1;
  if (deck !== 0 && deck !== 1) return false;
  return ["play","cue","sync"].includes(action) ||
    (action === "hotcue" && Number.isInteger(pad) && pad >= 0 && pad < 4) ||
    (action === "load" && Number.isSafeInteger(index) && index >= 0);
}

// Only the phone controller can cross this boundary. The Rust session stays local.
function createRemote(base, token, discover = networks) {
  let server, address, url;
  function stop() {
    server?.close();
    server?.closeAllConnections();
    server = address = url = undefined;
  }
  async function update(action, index = 0) {
    const choices = discover();
    if (action === "stop" || !choices.some(n => n.address === address)) stop();
    if (action === "start") {
      stop();
      const selected = choices[index];
      if (!selected) throw Error("No private network");
      address = selected.address;
      const prefix = "/" + randomBytes(20).toString("hex");
      const listener = http.createServer(async (req, res) => {
        const fail = code => { res.writeHead(code); res.end(); };
        res.setHeader("Cache-Control","no-store");
        res.setHeader("Referrer-Policy","no-referrer");
        res.setHeader("X-Frame-Options","DENY");
        const host = req.socket.localAddress + ":" + req.socket.localPort;
        if (req.headers.host !== host || !req.url.startsWith(prefix + "/")) return fail(404);
        const route = req.url.slice(prefix.length);
        let body;
        if (req.method === "POST" && route === "/api/remote/command") {
          if (req.headers.origin !== "http://" + host || req.headers["content-type"] !== "application/json") return fail(403);
          if (!(Number(req.headers["content-length"]) <= 1024)) return fail(413);
          try {
            let raw = "";
            req.setEncoding("utf8");
            for await (const chunk of req) raw += chunk;
            const command = JSON.parse(raw);
            if (!validCommand(command)) return fail(400);
            body = JSON.stringify(command);
          } catch { return fail(400); }
        } else if (req.method !== "GET" || !["/remote","/icon.png","/typography.css","/fonts/InterVariable.woff2","/api/remote/events?role=remote"].includes(route)) {
          return fail(404);
        }
        if (server !== listener || res.destroyed) return res.destroy();
        const headers = { "X-Lenlu-Session": token };
        if (body) Object.assign(headers, { "Content-Type":"application/json", "Content-Length":Buffer.byteLength(body) });
        const upstream = http.request(base + route, { method:req.method, headers }, response => {
          res.writeHead(response.statusCode, { "Content-Type":response.headers["content-type"] });
          response.on("error", () => res.destroy());
          response.pipe(res);
        });
        upstream.on("error", () => res.headersSent ? res.destroy() : fail(502));
        res.on("close", () => upstream.destroy());
        upstream.end(body);
      });
      server = listener;
      listener.maxConnections = 32;
      await new Promise((resolve, reject) => {
        listener.once("error", reject);
        listener.listen(0, address, resolve);
      }).catch(err => { stop(); throw err; });
      url = "http://" + address + ":" + listener.address().port + prefix + "/remote";
    }
    return { url, networks:choices.map((n,i) => n.label + (choices.length > 1 ? " " + (i+1) : "")),
      selected: Math.max(0, choices.findIndex(n => n.address === address)) };
  }
  return { update, stop };
}
module.exports = { createRemote };
