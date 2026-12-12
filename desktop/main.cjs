const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session } = require("electron");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const readline = require("node:readline");

protocol.registerSchemesAsPrivileged([{ scheme: "studio", privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true
} }]);

const origin = "studio://console";
const token = randomUUID();
const files = new Map();
let main, remote, engine, closing = false;
const resourceDir = app.isPackaged ? path.join(process.resourcesPath, "runtime") : path.join(__dirname, "runtime");
const recovery = () => path.join(app.getPath("userData"), "recovery.djworkspace");
const filters = [{ name: "DJ workspace", extensions: ["djworkspace"] }];

async function writeJson(file, data) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(temp, JSON.stringify(data), { mode: 0o600 });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

function fit(bounds, minWidth, minHeight) {
  if (!bounds || !["x", "y", "width", "height"].every(k => Number.isSafeInteger(bounds[k]) && Math.abs(bounds[k]) < 100000)) return {};
  const area = screen.getDisplayMatching(bounds).workArea;
  const width = Math.min(area.width, Math.max(minWidth, bounds.width));
  const height = Math.min(area.height, Math.max(minHeight, bounds.height));
  return { width, height, x: Math.min(area.x + area.width - width, Math.max(area.x, bounds.x)),
    y: Math.min(area.y + area.height - height, Math.max(area.y, bounds.y)) };
}

