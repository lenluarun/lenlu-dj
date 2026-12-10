// Build the supplied components into one offline asset for both desktop shells.
import {readFileSync, writeFileSync} from "node:fs";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
const dir=fileURLToPath(new URL(".",import.meta.url));
const pack=new URL("../LenluDJ_DeckPro_Resources/",import.meta.url);
const sections=readFileSync(new URL("compoents.txt",pack),"utf8").split(/^\s*={5,}\s*$/m).map(s=>s.trim()).filter(Boolean);
const parts={};
for(const section of sections.filter(s=>s.includes("From Uiverse.io by"))) {
  const credit=section.match(/From Uiverse.io by [^\n]+\nMIT License[^\n]+/)[0];
  const author=credit.match(/ by (\S+)/)[1];
  const block=lang=>section.split("```"+lang)[1].split("```")[0].trim();
  parts[author]={html:block("html"),css:"/* "+credit+" */\n"+block("css")};
}
const fader=sections.find(s=>s.includes("class DJFader"));
const modules={Chips:sections[0],Shuttle:sections[1],Carousel:sections[2]};
await build({absWorkingDir:dir,entryPoints:["controls.jsx"],bundle:true,minify:true,jsx:"automatic",
  outfile:"../ui/deckpro-controls.js",define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"resource-pack",setup(b){
    b.onResolve({filter:/^pack:/},args=>({path:args.path.slice(5),namespace:"pack"}));
    b.onLoad({filter:/.*/,namespace:"pack"},({path})=>{
      if(path==="elements")return {contents:JSON.stringify(parts),loader:"json"};
      if(path==="fader")return {contents:"export "+fader.slice(fader.indexOf("class DJFader"),fader.indexOf("const out =")),loader:"js"};
      return {contents:modules[path],loader:"tsx",resolveDir:dir};
    });
  }}]});
const faderCss=fader.split("<style>")[1].split("</style>")[0].replace(/body\s*\{[^}]+\}/,"");
writeFileSync(new URL("../ui/deckpro-tokens.css",import.meta.url),
  readFileSync(new URL("design/design_tokens.css",pack),"utf8")+faderCss);
