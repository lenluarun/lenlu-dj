"use strict";
const StudioDialogs = (() => {
  const box = document.getElementById("studioPrompt");
  const titleEl = document.getElementById("promptTitle");
  const textEl = document.getElementById("promptText");
  const actions = document.getElementById("promptActions");
  const input = document.getElementById("promptName");
  const history = [];
  const queue = [];
  const currentPermission = new Map();
  let active;
  let live = () => false;

  function friendly(value) {
    return String(value ?? "")
      .replace(/(?:https?|file):\/\/[^\s<>"']+/gi, "network device")
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, "network device")
      .replace(/(?:[\da-f]{1,4}:){2,}[\da-f:]+|::[\da-f:]*[\da-f]/gi, "network device")
      .replace(/(?:[A-Z]:[\\/]|\\\\|\/(?:Users|home|private|tmp|var|mnt|Volumes)\/)[^\n<>"']+/gi, "local file")
      .replace(/\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi, "device")
      .slice(0, 2000);
  }
  function pump() {
    if (active) return;
    const i = queue.findIndex(item => item.immediate || !live());
    if (i < 0) return;
    active = queue.splice(i, 1)[0];
    titleEl.textContent = active.title;
    textEl.textContent = active.message;
    input.hidden = active.initial === undefined;
    input.value = active.initial ?? "";
    actions.replaceChildren();
    for (const label of active.buttons) {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = label;
      button.onclick = () => {
        if (!input.hidden && label !== active.cancel && !input.value.trim()) return input.focus();
        finish(label);
      };
      actions.append(button);
    }
    active.parent = document.querySelector("dialog[open]");
    active.parent?.close();
    box.showModal();
    if (!input.hidden) { input.focus(); input.select(); }
  }
  function dismiss(item) {
    box.close();
    if (item.parent?.isConnected && !item.parent.open) item.parent.showModal();
  }
  function finish(label) {
    const item = active;
    if (!item) return;
    dismiss(item); active = null;
    item.resolve(!input.hidden && label !== item.cancel ? friendly(input.value.trim()) : label);
    queueMicrotask(pump);
  }
  box.addEventListener("cancel", e => { e.preventDefault(); finish(active?.cancel); });
  input.onkeydown = e => { if (e.key === "Enter") actions.lastElementChild.click(); };
  function ask(title, message, buttons = ["OK"], options = {}) {
    title = friendly(title); message = friendly(message);
    const key = JSON.stringify([title, message, buttons]);
    const existing = [active, ...queue].find(x => x?.key === key);
    if (existing) return existing.promise;
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    const item = { title, message, buttons, key, resolve, promise, cancel: buttons[0], ...options };
    if (!options.private) {
      history.unshift({title, message});
      history.length = Math.min(50, history.length);
    }
    if (item.immediate && active && !active.immediate && live()) {
      dismiss(active); queue.unshift(active); active = null;
    }
    queue.push(item); pump();
    return promise;
  }
  function refresh() {
    if (active && !active.immediate && live()) {
      dismiss(active); queue.unshift(active); active = null;
    }
    pump();
  }
  const permissionMessages = {
    files: ["File access", "Open files you choose for your library, sampler, lyrics, or workspace."],
    mic: ["Microphone", "Use the selected microphone for talkover and line input."],
    network: ["Online media", "Connect to YouTube to search for and play online tracks."],
    remote: ["Remote control", "Open a controller for the current mix."]
  };
  function permit(key) {
    if (!currentPermission.has(key)) currentPermission.set(key, requestChoice(key).finally(() => currentPermission.delete(key)));
    return currentPermission.get(key);
  }
  async function requestChoice(key) {
    const store = "studio.permission." + key;
    const choice = localStorage.getItem(store);
    if (choice) return choice === "allow";
    const [title, reason] = permissionMessages[key];
    const answer = await ask(title, reason, ["Not now", "Allow"], { immediate: true, private: true });
    const allowed = answer === "Allow";
    localStorage.setItem(store, allowed ? "allow" : "deny");
    if (!allowed) await ask(title, title + " is unavailable for this profile.", ["OK"], { immediate: true });
    return allowed;
  }
  document.addEventListener("click", async e => {
    const file = e.target.closest('input[type="file"]');
    if (!file || localStorage.getItem("studio.permission.files") === "allow") return;
    e.preventDefault();
    if (await permit("files")) file.click();
  }, true);
  return { ask, friendly, permit, history, refresh, setLive: fn => { live = fn; } };
})();
