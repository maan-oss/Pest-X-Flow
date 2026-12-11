// Custom-built controls — no browser widgets. Floating layer (portal), pop-up button + listbox, compact date picker
// with month grid, time wheels, autocomplete, slider, number field, auto-growing text view, tooltips.
import { h, Fragment } from 'preact';
import { createPortal } from 'preact/compat';
import { useState, useEffect, useRef, useLayoutEffect, useCallback, useMemo } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { openMenu } from './ui.jsx';
import { menuMorph, haptic } from './liquid.js';
import { isoDay, addDays, addMonths, sameDay, startOfMonth, startOfWeek, fmt, sod, norm, parseAddr, joinAddr, addrMissing, AU_STATES } from './util.js';

let floatRoot = null;
const getRoot = () => { if (!floatRoot) { floatRoot = document.createElement('div'); floatRoot.className = 'float-root'; document.body.appendChild(floatRoot); } return floatRoot; };
const mqPhone = matchMedia('(max-width:767px)');

// ---------- Floating: anchored popover rendered in a top-level portal (escapes every clipping container) ----------
export function Floating({ anchor, open, onClose, children, placement = 'bottom-start', matchWidth, class: cls = '', role = 'dialog', label, gap = 6, trap = true, edge = false }) {
  // The popover grows out of the control that opened it (see menuMorph) and goes back into it when it closes.
  const ref = useRef(), inner = useRef(), mm = useRef(null), gen = useRef(0);
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const g = ++gen.current;
    if (open) { setMounted(true); setClosing(false); return; }
    if (!mounted) return;
    setClosing(true);
    const fin = () => { if (g !== gen.current) return; gen.current++; clearTimeout(t); mm.current?.restore?.(); mm.current = null; setMounted(false); setClosing(false); };
    const t = setTimeout(fin, 900 / (window.__ts || 1));
    if (mm.current && ref.current?.isConnected) mm.current.close(fin); else fin();
  }, [open]);
  useEffect(() => () => { mm.current?.restore?.(); }, []);
  const place = useCallback((first) => {
    const a = anchor?.current, el = ref.current, n = inner.current; if (!a || !el || !n || !a.isConnected) return;
    const r = a.getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight;
    n.style.minWidth = matchWidth ? r.width + 'px' : '';
    const w = n.offsetWidth, hgt = n.offsetHeight;
    let left = placement.endsWith('end') ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, W - w - 8));
    let top = r.bottom + gap;
    if (top + hgt > H - 8 && r.top - gap - hgt > 8) top = r.top - gap - hgt;
    else if (top + hgt > H - 8) top = Math.max(8, H - hgt - 8);
    const f = { x: Math.round(left), y: Math.round(top), w, h: hgt, r: mqPhone.matches ? 26 : 20 };
    if (!mm.current) {
      mm.current = menuMorph(el, n, null, f, a, { edge });
      el.dataset.pre = ''; mm.current.open();
      requestAnimationFrame(() => requestAnimationFrame(() => { delete el.dataset.pre; }));
    } else { mm.current.retarget(f); if (first) mm.current.open(); }
  }, [anchor, placement, matchWidth, gap, edge]);
  useLayoutEffect(() => { if (mounted && !closing) place(true); }, [mounted, closing]);
  useEffect(() => {
    if (!mounted || closing) return;
    let raf = 0; const re = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => place(false)); };
    const down = (e) => { if (ref.current?.contains(e.target) || anchor?.current?.contains(e.target)) return; onClose?.(); };
    const pop = pushLayer({ esc: () => { pop(); onClose?.(); anchor?.current?.focus?.({ preventScroll: true }); }, trap: trap ? ref : null });
    addEventListener('scroll', re, true); addEventListener('resize', re); document.addEventListener('pointerdown', down, true);
    const ro = new ResizeObserver(re); inner.current && ro.observe(inner.current);
    return () => { removeEventListener('scroll', re, true); removeEventListener('resize', re); document.removeEventListener('pointerdown', down, true); pop(); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [mounted, closing, place]);
  if (!mounted) return null;
  return createPortal(<div ref={ref} role={role} aria-label={label} class={`floating glass-strong mm ${edge ? 'mm-edge' : ''} ${closing ? 'closing' : ''} ${cls}`} style="opacity:0"
    onKeyDown={(e) => { if (!trap || e.key !== 'Tab') return; const els = [...ref.current.querySelectorAll('button:not([disabled]),input,[tabindex="0"]')]; if (!els.length) return; const a = els[0], b = els.at(-1); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); } }}>
    <div class="mm-skin" aria-hidden="true" /><div class="mm-ghost-slot" aria-hidden="true" />
    <div class="floating-in" ref={inner}>{children}</div>
  </div>, getRoot());
}

// ---------- Input modality: restore/move focus only for keyboard users, so taps and clicks never leave highlights behind ----------
let kbd = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && e.key !== 'Shift') kbd = true; }, true);
  document.addEventListener('pointerdown', () => { kbd = false; }, true);
}
export const kbdMode = () => kbd;
export const coarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;

// ---------- Layer stack: Escape and Tab always go to the top-most layer only ----------
const layers = [];
let bound = false;
const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),textarea,[tabindex]:not([tabindex="-1"])';
export function pushLayer(entry) {
  if (!bound) {
    bound = true;
    document.addEventListener('keydown', (e) => {
      const top = layers.at(-1); if (!top) return;
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); top.esc(); return; }
      if (e.key === 'Tab' && top.trap?.current) {
        const root = top.trap.current; const els = [...root.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null); if (!els.length) return;
        const a = els[0], b = els.at(-1);
        if (!root.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
        else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
      }
    }, true);
  }
  layers.push(entry);
  return () => { const i = layers.indexOf(entry); if (i >= 0) layers.splice(i, 1); };
}

