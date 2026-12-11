import { h, Fragment, createContext } from 'preact';
import { useState, useEffect, useRef, useLayoutEffect, useContext, useCallback, useMemo } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Art } from './art.jsx';
import { initials, colorFor, uid } from './util.js';
import { S, ValidationError, files } from './store.js';
import { Select, TextArea, DateField, NumInput, Suggest, Slider, Floating, TooltipLayer, pushLayer, kbdMode } from './controls.jsx';
import { LensCtl, menuMorph, alertMotion, sheetMotion, Spring, haptic, RM } from './liquid.js';
export { Select, TextArea, DateField, NumInput, Suggest, Slider, Floating, TooltipLayer };

// ---------- layout ----------
const mqP = matchMedia('(max-width:767px)'), mqT = matchMedia('(max-width:1099px)');
// A phone is a phone in any orientation and in any host frame: it keeps the tab bar (HIG: on iPhone the tab bar stays at
// the bottom in landscape, with icons beside their labels) even when its viewport is wider than 767px.
const phoneDevice = (() => { try { return matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 600; } catch { return false; } })();
export const getLayout = () => (mqP.matches || phoneDevice ? 'phone' : mqT.matches ? 'tablet' : 'desktop');
export function useLayout() {
  const [l, set] = useState(getLayout());
  useEffect(() => { const f = () => set(getLayout()); mqP.addEventListener('change', f); mqT.addEventListener('change', f); return () => { mqP.removeEventListener('change', f); mqT.removeEventListener('change', f); }; }, []);
  return l;
}
export const isTouch = () => matchMedia('(hover:none)').matches;

// ---------- overlay manager (sheets, alerts, menus) ----------
let OV = [];
const ovSubs = new Set();
const setOV = (f) => { OV = f(OV); ovSubs.forEach((x) => x()); document.querySelector('.app')?.classList.toggle('sheet-open', OV.some((o) => o.sheet)); };
// One of each popup. Asking again for one that is already up — a double tap, a held shortcut — gives back the one on
// screen instead of stacking a second on top; a menu replaces whatever menu is open. A popup that is already on its
// way out does not count, so its button can bring it straight back.
const sig = (p) => { try { return JSON.stringify(p, (k, v) => (typeof v === 'function' ? 'ƒ' : v instanceof Element ? 'el' : v)); } catch { return null; } };
export function present(Comp, props = {}, opt = {}) {
  const s = opt.menu ? null : sig(props), same = s != null && OV.find((o) => o.Comp === Comp && !o.leaving && o.sig === s);
  if (same) return same.promise;
  if (opt.menu) OV.filter((o) => o.menu && !o.leaving).forEach((o) => o.close());
  const id = uid(); let entry;
  const promise = new Promise((res) => {
    const close = (v) => { setOV((o) => o.filter((x) => x.id !== id)); res(v); };
    entry = { id, Comp, props, close, sig: s, menu: !!opt.menu, sheet: opt.sheet !== false && !opt.menu };
  });
  entry.promise = promise; setOV((o) => [...o, entry]);
  return promise;
}
/** A popup calls this as it starts to close, so asking for it again opens a fresh one. */
export const leaving = (close) => { const o = OV.find((x) => x.close === close); if (o) o.leaving = true; };
export const popupOpen = (Comp) => OV.some((o) => !o.leaving && (!Comp || o.Comp === Comp));
export function Overlays() {
  const [, f] = useState(0);
  useEffect(() => { const x = () => f((n) => n + 1); ovSubs.add(x); return () => ovSubs.delete(x); }, []);
  return OV.map((o) => h(o.Comp, { key: o.id, ...o.props, close: o.close }));
}
const focusables = 'button:not([disabled]),[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
function useClosing(close, ms = 230, msPhone = 300) {
  const [closing, set] = useState(false);
  const done = useCallback((v) => { set(true); setTimeout(() => close(v), getLayout() === 'phone' ? msPhone : ms); }, [close]);
  return [closing, done];
}
// Overlays join the shared layer stack: only the top-most layer reacts to Escape/Tab, so an
// open popover (listbox, calendar, autocomplete) always closes before the sheet beneath it.
function useEsc(fn, ref) {
  const f = useRef(fn); f.current = fn;
  useEffect(() => {
    const prev = document.activeElement;
    const pop = pushLayer({ esc: () => f.current(), trap: ref });
    return () => { pop(); try { if (kbdMode()) prev?.focus?.({ preventScroll: true }); else document.activeElement?.blur?.(); } catch {} };
  }, []);
}

