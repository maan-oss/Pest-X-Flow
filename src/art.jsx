import { h } from 'preact';
import { Icon } from './icons.jsx';
import { useEffect, useRef, useState } from 'preact/hooks';

// Spot artwork for empty pages: a small scene in the app's own materials (cards, tints, the accent), so every empty
// page shows what will live there. Pure markup and CSS: it follows light/dark and the chosen accent.
const SCENE = { wrench: 'list', checkCircle: 'list', form: 'form', people: 'people', person: 'people', calendar: 'cal', chart: 'bars', receipt: 'doc', quote: 'doc', doc: 'doc', cart: 'doc', columns: 'kanban', pin: 'map', bell: 'stack', send: 'stack', folder: 'folder', camera: 'photo', clock: 'stack', lock: 'lock', trash: 'stack', warn: 'stack', inbox: 'stack', search: 'search' };
const L = (w, c = '') => <i class={`al ${c}`} style={`width:${w}%`} />;
function body(scene) {
  switch (scene) {
    case 'list': return <>{[78, 62, 70].map((w, i) => <div class="ar"><span class={`ack ${i === 0 ? 'on' : ''}`}>{i === 0 && <Icon name="check" size={10} sw={3.4} />}</span>{L(w, i === 0 ? 'dim' : '')}</div>)}</>;
    case 'form': return <><div class="afld">{L(40, 'sm')}<i class="abox" /></div><div class="afld">{L(30, 'sm')}<i class="abox" /></div><div class="ar">{L(46, 'acc')}</div></>;
    case 'people': return <>{[0, 1, 2].map((i) => <div class="ar"><span class={`aav a${i}`} />{L([64, 52, 58][i])}</div>)}</>;
    case 'cal': return <><div class="ahead">{L(42, 'sm')}</div><div class="agrid">{Array.from({ length: 21 }).map((_, i) => <i class={i === 9 ? 'on' : i === 16 || i === 4 ? 'mk' : ''} />)}</div></>;
    case 'bars': return <div class="abars">{[38, 62, 48, 84, 66].map((v, i) => <i style={`height:${v}%;animation-delay:${i * 70}ms`} class={i === 3 ? 'on' : ''} />)}</div>;
    case 'doc': return <><div class="adoch"><i class="alogo" />{L(30, 'sm')}</div>{L(80)}{L(64)}{L(72)}<div class="atot">{L(28, 'sm')}<b /></div></>;
    case 'kanban': return <div class="akan">{[2, 3, 1].map((n, c) => <div class="akc">{Array.from({ length: n }).map((_, i) => <i class={c === 1 && i === 0 ? 'on' : ''} />)}</div>)}</div>;
    case 'map': return <div class="amap"><i class="road r1" /><i class="road r2" /><i class="road r3" /><span class="apin"><Icon name="pin" size={22} sw={2.2} /></span></div>;
    case 'stack': return <>{[0, 1].map((i) => <div class={`anote n${i}`}><span class="aav a1" /><div class="grow">{L(70, 'sm')}{L(46, 'sm dim')}</div></div>)}</>;
    case 'folder': return <div class="afold"><i class="ftab" /><i class="fdoc" /><i class="fbody" /></div>;
    case 'photo': return <div class="aphoto"><i class="sun" /><i class="m1" /><i class="m2" /></div>;
    case 'lock': return <div class="alock"><i class="sh" /><i class="bd" /></div>;
    case 'search': return <><div class="asrch"><Icon name="search" size={14} sw={2.4} />{L(52, 'sm')}</div>{L(70)}{L(56)}</>;
    default: return <>{L(80)}{L(60)}{L(70)}</>;
  }
}
export function Art({ name = 'inbox', size }) {
  const scene = SCENE[name] || 'stack';
  return <div class={`art art-${scene}`} aria-hidden="true" style={size ? `--art:${size}` : ''}>
    <i class="aglow" /><i class="aground" />
    <div class="aback" />
    <div class="acard">{body(scene)}</div>
    <span class="abadge"><Icon name={name} size={22} sw={2.1} /></span>
    <i class="aspark s1" /><i class="aspark s2" /><i class="aspark s3" />
  </div>;
}

