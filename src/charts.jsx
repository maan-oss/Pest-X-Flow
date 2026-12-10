// Charts in the spirit of Swift Charts: quiet gridlines, monotone curves, rounded bars, lollipop selection.
import { h } from 'preact';
import { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'preact/hooks';
import { compact } from './util.js';

function useWidth() {
  const ref = useRef(); const [sz, set] = useState([0, 0]);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const m = () => set([el.clientWidth, el.clientHeight]); m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, sz[0], sz[1]];
}
// height="fill": the chart grows to fill its card (used when it sits beside a taller card)
const chartH = (height, measured) => (height === 'fill' ? Math.max(200, measured || 240) : height);
const chartStyle = (height, H) => (height === 'fill' ? 'flex:1;min-height:200px' : `height:${H}px`);
function niceStep(v) { const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function niceMax(v, ticks = 4) { if (v <= 1) return ticks; const step = Math.max(1, niceStep(v / ticks)); return Math.ceil(v / step) * step; }
function monotone(pts) {
  const n = pts.length; if (n < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  const dx = [], dy = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / (dx[i] || 1); }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) { const h3 = dx[i] / 3; d += `C${pts[i][0] + h3},${pts[i][1] + h3 * t[i]} ${pts[i + 1][0] - h3},${pts[i + 1][1] - h3 * t[i + 1]} ${pts[i + 1][0]},${pts[i + 1][1]}`; }
  return d;
}
let gid = 0;
// Touch-friendly selection: tap or drag across a chart to inspect it (selection stays until you tap elsewhere);
// mouse users get it on hover. Vertical page scrolling still works over charts.
function useSelect(ref) {
  const [hov, setHov] = useState(null);
  useEffect(() => {
    if (hov == null) return;
    const off = (e) => { if (!ref.current?.contains(e.target)) setHov(null); };
    document.addEventListener('pointerdown', off, true);
    return () => document.removeEventListener('pointerdown', off, true);
  }, [hov != null]);
  const bind = (pick) => ({
    onPointerDown: (e) => pick(e),
    onPointerMove: (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); },
    onPointerLeave: (e) => { if (e.pointerType === 'mouse') setHov(null); },
  });
  return [hov, setHov, bind];
}
const textW = (s) => String(s ?? '').length * 6.3;

// Under every chart: what each series adds up to, its average and its best point — so the picture is never the only source.
function ChartInfo({ data, series, format, per }) {
  const rows = series.filter((s) => s.name).map((s) => {
    const vals = data.map((d) => Number(d[s.key]) || 0), total = vals.reduce((a, b) => a + b, 0);
    let iMax = 0; vals.forEach((v, i) => { if (v > vals[iMax]) iMax = i; });
    const f = s.fmt || format;
    return { s, total: f(total), avg: f(total / Math.max(1, vals.length)), peak: vals[iMax] > 0 ? f(vals[iMax]) : '—', at: vals[iMax] > 0 ? data[iMax]?.full || data[iMax]?.label : '' };
  });
  if (!rows.length || data.length < 2) return null;
  return <div class="ch-info" role="table" aria-label="Chart summary">
    <div class="ch-row ch-hd" role="row"><span role="columnheader" /><span role="columnheader">Total</span><span role="columnheader">{per ? `Avg / ${per}` : 'Average'}</span><span role="columnheader">Highest</span></div>
    {rows.map((r) => <div class="ch-row" role="row"><span class="ch-n" role="rowheader"><i style={`--c:${r.s.c}`} class={r.s.dash ? 'dash' : ''} />{r.s.name}</span><b role="cell">{r.total}</b><b role="cell">{r.avg}</b><span class="ch-pk" role="cell"><b>{r.peak}</b>{r.at && <em>{r.at}</em>}</span></div>)}
  </div>;
}

