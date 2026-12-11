"use strict";

const StudioMedia = (() => {
  let database;
  const open = () => database ||= new Promise((resolve, reject) => {
    const req = indexedDB.open("lenlu-media", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("media");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return {
    async remember(file) {
      const db = await open();
      const key = crypto.randomUUID();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("media", "readwrite");
        tx.objectStore("media").put(file, key);
        tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
      });
      return key;
    },
    async read(key) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const req = db.transaction("media").objectStore("media").get(key);
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      });
    }
  };
})();

(() => {
  const desktop = window.studioDesktop;
  const dialog = $("workspaceDialog");
  const ask = (title, text, buttons, opts) => StudioDialogs.ask(title, text, buttons, { immediate: true, private: true, ...opts });
  const label = (s, alt = "") => typeof s === "string" ? StudioDialogs.friendly(s).slice(0, 160) : alt;
  const num = (n, fallback, min, max) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  const choice = (v, values, fallback) => values.includes(v) ? v : fallback;
  const flag = (v, fallback) => typeof v === "boolean" ? v : fallback;
  const trackKey = t => t ? t.mediaId || t.youtubeId || t.name : null;
  const collections = ["All tracks", "Favorites", "Local audio", "YouTube queue"];
  let collection = collections[0], name = "Studio", id = crypto.randomUUID(), handle = null, baseline, busy = false;
  let windows = null;
  const panelIds = [...document.querySelectorAll("[data-card-id]")].map(el => el.dataset.cardId);
  const playing = () => decks.some(d => !!d.node);
  StudioDialogs.setLive(() => activeWorkspacePage === "Decks" && playing());
  setInterval(StudioDialogs.refresh, 240);

  function selectCollection(next) {
    collection = choice(next, collections, collections[0]);
    window.collectionFilter = t => collection === "Favorites" ? t.fav : collection === "Local audio" ? t.imported :
      collection === "YouTube queue" ? ytSavedItems.some(item => item.id === t.youtubeId) : true;
    $("collectionList").replaceChildren(...collections.map(item => {
      const btn = document.createElement("button"); btn.textContent = item;
      btn.setAttribute("aria-pressed", String(item === collection)); btn.onclick = () => selectCollection(item); return btn;
    }));
    render();
  }
  function deckData(d) {
    return {track: trackKey(d.track), bpm: d.bpm, offset: d.offset, level: d.level, pfl:d.pfl,
      eq: d.eq.map((_, i) => Number($(d.index ? "eqColB" : "eqColA").querySelectorAll(".knob")[2-i].getAttribute("aria-valuenow"))),
      trim: d.trimDb || 0, filter: d.filterPosition || 0,
      loop: { active:d.loopActive, start:d.loopStart, end:d.loopEnd, beats:d.loopBeats },
      wet:d.fxWetLevel, beat:d.fxBeatMult, fx:[...d.fxActive].sort(), stems:[...d.stemsMuted].sort(),
      pad:d.padMode, quantize:d.quantize, slip:d.slipMode, vinyl:d.vinylMode, masterTempo:d.masterTempo };
  }
  function snapshot() {
    return { schemaVersion:2, id, name, layout:{...layoutPrefs}, panels:structuredClone(cardPrefs), windows,
      tracks: library.map(t => ({key:trackKey(t), name:t.name, artist:t.artist, mediaId:t.mediaId, youtubeId:t.youtubeId, bpm:t.bpm,
        musicalKey:t.key, genre:t.genre, cues:[...t.cues], favorite:t.fav})),
      decks:decks.map(deckData), equalizers:structuredClone(eqRevState),
      mixer:{ master:Number($("master").value), muted:masterMuted, cross:currentCrossValue, curve:S("crossfaderCurve") },
      library:{ search:$("search").value, sort:sortKey, ascending:sortAsc, genre:selectedGenre, collection,
        selected:trackKey(selectedTrack), queue:ytSavedItems.map(({id,title,artist}) => ({id,title,artist})) }, page:activeWorkspacePage };
  }
  document.fonts.ready.then(() => {
    for (const [i,track] of library.entries()) {
      track._sleeveUrl = null;
      if (!track.photoSrc) track.coverUrl = null;
      DeckPro.ensureTrackArtwork(track,i);
    }
    refreshCarousel(); render(); decks.forEach(d => { d.syncArtwork(); d.draw(true); });
  });
  selectCollection(collection);
  const defaults = snapshot();
  Object.assign(defaults, { layout:{...DEFAULT_LAYOUT}, panels:{}, equalizers:defaultEqRevState(), windows:null });
  defaults.mixer.curve = PhaseSettings.defaults.crossfaderCurve;
  defaults.library.queue = DEFAULT_YT_SUGGESTIONS.map(({id,title,artist}) => ({id,title,artist}));
  function recent() {
    try { const list = JSON.parse(localStorage.getItem("studio.recent")); return Array.isArray(list) ? list.slice(0,10) : []; } catch { return []; }
  }
  function remember(doc) {
    localStorage.setItem("studio.recent", JSON.stringify([doc, ...recent().filter(d => d.id !== doc.id)].slice(0,10)));
  }
  const dirty = () => JSON.stringify(snapshot()) !== baseline;
  const readWindows = async () => { if (desktop) windows = await desktop.layout(); };
  const recovery = async doc => {
    if (desktop) return desktop.writeRecovery(doc);
    if (doc) localStorage.setItem("studio.recovery", JSON.stringify(doc)); else localStorage.removeItem("studio.recovery");
  };
  function parse(raw) {
    const doc = typeof raw === "string" ? JSON.parse(raw) : structuredClone(raw);
    if (doc?.schemaVersion === 1) {
      doc.panels ??= doc.cardPrefs || {}; doc.schemaVersion = 2;
    }
    if (doc?.schemaVersion !== 2 || typeof doc.name !== "string" || !Array.isArray(doc.decks) ||
        doc.decks.length !== 2 || !doc.decks.every(d => d && typeof d === "object") ||
        !Array.isArray(doc.tracks) || doc.tracks.length > 5000 || !doc.tracks.every(t => t && typeof t.key === "string" && typeof t.name === "string"))
      throw Error("Invalid workspace");
    return doc;
  }
  async function findTrack(t) {
    let track = library.find(x => trackKey(x) === t.key);
    if (!track) {
      const common = {name:label(t.name,"Untitled"), artist:label(t.artist,"Local audio"), genre:label(t.genre),
        key:label(t.musicalKey), bpm:num(t.bpm,128,20,400)};
      if (typeof t.mediaId === "string") {
        const file = await StudioMedia.read(t.mediaId);
        if (!file) return null;
        track = {...common, mediaId:t.mediaId, imported:true, buffer:await ctx.decodeAudioData(await file.arrayBuffer())};
      } else if (typeof t.youtubeId === "string" && /^[\w-]{11}$/.test(t.youtubeId) && await StudioDialogs.permit("network")) {
        track = {...common, youtubeId:t.youtubeId, ytEmbedOnly:true};
      } else return null;
      add(track);
    }
    track.fav = !!t.favorite;
    track.cues = Array.from({length:4}, (_,i) => num(t.cues?.[i],null,0,track.buffer.duration));
    return track;
  }
  function restoreDeck(d, data, track) {
    if (track) d.load(track); else d.unload();
    if (track) {
      d.bpm=num(data.bpm,track.bpm,20,400); d.rate=d.bpm/track.bpm;
      d.el.querySelector(".bpm-input").value=d.bpm;
      d.seek(num(data.offset,0,0,track.buffer.duration));
      const loop=data.loop || {};
      d.loopStart=num(loop.start,0,0,track.buffer.duration); d.loopEnd=num(loop.end,0,d.loopStart,track.buffer.duration);
      d.loopBeats=num(loop.beats,0,0,128); d.loopActive=!!loop.active && d.loopEnd>d.loopStart;
    }
    d.knobResetters.eq.forEach((set,i) => set(num(data.eq?.[2-i],0,-24,12)));
    d.knobResetters.trim(num(data.trim,0,-12,12)); d.knobResetters.filter(num(data.filter,0,-1,1));
    channelFaders[d.index].set(num(data.level,.82,0,1));
    const pfl = $(d.index ? "pflB":"pflA"); if (d.pfl !== !!data.pfl) pfl.click();
    for (const [field,control,fallback] of [["slipMode","slip",false],["vinylMode","vinyl",true],["masterTempo","mt",true],["quantize","quantize",true]]) {
      const key = ({slipMode:"slip",vinylMode:"vinyl"})[field] || field;
      if (d[field] !== flag(data[key],fallback)) d.el.querySelector("[data-"+control+"]").click();
    }
    d.fxWetLevel=num(data.wet,.38,0,1); d.fxBeatMult=num(data.beat,.5,.25,1);
    d.el.querySelector("[data-fx-wet]").value=d.fxWetLevel; d.el.querySelector("[data-fx-beat]").value=d.fxBeatMult;
    d.fxActive=new Set(["echo","reverb","flanger","drive"].filter(v=>Array.isArray(data.fx)&&data.fx.includes(v)));
    d.stemsMuted=new Set(["bass","drums","vocal","inst"].filter(v=>Array.isArray(data.stems)&&data.stems.includes(v)));
    d.el.querySelector('[data-padmode="'+choice(data.pad,["cue","loop","roll","fx","stems"],"cue")+'"]').click();
    d.refreshEffects(); d.draw(true);
  }
  function validatedLayout(raw = {}) {
    const result={...DEFAULT_LAYOUT};
    const choices={order:["standard","reverse","mixer-left","mixer-right"], preset:["pro","minimal","waves","crate"]};
    for (const [key,select] of Object.entries({skin:"laySkinSelect",fontScale:"layFontScale",waveSize:"layWaveSize",platterSize:"layPlatterSize"})) {
      choices[key]=[...$(select).options].map(o=>o.value);
    }
    for (const [k,def] of Object.entries(result)) result[k]=typeof def==="boolean" ? flag(raw?.[k],def) : choice(raw?.[k],choices[k] || [def],def);
    return result;
  }
  async function apply(doc, nextHandle) {
    const missing = new Set(), available = new Map();
    for (const t of doc.tracks) {
      try { const track=await findTrack(t); if (track) {available.set(t.key,track); continue;} } catch {}
      missing.add(label(t.name,"Unavailable track"));
    }
    decks.forEach(d => d.stop());
    name=label(doc.name,"Studio") || "Studio"; id=typeof doc.id==="string" ? doc.id : crypto.randomUUID(); handle=nextHandle;
    layoutPrefs=validatedLayout(doc.layout);
    cardPrefs=Object.fromEntries(panelIds.filter(k => doc.panels?.[k] && typeof doc.panels[k]==="object")
      .map(k=>[k,PhaseCore.clampCardDimensions(doc.panels[k])]));
    applyLayoutPrefs(); saveCardPrefs();
    eqRevState=defaultEqRevState().map((def,i)=>{
      const eq=doc.equalizers?.[i] || {};
      return {...def,eqEnabled:eq.eqEnabled!==false,eqPreset:label(eq.eqPreset,def.eqPreset),
        bands:PhaseCore.clampTenBandEq(Array.isArray(eq.bands)?eq.bands:[]), revPreset:label(eq.revPreset,def.revPreset),
        reverb:PhaseCore.computeReverbParams(eq.reverb || {})};
    });
    decks.forEach((d,i)=>restoreDeck(d,doc.decks[i],available.get(doc.decks[i].track)));
    pushEqRevToDecks(); saveEqRevPrefs(); syncEqPageUi(); syncFxStudioStems();
    PhaseSettings.set("crossfaderCurve",choice(doc.mixer?.curve,["linear","equal-power","cut","smooth"],"equal-power"));
    window.phaseCrossFader.set(num(doc.mixer?.cross,.5,0,1)); setMasterVolume(num(doc.mixer?.master,.85,0,1));
    masterMuted=!!doc.mixer?.muted; masterRampFactor=masterMuted?0:1;
    masterMuteGain.gain.cancelScheduledValues(ctx.currentTime); masterMuteGain.gain.value=masterRampFactor;
    setMuteButtonsState(masterMuted?"btnInstantMute":"btnInstantUnmute"); syncYouTubeMixVolumes();
    const view=doc.library || {};
    ytSavedItems=Array.isArray(view.queue)?view.queue.filter(v=>v && typeof v.id==="string" && /^[\w-]{11}$/.test(v.id))
      .map(v=>({id:v.id,title:label(v.title),artist:label(v.artist)})):[]; saveYtList(); renderYtSavedList();
    $("search").value=label(view.search);sortKey=choice(view.sort,Object.keys(SORT_LABELS),"");sortAsc=view.ascending!==false;
    setGenre(choice(view.genre,["All","House","Techno","YT","Local"],"All"));selectCollection(view.collection);
    selectedTrack=available.get(view.selected) || decks[0].track || library[0];activeCarouselIndex=Math.max(0,library.indexOf(selectedTrack));
    refreshCarousel(); render(); switchWorkspacePage(doc.page);
    windows=doc.windows || null;
    if (desktop) {await desktop.applyLayout(windows); await readWindows();}
    baseline=JSON.stringify(snapshot()); await recovery(null);
    if (missing.size) await ask("Missing tracks","The rest of the workspace is ready. Skipped tracks:\n"+[...missing].join("\n"),["OK"]);
  }
  async function save(as = false) {
    let newName=name;
    if (as) {
      newName=await ask("Save workspace as","Choose a name for this workspace.",["Cancel","Save"],{initial:name});
      if (newName==="Cancel") return false;
    }
    if (!await StudioDialogs.permit("files")) return false;
    await readWindows(); const doc=snapshot();
    doc.name=newName; if (as) doc.id=crypto.randomUUID();
    if (desktop) {
      const next=await desktop.save(doc,as?null:handle); if (!next) return false; handle=next;
    } else {
      const blob=new Blob([JSON.stringify(doc,null,2)],{type:"application/json"});
      const url=URL.createObjectURL(blob), link=document.createElement("a");
      link.href=url; link.download=newName.replace(/[^\p{L}\p{N} _-]/gu,"")+".djworkspace"; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    id=doc.id; name=doc.name; remember(doc); baseline=JSON.stringify(doc); await recovery(null);return true;
  }
  async function canLeave() {
    await readWindows();
    if (playing() && await ask("Audio is playing","Stop the decks and leave this workspace?",["Cancel","Continue"])!=="Continue") return false;
    if (!dirty()) return true;
    const result=await ask("Unsaved changes","Save changes to "+name+" before leaving?",["Cancel","Don’t Save","Save"]);
    return result==="Don’t Save" || (result==="Save" && await save());
  }
  async function open(raw, fileHandle=null) {
    let doc;
    try {doc=parse(raw);} catch {
      if (await ask("Workspace unreadable","Open the default workspace instead?",["Cancel","Use defaults"])!=="Use defaults") return;
      doc={...defaults,id:crypto.randomUUID()}; fileHandle=null;
    }
    if (await canLeave()) { await apply(doc,fileHandle); remember(snapshot()); }
  }
  async function run(fn) {
    if (busy) return;
    busy=true;dialog.close();
    try {await fn();} catch {await ask("Workspace unavailable","The workspace operation could not finish. Check available storage and try again.",["OK"]);}
    finally {busy=false;}
  }
  $("workspaceMenu").onclick=()=>{
    const list=$("wsRecent"); list.replaceChildren();
    for (const doc of recent()) {
      const btn=document.createElement("button");btn.textContent=label(doc.name,"Workspace");btn.onclick=()=>run(()=>open(doc));list.append(btn);
    }
    if (!list.children.length) list.textContent="No saved workspaces yet.";
    $("wsHeading").textContent="Workspace · "+name; dialog.showModal();
  };
  $("wsSave").onclick=()=>run(()=>save()); $("wsSaveAs").onclick=()=>run(()=>save(true));
  $("wsNew").onclick=()=>run(async()=>{
    const next=await ask("Create workspace","Name the new workspace.",["Cancel","Create"],{initial:"Untitled"});
    if (next!=="Cancel" && await canLeave()) await apply({...defaults,name:next,id:crypto.randomUUID()},null);
  });
  $("wsOpen").onclick=()=>run(async()=>{
    if (!await StudioDialogs.permit("files")) return;
    if (desktop) {const file=await desktop.open(); if (file) await open(file.data,file.handle);}
    else $("wsPicker").click();
  });
  $("wsPicker").onchange=e=>run(async()=>{
    const file=e.target.files[0];e.target.value="";
    if (file) await open(file.size<4*1024*1024?await file.text():"");
  });
  $("wsHistory").onclick=()=>{
    dialog.close();const list=$("historyList");list.replaceChildren();
    for(const item of StudioDialogs.history){const li=document.createElement("li");li.textContent=item.message;list.append(li);}
    if (!list.children.length) list.textContent="No notifications yet.";
    $("historyDialog").showModal();
  };
  $("wsPanels").onclick=()=>{dialog.close();switchWorkspacePage("Layout");};
  const close=()=>run(async()=>{
    if (!await canLeave()) return;
    if (desktop) { await recovery(null); await desktop.close(); }
    else await apply({...defaults,id:crypto.randomUUID()},null);
  });
  $("wsClose").onclick=close;
  desktop?.onClose(close);
  window.addEventListener("keydown",e=>{
    if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="s" && !document.querySelector("#studioPrompt[open]")) {
      e.preventDefault();run(()=>save(e.shiftKey));
    }
  },true);
  if (!desktop) window.addEventListener("beforeunload",e=>{
    if (dirty()||playing()) {e.preventDefault();e.returnValue="";}
  });
  async function start() {
    await readWindows();baseline=JSON.stringify(snapshot());
    let saved;
    try {saved=desktop?await desktop.readRecovery():localStorage.getItem("studio.recovery");} catch {}
    if (saved) {
      if (await ask("Recover workspace","Restore the last autosaved session?",["Discard","Restore"])==="Restore") {
        try {await apply(parse(saved),null); baseline="";} catch {await ask("Recovery unavailable","The saved session could not be read.",["OK"]);}
      } else await recovery(null);
    }
    setInterval(async()=>{
      if (busy) return;
      try {await readWindows();if (dirty()) await recovery(snapshot());}
      catch {status("Workspace recovery could not be saved.");}
    },30000);
  }
  start().catch(()=>status("Workspace recovery is unavailable."));
})();