// ---------- Pop-up button + listbox (replaces <select>) ----------
const normOpts = (options) => options.map((o) => (typeof o === 'object' && o !== null ? o : { value: o, label: String(o) }));
// Pop-up button (UIKit iOS 26 / macOS): short lists open as a menu that grows out of the button with a check on the
// current choice — with a mouse it opens on press so you can drag straight to an option and let go; long lists keep
// the searchable list.
export function Select({ value, onChange, options, placeholder, class: cls = '', disabled, inline, label, icon, size }) {
  const btn = useRef(), pressT = useRef(0);
  const [open, setOpen] = useState(false);
  const opts = useMemo(() => normOpts(options || []), [options]);
  const all = placeholder !== undefined ? [{ value: '', label: placeholder, muted: true }, ...opts] : opts;
  const cur = all.find((o) => String(o.value) === String(value ?? ''));
  const asMenu = all.length <= 14;
  const choose = (o) => { setOpen(false); if (String(o.value) !== String(value ?? '')) onChange?.(o.value); if (kbdMode()) setTimeout(() => btn.current?.focus({ preventScroll: true }), 10); else btn.current?.blur(); };
  const showMenu = (e, press) => {
    if (disabled || open) return; setOpen(true);
    const items = all.map((o) => ({ label: o.label, icon: o.icon, disabled: o.disabled, checked: String(o.value) === String(value ?? ''), onClick: () => choose(o) }));
    openMenu({ currentTarget: btn.current, type: 'pointerdown', clientX: e?.clientX, clientY: e?.clientY }, items, press).then(() => setOpen(false));
  };
  const toggle = (e) => (asMenu ? showMenu(e) : setOpen(!open));
  const key = (e) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open && (e.altKey || mqPhone.matches)) return asMenu ? showMenu() : setOpen(true);
      const i = all.findIndex((o) => o === cur), n = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (n && !n.disabled) onChange?.(n.value);
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); asMenu ? showMenu() : setOpen(true); }
  };
  return <>
    <button ref={btn} type="button" class={`pbtn ${asMenu ? 'mm' : ''} ${inline ? 'pbtn-inline' : ''} ${size === 'sm' ? 'pbtn-sm' : ''} ${open ? 'open' : ''} ${cur?.muted || !cur ? 'ph' : ''} ${cls}`} disabled={disabled || (placeholder !== undefined && !opts.length)} aria-haspopup={asMenu ? 'menu' : 'listbox'} aria-expanded={open} aria-label={label}
      onPointerDown={(e) => { if (!asMenu || e.pointerType !== 'mouse' || e.button > 0 || disabled) return; e.stopPropagation(); pressT.current = Date.now(); showMenu(e, { id: e.pointerId, x: e.clientX, y: e.clientY }); }}
      onClick={(e) => { if (Date.now() - pressT.current < 900) return; toggle(e); }} onKeyDown={key}>
      {(cur?.icon || icon) && <Icon name={cur?.icon || icon} size={16} />}
      <span class="ellip">{cur ? cur.label : placeholder ?? 'Choose'}</span>
      <Icon name="chevUD" size={13} sw={2.3} class="pbtn-chev" />
    </button>
    {!asMenu && <Floating anchor={btn} open={open} onClose={() => setOpen(false)} matchWidth={!inline} placement={inline ? 'bottom-end' : 'bottom-start'} role="presentation" class="pop-list">
      <Listbox items={all} value={value ?? ''} onPick={choose} />
    </Floating>}
  </>;
}
function Listbox({ items, value, onPick }) {
  const ref = useRef();
  const [q, setQ] = useState('');
  const [act, setAct] = useState(() => Math.max(0, items.findIndex((o) => String(o.value) === String(value))));
  const shown = q ? items.filter((o) => norm(o.label).includes(norm(q))) : items;
  const typed = useRef({ s: '', t: 0 });
  useLayoutEffect(() => { const el = ref.current?.querySelector('.lb-i.on') || ref.current?.querySelector('.lb-i.sel'); el?.scrollIntoView({ block: 'nearest' }); }, [act, q]);
  useEffect(() => { setTimeout(() => ((coarse() ? null : ref.current?.querySelector('input')) || ref.current)?.focus({ preventScroll: true }), 20); }, []);
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct((a) => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setAct(0); } else if (e.key === 'End') { e.preventDefault(); setAct(shown.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); const o = shown[act]; if (o && !o.disabled) onPick(o); }
    else if (e.key.length === 1 && !e.target.matches('input')) { const T = typed.current; T.s = Date.now() - T.t < 700 ? T.s + e.key : e.key; T.t = Date.now(); const i = shown.findIndex((o) => norm(o.label).startsWith(norm(T.s))); if (i >= 0) setAct(i); }
  };
  return <div ref={ref} class="lb" role="listbox" tabIndex={-1} onKeyDown={key}>
    {items.length > 10 && <div class="lb-search"><Icon name="search" size={15} /><input value={q} placeholder="Search" aria-label="Filter options" onInput={(e) => { setQ(e.currentTarget.value); setAct(0); }} /></div>}
    <div class="lb-scroll">{shown.map((o, i) => { const sel = String(o.value) === String(value); return <button type="button" role="option" aria-selected={sel} disabled={o.disabled} class={`lb-i ${i === act ? 'on' : ''} ${sel ? 'sel' : ''} ${o.muted ? 'muted' : ''}`} onPointerMove={() => setAct(i)} onClick={() => onPick(o)}>
      <span class="lb-chk">{sel && <Icon name="check" size={15} sw={2.6} />}</span>{o.icon && <Icon name={o.icon} size={17} style={o.color ? `color:${o.color}` : ''} />}<span class="grow ellip">{o.label}</span>{o.sub && <span class="c1 muted">{o.sub}</span>}
    </button>; })}{!shown.length && <div class="lb-empty">No matches</div>}</div>
  </div>;
}