export function AreaChart({ data, series = [{ key: 'v', name: 'Value', c: 'var(--accent)' }], height = 220, format = compact, yTicks = 4, info = true, per }) {
  const [ref, W, Hm] = useWidth();
  const [hov, setHov, bind] = useSelect(ref);
  const id = useRef('g' + ++gid).current;
  const padL = 44, padR = 12, padT = 12, padB = 26, H = chartH(height, Hm);
  // whole-number steps: with nothing recorded yet the axis reads 0 to 4, never $0, $0, $1, $1
  const raw = Math.max(0, ...data.flatMap((d) => series.map((s) => d[s.key] || 0))) || yTicks;
  const stepV = Math.max(1, niceStep(raw / yTicks)); const nT = Math.max(1, Math.ceil(raw / stepV)); const max = stepV * nT;
  const iw = Math.max(10, W - padL - padR), ih = H - padT - padB;
  const x = (i) => padL + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v) => padT + ih - (v / max) * ih;
  const lw = Math.max(40, ...data.map((d) => textW(d.label))) + 14;
  const every = Math.ceil(data.length / Math.max(2, Math.floor(iw / lw)));
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); const px = e.clientX - r.left; const i = Math.round(((px - padL) / iw) * (data.length - 1)); setHov(Math.max(0, Math.min(data.length - 1, i))); };
  return <div class={`chart-box ${height === 'fill' ? 'fill' : ''}`}><div class="chart" ref={ref} style={chartStyle(height, H)}>
    {W > 0 && <svg height={H} viewBox={`0 0 ${W} ${H}`} {...bind(move)} role="img" aria-label={series.map((s) => s.name).join(', ') + ' chart'}>
      <defs>{series.map((s, si) => <linearGradient id={`${id}-${si}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={s.c} stop-opacity=".28" /><stop offset="1" stop-color={s.c} stop-opacity="0" /></linearGradient>)}</defs>
      {Array.from({ length: nT + 1 }).map((_, i) => { const v = stepV * i; return <g><line class="gl" x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} /><text class="axl" x={padL - 8} y={y(v) + 4} text-anchor="end">{format(v)}</text></g>; })}
      {data.map((d, i) => { const last = i === data.length - 1; if (!(i % every === 0 || (last && (i % every) * (iw / Math.max(1, data.length - 1)) > lw))) return null; return <text class="axl" x={x(i)} y={H - 6} text-anchor={i === 0 ? 'start' : last ? 'end' : 'middle'}>{d.label}</text>; })}
      {series.map((s, si) => { const pts = data.map((d, i) => [x(i), y(d[s.key] || 0)]); const line = monotone(pts); const len = iw * 2.2; return <g>
        {si === 0 && <path class="area" d={`${line}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${id}-${si})`} />}
        <path class="ln draw" d={line} stroke={s.c} style={`stroke-dasharray:${len};--len:${len};stroke-dashoffset:0;${s.dash ? 'stroke-dasharray:4 4;animation:none' : ''}`} />
      </g>; })}
      {hov != null && <g><line class="cross" x1={x(hov)} x2={x(hov)} y1={padT} y2={padT + ih} />{series.map((s) => <circle cx={x(hov)} cy={y(data[hov][s.key] || 0)} r="5" fill={s.c} stroke="var(--bg2)" stroke-width="2.5" />)}</g>}
    </svg>}
    {hov != null && W > 0 && <div class="tip" style={`left:${Math.min(W - 70, Math.max(70, x(hov)))}px;top:${Math.min(...series.map((s) => y(data[hov][s.key] || 0)))}px`}><span class="muted">{data[hov].full || data[hov].label}</span>{series.map((s) => <b style={series.length > 1 ? `color:${s.c}` : ''}>{s.fmt ? s.fmt(data[hov][s.key] || 0) : format(data[hov][s.key] || 0)}{series.length > 1 && <span class="muted" style="font-weight:500;font-size:11px"> {s.name}</span>}</b>)}</div>}
  </div>{info && <ChartInfo data={data} series={series} format={format} per={per} />}</div>;
}

export function BarChart({ data, height = 200, format = (v) => String(Math.round(v)), series, c = 'var(--accent)', info = true, per, values = true }) {
  const [ref, W, Hm] = useWidth();
  const [hov, setHov, bind] = useSelect(ref);
  const sers = series || [{ key: 'v', c }];
  const padL = 36, padR = 6, padT = 18, H = chartH(height, Hm);
  const totalOf = (d) => sers.reduce((s, x) => s + (d[x.key] || 0), 0);
  const max = niceMax(Math.max(1, ...data.map(totalOf)));
  const iw0 = Math.max(10, W - padL - padR);
  const bw = iw0 / Math.max(1, data.length), gap = Math.min(18, bw * 0.32), w = Math.max(3, bw - gap);
  // Axis labels: one line if they fit the bar slot, two lines if they have a space, otherwise show every nth label.
  const longest = Math.max(1, ...data.map((d) => textW(d.label)));
  const split = (l) => { const t = String(l ?? ''); const k = t.lastIndexOf(' '); return k > 0 ? [t.slice(0, k), t.slice(k + 1)] : [t]; };
  const twoLine = longest > bw - 4 && data.every((d) => Math.max(...split(d.label).map(textW)) <= bw - 4);
  const padB = twoLine ? 38 : 26;
  const iw = iw0, ih = H - padT - padB;
  const y = (v) => padT + ih - (v / max) * ih;
  const every = twoLine || longest <= bw - 4 ? 1 : Math.ceil(data.length / Math.max(2, Math.floor(iw / (longest + 10))));
  const pick = (e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.floor((e.clientX - r.left - padL) / bw); setHov(i >= 0 && i < data.length ? i : null); };
  return <div class={`chart-box ${height === 'fill' ? 'fill' : ''}`}><div class="chart" ref={ref} style={chartStyle(height, H)}>
    {W > 0 && <svg height={H} viewBox={`0 0 ${W} ${H}`} {...bind(pick)} role="img" aria-label="Bar chart">
      {[0, 0.5, 1].map((t) => <g><line class="gl" x1={padL} x2={W - padR} y1={y(max * t)} y2={y(max * t)} /><text class="axl" x={padL - 6} y={y(max * t) + 4} text-anchor="end">{format(max * t)}</text></g>)}
      <g class={`bars ${hov != null ? 'hovering' : ''}`}>
        {data.map((d, i) => { let acc = 0; const bx = padL + i * bw + gap / 2; return <g>
          <rect x={padL + i * bw} y={padT} width={bw} height={ih} fill="transparent" />
          {sers.map((s, si) => { const v = d[s.key] || 0; const y0 = y(acc), y1 = y(acc + v); acc += v; const top = si === sers.length - 1 || sers.slice(si + 1).every((x) => !(d[x.key] > 0)); return v > 0 && <rect class={hov === i ? 'hl' : ''} x={bx} y={y1} width={w} height={Math.max(1, y0 - y1)} rx={top ? Math.min(6, w / 2) : 0} fill={d.c || s.c} style={`animation-delay:${i * 30}ms`} />; })}
        </g>; })}
      </g>
      {values && w >= 24 && data.length <= 14 && data.map((d, i) => { const tv = totalOf(d); return tv > 0 && <text class="bar-v" x={padL + i * bw + bw / 2} y={Math.max(padT + 9, y(tv) - 5)} text-anchor="middle">{format(tv)}</text>; })}
      {data.map((d, i) => (i % every === 0) && (twoLine ? <text class="axl" x={padL + i * bw + bw / 2} y={H - 20} text-anchor="middle">{split(d.label).map((l, k) => <tspan x={padL + i * bw + bw / 2} dy={k ? 13 : 0}>{l}</tspan>)}</text> : <text class="axl" x={padL + i * bw + bw / 2} y={H - 6} text-anchor="middle">{d.label}</text>))}
    </svg>}
    {hov != null && W > 0 && <div class="tip" style={`left:${Math.min(W - 60, Math.max(60, padL + hov * bw + bw / 2))}px;top:${y(totalOf(data[hov]))}px`}><span class="muted">{data[hov].full || data[hov].label}</span>{sers.length > 1 ? sers.map((s) => <b style={`color:${s.c};font-size:13px`}>{format(data[hov][s.key] || 0)} <span class="muted" style="font-weight:500;font-size:11px">{s.name}</span></b>) : <b>{format(totalOf(data[hov]))}</b>}</div>}
  </div>{info && series && <ChartInfo data={data} series={sers} format={format} per={per} />}</div>;
}

export function HBars({ data, format = compact, max: mx, onClick, share = true }) {
  const max = mx || Math.max(1, ...data.map((d) => d.v));
  const tot = data.reduce((a, d) => a + (Number(d.v) || 0), 0);
  return <div class="col" style="gap:12px">{data.map((d, i) => <button class="col" style="gap:5px;text-align:left;cursor:pointer;width:100%" onClick={() => onClick?.(d)} disabled={!onClick}>
    <div class="row sub"><span class="grow lg-l">{d.label}</span><span class="tnum" style="font-weight:600">{format(d.v)}</span>{d.extra && <span class="muted c1 tnum">{d.extra}</span>}{share && tot > 0 && data.length > 1 && <span class="muted c1 tnum hb-pct">{Math.round((d.v / tot) * 100)}%</span>}</div>
    <div class="bar"><i style={`width:${(d.v / max) * 100}%;--c:${d.c || 'var(--accent)'};animation-delay:${i * 50}ms`} /></div>
  </button>)}</div>;
}

// when the slices' own colours cannot tell them apart (several share one, or they are all grey), use a palette that can
const PAL = ['var(--accent)', 'var(--teal)', 'var(--orange)', 'var(--pink)', 'var(--green)', 'var(--purple)', 'var(--yellow)', 'var(--cyan)', 'var(--red)', 'var(--brown)'];
const distinct = (data) => {
  const cs = data.map((d) => d.c || ''), uniq = new Set(cs);
  if (uniq.size >= Math.min(cs.length, 6) && !cs.every((c) => /gray|label|^$/.test(c))) return data;
  return data.map((d, i) => ({ ...d, c: i < PAL.length ? PAL[i] : 'var(--gray)' }));
};
export function Donut({ data: data0, size = 168, sw = 22, label, value, format = compact }) {
  const data = useMemo(() => distinct(data0), [data0]);
  const total = data.reduce((s, d) => s + d.v, 0) || 1;
  const r = (size - sw) / 2 - 3, C = 2 * Math.PI * r;
  const ref = useRef();
  const [hov, setHov] = useSelect(ref);
  const on = (i) => ({ onPointerEnter: (e) => e.pointerType === 'mouse' && setHov(i), onPointerLeave: (e) => e.pointerType === 'mouse' && setHov(null), onPointerDown: (e) => e.pointerType !== 'mouse' && setHov(hov === i ? null : i) });
  let off = 0;
  const gapLen = data.filter((d) => d.v > 0).length > 1 ? 3 : 0;
  return <div class="donut-wrap" ref={ref}>
    <div class="donut-fig" style={`position:relative;width:${size}px;height:${size}px`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style="transform:rotate(-90deg)" role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill4)" stroke-width={sw} />
        {data.map((d, i) => { const len = Math.max(0, (d.v / total) * C - gapLen); const el = d.v > 0 && <circle class="donut-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.c} stroke-width={hov === i ? sw + 4 : sw} stroke-linecap="butt" stroke-dasharray={`${len} ${C - len}`} stroke-dashoffset={-off} style={`animation-delay:${i * 80}ms;transition:stroke-width 160ms`} {...on(i)} />; off += (d.v / total) * C; return el; })}
      </svg>
      <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;pointer-events:none">
        <div><div class="tnum" style="font:700 22px var(--font-d);letter-spacing:-.03em">{hov != null ? format(data[hov].v) : value ?? format(total)}</div><div class="c1 muted">{hov != null ? data[hov].label : label}</div></div>
      </div>
    </div>
    <div class="donut-legend">{data.map((d, i) => <div class="row sub" {...on(i)} style={`opacity:${hov == null || hov === i ? 1 : .45};transition:opacity 150ms`}><i class="dot" style={`--c:${d.c}`} /><span class="grow lg-l">{d.label}</span><span class="tnum" style="font-weight:600">{format(d.v)}</span><span class="tnum muted c1 hb-pct">{Math.round((d.v / total) * 100)}%</span></div>)}</div>
  </div>;
}

export function Spark({ values, c = 'var(--accent)', height = 34, width = 96 }) {
  if (!values?.length) return null;
  const max = Math.max(1, ...values), min = Math.min(0, ...values);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * width, height - 3 - ((v - min) / (max - min || 1)) * (height - 6)]);
  const d = monotone(pts);
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style="overflow:visible"><path d={d} fill="none" stroke={c} stroke-width="2" stroke-linecap="round" class="draw" style={`stroke-dasharray:300;--len:300;animation:draw 1s var(--ease-out) both`} /><circle cx={pts.at(-1)[0]} cy={pts.at(-1)[1]} r="3" fill={c} /></svg>;
}

export function Ring({ value = 0, c = 'var(--accent)', size = 64, sw = 8, children }) {
  const r = (size - sw) / 2 - 3, C = 2 * Math.PI * r;
  const [v, set] = useState(0);
  useEffect(() => { const t = setTimeout(() => set(Math.max(0, Math.min(1, value))), 60); return () => clearTimeout(t); }, [value]);
  return <div style={`position:relative;width:${size}px;height:${size}px;flex-shrink:0`}>
    <svg width={size} height={size} style="transform:rotate(-90deg)" aria-hidden="true"><circle class="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" stroke-width={sw} /><circle class="ring-val" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c} stroke-width={sw} stroke-linecap="round" stroke-dasharray={C} stroke-dashoffset={C * (1 - v)} /></svg>
    <div style="position:absolute;inset:0;display:grid;place-items:center">{children}</div>
  </div>;
}

export function Ticker({ value, format = (v) => String(Math.round(v)), ms = 900 }) {
  const [v, set] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { set(value); return; }
    const a = from.current, b = Number(value) || 0, t0 = performance.now(); let raf;
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); set(a + (b - a) * e); if (k < 1) raf = requestAnimationFrame(step); else from.current = b; };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span class="tnum">{format(v)}</span>;
}
