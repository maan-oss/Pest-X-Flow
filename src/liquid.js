// liquid.js — Liquid Glass engine shared with the Groundline site.
// Springs, optics and gestures follow UIKit on iOS 26.5 as measured frame by frame (Liquidum, MIT):
// the flex press, the tab bar's liquid lens, the segmented control's lens, menus that grow out of their
// button, alerts and sheets. Everything is plain DOM so Preact components can hand it their elements.
export const RM = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
let lastPT = 'mouse';
addEventListener('pointerdown', (e) => { lastPT = e.pointerType; }, { capture: true, passive: true });
export function haptic() { if (lastPT !== 'touch') return; try { navigator.vibrate && navigator.vibrate(8); } catch {} }

/* ---------- springs (SwiftUI response / dampingFraction; interruptible, keeps velocity) ---------- */
export const Spring = (() => {
  const act = new Set(); let raf = 0, last = 0;
  const tick = (t) => {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000) * (window.__ts || 1)); last = t;
    for (const s of Array.from(act)) {
      const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
      for (let i = 0; i < n; i++) { const a = -s.k * (s.x - s.target) - s.c * s.v; s.v += a * h; s.x += s.v * h; }
      if (Math.abs(s.x - s.target) < s.e && Math.abs(s.v) < s.e * 12) { s.x = s.target; s.v = 0; s.on = false; act.delete(s); s.cb(s.x, s); const r = s.rest; s.rest = null; if (r) r(); } else s.cb(s.x, s);
    }
    raf = act.size ? requestAnimationFrame(tick) : 0;
  };
  // test hook: with window.__ts = 0 the clock stands still and __sa(seconds) steps every running spring by hand
  window.__sa = (sec) => { const ts = window.__ts; window.__ts = sec / 0.016; cancelAnimationFrame(raf); raf = 0; last = performance.now() - 16; tick(performance.now()); window.__ts = ts; };
  return (x, cb, e) => {
    const s = {
      x, v: 0, target: x, k: 150, c: 24, on: false, cb, e: e || 0.001, rest: null,
      to(target, o) {
        o = o || {}; const R = o.response || 0.5, D = o.damping == null ? 0.86 : o.damping;
        s.k = (2 * Math.PI / R) ** 2; s.c = 4 * Math.PI * D / R; if (o.velocity != null) s.v = o.velocity; s.target = target; s.rest = o.onRest || null;
        if (RM.matches) { const r = s.rest; s.rest = null; s.set(target); if (r) r(); return s; }
        s.on = true; if (!act.has(s)) { act.add(s); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } } return s;
      },
      set(v) { s.x = v; s.target = v; s.v = 0; s.on = false; act.delete(s); s.cb(v, s); return s; },
    };
    return s;
  };
})();
const W2 = Math.PI * 2;

