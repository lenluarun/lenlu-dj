"use strict";
const part=(host,key,css)=>DeckPro.part(host,key,css);
function trigger(input,value){
  input.value=value;
  input.dispatchEvent(new Event("input",{bubbles:true}));
}
function newHost(parent){
  const host=document.createElement("span");
  parent.append(host);
  return host;
}
function wireDeck(i){
  const d=decks[i],w=widgets[i];
  if(w.channel.dataset.wired)return;
  w.channel.dataset.wired="true";
  const inputs=[...w.channel.querySelectorAll(".controls input")];
  inputs.forEach((input,k)=>{
    if(k===3){DeckPro.fader(input,"Deck "+deckName(i)+" level",true);return;}
    const dial=document.createElement("span");
    dial.className="dial";input.before(dial);dial.append(input);
    function paint(){
      dial.style.setProperty("--angle",(-145+290*(input.value-input.min)/(input.max-input.min))+"deg");
      dial.title=input.closest("label").textContent+" "+input.value;
    }
    paint();input.addEventListener("input",paint);
  });
  const transport=d.el.querySelector(".transport");
  const dialog=document.createElement("dialog");
  dialog.innerHTML="<h2>Deck "+deckName(i)+" controls</h2><div class='deckOptions'></div><button>Close</button>";
  document.body.append(dialog);
  const options=dialog.querySelector(".deckOptions"),button=document.createElement("button");
  button.textContent="Options";button.onclick=()=>dialog.showModal();transport.append(button);
  dialog.querySelector("button").onclick=()=>dialog.close();
  const quantize=d.el.querySelector("[data-quantize]");
  const root=part(newHost(options),"pharmacist-sabot",".glitch-checkbox-wrapper{padding:6px;background:none;--primary-color:#e7b84d;--secondary-color:#cabfa5}");
  const labels=root.querySelectorAll("label");
  labels[1].remove();labels[2].remove();
  const caption=labels[0].querySelector(".checkbox-label");
  caption.dataset.text=caption.textContent="Quantize hot cues";
  const check=labels[0].querySelector("input");
  check.checked=false;check.onchange=()=>quantize.click();quantize.hidden=true;
  const beats=d.el.querySelector("[data-beats]");
  beats.hidden=true;
  const wheel=part(newHost(options),"byllzz",".wheel-selector{zoom:.55}.hint-pop{display:none}");
  wheel.querySelectorAll(".wheel-label .label").forEach((span,n)=>span.textContent=[4,8,16][n]+" beats");
  wheel.querySelectorAll("input").forEach((radio,n)=>{
    radio.setAttribute("aria-label",[4,8,16][n]+" beat loop");
    radio.onchange=()=>beats.value=String([4,8,16][n]);
  });
  const bpmLabel=transport.querySelector("label");
  d.el.querySelector(".row").insertBefore(bpmLabel,d.el.querySelector(".meta"));
  const duration=document.createElement("small");
  duration.className="duration";d.el.querySelector(".row").append(duration);
  const updateDuration=()=>{duration.textContent=d.el.dataset.duration||"—";};
  updateDuration();new MutationObserver(updateDuration).observe(d.el,{attributes:true,attributeFilter:["data-duration"]});
}
function syncDecks(){
  decks.forEach((_,i)=>wireDeck(i));
  const target=$("fxTarget"),previous=target.value||"0";
  target.replaceChildren(...decks.slice(0,+$("layout").value).map((_,i)=>new Option("Deck "+deckName(i),i)));
  target.value=+previous<target.length?previous:"0";
  refreshFX();
}
const fxKnob=part($("fxKnob"),"chase2k25",".fan-speed-knob{zoom:.28}input:focus-visible~.knob-middle{outline:5px solid #ffda82}");
const echoSwitch=part($("fxSwitch"),"dexter-st",".check-wrapper{margin:0;--pixel-size:3px;--pixel-gap:1px;--success-color:#ffce70;--danger-color:#81745b}.check{z-index:2}");
const echoOn=echoSwitch.querySelector("input");
echoOn.setAttribute("aria-label","Enable echo");
$("fxSwitch").title="Toggle echo";
const echoSteps=[...fxKnob.querySelectorAll("input")];
function echoInput(){return widgets[+$("fxTarget").value||0].channel.querySelector(".controls label:last-child input");}
function refreshFX(){
  const echo=echoInput();
  echoOn.checked=Number(echo.value)>0;echoOn.disabled=echo.disabled;
  echoSteps.forEach((radio,n)=>{radio.checked=Math.round(echo.value*5)===n;radio.disabled=echo.disabled;});
  $("echoValue").textContent=echo.disabled?"Web Audio only":Math.round(echo.value*100)+"%";
}
echoSteps.forEach((radio,n)=>{radio.setAttribute("aria-label","Echo "+n*20+" percent");radio.onchange=()=>trigger(echoInput(),n/5);});
echoOn.onchange=()=>trigger(echoInput(),echoOn.checked?.4:0);
$("fxTarget").onchange=refreshFX;
document.addEventListener("input",e=>{if(e.target===echoInput())refreshFX();});
new MutationObserver(()=>{refreshFX();$("engineStatus").textContent=nativeAudio.enabled?"Native output":"Web Audio";}).observe($("rec"),{attributes:true,attributeFilter:["disabled"]});
DeckPro.fader($("xf"),"Crossfader",false);
const sampleMode=part($("modeRadio"),"m1her",".radio-input{height:54px}.radio-input .label{height:42px;width:72px}.radio-input input{display:block;position:absolute;opacity:0}");
[...sampleMode.querySelectorAll("label")].forEach((label,n)=>{
  const radio=label.querySelector("input"),name=$("sampleMode").options[n].text;
  label.querySelector(".text").textContent=name;radio.setAttribute("aria-label",name);radio.checked=n===0;
  radio.onchange=()=>$("sampleMode").selectedIndex=n;
});
$("sampleSetup").onclick=()=>$("sampleDialog").showModal();
const queueButton=part($("queueAction"),"Navarog21","button{font:600 11px system-ui;width:92px;height:25px;color:#f8da97}#clip{--color:#c5984a}.corner,.arrow{background:#b18d48}");
const playQueue=queueButton.querySelector("button");
playQueue.firstChild.textContent="Play queue";playQueue.onclick=()=>$("queueStart").click();
const screen=part($("screenSwitch"),"Yaya12085",".container{font-size:3px}.button{border-width:1px}.icon svg{width:12px;fill:#cfb783}");
const full=screen.querySelector("input");
full.setAttribute("aria-label","Fullscreen console");$("screenSwitch").title="Fullscreen console";
full.onchange=async()=>{try{if(full.checked)await document.documentElement.requestFullscreen();else if(document.fullscreenElement)await document.exitFullscreen();}catch{full.checked=false;status("Fullscreen unavailable.");}};
document.addEventListener("fullscreenchange",()=>full.checked=!!document.fullscreenElement);
const closeHost=newHost($("about"));
const aboutClose=part(closeHost,"devdariill","button{font-size:13px}");
aboutClose.querySelector("button").textContent="Close";aboutClose.querySelector("button").onclick=()=>$("about").close();
$("about").querySelector("button").remove();
$("brand").onclick=()=>{$("about").showModal();if(!$("gallery").firstChild)DeckPro.gallery();};
DeckPro.nav(["DJ","Library","FX","Sampler","Settings"],(_,name)=>{
  if(name==="Settings"){if(!$("audioOpen").hidden)$("audioOpen").click();else status("Audio output settings are available in the desktop app.");return;}
  const target={DJ:"desk",Library:"search",FX:"fxTarget",Sampler:"bank"}[name];
  $(target).scrollIntoView({block:"nearest"});if(name!=="DJ")$(target).focus();
});
DeckPro.filters(picked=>{
  window.deckProFilter=t=>(!picked.includes("Loaded")||decks.some(d=>d.track===t))&&(!picked.includes("Queued")||queue.includes(t));
  render();
});
syncDecks();document.addEventListener("layoutchange",syncDecks);
function clockTick(){$("clock").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});}
clockTick();setInterval(clockTick,10000);