// Welcome artwork: the day's work as the app shows it, floating in three layers.
export function WelcomeArt() {
  return <div class="wart" aria-hidden="true">
    <i class="aglow" />
    <div class="wcard w1"><span class="wico" style="--c:var(--orange)"><Icon name="ant" size={18} sw={2.1} /></span><div class="grow"><b>Termite inspection</b><span>Today · 9:00am · Ashgrove</span></div><span class="wpill" style="--c:var(--blue)">Booked</span></div>
    <div class="wcard w2"><div class="wphoto"><i class="sun" /><i class="m1" /><i class="m2" /></div><div class="grow"><b>Inspection report</b><span>12 photos · sent to customer</span></div><span class="wck"><Icon name="check" size={13} sw={3.2} /></span></div>
    <div class="wcard w3"><span class="wico" style="--c:var(--green)"><Icon name="receipt" size={18} sw={2.1} /></span><div class="grow"><b>INV-1042</b><span>$279.00</span></div><span class="wpill" style="--c:var(--green)">Paid</span></div>
    <i class="aspark s1" /><i class="aspark s2" /><i class="aspark s3" />
  </div>;
}

// a spreadsheet turning into customer cards: used by onboarding and the import page. `run` keeps rows streaming across
export function ImportArt({ run, names = ['Aisha Haddad', 'Noah Singh', 'Ella Kowalski'], sub = (k) => `Next service · ${['Mar', 'Jun', 'Sep'][k]}` }) {
  return <div class={`sa-stage sa-imp ${run ? 'run' : ''}`} aria-hidden="true"><i class="aglow" />
    <div class="sa-sheet"><div class="sa-sh-top"><Icon name="table" size={13} sw={2.2} /><i /></div>{Array.from({ length: 6 }).map((_, r) => <div class="sa-sr" style={`--i:${r}`}>{[0, 1, 2].map(() => <i class={r === 0 ? 'h' : ''} />)}</div>)}</div>
    <span class="sa-arrow">{run ? <span class="sa-flow"><i /><i /><i /></span> : <Icon name="chevR" size={22} sw={2.6} />}</span>
    <div class="sa-people">{names.map((n, k) => <div class="sa-p" style={`--i:${k}`}><span class="sa-av">{n.split(' ').map((w) => w[0]).join('').slice(0, 2)}</span><div><b>{n}</b><span>{sub(k)}</span></div></div>)}</div>
  </div>;
}
// a document dropping into a tray, for export moments
export function FileArt({ kind = 'xlsx' }) {
  return <div class={`fart k-${kind}`} aria-hidden="true"><i class="aglow" /><div class="fart-doc"><span class="fart-fold" /><div class="fart-grid">{Array.from({ length: 12 }).map((_, i) => <i style={`--i:${i}`} />)}</div><b>{kind.toUpperCase()}</b></div></div>;
}

// ---------- Service-area map artwork ----------
// The onboarding canvas: a contour map of an imaginary service area with a river through it, the day's route looping
// between job pins and a van driving it. The terrain is generated from a seed (so "New map" draws a different area),
// drawn once to a canvas at the panel's real size, and everything that moves is a few SVG shapes on top. No images,
// nothing to download, works offline.

function hash(x, y, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s) { let t = 0, amp = 0.5, f = 1; for (let o = 0; o < 5; o++) { t += amp * vnoise(x * f, y * f, s + o * 31); f *= 2.03; amp *= 0.5; } return t; }
// the river's centre line, as a height fraction for a width fraction
const riverY = (x, s) => 0.62 + 0.1 * Math.sin(x * 4.3 + s * 0.7) + 0.045 * Math.sin(x * 9.7 + s * 1.3) + 0.015 * Math.sin(x * 23 + s);