// ---------- Date & time: compact picker (Apple-style pills) with calendar and wheel popovers ----------
const pad2 = (n) => String(n).padStart(2, '0');
const parseLocal = (s) => { if (!s) return null; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); if (!m) { const d = new Date(s); return isNaN(d) ? null : d; } return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0); };
const toLocalStr = (d, time) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}${time ? `T${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ''}`;
export function DateField({ value, onChange, time, disabled, placeholder = 'Add date', clearable = true, error }) {
  const dBtn = useRef(), tBtn = useRef();
  const [openD, setOD] = useState(false), [openT, setOT] = useState(false);
  const d = parseLocal(value);
  const emit = (nd) => onChange?.(nd ? toLocalStr(nd, time) : '');
  const label = d ? new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(d) : placeholder;
  const tlabel = d ? new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' }).format(d).replace(' ', ' ') : '';
  return <div class={`df ${error ? 'err' : ''}`}>
    <button ref={dBtn} type="button" class={`df-pill ${openD ? 'open' : ''} ${d ? '' : 'ph'}`} disabled={disabled} aria-haspopup="dialog" aria-expanded={openD} onClick={() => { setOT(false); setOD(!openD); }}><Icon name="calendar" size={16} />{label}</button>
    {time && d && <button ref={tBtn} type="button" class={`df-pill ${openT ? 'open' : ''}`} disabled={disabled} aria-haspopup="dialog" aria-expanded={openT} onClick={() => { setOD(false); setOT(!openT); }}><Icon name="clock" size={16} />{tlabel}</button>}
    <Floating anchor={dBtn} open={openD} onClose={() => setOD(false)} label="Choose a date" class="pop-cal">
      <CalendarPop value={d} onPick={(nd) => { const x = new Date(nd); if (d) x.setHours(d.getHours(), d.getMinutes()); else x.setHours(time ? 8 : 9, 0, 0, 0); emit(x); setOD(false); setTimeout(() => dBtn.current?.focus({ preventScroll: true }), 10); }} onClear={clearable ? () => { emit(null); setOD(false); } : null} />
    </Floating>
    {time && <Floating anchor={tBtn} open={openT} onClose={() => setOT(false)} label="Choose a time" class="pop-time">
      {d && <TimePop value={d} onPick={(hh, mm) => { const x = new Date(d); x.setHours(hh, mm, 0, 0); emit(x); }} onDone={() => setOT(false)} />}
    </Floating>}
  </div>;
}
export function CalendarPop({ value, onPick, onClear }) {
  const [view, setView] = useState(() => startOfMonth(value || new Date()));
  const [dir, setDir] = useState(0);
  const [focus, setFocus] = useState(() => sod(value || new Date()));
  const [mode, setMode] = useState('days');
  const grid = useRef();
  const go = (n) => { setDir(n); setView((v) => addMonths(v, n)); setFocus((f) => addMonths(f, n)); };
  const start = startOfWeek(view);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const today = new Date();
  useEffect(() => { grid.current?.querySelector('.dp-d.focus')?.focus({ preventScroll: true }); }, [focus, view]);
  const key = (e) => {
    const m = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (m) { e.preventDefault(); const n = addDays(focus, m); setFocus(n); if (n.getMonth() !== view.getMonth()) { setDir(n > focus ? 1 : -1); setView(startOfMonth(n)); } }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); go(e.key === 'PageUp' ? -1 : 1); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(focus); }
  };
  const quick = [['Today', 0], ['Tomorrow', 1], ['Next week', 7]];
  return <div class="dp">
    <div class="dp-h">
      <button type="button" class="dp-title" onClick={() => setMode(mode === 'days' ? 'months' : 'days')} aria-label="Choose month and year">{fmt(view, 'my')}<Icon name={mode === 'days' ? 'chevR' : 'chevD'} size={13} sw={2.6} style="color:var(--accent-ink)" /></button>
      {mode === 'days' && <><button type="button" class="icon-btn" aria-label="Previous month" onClick={() => go(-1)}><Icon name="chevL" size={19} sw={2.4} /></button><button type="button" class="icon-btn" aria-label="Next month" onClick={() => go(1)}><Icon name="chevR" size={19} sw={2.4} /></button></>}
    </div>
    {mode === 'days' ? <>
      <div class="dp-wk">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => <span>{x}</span>)}</div>
      <div class="dp-g" ref={grid} key={view.toISOString()} style={`--dir:${dir}`} role="grid" onKeyDown={key}>{days.map((d) => { const sel = value && sameDay(d, value), tod = sameDay(d, today), out = d.getMonth() !== view.getMonth(), f = sameDay(d, focus); return <button type="button" role="gridcell" aria-selected={!!sel} aria-label={fmt(d, 'W')} tabIndex={f ? 0 : -1} class={`dp-d ${sel ? 'sel' : ''} ${tod ? 'tod' : ''} ${out ? 'out' : ''} ${f ? 'focus' : ''}`} onClick={() => onPick(d)}>{d.getDate()}</button>; })}</div>
      <div class="dp-f">{quick.map(([l, n]) => <button type="button" class="chip" onClick={() => onPick(addDays(today, n))}>{l}</button>)}{onClear && <button type="button" class="dp-clear" onClick={onClear}>Clear</button>}</div>
    </> : <div class="dp-my fade-in">
      <div class="row" style="justify-content:center;gap:14px;margin-bottom:10px"><button type="button" class="icon-btn" aria-label="Previous year" onClick={() => setView(addMonths(view, -12))}><Icon name="chevL" size={18} sw={2.4} /></button><span class="head tnum" style="min-width:60px;text-align:center">{view.getFullYear()}</span><button type="button" class="icon-btn" aria-label="Next year" onClick={() => setView(addMonths(view, 12))}><Icon name="chevR" size={18} sw={2.4} /></button></div>
      <div class="dp-months">{Array.from({ length: 12 }, (_, i) => <button type="button" class={`chip ${i === view.getMonth() ? 'on' : ''}`} onClick={() => { const nv = new Date(view.getFullYear(), i, 1); setDir(nv > view ? 1 : -1); setView(nv); setFocus(nv); setMode('days'); }}>{new Intl.DateTimeFormat('en-AU', { month: 'short' }).format(new Date(2000, i, 1))}</button>)}</div>
    </div>}
  </div>;
}
// UIDatePicker wheels: one shared selection band, rows curve away from it like a drum, AM/PM is its own short wheel
function Wheel({ items, index, onChange, label, width = 56, cls = '' }) {
  const ref = useRef(), inner = useRef(), IH = 36, t = useRef(0), lock = useRef(false), raf = useRef(0), an = useRef(0), drag = useRef(null), sup = useRef(0);
  const live = useRef({}); live.current = { index, onChange, n: items.length };
  const curve = () => {
    const el = ref.current; if (!el) return; const c = el.scrollTop / IH;
    el.querySelectorAll('.wheel-i').forEach((b, i) => { const d = Math.max(-2.6, Math.min(2.6, i - c)), a = Math.abs(d);
      b.style.transform = `perspective(260px) rotateX(${(-d * 21).toFixed(1)}deg) scale(${(1 - a * 0.035).toFixed(3)})`;
      b.style.opacity = (1 - Math.min(1, a / 2.7) * 0.82).toFixed(3); b.classList.toggle('mid', a < 0.5); });
  };
  useLayoutEffect(() => { const el = ref.current; if (el && !lock.current) el.scrollTop = index * IH; curve(); }, [index]);
  useEffect(() => () => { cancelAnimationFrame(an.current); cancelAnimationFrame(raf.current); clearTimeout(t.current); }, []);
  // every move to a row takes about the same short time, however far away the row is
  const glide = (to, ms = 300) => {
    const el = ref.current; if (!el) return; cancelAnimationFrame(an.current); clearTimeout(t.current); lock.current = true; el.style.scrollSnapType = 'none';
    const from = el.scrollTop, t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : ms / (window.__ts || 1);
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4); el.scrollTop = from + (to - from) * e; curve();
      if (p < 1) an.current = requestAnimationFrame(step); else { el.scrollTop = to; curve(); setTimeout(() => { if (!drag.current) { el.style.scrollSnapType = ''; lock.current = false; } }, 140); }
    };
    an.current = requestAnimationFrame(step);
  };
  const pick = (i, ms) => { const L = live.current; i = Math.max(0, Math.min(L.n - 1, i)); if (i !== L.index) { L.onChange(i); haptic(); } glide(i * IH, ms); };
  const onScroll = () => {
    cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(curve);
    if (lock.current) return;
    clearTimeout(t.current); t.current = setTimeout(() => { const el = ref.current; if (!el || lock.current) return; pick(Math.round(el.scrollTop / IH), 200); }, 90);
  };
  // a mouse can take hold of the drum: it follows the pointer, stretches a little past either end and springs back,
  // and a flick carries it on to the row it was heading for
  const down = (e) => {
    if (e.pointerType === 'touch' || e.button > 0) return; const el = ref.current;
    drag.current = { id: e.pointerId, y0: e.clientY, s0: el.scrollTop, moved: false, last: e.clientY, lt: performance.now(), v: 0, over: 0 };
  };
  const move = (e) => {
    const d = drag.current, el = ref.current; if (!d || e.pointerId !== d.id) return; const dy = e.clientY - d.y0;
    if (!d.moved) { if (Math.abs(dy) < 4) return; d.moved = true; cancelAnimationFrame(an.current); clearTimeout(t.current); lock.current = true; el.style.scrollSnapType = 'none'; d.s0 = el.scrollTop; d.y0 = e.clientY; try { el.setPointerCapture(e.pointerId); } catch {} el.classList.add('grab'); inner.current.style.transition = 'none'; return; }
    const now = performance.now(), dt = Math.max(1, now - d.lt); d.v = 0.65 * d.v + 0.35 * ((e.clientY - d.last) / dt); d.last = e.clientY; d.lt = now;
    const max = (live.current.n - 1) * IH, sc = d.s0 - dy, over = sc < 0 ? sc : sc > max ? sc - max : 0;
    el.scrollTop = Math.max(0, Math.min(max, sc));
    d.over = over ? Math.sign(over) * 64 * (1 - 1 / (1 + Math.abs(over) / 120)) : 0;
    inner.current.style.transform = d.over ? `translateY(${(-d.over).toFixed(1)}px)` : ''; curve();
  };
  const up = (e) => {
    const d = drag.current, el = ref.current; if (!d || e.pointerId !== d.id) return; drag.current = null; if (!d.moved) return;
    el.classList.remove('grab'); sup.current = performance.now();
    if (d.over) { const n = inner.current; n.style.transition = 'transform 560ms cubic-bezier(.2,1.4,.36,1)'; n.style.transform = ''; setTimeout(() => { n.style.transition = ''; }, 600); }
    const stale = performance.now() - d.lt > 80, proj = el.scrollTop - (stale ? 0 : d.v * 190);
    pick(Math.round(proj / IH), d.over ? 260 : 320 + Math.min(240, Math.abs(proj - el.scrollTop) * 0.5));
  };
  const key = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick(index + (e.key === 'ArrowDown' ? 1 : -1), 180); } };
  return <div class={`wheel ${cls}`} style={`width:${width}px`}><div ref={ref} class="wheel-s" role="listbox" aria-label={label} tabIndex={0} onScroll={onScroll} onKeyDown={key}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <div class="wheel-in" ref={inner}><div style={`height:${IH * 2}px`} />{items.map((x, i) => <button type="button" role="option" aria-selected={i === index} tabIndex={-1} class={`wheel-i ${i === index ? 'on' : ''}`} onClick={() => { if (performance.now() - sup.current < 300) return; pick(i, 300); }}>{x}</button>)}<div style={`height:${IH * 2}px`} /></div>
  </div></div>;
}
const HOURS = Array.from({ length: 12 }, (_, i) => String(i === 0 ? 12 : i));
const MINS = Array.from({ length: 12 }, (_, i) => pad2(i * 5));
const AMPM = ['AM', 'PM'];
export function TimePop({ value, onPick, onDone }) {
  const h24 = value.getHours(), m = value.getMinutes();
  const hi = h24 % 12, mi = Math.round(m / 5) % 12, pm = h24 >= 12;
  const set = (h, mm, p) => onPick((h % 12) + (p ? 12 : 0), mm * 5);
  return <div class="tp">
    <div class="tp-wheels">
      <i class="tp-band" aria-hidden="true" />
      <Wheel items={HOURS} index={hi} onChange={(i) => set(i, mi, pm)} label="Hour" width={58} cls="tp-h" />
      <Wheel items={MINS} index={mi} onChange={(i) => set(hi, i, pm)} label="Minute" width={58} cls="tp-m" />
      <Wheel items={AMPM} index={pm ? 1 : 0} onChange={(i) => set(hi, mi, i === 1)} label="AM or PM" width={58} cls="tp-p" />
    </div>
    <div class="dp-f">{[[7, 0], [8, 0], [12, 0]].map(([h, mm]) => <button type="button" class="chip" onClick={() => onPick(h, mm)}>{new Intl.DateTimeFormat('en-AU', { hour: 'numeric' }).format(new Date(2000, 0, 1, h, mm)).replace(' ', '')}</button>)}<button type="button" class="btn filled sm" style="margin-left:auto" onClick={onDone}>Done</button></div>
  </div>;
}