function makeWindow(isRemote, bounds) {
  const win = new BrowserWindow({ width: isRemote ? 550 : 1440, height: isRemote ? 680 : 900,
    ...fit(bounds, isRemote ? 320 : 480, 400), backgroundColor: "#101214",
    icon: path.join(resourceDir, "ui", "icon.png"), autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: isRemote ? undefined : path.join(__dirname, "preload.cjs") } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.loadURL(origin + (isRemote ? "/remote" : "/"));
  return win;
}

function openRemote(bounds) {
  if (!remote || remote.isDestroyed()) {
    remote = makeWindow(true, bounds);
    remote.on("closed", () => { remote = null; });
  } else if (bounds) remote.setBounds(fit(bounds, 320, 400));
  remote.focus();
}

function bind(name, handler) {
  ipcMain.handle(name, (e, ...args) => {
    if (e.sender !== main?.webContents || e.senderFrame !== main.webContents.mainFrame || e.senderFrame.url !== origin + "/") throw Error("Unavailable");
    return handler(...args);
  });
}

function startEngine() {
  return new Promise((resolve, reject) => {
    engine = spawn(path.join(resourceDir, process.platform === "win32" ? "lenlu-dj.exe" : "lenlu-dj"),
      ["--no-open", "--port", "0", "--root", resourceDir], {
        cwd: resourceDir, windowsHide: true, env: { ...process.env, LENLU_DESKTOP_TOKEN: token }, stdio: ["ignore", "pipe", "ignore"] });
    engine.once("error", reject);
    engine.once("exit", () => { reject(Error("Engine stopped")); if (!closing && main) app.quit(); });
    const lines = readline.createInterface({ input: engine.stdout });
    lines.on("line", line => {
      const match = /^Console ready at: (http:\/\/127\.0\.0\.1:\d+)$/.exec(line);
      if (match) resolve(match[1]);
    });
  });
}

app.whenReady().then(async () => {
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.on("second-instance", () => { if (main) { main.restore(); main.focus(); } });
  const base = await startEngine();
  const phone = require("./lan.cjs").createRemote(base, token);
  bind("remote-share", (action, index) => phone.update(action, index));
  app.on("will-quit", phone.stop);
  protocol.handle("studio", request => {
    const url = new URL(request.url);
    if (url.host !== "console") return new Response(null, { status: 403 });
    return net.fetch(base + url.pathname + url.search, {
      method: request.method, headers: { "Content-Type": "application/json", "X-Lenlu-Session": token },
      body: request.method === "POST" ? request.body : undefined, duplex: "half", redirect: "manual", signal: request.signal
    });
  });
  // Chromium omits an HTTP referrer for studio://. YouTube requires the
  // installed app identifier as an HTTPS referrer for WebView embeds.
  session.defaultSession.webRequest.onBeforeSendHeaders({
    urls: ["https://www.youtube-nocookie.com/embed/*", "https://www.youtube.com/embed/*"]
  }, (details, done) => {
    const headers = details.requestHeaders;
    if (details.resourceType === "subFrame" && details.webContentsId === main?.webContents.id) {
      for (const key of Object.keys(headers)) if (key.toLowerCase() === "referer") delete headers[key];
      headers.Referer = "https://com.lenlugroups.lenludj/";
    }
    done({ requestHeaders: headers });
  });
  session.defaultSession.setPermissionRequestHandler((contents, perm, done, details) => {
    done(contents === main?.webContents && details.isMainFrame && details.requestingUrl === origin + "/" &&
      (perm === "fullscreen" || (perm === "media" && details.mediaTypes?.every(t => t === "audio"))));
  });
  Menu.setApplicationMenu(null);
  main = makeWindow(false);
  if (process.argv.includes("--verify-install") && process.env.LENLU_SMOKE === "1") {
    main.webContents.once("did-finish-load", async () => {
      try {
        const ready = await main.webContents.executeJavaScript(`(async () => {
          await document.fonts.ready;
          const health = await (await fetch("/api/health")).json();
          const valid = health.engine === "rust-std" && document.fonts.check('16px Inter') &&
            document.querySelectorAll(".deck-title").length === 2 &&
            document.querySelectorAll(".split-handle").length >= 15 && !!window.studioDesktop;
          if (PhaseSettings.get("fadeInSeconds") !== 7.5 || PhaseSettings.get("fadeOutSeconds") !== 7.5) return false;
          StudioDialogs.notify("Installer check");
          const bullet = document.querySelector(".action-bullet");
          if (bullet.hidden || document.querySelector("dialog[open]")) return false;
          await new Promise(resolve => setTimeout(resolve, 1100));
          if (!bullet.hidden) return false;
          const row = document.querySelector("#tracks .row");
          row.dispatchEvent(new MouseEvent("contextmenu", {bubbles:true, cancelable:true}));
          if (!document.querySelector(".track-menu [role=menuitem]")) return false;
          document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles:true}));
          document.querySelector("#workspaceMenu").click();
          return valid && document.querySelector("#workspaceDialog").open;
        })()`);
        if (!ready) throw Error("Incomplete workstation");
        await fs.writeFile(path.join(app.getPath("userData"), "verified"), "ok");
        closing = true; app.quit();
      } catch { closing = true; engine?.kill(); app.exit(1); }
    });
  }
  main.on("close", event => {
    if (!closing && !main.webContents.isCrashed() && !main.webContents.isLoadingMainFrame()) {
      event.preventDefault(); main.webContents.send("close-request");
    }
  });
  main.on("closed", () => { closing = true; remote?.close(); });
  bind("close-approved", () => { closing = true; main.close(); });
  bind("read-workspace", async () => {
    const result = await dialog.showOpenDialog(main, { filters, properties: ["openFile"] });
    if (result.canceled) return null;
    const file = result.filePaths[0];
    if ((await fs.stat(file)).size > 4 * 1024 * 1024) throw Error("Workspace too large");
    const data = await fs.readFile(file, "utf8");
    const handle = randomUUID(); files.set(handle, file);
    return { handle, data };
  });
  bind("save-workspace", async (data, handle) => {
    let file = files.get(handle);
    if (!file) {
      const name = String(data.name || "Studio").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 64) || "Studio";
      const result = await dialog.showSaveDialog(main, { defaultPath: name + ".djworkspace", filters });
      if (result.canceled) return null;
      file = result.filePath;
      handle = randomUUID();
    }
    await writeJson(file, data); files.set(handle, file); return handle;
  });
  bind("recovery-read", async () => {
    try { return await fs.readFile(recovery(), "utf8"); } catch (err) { if (err.code === "ENOENT") return null; throw err; }
  });
  let recoveryWrites = Promise.resolve();
  bind("recovery-write", data => {
    recoveryWrites = recoveryWrites.catch(() => {}).then(() => data ? writeJson(recovery(), data) : fs.rm(recovery(), { force: true }));
    return recoveryWrites;
  });
  bind("window-layout", () => ({ main: main.getNormalBounds(), maximized: main.isMaximized(), remote: remote?.getBounds() ?? null }));
  bind("apply-layout", state => {
    if (state?.main) {
      main.unmaximize(); main.setBounds(fit(state.main, 480, 400));
      if (state.maximized) main.maximize();
    }
    if (state?.remote) openRemote(state.remote); else remote?.close();
    main.focus();
  });
  bind("open-remote", () => openRemote());
  screen.on("display-removed", () => {
    for (const win of BrowserWindow.getAllWindows()) win.setBounds(fit(win.getBounds(), 320, 400));
  });
}).catch(() => {
  dialog.showErrorBox("Lenlu DJ", "The audio workstation could not start. Reopen the app or reinstall this release.");
  closing = true; app.quit();
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { closing = true; engine?.kill(); });
