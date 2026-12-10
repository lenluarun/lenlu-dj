"use strict";
const singers=[];
let performanceEntry=null;
function readLyrics(text){
  const lines=[];
  const offset=Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000;
  for(const row of text.split(/\r?\n/)){
    const times=[...row.matchAll(/\[(\d+):(\d{2}(?:\.\d+)?)\]/g)];
    const words=row.replace(/\[[^\]]*\]/g,"").trim();
    for(const match of times)lines.push({time:Number(match[1])*60+Number(match[2])-offset,words});
  }
  return lines.sort((a,b)=>a.time-b.time);
}
function showSingers(){
  $("singers").replaceChildren();
  for(const entry of singers){
    const item=document.createElement("li");item.textContent=entry.name+" · "+entry.track.name;
    $("singers").append(item);
  }
  $("nextSinger").disabled=!singers.length;
}
$("karaokeOpen").onclick=()=>{
  $("karaokeTrack").replaceChildren(...library.map((track,i)=>new Option(track.name,i)));
  showSingers();$("karaoke").showModal();
};
$("karaokeClose").onclick=()=>$("karaoke").close();
$("lyricScreen").onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch(error){status(error.message);}
};
$("singerForm").onsubmit=async e=>{
  e.preventDefault();
  const entry={name:$("singer").value.trim(),track:library[$("karaokeTrack").value],venue:$("venue").value,key:$("songKey").value,lyrics:[]};
  if(!entry.name||!entry.track)return;
  const file=$("lyricFile").files[0];
  if(file){
    try{entry.lyrics=readLyrics(await file.text());}
    catch{alert("Could not read the lyrics file.");return;}
    if(!entry.lyrics.length){alert("Choose an LRC file with timestamps.");return;}
  }
  singers.push(entry);showSingers();$("singer").value="";$("lyricFile").value="";
};
$("nextSinger").onclick=()=>{
  performanceEntry=singers.shift();
  if(!performanceEntry)return;
  queueActive=false;
  decks[0].load(performanceEntry.track);decks[0].play();
  $("onStage").textContent=[performanceEntry.name,performanceEntry.track.name,performanceEntry.key,performanceEntry.venue].filter(Boolean).join(" · ");
  showSingers();
};
setInterval(()=>{
  if(!$("karaoke").open)return;
  let words="";
  if(performanceEntry && decks[0].track===performanceEntry.track && decks[0].node){
    const lyrics=performanceEntry.lyrics,time=decks[0].pos();
    let low=0,high=lyrics.length;
    while(low<high){
      const mid=Math.floor((low+high)/2);
      if(lyrics[mid].time<=time)low=mid+1;else high=mid;
    }
    words=lyrics[low-1]?.words||"";
  }
  if($("lyricLine").textContent!==words)$("lyricLine").textContent=words;
},100);