// Sheet: bottom sheet with drag-to-dismiss on iPhone, centred card on larger screens.
export function Sheet({ close, title, children, footer, cancel = 'Cancel', done, doneLabel = 'Done', doneDisabled, size, left, right, onClose, noPad }) {
  const ref = useRef(), ovRef = useRef(), dimRef = useRef(), mo = useRef(null), gone = useRef(false);
  const [closing, setClosing] = useState(false);
  const finish = useCallback((v) => {
    if (gone.current) return; gone.current = true; setClosing(true); leaving(close);
    const t = setTimeout(() => close(v), 1400 / (window.__ts || 1)); const end = () => { clearTimeout(t); close(v); };
    mo.current ? mo.current.close(end) : end();
  }, [close]);
  useLayoutEffect(() => { mo.current = sheetMotion(ref.current, dimRef.current, ovRef.current); mo.current.open(); return () => mo.current?.cleanup(); }, []);
  const [busy, setBusy] = useState(false);
  const dismiss = useCallback((v) => { onClose?.(); finish(v); }, [finish]);
  useEsc(() => dismiss(), ref);
  useEffect(() => { setTimeout(() => { const el = ref.current?.querySelector('[autofocus],.sheet-b input,.sheet-b textarea'); if (el && getLayout() !== 'phone') el.focus({ preventScroll: true }); }, 60); }, []);
  const drag = useRef(null);
  const onDown = (e) => {
    if (getLayout() !== 'phone' || e.target.closest('button,input,select,textarea,a')) return;
    drag.current = { y: e.clientY, t: Date.now(), dy: 0, raw: 0, v: 0, lt: performance.now() };
    ref.current.classList.add('drag');
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  // Pulling down follows the finger (resisting a pull upward); on release it finishes on UIKit's sheet spring with the finger's speed.
  const onMove = (e) => { const d = drag.current; if (!d) return; const raw = e.clientY - d.y, now = performance.now(); d.v = (raw - d.raw) / Math.max(1, now - d.lt) * 1000; d.raw = raw; d.lt = now; d.dy = raw >= 0 ? raw : -8 * Math.tanh(-raw / 40); ref.current.style.transform = `translateY(${d.dy.toFixed(1)}px)`; };
  const onUp = () => {
    const d = drag.current; if (!d) return; drag.current = null;
    const el = ref.current; el.classList.remove('drag'); const v = d.v || 0;
    const set = (y) => { if (el) el.style.transform = Math.abs(y) > 0.3 ? `translateY(${y.toFixed(1)}px)` : ''; };
    const sp = Spring(d.dy, set, 0.3);
    if (d.dy > 140 || (v > 700 && d.dy > 20)) { gone.current = true; onClose?.(); el.closest('.overlay')?.classList.add('closing', 'dragged'); sp.to(el.offsetHeight + 40, { response: 2 * Math.PI / 12.9, damping: 1, velocity: Math.max(v, 900), onRest: () => close() }); setTimeout(() => close(), 700); }
    else sp.to(0, { response: 2 * Math.PI / 12.9, damping: 0.845, velocity: v });
  };
  const doDone = async () => { if (!done) return dismiss(true); try { setBusy(true); const r = await done(); if (r !== false) dismiss(r ?? true); } catch (e) { toastError(e); } finally { setBusy(false); } };
  return (
    <div ref={ovRef} class={`overlay as-sheet ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div class="backdrop" ref={dimRef} onClick={() => dismiss()} />
      <div class={`sheet ${size || ''}`} ref={ref}>
        <div class="grabber" />
        <div class="sheet-h" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          {left !== undefined ? left : cancel && <button type="button" class="sh-btn glassy" aria-label={cancel} data-tip={cancel} onClick={() => dismiss()}><Icon name="x" size={20} sw={2.2} /></button>}
          <div class="st">{title}</div>
          <div class="end row">{right}{(done || doneLabel) && right === undefined && <button type="button" class={`sh-btn sh-done ${busy ? 'loading' : ''}`} aria-label={doneLabel} data-tip={doneLabel} disabled={doneDisabled || busy} onClick={doDone}>{busy ? <span class="spinner" /> : <Icon name="check" size={21} sw={2.4} />}</button>}</div>
        </div>
        <div class="sheet-b" style={noPad ? 'padding:0' : ''} onFocusIn={(e) => { if (getLayout() === 'phone' && e.target.matches('input,textarea')) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320); }}>{children}</div>
        {footer && <div class="sheet-f">{footer}</div>}
      </div>
    </div>
  );
}

// Alert (UIAlertController on iOS 26, measured). Use confirmBox() since window.confirm is unavailable.
// Touch an action and slide to another before lifting to change your mind; the alert never dismisses from the dim.
function AlertBox({ close, title, message, actions, soft }) {
  const ref = useRef(), am = useRef(), done = useRef(false), drag = useRef(null);
  const [closing, setClosing] = useState(false);
  const finish = useCallback((v) => { if (done.current) return; done.current = true; setClosing(true); leaving(close); const t = setTimeout(() => close(v), 600); am.current ? am.current.close(() => { clearTimeout(t); close(v); }) : close(v); }, [close]);
  useEsc(() => finish(false), ref);
  useLayoutEffect(() => { am.current = alertMotion(ref.current); am.current.open(); }, []);
  useEffect(() => { setTimeout(() => { if (kbdMode()) ref.current?.querySelector('button.primary,button.destructive,button')?.focus(); }, 40); }, []);
  const hl = (b) => { ref.current.querySelectorAll('.alert-acts button').forEach((x) => { const on = x === b; if (on && !x.classList.contains('hl')) haptic(); x.classList.toggle('hl', on); x.style.scale = on ? `${((x.offsetWidth + 4) / x.offsetWidth).toFixed(4)} ${((x.offsetHeight + 4) / x.offsetHeight).toFixed(4)}` : ''; }); };
  const at = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el?.closest ? el.closest('.alert-acts button') : null; };
  const down = (e) => { if (e.button > 0) return; const b = at(e); if (!b) return; drag.current = { id: e.pointerId }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} hl(b); };
  const move = (e) => { if (drag.current?.id === e.pointerId) hl(at(e)); };
  const up = (e) => { const d = drag.current; if (!d || d.id !== e.pointerId) return; drag.current = null; const b = ref.current.querySelector('.alert-acts button.hl'); hl(null); if (b && e.type === 'pointerup') { const i = [...b.parentElement.children].indexOf(b); d.chose = true; finish(actions[i]?.value); } };
  return (
    <div class={`overlay alert-ov ${closing ? 'closing' : ''}`} role="alertdialog" aria-modal="true" aria-label={title}>
      <div class="backdrop" onClick={() => soft && finish(null)} />
      <div class="alert glass-strong" ref={ref}>
        <div class="alert-b"><h3>{title}</h3>{message && <p>{message}</p>}</div>
        <div class={`alert-acts ${actions.length === 2 ? 'two' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {actions.map((a) => <button type="button" class={a.style || ''} onClick={(e) => { if (e.detail === 0) finish(a.value); }}>{a.label}</button>)}
        </div>
      </div>
    </div>
  );
}
export const confirmBox = ({ title, message, ok = 'OK', cancel = 'Cancel', destructive }) =>
  present(AlertBox, { title, message, actions: [{ label: cancel, value: false }, { label: ok, value: true, style: destructive ? 'destructive' : 'primary' }] }, { sheet: false });
export const alertBox = (title, message) => present(AlertBox, { title, message, actions: [{ label: 'OK', value: true, style: 'primary' }] }, { sheet: false });
export const chooseBox = (title, message, options) => present(AlertBox, { title, message, soft: true, actions: [...options, { label: 'Cancel', value: null }] }, { sheet: false });

// Pull-down / context menus (UIKit iOS 26, measured): the menu grows out of its button as one glass — the button
// shrinks and melts in, the menu swells from a circle and settles with a little sag. Press a menu button and slide
// onto a row, lift to choose.
function MenuLayer({ close, items, x, y, anchor, press }) {
  const ref = useRef(), inner = useRef(), mm = useRef(), done = useRef(false), drag = useRef(press ? { id: press.id, x: press.x, y: press.y, moved: false } : null);
  const [closing, setClosing] = useState(false);
  const tRef = useRef(0);
  const finish = useCallback((after) => {
    if (done.current) return; done.current = true; setClosing(true); leaving(close); drag.current = null;
    tRef.current = setTimeout(() => { mm.current?.restore?.(); close(); }, 900 / (window.__ts || 1)); const end = () => { clearTimeout(tRef.current); close(); };
    mm.current ? mm.current.close(end) : end(); if (after) setTimeout(after, 10);
  }, [close]);
  useEffect(() => {
    if (!anchor) return;
    const api = { closing: () => done.current && !!mm.current, reopen: () => { if (!done.current) return; clearTimeout(tRef.current); done.current = false; setClosing(false); mm.current.open(true); haptic(); } };
    LIVE_MENUS.set(anchor, api); return () => { if (LIVE_MENUS.get(anchor) === api) LIVE_MENUS.delete(anchor); };
  }, []);
  useEsc(() => finish(), ref);
  useEffect(() => () => mm.current?.restore?.(), []);
  useLayoutEffect(() => {
    const m = ref.current, n = inner.current, W = document.documentElement.clientWidth, H = innerHeight, phone = getLayout() === 'phone';
    if (anchor && anchor.isConnected && anchor.offsetWidth > 170) n.style.minWidth = Math.min(anchor.offsetWidth, 320) + 'px';
    const mw = n.offsetWidth, mh = n.offsetHeight; let left, top, src;
    if (anchor && anchor.isConnected) {
      // the button becomes the menu: it grows out of the button's own shape (never from a dot) and shrinks back into it
      const r = anchor.getBoundingClientRect(), right = r.left + r.width / 2 > W / 2;
      src = { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, w: r.width };
      left = right ? r.right - mw : r.left; top = r.top;
      if (top + mh > H - 8) top = Math.max(8, r.bottom - mh);
    } else {
      left = x + mw > W - 8 ? x - mw : x; top = y + mh > H - 8 ? Math.max(8, y - mh) : y;
      src = { x: Math.max(left, Math.min(x, left + mw)), y: Math.max(top, Math.min(y, top + mh)), w: mw * 0.4, h: mh * 0.3 };
    }
    left = Math.round(Math.max(8, Math.min(left, W - mw - 8))); top = Math.round(Math.max(8, Math.min(top, H - mh - 8)));
    mm.current = menuMorph(m, n, src, { x: left, y: top, w: mw, h: mh, r: phone ? 34 : 23 }, anchor && anchor.isConnected ? anchor : null, { hide: true });
    mm.current.open(); haptic();
    // the menu now sits over its button, so the tap that opened it must not land on the row that took the button's place
    if (press) {
      let moved = false; const mv = (e) => { if (e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) moved = true; };
      const off = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', pu, true); removeEventListener('click', ck, true); };
      const pu = (e) => { if (e.pointerId === press.id) setTimeout(off, 400); };
      const ck = (e) => { off(); if (e.isTrusted && !moved) { e.preventDefault(); e.stopPropagation(); } };
      addEventListener('pointermove', mv, true); addEventListener('pointerup', pu, true); addEventListener('click', ck, true); setTimeout(off, 4000);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => m.classList.remove('pre')));
    setTimeout(() => { if (kbdMode()) m.querySelector('.mi')?.focus({ preventScroll: true }); }, 60);
  }, []);
  // slide from the button onto a row and lift to choose it
  useEffect(() => {
    const hi = (b) => ref.current?.querySelectorAll('.mi').forEach((x) => { const on = x === b; if (on && !x.classList.contains('hl')) haptic(); x.classList.toggle('hl', on); });
    const mv = (e) => { const d = drag.current; if (!d || e.pointerId !== d.id) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true; if (!d.moved) return; const el = document.elementFromPoint(e.clientX, e.clientY); const b = el?.closest ? el.closest('.mi') : null; hi(b && !b.disabled && ref.current?.contains(b) ? b : null); };
    const up = (e) => {
      const d = drag.current; if (!d || e.pointerId !== d.id) return; drag.current = null; const b = ref.current?.querySelector('.mi.hl'); hi(null); if (d.moved && b && e.type === 'pointerup') b.click();
    };
    addEventListener('pointermove', mv, { passive: true }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, []);
  const key = (e) => {
    const els = [...ref.current.querySelectorAll('.mi:not(:disabled)')]; const i = els.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  };
  return (
    <div class={`menu-layer ${closing ? 'closing' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) finish(); }} onContextMenu={(e) => { e.preventDefault(); finish(); }}>
      <div class="menu glass-strong pre" ref={ref} role="menu" onKeyDown={key}>
        <div class="mm-skin" aria-hidden="true" /><div class="mm-ghost-slot" aria-hidden="true" />
        <div class="menu-in" ref={inner}>
          {items.filter(Boolean).map((it) => it.sep ? <div class="msep" /> : it.header ? <div class="mlabel">{it.header}</div> : (
            <button role="menuitem" class={`mi ${it.danger ? 'danger' : ''}`} disabled={it.disabled} style={it.disabled ? 'opacity:.4' : ''} onClick={() => finish(it.onClick)}>
              {it.checked !== undefined && <span class="chk">{it.checked && <Icon name="check" size={15} sw={2.4} />}</span>}
              <span class="grow ellip">{it.label}</span>{it.icon && <Icon name={it.icon} size={18} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
// On a phone, a menu that is a list of choices (a filter, a sort, a long list) rises as a drawer from the bottom where a
// thumb can reach every row, grouped like a settings list with the chosen ones ticked. Drag it down or tap the page to
// put it away; choosing a row closes it.
function MenuDrawer({ close, items, title }) {
  const ref = useRef(), done = useRef(false), dg = useRef(null), [closing, setClosing] = useState(false), t0 = useRef(performance.now());
  const finish = (after) => { if (done.current) return; done.current = true; setClosing(true); leaving(close); setTimeout(() => { close(); after?.(); }, 230); };
  useEsc(() => finish(), ref);
  const dStart = (e) => { dg.current = { y: e.clientY, dy: 0, v: 0, t: performance.now() }; ref.current.classList.add('drag'); e.currentTarget.setPointerCapture(e.pointerId); };
  const dMove = (e) => { const d = dg.current; if (!d) return; const dy = Math.max(0, e.clientY - d.y), now = performance.now(); d.v = (dy - d.dy) / Math.max(1, now - d.t) * 1000; d.dy = dy; d.t = now; ref.current.style.transform = `translateY(${dy}px)`; };
  const dEnd = () => { const d = dg.current; if (!d) return; dg.current = null; const el = ref.current; el.classList.remove('drag'); if (d.dy > el.offsetHeight / 3 || (d.v > 650 && d.dy > 24)) { el.style.setProperty('--from', d.dy + 'px'); finish(); } else el.style.transform = ''; };
  const groups = []; let g = null;
  for (const it of items.filter(Boolean)) { if (it.sep || it.header || !g) { g = { label: it.header || '', rows: [] }; groups.push(g); } if (!it.sep && !it.header) g.rows.push(it); }
  return <div class={`overlay pal-dr md-ov ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label={title || 'Options'}>
    <div class="backdrop" onClick={() => performance.now() - t0.current > 400 && finish()} />
    <div class="mdrawer" ref={ref}>
      <div class="md-h" onPointerDown={dStart} onPointerMove={dMove} onPointerUp={dEnd} onPointerCancel={dEnd}><span class="grabber" aria-hidden="true" />{title && <div class="md-t">{title}</div>}</div>
      <div class="md-b" role="menu">{groups.filter((x) => x.rows.length).map((x, gi) => <div class="md-grp" style={`--i:${gi}`}>{x.label && <div class="md-g">{x.label}</div>}<div class="md-card">
        {x.rows.map((it) => <button type="button" role={it.checked !== undefined ? 'menuitemradio' : 'menuitem'} aria-checked={it.checked !== undefined ? !!it.checked : undefined} class={`md-i ${it.danger ? 'danger' : ''} ${it.checked ? 'on' : ''}`} disabled={it.disabled} onClick={() => { haptic(); finish(it.onClick); }}>
          {it.icon && <Icon name={it.icon} size={20} />}<span class="grow">{it.label}</span>{it.checked !== undefined && <span class="md-chk">{it.checked && <Icon name="check" size={18} sw={2.6} />}</span>}</button>)}
      </div></div>)}</div>
    </div>
  </div>;
}
// a menu still shrinking back into its button reopens from where it is when the button is pressed again
const LIVE_MENUS = new Map();
export const openMenu = (e, items, press) => {
  const anchor = e?.currentTarget instanceof Element && !(e.type === 'contextmenu') ? e.currentTarget : null;
  const live = anchor && LIVE_MENUS.get(anchor);
  if (live && live.closing()) { live.reopen(); return Promise.resolve(); }
  const its = (items || []).filter(Boolean);
  if (getLayout() === 'phone' && (its.some((i) => i.header || i.checked !== undefined) || its.filter((i) => !i.sep).length > 6))
    return present(MenuDrawer, { items: its, title: anchor?.getAttribute('aria-label') || '' }, { sheet: false });
  return present(MenuLayer, { items, anchor, press, x: e?.clientX ?? innerWidth / 2, y: e?.clientY ?? innerHeight / 2 }, { sheet: false, menu: true });
};
// Menu buttons open on touch down, like UIKit's pull-down buttons, so you can slide straight onto a row.
export function MenuButton({ items, icon = 'more', label = 'More', class: cls = 'icon-btn', children }) {
  const t = useRef(0);
  const get = () => (typeof items === 'function' ? items() : items);
  return <button type="button" class={cls} aria-label={label} data-tip={label} aria-haspopup="menu" data-nopress
    onPointerDown={(e) => { if (e.button > 0) return; e.stopPropagation(); t.current = Date.now(); openMenu({ currentTarget: e.currentTarget, clientX: e.clientX, clientY: e.clientY, type: 'pointerdown' }, get(), { id: e.pointerId, x: e.clientX, y: e.clientY }); }}
    onClick={(e) => { e.stopPropagation(); if (Date.now() - t.current < 900) return; openMenu(e, get()); }}>{children || <Icon name={icon} size={22} />}</button>;
}

// ---------- Toasts (Dynamic Island style) ----------
let TS = [];
const tSubs = new Set();
const setTS = (f) => { TS = f(TS); tSubs.forEach((x) => x()); };
const TT = new Map();
const arm = (id, ms) => { clearTimeout(TT.get(id)); TT.set(id, setTimeout(() => dismissToast(id), ms)); };
export function toast(text, { icon = 'checkCircle', color = 'var(--green)', undo, action, duration = 2600, file, busy } = {}) {
  const id = uid();
  // the same message twice in a row is one toast that stays up longer, not two stacked
  const same = TS.find((x) => !x.out && x.text === text && !x.undo && !undo);
  if (same) { setTS((t) => t.map((x) => (x.id === same.id ? { ...x, n: (x.n || 1) + 1 } : x))); arm(same.id, duration); return () => dismissToast(same.id); }
  const live = TS.filter((x) => !x.out);
  if (live.length >= 3) dismissToast(live[0].id);
  setTS((t) => [...t, { id, text, icon, color, undo, action, file, busy, ms: undo || action ? 6000 : duration }]);
  arm(id, undo || action ? 6000 : duration);
  return () => dismissToast(id);
}
function dismissToast(id) { clearTimeout(TT.get(id)); TT.delete(id); if (!TS.some((x) => x.id === id && !x.out)) return; setTS((t) => t.map((x) => (x.id === id ? { ...x, out: true } : x))); setTimeout(() => setTS((t) => t.filter((x) => x.id !== id)), 420); }
export const toastError = (e) => { console.warn(e); toast(e instanceof ValidationError || e?.message ? e.message : 'Something went wrong', { icon: 'warn', color: 'var(--orange)', duration: 3600 }); };
export function Toasts() {
  const [, f] = useState(0);
  useEffect(() => { const x = () => f((n) => n + 1); tSubs.add(x); return () => tSubs.delete(x); }, []);
  // each toast sits in a slot that folds shut as it leaves, so the ones left glide together instead of jumping;
  // pointing at a toast holds it on screen
  return <div class="toasts" role="status" aria-live="polite">{TS.map((t) => (
    <div key={t.id} class={`toast-w ${t.out ? 'out' : ''}`}><div class={`toast ${t.out ? 'out' : ''} ${t.file ? 'file' : ''} ${t.busy ? 'busy' : ''}`} style={`--c:${t.color}`}
      onMouseEnter={() => { if (!t.out) clearTimeout(TT.get(t.id)); }} onMouseLeave={() => { if (!t.out) arm(t.id, 1800); }}>
      <span class="tico">{t.busy ? <span class="spinner" style="width:18px;height:18px" /> : <Icon name={t.icon} size={20} sw={2} />}{t.file && <i class="tdl"><Icon name="arrowR" size={10} sw={3} /></i>}</span><span class="tx">{t.text}</span>{t.n > 1 && <span key={t.n} class="toast-n num-pop">×{t.n}</span>}
      {t.undo && <button onClick={() => { t.undo(); dismissToast(t.id); }}>Undo</button>}
      {t.action && <button onClick={() => { t.action.fn(); dismissToast(t.id); }}>{t.action.label}</button>}
    </div></div>))}</div>;
}

// ---------- Page ----------
export const PageCtx = createContext({ sub: false });
export function Page({ title, subtitle, back, backLabel = 'Back', actions, children, narrow, noLT, ltExtra, class: cls = '', bodyClass = '', titleIcon }) {
  const [scrolled, set] = useState(false);
  const wide = useLayout() !== 'phone';
  // the page the app opens on shows everything at once (no staggered entrance while the splash lifts)
  const instant = useRef(!document.documentElement.classList.contains('settled')).current;
  const onScroll = (e) => { const s = e.currentTarget.scrollTop > (noLT ? 2 : 34); if (s !== scrolled) set(s); };
  // The bar's buttons float in one place and never move; the title scrolls away underneath them.
  const navHidden = false;
  const nbRef = useRef();
  // iOS 26 navigation bar items on a phone (measured): glass at the bar's top, 44pt tall; the back button a 44pt circle with
  // the chevron alone; icons side by side share one capsule, a text item has its own; glyphs in the label colour.
  const dress = () => {
    const nb = nbRef.current; if (!nb) return; const sec = nb.parentElement;
    const groups = [nb.querySelector('.nav-actions')].filter(Boolean);
    // the title row keeps clear of the floating buttons
    const na = groups[0], w = na ? Math.ceil(na.getBoundingClientRect().width) : 0; if (sec && sec._naw !== w) { sec._naw = w; sec.style.setProperty('--na-w', w + 'px'); }
    // only ever write a class that is actually changing: an unchanged write still wakes every observer of the bar
    const setC = (el, c, on) => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
    const bk = nb.querySelector(':scope>.back'); if (bk) setC(bk, 'glassy', true);
    for (const acts of groups) {
      const kids = [...acts.children].filter((c) => c.offsetWidth || c.offsetHeight);
      const allIcons = kids.length > 0 && kids.every((c) => c.classList.contains('icon-btn'));
      setC(acts, 'nb-group', allIcons); setC(acts, 'glass', allIcons);
      for (const c of kids) { if (c.classList.contains('seg') || c.classList.contains('seg-scroll')) continue; setC(c, 'nb-item', !allIcons); setC(c, 'glassy', !allIcons && !c.classList.contains('filled')); }
    }
  };
  useLayoutEffect(dress);
  // a button that re-renders on its own (busy, done) rewrites its class list; put the bar styling back straight away
  useEffect(() => {
    const nb = nbRef.current; if (!nb) return;
    let busy = false;
    const mo = new MutationObserver(() => { if (busy) return; busy = true; try { dress(); } finally { mo.takeRecords(); busy = false; } });
    mo.observe(nb, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return (
    <section class={`page ${scrolled ? 'scrolled' : ''} ${back ? 'sub' : ''} ${noLT ? 'nolt' : ''} ${instant ? 'instant' : ''} ${cls}`}>
      <header class="navbar" ref={nbRef}>
        {back && <button type="button" class="back" onClick={back} aria-label={`Back to ${backLabel}`}><Icon name="chevL" size={26} sw={2.1} /><span>{backLabel}</span></button>}
        <div class="nav-title" aria-hidden={!scrolled}>{title}</div>
        <div class="nav-actions" inert={navHidden || undefined} aria-hidden={navHidden || undefined}>{actions}</div>
      </header>
      <div class="scroller" onScroll={onScroll}>
        {!noLT && <div class={`lt ${narrow ? 'narrow' : ''}`}><div class="grow" style="min-width:0">{titleIcon}<h1 class="t-lt">{title}</h1>{subtitle && <div class="subtitle">{subtitle}</div>}</div>{ltExtra && <div class="lt-actions">{ltExtra}</div>}</div>}
        {noLT && <div class="nolt-pad" />}
        <div class={`content ${narrow ? 'narrow' : ''} ${bodyClass}`}>{children}</div>
      </div>
    </section>
  );
}

// Detail-page tab panels: the first panel arrives with the page; every later switch animates its sections in.
export function usePanel(tab) {
  const prev = useRef(); const switched = useRef(false);
  if (prev.current !== undefined && prev.current !== tab) switched.current = true;
  prev.current = tab;
  return switched.current ? 'panel anim' : 'panel';
}

// ---------- Buttons ----------
const ICON_NAMES = { trash: 'Delete', pencil: 'Edit', plus: 'Add', xCircle: 'Clear', share: 'Share', more: 'More', send: 'Send', copy: 'Copy', download: 'Download' };
export function Btn({ children, icon, kind = 'gray', size, block, onClick, disabled, title, type = 'button', class: cls = '', iconRight, successText }) {
  const [st, set] = useState('idle');
  const alive = useRef(true);
  useEffect(() => () => (alive.current = false), []);
  const click = async (e) => {
    if (!onClick || st === 'loading') return;
    let r;
    try { r = onClick(e); } catch (err) { return toastError(err); }
    if (r && typeof r.then === 'function') {
      const t = setTimeout(() => alive.current && set('loading'), 150);
      try { await r; clearTimeout(t); if (alive.current) { set(successText ? 'done' : 'idle'); if (successText) setTimeout(() => alive.current && set('idle'), 1400); } }
      catch (err) { clearTimeout(t); alive.current && set('idle'); toastError(err); }
    }
  };
  return (
    <button type={type} data-tip={title} aria-label={!children ? title || ICON_NAMES[icon] || icon : undefined} aria-busy={st === 'loading'} class={`btn ${kind} ${size || ''} ${block ? 'block' : ''} ${!children ? 'icon' : ''} ${st === 'loading' ? 'loading' : ''} ${st === 'done' ? 'done' : ''} ${cls}`} disabled={disabled} onClick={click}>
      {icon && !iconRight && st !== 'done' && <Icon name={icon} size={size === 'lg' ? 20 : 17} sw={2} />}
      {st === 'done' ? <><Icon name="check" size={17} sw={2.4} /><span class="lbl">{successText}</span></> : children && <span class="lbl">{children}</span>}
      {icon && iconRight && <Icon name={icon} size={16} sw={2} />}
      {st === 'loading' && <span class="spin spinner" />}
    </button>
  );
}
export const IconBtn = ({ icon, label, onClick, class: cls = '', size = 22, disabled, style, tip = true }) => <button type="button" class={`icon-btn ${cls}`} aria-label={label} data-tip={tip ? label : undefined} onClick={onClick} disabled={disabled} style={style}><Icon name={icon} size={size} /></button>;

// ---------- Inputs ----------
export function Field({ label, error, hint, children, class: cls = '' }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const f = ref.current; if (!f || !label) return;
    // the control is named by its label, whether the label is plain text or has extras (a required star)
    const text = typeof label === 'string' ? label : (f.querySelector(':scope>label')?.textContent || '').replace(/\s*\*\s*$/, '').trim();
    const c = f.querySelector('input:not([type=hidden]),textarea,select,button,[role=combobox]');
    if (text && c && !c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby')) c.setAttribute('aria-label', text);
  });
  return <div class={`field ${cls}`} ref={ref}>{label && <label>{label}</label>}{children}{error && <div class="ferr" role="alert">{error}</div>}{hint && !error && <div class="fhint">{hint}</div>}</div>;
}
export function fmtPhoneAU(v) {
  const raw = String(v || '').trim(); if (!raw) return raw;
  let d = raw.replace(/[^\d+]/g, ''); if (d.startsWith('+61')) d = '0' + d.slice(3); else if (d.startsWith('61') && d.length === 11) d = '0' + d.slice(2);
  if (/^0[45]\d{8}$/.test(d)) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (/^0[2378]\d{8}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (/^1[38]00\d{6}$/.test(d)) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (/^13\d{4}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}`;
  return raw;
}
const DOMAINS = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'bigpond.com', 'bigpond.net.au', 'live.com.au', 'outlook.com.au', 'hotmail.com.au', 'yahoo.com.au', 'optusnet.com.au', 'tpg.com.au', 'iinet.net.au'];
const lev = (a, b) => { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
export function emailFix(v) {
  const m = /^([^@\s]+)@([^@\s]+\.[a-z.]{2,})$/i.exec(String(v || '').trim()); if (!m) return null;
  const dom = m[2].toLowerCase(); if (DOMAINS.includes(dom) || /^(mail|me|mac|live|msn|aol|ymail|gmx|zoho|proton|protonmail|fastmail|hey)\.(com|me|net)(\.au)?$/.test(dom) || /\.(gov|edu|org|net)\.au$/.test(dom)) return null;
  let best = null, bd = 3; for (const x of DOMAINS) { const k = lev(dom, x); if (k < bd) { bd = k; best = x; } }
  return best && bd <= 2 ? `${m[1]}@${best}` : null;
}
export function Input({ value, onChange, type = 'text', placeholder, error, autofocus, min, max, step, inputmode, class: cls = '', disabled, onKeyDown, maxLength = 500, onBlur, autocomplete, suggest, label, stepper }) {
  const ref = useRef();
  if (type === 'date' || type === 'datetime-local') return <DateField value={value} onChange={onChange} time={type !== 'date'} disabled={disabled} error={error} />;
  if (type === 'number') return <NumInput value={value} onChange={onChange} min={min} max={max} step={step ? Number(step) : 1} decimals={inputmode === 'numeric' ? 0 : 2} disabled={disabled} class={`${error ? 'err' : ''} ${cls}`} label={label} stepper={stepper} />;
  // a phone number is tidied into the usual Australian grouping when you leave the field; an email with a common
  // domain typo offers the fix underneath
  const blur = (e) => {
    if (type === 'tel') { const f = fmtPhoneAU(e.currentTarget.value); if (f !== e.currentTarget.value) onChange?.(f); }
    if (type === 'email') { const t = (e.currentTarget.value || '').trim(); if (t !== e.currentTarget.value) onChange?.(t); }
    onBlur?.(e);
  };
  const fix = type === 'email' ? emailFix(value) : null;
  return <>
    <input ref={ref} class={`input ${error ? 'err' : ''} ${cls}`} type={type} value={value ?? ''} placeholder={placeholder} autofocus={autofocus} inputMode={inputmode || (type === 'tel' ? 'tel' : type === 'email' ? 'email' : undefined)} disabled={disabled} maxLength={maxLength} autocomplete={suggest ? "off" : autocomplete || 'off'} spellcheck={type === 'text'} aria-label={label} aria-invalid={!!error} onKeyDown={onKeyDown} onBlur={blur}
      onInput={(e) => onChange?.(e.currentTarget.value)} />
    {suggest && <Suggest input={ref} items={suggest} value={value ?? ''} onPick={(v) => onChange?.(v)} />}
    {fix && <button type="button" class="efix" onClick={() => onChange?.(fix)}>Did you mean <b>{fix}</b>?</button>}
  </>;
}
export function Search({ value, onChange, placeholder = 'Search', autofocus, class: cls = '' }) {
  return <div class={`input-wrap search-box ${cls}`}><Icon name="search" size={17} /><input class="input search" type="text" role="searchbox" enterKeyHint="search" autocomplete="off" spellcheck={false} placeholder={placeholder} value={value} autofocus={autofocus} onInput={(e) => onChange(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.stopPropagation(); onChange(''); } }} aria-label={placeholder} /><button type="button" class={`clear ${value ? 'on' : ''}`} tabIndex={value ? 0 : -1} aria-label="Clear search" onClick={() => onChange('')}><Icon name="xCircle" size={17} /></button></div>;
}
// UISwitch on iOS 26 (measured): 63 x 28 track, a 37 x 24 white thumb inset 2pt with 22pt of travel. Touched, the thumb
// lifts into the small liquid lens (58 x 38.33, clear, the track seen through it); dragged it follows the finger 1:1 and
// on release it lands on the side it is nearer; a tap flips it.
export function Toggle({ on, onChange, label, disabled }) {
  const ref = useRef(), st = useRef({ on, onChange });
  st.current.on = on; st.current.onChange = onChange;
  useEffect(() => {
    const sw = ref.current; if (!sw) return; const knob = sw.firstChild; let d = null, ptr = 0, dropT = 0;
    const lift = (v) => { clearTimeout(dropT); sw.classList.toggle('held', v); };
    const settle = (ms) => { clearTimeout(dropT); dropT = setTimeout(() => sw.classList.remove('held'), ms); };
    const down = (e) => { if (e.button > 0 || sw.disabled) return; ptr = Date.now(); d = { id: e.pointerId, x0: e.clientX, on: !!st.current.on, moved: false, x: st.current.on ? 22 : 0 }; lift(true); try { sw.setPointerCapture(e.pointerId); } catch {} };
    const move = (e) => { if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.x0; if (!d.moved && Math.abs(dx) > 5) { d.moved = true; sw.classList.add('drag'); } if (!d.moved) return;
      /* past either end the knob gives a few pixels and no more, however far the pointer goes */
      const rb = (o) => Math.sign(o) * 4 * (1 - 1 / (1 + Math.abs(o) / 16));
      let x = (d.on ? 22 : 0) + dx; x = x < 0 ? rb(x) : x > 22 ? 22 + rb(x - 22) : x; d.x = Math.max(0, Math.min(22, x));
      knob.style.transform = `translateX(${x.toFixed(1)}px)`; sw.style.setProperty('--p', (d.x / 22).toFixed(3)); };
    const up = (e) => { if (!d || e.pointerId !== d.id) return; const dd = d; d = null; sw.classList.remove('drag'); knob.style.removeProperty('transform'); sw.style.removeProperty('--p'); ptr = Date.now();
      if (e.type !== 'pointerup') { settle(0); return; } const next = dd.moved ? dd.x > 11 : !dd.on;
      if (next !== !!st.current.on) { haptic(); st.current.onChange(next); } settle(dd.moved ? 120 : 260); };
    const click = (e) => { e.stopPropagation(); if (Date.now() - ptr < 600) { e.preventDefault(); return; } st.current.onChange(!st.current.on); };
    sw.addEventListener('pointerdown', down); sw.addEventListener('pointermove', move); sw.addEventListener('pointerup', up); sw.addEventListener('pointercancel', up); sw.addEventListener('click', click);
    return () => { clearTimeout(dropT); sw.removeEventListener('pointerdown', down); sw.removeEventListener('pointermove', move); sw.removeEventListener('pointerup', up); sw.removeEventListener('pointercancel', up); sw.removeEventListener('click', click); };
  }, []);
  return <button ref={ref} type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} class={`toggle ${on ? 'on' : ''}`}><span class="knob" /></button>;
}
export const Check = ({ on, onChange, c, label, square }) => <button role="checkbox" aria-checked={!!on} aria-label={label || 'Toggle'} class={`check ${on ? 'on' : ''} ${square ? 'sq' : ''}`} style={c ? `--c:${c}` : ''} onClick={(e) => { e.stopPropagation(); onChange(!on); }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></button>;
export function Segmented({ options, value, onChange, block, class: cls = '', size }) {
  const ref = useRef(), ctl = useRef(), live = useRef({});
  const menu = false;
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const idx = Math.max(0, opts.findIndex((o) => o.value === value));
  const sig = opts.map((o) => `${o.label}${o.count ?? ''}`).join();
  live.current = { idx, opts, onChange };
  // UISegmentedControl (iOS 26): tap another segment and the selection slides there on release; press the selection
  // and it lifts into a lens that follows the finger along the track and drops onto the segment under it.
  useLayoutEffect(() => {
    const root = ref.current; if (menu || !root) return;
    const c = LensCtl(root, { items: () => Array.from(root.querySelectorAll(':scope>button')), itemSel: 'button', thumb: root.querySelector('.seg-thumb'), drop: root.querySelector('.seg-drop'), ox: 12, oy: 8,
      selected: () => live.current.idx,
      select: (i, el) => { if (el.closest('.seg-scroll')) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); const o = live.current.opts[i]; if (o) live.current.onChange(o.value); } });
    ctl.current = c; c.place(false);
    const ro = new ResizeObserver(() => c.place(true)); ro.observe(root);
    return () => { ro.disconnect(); c.destroy(); ctl.current = null; };
  }, [menu]);
  useLayoutEffect(() => { ctl.current?.place(true); }, [idx, sig, opts.length]);
  // in a sideways-scrolling row, a soft fade marks that more options sit past the edge (until it is scrolled)
  useEffect(() => {
    const sc = ref.current?.parentElement; if (!sc || !sc.classList.contains('seg-scroll')) return;
    const upd = () => { const x = sc.scrollLeft; sc.style.setProperty('--sx', x + 'px'); sc.classList.toggle('ovf-r', x + sc.clientWidth < sc.scrollWidth - 2); sc.classList.toggle('ovf-l', x > 2); };
    const ro = new ResizeObserver(upd); ro.observe(sc); ro.observe(ref.current); sc.addEventListener('scroll', upd, { passive: true }); upd();
    return () => { ro.disconnect(); sc.removeEventListener('scroll', upd); };
  }, []);
  return <div class={`seg ${block ? 'block' : ''} ${cls}`} ref={ref} role="tablist" style={size === 'lg' ? 'height:36px' : ''}>
    <span class="seg-thumb" aria-hidden="true" />
    {opts.map((o) => <button type="button" role="tab" aria-selected={o.value === value} aria-label={!o.label ? o.title || o.aria || String(o.value) : undefined} title={!o.label ? o.title || undefined : undefined} class={o.value === value ? 'on' : ''} onClick={(e) => { const b = e.currentTarget; if (b.closest('.seg-scroll')) b.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); onChange(o.value); }}>{o.icon && <Icon name={o.icon} size={15} />}{o.label}{o.count != null && <span class="muted" style="font-weight:500">{o.count}</span>}</button>)}
    <span class="seg-drop" aria-hidden="true" />
  </div>;
}
export const Stepper = ({ value, onChange, min = 0, max = 99 }) => <div class="stepper"><button type="button" aria-label="Decrease" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><span>−</span></button><i /><button type="button" aria-label="Increase" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}><span>+</span></button></div>;

// ---------- Display ----------
// A person: their photo if they have one, otherwise initials on a tint of their colour. A placeholder name ("Owner")
// shows a person silhouette instead of a lone letter.
const GENERIC = /^(owner|admin|manager|technician|me|you|user|staff|team member)?$/i;
// long lists draw what fits on screen first and the rest a moment later, so opening a page never stalls on a slow phone
export function useIdleLimit(first, all) {
  const [n, setN] = useState(first);
  useEffect(() => {
    if (n >= all) return;
    const ric = window.requestIdleCallback || ((f) => setTimeout(f, 60)), cic = window.cancelIdleCallback || clearTimeout;
    const id = ric(() => setN((x) => Math.min(all, x + first)), { timeout: 500 });
    return () => cic(id);
  }, [n]);
  return n;
}
export function Avatar({ name, size = 32, c, photo, m }) {
  if (m) { name = name || m.name; c = c || m.color; photo = photo || m.photo; }
  const url = useFileUrl(photo || null);
  const generic = GENERIC.test(String(name || '').trim());
  return <span class={`avatar ${url ? 'ph' : ''}`} style={`width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;--c:${c || colorFor(name || '')}`} aria-hidden="true">
    {url ? <img src={url} alt="" draggable={false} /> : generic ? <Icon name="person" size={Math.round(size * 0.56)} sw={2} /> : initials(name)}</span>;
}
export const Pill = ({ c, children, dot, lg }) => <span class={`pill ${dot ? 'pd' : ''} ${lg ? 'lg' : ''}`} style={c ? `--c:${c}` : ''}>{children}</span>;
export const Ico = ({ name, c, soft, round, size, isz }) => <span class={`ico ${soft ? 'soft' : ''} ${round ? 'round' : ''} ${size || ''}`} style={c ? `--c:${c}` : ''}><Icon name={name} size={isz || (size === 'lg' ? 24 : size === 'xl' ? 34 : 18)} sw={soft ? 1.8 : 2} /></span>;
export function Empty({ icon = 'inbox', title, message, action }) {
  return <div class="empty"><Art name={icon} /><h3>{title}</h3>{message && <p>{message}</p>}{action && <div class="mt8">{action}</div>}</div>;
}
export const Skeleton = ({ rows = 6 }) => <div class="list">{Array.from({ length: rows }).map(() => <div class="lr"><div class="skel" style="width:30px;height:30px;border-radius:8px" /><div class="grow"><div class="skel" style="height:12px;width:45%" /><div class="skel mt8" style="height:10px;width:28%" /></div></div>)}</div>;
export const Card = ({ title, action, children, pad, class: cls = '', style }) => <div class={`card ${pad ? 'pad' : ''} ${cls}`} style={style}>{title && <div class="card-h"><h3>{title}</h3>{action && <div class="more">{action}</div>}</div>}{children}</div>;
export const Section = ({ title, more, children, footer, class: cls = '' }) => <div class={`sec ${cls}`}>{title && <div class="sec-h"><h2>{title}</h2>{more && <div class="more">{more}</div>}</div>}{children}{footer && <div class="sec-f">{footer}</div>}</div>;
export const KV = ({ rows }) => <dl class="kv">{rows.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => <Fragment><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;

// List row with swipe actions (touch), context menu (right-click / long-press), live selection.
export function Row({ icon, ic, soft, avatar, lead, title, sub, detail, chevron, onClick, sel, swipe, swipeLeft, menu, class: cls = '', sepIn, children, nosep, wrap }) {
  const inner = <>
    {lead}{avatar}{icon && <Ico name={icon} c={ic} soft={soft} />}
    <div class="lr-main"><div class="grow" style="min-width:0"><div class="lt1 ellip">{title}</div>{sub && <div class={`lt2 ${wrap ? 'addr' : 'ellip'}`}>{sub}</div>}{children}</div>
      {detail !== undefined && detail !== null && detail !== false && <div class="ld">{detail}</div>}</div>
    {chevron && <Icon name="chevR" size={16} sw={2.2} class="chev" />}
  </>;
  const lp = useRef();
  const ctx = menu ? {
    onContextMenu: (e) => { e.preventDefault(); openMenu(e, typeof menu === 'function' ? menu() : menu); },
    onTouchStart: (e) => { const t = e.touches[0]; const x = t.clientX, y = t.clientY; const el = e.currentTarget; lp.current = setTimeout(() => { el.style.transform = 'scale(1.02)'; setTimeout(() => (el.style.transform = ''), 200); navigator.vibrate?.(8); openMenu({ clientX: x, clientY: y }, typeof menu === 'function' ? menu() : menu); lp.current = 'fired'; }, 520); },
    onTouchMove: () => { if (lp.current !== 'fired') clearTimeout(lp.current); },
    onTouchEnd: (e) => { if (lp.current === 'fired') e.preventDefault(); clearTimeout(lp.current); lp.current = null; },
  } : {};
  const style = sepIn ? `--sep-in:${sepIn}px` : (icon || avatar || lead) ? '--sep-in:58px' : '';
  const el = onClick ? <div role="button" tabIndex={0} aria-current={sel ? 'true' : undefined} class={`lr click ${sel ? 'sel' : ''} ${nosep ? 'nosep' : ''} ${cls}`} style={style} onClick={(e) => { if (e.defaultPrevented) return; onClick(e); }} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onClick(e); } }} {...ctx}>{inner}</div> : <div class={`lr ${nosep ? 'nosep' : ''} ${cls}`} style={style} {...ctx}>{inner}</div>;
  if ((!swipe && !swipeLeft) || !isTouch()) return el;
  return <SwipeRow right={swipe || []} left={swipeLeft || []}>{el}</SwipeRow>;
}
function SwipeRow({ right, left, children }) {
  const front = useRef(), st = useRef({ open: 0 });
  const RW = right.length * 74, LW = left.length * 74;
  const set = (x, anim) => { const f = front.current; if (!f) return; f.classList.toggle('drag', !anim); f.style.transform = x ? `translateX(${x}px)` : ''; f.parentElement.classList.toggle('swiping', !!x); if (x) f.parentElement.dataset.dir = x < 0 ? 'r' : 'l'; };
  const down = (e) => { if (e.pointerType !== 'touch') return; st.current = { ...st.current, x0: e.clientX, y0: e.clientY, lock: null, dx: st.current.open, id: e.pointerId }; };
  const move = (e) => {
    const s = st.current; if (s.x0 == null || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (!s.lock) { if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { s.x0 = null; return; } if (Math.abs(dx) > 8) { s.lock = 'x'; front.current.setPointerCapture(e.pointerId); } else return; }
    let x = s.open + dx;
    if (x < -RW) x = -RW + (x + RW) * 0.35; if (x > LW) x = LW + (x - LW) * 0.35;
    if (!RW && x < 0) x = x * 0.2; if (!LW && x > 0) x = x * 0.2;
    s.dx = x; set(x);
  };
  const up = () => {
    const s = st.current; if (s.x0 == null) return; s.x0 = null;
    if (!s.lock) return;
    let to = 0;
    if (RW && s.dx < -RW * 1.45) { right[0].onClick(); }
    else if (LW && s.dx > LW * 1.45) { left[0].onClick(); }
    else if (s.dx < -RW / 2) to = -RW; else if (s.dx > LW / 2) to = LW;
    s.open = to; set(to, true);
    if (s.lock) { const blocker = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; front.current.addEventListener('click', blocker, { capture: true, once: true }); setTimeout(() => front.current?.removeEventListener('click', blocker, { capture: true }), 50); }
  };
  const close = () => { st.current.open = 0; set(0, true); };
  return <div class="swipe-wrap">
    {left.length > 0 && <div class="swipe-acts left">{left.map((a) => <button class="swipe-act" style={`--c:${a.c}`} onClick={() => { close(); a.onClick(); }}><Icon name={a.icon} size={20} />{a.label}</button>)}</div>}
    {right.length > 0 && <div class="swipe-acts">{right.map((a) => <button class="swipe-act" style={`--c:${a.c}`} onClick={() => { close(); a.onClick(); }}><Icon name={a.icon} size={20} />{a.label}</button>)}</div>}
    <div class="swipe-front" ref={front} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={(e) => { if (st.current.open) { e.stopPropagation(); e.preventDefault(); close(); } }}>{children}</div>
  </div>;
}

// Grouped form row (iOS Settings style)
export function FRow({ label, children, onClick, chevron }) {
  const C = onClick ? 'button' : 'div';
  return <C class={`fr ${onClick ? 'click' : ''}`} onClick={onClick} style={onClick ? 'width:100%;text-align:left' : ''}><label>{label}</label><div class="grow row" style="justify-content:flex-end;min-width:0">{children}</div>{chevron && <Icon name="chevR" size={16} sw={2.2} class="chev" style="color:var(--label3)" />}</C>;
}

// ---------- Icon & colour pickers ----------
export const COLORS = ['var(--blue)', 'var(--green)', 'var(--orange)', 'var(--red)', 'var(--purple)', 'var(--pink)', 'var(--teal)', 'var(--indigo)', 'var(--yellow)', 'var(--brown)', 'var(--gray)'];
export const Swatches = ({ value, onChange }) => <div class="swatches" role="radiogroup">{COLORS.map((c) => <button role="radio" aria-checked={value === c} aria-label={c.replace(/var\(--|\)/g, '')} class={`swatch ${value === c ? 'on' : ''}`} style={`--c:${c}`} onClick={() => onChange(c)} />)}</div>;
export function IconGrid({ value, onChange, color, choices }) {
  return <div class="icon-grid" style={`--c:${color || 'var(--accent)'}`}>{choices.map((n) => <button aria-label={n} class={value === n ? 'on' : ''} onClick={() => onChange(n)}><Icon name={n} size={20} /></button>)}</div>;
}

// ---------- Files ----------
export function useFileUrl(ref) {
  const [u, set] = useState(() => files.url(ref));
  useEffect(() => { let on = true; const now = files.url(ref); if (now) set(now); else files.load(ref)?.then((x) => on && x && set(x)); return () => (on = false); }, [ref?.aid, ref?.lid]);
  return u;
}
// ---------- files: tiles, and a quick look that opens in place ----------
export const fileKind = (f) => {
  const t = f?.type || '', n = (f?.name || '').toLowerCase();
  if (/^image\//.test(t)) return 'img';
  if (/pdf/.test(t) || n.endsWith('.pdf')) return 'pdf';
  if (/word|msword/.test(t) || /\.docx?$/.test(n)) return 'doc';
  if (/sheet|excel|csv/.test(t) || /\.(xlsx?|csv)$/.test(n)) return n.endsWith('.csv') ? 'csv' : 'xls';
  return 'txt';
};
const FK = { pdf: ['PDF', 'var(--red)'], doc: ['DOC', 'var(--blue)'], xls: ['XLS', 'var(--green)'], csv: ['CSV', 'var(--green)'], txt: ['TXT', 'var(--gray)'] };
export const fmtBytes = (b) => (!b ? '' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const cleanName = (n = '') => n.replace(/\s+(\.[a-z0-9]+)$/i, '$1');
export const DocGlyph = ({ k, size }) => { const [lab, c] = FK[k] || FK.txt; return <span class="ft-doc" style={`--c:${c}${size ? `;--s:${size}px` : ''}`} aria-hidden="true">
  <svg viewBox="0 0 40 50"><path class="pg" d="M7 1.5h18.5L38.5 14.5V43a5.5 5.5 0 0 1-5.5 5.5H7A5.5 5.5 0 0 1 1.5 43V7A5.5 5.5 0 0 1 7 1.5z" /><path class="fd" d="M25.5 1.5V10a4.5 4.5 0 0 0 4.5 4.5h8.5" /><rect class="ln" x="8" y="22" width="19" height="2.6" rx="1.3" /><rect class="ln" x="8" y="28.5" width="24" height="2.6" rx="1.3" /><rect class="ln" x="8" y="35" width="14" height="2.6" rx="1.3" /></svg><b>{lab}</b></span>; };
export function FileThumb({ f, onRemove, onOpen, list }) {
  const url = useFileUrl(f), k = fileKind(f);
  const all = list || [f];
  const open = onOpen || (() => quickLook(all, Math.max(0, all.indexOf(f))));
  return <div class={`ft k-${k}`}>
    <button type="button" class="ft-tile" onClick={open} aria-label={`Open ${f.name}`}>
      {k === 'img' ? (url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} /> : <span class="skel ft-skel" />) : <DocGlyph k={k} />}
    </button>
    <div class="ft-name" title={f.name}>{cleanName(f.name)}</div>
    {f.size > 0 && <div class="ft-meta">{fmtBytes(f.size)}</div>}
    {onRemove && <button type="button" class="ft-x" aria-label={`Remove ${f.name}`} onClick={(e) => { e.stopPropagation(); onRemove(); }}><Icon name="x" size={12} sw={2.8} /></button>}
  </div>;
}
function QLItem({ f }) {
  const url = useFileUrl(f), k = fileKind(f);
  if (k === 'img') return url ? <img class="ql-img" src={url} alt={f.name} draggable={false} /> : <span class="spinner" />;
  if (k === 'pdf' && url && getLayout() !== 'phone') return <iframe class="ql-pdf" src={url + '#toolbar=0&navpanes=0&view=FitH'} title={f.name} />;
  return <div class="ql-doc"><DocGlyph k={k} size={92} /><div class="head mt16">{cleanName(f.name)}</div><div class="muted sub mt8">{fmtBytes(f.size)}</div>
    {url && <a class="btn filled mt24" href={url} target="_blank" rel="noopener noreferrer" download={k === 'pdf' ? undefined : f.name}><Icon name={k === 'pdf' ? 'doc' : 'download'} size={17} />{k === 'pdf' ? 'Open PDF' : 'Download'}</a>}</div>;
}
function QuickLook({ close, items, index = 0 }) {
  const [i, setI] = useState(index), [out, setOut] = useState(false), ref = useRef(), sw = useRef(null);
  const f = items[i], url = useFileUrl(f), n = items.length;
  const go = (d) => setI((x) => (x + d + n) % n);
  const done = () => { if (out) return; leaving(close); setOut(true); setTimeout(() => close(), 260); };
  useEsc(done, ref);
  useEffect(() => { const k = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [n]);
  return <div ref={ref} class={`overlay ql ${out ? 'out' : ''}`} role="dialog" aria-modal="true" aria-label={f.name} onClick={(e) => { if (e.target === e.currentTarget || e.target.classList.contains('ql-stage')) done(); }}>
    <div class="ql-bar">
      <button type="button" class="icon-btn glassy" aria-label="Close" onClick={done}><Icon name="x" size={17} sw={2.4} /></button>
      <div class="ql-t"><div class="ellip">{cleanName(f.name)}</div>{n > 1 && <div class="ql-c tnum">{i + 1} of {n}</div>}</div>
      {url ? <a class="icon-btn glassy" href={url} download={f.name} aria-label="Download"><Icon name="download" size={17} sw={2.2} /></a> : <span style="width:44px" />}
    </div>
    <div class="ql-stage" key={i}
      onPointerDown={(e) => { if (e.pointerType === 'touch') sw.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => { const s = sw.current; sw.current = null; if (!s || n < 2) return; const dx = e.clientX - s.x; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1); }}>
      <QLItem f={f} />
    </div>
    {n > 1 && <><button type="button" class="ql-nav l icon-btn glassy" aria-label="Previous" onClick={() => go(-1)}><Icon name="chevL" size={20} sw={2.4} /></button><button type="button" class="ql-nav r icon-btn glassy" aria-label="Next" onClick={() => go(1)}><Icon name="chevR" size={20} sw={2.4} /></button></>}
  </div>;
}
export const quickLook = (items, index = 0) => present(QuickLook, { items, index });
const ALLOWED = /^(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|text\/(plain|csv)|application\/(vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|msword|vnd\.ms-excel))$/;
export async function uploadFiles(fileList) {
  const out = [];
  for (const f of [...fileList].slice(0, 12)) {
    if (f.size > 20 * 1048576) { toast(`${f.name} is over 20 MB`, { icon: 'warn', color: 'var(--orange)' }); continue; }
    if (!ALLOWED.test(f.type)) { toast(`${f.name}: file type not allowed`, { icon: 'warn', color: 'var(--orange)' }); continue; }
    try { out.push(await files.put(f)); } catch (e) { toastError(e); }
  }
  return out;
}
export function Drop({ onFiles, accept = 'image/*,application/pdf,.docx,.xlsx,.csv,.txt', label = 'Drop files or tap to add', multiple = true, icon = 'upload', compact }) {
  const [over, setOver] = useState(0), [busy, setBusy] = useState(false), [q, setQ] = useState([]);
  const inp = useRef();
  const take = async (fl) => {
    const list = [...(fl || [])]; if (!list.length) return;
    setQ(list.map((f) => ({ name: f.name, size: f.size, st: 'up' }))); setBusy(true);
    try { await onFiles(fl); setQ((x) => x.map((f) => ({ ...f, st: 'ok' }))); } catch { setQ((x) => x.map((f) => ({ ...f, st: 'err' }))); } finally { setBusy(false); setTimeout(() => setQ([]), 1600); }
  };
  return <div class={`drop ${over ? 'over' : ''} ${busy ? 'busy' : ''} ${compact ? 'compact' : ''}`} role="button" tabIndex={0} aria-label={label} onClick={() => !busy && inp.current.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), inp.current.click())}
    onDragEnter={(e) => { e.preventDefault(); setOver((n) => n + 1); }} onDragOver={(e) => e.preventDefault()} onDragLeave={() => setOver((n) => Math.max(0, n - 1))} onDrop={(e) => { e.preventDefault(); setOver(0); take(e.dataTransfer.files); }}>
    {q.length ? <div class="drop-q">{q.map((f) => <div class={`drop-f ${f.st}`}><span class="drop-st">{f.st === 'up' ? <span class="spinner" style="width:14px;height:14px" /> : f.st === 'ok' ? <Icon name="checkCircle" size={17} sw={2} /> : <Icon name="warn" size={17} />}</span><span class="ellip grow">{f.name}</span><span class="c1 muted tnum">{f.size > 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB'}</span></div>)}</div>
      : <><span class="drop-ic"><Icon name={over ? 'download' : icon} size={24} /></span><div class="drop-l">{over ? 'Release to upload' : label}</div></>}
    <input ref={inp} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { take(e.currentTarget.files); e.currentTarget.value = ''; }} />
  </div>;
}

// ---------- form state helper ----------
export function useForm(init) {
  const [v, setV] = useState(init);
  const [err, setErr] = useState({});
  const set = (k) => (x) => { setV((o) => ({ ...o, [k]: x })); if (err[k]) setErr((e) => ({ ...e, [k]: null })); };
  const fail = (e) => { if (e instanceof ValidationError && e.field) { setErr({ [e.field]: e.message }); } throw e; };
  return { v, set, setV, err, fail };
}
export const ActiveCtx = createContext(true);
export function Keep({ active, children }) { return <div style={active ? 'display:contents' : 'display:none'}>{children}</div>; }
export const useActive = () => useContext(ActiveCtx);
export const sleepFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
export { useMemo };