// ---------- Autocomplete (replaces <datalist>) ----------
export function Suggest({ input, items, value, onPick }) {
  const [open, setOpen] = useState(false), [act, setAct] = useState(-1);
  const list = useMemo(() => { const q = norm(value); const all = items.map((x) => (typeof x === 'string' ? { value: x, label: x } : x)); return (q ? all.filter((x) => norm(x.label + ' ' + (x.sub || '')).includes(q) && norm(x.value) !== q) : all).slice(0, 7); }, [items, value]);
  useEffect(() => {
    const el = input.current; if (!el) return;
    const f = () => setOpen(true), b = () => setTimeout(() => setOpen(false), 120);
    const fo = () => { if (el.value) setOpen(true); };
    const k = (e) => { if (!list.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAct((a) => Math.min(list.length - 1, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(-1, a - 1)); } else if (e.key === 'Enter' && open && act >= 0) { e.preventDefault(); onPick(list[act].value); setOpen(false); } else if (e.key === 'Escape') setOpen(false); };
    el.addEventListener('focus', fo); el.addEventListener('blur', b); el.addEventListener('keydown', k); el.addEventListener('input', f);
    return () => { el.removeEventListener('focus', fo); el.removeEventListener('blur', b); el.removeEventListener('keydown', k); el.removeEventListener('input', f); };
  }, [list, act, open]);
  useEffect(() => setAct(-1), [value]);
  return <Floating anchor={input} open={open && list.length > 0} onClose={() => setOpen(false)} matchWidth role="presentation" class="pop-list" trap={false} edge>
    <div class="lb" role="listbox"><div class="lb-scroll">{list.map((x, i) => <button type="button" role="option" tabIndex={-1} class={`lb-i ${i === act ? 'on' : ''}`} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setAct(i)} onClick={() => { onPick(x.value); setOpen(false); }}><Icon name="search" size={14} style="color:var(--label3);flex-shrink:0" /><span class="lb-t"><span class="ellip">{x.label}</span>{x.sub && <span class="lb-sub ellip">{x.sub}</span>}</span></button>)}</div></div>
  </Floating>;
}

