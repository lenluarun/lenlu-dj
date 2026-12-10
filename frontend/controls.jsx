import React from "react";
import {createRoot} from "react-dom/client";
import Chips from "pack:Chips";
import Shuttle from "pack:Shuttle";
import Carousel from "pack:Carousel";
import elements from "pack:elements";
import {DJFader} from "pack:fader";

function mount(id,element){createRoot(document.getElementById(id)).render(element);}
const font={fontFamily:"Segoe UI, Arial, sans-serif"};
const fill={width:"100%",height:"100%"};
window.DeckPro={
  nav(labels,onChange){mount("workspaceNav",<Shuttle items={labels} font={font} style={fill} scale={400} onChange={onChange}/>);},
  filters(onChange){mount("trackFilters",<Chips items={[{label:"Loaded"},{label:"Queued"}]} font={font} style={fill} scale={420} onChange={onChange}/>);},
  gallery(){mount("gallery",<Carousel images={["primary.webp","horizontal.png","mascot.png"].map(src=>({image:{src,alt:"Lenlu Groups artwork"}}))} style={fill} autoplay={false} arrows/>);},
  part(host,key,overrides=""){
    const part=elements[key],root=host.attachShadow({mode:"open"});
    root.innerHTML="<style>"+part.css+"\n:host{display:inline-flex;align-items:center;justify-content:center;color:inherit}*{box-sizing:border-box}button,input,label{cursor:pointer} :focus-visible{outline:2px solid #ffd978} @media(prefers-reduced-motion:reduce){*,*::after,*::before{animation-duration:.001ms!important;transition-duration:.001ms!important}}"+overrides+"</style>"+part.html;
    return root;
  },
  fader(input,label,vertical){
    const host=document.createElement("div");
    host.className="fader "+(vertical?"v":"h");host.dataset.label=label;
    const min=Number(input.min),span=Number(input.max)-min;
    host.dataset.default=host.dataset.value=(Number(input.value)-min)/span;
    input.after(host);input.hidden=true;
    const f=new DJFader(host,v=>{input.value=min+span*v;input.dispatchEvent(new Event("input"));});
    input.addEventListener("input",()=>{f.value=(Number(input.value)-min)/span;f.render();});
    new ResizeObserver(()=>f.render()).observe(host);
  }
};
