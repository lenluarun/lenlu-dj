"use strict";
const $ = id => document.getElementById(id);
const ctx = new AudioContext(), masterGain = ctx.createGain(), capture = ctx.createMediaStreamDestination();
const limiter=ctx.createDynamicsCompressor();
limiter.threshold.value=-2;limiter.knee.value=0;limiter.ratio.value=20;
limiter.attack.value=.003;limiter.release.value=.08;
const ceiling=ctx.createWaveShaper();
ceiling.curve=new Float32Array([-1,0,1]);
masterGain.connect(limiter);limiter.connect(ceiling);
ceiling.connect(ctx.destination);ceiling.connect(capture); masterGain.gain.value = .75;
const decks = [], library = [];
const status = message => $("notice").textContent = message;
const colors = ["#e7b84d","#ffcf77","#ca9437","#e4af58"];
const deckName=i=>i<26?String.fromCharCode(65+i):String(i+1);
const deckColor=i=>colors[i%colors.length];
function demo(name,bpm,root) {
  const rate=22050, beat=60/bpm, buffer=ctx.createBuffer(1,Math.round(rate*beat*32),rate), data=buffer.getChannelData(0);
  for(let i=0;i<data.length;i++){
    const t=i/rate,n=Math.floor(t/beat),phase=t%beat,half=t%(beat/2);
    const bass=root*[1,1,1.5,1.333][Math.floor(n/4)%4];
    data[i]=.44*Math.exp(-phase*16)*Math.sin(2*Math.PI*(48*phase+2*(1-Math.exp(-phase*40))))+
      .19*Math.sin(2*Math.PI*bass*t)*Math.exp(-half*9)+.09*Math.sin(2*Math.PI*bass*4*t)*Math.exp(-half*13)+
      .10*Math.sin(i*1.67+Math.sin(i*.77)*5)*Math.exp(-half*80);
  }
  return {name,bpm,buffer};
}
function peaks(buffer){
  const data=buffer.getChannelData(0), result=[];
  for(let x=0;x<480;x++){
    let peak=0,end=Math.floor((x+1)*data.length/480);
    for(let i=Math.floor(x*data.length/480);i<end;i+=Math.max(1,Math.floor(data.length/48000)))peak=Math.max(peak,Math.abs(data[i]));
    result.push(peak);
  }
  return result;
}
function add(track){track.peaks=peaks(track.buffer);track.cues=Array(8).fill(null);library.push(track);}
function createDeck(index){
  const el=document.createElement("article"),letter=deckName(index);
  el.className="deck";el.style.setProperty("--color",deckColor(index));
  el.innerHTML='<div class="row"><span class="tag">DECK '+letter+'</span><h3>Empty deck</h3><span class="meta">0:00</span></div><canvas width="960" height="150" class="wave" aria-label="Track overview, click to seek"></canvas><div class="transport"><button data-play>Play</button><button data-pfl disabled aria-pressed="false">Headphones</button><button data-start>Cue</button><button data-loop>Loop</button><select data-beats aria-label="Loop length"><option>4</option><option>8</option><option>16</option></select><button data-sync>Sync</button><button data-quantize aria-pressed="false" title="Snap new hot cues to the nearest beat">Quantize</button><label>BPM <input class="bpm" type="number" min="20" max="400" step=".1"></label></div><div class="controls"></div><div class="pads"></div>';
  $("decks").append(el);
  const find=s=>el.querySelector(s), gain=ctx.createGain(), side=ctx.createGain();
  const eq=["lowshelf","peaking","highshelf"].map((type,i)=>{const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=[250,1100,3500][i];return f;});
  const filter=ctx.createBiquadFilter();
  filter.type="lowpass";
  filter.frequency.value=ctx.sampleRate/2;
  filter.Q.value=-3;
  eq[0].connect(eq[1]);eq[1].connect(eq[2]);eq[2].connect(filter);filter.connect(gain);gain.connect(side);side.connect(masterGain);
  const echo=ctx.createDelay(4), feedback=ctx.createGain(), wet=ctx.createGain();
  feedback.gain.value=.35;wet.gain.value=0;
  filter.connect(echo);echo.connect(feedback);feedback.connect(echo);
  echo.connect(wet);wet.connect(gain);
  const meter=ctx.createAnalyser();meter.fftSize=256;side.connect(meter);
  const d={el,meter,side,track:null,node:null,offset:0,rate:1,bpm:120,loop:null};
  let level=1, pfl=false;
  const command=(op,a,b=0)=>nativeAudio.command(op,index,a,b);
  const headphones=find("[data-pfl]");
  const webEffects=[];
  let browserConnected=true;
  d.enableNative=()=>{
    if(browserConnected){side.disconnect(masterGain);browserConnected=false;}
    webEffects.forEach(input=>input.disabled=true);
    headphones.disabled=nativeAudio.phones<0;
    if(headphones.disabled)pfl=false;
    headphones.setAttribute("aria-pressed",String(pfl));
    headphones.classList.toggle("on",pfl);
    command("mix",level,Number(pfl));
  };
  d.enableWeb=()=>{
    if(!browserConnected){side.connect(masterGain);browserConnected=true;}
    webEffects.forEach(input=>input.disabled=false);
    headphones.disabled=true;pfl=false;headphones.classList.remove("on");
    headphones.setAttribute("aria-pressed","false");
  };
  headphones.onclick=()=>{
    pfl=!pfl;headphones.classList.toggle("on",pfl);
    headphones.setAttribute("aria-pressed",String(pfl));command("mix",level,Number(pfl));
  };
  d.nativeState=(frame,playing,notify)=>{
    const ended=d.node&&!playing;
    d.offset=frame/(d.track?.buffer.sampleRate||1);d.node=playing||null;
    find("[data-play]").textContent=playing?"Pause":"Play";
    if(ended&&notify)document.dispatchEvent(new CustomEvent("deckended",{detail:d}));
  };
  function updateEcho(){echo.delayTime.setTargetAtTime(60/(d.bpm*d.rate),ctx.currentTime,.02);}
  function pos(){
    if(nativeAudio.enabled)return d.offset;
    let p=d.offset+(d.node?(ctx.currentTime-d.started)*d.rate:0);
    if(d.loop && p>=d.loop.end)p=d.loop.start+(p-d.loop.start)%(d.loop.end-d.loop.start);
    return Math.min(p,d.track?.buffer.duration||0);
  }
  function stop(){if(nativeAudio.enabled){if(d.node)command("transport",0,d.rate);d.node=null;find("[data-play]").textContent="Play";return;}d.offset=pos();if(d.node){d.node.onended=null;d.node.stop();d.node.disconnect();d.node=null;}find("[data-play]").textContent="Play";}
  function play(logHistory=true){
    if(!d.track)return;ctx.resume();if(d.offset>=d.track.buffer.duration)d.offset=0;
    if(logHistory)document.dispatchEvent(new CustomEvent("trackplay",{detail:d.track}));
    if(nativeAudio.enabled){if(!nativeAudio.online)return status("Reopen Audio output.");command("transport",1,d.rate);d.node=true;find("[data-play]").textContent="Pause";return;}
    const node=ctx.createBufferSource();node.buffer=d.track.buffer;node.playbackRate.value=d.rate;node.connect(eq[0]);
    if(d.loop){node.loop=true;node.loopStart=d.loop.start;node.loopEnd=d.loop.end;}
    d.node=node;d.started=ctx.currentTime;node.onended=()=>{if(d.node===node){node.disconnect();d.node=null;d.offset=0;find("[data-play]").textContent="Play";document.dispatchEvent(new CustomEvent("deckended",{detail:d}));}};
    node.start(0,d.offset);find("[data-play]").textContent="Pause";
  }
  function seek(p){if(nativeAudio.enabled){if(d.track)command("seek",Math.max(0,Math.min(d.track.buffer.length-1,p*d.track.buffer.sampleRate)));return;}const running=!!d.node;stop();d.offset=p;if(running)play(false);}
  function loopOff(){if(nativeAudio.enabled&&d.loop)command("loop",0,0);d.loop=null;find("[data-loop]").classList.remove("on");}
  function pads(){[...find(".pads").children].forEach((b,i)=>b.classList.toggle("on",d.track?.cues[i]!=null));}
  const pitch=document.createElement("input"), pitchValue=document.createElement("output");
  const pitchControl=document.createElement("label");
  pitchControl.className="pitchControl";
  pitch.type="range";pitch.min="-10";pitch.max="10";pitch.step=".1";
  pitch.setAttribute("aria-label","Deck "+letter+" pitch percent");
  pitchControl.append(pitch,pitchValue);el.append(pitchControl);
  function displayPitch(){
    const percent=(d.rate-1)*100;
    pitch.value=percent;
    pitchValue.textContent=(percent>0?"+":"")+percent.toFixed(1)+"%";
    pitch.setAttribute("aria-valuetext",pitchValue.textContent);
  }
  pitch.oninput=()=>{
    if(d.node&&!nativeAudio.enabled){d.offset=pos();d.started=ctx.currentTime;}
    d.rate=1+Number(pitch.value)/100;
    if(d.node){
      if(nativeAudio.enabled)command("transport",1,d.rate);
      else d.node.playbackRate.value=d.rate;
    }
    updateEcho();displayPitch();
  };
  displayPitch();
  d.load=t=>{stop();loopOff();d.track=t;if(nativeAudio.enabled)nativeAudio.load(index,t.buffer);d.offset=0;d.rate=1;displayPitch();d.bpm=t.bpm||120;updateEcho();find(".bpm").value=d.bpm;find("h3").textContent=t.name;el.dataset.duration=formatTime(t.buffer.duration);pads();if(window.deckProFilter)render();};
  d.play=play;d.seek=seek;d.stop=stop;d.pos=pos;d.pads=pads;
  find("[data-play]").onclick=()=>d.node?stop():play();
  find("[data-start]").onclick=()=>{stop();loopOff();seek(0);d.offset=0;};
  find("[data-loop]").onclick=()=>{if(!d.track)return;const p=pos();if(d.loop)loopOff();else{const beat=60/d.bpm,start=Math.floor(p/beat)*beat,end=Math.min(start+Number(find("[data-beats]").value)*beat,d.track.buffer.duration);if(end<=start)return;d.loop={start,end};if(nativeAudio.enabled)command("loop",Math.floor(start*d.track.buffer.sampleRate),Math.floor(end*d.track.buffer.sampleRate));find("[data-loop]").classList.add("on");}seek(p);};
  find(".bpm").onchange=e=>{const n=Number(e.target.value);if(n>=20&&n<=400){d.bpm=n;updateEcho();}else e.target.value=d.bpm;};
  find("[data-sync]").onclick=()=>{const leader=decks.find(x=>x!==d&&x.node);if(!leader||!d.track)return status("Play a reference deck to sync tempo and beat phase.");const p=pos(),b=60/d.bpm;stop();loopOff();d.rate=leader.bpm*leader.rate/d.bpm;displayPitch();updateEcho();d.offset=Math.min(d.track.buffer.duration,Math.floor(p/b)*b+(leader.pos()*leader.bpm/60%1)*b);seek(d.offset);play();};
  const canvas=find("canvas");
  canvas.onpointerdown=e=>{if(d.track){const bounds=canvas.getBoundingClientRect();loopOff();seek((e.clientX-bounds.left)/bounds.width*d.track.buffer.duration);}};
  ["Low","Mid","High","Level"].forEach((name,i)=>{const label=document.createElement("label");label.textContent=name;const r=document.createElement("input");r.type="range";r.min=i===3?0:-24;r.max=i===3?1:12;r.step=.01;r.value=i===3?1:0;r.oninput=()=>{if(i===3){level=Number(r.value);if(nativeAudio.enabled)command("mix",level,Number(pfl));}(i===3?gain.gain:eq[i].gain).setTargetAtTime(Number(r.value),ctx.currentTime,.01);};if(i!==3)webEffects.push(r);label.append(r);find(".controls").append(label);});
  const cutoff=document.createElement("input"), filterLabel=document.createElement("label");
  cutoff.type="range";cutoff.min=0;cutoff.max=100;cutoff.value=100;
  cutoff.oninput=()=>filter.frequency.setTargetAtTime(40*Math.pow(ctx.sampleRate/80,cutoff.value/100),ctx.currentTime,.012);
  filterLabel.textContent="Filter";filterLabel.append(cutoff);find(".controls").append(filterLabel);
  const echoMix=document.createElement("input"), echoLabel=document.createElement("label");
  echoMix.type="range";echoMix.min=0;echoMix.max=1;echoMix.step=.01;echoMix.value=0;
  echoMix.oninput=()=>wet.gain.setTargetAtTime(Number(echoMix.value),ctx.currentTime,.012);
  echoLabel.textContent="Echo";echoLabel.append(echoMix);find(".controls").append(echoLabel);
  const quantize=find("[data-quantize]");
  quantize.onclick=()=>quantize.setAttribute("aria-pressed",String(quantize.classList.toggle("on")));
  function cuePosition(){
    const position=pos();
    if(!quantize.classList.contains("on"))return position;
    const beat=60/d.bpm;
    return Math.min(Math.floor((d.track.buffer.duration-.000001)/beat)*beat,Math.round(position/beat)*beat);
  }
  for(let i=0;i<8;i++){const b=document.createElement("button");b.textContent=i+1;b.title="Set or recall cue · Shift-click to clear";b.onclick=e=>{if(!d.track)return;if(e.shiftKey)d.track.cues[i]=null;else if(d.track.cues[i]==null)d.track.cues[i]=cuePosition();else{loopOff();seek(d.track.cues[i]);}decks.forEach(x=>x.pads());};find(".pads").append(b);}
  const g=canvas.getContext("2d");let last="";
  d.draw=()=>{if(el.hidden)return;const p=pos(),duration=d.track?.buffer.duration||1;
    const key=[library.indexOf(d.track),Math.floor(p/duration*960),d.loop?.start,d.loop?.end].join("/");if(key===last)return;last=key;
    g.clearRect(0,0,960,150);if(d.loop){g.fillStyle="#244656";g.fillRect(d.loop.start/duration*960,0,(d.loop.end-d.loop.start)/duration*960,150);}
    g.fillStyle=deckColor(index);d.track?.peaks.forEach((v,i)=>{const h=Math.max(1,Math.min(70,v*95));g.fillRect(i*2,75-h,1.6,2*h);});
    g.fillStyle="#fff";g.fillRect(p/duration*958,0,3,150);find(".meta").textContent=Math.floor(p/60)+":"+String(Math.floor(p%60)).padStart(2,"0");};
  webEffects.push(cutoff,echoMix);
  if(nativeAudio.enabled)d.enableNative();
  return d;
}
function formatTime(s){return Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");}
function render(){
  $("tracks").replaceChildren();
  library.filter(t=>!window.deckProFilter || window.deckProFilter(t)).filter(t=>!window.trackFilter || window.trackFilter(t)).filter(t=>t.name.toLowerCase().includes($("search").value.toLowerCase())).forEach(t=>{
    const row=document.createElement("div");row.className="row";
    const name=document.createElement("strong");name.textContent=t.name;
    const meta=document.createElement("span");meta.textContent=(t.bpm?t.bpm+" BPM · ":"")+Math.round(t.buffer.duration)+" s";
    const loads=document.createElement("div");loads.className="loads";
    const count=Number($("layout").value);
    if(count<=4){
      decks.slice(0,count).forEach((d,i)=>{const b=document.createElement("button");b.textContent="Load "+deckName(i);b.onclick=()=>d.load(t);loads.append(b);});
    }else{
      const select=document.createElement("select");select.setAttribute("aria-label","Destination deck");
      for(let i=0;i<count;i++)select.add(new Option("Deck "+deckName(i),i));
      select.value=Number($("deckPage").value)||0;
      const load=document.createElement("button");load.textContent="Load";load.onclick=()=>decks[select.value].load(t);
      loads.append(select,load);
    }
    const enqueue=document.createElement("button");enqueue.textContent="+ Queue";enqueue.onclick=()=>enqueueTrack(t);loads.append(enqueue);
    const duration=document.createElement("span");duration.textContent=formatTime(t.buffer.duration);meta.textContent=t.bpm||"—";row.append(name,meta,duration,loads); document.dispatchEvent(new CustomEvent("trackrow",{detail:{row,track:t}}));$("tracks").append(row);
  });
}
function layout(){
  const count=Number($("layout").value), menu=$("deckPage");
  const first=Math.min(Number(menu.value)||0,Math.floor((count-1)/4)*4);
  while(decks.length<count)decks.push(createDeck(decks.length));
  menu.replaceChildren();
  for(let i=0;i<count;i+=4)menu.add(new Option("Decks "+deckName(i)+"–"+deckName(Math.min(i+3,count-1)),i));
  menu.value=first;menu.hidden=count<=4;
  decks.forEach((d,i)=>{
    d.el.hidden=i<first||i>=Math.min(first+4,count);
    d.el.style.gridRow=String(1+Math.floor((i%4)/2));
    if(i>=count && d.node)d.stop();
  });
  cross();render();document.dispatchEvent(new Event("layoutchange"));
}
$("deckPage").onchange=layout;
$("layout").replaceChildren();
for(let n=2;n<=99;n++)$("layout").add(new Option(n+" decks",n));
function cross(){if(nativeAudio.enabled)nativeAudio.command("cross",0,(Number($("xf").value)+1)/2);const a=(Number($("xf").value)+1)*Math.PI/4;decks.forEach((d,i)=>d.side.gain.setTargetAtTime(i%2?Math.sin(a):Math.cos(a),ctx.currentTime,.01));}
for(let i=0;i<4;i++)decks.push(createDeck(i));
add(demo("Night Transit",124,55));add(demo("Signal Drift",128,65.406));decks[0].load(library[0]);decks[1].load(library[1]);layout();cross();
$("layout").onchange=layout;$("xf").oninput=cross;$("master").oninput=e=>{if(nativeAudio.enabled)nativeAudio.command("master",0,Number(e.target.value));masterGain.gain.setTargetAtTime(Number(e.target.value),ctx.currentTime,.01);};
$("brand").onclick=()=>$("about").showModal();$("search").oninput=render;
$("import").onclick=()=>$("files").click();$("files").onchange=async e=>{const failed=[];for(const f of e.target.files){try{add({name:f.name,buffer:await ctx.decodeAudioData(await f.arrayBuffer())});render();}catch{failed.push(f.name);}}status(failed.length?"Could not decode "+failed.join(", "):"Tracks imported. Set the original BPM on each deck before syncing.");e.target.value="";};
let recorder;
$("rec").onclick=async()=>{try{if(recorder?.state==="recording"){recorder.stop();return;}await ctx.resume();const chunks=[];recorder=new MediaRecorder(capture.stream);recorder.ondataavailable=e=>chunks.push(e.data);recorder.onstop=async()=>{const type=recorder.mimeType,blob=new Blob(chunks,{type});$("rec").textContent="● Record";try{const ext=type.includes("mp4")?"mp4":"webm";if(window.pywebview?.api){const reader=new FileReader();reader.onload=async()=>{try{status(await window.pywebview.api.save_recording(reader.result.split(",")[1],ext));}catch{status("Recording could not be saved.");}};reader.readAsDataURL(blob);}else{const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="Lenlu Mix."+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}}catch(e){status(e.message);}};recorder.start();$("rec").textContent="■ Stop recording";}catch(e){status("Recording unavailable: "+e.message);}};