// ---------- Number field (text input + numeric keyboard; no spinners, no scroll-wheel surprises) ----------
export function NumInput({ value, onChange, min, max, step = 1, decimals = 2, class: cls = '', disabled, label, style, align = 'left', stepper }) {
  const [txt, setTxt] = useState(value === '' || value == null ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(value === '' || value == null ? '' : String(value)); }, [value]);
  const commit = (s) => { const clean = s.replace(/[^\d.\-]/g, ''); setTxt(clean); if (clean === '' || clean === '-' || clean === '.') return onChange?.(''); let n = Number(clean); if (!Number.isFinite(n)) return; onChange?.(n); };
  const clamp = (n) => { if (min != null) n = Math.max(+min, n); if (max != null) n = Math.min(+max, n); return Math.round(n / step) * step; };
  const cur = useRef(value); cur.current = value;
  const inpRef = useRef(), hold = useRef(0);
  const bump = (d) => {
    const v0 = Number(cur.current) || 0, n = +clamp(v0 + d * step).toFixed(decimals); if (n === v0) return false;
    cur.current = n; onChange?.(n); setTxt(String(n)); haptic();
    const el = inpRef.current; if (el) { el.dataset.dir = d > 0 ? 'up' : 'down'; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
    return true;
  };
  // press and hold a stepper button to keep counting, slowly at first and then faster
  const startHold = (d, e) => {
    if (e.button > 0 || disabled) return; e.preventDefault(); bump(d); let n = 0;
    const rep = () => { if (!bump(d)) return stopHold(); n++; hold.current = setTimeout(rep, n < 6 ? 120 : 55); };
    hold.current = setTimeout(rep, 420);
    const up = () => { stopHold(); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const stopHold = () => clearTimeout(hold.current);
  useEffect(() => stopHold, []);
  const inp = <input ref={inpRef} onAnimationEnd={(e) => e.currentTarget.classList.remove('tick')} class={`input tnum ${cls}`} style={`text-align:${align};${style || ''}`} type="text" inputMode={decimals ? 'decimal' : 'numeric'} enterKeyHint="done" value={txt} disabled={disabled} aria-label={label} autocomplete="off"
    onFocus={(e) => { focused.current = true; e.currentTarget.select(); }} onBlur={() => { focused.current = false; if (txt !== '' && Number.isFinite(Number(txt))) { const n = clamp(Number(txt)); if (n !== Number(txt)) { onChange?.(n); } setTxt(String(n)); } }}
    onInput={(e) => commit(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e.key === 'ArrowUp' ? 1 : -1); } }} />;
  if (!stepper) return inp;
  return <div class="num-step">{inp}<div class="stepper"><button type="button" aria-label="Decrease" disabled={disabled || (min != null && Number(value) <= +min)} onPointerDown={(e) => startHold(-1, e)} onClick={(e) => { if (e.detail === 0) bump(-1); }}><span>−</span></button><i /><button type="button" aria-label="Increase" disabled={disabled || (max != null && Number(value) >= +max)} onPointerDown={(e) => startHold(1, e)} onClick={(e) => { if (e.detail === 0) bump(1); }}><span>+</span></button></div></div>;
}

