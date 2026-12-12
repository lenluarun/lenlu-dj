"use strict";
const StudioDialogs = (() => {
  const box = document.getElementById("studioPrompt");
  const titleEl = document.getElementById("promptTitle");
  const textEl = document.getElementById("promptText");
  const actions = document.getElementById("promptActions");
  const history = [];
  const queue = [];
  const currentPermission = new Map();
  let active;


  function friendly(value) {
    return String(value ?? "")
      .replace(/(?:https?|file):\/\/[^\s<>"']+/gi, "network device")
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, "network device")
      .replace(/(?:[\da-f]{1,4}:){2,}[\da-f:]+|::[\da-f:]*[\da-f]/gi, "network device")
      .replace(/(?:[A-Z]:[\\/]|\\\\|\/(?:Users|home|private|tmp|var|mnt|Volumes)\/)[^\n<>"']+/gi, "local file")
      .replace(/\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi, "device")
      .slice(0, 2000);
  }
  const bullet = document.createElement("div");
  bullet.className = "action-bullet";
  bullet.setAttribute("role", "status");
  bullet.hidden = true;
  document.body.append(bullet);
  let timeout;
  function notify(message) {
    message = friendly(message);
    if (history[0]?.message !== message) history.unshift({title:"Lenlu DJ", message});
    history.length = Math.min(50, history.length);
    clearTimeout(timeout);
    (document.querySelector("dialog[open]") || document.body).append(bullet);
    bullet.textContent = message;
    bullet.hidden = false;
    timeout = setTimeout(() => { bullet.hidden = true; }, 1000);
  }
  let pending = 0;
  function loading() {
    document.body.classList.add("studio-loading");
    pending++;
    return () => { if (--pending === 0) document.body.classList.remove("studio-loading"); };
  }
  function pump() {
    if (active) return;
    if (!queue.length) return;
    active = queue.shift();
    titleEl.textContent = active.title;
    textEl.textContent = active.message;
    actions.replaceChildren();
    for (const label of active.buttons) {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = label;
      button.onclick = () => {
        finish(label);
      };
      actions.append(button);
    }
    active.parent = document.querySelector("dialog[open]");
    active.parent?.close();
    box.showModal();
  }
  function dismiss(item) {
    box.close();
    if (item.parent?.isConnected && !item.parent.open) item.parent.showModal();
  }
  function finish(label) {
    const item = active;
    if (!item) return;
    dismiss(item); active = null;
    item.resolve(label);
    queueMicrotask(pump);
  }
  box.addEventListener("cancel", e => { e.preventDefault(); finish(active?.cancel); });
  function ask(title, message, buttons = ["OK"], options = {}) {
    if (buttons.length === 1) { notify(message); return Promise.resolve(buttons[0]); }
    title = friendly(title); message = friendly(message);
    const key = JSON.stringify([title, message, buttons]);
    const existing = [active, ...queue].find(x => x?.key === key);
    if (existing) return existing.promise;
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    const item = { title, message, buttons, key, resolve, promise, cancel: buttons[0], ...options };
    queue.push(item); pump();
    return promise;
  }
  function permit(key) {
    if (key !== "mic") return Promise.resolve(true);
    if (!currentPermission.has(key)) currentPermission.set(key, requestChoice(key).finally(() => currentPermission.delete(key)));
    return currentPermission.get(key);
  }
  async function requestChoice(key) {
    const store = "studio.permission." + key;
    const choice = localStorage.getItem(store);
    if (choice) return choice === "allow";
    const title = "Microphone", reason = "Use the selected microphone for talkover and line input.";
    const answer = await ask(title, reason, ["Not now", "Allow"], { immediate: true, private: true });
    const allowed = answer === "Allow";
    localStorage.setItem(store, allowed ? "allow" : "deny");
    if (!allowed) await ask(title, title + " is unavailable for this profile.", ["OK"], { immediate: true });
    return allowed;
  }
  return { notify, loading, ask, friendly, permit, history };
})();
