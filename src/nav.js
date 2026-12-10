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
  if (NAV.tab === tab && NAV.stacks[tab]?.length) { NAV.anim = 'pop'; NAV.popped = NAV.stacks[tab].at(-1); NAV.stacks[tab] = []; }
  else { NAV.anim = null; if (reset) NAV.stacks[tab] = []; }
  NAV.tab = tab; setHash(tab); changed();
  window.dispatchEvent(new CustomEvent('circuit:tab', { detail: tab }));
}
export const stack = () => (NAV.stacks[NAV.tab] ||= []);
export function push(v, p = {}) { stack().push({ v, p, k: Math.random().toString(36).slice(2) }); NAV.anim = 'push'; changed(); }
export function pop() { const s = stack(); if (!s.length) return; NAV.popped = s.pop(); NAV.anim = 'pop'; changed(); }
export function select(v, p = {}) { const s = stack(); NAV.stacks[NAV.tab] = [{ v, p, k: Math.random().toString(36).slice(2) }]; NAV.anim = s.length ? null : 'push'; changed(); }
/** Clears a split view's selection: back to the full-width list. */
export function deselect() { if (!stack().length) return; NAV.stacks[NAV.tab] = []; NAV.anim = null; changed(); }
export function clearAnim() { if (NAV.anim) { NAV.anim = null; NAV.popped = null; changed(); } }

// Open any record from anywhere ("live links"). Detail pages push; quick records open as sheets.
const openers = {};
export const registerOpener = (c, fn) => (openers[c] = fn);
export const HOME = { customers: ['customers', 'customer'], jobs: ['jobs', 'job'], quotes: ['quotes', 'quote'], invoices: ['invoices', 'invoice'], team: ['team', 'member'], formTemplates: ['forms', 'formBuilder'] };
export const SPLIT = { customers: 'customer', jobs: 'job', team: 'member' };
let layoutRef = 'desktop';
export const setLayoutRef = (l) => (layoutRef = l);
export function open(c, id, extra) {
  if (openers[c]) return openers[c](id, extra);
  const h = HOME[c];
  if (!h) return;
  const [tab, view] = h;
  if (NAV.tab === tab && SPLIT[tab] === view && layoutRef === 'desktop') return select(view, { id, ...extra });
  if (NAV.tab === tab && !stack().length && SPLIT[tab] === view) return push(view, { id, ...extra });
  push(view, { id, ...extra });
}