// ---------- Slider ----------
export function Slider({ value, onChange, min = 0, max = 100, step = 1, label, format = (v) => String(v), disabled, color }) {
  const ref = useRef();
  const [drag, setDrag] = useState(false);
  const pct = ((Number(value) - min) / (max - min || 1)) * 100;
  const fromX = (x) => { const r = ref.current.getBoundingClientRect(); const t = Math.max(0, Math.min(1, (x - r.left) / r.width)); return Math.round((min + t * (max - min)) / step) * step; };
  const down = (e) => { if (disabled) return; ref.current.setPointerCapture(e.pointerId); setDrag(true); onChange(fromX(e.clientX)); };
  const move = (e) => { if (drag) onChange(fromX(e.clientX)); };
  const up = () => setDrag(false);
  const key = (e) => { const d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 10, PageDown: -step * 10 }[e.key]; if (d) { e.preventDefault(); onChange(Math.max(min, Math.min(max, Number(value) + d))); } if (e.key === 'Home') onChange(min); if (e.key === 'End') onChange(max); };
  return <div class={`slider ${drag ? 'drag' : ''} ${disabled ? 'dis' : ''}`} style={color ? `--c:${color}` : ''}>
    <div class="sl-track" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div class="sl-fill" style={`width:calc(${(pct / 100).toFixed(4)} * (100% - 37px) + 18.5px)`} />
      <div class="sl-knob" role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={format(value)} style={`left:calc(${(pct / 100).toFixed(4)} * (100% - 37px))`} onKeyDown={key}><span class="sl-bubble">{format(value)}</span></div>
    </div>
  </div>;
}

// ---------- Auto-growing text view (no resize grabber) ----------
export function TextArea({ value, onChange, placeholder, rows = 3, error, maxLength = 8000, disabled, onBlur, label, debounce }) {
  const ref = useRef();
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(520, el.scrollHeight + 2) + 'px'; };
  useLayoutEffect(fit, [value]);
  return <textarea ref={ref} class={`textarea ${error ? 'err' : ''}`} rows={rows} value={value ?? ''} placeholder={placeholder} maxLength={maxLength} disabled={disabled} aria-label={label} onBlur={onBlur} onInput={(e) => { onChange?.(e.currentTarget.value); fit(); }} />;
}

// ---------- Tooltips (custom, delayed, desktop only) ----------
export function TooltipLayer() {
  const [tip, setTip] = useState(null);
  const ref = useRef(); const warm = useRef(0);
  useEffect(() => {
    if (matchMedia('(hover:none)').matches) return;
    let t = 0, cur = null;
    const show = (el) => { if (!el.isConnected) return; const r = el.getBoundingClientRect(); const text = el.getAttribute('data-tip'); if (!text) return; const below = r.top < 64; warm.current = Date.now(); setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below }); };
    const over = (e) => {
      // Any stray title attribute becomes a custom tooltip so the browser's own never appears.
      const tl = e.target.closest?.('[title]:not(svg):not(title)'); if (tl && !tl.closest('svg')) { if (!tl.hasAttribute('data-tip')) tl.setAttribute('data-tip', tl.getAttribute('title')); tl.removeAttribute('title'); }
      const el = e.target.closest?.('[data-tip]'); if (el === cur) return; cur = el; clearTimeout(t);
      if (!el) { setTip(null); return; }
      t = setTimeout(() => show(el), Date.now() - warm.current < 900 ? 40 : 650);
    };
    const hide = () => { clearTimeout(t); cur = null; setTip((x) => { if (x) warm.current = Date.now(); return null; }); };
    document.addEventListener('pointerover', over); document.addEventListener('pointerdown', hide, true); document.addEventListener('keydown', hide, true); addEventListener('scroll', hide, true); addEventListener('blur', hide);
    return () => { document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', hide, true); document.removeEventListener('keydown', hide, true); removeEventListener('scroll', hide, true); removeEventListener('blur', hide); };
  }, []);
  useLayoutEffect(() => { const el = ref.current; if (!el || !tip) return; const w = el.offsetWidth; el.style.left = `${Math.max(8 + w / 2, Math.min(innerWidth - 8 - w / 2, tip.x))}px`; }, [tip]);
  if (!tip) return null;
  return createPortal(<div ref={ref} key={tip.text + tip.x} class={`tooltip ${tip.below ? 'below' : ''}`} role="tooltip" style={`left:${tip.x}px;top:${tip.y}px`}>{tip.text}</div>, getRoot());
}