export const LG=(()=>{
  const ua=navigator.userAgent,uad=navigator.userAgentData;
  const CH=!!((uad&&uad.brands&&uad.brands.some(b=>/Chrom|Edge|Opera|Samsung|WebView/i.test(b.brand)))||(/Chrome\/\d+/.test(ua)&&!/CriOS|FxiOS|EdgiOS/.test(ua)));
  const NS="http://www.w3.org/2000/svg",isDark=()=>document.documentElement.dataset.theme==="dark";
  const svg=document.createElementNS(NS,"svg");svg.setAttribute("aria-hidden","true");svg.style.cssText="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";document.body.appendChild(svg);
  if(CH)document.documentElement.classList.add("lg-refract");
  /* refraction profile: convex squircle bezel, Snell's law (n = 1.5), normalised */
  const N=512,prof=new Float32Array(N+1);{let mx=0;for(let i=0;i<=N;i++){const t=Math.max(i/N,1e-4),a=1-Math.pow(1-t,4),fp=Math.pow(a,-.75)*Math.pow(1-t,3),t1=Math.atan(fp*1.1),t2=Math.asin(Math.sin(t1)/1.5),m=Math.tan(t1-t2);prof[i]=m;if(m>mx)mx=m}for(let i=0;i<=N;i++)prof[i]/=mx}
  function geo(x,y,w,h,r){const cx=x-w/2,cy=y-h/2,qx=Math.abs(cx)-(w/2-r),qy=Math.abs(cy)-(h/2-r);let d,nx,ny;
    if(qx>0&&qy>0){const l=Math.hypot(qx,qy)||1;d=r-l;nx=qx/l;ny=qy/l}else if(qx>qy){d=r-qx;nx=1;ny=0}else{d=r-qy;nx=0;ny=1}
    return[d,cx<0?-nx:nx,cy<0?-ny:ny]}
  /* only the edge band carries information, so only the band is computed */
  function band(w,h,mr,mc,fn){for(let y=0;y<h;y++){if(y<mr||y>=h-mr){for(let x=0;x<w;x++)fn(x,y)}else{for(let x=0;x<mc;x++)fn(x,y);for(let x=Math.max(mc,w-mc);x<w;x++)fn(x,y)}}}
  const cache=new Map();
  /* UIKit's glass, measured (iOS 26.5): the backdrop is pulled inward near the edge along the sag of a circular arc,
     1 at the edge and 0 at H in (H = a quarter of the short side, at most 20 pt); the direction comes from a rounder
     box (corners 5/3 as large) so it turns before a corner. The rim: a 1 pt band lit by a key light from up-left and
     an equal fill from down-right, |n.l|, falling off 70% across the band. */
  function maps(w,h,r,H,dpr,dark,refr){
    const key=[w,h,r,H,dpr,dark,refr].join("x");let m=cache.get(key);if(m){cache.delete(key);cache.set(key,m);return m}
    let disp=null;const r2=Math.min(r*5/3,Math.min(w,h)/2);
    if(refr){const c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d"),im=g.createImageData(w,h),D=im.data;new Uint32Array(D.buffer).fill(0xFF808080);
      band(w,h,Math.min(h,Math.ceil(Math.max(r2,H))+1),Math.min(w,Math.ceil(Math.max(H,r2))+1),(x,y)=>{const q=geo(x+.5,y+.5,w,h,r),d=Math.max(0,q[0]);if(d>=H)return;
        const u=1-d/H,v=1-Math.sqrt(Math.max(0,1-u*u)),n=geo(x+.5,y+.5,w,h,r2),k=(y*w+x)*4;D[k]=128-n[1]*v*127;D[k+1]=128-n[2]*v*127});
      g.putImageData(im,0,0);disp=c.toDataURL()}
    const sw=Math.round(w*dpr),sh=Math.round(h*dpr),c2=document.createElement("canvas");c2.width=sw;c2.height=sh;const g2=c2.getContext("2d"),im2=g2.createImageData(sw,sh),S=im2.data;
    const ra=dark?.42:1,B=2.5;
    band(sw,sh,Math.min(sh,Math.ceil((Math.max(r,B)+1)*dpr)),Math.min(sw,Math.ceil(B*dpr)+1),(i,j)=>{const q=geo((i+.5)/dpr,(j+.5)/dpr,w,h,r),d=q[0];if(d<-.5||d>1.6)return;
      const u=Math.min(1,Math.max(0,d)),lit=Math.abs(q[1]*.70710678+q[2]*.70710678),a=lit*(1-.7*u)*Math.min(1,Math.max(0,(1-d)*dpr*2+.5))*Math.min(1,(d+.5)*2)*ra;
      if(a<.004)return;const k=(j*sw+i)*4;S[k]=S[k+1]=S[k+2]=255;S[k+3]=Math.round(Math.min(1,a)*255)});
    g2.putImageData(im2,0,0);m={disp,spec:c2.toDataURL()};cache.set(key,m);if(cache.size>40)cache.delete(cache.keys().next().value);return m}
  /* UIKit's face: the frosted backdrop's luma remapped from [black, white] (chroma kept), a fill mixed in, under the
     0.97 holding tone; regular glass adapts to the luma L behind it, large glass (menus, alerts, sheets) is fixed */
  /* UIKit's heavy frost against the 62 pt bar's 2.9 pt: by its blur radius (h/2+4)/21 below 62 pt, by a fitted table above */
  const FROST=[[62,1],[64,1.054],[66,1.11],[70,1.23],[80,1.46],[90,1.4],[160,3.51]];
  function frostScale(h){if(h<=62)return Math.max(4/3,(h/2+4)/21)/(35/21);if(h>=160)return 3.51;
    for(let i=1;i<FROST.length;i++){const[a,fa]=FROST[i-1],[b,fb]=FROST[i];if(h<=b)return fa+(fb-fa)*(h-a)/(b-a)}return 3.51}
  /* the mean luma behind a glass: the first opaque surface under a few points of it (images count as mid-grey) */
  function lumaOf(e){const t=e.tagName;if(t==="IMG"||t==="VIDEO"||t==="CANVAS"||t==="PICTURE")return .45;const cs=getComputedStyle(e);
    if(cs.backgroundImage&&cs.backgroundImage!=="none"&&cs.backgroundImage.indexOf("url(")>=0)return .45;const v=(cs.backgroundColor.match(/[\d.]+/g)||[]).map(Number);
    if(v.length<3||(v.length>3&&v[3]<.5))return null;return (.2126*v[0]+.7152*v[1]+.0722*v[2])/255}
  function sampleL(el,grow){const r=el.getBoundingClientRect();if(!r.width||!r.height)return null;let sum=0,n=0;const g=grow||0;
    for(const[fx,fy]of[[.5,.5],[0,.5],[1,.5],[.5,0],[.5,1],[.2,.2],[.8,.8]]){const x=r.left-g+fx*(r.width+2*g),y=r.top-g+fy*(r.height+2*g);
      if(x<0||y<0||x>=innerWidth||y>=innerHeight)continue;
      for(const e of document.elementsFromPoint(x,y)){if(el.contains(e)||e.contains(el))continue;if(e.closest(".glass,.glass-strong,.glassy,.lgx,.lgs,.tabbar,#tabs,.menu-layer,.backdrop,.scrim"))continue;
        const L=lumaOf(e);if(L!=null){sum+=L;n++;break}}}
    if(!n){const L=lumaOf(document.body)??lumaOf(document.documentElement);return L}return sum/n}
  function faceMatrix(L,dark,large){
    let b,wt,a,gr;
    if(large==="clear"){b=.075;wt=1.15;a=0;gr=1}
    else if(large){b=dark?.2:.5;wt=dark?.6:1.03;a=.4;gr=dark?0:1}
    else{b=Math.min(.85,Math.max(.1,1.032*L-.15));wt=Math.min(dark?.9:1.03,b+.6);a=dark?Math.min(.5,Math.max(.25,.25+.367*L)):Math.min(.6,Math.max(.25,.75-.517*L));gr=dark?0:1}
    const k=wt-b-1,T=.97,W=[.2126,.7152,.0722],off=T*((1-a)*b+a*gr),rows=[];
    for(let i=0;i<3;i++){const row=[];for(let j=0;j<3;j++)row.push((T*(1-a)*((i===j?1:0)+k*W[j])).toFixed(4));rows.push(row.join(" ")+" 0 "+off.toFixed(4))}
    return rows.join(" ")+" 0 0 0 1 0"}
  /* one filter per element so its lensing can fade in and out */
  let uid=0;
  function filt(el,lens){if(el._lgf)return el._lgf;const id="lg"+(++uid),f=document.createElementNS(NS,"filter"),fi=document.createElementNS(NS,"feImage"),D=[0,1,2].map(()=>document.createElementNS(NS,"feDisplacementMap")),
    K=[0,1,2].map(()=>document.createElementNS(NS,"feColorMatrix")),B1=document.createElementNS(NS,"feBlend"),B2=document.createElementNS(NS,"feBlend");
    [["id",id],["x","0"],["y","0"],["width","4096"],["height","4096"],["filterUnits","userSpaceOnUse"],["primitiveUnits","userSpaceOnUse"],["color-interpolation-filters","sRGB"]].forEach(([a,v])=>f.setAttribute(a,v));
    [["x","0"],["y","0"],["preserveAspectRatio","none"],["result","m"]].forEach(([a,v])=>fi.setAttribute(a,v));
    /* real glass disperses: red bends a little more than green, green more than blue, so colour fringes ride the rim */
    const RAT=[1,1,1],MX=["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"];
    D.forEach((d,i)=>{[["in","SourceGraphic"],["in2","m"],["scale","0"],["xChannelSelector","R"],["yChannelSelector","G"],["result","d"+i]].forEach(([a,v])=>d.setAttribute(a,v));
      [["in","d"+i],["type","matrix"],["values",MX[i]],["result","c"+i]].forEach(([a,v])=>K[i].setAttribute(a,v))});
    [["in","c0"],["in2","c1"],["mode","screen"],["result","rg"]].forEach(([a,v])=>B1.setAttribute(a,v));[["in","rg"],["in2","c2"],["mode","screen"]].forEach(([a,v])=>B2.setAttribute(a,v));
    const FC=document.createElementNS(NS,"feColorMatrix");B2.setAttribute("result","rf");[["in","rf"],["type","matrix"],["values","1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0"]].forEach(([a,v])=>FC.setAttribute(a,v));
    /* UIKit's glass material has no dispersion; only the lifted lens splits colour near its rim (7 taps, 3.68 at the edge) */
    if(lens)f.append(fi,D[0],K[0],D[1],K[1],D[2],K[2],B1,B2,FC);else{D[0].removeAttribute("result");FC.setAttribute("in","d0");D[0].setAttribute("result","d0");f.append(fi,D[0],FC);D.length=1}svg.appendChild(f);el.style.setProperty("--lgf",`url(#${id})`);
    const dm={setAttribute(a,v){if(a!=="scale")return;const x=+v;D.forEach((d,i)=>d.setAttribute("scale",(x*RAT[i]).toFixed(2)))}};
    return el._lgf={id,f,fi,dm,face:FC,s:0,raf:0}}
  function tween(F,to,ms){cancelAnimationFrame(F.raf);if(Math.abs(F.s-to)<.01)return;const from=F.s,t0=performance.now(),dur=ms/(window.__ts||1);
    if(ms<=0||RM.matches){F.s=to;F.dm.setAttribute("scale",to.toFixed(2));return}
    const step=t=>{const p=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-p,3);F.s=from+(to-from)*e;F.dm.setAttribute("scale",F.s.toFixed(2));if(p<1)F.raf=requestAnimationFrame(step)};F.raf=requestAnimationFrame(step)}
  const SEL=".glass,.glass-strong,.glassy,.btn.filled",HEAVY=".glass-strong,.sidebar,.menu,.alert,.floating,.palette",TINT=".btn.filled";
  const sig=el=>["glass","glass-strong","glassy","clear","large","filled"].map(c=>el.classList.contains(c)?1:0).join("");
  function apply(el){
    if(!el.isConnected||el._lgM)return;
    const w=el.offsetWidth,h=el.offsetHeight;if(w<10||h<10)return;
    const cs=getComputedStyle(el);if(cs.display==="none")return;
    let r=parseFloat(cs.borderTopLeftRadius)||0;r=Math.round(Math.max(0,Math.min(r,w/2,h/2)));
    const glass=el.classList.contains("glass")||el.classList.contains("glass-strong")||el.classList.contains("glassy"),tint=!glass&&el.matches(TINT),clear=glass&&(el.classList.contains("clear")||!!el.closest(".clear")),heavy=glass&&el.matches(HEAVY),refr=CH&&(glass||tint)&&!el.classList.contains("large");
    const small=Math.min(w,h),bez=Math.max(4,Math.min(clear?.36*small:.25*small,20)),dpr=Math.min(3,Math.max(1,devicePixelRatio||1)),sysDark=!!(isDark()),forced=!!el.closest(".dk");
    /* UIKit's glass up to 64 pt follows the mean luma of what is behind it (read over the glass grown by 0.2h, rounded to 1/32)
       and switches appearance with hysteresis: light system dark below 0.21, light again above 0.492 (dark system: light
       above 0.867, dark below 0.584). Larger glass keeps the system's appearance and a fixed face. */
    const sL=glass&&!clear&&small<=64&&!forced?sampleL(el,0.2*small):null;let dark=forced||sysDark;
    if(sL!=null&&!forced){dark=sysDark?(sL>.867?false:sL<.584?true:(el._dk??true)):(sL<.21?true:sL>.492?false:(el._dk??false))}el._dk=dark;
    const Lq=sL!=null?Math.round(sL*32)/32:(dark?.18:.82);
    el._lgw=w;el._lgh=h;
    const key=[w,h,r,bez,dpr,dark,glass,clear,heavy,refr,Lq].join(",");if(el._lgk===key)return;el._lgk=key;
    const m=maps(w,h,r,bez,dpr,dark,refr);
    el.style.setProperty("--spec",`url("${m.spec}")`);
    el.classList.add(glass?"lgx":"lgs");
    /* frost: UIKit's heavy blur is 2.9 pt for 62 pt glass and scales with (h/2+4) (clear 1.88); its shadow: one gaussian, sigma 16.4 pt, 8 pt down, ~0.14 over light, ~0.21 over dark */
    if(glass)el.style.setProperty("--lgb",(clear?1.88:2.9*frostScale(small)).toFixed(2)+"px");
    {const t=clamp(small-48,0,112)/2240,op=dark?.4-3*t:.5-5*t,fl=dark?0:small>64?.12:Lq>.935?.05:Lq<=.385?.3:.3-.224*(Lq-.385);
      el.style.setProperty("--lgsh",(clear?0:op*(.093+.966*fl)).toFixed(3))}
    if(refr){const F=filt(el);F.fi.setAttribute("href",m.disp);F.fi.setAttribute("width",w);F.fi.setAttribute("height",h);el.classList.add("lg-r");
      /* resting glass does not bend light at its rim: the edge refraction read as a white outline round every button and bar.
         Only the lifted drops (tab bar, segmented controls, switches) still lens what is under them. */
      el._lgS=0;
      F.face.setAttribute("values",tint?"1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0":clear?faceMatrix(0,dark,"clear"):faceMatrix(Lq,dark,heavy||small>64));tween(F,el._lgS*(el.classList.contains("pressed")?1.75:1),F.s>0?160:560)}
    else if(el._lgf){tween(el._lgf,0,0);el.classList.remove("lg-r")}}
  /* holding glass presses into it: the lens deepens, then relaxes */
  function press(el,on){const t=el.matches(SEL)?el:el.querySelector(":scope>.glass");if(!t||!t._lgf||t._lgM||t._lgS==null)return;tween(t._lgf,on?Math.min(40,t._lgS*1.75):t._lgS,on?180:480)}
  /* the lens drop: a light rim (5 pt pulled in within 6 pt of the edge, 2.5 pt warp across) so what is under it stays clean — the
     full UIKit strength smeared labels and colours into both sides of the drop */
  function lensMap(el,w,h){if(!CH||!el||w<10||h<10)return 0;const key=w+"x"+h;if(el._mk===key)return el._ms;el._mk=key;
    const r=Math.min(w,h)/2,c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d"),im=g.createImageData(w,h),D=im.data,
      sag=(d,H)=>{const u=clamp(1-d/H,0,1);return 1-Math.sqrt(1-u*u)},ox=new Float32Array(w*h),oy=new Float32Array(w*h);let mx=1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const q=geo(x+.5,y+.5,w,h,r),d=Math.max(0,q[0]),i=y*w+x,a=5*sag(d,6)-2.5*sag(d,28);
      /* pulled in near the rim, warped gently across,
         never reading outside its own bounds (the bounds stretch across the rim) */
      let sx=x+.5-q[1]*a,sy=y+.5-q[2]*a;sx=clamp(sx,.5,w-.5);sy=clamp(sy,.5,h-.5);
      ox[i]=sx-(x+.5);oy[i]=sy-(y+.5);mx=Math.max(mx,Math.abs(ox[i]),Math.abs(oy[i]))}
    const S=2*mx+2;for(let i=0;i<w*h;i++){D[i*4]=128+ox[i]/(S/2)*127;D[i*4+1]=128+oy[i]/(S/2)*127;D[i*4+2]=128;D[i*4+3]=255}
    g.putImageData(im,0,0);const F=filt(el,true);F.fi.setAttribute("href",c.toDataURL());F.fi.setAttribute("width",w);F.fi.setAttribute("height",h);cancelAnimationFrame(F.raf);F.s=0;F.dm.setAttribute("scale","0");el.classList.add("lg-m");return el._ms=S}
  /* the shape is about to change size: drop to plain blur + CSS rim (both scale cleanly), lens back in once it settles */
  function morph(el){el._lgM=true;el._lgk=null;clearTimeout(el._lgT);if(el._lgf){cancelAnimationFrame(el._lgf.raf);el._lgf.s=0;el._lgf.dm.setAttribute("scale","0")}el.classList.remove("lgx","lgs")}
  function settle(el,ms){clearTimeout(el._lgT);el._lgT=setTimeout(()=>{el._lgM=false;apply(el)},ms||0)}
  function strip(el){const c=el.classList;if(c.contains("lgx")||c.contains("lgs")||c.contains("lg-r"))c.remove("lgx","lg-r","lgs");el.style.removeProperty("--spec");el.style.removeProperty("--lgf");el.style.removeProperty("--lgb");el.style.removeProperty("--lgsh");
    if(el._lgf){cancelAnimationFrame(el._lgf.raf);el._lgf.f.remove();el._lgf=null}el._lgk=undefined;el._lgw=null}
  /* what is behind the glass changes when the page scrolls or another view comes in: read it again */
  const relum=()=>document.querySelectorAll(SEL).forEach(el=>{if(el._lgk!==undefined&&!el._lgM)apply(el)});
  let relT=0;addEventListener("scroll",()=>{if(relT)return;relT=setTimeout(()=>{relT=0;relum()},220)},{passive:true,capture:true});
  addEventListener("hashchange",()=>{setTimeout(relum,140);setTimeout(relum,480);setTimeout(relum,1000)});
  const seen=new WeakSet();
  const ro=new ResizeObserver(es=>{for(const e of es){const el=e.target;if(el._lgw==null)continue;const w=el.offsetWidth,h=el.offsetHeight;if(w===el._lgw&&h===el._lgh)continue;
    el._lgw=w;el._lgh=h;if(!el._lgM)morph(el);settle(el,170)}});
  const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting&&!e.target._lgM)apply(e.target)},{rootMargin:"200px"});
  function track(el){if(seen.has(el))return;seen.add(el);el._lgB=sig(el);io.observe(el);ro.observe(el)}
  function scan(root){(root||document).querySelectorAll(SEL).forEach(el=>{if(!seen.has(el)){track(el);return}if(el._lgM)return;el._lgk=null;const r=el.getBoundingClientRect();if(r.width&&r.bottom>-200&&r.top<innerHeight+200)apply(el)})}
  new MutationObserver(ms=>{for(const mu of ms){const el=mu.target;if(!(el instanceof Element))continue;
    if(el.matches(SEL)){const s=sig(el);if(seen.has(el)&&s===el._lgB)continue;el._lgB=s;track(el);if(!el._lgM){el._lgk=null;apply(el)}}
    else if(!el.classList.contains("lg-m")&&(el._lgk!==undefined||el._lgf))strip(el)}}).observe(document.body,{subtree:true,attributes:true,attributeFilter:["class"]});
  new MutationObserver(()=>setTimeout(()=>scan(),30)).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  /* new nodes (sheets, menus, pages) pick up glass as they mount */
  let pend=false;new MutationObserver(ms=>{if(pend)return;for(const m of ms){if(m.addedNodes.length){pend=true;requestAnimationFrame(()=>{pend=false;document.querySelectorAll(SEL).forEach(el=>{if(!seen.has(el))track(el)})});return}}}).observe(document.body,{childList:true,subtree:true});
  return{scan,apply,morph,settle,press,lensMap,CH};
})();

