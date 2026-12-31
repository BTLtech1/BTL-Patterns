// The light's own page for its BTL patterns: http://<light>/btl
// It lists the patterns on the light, plays and removes them, takes .btlp files (one pattern, or the website's
// "One file for my pad" with several in it), and (opened by the pattern
// library's "Send to my WLED light" button as /btl#add/p/<id>) fetches a pattern from the library.
// It also has the sun timer (lights on at sunset, off at sunrise), and sets the light's clock each time it opens.
// The library is https and the light is http, so the library can't talk to the light itself: this page loads
// the library's player in a hidden frame, asks it for the pattern's board file, and stores it.
#pragma once
static const char BTL_PAGE[] PROGMEM = R"BTLPAGE(<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BTL patterns</title>
<style>body{font:16px/1.45 system-ui,sans-serif;background:#111;color:#eee;max-width:560px;margin:0 auto;padding:18px}h1{font-size:22px;margin:0 0 10px}
button{font:inherit;background:#2a2a2a;color:#eee;border:1px solid #555;border-radius:8px;padding:7px 12px;cursor:pointer}button.m{background:#e8a33d;color:#111;border-color:#e8a33d}button:disabled{opacity:.5}
ul{list-style:none;padding:0}li{display:flex;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #2a2a2a}li span{flex:1}
#msg{min-height:1.5em;color:#e8a33d}#ask,#up{border:1px solid #e8a33d;border-radius:10px;padding:12px;margin:10px 0}.q{color:#999;font-size:14px}h2{font-size:18px;margin:26px 0 6px}label{display:block;margin:9px 0}input[type=text],select{font:inherit;background:#1c1c1c;color:#eee;border:1px solid #555;border-radius:8px;padding:7px 9px;max-width:100%}a{color:#e8a33d}</style>
<h1>BTL patterns on this light</h1>
<div id="ask" hidden><div id="askt"></div><p><button class="m" id="yes">Add it</button> <button id="no">No</button></p></div>
<div id="up" hidden><div id="upt"></div><p><button class="m" id="upb">Update now</button></p></div>
<div id="msg" role="status"></div>
<ul id="l"></ul>
<p><button id="fb">Add a pattern file</button><input id="f" type="file" multiple hidden></p>
<p class="q">Each pattern shows in the light's effect list as "BTL" and its name. Reload the light's own page to see new ones. Speed is the pattern's clock; the other sliders are the pattern's settings.</p>
<p class="q">More patterns: <a id="lib" target="_blank" rel="noopener">the BTL pattern library</a> (press "Send to my WLED light" on a pattern).</p>
<h2>Sunset and sunrise</h2>
<label><input type="checkbox" id="son"> Turn on at sunset and off at sunrise</label>
<label>Where this light is: type your own numbers (latitude, longitude)<br><input type="text" id="spl" size="36" placeholder="39.74, -104.99 or 39.74 N, 104.99 W" autocomplete="off"></label>
<p class="q">Only needed once, and it stays on this light. The nearest town is close enough: look up its name and "latitude longitude", or use <a id="swh" target="_blank" rel="noopener">Find my numbers</a>. Both need internet, so on the light's own Wi-Fi do that first.</p>
<label>On <select id="sa"></select> sunset</label><label>Off <select id="sb"></select> sunrise</label>
<p><button class="m" id="ssv">Save</button></p>
<div id="sst" role="status"></div>
<p class="q" id="ver"></p>
<p><a href="/">Back to the light's controls</a></p>
<script>
const SITE="https://btltech1.github.io/BTL-Patterns/",LIBS=["https://btlstudios.org/patterns/","https://btltech1.github.io/btl-macropad/patterns/"],$=i=>document.getElementById(i);
let gen=-1,frame=null,route="",agreed=false,max=16,mine="",libAt=0;
$("lib").href=LIBS[0];
const say=t=>{$("msg").textContent=t};
const locked="This light is locked with a PIN. Unlock it on the light's own page, then try again.";
function btn(t,f,m){const b=document.createElement("button");b.textContent=t;b.onclick=f;if(m)b.className="m";return b}
async function list(){const d=await(await fetch("/btl/list",{cache:"no-store"})).json();gen=d.gen;max=d.max;mine=d.v||"";const l=$("l");l.textContent="";
  for(const it of d.items){const li=document.createElement("li"),s=document.createElement("span");s.textContent=it.name;li.append(s,btn("Play",()=>play(it)),btn("Remove",()=>del(it)));l.append(li)}
  if(!d.items.length){const li=document.createElement("li");li.className="q";li.textContent="None yet.";l.append(li)}
  if(d.extra)say(d.extra+" more pattern file"+(d.extra>1?"s are":" is")+" on the light, but it lists "+d.max+" at most. Remove one to make room.");
  return d}
async function play(it){await fetch("/json/state",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({on:true,seg:{fx:it.fx,fxdef:true}})});say("Playing "+it.name+".")}
async function settle(g){await fetch("/btl/rescan",{method:"POST"});let d;for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,250));d=await list();if(d.gen!=g)break}return d}
async function del(it){if(!confirm("Remove "+it.name+" from this light?"))return;const g=gen,r=await fetch("/btl/delete?file="+encodeURIComponent(it.file),{method:"POST"});
  if(!r.ok){say(r.status==401?locked:"Couldn't remove it.");return}await settle(g);say("Removed "+it.name+".")}