// ---------- Address: street, suburb, state and postcode as separate boxes, saved as one full line ----------
// Street suggestions as you type (OpenStreetMap data through Photon, kept to Australia and leaning towards Brisbane).
// Choosing one fills the street, suburb, state and postcode; your own house number is kept if the map doesn't have it.
const STATE_AB = { 'new south wales': 'NSW', victoria: 'VIC', queensland: 'QLD', 'south australia': 'SA', 'western australia': 'WA', tasmania: 'TAS', 'northern territory': 'NT', 'australian capital territory': 'ACT' };
const addrCache = new Map();
const ABBR = { rd: 'road', st: 'street', ave: 'avenue', av: 'avenue', cres: 'crescent', cr: 'crescent', ct: 'court', dr: 'drive', pl: 'place', tce: 'terrace', hwy: 'highway', pde: 'parade', bvd: 'boulevard', blvd: 'boulevard', cl: 'close', cct: 'circuit', ln: 'lane', esp: 'esplanade', gr: 'grove', sq: 'square' };
async function lookupAddr(q0, signal) {
  // "St" before a place name is Saint (St Lucia), so it is only spelled out at the end of the street part
  const q = q0.replace(/\b([a-z]+)\.?(?=\s|,|$)/gi, (m, w, i, all) => { const k = w.toLowerCase(); if (!ABBR[k]) return m; if (k === 'st' && !/^\.?\s*(,|$)/.test(all.slice(i + m.length))) return m; return ABBR[k]; });
  const key = q.toLowerCase().trim(); if (addrCache.has(key)) return addrCache.get(key);
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&lang=en&lat=-27.47&lon=153.02&bbox=112.9,-43.7,153.7,-10.6`, { signal });
  if (!r.ok) throw new Error('lookup');
  const j = await r.json(), seen = new Set(), out = [];
  for (const f of j.features || []) {
    const x = f.properties || {}; if (x.countrycode && x.countrycode !== 'AU') continue;
    const street = x.street || (['street', 'house'].includes(x.type) || x.osm_key === 'highway' ? x.name : '');
    if (!street) continue;
    const suburb = x.district || x.locality || x.city || x.county || '', state = STATE_AB[(x.state || '').toLowerCase()] || '', postcode = (x.postcode || '').replace(/\D/g, '').slice(0, 4);
    const v = { num: x.housenumber || '', street, suburb: suburb.replace(/ City$/, ''), state, postcode };
    const id = [v.num, v.street, v.suburb, v.postcode].join('|').toLowerCase(); if (seen.has(id)) continue; seen.add(id); out.push(v);
  }
  // the ones that contain the words you typed come first (the search is fuzzy and sometimes wanders)
  const words = key.split(/[\s,]+/).filter((w) => w.length > 2 && !/^\d/.test(w));
  const score = (v) => { const t = `${v.street} ${v.suburb}`.toLowerCase(); return words.reduce((a, w) => a + (t.includes(w) ? 1 : 0), 0) + (v.num ? 0.5 : 0); };
  const ranked = out.map((v, i) => [v, score(v), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]).slice(0, 6);
  addrCache.set(key, ranked); return ranked;
}
function AddrSuggest({ input, q, onPick }) {
  const [items, setItems] = useState([]), [open, setOpen] = useState(false), [act, setAct] = useState(-1), [focus, setFocus] = useState(false);
  const live = useRef({});
  useEffect(() => {
    const el = input.current; if (!el) return;
    const fo = () => setFocus(true), bl = () => setTimeout(() => { setFocus(false); setOpen(false); }, 140);
    const k = (e) => { const L = live.current; if (!L.open || !L.items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setAct((a) => Math.min(L.items.length - 1, a + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(-1, a - 1)); }
      else if (e.key === 'Enter' && L.act >= 0) { e.preventDefault(); onPick(L.items[L.act]); setOpen(false); }
      else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    el.addEventListener('focus', fo); el.addEventListener('blur', bl); el.addEventListener('keydown', k);
    return () => { el.removeEventListener('focus', fo); el.removeEventListener('blur', bl); el.removeEventListener('keydown', k); };
  }, []);
  useEffect(() => {
    const t = (q || '').trim(); setAct(-1);
    if (!focus || t.length < 4 || !/[a-z]{3}/i.test(t)) { setOpen(false); return; }
    // a slow connection never leaves an old answer on screen: each keystroke cancels the last lookup, and one that
    // takes longer than a few seconds is dropped (typing the address by hand always works)
    let on = true; const ac = new AbortController(), cut = setTimeout(() => ac.abort(), 6000);
    const h = setTimeout(() => lookupAddr(t, ac.signal).then((r) => { if (on) { setItems(r); setOpen(r.length > 0); } }).catch(() => on && setOpen(false)), navigator.connection?.saveData ? 600 : 260);
    return () => { on = false; clearTimeout(h); clearTimeout(cut); ac.abort(); };
  }, [q, focus]);
  live.current = { items, open, act };
  const typedNum = ((q || '').match(/^\s*(\d+[a-z]?(?:\/\d+[a-z]?)?)\s/i) || [])[1] || '';
  return <Floating anchor={input} open={open} onClose={() => setOpen(false)} matchWidth role="presentation" class="pop-list" trap={false} edge>
    <div class="lb" role="listbox" aria-label="Address suggestions"><div class="lb-scroll">{items.map((x, i) => { const num = x.num || typedNum;
      return <button type="button" role="option" tabIndex={-1} class={`lb-i addr-i ${i === act ? 'on' : ''}`} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setAct(i)} onClick={() => { onPick({ ...x, num }); setOpen(false); }}>
        <Icon name="pin" size={17} /><span class="lb-t"><span class="ellip">{num ? num + ' ' : ''}{x.street}</span><span class="lb-s ellip">{[x.suburb, x.state, x.postcode].filter(Boolean).join(' ')}</span></span></button>; })}
      <div class="addr-src">Map data © OpenStreetMap</div></div></div>
  </Floating>;
}
export function AddressField({ value, onChange, disabled, autofocus }) {
  const [p, setP] = useState(() => { const x = parseAddr(value); return { ...x, state: x.state || 'QLD' }; });
  const stRef = useRef();
  const last = useRef(value || '');
  useEffect(() => { if ((value || '') !== last.current) { last.current = value || ''; const x = parseAddr(value); setP({ ...x, state: x.state || 'QLD' }); } }, [value]);
  const set = (k) => (e) => { const n = { ...p, [k]: k === 'postcode' ? e.currentTarget.value.replace(/\D/g, '').slice(0, 4) : e.currentTarget.value }; setP(n); const j = joinAddr(n); last.current = j; onChange?.(j); };
  const miss = addrMissing(joinAddr(p));
  return <div class="addr-f">
    <input ref={stRef} class="input" value={p.street} onInput={set('street')} placeholder="Start typing a street address" autocomplete="off" aria-label="Street address" aria-autocomplete="list" maxLength={160} disabled={disabled} autofocus={autofocus} />
    {!disabled && <AddrSuggest input={stRef} q={p.street} onPick={(x) => { const n = { ...p, street: `${x.num ? x.num + ' ' : ''}${x.street}`, suburb: x.suburb || p.suburb, state: x.state || p.state, postcode: x.postcode || p.postcode }; setP(n); const j = joinAddr(n); last.current = j; onChange?.(j); }} />}
    <div class="addr-r">
      <input class="input" value={p.suburb} onInput={set('suburb')} placeholder="Suburb" autocomplete="address-level2" aria-label="Suburb" maxLength={80} disabled={disabled} />
      <Select value={p.state} onChange={(x) => set('state')({ currentTarget: { value: x } })} options={AU_STATES} label="State" disabled={disabled} />
      <input class="input" value={p.postcode} onInput={set('postcode')} placeholder="Postcode" inputMode="numeric" autocomplete="postal-code" aria-label="Postcode" maxLength={4} disabled={disabled} />
    </div>
    {miss && <div class="fhint addr-miss">{miss} so directions, quotes and reports show the full address.</div>}
  </div>;
}

// ---------- colour picker (no browser colour dialog): saturation/brightness field, hue strip, hex ----------
const hex2rgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgb2hex = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const rgb2hsv = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx]; };
const hsv2rgb = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; }; return [f(5), f(3), f(1)]; };
export function ColorPop({ value, onChange }) {
  const [hsv, setHsv] = useState(() => rgb2hsv(hex2rgb(value) || [94, 92, 230]));
  const [txt, setTxt] = useState((value || '#5e5ce6').toUpperCase());
  const sv = useRef(), hue = useRef(), raf = useRef(0);
  const emit = (n) => { setHsv(n); const hx = rgb2hex(...hsv2rgb(...n)); setTxt(hx.toUpperCase()); cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => onChange(hx)); };
  const drag = (el, fn) => (e) => { e.preventDefault(); const r = el.current.getBoundingClientRect(); const mv = (ev) => fn(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))); mv(e);
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); };
  const key = (ax) => (e) => { const st = e.shiftKey ? 0.1 : 0.02, d = { ArrowLeft: -st, ArrowRight: st, ArrowUp: st, ArrowDown: -st }[e.key]; if (d == null) return; e.preventDefault();
    if (ax === 'h') emit([(hsv[0] + d * 360 + 360) % 360, hsv[1], hsv[2]]); else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') emit([hsv[0], Math.max(0, Math.min(1, hsv[1] + d)), hsv[2]]); else emit([hsv[0], hsv[1], Math.max(0, Math.min(1, hsv[2] + d))]); };
  const pure = rgb2hex(...hsv2rgb(hsv[0], 1, 1)), cur = rgb2hex(...hsv2rgb(...hsv));
  return <div class="cpk" style={`--hue:${pure};--cur:${cur}`}>
    <div ref={sv} class="cpk-sv" role="slider" tabIndex={0} aria-label="Saturation and brightness" aria-valuetext={`${Math.round(hsv[1] * 100)}% saturation, ${Math.round(hsv[2] * 100)}% brightness`} onPointerDown={drag(sv, (x, y) => emit([hsv[0], x, 1 - y]))} onKeyDown={key('sv')}>
      <span class="cpk-knob" style={`left:${hsv[1] * 100}%;top:${(1 - hsv[2]) * 100}%`} /></div>
    <div ref={hue} class="cpk-hue" role="slider" tabIndex={0} aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv[0])} onPointerDown={drag(hue, (x) => emit([x * 359.9, hsv[1], hsv[2]]))} onKeyDown={key('h')}>
      <span class="cpk-knob" style={`left:${(hsv[0] / 360) * 100}%`} /></div>
    <div class="cpk-row"><span class="cpk-prev" /><input class="input tnum cpk-hex" value={txt} maxLength={7} aria-label="Hex colour" spellcheck={false}
      onInput={(e) => { const v = e.currentTarget.value.toUpperCase(); setTxt(v); const rgb = hex2rgb(v.startsWith('#') ? v : '#' + v); if (rgb) { setHsv(rgb2hsv(rgb)); onChange(rgb2hex(...rgb)); } }} /></div>
  </div>;
}