function drawTerrain(cv, w, h, seed, dark) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const L = Math.max(w, h), step = Math.max(4, Math.round(L / 240)), cols = Math.ceil(w / step) + 1, rows = Math.ceil(h / step) + 1;
  const E = new Float32Array(cols * rows); let lo = 9, hi = -9;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const px = i * step, py = j * step, nx = px / w, ny = py / h;
    let e = fbm(px / L * 3.1 + seed * 1.7, py / L * 3.1 - seed, seed);
    const dy = ny - riverY(nx, seed); e -= 0.22 * Math.exp(-(dy * dy) / 0.006);
    E[j * cols + i] = e; if (e < lo) lo = e; if (e > hi) hi = e;
  }
  // soft elevation tint, painted at grid resolution and scaled up smoothly
  const t = document.createElement('canvas'); t.width = cols; t.height = rows; const tg = t.getContext('2d'), img = tg.createImageData(cols, rows);
  for (let k = 0; k < E.length; k++) {
    const q = (E[k] - lo) / (hi - lo);
    const [r, gg, b, a] = q > 0.68 ? (dark ? [70, 160, 90, Math.round((q - 0.68) * 150)] : [110, 170, 90, Math.round((q - 0.68) * 210)])
      : q < 0.2 ? (dark ? [80, 130, 200, Math.round((0.2 - q) * 120)] : [120, 170, 215, Math.round((0.2 - q) * 160)])
      : dark ? [255, 255, 255, Math.round(q * 12)] : [160, 115, 70, Math.round(q * 26)];
    img.data[k * 4] = r; img.data[k * 4 + 1] = gg; img.data[k * 4 + 2] = b; img.data[k * 4 + 3] = a;
  }
  tg.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(t, 0, 0, cols * step, rows * step);
  // contour lines (marching squares), every fourth one a little stronger
  const N = 18;
  for (let n = 1; n < N; n++) {
    const lv = lo + (hi - lo) * n / N, major = n % 4 === 0;
    g.beginPath();
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = E[j * cols + i], b = E[j * cols + i + 1], c = E[(j + 1) * cols + i + 1], d = E[(j + 1) * cols + i];
      const m = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
      if (m === 0 || m === 15) continue;
      const x = i * step, y = j * step, f = (p, q2) => (lv - p) / (q2 - p);
      const T = [x + step * f(a, b), y], R = [x + step, y + step * f(b, c)], B = [x + step * f(d, c), y + step], Lf = [x, y + step * f(a, d)];
      const seg = (p, q2) => { g.moveTo(p[0], p[1]); g.lineTo(q2[0], q2[1]); };
      switch (m) {
        case 1: case 14: seg(Lf, B); break; case 2: case 13: seg(B, R); break; case 3: case 12: seg(Lf, R); break;
        case 4: case 11: seg(T, R); break; case 6: case 9: seg(T, B); break; case 7: case 8: seg(Lf, T); break;
        case 5: seg(Lf, T); seg(B, R); break; case 10: seg(T, R); seg(Lf, B); break;
      }
    }
    g.lineWidth = major ? 1.2 : 0.75;
    g.strokeStyle = dark ? `rgba(255,255,255,${major ? 0.16 : 0.08})` : `rgba(120,86,50,${major ? 0.28 : 0.15})`;
    g.stroke();
  }
  // a couple of main roads, then the river over them, with bridges where they cross
  const roads = [[[-0.05, 0.16], [0.25, 0.27], [0.55, 0.2], [0.8, 0.3], [1.05, 0.26]], [[0.36, -0.05], [0.42, 0.3], [0.34, 0.62], [0.44, 1.05]], [[0.72, -0.05], [0.66, 0.42], [0.78, 0.7], [0.74, 1.05]], [[-0.05, 0.86], [0.3, 0.9], [0.62, 0.8], [1.05, 0.92]], [[0.08, 0.32], [0.14, 0.55], [0.06, 1.05]]];
  for (const [n, r] of roads.entries()) {
    g.beginPath(); g.moveTo(r[0][0] * w, r[0][1] * h);
    for (let k = 1; k < r.length; k++) { const p = r[k - 1], q2 = r[k]; g.quadraticCurveTo(p[0] * w, p[1] * h, (p[0] + q2[0]) / 2 * w, (p[1] + q2[1]) / 2 * h); }
    g.lineTo(r[r.length - 1][0] * w, r[r.length - 1][1] * h);
    const main = n < 3;
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = dark ? 'rgba(0,0,0,.35)' : 'rgba(120,90,60,.1)'; g.lineWidth = main ? 6 : 4; g.stroke();
    g.strokeStyle = dark ? 'rgba(255,255,255,.1)' : 'rgba(255,253,249,.96)'; g.lineWidth = main ? 3.2 : 2; g.stroke();
  }
  // the river: a soft bank, the water, then a light sheen down the middle; it widens a little as it runs
  const pts = []; for (let k = 0; k <= 160; k++) { const x = -0.02 + k / 160 * 1.04; pts.push([x * w, riverY(x, seed) * h]); }
  const line = () => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); };
  const rw = Math.max(9, h * 0.02);
  line(); g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = dark ? 'rgba(70,120,190,.14)' : 'rgba(140,185,225,.3)'; g.lineWidth = rw * 2.4; g.stroke();
  g.strokeStyle = dark ? 'rgba(80,140,220,.32)' : 'rgba(160,200,236,.95)'; g.lineWidth = rw; g.stroke();
  g.strokeStyle = dark ? 'rgba(170,210,255,.08)' : 'rgba(255,255,255,.32)'; g.lineWidth = Math.max(1.5, rw * 0.32); g.stroke();
  // a few place names, set like a printed map
  const names = ['ASHGROVE', 'PADDINGTON', 'TOOWONG', 'BULIMBA', 'NEW FARM', 'WYNNUM', 'ALBION', 'KEDRON'];
  const spots = [[0.3, 0.09], [0.62, 0.32], [0.16, 0.42], [0.86, 0.55], [0.5, 0.5], [0.25, 0.73], [0.7, 0.93], [0.9, 0.12]];
  const fs = Math.max(9, Math.min(12, L / 110));
  g.font = `600 ${fs}px InterVariable, Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = `${(fs * 0.22).toFixed(1)}px`;
  spots.forEach(([x, y], k) => { const n = names[(k + seed) % names.length]; g.fillStyle = dark ? 'rgba(255,255,255,.2)' : 'rgba(110,82,52,.34)'; g.fillText(n, x * w, y * h); });
}

// job pins sit mostly around the edge so the cards can float in the middle; the day's route winds through them from the
// depot (the business's own pin). Positions shift a little with the seed so every map draws a different day.
const PINS = [[0.17, 0.2], [0.44, 0.11], [0.76, 0.15], [0.9, 0.36], [0.86, 0.66], [0.66, 0.86], [0.38, 0.9], [0.12, 0.72], [0.08, 0.46]];
const EXTRA = [[0.3, 0.38], [0.66, 0.33], [0.72, 0.7], [0.28, 0.66], [0.6, 0.58], [0.4, 0.78], [0.08, 0.6], [0.93, 0.52], [0.35, 0.18], [0.62, 0.07], [0.05, 0.3], [0.94, 0.24], [0.54, 0.74], [0.23, 0.5]];
const jitter = (pts, s) => pts.map(([x, y], k) => [Math.min(0.94, Math.max(0.06, x + (hash(k, 1, s) - 0.5) * 0.07)), Math.min(0.93, Math.max(0.08, y + (hash(k, 2, s) - 0.5) * 0.07))]);
function routePath(pts) {
  const n = pts.length, P = (k) => pts[Math.max(0, Math.min(n - 1, k))]; let d = `M${P(0)[0]},${P(0)[1]}`;
  for (let k = 0; k < n - 1; k++) {
    const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
    d += `C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}
