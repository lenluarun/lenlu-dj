"use strict";
const collection=JSON.parse(localStorage.getItem("lenlu.collection")||'{"favorites":[],"history":[],"crates":{}}');
function saveCollection(){localStorage.setItem("lenlu.collection",JSON.stringify(collection));}
let view="All tracks";
function listing(){
  $("listTitle").textContent=view;
  window.trackFilter=t=>view==="All tracks" || (view==="Favorites"?collection.favorites:view==="Play history"?collection.history:collection.crates[view]||[]).includes(t.name);
  for(const button of document.querySelectorAll(".sources button"))button.classList.toggle("selected",button.textContent===view);
  render();
}
function choose(button,name){button.onclick=()=>{view=name;listing();};}
choose($("all"),"All tracks");choose($("recent"),"Play history");choose($("stars"),"Favorites");
function crates(){
  $("crates").replaceChildren();
  Object.keys(collection.crates).forEach(name=>{const b=document.createElement("button");b.textContent=name;choose(b,name);$("crates").append(b);});
}
$("newcrate").onclick=()=>$("crateDialog").showModal();
$("crateDialog").onclose=()=>{const name=$("crateName").value.trim();if($("crateDialog").returnValue!=="ok"||!name)return;
 if(name in collection.crates||["All tracks","Favorites","Play history"].includes(name))return status("Choose a different crate name.");
 collection.crates[name]=[];saveCollection();crates();listing();$("crateName").value="";};