function fileName(s){return String(s).toLowerCase().replace(/\.btlp$/,"").replace(/[^a-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,29)||"pattern"}
async function put(name,bytes,title){
  if(bytes.length<16||bytes.length>24576||String.fromCharCode(bytes[0],bytes[1],bytes[2],bytes[3])!="BTLP"){say(title+" isn't a board pattern file.");return false}
  say("Sending "+title+"…");const g=gen,fd=new FormData();fd.append("data",new Blob([bytes]),"/"+name);
  let r;try{r=await fetch("/upload",{method:"POST",body:fd})}catch(e){say("Couldn't reach the light.");return false}
  if(!r.ok){say(r.status==401?locked:"The light didn't take it ("+r.status+").");return false}
  const d=await settle(g),it=d.items.find(x=>x.file==name);
  if(!it){say(title+" was sent, but the light lists "+d.max+" patterns at most. Remove one and send it again.");return false}
  say(it.name+" is on the light. It's in the effect list as BTL "+it.name+".");
  const m=$("msg");m.append(" ",btn("Play it now",()=>play(it),true));return true}
$("fb").onclick=()=>$("f").click();
// One file with several patterns: "BTLS", 1, how many, then each one's length (two bytes, low first) and its board file
function setOf(b){const o=[];let at=6;try{for(let i=0;i<b[5];i++){const n=b[at]|b[at+1]<<8,f=b.slice(at+2,at+2+n);if(b[4]!=1||n<16||f.length!=n)return null;
  const m=JSON.parse(new TextDecoder().decode(f.slice(7,7+(f[5]|f[6]<<8))));o.push({file:fileName(m.id)+".btlp",name:String(m.name||m.id).slice(0,48),flash:!!m.flashing,bytes:f});at+=2+n}}catch(e){return null}return o.length?o:null}
async function putSet(L){let d=await list(),n=0;const no=[],full=[];
  for(const p of L){if(!d.items.some(x=>x.file==p.file)&&d.items.length+d.extra>=d.max){full.push(p.name);continue}
    if(await put(p.file,p.bytes,p.name))n++;else no.push(p.name);d=await list()}
  const fl=L.filter(p=>p.flash&&!full.includes(p.name)).map(p=>p.name);
  say(n+" of "+L.length+" patterns are on the light."+(full.length?" No room for: "+full.join(", ")+". Remove some and load the file again.":"")+(no.length?" Didn't work: "+no.join(", ")+".":"")+(fl.length?" ⚠ Flashing: "+fl.join(", ")+".":""))}
$("f").onchange=async e=>{for(const f of [...e.target.files]){if(f.size>4e5){say(f.name+" isn't a board pattern file.");continue}
  const b=new Uint8Array(await f.arrayBuffer());if(String.fromCharCode(...b.slice(0,4))=="BTLS"){const L=setOf(b);if(L)await putSet(L);else say(f.name+" is damaged, or from a newer website. Download it again.")}
  else await put(fileName(f.name)+".btlp",b,f.name)}e.target.value=""};
// ---- the sun timer. The light works in world time; this page shows it in yours, and sets the light's clock when it opens
for(const i of ["sa","sb"])for(const m of [-120,-90,-60,-45,-30,-15,0,15,30,45,60,90,120]){const o=document.createElement("option");o.value=m;o.textContent=m?Math.abs(m)+" minutes "+(m<0?"before":"after"):"at";o.selected=!m;$(i).append(o)}
$("swh").href=SITE+"where.html#"+location.origin+"/btl";
const when=s=>new Date(s*1000).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"});
// "39.74, -104.99", "39.74 N, 104.99 W" or "39.74° N 104.99° W"
const place=v=>{const m=/^\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i.exec(v);if(!m)return null;
  const g=(n,c,neg)=>c?Math.abs(n)*(c.toUpperCase()==neg?-1:1):+n,a=g(m[1],m[2],"S"),o=g(m[3],m[4],"W");return Math.abs(a)<=90&&Math.abs(o)<=180?[a.toFixed(2),o.toFixed(2)]:null};
// a forgotten minus puts the light on the other side of the world: this phone's time zone gives it away
const far=(o,z)=>Math.abs(((o-z)%360+540)%360-180),wrongSide=(o,z)=>far(o,z)>50&&far(-o,z)<40;
function sunSay(d){$("sst").textContent=!d.on?(d.place?"The sun timer is off.":""):!d.to?"On. The sun stays up at this time of year, so the light stays off.":
  "On. "+(d.from>d.t?"Lights on "+when(d.from)+", off ":"It's night: lights off ")+when(d.to)+"."}
async function sun(q,fill){const p=new URLSearchParams(q||{});p.set("t",Math.floor(Date.now()/1000));
  const r=await fetch("/btl/sun?"+p,{method:"POST"});if(!r.ok)return r;await new Promise(z=>setTimeout(z,q?1500:400));
  const d=await(await fetch("/btl/sun",{cache:"no-store"})).json();
  if(fill){$("son").checked=d.on;if(d.place)$("spl").value=d.lat.toFixed(2)+", "+d.lon.toFixed(2);for(const[i,v]of[["sa",d.a],["sb",d.b]])if([...$(i).options].some(o=>o.value==v))$(i).value=v}
  sunSay(d);return r}
$("ssv").onclick=async()=>{const w=place($("spl").value);if(!w){$("sst").textContent="Type the light's place as two numbers, like 39.74, -104.99 or 39.74 N, 104.99 W.";return}
  if(wrongSide(+w[1],-new Date().getTimezoneOffset()/4)&&confirm("Your time zone says this light is probably at "+w[0]+", "+(-w[1]).toFixed(2)+", not "+w.join(", ")+". Use "+(-w[1]).toFixed(2)+"?"))w[1]=(-w[1]).toFixed(2);
  $("spl").value=w.join(", ");
  $("sst").textContent="Saving…";try{const r=await sun({on:$("son").checked?1:0,lat:w[0],lon:w[1],a:$("sa").value,b:$("sb").value});
  if(!r.ok)$("sst").textContent=r.status==401?locked:"The light didn't take it. Try again."}catch(e){$("sst").textContent="Couldn't reach the light."}};
function sunHash(){const m=/^#sun=(-?[\d.]+),(-?[\d.]+)$/.exec(location.hash);if(!m)return false;history.replaceState(null,"",location.pathname);
  const w=place(m[1]+","+m[2]);if(!w)return false;$("spl").value=w.join(", ");$("son").checked=true;$("sst").textContent="Got your numbers. Press Save to use them.";$("ssv").scrollIntoView({block:"center"});return true}
// ---- a pattern sent from the library: /btl#add/p/<id> (or /s/<shared>), "&ok" when flashing was already agreed
function ask(text,yes,go){$("askt").textContent=text;$("yes").textContent=yes;$("ask").hidden=false;$("yes").onclick=()=>{$("ask").hidden=true;go()};$("no").onclick=()=>{$("ask").hidden=true;say("")}}
// The library's player (a hidden page) makes the board file. It comes from btlstudios.org; if that doesn't answer
// in 8 seconds (down, or it won't load inside this page), the copy on GitHub is tried before giving up.
function fetchPattern(n){libAt=n>0?n:0;say("Getting the pattern from the library…");
  if(frame)frame.remove();const f=frame=document.createElement("iframe");f.hidden=true;f.src=LIBS[libAt]+"player.html";document.body.append(f);
  setTimeout(()=>{if(frame!==f||f.hi)return;if(libAt+1<LIBS.length)fetchPattern(libAt+1);else{f.remove();frame=null;say("Couldn't reach the pattern library. Is this device online?")}},8000);
  setTimeout(()=>{if(frame===f&&$("msg").textContent.startsWith("Getting")){f.remove();frame=null;say("The pattern library didn't finish. Try again.")}},30000)}
addEventListener("message",async e=>{const ORIGIN=new URL(LIBS[libAt]).origin;if(!frame||e.source!==frame.contentWindow||e.origin!==ORIGIN)return;const m=e.data||{};if(!m.btlfx)return;
  if(m.type=="hello"){frame.hi=1;frame.contentWindow.postMessage({btlfx:1,type:"compile",route,ok:agreed},ORIGIN)}
  else if(m.type=="asksave")ask("⚠ "+String(m.name||"This pattern").slice(0,48)+" contains flashing (faster than 3 a second), which can trigger seizures in people with photosensitive epilepsy. Add it to this light anyway?","Add it anyway",()=>{agreed=true;fetchPattern(libAt)});
  else if(m.type=="compiled"){const bytes=new Uint8Array(m.file.buffer||m.file);frame.remove();frame=null;await put(fileName(m.id)+".btlp",bytes,String(m.name||m.id).slice(0,48))}
  else if(m.type=="error"){frame.remove();frame=null;say(String(m.why||"The library couldn't make it.").slice(0,200))}});
function fromHash(){const m=/^#add(\/[ps]\/[^&]{1,6000})(&ok)?$/.exec(location.hash);if(!m)return;route=m[1];agreed=!!m[2];history.replaceState(null,"",location.pathname);
  ask("Add this pattern from the BTL pattern library to this light?","Add it",()=>fetchPattern(0))}
// Updates: the install page says which BTL build is newest and which file is for which board. The browser
// fetches the file and hands it to the light's own update door (/update), the same one WLED's update page uses.
const newer=(a,b)=>{a=String(a).split(".").map(Number);b=String(b).split(".").map(Number);for(let i=0;i<3;i++){if((a[i]||0)!=(b[i]||0))return(a[i]||0)>(b[i]||0)}return false};
async function checkUpdate(){$("ver").textContent="BTL add-on "+mine+".";let v,info;
  try{v=await(await fetch(SITE+"version.json",{cache:"no-store"})).json();info=await(await fetch("/json/info",{cache:"no-store"})).json()}catch(e){return}
  if(!v||!v.version||!mine||!newer(v.version,mine)){$("ver").textContent="BTL add-on "+mine+": up to date.";return}
  const file=v.files&&v.files[info.release];$("up").hidden=false;
  if(!file||String(info.ver).split(".")[0]!=String(v.wled).split(".")[0]){$("upt").textContent="A newer BTL build is out ("+v.version+", on WLED "+v.wled+"; this light has "+mine+" on WLED "+info.ver+"). It can't be put on from here.";$("upb").textContent="Open the install page";$("upb").onclick=()=>open(SITE,"_blank");return}
  $("upt").textContent="A newer BTL build is out: "+v.version+" (this light has "+mine+"). Your settings and patterns are kept.";
  $("upb").onclick=()=>update(SITE+file,v.version)}
async function update(url,want){const b=$("upb");b.disabled=true;let blob;
  try{$("upt").textContent="Getting the new build…";const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw 0;blob=await r.blob();if(blob.size<500000)throw 0}
  catch(e){$("upt").textContent="Couldn't get the new build. Check this phone or computer is online, then try again.";b.disabled=false;return}
  $("upt").textContent="Sending it to the light… Don't unplug the light.";
  const fd=new FormData();fd.append("update",new File([blob],url.split("/").pop(),{type:"application/octet-stream"}));
  let r;try{r=await fetch("/update",{method:"POST",body:fd})}catch(e){r=null}
  if(r&&r.status==401){$("upt").textContent="The light refused the update: it's locked with a PIN, or updates are locked on it. Unlock it under Config, Security & Updates, then try again.";b.disabled=false;return}
  if(r&&!r.ok){$("upt").textContent="The light didn't accept the new build, and keeps running the one it has.";b.disabled=false;return}
  $("upt").textContent="The light is restarting with the new build…";
  for(let i=0;i<40;i++){await new Promise(z=>setTimeout(z,3000));try{const d=await(await fetch("/btl/list",{cache:"no-store"})).json();if(d.v==want){location.reload();return}}catch(e){}}
  $("upt").textContent="The light hasn't come back with the new build. Reload this page in a minute; if it still shows "+mine+", try again."}
addEventListener("hashchange",()=>{fromHash();sunHash()});
sun(null,true).catch(()=>{}).then(sunHash);
list().then(()=>{fromHash();checkUpdate()},()=>say("Couldn't read the light's list."));
</script></html>)BTLPAGE";