/* ---------- the flex press (UIKit _UIFlexInteraction, measured): swell = (length + lift) / length, lift 16 pt up to
   110 pt long, else 16 - 12t; rise 541.5/29.1, release 246.7/11.8 (304.6/20.9 for large glass); fingertip glow
   1.5h across, blurred 0.75h, full on small glass; drag stretches toward the finger keeping area ---------- */
export const PRESS = '.btn.filled,.btn.gray,.btn.tinted,.btn.glassy,.icon-btn,.tab-search';
let pressEl = null;
function pz(el) {
  if (el._pz) return el._pz; const o = {};
  const out = () => {
    const s = o.s.x, ex = o.ex.x, ey = o.ey.x, x = o.x.x, y = o.y.x, g = o.g.x;
    if (!o.s.on && !o.x.on && !o.y.on && !o.ex.on && !o.ey.on && !o.g.on && Math.abs(s - 1) < 0.001 && Math.abs(x) < 0.1 && Math.abs(y) < 0.1 && g < 0.01) { ['scale', 'translate', '--glow', '--gr'].forEach((k) => el.style.removeProperty(k)); return; }
    el.style.scale = `${(s * (1 + ex) / (1 + ey)).toFixed(4)} ${(s * (1 + ey) / (1 + ex)).toFixed(4)}`; el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    el.style.setProperty('--glow', Math.max(0, g).toFixed(3)); if (el._gr) el.style.setProperty('--gr', (el._gr * (1 + Math.max(0, o.sp.x))).toFixed(1) + 'px');
  };
  o.s = Spring(1, out, 0.0005); o.x = Spring(0, out, 0.05); o.y = Spring(0, out, 0.05); o.ex = Spring(0, out, 0.0005); o.ey = Spring(0, out, 0.0005); o.g = Spring(0, out, 0.005); o.sp = Spring(0, out, 0.01);
  return (el._pz = o);
}
export function pressStart(el, e, grow, lean) {
  if (pressEl && pressEl !== el) unpress(); const r = el.getBoundingClientRect(), o = pz(el); pressEl = el;
  const L = Math.max(r.width, r.height), hh = Math.min(r.width, r.height), t = L <= 110 ? 0 : clamp((hh - 44) / 116, 0, 1);
  el._pr = { l: r.left, t: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, lean, large: t >= 0.5 };
  el._gr = Math.min(1.9 * hh, 300); el.style.setProperty('--ga', (L <= 110 ? 0.55 : (0.3 - 0.1 * t) * 1.4).toFixed(3)); o.sp.set(0);
  el.style.setProperty('--px', (e.clientX - r.left).toFixed(0) + 'px'); el.style.setProperty('--py', (e.clientY - r.top).toFixed(0) + 'px'); el.classList.add('pressed');
  // holding only swells the button: no glow and no shimmer inside it (asked for)
  o.s.to(1 + grow, { response: 0.27, damping: 0.625 });
}
export function unpress() {
  const el = pressEl; if (!el) return; pressEl = null; const o = el._pz, lg = el._pr && el._pr.large; el.classList.remove('pressed');
  o.s.to(1, lg ? { response: 0.36, damping: 0.6 } : { response: 0.4, damping: 0.375 }); o.x.to(0, { response: 0.4, damping: 0.62 }); o.y.to(0, { response: 0.4, damping: 0.62 });
  o.ex.to(0, { response: 0.36, damping: 0.6 }); o.ey.to(0, { response: 0.36, damping: 0.6 }); o.g.to(0, { response: 0.499, damping: 1 }); o.sp.to(3, { response: 0.53, damping: 0.96 });
}
let pressInit = false;
export function initPress() {
  if (pressInit) return; pressInit = true;
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(PRESS); if (!el || el.disabled || e.button > 0 || el.closest('.alert-acts,.seg,.tabbar,[data-nopress]')) return;
    const r = el.getBoundingClientRect(), L = Math.max(r.width, r.height), hh = Math.min(r.width, r.height), t = L <= 110 ? 0 : clamp((hh - 44) / 116, 0, 1);
    pressStart(el, e, (16 - 12 * t) / L, 1);
  }, { passive: true });
  addEventListener('pointermove', (e) => {
    const el = pressEl; if (!el) return; const p = el._pr, o = el._pz, dx = e.clientX - p.cx, dy = e.clientY - p.cy;
    if (Math.abs(dx) > p.w / 2 + 70 || Math.abs(dy) > p.h / 2 + 70) { unpress(); return; }
    if (p.lean) {
      o.x.to(clamp(0.025 * dx, -3, 3), { response: 0.314, damping: 1 }); o.y.to(clamp(0.025 * dy, -3, 3), { response: 0.314, damping: 1 });
      o.ex.to(0.1 * Math.tanh(dx * dx / 20000), { response: 0.314, damping: 1 }); o.ey.to(0.1 * Math.tanh(dy * dy / 20000), { response: 0.314, damping: 1 });
    }
    el.style.setProperty('--px', (e.clientX - p.l).toFixed(0) + 'px'); el.style.setProperty('--py', (e.clientY - p.t).toFixed(0) + 'px');
  }, { passive: true });
  addEventListener('pointerup', unpress, { passive: true }); addEventListener('pointercancel', unpress, { passive: true });
  document.addEventListener('pointerleave', unpress);
  // light direction: tilt where the browser allows it, else a slow drift with scroll
  const root = document.documentElement; let tilt = false;
  const LA = Spring(150, (a) => root.style.setProperty('--la', a.toFixed(1) + 'deg'), 0.3); root.style.setProperty('--la', '150deg');
  addEventListener('deviceorientation', (e) => { if (e.gamma == null || RM.matches) return; tilt = true; LA.to(150 + clamp(e.gamma, -50, 50) * 1.5 - clamp((e.beta == null ? 55 : e.beta) - 55, -45, 45) * 0.7, { response: 0.45, damping: 0.9 }); }, { passive: true });
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || tilt) return; LA.to(125 + e.clientX / innerWidth * 70, { response: 0.6, damping: 1 }); }, { passive: true });
}