document.addEventListener("trackplay",({detail:t})=>{collection.history=[t.name,...collection.history.filter(n=>n!==t.name)].slice(0,500);saveCollection();if(view==="Play history")render();});
document.addEventListener("trackrow",({detail:{row,track}})=>{const star=document.createElement("button");star.className="star";star.textContent=collection.favorites.includes(track.name)?"★":"☆";star.title="Toggle favorite";star.onclick=()=>{const list=collection.favorites;list.includes(track.name)?list.splice(list.indexOf(track.name),1):list.push(track.name);saveCollection();render();};row.prepend(star);
 if(Object.keys(collection.crates).length){const sel=document.createElement("select");sel.setAttribute("aria-label","Add track to crate");sel.add(new Option("+ Crate",""));Object.keys(collection.crates).forEach(n=>sel.add(new Option(n,n)));sel.onchange=()=>{const items=collection.crates[sel.value];if(items&&!items.includes(track.name))items.push(track.name);saveCollection();sel.selectedIndex=0;};row.append(sel);}
});
crates();listing();
const widgets=[];
function buildWidget(d,i){
 const channel=document.createElement("section");channel.className="strip";channel.style.setProperty("--color",deckColor(i));const title=document.createElement("b");title.textContent=deckName(i);channel.append(title,d.el.querySelector(".controls"));
 const meter=document.createElement("meter");meter.min=0;meter.max=1;channel.append(meter);$("strips").append(channel);
 const platter=document.createElement("button");platter.className="platter";platter.title="Drag horizontally to scrub";platter.setAttribute("aria-label","Scrub deck "+deckName(i));platter.innerHTML='<span aria-hidden="true">▂▅█▆▃</span>';
 const panel=document.createElement("div");panel.className="hardware";d.el.querySelector(".transport").before(panel);panel.append(platter);
 const pads=d.el.querySelector(".pads"),tools=document.createElement("div");tools.className="padgroup";tools.innerHTML="<small>HOT CUES</small>";tools.append(pads);panel.append(tools);
 let start=0,origin=0;
 platter.onpointerdown=e=>{platter.setPointerCapture(e.pointerId);start=e.clientX;origin=d.pos();};
 platter.onpointermove=e=>{if(platter.hasPointerCapture(e.pointerId)&&d.track)d.seek(Math.min(d.track.buffer.duration,Math.max(0,origin+(e.clientX-start)/65)));};
 platter.onkeydown=e=>{if(d.track&&["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();d.seek(Math.max(0,Math.min(d.track.buffer.duration,d.pos()+(e.key==="ArrowLeft"?-.25:.25))));}};
 const wave=document.createElement("canvas");wave.width=1440;wave.height=54;$("overview").append(wave);
 return {channel,platter,meter,wave,bytes:new Uint8Array(256)};
}
function arrange(){
 while(widgets.length<decks.length)widgets.push(buildWidget(decks[widgets.length],widgets.length));
 widgets.forEach((w,i)=>{w.channel.hidden=w.wave.hidden=decks[i].el.hidden;});
}
arrange();document.addEventListener("layoutchange",arrange);
function waveTile(widget, deck, second, color) {
 const tiles=widget.tiles;
 if(tiles.has(second)) return tiles.get(second);
 const tile=document.createElement("canvas");
 tile.width=180;
 tile.height=54;
 const g=tile.getContext("2d"), buffer=deck.track.buffer;
 const data=buffer.getChannelData(0), rate=buffer.sampleRate;
 g.fillStyle=color;
 for(let x=0;x<180;x+=2){
   const start=Math.floor((second+x/180)*rate);
   if(start<0 || start>=data.length)continue;
   let peak=0;
   const end=Math.min(data.length,start+rate/90);
   for(let j=start;j<end;j+=8)peak=Math.max(peak,Math.abs(data[j]));
   g.fillRect(x,27-peak*28,2,Math.max(1,peak*56));
 }
 if(tiles.size>=12)tiles.delete(tiles.keys().next().value);
 tiles.set(second,tile);
 return tile;
}
function update(){
 if(document.hidden)return;
 decks.forEach((d,i)=>{const w=widgets[i];if(w.channel.hidden)return;
 d.draw();
 const pos=d.pos();
 if(w.track!==d.track){w.tiles=new Map();w.track=d.track;w.lastPos=undefined;}
 if(!d.node && !w.running && w.lastPos===pos && w.bpm===d.bpm)return;
 w.running=!!d.node;w.lastPos=pos;w.bpm=d.bpm;
 d.meter.getByteTimeDomainData(w.bytes);let peak=0;for(const b of w.bytes)peak=Math.max(peak,Math.abs(b-128)/128);w.meter.value=peak;
 w.platter.style.setProperty("--rotation",pos*190+"deg");
 const g=w.wave.getContext("2d"),width=w.wave.width;g.clearRect(0,0,width,54);if(!d.track)return;
 const left=pos-4;
 for(let second=Math.max(0,Math.floor(left));second<Math.min(pos+4,d.track.buffer.duration);second++){
   g.drawImage(waveTile(w,d,second,deckColor(i)),Math.round((second-left)*180),0);
 }
 g.fillStyle="#ffffff36";for(let beat=Math.ceil((pos-4)*d.bpm/60);beat*60/d.bpm<=pos+4;beat++)g.fillRect((beat*60/d.bpm-pos+4)*width/8,0,1,54);
 g.fillStyle="#fff";g.fillRect(width/2,0,2,54);
 });}
setInterval(update,50);
const banks=Array.from({length:8},()=>Array(8).fill(null));
const bankMenu=$("bank");
function bankOption(index){bankMenu.add(new Option("Bank "+(index+1),index));}
banks.forEach((_,index)=>bankOption(index));
$("newBank").onclick=()=>{
  const index=banks.push(Array(8).fill(null))-1;
  bankOption(index);bankMenu.value=index;samplePads();
};
$("newSlot").onclick=()=>{banks[bankMenu.selectedIndex].push(null);samplePads();};
let assignment;
function samplePads(){
  const bank=banks[bankMenu.selectedIndex];
  $("samples").replaceChildren();
  bank.forEach((slot,index)=>{
    const button=document.createElement("button");
    button.textContent=slot?.name||"+ "+String(index+1).padStart(2,"0");
    button.classList.toggle("on",!!slot?.loop);
    button.onclick=e=>{
      if(e.shiftKey||!slot){assignment={bank,index};$("sampleFile").click();return;}
      const mode=$("sampleMode").value;
      if(slot.loop){slot.loop.stop();slot.loop=null;samplePads();return;}
      if(mode==="Stutter")for(const voice of slot.voices)voice.stop();
      ctx.resume();
      const source=ctx.createBufferSource();
      source.buffer=slot.buffer;source.loop=mode==="Loop";source.connect(masterGain);
      slot.voices.add(source);
      if(source.loop)slot.loop=source;
      source.onended=()=>{source.disconnect();slot.voices.delete(source);};
      source.start();samplePads();
    };
    $("samples").append(button);
  });
}
bankMenu.onchange=samplePads;
$("sampleFile").onchange=async e=>{
  const file=e.target.files[0];
  if(!file)return;
  const {bank,index}=assignment;
  try{
    const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
    if(bank[index])for(const voice of bank[index].voices)voice.stop();
    bank[index]={name:file.name,buffer,voices:new Set(),loop:null};
    samplePads();
  }catch{status("Could not decode sample.");}
  e.target.value="";
};
samplePads();

const queue=[];
let queueActive=false;
function showQueue(){
 const list=$("queueList");list.replaceChildren();
 queue.forEach((track,index)=>{
   const item=document.createElement("li"), remove=document.createElement("button");
   remove.textContent="Remove";remove.onclick=()=>{queue.splice(index,1);showQueue();};
   item.append(track.name+" ",remove);list.append(item);
 });
 const seconds=Math.ceil(queue.reduce((total,t)=>total+t.buffer.duration,0));
 $("queueTime").textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")+" queued";if(window.deckProFilter)render();
}
function enqueueTrack(track){queue.push(track);showQueue();$("queuePanel").open=true;}
function nextQueued(){
 const track=queue.shift();queueActive=!!track;
 if(track){decks[0].load(track);decks[0].play();}
 showQueue();
}
$("queueStart").onclick=()=>{if(queue.length)nextQueued();};
$("queueStop").onclick=()=>{if(queueActive)decks[0].stop();queueActive=false;};
document.addEventListener("deckended",e=>{if(queueActive&&e.detail===decks[0])nextQueued();});
showQueue();

let lineStream, lineSource;
$("lineIn").onclick=async()=>{
 const button=$("lineIn");button.disabled=true;
 try{
   if(lineStream){
     lineSource.disconnect();lineStream.getTracks().forEach(track=>track.stop());
     lineStream=null;lineSource=null;
   }else{
     await ctx.resume();
     lineStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
     lineSource=ctx.createMediaStreamSource(lineStream);lineSource.connect(masterGain);
   }
 }catch(error){
   lineStream?.getTracks().forEach(track=>track.stop());lineStream=null;lineSource=null;
   status("Audio input unavailable: "+error.message);
 }finally{
   button.disabled=false;button.setAttribute("aria-pressed",String(!!lineStream));button.classList.toggle("on",!!lineStream);
 }
};
