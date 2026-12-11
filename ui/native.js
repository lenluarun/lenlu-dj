"use strict";
// All bridge mutations, including a complete track upload, retain UI event order.
const nativeAudio = {
  enabled:false, online:false, phones:-1, pending:0, lanes:new Map(), revisions:new Map(),
  enqueue(id,action) {
    this.revisions.set(id,(this.revisions.get(id)||0)+1);
    this.pending++;
    const task=(this.lanes.get(id)||Promise.resolve()).then(async()=>{
      if (!this.online) return;
      await action(window.pywebview.api);
    }).catch(async error=>{
      this.online=false;
      await window.pywebview.api.audio_close();
      decks.forEach(d=>d.nativeState(0,false,false));
      status("Audio device disconnected. Reopen Audio output.", true);
    }).finally(()=>{
      this.pending--;
      if(this.lanes.get(id)===task)this.lanes.delete(id);
    });
    this.lanes.set(id,task);
  },
  command(op,id,a,b=0) {
    this.enqueue(op==="cross"||op==="master"?"master":id,api=>api.audio_command(op,id,a,b));
  },
  load(id,buffer) {
    this.enqueue(id,async api=>{
      const left=buffer.getChannelData(0),right=buffer.getChannelData(Math.min(1,buffer.numberOfChannels-1));
      for(let start=0;start<left.length;start+=16384) {
        const frames=Math.min(16384,left.length-start),chunk=new Float32Array(2*frames);
        for(let j=0;j<frames;j++){chunk[2*j]=left[start+j];chunk[2*j+1]=right[start+j];}
        const bytes=new Uint8Array(chunk.buffer);
        let binary="";
        for(let j=0;j<bytes.length;j+=8192)binary+=String.fromCharCode(...bytes.subarray(j,j+8192));
        await api.audio_chunk(id,start===0,btoa(binary));
      }
      await api.audio_load(id,buffer.sampleRate);
    });
  }
};

window.addEventListener("pywebviewready",()=>{
  const api=window.pywebview.api,button=$("audioOpen"),dialog=$("audioSettings");
  button.hidden=false;
  let devices=[];
  const device=$("device"),master=$("masterPair"),phones=$("phonesPair"),rate=$("deviceRate");
  async function rates(){
    const channels=Math.max(+master.value,+phones.value)+2;
    const values=await api.audio_rates(+device.value,channels);
    rate.replaceChildren(...values.map(v=>new Option(v+" Hz",v)));
    if(values.includes(48000))rate.value=48000;
  }
  async function pairs(){
    const selected=devices.find(d=>d.id===+device.value);
    master.replaceChildren();phones.replaceChildren(new Option("Disabled",-1));
    for(let i=0;i+1<(selected?.channels||0);i+=2){
      const label=(i+1)+" / "+(i+2);
      master.add(new Option(label,i));phones.add(new Option(label,i));
    }
    $("routeInfo").textContent=selected?.channels>=4?"Choose distinct master and headphone pairs.":"Independent headphones unavailable on this output.";
    if(selected?.channels>=4)phones.value=2;
    if(selected)await rates();else rate.replaceChildren();
  }
  device.onchange=()=>pairs().catch(e=>status(e.message));
  master.onchange=phones.onchange=()=>rates().catch(e=>status(e.message));
  button.onclick=async()=>{
    try{
      devices=await api.audio_devices();
      device.replaceChildren(...devices.map(d=>new Option("Audio output " + (devices.indexOf(d) + 1),d.id)));
      await pairs();dialog.showModal();
    }catch(e){status("Audio output is unavailable.", true);}
  };
  $("applyAudio").onclick=async()=>{
    const apply=$("applyAudio");
    if(+master.value===+phones.value||!rate.value){status("Select a supported rate and distinct channel pairs.",true);return;}
    apply.disabled=true;
    try{
      decks.forEach(d=>{if(d.node)d.stop();});
      await Promise.all(nativeAudio.lanes.values());
      await api.audio_open(+device.value,+rate.value,+$("deviceBlock").value,+master.value,+phones.value);
      nativeAudio.enabled=nativeAudio.online=true;nativeAudio.phones=+phones.value;
      if(recorder?.state==="recording")recorder.stop();
      $("rec").disabled=true;
      $("webAudio").disabled=false;
      decks.forEach(d=>{d.enableNative();if(d.track)d.load(d.track);});
      cross();$("master").oninput({target:$("master")});
      dialog.close();status("Native deck playback enabled. Browser effects and recording apply only to Web Audio mode.");
    }catch(e){status("Audio output could not be changed.", true);}
    finally{apply.disabled=false;}
  };
  $("webAudio").onclick=async()=>{
    $("webAudio").disabled=true;
    try{
      decks.forEach(d=>{if(d.node)d.stop();});
      await Promise.all(nativeAudio.lanes.values());
      nativeAudio.online=false;
      await api.audio_close();
      nativeAudio.enabled=false;
      decks.forEach(d=>{d.nativeState(0,false,false);d.enableWeb();});
      $("rec").disabled=false;
      dialog.close();status("Web Audio playback enabled.");
    }catch(e){status("Audio output could not be changed.", true);$("webAudio").disabled=false;}
  };
  let polling=false;
  setInterval(async()=>{
    if(polling||!nativeAudio.online)return;
    polling=true;
    const revisions=new Map(nativeAudio.revisions);
    try{
      const states=await api.audio_state();
      if(!nativeAudio.online)return;
      for(const [i,[frame,playing]] of Object.entries(states)){
        const id=Number(i);
        if(!nativeAudio.lanes.has(id)&&revisions.get(id)===nativeAudio.revisions.get(id))
          decks[id].nativeState(frame,playing,true);
      }
    }catch(e){nativeAudio.online=false;decks.forEach(d=>d.nativeState(0,false,false));status("Audio device disconnected. Reopen Audio output.", true);}
    finally{polling=false;}
  },40);
});