/* ---------- iOS 26 tab bar (UIKit, measured): platter swells 3.55% and stretches toward the finger; the selection lifts
   into a clear lens 15 ms after touch (631.65/50.27), grows 8 pt each side, material fades in at 4x lift; it catches the
   finger 24 ms later (0.405 s, 0.85), trails it (0.262 s, 0.75), flexes like a soft body; a quick tap hangs 0.22 s;
   a 93 pt glow blooms under the finger and spreads once the lens leaves its tab ---------- */
export function TabPhysics(bar, o) {
  const inner = o.inner, pill = o.pill, drop = o.drop, bg = o.bg, tint = o.tint;
  const links = () => o.items();
  const R = (k) => 2 * Math.PI / Math.sqrt(k), Z = (k, c) => c / (2 * Math.sqrt(k));
  const SWELL = [R(541.54208), Z(541.54208, 29.088821)], UNSWELL = [R(304.61742), Z(304.61742, 20.943951)], LIFT = [R(631.654682), Z(631.654682, 50.265482)],
    HANG = [R(157.91367), 1], CATCH = [0.405, 0.85], TRAIL = [0.2618, 0.75], RISE = [0.181, 0.865], FALL = [0.499, 1], SPREAD = [0.53, 0.96], FOLLOW = [0.314, 1], EASE = [0.314, 1.15];
  const S = (v, c) => ({ x: v, v: 0, t: v, r: c[0], z: c[1], cfg(c) { this.r = c[0]; this.z = c[1]; return this; },
    step(h) { const w = 2 * Math.PI / this.r, a = -w * w * (this.x - this.t) - 2 * this.z * w * this.v; this.v += a * h; this.x += this.v * h; },
    still(e) { return Math.abs(this.x - this.t) < e && Math.abs(this.v) < e * 10; } });
  const sc = S(1, SWELL), kx = S(0, FOLLOW), ky = S(0, FOLLOW), X = S(0, CATCH), lift = S(0, LIFT), grow = S(0, LIFT), press = S(0, RISE), spread = S(0, SPREAD),
    m = S(0, [R(157.91367), Z(157.91367, 25.132741)]), fx = S(1, EASE), fy = S(1, EASE), fs = S(0, EASE);
  const all = [sc, kx, ky, X, lift, grow, press, spread, m, fx, fy, fs];
  const PAD = 4; let W = 0, H = 0, pw = 0, ph = 0, n = 0, sel = 0, ready = false, touch = null, start = null, downT = 0, hangUntil = -1, startTab = 0, left = false, raf = 0, last = 0, smV = 0, kicked = 0, prevS = null, s0 = 0, alive = true, block = false;
  const clk = () => performance.now() / 1000;
  function measure() {
    const L = links(); n = L.length; W = inner.offsetWidth; H = inner.offsetHeight; if (!n) return;
    const cell = (W - 2 * PAD) / n; pw = Math.min(W - 2 * PAD, cell + 33 / n); ph = H - 2 * PAD;
    // items sit on the selection capsule's centres, so the current tab is centred in its bubble
    if (n > 1) { const w = (W - 2 * PAD - pw) / (n - 1); inner.parentElement?.style.setProperty('--tsi', Math.max(0, (W - n * w) / 2 - PAD).toFixed(2) + 'px'); L.forEach((a) => a.offsetWidth); }
    L.forEach((a) => { a._c = a.offsetLeft + a.offsetWidth / 2; a._x = a.offsetLeft; a._y = a.offsetTop; a._w = a.offsetWidth; a._h = a.offsetHeight; const ar = a.getBoundingClientRect(); a._k = [...a.children].map((c) => { const r = c.getBoundingClientRect(); return { c, x: r.left - ar.left, y: r.top - ar.top, w: r.width, h: r.height }; }); });
    if (LG.CH && pw > 0) s0 = LG.lensMap(drop, Math.round(pw + 16), Math.round(ph + 16));
  }
  const center = (i) => { const f = PAD + pw / 2, l = W - PAD - pw / 2; return n === 1 ? (f + l) / 2 : f + i * (l - f) / (n - 1); };
  const clampL = (x) => clamp(x, pw / 2, W - pw / 2);
  const nearest = (x) => { let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.abs(center(i) - x); if (d < bd) { bd = d; b = i; } } return b; };
  const psx = () => sc.x * (1 + Math.abs(kx.x)) / (1 + Math.abs(ky.x)), psy = () => sc.x * (1 + Math.abs(ky.x)) / (1 + Math.abs(kx.x));
  const dX = () => 1.075 * kx.x * W, dY = () => 1.075 * ky.x * H;
  function barPt(e) { const r = bar.getBoundingClientRect(), k = r.width / (bar.offsetWidth * psx()) || 1, cx = r.left + r.width / 2 - dX() * k, cy = r.top + r.height / 2 - dY() * k; return { x: W / 2 + (e.clientX - cx) / k, y: H / 2 + (e.clientY - cy) / k }; }
  const plX = (x) => W / 2 + (x - W / 2 - dX()) / psx();
  function run() { if (!raf && alive) { last = clk(); raf = requestAnimationFrame(tick); } }
  const glowAt = (p) => { bg.style.setProperty('--px', p.x.toFixed(1) + 'px'); bg.style.setProperty('--py', p.y.toFixed(1) + 'px'); };
  function step(t, h) {
    const dn = !!touch, since = dn ? t - downT : 1e9, rm = RM.matches;
    // the platter stays put under the finger; only the lens moves (asked for: the bar itself must not swell or stretch)
    sc.cfg(UNSWELL).t = 1;
    let tx = 0, ty = 0;
    if (false) {
      const p = touch, mx = p.x - start.x, my = p.y - start.y, ox = Math.max(-p.x, p.x - W, 0), oy = Math.max(-p.y, p.y - H, 0),
        sx = mx ? Math.sign(mx) : (p.x < W / 2 ? -1 : 1), sy = my ? Math.sign(my) : (p.y < H / 2 ? -1 : 1);
      tx = sx * (2.77e-5 * Math.abs(mx) + 8.2e-5 * ox); ty = sy * (2.77e-5 * Math.abs(my) + 8.2e-5 * oy);
    }
    kx.cfg(dn ? FOLLOW : UNSWELL).t = tx; ky.cfg(dn ? FOLLOW : UNSWELL).t = ty;
    const hanging = !dn && t < hangUntil, lifted = !rm && ((dn && since >= 0.015) || hanging);
    lift.t = lifted ? 1 : (dn ? lift.t : 0); grow.cfg(hanging ? HANG : LIFT).t = lift.t;
    press.cfg(dn ? RISE : FALL).t = dn ? 1 : 0;
    if (dn && nearest(X.x) !== startTab) left = true; spread.t = dn ? (left ? 1 : 0) : 3;
    const mm = clamp(m.x, -0.46, 0.46); m.t = 0; fx.t = 1 + 0.6 * mm; fy.t = mm >= 0 ? 1 - (mm <= 0.3 ? mm : 0.3 + 0.1 * Math.tanh((mm - 0.3) / 0.1)) : 1 + 0.28 * Math.tanh(-mm / 0.28); fs.t = -0.16 * pw * mm;
    for (const s of all) { if (s === X && dn && since < 0.024) continue; s.step(h); }
    const sxp = W / 2 + dX() + (X.x + fs.x - W / 2) * psx();
    if (prevS != null) { const v = (sxp - prevS) / h; smV += (v - smV) * (1 - Math.exp(-h / 0.02)); if (!rm) m.v += 0.0173 * (smV - kicked); kicked = smV; } prevS = sxp;
  }
  function tick() {
    if (!alive) return; const t = clk(); const dt = Math.min(0.05, Math.max(0, t - last)) * (window.__ts || 1); last = t;
    const k = Math.max(1, Math.ceil(dt / 0.004)), h = dt / k; for (let i = 0; i < k; i++) step(t, h); render();
    const busy = touch || t < hangUntil || all.some((s) => !s.still(s === X || s === fs ? 0.05 : 0.0005));
    if (busy) raf = requestAnimationFrame(tick); else { raf = 0; prevS = null; smV = kicked = 0; bar.style.removeProperty('scale'); bar.style.removeProperty('translate'); bg.style.removeProperty('--glow'); drop.style.opacity = '0'; }
  }
  function render() {
    if (!W || !n) return; const g = Math.max(grow.x, -0.25), lf = clamp(lift.x, 0, 1), fade = clamp(4 * lf, 0, 1), sx = psx(), sy = psy();
    if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4 || Math.abs(kx.x) > 1e-6 || Math.abs(ky.x) > 1e-6) { bar.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`; bar.style.translate = `${dX().toFixed(2)}px ${dY().toFixed(2)}px`; }
    else { bar.style.removeProperty('scale'); bar.style.removeProperty('translate'); }
    const w = (pw + 16 * g) * fx.x, h = (ph + 16 * g) * fy.x, cx = X.x + fs.x, cy = H / 2, tr = `translate(${(cx - w / 2).toFixed(2)}px,${(cy - h / 2).toFixed(2)}px)`;
    for (const el of [pill, drop]) { el.style.width = w.toFixed(2) + 'px'; el.style.height = h.toFixed(2) + 'px'; el.style.transform = tr; }
    pill.style.setProperty('--lift', lf.toFixed(3));
    // the tint lives only under the glass: the blue copy of the tabs is clipped to the lens every frame
    if (tint) tint.style.setProperty('--lf', lf.toFixed(3));
    if (tint) tint.style.clipPath = `inset(${(cy - h / 2).toFixed(2)}px ${(W - cx - w / 2).toFixed(2)}px ${(H - cy - h / 2).toFixed(2)}px ${(cx - w / 2).toFixed(2)}px round ${(Math.min(w, h) / 2).toFixed(2)}px)`;
    drop.style.opacity = fade.toFixed(3);
    if (LG.CH && drop._lgf) { const F = drop._lgf; F.fi.setAttribute('width', w.toFixed(1)); F.fi.setAttribute('height', h.toFixed(1)); F.dm.setAttribute('scale', (s0 * lf).toFixed(2)); }
    
    let best = null, bd = 1e9; const L = links();
    for (const a of L) {
      const d = Math.abs(a._c - cx); if (d < bd) { bd = d; best = a; }
      if (a._s) { a.style.removeProperty('scale'); a._s = 0; }
    }
    for (const a of L) a.classList.toggle('hov', lf > 0.3 && a === best && !a.classList.contains('on'));
    // the lens covers the normal tabs (UIKit's DestOutView): each is clipped to everything but the lens, so only the
    // selected-style copy, grown 16% with the lift, shows through it
    // (the tabs' contents are clipped, not the tabs: a clip would also stop the tab under the lens from taking touches)
    if (tint) { const r = Math.min(w, h) / 2, f = (v) => v.toFixed(2);
      for (const a of L) { if (!a._k) continue; for (const k of a._k) { const lx = cx - w / 2 - a._x - k.x, ly = cy - h / 2 - a._y - k.y, c = k.c;
        if (lx >= k.w || lx + w <= 0 || ly >= k.h || ly + h <= 0) { if (c._cp) { c.style.removeProperty('clip-path'); c._cp = 0; } continue; }
        c.style.clipPath = `path(evenodd,"M-60 -60H${f(k.w + 60)}V${f(k.h + 60)}H-60Z M${f(lx + r)} ${f(ly)}H${f(lx + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(lx + w)} ${f(ly + r)}V${f(ly + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(lx + w - r)} ${f(ly + h)}H${f(lx + r)}A${f(r)} ${f(r)} 0 0 1 ${f(lx)} ${f(ly + h - r)}V${f(ly + r)}A${f(r)} ${f(r)} 0 0 1 ${f(lx + r)} ${f(ly)}Z")`; c._cp = 1; } } }
  }
  function select(i, anim) {
    if (i < 0) return; if (!ready || !anim || RM.matches) { measure(); sel = i; X.x = X.t = center(i); X.v = 0; ready = true; pill.classList.add('show'); render(); return; }
    if (i === sel || touch) return; sel = i; X.cfg(CATCH).t = center(i); run();
  }
  const onDown = (e) => {
    if (!ready || e.button > 0 || !e.target.closest(o.itemSel)) return; measure(); const p = barPt(e); touch = p; start = p; downT = clk(); hangUntil = -1; left = false; spread.x = spread.v = 0;
    startTab = nearest(clampL(plX(p.x))); glowAt(p); X.cfg(CATCH).t = clampL(plX(p.x)); try { bar.setPointerCapture(e.pointerId); } catch {} touch.id = e.pointerId; run();
  };
  const onMove = (e) => { if (!touch || e.pointerId !== touch.id) return; const p = barPt(e); p.id = touch.id; touch = p; X.cfg(TRAIL).t = clampL(plX(p.x)); glowAt(p); run(); };
  const onUp = (e) => {
    if (!touch || e.pointerId !== touch.id) return; const held = clk() - downT, cancel = e.type !== 'pointerup', s = cancel ? sel : nearest(clampL(plX(touch.x))); touch = null;
    hangUntil = held < 0.22 ? clk() + 0.22 : clk(); X.cfg(CATCH).t = center(s); run(); block = true; setTimeout(() => { block = false; }, 90);
    if (!cancel) { if (s !== sel) { haptic(); sel = s; o.onPick(s, false); } else o.onPick(s, true); }
  };
  const onClick = (e) => { if (block && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } };
  bar.addEventListener('pointerdown', onDown); bar.addEventListener('pointermove', onMove); bar.addEventListener('pointerup', onUp); bar.addEventListener('pointercancel', onUp);
  bar.addEventListener('click', onClick, true);
  const onResize = () => { if (ready) { measure(); X.x = X.t = center(sel); render(); } };
  addEventListener('resize', onResize);
  return { select, measure: onResize, destroy() { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', onResize); bar.removeEventListener('pointerdown', onDown); bar.removeEventListener('pointermove', onMove); bar.removeEventListener('pointerup', onUp); bar.removeEventListener('pointercancel', onUp); bar.removeEventListener('click', onClick, true); } };
}

/* ---------- segmented controls (UISegmentedControl, measured): a touch on another segment never lifts — on release it is
   selected and the selection slides there (235/26); pressing the selection lifts it into the lens (12/8 pt bigger,
   612/49), which follows the finger 1:1 inside the track and snaps to the segment under it ---------- */
export function LensCtl(root, o) {
  const S = (v, c) => ({ x: v, v: 0, t: v, r: c[0], z: c[1], cfg(c) { this.r = c[0]; this.z = c[1]; return this; },
    step(h) { const w = 6.2831853 / this.r, a = -w * w * (this.x - this.t) - 2 * this.z * w * this.v; this.v += a * h; this.x += this.v * h; }, still(e) { return Math.abs(this.x - this.t) < e && Math.abs(this.v) < e * 10; } });
  const SLIDE = [0.41, 0.848], LIFT = [0.254, 0.99], EASE = [0.314, 1.15];
  const X = S(0, SLIDE), Wd = S(0, SLIDE), U = S(0, LIFT), m = S(0, [0.5, 1]), fx = S(1, EASE), fy = S(1, EASE), fs = S(0, EASE), all = [X, Wd, U, m, fx, fy, fs];
  const th = o.thumb, dp = o.drop, OX = o.ox ?? 12, OY = o.oy ?? 8;
  let G = [], sel = -1, ready = false, drag = null, raf = 0, last = 0, smV = 0, kicked = 0, prevX = null, s0 = 0, blockClick = false, alive = true;
  function measure() {
    G = o.items().map((el) => ({ el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, c: el.offsetLeft + el.offsetWidth / 2, off: el.disabled }));
    if (dp && LG.CH && G.length) { const g = G[0]; s0 = LG.lensMap(dp, Math.round(g.w + 2 * OX), Math.round(g.h + 2 * OY)); }
  }
  const nearest = (x) => { let b = 0, bd = 1e9; G.forEach((g, i) => { if (g.off) return; const d = Math.abs(g.c - x); if (d < bd) { bd = d; b = i; } }); return b; };
  const local = (e) => { const r = root.getBoundingClientRect(), k = r.width / root.offsetWidth || 1; return (e.clientX - r.left) / k; };
  function run() { if (!raf && alive) { last = performance.now() / 1000; raf = requestAnimationFrame(tick); } }
  function tick() {
    if (!alive) return; const t = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, t - last)) * (window.__ts || 1); last = t; const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const mm = clamp(m.x, -0.46, 0.46); m.t = 0; fx.t = 1 + 0.6 * mm; fy.t = mm >= 0 ? 1 - (mm <= 0.3 ? mm : 0.3 + 0.1 * Math.tanh((mm - 0.3) / 0.1)) : 1 + 0.28 * Math.tanh(-mm / 0.28); fs.t = -0.08 * Wd.x * mm;
      for (const s of all) { if (s === X && drag && drag.lifted) continue; s.step(h); }
      const sx = X.x + fs.x; if (prevX != null) { const v = (sx - prevX) / h; smV += (v - smV) * (1 - Math.exp(-h / 0.02)); if (!RM.matches) m.v += 0.0173 * (smV - kicked); kicked = smV; } prevX = sx;
    }
    render(); if (drag || all.some((s) => !s.still(s === X || s === Wd || s === fs ? 0.05 : 0.0005))) raf = requestAnimationFrame(tick); else { raf = 0; prevX = null; smV = kicked = 0; if (dp) dp.style.opacity = '0'; }
  }
  function render() {
    if (!G.length) return; const g = G[Math.max(0, sel)], lf = clamp(U.x, 0, 1), cx = X.x + fs.x, w = Wd.x, h = g.h, top = g.y;
    th.style.width = w.toFixed(2) + 'px'; th.style.height = h + 'px'; th.style.top = top + 'px'; th.style.left = '0'; th.style.transform = `translateX(${(cx - w / 2).toFixed(2)}px)`; th.style.setProperty('--lift', lf.toFixed(3));
    if (dp) {
      const w2 = (w + 2 * OX * lf) * fx.x, h2 = (h + 2 * OY * lf) * fy.x; dp.style.width = w2.toFixed(2) + 'px'; dp.style.height = h2.toFixed(2) + 'px';
      dp.style.transform = `translate(${(cx - w2 / 2).toFixed(2)}px,${(top + h / 2 - h2 / 2).toFixed(2)}px)`; dp.style.opacity = clamp((lf - 0.08) * 3.4, 0, 1).toFixed(3);
      if (dp._lgf) { dp._lgf.fi.setAttribute('width', w2.toFixed(1)); dp._lgf.fi.setAttribute('height', h2.toFixed(1)); dp._lgf.dm.setAttribute('scale', (s0 * lf).toFixed(2)); }
    }
    const under = lf > 0.3 ? G[nearest(cx)].el : null; G.forEach((q) => q.el.classList.toggle('hov', q.el === under && q.el !== G[sel]?.el));
  }
  function place(anim) {
    const i = o.selected(); if (i < 0 || !root.isConnected || !root.offsetParent) return; measure(); const g = G[i]; if (!g) return;
    if (!ready || !anim || RM.matches || sel < 0) { sel = i; X.x = X.t = g.c; X.v = 0; Wd.x = Wd.t = g.w; Wd.v = 0; U.x = U.t = 0; ready = true; th.classList.add('show'); render(); return; }
    if (drag && drag.lifted) return; sel = i; X.cfg(SLIDE).t = g.c; Wd.cfg(SLIDE).t = g.w; run();
  }
  const onDown = (e) => {
    if (e.button > 0 || !ready) return; const it = e.target.closest(o.itemSel); if (!it || !root.contains(it)) return; measure();
    const i = G.findIndex((g) => g.el === it); if (i < 0 || G[i].off) return; const onSel = i === sel && !RM.matches;
    drag = { id: e.pointerId, i, x0: e.clientX, lifted: onSel }; if (onSel) { U.cfg(LIFT).t = 1; run(); }
    try { root.setPointerCapture(e.pointerId); } catch {}
  };
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id || !drag.lifted) return; const lo = G[0].c, hi = G[G.length - 1].c; let x = local(e);
    if (x < lo) x = lo - 5 * Math.tanh((lo - x) / 22); else if (x > hi) x = hi + 5 * Math.tanh((x - hi) / 22);
    X.x = X.t = x; X.v = 0; Wd.cfg(SLIDE).t = G[nearest(x)].w; run();
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; blockClick = true; setTimeout(() => { blockClick = false; }, 80);
    let i; if (d.lifted) i = nearest(X.x); else { const el = document.elementFromPoint(e.clientX, e.clientY), it = el && el.closest ? el.closest(o.itemSel) : null; i = it && root.contains(it) ? G.findIndex((g) => g.el === it) : -1; }
    U.cfg(LIFT).t = 0;
    if (e.type !== 'pointerup' || i < 0 || G[i].off) { X.cfg(SLIDE).t = G[sel].c; Wd.cfg(SLIDE).t = G[sel].w; run(); return; }
    X.cfg(SLIDE).t = G[i].c; Wd.cfg(SLIDE).t = G[i].w; run();
    if (i !== sel) { haptic(); sel = i; o.select(i, G[i].el); } else o.reselect && o.reselect(i);
  };
  const onClick = (e) => { if (blockClick && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } };
  root.addEventListener('pointerdown', onDown); root.addEventListener('pointermove', onMove); root.addEventListener('pointerup', onUp); root.addEventListener('pointercancel', onUp);
  const onTM = (e) => { if (drag && drag.lifted && e.cancelable) e.preventDefault(); };
  root.addEventListener('touchmove', onTM, { passive: false });
  root.addEventListener('click', onClick, true); root.addEventListener('dragstart', (e) => e.preventDefault());
  const onResize = () => { if (ready) place(false); }; addEventListener('resize', onResize);
  return { place, measure, destroy() { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', onResize); root.removeEventListener('pointerdown', onDown); root.removeEventListener('pointermove', onMove); root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', onUp); root.removeEventListener('click', onClick, true); root.removeEventListener('touchmove', onTM); } };
}

/* ---------- menus grow out of their source (UIKit pull-down, measured): one progress spring (open omega 18.1 zeta 0.75,
   close 12.85 / 0.80) from a circle half the source's height across to the menu; size a little ahead of the progress;
   the vertical centre sags past its place on its own kicked spring; the source shrinks to 0.25 and melts in ---------- */
export function pressReset(el) { const o = el && el._pz; if (!o) return; if (pressEl === el) { pressEl = null; el.classList.remove('pressed'); LG.press(el, false); } [o.s, o.x, o.y, o.ex, o.ey, o.g, o.sp].forEach((s) => s.set(s === o.s ? 1 : 0)); }
/* ---------- shared-element pop: the control itself becomes the popup ----------
   The box starts as the control: its rect, its corner radius, its fill (composited over what sits behind it, so the colour
   is exact) and a live copy of its contents in place. One progress spring (open omega 18.1 zeta 0.8, close 12.85 / 0.9)
   carries it to the popup's rect, size a touch ahead of the progress, the vertical centre on its own kicked spring; the
   copy blurs away in the first third while the rows arrive, and on close the same path runs backwards and lands on the
   control pixel for pixel before the control is shown again. o.hide: the popup covers the control (menus), so the control
   is hidden while it is open; otherwise the control stays where it is and the box only leaves from it. o.edge: grow out of
   the control's bottom edge instead (a suggestions list under a field you are typing in). */
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function parseRGBA(s) { const m = s && s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
function effectiveFill(el) {
  // the control's own fill laid over the first opaque colour behind it
  let c = parseRGBA(getComputedStyle(el).backgroundColor) || [0, 0, 0, 0], under = null;
  for (let a = el.parentElement; a && !under; a = a.parentElement) { const b = parseRGBA(getComputedStyle(a).backgroundColor); if (b && b[3] > 0.6) under = b; }
  if (!under) under = document.documentElement.dataset.theme === 'dark' ? [0, 0, 0, 1] : [242, 242, 247, 1];
  if (c[3] <= 0.02) return null;
  const k = c[3], mix = (i) => Math.round(c[i] * k + under[i] * (1 - k));
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
}
function ghostOf(el, r) {
  // a snapshot of the control's contents: every piece copied at the exact place and in the exact type it has now
  const g = document.createElement('div'), K = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'color', 'textAlign', 'whiteSpace', 'textOverflow', 'display', 'alignItems', 'justifyContent', 'gap', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'opacity', 'fontVariantNumeric'];
  g.className = 'mm-ghost'; g.setAttribute('aria-hidden', 'true'); g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
  const put = (n, b, cs) => { K.forEach((k) => { n.style[k] = cs[k]; }); Object.assign(n.style, { position: 'absolute', margin: '0', textOverflow: 'clip', left: (b.left - r.left).toFixed(1) + 'px', top: (b.top - r.top).toFixed(1) + 'px', width: (b.width + 3).toFixed(1) + 'px', height: b.height.toFixed(1) + 'px', overflow: 'hidden', boxSizing: 'border-box' }); g.appendChild(n); };
  if (el.matches('input,textarea')) { const cs = getComputedStyle(el), s = document.createElement('span'); s.textContent = el.value || el.placeholder || ''; put(s, r, cs); s.style.color = el.value ? cs.color : 'var(--label3,#8e8e93)'; return g; }
  el.childNodes.forEach((c) => {
    if (c.nodeType === 3) { if (!c.textContent.trim()) return; const rg = document.createRange(); rg.selectNodeContents(c); const b = rg.getBoundingClientRect(); if (!b.width) return; const s = document.createElement('span'); s.textContent = c.textContent; put(s, b, getComputedStyle(el)); s.style.padding = '0'; s.style.display = 'block'; return; }
    if (c.nodeType !== 1) return; const b = c.getBoundingClientRect(); if (!b.width || !b.height) return;
    const n = c.cloneNode(true); n.removeAttribute('id'); n.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); n.classList.remove('lgx', 'lgs');
    put(n, b, getComputedStyle(c));
  });
  return g;
}
export function menuMorph(menu, inner, src, fin, srcEl, o) {
  o = o || {};
  const sr = srcEl && srcEl.isConnected ? srcEl.getBoundingClientRect() : null;
  if (srcEl) pressReset(srcEl);
  let w0, h0, r0, sx, sy, shared = !!sr && !o.edge;
  if (sr && o.edge) { w0 = sr.width; h0 = 6; r0 = 3; sx = sr.left + sr.width / 2; sy = sr.bottom + 3; }
  else if (sr) { const rr = parseFloat(getComputedStyle(srcEl).borderTopLeftRadius) || 0; w0 = sr.width; h0 = sr.height; r0 = Math.min(rr, h0 / 2, w0 / 2); sx = sr.left + w0 / 2; sy = sr.top + h0 / 2; }
  else { src = src || { x: fin.x + fin.w / 2, y: fin.y + 12 }; w0 = src.w || 24; h0 = src.h || 24; r0 = Math.min(w0, h0) / 2; sx = src.x; sy = src.y; }
  const skin = menu.querySelector(':scope > .mm-skin'), gh = menu.querySelector(':scope > .mm-ghost-slot');
  let ghost = null, fill = null;
  if (shared) {
    fill = effectiveFill(srcEl);
    if (skin) skin.style.background = fill || 'transparent';
    if (gh) { ghost = ghostOf(srcEl, sr); gh.replaceChildren(ghost); }
    if (o.hide) srcEl.style.opacity = '0';
  }
  menu.classList.add('mm');
  let closing = false, F = { ...fin }, mx = F.x + F.w / 2, my = F.y + F.h / 2;
  const dir = Math.sign(my - sy || 1);
  const P = Spring(0, () => draw(), 0.0008), Y = Spring(sy, () => draw(), 0.05);
  function draw() {
    const p = P.x, q = p + 0.28 * p * (1 - p), w = Math.max(w0 * 0.7, w0 + (F.w - w0) * q), h = Math.max(h0 * 0.7, h0 + (F.h - h0) * q);
    const cx = sx + (mx - sx) * Math.min(1.06, p), cy = Y.x, L = cx - w / 2, T = cy - h / 2;
    menu.style.width = w.toFixed(1) + 'px'; menu.style.height = h.toFixed(1) + 'px'; menu.style.transform = `translate(${L.toFixed(1)}px,${T.toFixed(1)}px)`;
    menu.style.borderRadius = Math.min(h / 2, w / 2, r0 + (F.r - r0) * clamp(q, 0, 1)).toFixed(1) + 'px';
    menu.style.opacity = shared ? '1' : clamp(p * 5, 0, 1).toFixed(3);
    menu.style.setProperty('--mmp', clamp(p, 0, 1).toFixed(3));
    if (o.edge) inner.style.transform = `translate(${(F.x - L).toFixed(1)}px,${(F.y - T).toFixed(1)}px)`;
    else {
      /* the content rides inside the growing glass at the glass's own scale, pinned to the corner nearest the button,
         so it is never seen cut off mid-word while the shape opens */
      const sc = clamp(Math.min(w / F.w, h / F.h), 0.25, 1), fx = clamp((sx - F.x) / F.w, 0, 1), fy = clamp((sy - F.y) / F.h, 0, 1);
      inner.style.transform = `translate(${(fx * (w - F.w * sc)).toFixed(1)}px,${(fy * (h - F.h * sc)).toFixed(1)}px) scale(${sc.toFixed(4)})`;
    }
    if (closing && o.edge) { const k = ss(0.4, 0.95, p); inner.style.opacity = k.toFixed(3); inner.style.filter = k < 0.99 ? `blur(${(7 * (1 - k)).toFixed(2)}px)` : ''; }
    if (shared) {
      if (skin) skin.style.opacity = (1 - ss(0.05, 0.55, p)).toFixed(3);
      if (ghost) { const g = ss(0, 0.32, p); ghost.style.transform = `translate(${(sr.left - L).toFixed(1)}px,${(sr.top - T).toFixed(1)}px)`; ghost.style.opacity = (1 - g).toFixed(3); ghost.style.filter = g > 0.01 ? `blur(${(5 * g).toFixed(2)}px)` : ''; }
    }
  }
  draw();
  const restore = () => { if (srcEl && o.hide) srcEl.style.removeProperty('opacity'); };
  return {
    /* open() again while it is closing picks the motion up where it is: same springs, current velocity kept */
    open(resume) { const wasClosing = closing; closing = false; inner.style.opacity = ''; inner.style.filter = ''; LG.morph(menu); P.to(1, { response: 0.4, damping: 0.8, onRest: () => LG.settle(menu) }); Y.to(my, resume || wasClosing ? { response: 0.4, damping: 0.8 } : { response: 0.4, damping: 0.72, velocity: 2.5 * (F.h - h0) * dir }); },
    get closing() { return closing; },
    retarget(f) { F = { ...f }; mx = F.x + F.w / 2; my = F.y + F.h / 2; if (P.on || Y.on) Y.to(my, { response: W2 / 18, damping: 0.8 }); else { Y.set(my); draw(); } },
    close(done) {
      closing = true; LG.morph(menu); const end = () => { restore(); done && done(); };
      if (RM.matches) { P.set(0); end(); return; }
      P.to(0, { response: 0.38, damping: 0.94, onRest: end }); Y.to(sy, { response: 0.36, damping: 0.92, velocity: 120 * dir });
    },
    restore,
  };
}

/* ---------- alerts (UIKit, measured): opacity 0 -> 1 and scale 1.2 -> 1 on one critically damped spring (omega 22.9);
   dismissed by opacity alone ---------- */
export function alertMotion(box) {
  let closing = false;
  const A = Spring(0, (p) => { box.style.opacity = clamp(p, 0, 1).toFixed(3); if (!closing) box.style.transform = `scale(${(1.2 - 0.2 * p).toFixed(4)})`; }, 0.0008);
  return { open() { closing = false; A.set(0); A.to(1, { response: W2 / 22.9, damping: 1 }); }, close(done) { closing = true; A.to(0, { response: W2 / 22.9, damping: 1, onRest: done }); } };
}

/* ---------- list rows: UITableView highlight — after a short beat on touch (so a scroll never flashes a row), at once
   with a mouse; held through the tap and faded out as the next page arrives ---------- */
function initRows() {
  const ROW = '.lr.click,button.lr'; let el = null, t = 0, x = 0, y = 0;
  const off = (fade) => { clearTimeout(t); const r = el; el = null; if (!r) return; if (fade) { r.classList.add('prs'); setTimeout(() => r.classList.remove('prs'), 160); } else r.classList.remove('prs'); };
  document.addEventListener('pointerdown', (e) => {
    const r = e.target.closest(ROW); if (!r || e.button > 0 || r.disabled) return;
    if (e.target !== r && e.target.closest('button,a,input,textarea,[role=switch],[role=checkbox]') && e.target.closest('button,a,input,textarea,[role=switch],[role=checkbox]') !== r) return;
    off(false); el = r; x = e.clientX; y = e.clientY; t = setTimeout(() => r.classList.add('prs'), e.pointerType === 'touch' ? 80 : 0);
  }, { passive: true, capture: true });
  addEventListener('pointermove', (e) => { if (el && Math.hypot(e.clientX - x, e.clientY - y) > 9) off(false); }, { passive: true });
  addEventListener('pointerup', () => off(true), { passive: true });
  addEventListener('pointercancel', () => off(false), { passive: true });
  addEventListener('scroll', () => { if (el) off(false); }, { passive: true, capture: true });
}
/* ---------- living surfaces (same as the Groundline site): cards and photo thumbnails on springs — a pointer makes them
   lean toward it (up to 4 degrees) and lift 3 pt with a soft shadow, the icon inside floats toward you, a photo drifts
   the other way; a press sinks them to 0.965 and letting go springs them back past 1. Nothing glows. ---------- */
const LIVE = '.qa,button.stat,button.card,a.card,.card.click,.thumb';
function lv(el) {
  if (el._lv) return el._lv; const o = {}, im = el.classList.contains('thumb') ? el.querySelector('img') : null, ic = el.querySelector('.ico,:scope>svg');
  const out = () => {
    const s = o.s.x, rx = o.rx.x, ry = o.ry.x, ty = o.ty.x, l = Math.max(0, o.l.x);
    if (!o.s.on && !o.rx.on && !o.ry.on && !o.ty.on && !o.l.on && Math.abs(s - 1) < 0.0005 && Math.abs(rx) < 0.01 && Math.abs(ry) < 0.01 && Math.abs(ty) < 0.01 && l < 0.002) {
      el.style.removeProperty('transform'); el.style.removeProperty('--lift'); el.classList.remove('lv'); if (im) { im.style.removeProperty('translate'); im.style.removeProperty('scale'); } if (ic) ic.style.removeProperty('translate'); return;
    }
    el.classList.add('lv');
    el.style.transform = `perspective(900px) translateY(${ty.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${s.toFixed(4)})`;
    el.style.setProperty('--lift', l.toFixed(3));
    if (im) { im.style.translate = `${(-ry * 1.6).toFixed(2)}px ${(rx * 1.6).toFixed(2)}px`; im.style.scale = (1 + 0.07 * l).toFixed(4); }
    if (ic) ic.style.translate = `${(ry * 0.7).toFixed(2)}px ${(-rx * 0.7 - 2 * l).toFixed(2)}px`;
  };
  o.s = Spring(1, out, 0.0004); o.rx = Spring(0, out, 0.01); o.ry = Spring(0, out, 0.01); o.ty = Spring(0, out, 0.02); o.l = Spring(0, out, 0.002);
  return (el._lv = o);
}
function initLive() {
  if (RM.matches) return; let hov = null, held = null;
  const rest = (el, soft) => { const o = lv(el), c = { response: soft ? 0.65 : 0.5, damping: soft ? 0.82 : 0.7 }; o.rx.to(0, c); o.ry.to(0, c); o.ty.to(0, c); o.l.to(0, { response: 0.5, damping: 1 }); o.s.to(1, c); };
  const ok = (el) => el && !el.disabled && !el.closest('.sheet,.menu,.floating');
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return; let el = e.target.closest(LIVE); if (!ok(el)) el = null; if (el === hov) return;
    if (hov && hov !== held) rest(hov, true); hov = el; if (!el) return;
    const o = lv(el); o.ty.to(-3, { response: 0.5, damping: 0.68 }); o.l.to(1, { response: 0.45, damping: 0.9 }); o.s.to(1.012, { response: 0.5, damping: 0.68 });
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !hov) return; const r = hov.getBoundingClientRect(), o = lv(hov), k = Math.min(4, 900 / Math.max(r.width, 1));
    const nx = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1), ny = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1);
    o.ry.to(nx * k, { response: 0.32, damping: 0.9 }); o.rx.to(-ny * k * 0.8, { response: 0.32, damping: 0.9 });
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (hov) { rest(hov, true); hov = null; } });
  document.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return; const el = e.target.closest(LIVE); if (!ok(el)) return; held = el; const o = lv(el);
    o.s.to(0.965, { response: 0.22, damping: 0.9 }); o.ty.to(0, { response: 0.25, damping: 0.9 }); o.l.to(0.25, { response: 0.25, damping: 1 });
  }, { passive: true, capture: true });
  const up = () => {
    const el = held; if (!el) return; held = null; const o = lv(el);
    if (el === hov && el.isConnected) { o.s.to(1.012, { response: 0.42, damping: 0.55 }); o.ty.to(-3, { response: 0.42, damping: 0.6 }); o.l.to(1, { response: 0.4, damping: 1 }); }
    else { o.s.to(1, { response: 0.42, damping: 0.55 }); o.rx.to(0, { response: 0.5, damping: 0.7 }); o.ry.to(0, { response: 0.5, damping: 0.7 }); o.ty.to(0, { response: 0.5, damping: 0.7 }); o.l.to(0, { response: 0.5, damping: 1 }); }
  };
  addEventListener('pointerup', up, { passive: true }); addEventListener('pointercancel', up, { passive: true });
  addEventListener('scroll', () => { if (held) { const el = held; held = null; rest(el, false); } }, { passive: true, capture: true });
}
export function initLiquid() { initPress(); initRows(); initLive(); setTimeout(() => LG.scan(), 50); }

/* ---------- sheets (iOS 26): a sheet opened from a button in a bar (or a small button on the page) grows out of that
   button as one shape and shrinks back into it when it is dismissed; any other sheet rises from the bottom edge.
   One spring drives every frame — the shape, its corner radius, the dim behind it, the content fading up inside — so
   dismissing it halfway through simply turns the same motion round, with no jump. ---------- */
let lastPress = null;
if (typeof addEventListener !== 'undefined') {
  const rec = (e) => { const b = e.target && e.target.closest ? e.target.closest('button,a,[role=button]') : null; if (b) lastPress = { el: b, t: performance.now() }; };
  addEventListener('pointerdown', rec, { capture: true, passive: true }); addEventListener('click', rec, { capture: true, passive: true });
}
function sheetSource() {
  const lp = lastPress; if (!lp || performance.now() - lp.t > 1200) return null;
  const el = lp.el; if (!el.isConnected || el.closest('.overlay,.menu-layer,.floating')) return null;
  const r = el.getBoundingClientRect(); if (!r.width || r.width > 280 || r.height > 140 || r.bottom < 0 || r.top > innerHeight) return null;
  if (getComputedStyle(el).visibility === 'hidden') return null;
  return el;
}
const HID = new WeakMap();
const hideSrc = (el, d) => { const n = Math.max(0, (HID.get(el) || 0) + d); HID.set(el, n); if (n) el.style.opacity = '0'; else el.style.removeProperty('opacity'); };
const visibleSrc = (el) => { if (!el || !el.isConnected) return null; const r = el.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null; let a = el; while (a && a !== document.body) { const cs = getComputedStyle(a); if (cs.visibility === 'hidden' || cs.display === 'none') return null; a = a.parentElement; } return r; };
export function sheetMotion(sheet, dim, ov) {
  const src = sheetSource(), phone = innerWidth < 768;
  sheet.style.transform = 'none'; sheet.style.clipPath = '';
  let F = sheet.getBoundingClientRect(), rF = parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0;
  let S = null, rS = 0, ghost = null, hidden = false, mode = 'slide';
  const pick = (el) => {
    const r = visibleSrc(el); if (!r) return false;
    S = r; rS = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || r.height / 2, r.height / 2, r.width / 2);
    return true;
  };
  if (src && pick(src)) { mode = 'morph'; pressReset(src); ghost = ghostOf(src, S); ghost.classList.add('sh-ghost'); ghost.style.left = S.left + 'px'; ghost.style.top = S.top + 'px'; document.body.appendChild(ghost); hideSrc(src, 1); hidden = true; }
  else if (!phone) mode = 'pop';
  const parts = () => sheet.querySelectorAll(':scope>*');
  let closing = false;
  const P = Spring(0, () => draw(), 0.0006);
  const measure = () => { const o = ov.getBoundingClientRect(); F = { left: o.left + sheet.offsetLeft, top: o.top + sheet.offsetTop, width: sheet.offsetWidth, height: sheet.offsetHeight }; };
  function draw() {
    const p = P.x, c = clamp(p, 0, 1);
    if (mode !== 'slide') measure();
    dim.style.opacity = c.toFixed(3);
    if (mode === 'slide') { const y = (1 - p) * (F.height + 40); sheet.style.transform = Math.abs(y) < 0.3 ? '' : `translate3d(0,${y.toFixed(1)}px,0)`; return; }
    if (mode === 'pop') { sheet.style.transform = c > 0.999 ? '' : `scale(${(0.94 + 0.06 * p).toFixed(4)})`; sheet.style.opacity = c > 0.999 ? '' : ss(0, 0.6, p).toFixed(3); return; }
    const q = p, w = S.width + (F.width - S.width) * q, h = S.height + (F.height - S.height) * q, x = S.left + (F.left - S.left) * q, y = S.top + (F.top - S.top) * q;
    if (c > 0.9995 && !closing) { sheet.style.transform = ''; sheet.style.clipPath = ''; sheet.style.removeProperty('--shp'); if (ghost) ghost.style.opacity = '0'; return; }
    const s = Math.max(0.02, w / F.width), hl = h / s, r = (rS + (rF - rS) * c) / s;
    sheet.style.transformOrigin = '0 0';
    sheet.style.transform = `translate3d(${(x - F.left).toFixed(2)}px,${(y - F.top).toFixed(2)}px,0) scale(${s.toFixed(4)})`;
    sheet.style.clipPath = `inset(0 0 ${Math.max(0, F.height - hl).toFixed(1)}px 0 round ${r.toFixed(1)}px)`;
    sheet.style.setProperty('--shp', ss(0.12, 0.5, p).toFixed(3));
    if (ghost) { const g = ss(0, 0.3, p); ghost.style.opacity = (1 - g).toFixed(3); ghost.style.filter = g > 0.01 ? `blur(${(4 * g).toFixed(2)}px)` : ''; }
  }
  const cleanup = () => { if (ghost) { ghost.remove(); ghost = null; } if (hidden && src) { hideSrc(src, -1); hidden = false; } };
  ov.dataset.jsm = mode;
  draw();
  return {
    open() { closing = false; P.to(1, mode === 'morph' ? { response: 0.5, damping: 0.86 } : mode === 'pop' ? { response: 0.4, damping: 0.9 } : { response: W2 / 12.9, damping: 0.94 }); },
    close(done) {
      closing = true;
      if (mode === 'morph') { const r = src && visibleSrc(src); if (r) { S = r; } else { mode = 'slide'; ov.dataset.jsm = mode; sheet.style.clipPath = ''; sheet.style.removeProperty('--shp'); if (ghost) ghost.style.opacity = '0'; } }
      measure(); draw();
      const end = () => { cleanup(); done && done(); };
      if (RM.matches) { P.set(0); end(); return; }
      P.to(0, mode === 'morph' ? { response: 0.42, damping: 0.92, onRest: end } : mode === 'pop' ? { response: 0.3, damping: 1, onRest: end } : { response: 0.42, damping: 1, onRest: end });
    },
    cleanup,
    get closing() { return closing; },
  };
}