export function MapArt({ brand = 'var(--accent)', logo, crowd = 0, children, seed: seed0 = 3, onSeed }) {
  const box = useRef(), cv = useRef(), [sz, setSz] = useState(null), [seed, setSeed] = useState(seed0), [ready, setReady] = useState(false);
  useEffect(() => {
    let t = 0; const ro = new ResizeObserver(([e]) => { clearTimeout(t); t = setTimeout(() => { const r = e.contentRect; setSz((o) => (o && Math.abs(o.w - r.width) < 24 && Math.abs(o.h - r.height) < 24 ? o : { w: Math.round(r.width), h: Math.round(r.height) })); }, sz ? 140 : 0); });
    ro.observe(box.current); return () => { ro.disconnect(); clearTimeout(t); };
  }, []);
  // redraw when the theme flips (settings can load a moment after this mounts)
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const [dark, setDark] = useState(isDark);
  useEffect(() => { const mo = new MutationObserver(() => setDark(isDark())); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => mo.disconnect(); }, []);
  useEffect(() => {
    if (!sz || !sz.w || !sz.h) return;
    const id = requestAnimationFrame(() => { drawTerrain(cv.current, sz.w, sz.h, seed, dark); setReady(true); });
    return () => cancelAnimationFrame(id);
  }, [sz, seed, dark]);
  const reseed = () => { setReady(false); setTimeout(() => setSeed((s) => s + 1 + Math.floor(Math.random() * 40)), 180); onSeed && onSeed(); };
  // a near-black brand would vanish on the dark map, and a near-white one on the light map: nudge it for the art only
  const lum = (/^#[0-9a-f]{6}$/i.test(brand) ? ((n) => (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255)(parseInt(brand.slice(1), 16)) : 0.5);
  if (dark && lum < 0.2) brand = '#98989D'; else if (!dark && lum > 0.88) brand = '#8E8E93';
  const w = sz?.w || 1, hh = sz?.h || 1, px = jitter(PINS, seed).map(([x, y]) => [x * w, y * hh]), route = routePath(px);
  const k = Math.max(0.8, Math.min(1.6, Math.min(w / 640, hh / 720)));
  return <div ref={box} class={`mapart ${ready ? 'ready' : ''}`} style={`--brand:${brand};--accent:${brand};--accent-ink:color-mix(in oklab,${brand} 82%,var(--label));--k:${k}`}>
    <canvas ref={cv} aria-hidden="true" />
    {sz && <svg class="ma-svg" width={w} height={hh} viewBox={`0 0 ${w} ${hh}`} aria-hidden="true">
      <path class="ma-route-u" d={route} /><path class="ma-route" d={route} pathLength="1000" />
      {EXTRA.slice(0, crowd).map(([x, y], i) => <g class="ma-dot" style={`--i:${i};transform:translate(${x * w}px,${y * hh}px)`}><circle r="9" class="halo" /><circle r="4.5" /></g>)}
      {px.slice(1).map(([x, y], i) => <g class="ma-pin" style={`--i:${i};transform:translate(${x}px,${y}px)`}><ellipse class="sh" rx="6" ry="2.2" /><g class="in"><path d="M0 0c-1.2-4.6-9.5-9.6-9.5-16.8a9.5 9.5 0 0 1 19 0C9.5-9.6 1.2-4.6 0 0z" /><circle cy="-16.8" r="3.6" /></g></g>)}
      <g class="ma-van"><circle r="11" class="halo" /><circle r="6.5" class="body" /><circle r="2.4" class="dot" /><animateMotion dur="22s" repeatCount="indefinite" path={route} keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" /></g>
      <g class="ma-base" style={`transform:translate(${px[0][0]}px,${px[0][1]}px)`}><circle r="26" class="pulse" /><g class="in"><rect x="-19" y="-19" width="38" height="38" rx="11" class="plate" />{logo ? <image href={logo} x="-15" y="-15" width="30" height="30" preserveAspectRatio="xMidYMid meet" /> : <circle r="7" class="core" />}</g></g>
    </svg>}
    <div class="ma-cards">{children}</div>
    {onSeed !== false && <button type="button" class="ma-new" onClick={reseed} aria-label="Draw a new map" data-tip="New map"><Icon name="refresh" size={15} sw={2.2} /></button>}
  </div>;
}
