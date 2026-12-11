// Navigation: one stack per tab (iOS tab-bar semantics). Only a plain #tab hash is mirrored to the URL.
import { emit } from './store.js';
export const TABS = ['home', 'alerts', 'customers', 'pipeline', 'quotes', 'invoices', 'jobs', 'schedule', 'tasks', 'forms', 'money', 'documents', 'team', 'reports', 'preferences', 'import', 'browse'];
export const NAV = { tab: 'home', stacks: {}, anim: null, popped: null, seq: 0 };
const listeners = new Set();
export const onNav = (f) => { listeners.add(f); return () => listeners.delete(f); };
function changed() { NAV.seq++; listeners.forEach((f) => f()); emit(); }

export function initNav() {
  const h = (location.hash || '').slice(1);
  if (TABS.includes(h)) NAV.tab = h;
  addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== NAV.tab) { NAV.tab = t; NAV.anim = null; changed(); } });
}
function setHash(t) { try { if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); } catch {} }
export function go(tab, reset) {
  if (!TABS.includes(tab)) return;
  // choosing the tab you are already on takes you to the top of it, like tapping a tab bar twice
  if (NAV.tab === tab && !NAV.stacks[tab]?.length && typeof document !== 'undefined') {
    const sc = [...document.querySelectorAll('.tab-live .scroller')].filter((e) => e.offsetParent && e.scrollTop > 0);
    sc.forEach((e) => e.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    if (sc.length) return;
  }
  if (NAV.tab === tab && NAV.stacks[tab]?.length) { NAV.anim = 'pop'; NAV.popped = NAV.stacks[tab].at(-1); NAV.stacks[tab] = []; }
  else { NAV.anim = null; if (reset) NAV.stacks[tab] = []; }
  NAV.tab = tab; setHash(tab); changed();
  window.dispatchEvent(new CustomEvent('circuit:tab', { detail: tab }));
}
export const stack = () => (NAV.stacks[NAV.tab] ||= []);
export function push(v, p = {}) { stack().push({ v, p, k: Math.random().toString(36).slice(2) }); NAV.anim = 'push'; changed(); }
export function pop() { const s = stack(); if (!s.length) return; NAV.popped = s.pop(); NAV.anim = 'pop'; changed(); }
// Opening a record beside a computer's table, or closing it again, is one continuous move: the browser keeps a picture
// of the screen as it was and blends it into the new layout while the record slides in from (or back to) the right,
// instead of the whole page fading in again.
function morphTo(f) {
  const d = typeof document !== 'undefined' ? document : null;
  if (!d || !d.startViewTransition || layoutRef !== 'desktop' || matchMedia('(prefers-reduced-motion: reduce)').matches || d.documentElement.classList.contains('rm') || d.querySelector('.overlay')) return f();
  d.documentElement.classList.add('vt');
  try {
    // the new layout is captured settled: entrances that its pages would play on mounting are jumped to their end,
    // so the slide is the only motion and nothing replays afterwards
    const t = d.startViewTransition(() => { f(); return new Promise((r) => setTimeout(() => { for (const a of d.getAnimations()) { try { if (a.animationName && a.effect?.target?.closest?.('.tab-live') && a.effect.getTiming().iterations !== Infinity) a.finish(); } catch {} } r(); }, 0)); });
    // a newer move can cut this one short (fast clicking): that is expected, so the skipped promises are settled quietly
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    t.finished.catch(() => {}).finally(() => d.documentElement.classList.remove('vt'));
  } catch { d.documentElement.classList.remove('vt'); f(); }
}
export function select(v, p = {}) { const s = stack(), was = s.length; morphTo(() => { NAV.stacks[NAV.tab] = [{ v, p, k: Math.random().toString(36).slice(2) }]; NAV.anim = was ? null : 'push'; changed(); }); }
/** Clears a split view's selection: back to the full-width list. */
export function deselect() { if (!stack().length) return; morphTo(() => { NAV.stacks[NAV.tab] = []; NAV.anim = null; changed(); }); }
export function clearAnim() { if (NAV.anim) { NAV.anim = null; NAV.popped = null; changed(); } }

// Open any record from anywhere ("live links"). Detail pages push; quick records open as sheets.
const openers = {};
export const registerOpener = (c, fn) => (openers[c] = fn);
export const HOME = { customers: ['customers', 'customer'], jobs: ['jobs', 'job'], quotes: ['quotes', 'quote'], invoices: ['invoices', 'invoice'], team: ['team', 'member'], formTemplates: ['forms', 'formBuilder'] };
export const SPLIT = { customers: 'customer', jobs: 'job', team: 'member' };
let layoutRef = 'desktop';
export const layoutNow = () => layoutRef;
export const setLayoutRef = (l) => (layoutRef = l);
// the last few records opened, newest first: search offers them before anything is typed
export const recents = () => { try { return JSON.parse(localStorage.getItem('pf.recent') || '[]'); } catch { return []; } };
function remember(c, id) { try { if (!c || !id) return; localStorage.setItem('pf.recent', JSON.stringify([{ c, id }, ...recents().filter((x) => !(x.c === c && x.id === id))].slice(0, 8))); } catch {} }
export function open(c, id, extra) {
  remember(c, id);
  if (openers[c]) return openers[c](id, extra);
  const h = HOME[c];
  if (!h) return;
  const [tab, view] = h;
  if (NAV.tab === tab && SPLIT[tab] === view && layoutRef === 'desktop') return select(view, { id, ...extra });
  if (NAV.tab === tab && !stack().length && SPLIT[tab] === view) return push(view, { id, ...extra });
  push(view, { id, ...extra });
}
