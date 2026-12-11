import { h, Fragment, Component, render } from 'preact';
import { useState, useEffect, useRef, useMemo, useLayoutEffect } from 'preact/hooks';
import { S, boot, useStore, list, get, can, save, saveSettings, savePrefs, events, onError, resolveMember, labelOf, NOUN } from './store.js';
import { NAV, initNav, go, push, pop, onNav, stack, clearAnim, SPLIT, open, setLayoutRef, deselect, layoutNow, recents } from './nav.js';
import { Icon, APP_ICON , WORDMARK } from './icons.jsx';
import { WelcomeArt, ImportArt, MapArt } from './art.jsx';
import { useLayout, Overlays, Toasts, toast, present, Sheet, Btn, Field, Input, Select, Avatar, openMenu, Search, Ico, Pill, Empty, confirmBox, TooltipLayer, leaving } from './ui.jsx';
import { AddressField, Floating, ColorPop, pushLayer } from './controls.jsx';
import { brandMark, BRAND_DEFAULT, warmFileLibs } from './files.js';
import { initLiquid, TabPhysics, Spring } from './liquid.js';
import { match, hashPin, uid, fmtDay, money, sleep } from './util.js';
import { DEFAULT_SETTINGS, DEFAULT_GROUPS, DEFAULT_PIPELINES, DEFAULT_FOLDERS, DEFAULT_FORMS, DEFAULT_PRICEBOOK } from './defaults.js';
import { startEngine, computeAlerts, runEngine } from './automation.js';
import { migrateTrade } from './migrate.js';
import { startWebSync, onWebBookings, takeConnectLink, connectWebsite, okSite, WEBSITE } from './web.js';
import { Dashboard, AlertsView, BrowseView, newMenu } from './views/home.jsx';
import { CustomersRoot, CustomerDetail } from './views/customers.jsx';
import { JobsRoot, JobDetail } from './views/jobs.jsx';
import { ScheduleRoot } from './views/schedule.jsx';
import { TasksRoot } from './views/tasks.jsx';
import { PipelineRoot } from './views/pipeline.jsx';
import { QuotesRoot, InvoicesRoot, DocEditor, MoneyRoot } from './views/money.jsx';
import { DocumentsRoot } from './views/documents.jsx';
import { FormsRoot, FormBuilder } from './views/forms.jsx';
import { TeamRoot, MemberDetail } from './views/team.jsx';
import { ReportsRoot, ReportView } from './views/reports.jsx';
import { PreferencesRoot, PREF_VIEWS, ImportRoot } from './views/settings.jsx';

// the website: new bookings are announced as they are filed; the one-time link (…/#connect=<code>) pairs this device
function startWeb() {
  onWebBookings((jobs) => { const j = jobs[jobs.length - 1]; toast(jobs.length === 1 ? `New website booking · ${j.number}` : `${jobs.length} new website bookings`, { icon: 'webform', color: 'var(--blue)', action: { label: 'Open', fn: () => (jobs.length === 1 ? open('jobs', j.id) : go('jobs')) } }); });
  const link = takeConnectLink();
  (async () => {
    if (link && can('settings', 2)) {
      try {
        const site = link.url ? okSite(link.url) : '';
        if (link.url && !site) throw new Error('That link points at an address PestX Flow cannot use');
        if (site && site !== WEBSITE && !(await confirmBox({ title: 'Connect to this website?', message: `Bookings made on ${new URL(site).host} will be filed here as customers and jobs.`, ok: 'Connect' }))) return;
        const n = await connectWebsite(link.key, site);
        toast(n ? `Connected · ${n} booking${n > 1 ? 's' : ''} collected` : 'Connected to the PestX website', { icon: 'webform', color: 'var(--blue)' });
      } catch (e) { toast(e.message || 'Could not connect to the website', { icon: 'warn', color: 'var(--red)', duration: 5200 }); }
    }
    startWebSync();
  })();
}
const ROOTS = { home: Dashboard, alerts: AlertsView, browse: BrowseView, customers: CustomersRoot, jobs: JobsRoot, schedule: ScheduleRoot, tasks: TasksRoot, pipeline: PipelineRoot, quotes: QuotesRoot, invoices: InvoicesRoot, money: MoneyRoot, documents: DocumentsRoot, forms: FormsRoot, team: TeamRoot, reports: ReportsRoot, preferences: PreferencesRoot, import: ImportRoot };
const VIEWS = { customer: CustomerDetail, job: JobDetail, quote: DocEditor, invoice: DocEditor, formBuilder: FormBuilder, member: MemberDetail, report: ReportView, ...PREF_VIEWS };
export const NAV_ITEMS = [
  { group: null, items: [{ tab: 'home', label: 'Home', icon: 'home' }, { tab: 'alerts', label: 'Alerts', icon: 'bell' }] },
  { group: 'Work', items: [{ tab: 'jobs', label: 'Jobs', icon: 'wrench', mod: 'jobs' }, { tab: 'schedule', label: 'Schedule', icon: 'calendar', mod: 'schedule' }, { tab: 'tasks', label: 'Tasks', icon: 'tasks', mod: 'tasks' }, { tab: 'forms', label: 'Forms', icon: 'form', mod: 'forms' }] },
  { group: 'Clients & sales', items: [{ tab: 'customers', label: 'Customers', icon: 'people', mod: 'customers' }, { tab: 'pipeline', label: 'Pipeline', icon: 'columns', mod: 'pipeline' }, { tab: 'quotes', label: 'Quotes', icon: 'quote', mod: 'quotes' }, { tab: 'invoices', label: 'Invoices', icon: 'receipt', mod: 'invoices' }] },
  { group: 'Business', items: [{ tab: 'money', label: 'Income & expenses', icon: 'wallet', mod: 'money' }, { tab: 'documents', label: 'Documents', icon: 'folder', mod: 'documents' }, { tab: 'team', label: 'Team', icon: 'idcard', mod: 'team' }, { tab: 'reports', label: 'Reports', icon: 'chart', mod: 'reports' }] },
];
// iOS tab bars draw every symbol filled, selected or not
const TAB_FILL = { home: 'home.f', customers: 'people.f', jobs: 'wrench.f', schedule: 'calendar.f', browse: 'grid.f' };
const PHONE_TABS = [{ tab: 'home', label: 'Home', icon: 'home' }, { tab: 'customers', label: 'Customers', icon: 'people', mod: 'customers' }, { tab: 'jobs', label: 'Jobs', icon: 'wrench', mod: 'jobs' }, { tab: 'schedule', label: 'Schedule', icon: 'calendar', mod: 'schedule' }, { tab: 'browse', label: 'Browse', icon: 'grid' }];

class Boundary extends Component {
  state = { err: null };
  componentDidCatch(err) { console.error(err); this.setState({ err }); }
  render({ children }, { err }) {
    if (err) return <div class="page"><div class="content" style="padding-top:100px"><Empty icon="warn" title="This view hit a problem" message="Your data is safe. Reload the view to continue." action={<Btn kind="filled" onClick={() => this.setState({ err: null })}>Reload view</Btn>} /></div></div>;
    return children;
  }
}

function applyTheme() {
  const p = S.prefs || {};
  // light unless the person picks Dark or Automatic under Appearance
  const dark = p.theme === 'dark' || (p.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('circuit:theme', p.theme || 'light'); } catch {}
  // the accent is one of the system colours or any colour the person picked; text on it flips to black when it is light
  const custom = /^#[0-9a-f]{6}$/i.test(p.accent || '');
  const acc = custom ? p.accent : p.accent && p.accent !== 'blue' ? `var(--${p.accent})` : '';
  const root = document.documentElement;
  root.style.setProperty('--accent', acc || 'var(--blue)');
  try {
    const i = document.createElement('i'); i.style.cssText = `position:absolute;visibility:hidden;color:${acc || 'var(--blue)'}`; root.appendChild(i);
    const [r, g, b] = getComputedStyle(i).color.match(/[\d.]+/g).map(Number); i.remove();
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    root.style.setProperty('--on-accent', L > 0.4 ? '#000' : '#fff');
    // text drawn in the accent stays readable: a light accent (yellow, mint) is deepened on a light page, a dark one
    // (graphite, a deep custom colour) is lifted on a dark page
    root.style.setProperty('--accent-ink', !dark && L > 0.3 ? `color-mix(in oklab,var(--accent) ${L > 0.55 ? 52 : 68}%,#000)` : dark && L < 0.08 ? 'color-mix(in oklab,var(--accent) 60%,#fff)' : 'var(--accent)');
  } catch {}
  root.dataset.density = p.density === 'compact' ? 'compact' : 'comfortable';
  root.classList.toggle('rm', p.motion === 'reduced');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#000000' : '#F2F2F7');
}

// ---------- shell ----------
function Sidebar({ hidden, onToggle }) {
  const st = useStore();
  const ref = useRef();
  const closed = st.prefs.sbClosed || {};
  const alerts = useMemo(() => computeAlerts(), [st.version]);
  const seen = new Set(st.prefs.seenAlerts || []);
  const unseen = alerts.filter((a) => a.sev >= 2 && !seen.has(a.id)).length;
  const counts = useMemo(() => ({
    tasks: list('tasks').filter((t) => t.status !== 'done' && t.due && new Date(t.due) < new Date(new Date().setHours(23, 59)) && (!t.assignee || t.assignee === S.member?.id)).length,
    invoices: alerts.filter((a) => a.c === 'invoices').length,
    alerts: unseen,
  }), [st.version]);
  // The selection highlight lives inside the selected row, so it always matches the row exactly (size, position,
  // collapsing groups, scrolling). When the selection changes it glides from the previous row to the new one.
  const shown = useRef(NAV.tab), from = useRef(null);
  if (shown.current !== NAV.tab) {
    // Measure the outgoing highlight before the new selection is drawn (the DOM still shows the old one here).
    const old = ref.current?.querySelector('.sb-item.on .sb-pill');
    from.current = old && !old.closest('.sb-group.closed') ? old.getBoundingClientRect() : null;
    shown.current = NAV.tab;
  }
  useLayoutEffect(() => {
    const pill = ref.current?.querySelector('.sb-item.on .sb-pill');
    const prev = from.current; from.current = null;
    // Keep the selected row in view when you arrive somewhere from search, a link or a shortcut
    const row = pill?.parentElement, box = ref.current;
    if (row && box && !row.closest('.sb-group.closed')) { const r = row.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.top < b.top + 4 || r.bottom > b.bottom - 4) row.scrollIntoView({ block: 'nearest', behavior: prev ? 'smooth' : 'auto' }); }
    if (!pill || !prev || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = pill.getBoundingClientRect();
    const dy = prev.top - now.top; if (Math.abs(dy) < 1) return;
    Spring(dy, (v) => { pill.style.transform = Math.abs(v) > 0.05 ? `translateY(${v.toFixed(2)}px)` : ''; }, 0.05).to(0, { response: 0.41, damping: 0.848 });
  }, [NAV.tab]);
  const b = st.settings?.business || {};
  const me = st.member;
  return <aside class="sidebar glass" aria-label="Sidebar">
    <div class="sb-head">
      {APP_ICON(30)}
      <div class="grow" style="min-width:0"><div class="sb-name clamp2">{!b.name || /^\s*pest\s*-?\s*x(\s*flow)?\s*$/i.test(b.name) ? WORDMARK('sb') : b.name}</div><div class={`sync ${st.sync === 'saving' ? 'saving' : st.sync === 'error' ? 'err' : st.sync === 'off' ? 'off' : ''}`}><i />{st.sync === 'saving' ? 'Saving…' : st.sync === 'error' ? 'Not saved' : st.mode === 'cloud' ? 'Synced' : st.ephemeral ? 'Not saved' : 'On this device'}</div></div>
      {can('customers', 2) && <button class="icon-btn" aria-label="New" title="New" onClick={(e) => openMenu(e, newMenu())}><Icon name="compose" size={20} /></button>}
      <button class="icon-btn" aria-label="Hide sidebar" title="Hide sidebar (⌘\\)" onClick={onToggle}><Icon name="sidebar" size={20} /></button>
    </div>
    <button class="sb-search" onClick={() => openPalette()}><Icon name="search" size={15} />Search<span class="kbd">⌘K</span></button>
    <nav class="sb-scroll" ref={ref}>
      {NAV_ITEMS.map((g) => {
        const items = g.items.filter((i) => !i.mod || can(i.mod));
        if (!items.length) return null;
        const isClosed = g.group && closed[g.group];
        return <div class={`sb-group ${isClosed ? 'closed' : ''}`} style={!g.group ? 'margin-top:4px' : ''}>
          {g.group && <button class="sb-gt" onClick={() => savePrefs({ sbClosed: { ...closed, [g.group]: !isClosed } })} aria-expanded={!isClosed}>{g.group}<Icon name="chevD" size={13} sw={2.4} /></button>}
          <div class="sb-items"><div>{items.map((i) => <button data-tab={i.tab} class={`sb-item ${NAV.tab === i.tab ? 'on' : ''}`} aria-current={NAV.tab === i.tab ? 'page' : undefined} onClick={() => go(i.tab, true)}>
            {NAV.tab === i.tab && <span class="sb-pill" aria-hidden="true" />}<Icon name={i.icon} size={19} /><span class="sb-l">{i.label}</span>
            {i.tab === 'alerts' && counts.alerts > 0 ? <span class="badge badge-dot" style="margin-left:auto">{counts.alerts}</span> : counts[i.tab] ? <span class="cnt">{counts[i.tab]}</span> : null}
          </button>)}</div></div>
        </div>;
      })}
      <div class="sb-group">
        {can('customers', 2) && <button data-tab="import" class={`sb-item ${NAV.tab === 'import' ? 'on' : ''}`} aria-current={NAV.tab === 'import' ? 'page' : undefined} onClick={() => go('import', true)}>{NAV.tab === 'import' && <span class="sb-pill" aria-hidden="true" />}<Icon name="importDoc" size={19} /><span class="sb-l">Import from Excel</span></button>}
        <button data-tab="preferences" class={`sb-item ${NAV.tab === 'preferences' ? 'on' : ''}`} aria-current={NAV.tab === 'preferences' ? 'page' : undefined} onClick={() => go('preferences', true)}>{NAV.tab === 'preferences' && <span class="sb-pill" aria-hidden="true" />}<Icon name="gear" size={19} /><span class="sb-l">Settings</span></button>
      </div>
    </nav>
    <div class="sb-foot">
      <button class="sb-me" onClick={(e) => openMenu(e, meMenu())}><Avatar m={me} name={me?.name || st.me?.name || 'You'} size={30} /><div class="grow" style="min-width:0;text-align:left"><div class="ellip" style="font-size:13px;font-weight:600">{me?.name || st.me?.name || 'You'}</div><div class="ellip c1 muted">{me?.role || (st.isOwner ? 'Owner' : 'Guest')}</div></div><Icon name="chevUD" size={14} style="color:var(--label3)" /></button>
    </div>
  </aside>;
}
function meMenu() {
  return [
    S.member && { label: 'My profile', icon: 'person', onClick: () => open('team', S.member.id) },
    { label: 'Appearance', icon: 'sun', onClick: () => { go('preferences'); push('prefAppearance'); } },
    S.prefs.pinHash && { label: 'Lock now', icon: 'lock', onClick: () => window.dispatchEvent(new Event('circuit:lock')) },
    { sep: true },
    { label: 'Keyboard shortcuts', icon: 'info', onClick: () => present(Shortcuts) },
  ];
}
const Shortcuts = ({ close }) => <Sheet close={close} title="Keyboard shortcuts" size="sm" cancel={null}><div class="list">{[['Search everything', '⌘ K'], ['Show or hide sidebar', '⌘ \\'], ['Go to Home / Jobs / Customers', 'G then H / J / C'], ['New item', 'N'], ['Close a sheet or menu', 'Esc']].map(([a, k]) => <div class="lr"><div class="grow">{a}</div><span class="kbd" style="font-size:12px">{k}</span></div>)}</div></Sheet>;

function TabBar({ hidden }) {
  const st = useStore();
  const ref = useRef(), tp = useRef(), cur = useRef();
  const tabs = PHONE_TABS.filter((t) => !t.mod || can(t.mod));
  const active = tabs.some((t) => t.tab === NAV.tab) ? NAV.tab : 'browse';
  const ai = tabs.findIndex((t) => t.tab === active);
  cur.current = tabs;
  // iOS 26 tab bar: the platter swells under the finger and the selection lifts into a liquid lens that follows it
  useLayoutEffect(() => {
    const bar = ref.current;
    const p = TabPhysics(bar, { inner: bar.querySelector('.tabs-in'), pill: bar.querySelector('.tab-lens'), drop: bar.querySelector('.tab-drop'), bg: bar.querySelector('.tabs-bg'), tint: bar.querySelector('.tabs-tint'),
      items: () => Array.from(bar.querySelectorAll('.tabs-in>.tab')), itemSel: '.tabs-in>.tab', onPick: (i) => { const t = cur.current[i]; if (t) go(t.tab, NAV.tab === t.tab); } });
    tp.current = p; document.fonts?.ready.then(() => p.measure());
    return () => p.destroy();
  }, []);
  useLayoutEffect(() => { tp.current?.measure(); }, [tabs.length]);
  useLayoutEffect(() => { tp.current?.select(ai, true); }, [ai, tabs.length]);
  const alerts = useMemo(() => computeAlerts().filter((a) => a.sev >= 2 && !(st.prefs.seenAlerts || []).includes(a.id)).length, [st.version]);
  return <>
    <nav class={`tabbar ${hidden ? 'hidden' : ''}`} ref={ref} aria-label="Tabs">
      <div class="tabs-bg glass" aria-hidden="true" />
      <div class="tabs-in">
        <span class="tab-lens" aria-hidden="true" />
        {tabs.map((t) => <button data-tab={t.tab} class={`tab ${active === t.tab ? 'on' : ''}`} aria-current={active === t.tab ? 'page' : undefined} onClick={() => go(t.tab, NAV.tab === t.tab)}>
          <span class="ic"><Icon name={TAB_FILL[t.tab] || t.icon} size={24} sw={1.8} /></span><span class="tab-l">{t.label}</span>
          {t.tab === 'browse' && alerts > 0 && <span class="badge">{alerts}</span>}
        </button>)}
        <div class="tabs-tint" aria-hidden="true">{tabs.map((t) => <span class="tab"><span class="ic"><Icon name={TAB_FILL[t.tab] || t.icon} size={24} sw={1.8} /></span><span class="tab-l">{t.label}</span>{t.tab === 'browse' && alerts > 0 && <span class="badge">{alerts}</span>}</span>)}</div>
        <span class="tab-drop" aria-hidden="true" />
      </div>
    </nav>
    <button class={`tab-search glass ${hidden ? 'hidden' : ''}`} aria-label="Search" onClick={() => openPalette()}><Icon name="search" size={24} sw={2} /></button>
  </>;
}

// ---------- Search (Spotlight-style) ----------
export function openPalette(q = '', fromEl) {
  // Phones only raise the keyboard for focus that happens inside the tap itself: focus a stand-in field now,
  // then hand focus to the real search field once the palette is on screen.
  if (matchMedia('(pointer:coarse)').matches) {
    const t = document.createElement('input'); t.setAttribute('aria-hidden', 'true'); t.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
    document.body.appendChild(t); t.focus(); setTimeout(() => t.remove(), 1200);
  }
  const r = fromEl?.getBoundingClientRect?.(), from = r && r.width ? { left: r.left, top: r.top, width: r.width, height: r.height, rad: parseFloat(getComputedStyle(fromEl).borderTopLeftRadius) || 12 } : null;
  return present(Palette, { q, from }, { sheet: false });
}
// ⌘K is a switch: it opens search, and closes it if it is already open. It stays out of the way of a sheet or an alert.
let paletteOff = null;
function togglePalette() {
  if (paletteOff) return paletteOff();
  if (document.querySelector('.overlay')) return;
  openPalette();
}
function Palette({ close, q: q0, from: from0 }) {
  const [q, setQ] = useState(q0);
  // on a phone, search is a drawer that rises from the bottom (thumb side); on a computer, a panel near the top
  const drawer = document.querySelector('.app')?.dataset.l === 'phone', from = drawer ? null : from0;
  // opened from a search field on the page, the panel grows out of that field: it starts exactly over it, clipped to
  // its shape, and opens out to full size; nothing inside is stretched
  const pan = useRef();
  useLayoutEffect(() => {
    const el = pan.current; if (!el || !from || document.documentElement.classList.contains('rm') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect(), dx = from.left - r.left, dy = from.top - r.top;
    const clip0 = `inset(0px ${Math.max(0, r.width - from.width)}px ${Math.max(0, r.height - from.height)}px 0px round ${from.rad}px)`;
    el.classList.add('from');
    el.animate([{ transform: `translate(${dx}px,${dy}px)`, clipPath: clip0 }, { transform: 'none', clipPath: `inset(0px 0px 0px 0px round ${parseFloat(getComputedStyle(el).borderTopLeftRadius) || 20}px)` }], { duration: 460, easing: 'cubic-bezier(.32,.72,0,1)' });
  }, []);
  const touch = matchMedia('(pointer:coarse)').matches;
  const [i, setI] = useState(touch ? -1 : 0);
  const [closing, setClosing] = useState(false);
  const inp = useRef();
  useEffect(() => { const t = setTimeout(() => inp.current?.focus({ preventScroll: true }), 30); return () => clearTimeout(t); }, []);
  const gone = useRef(false);
  const done = (fn) => { if (gone.current) return; gone.current = true; paletteOff = null; inp.current?.blur(); setClosing(true); leaving(close); setTimeout(() => { close(); fn?.(); }, drawer ? 240 : 140); };
  useEffect(() => { paletteOff = () => done(); return () => { paletteOff = null; }; }, []);
  // Escape closes search wherever focus is (on a phone it may still be in the stand-in field for a moment)
  useEffect(() => pushLayer({ esc: () => done() }), []);
  const res = useMemo(() => {
    const out = [];
    const add = (group, arr) => arr.length && out.push({ group, arr });
    const nav = [...NAV_ITEMS.flatMap((g) => g.items), { tab: 'import', label: 'Import from Excel', icon: 'importDoc' }, { tab: 'preferences', label: 'Settings', icon: 'gear' }].filter((x) => (!x.mod || can(x.mod)) && match(q, x.label));
    if (!q) {
      const rec = recents().map(({ c, id }) => ({ c, r: get(c, id) })).filter((x) => x.r && !x.r.deleted && (!MOD[x.c] || can(MOD[x.c]))).slice(0, 5);
      add('Recent', rec.map(({ c, r }) => ({ icon: REC_ICON[c] || 'doc', title: labelOf(c, r), sub: NOUN[c] ? NOUN[c][0].toUpperCase() + NOUN[c].slice(1) : '', run: () => open(c, r.id) })));
      if (!drawer) add('Create', newMenu().filter((x) => x && !x.sep).map((x) => ({ icon: x.icon, title: x.label, run: x.onClick })));
      add('Go to', nav.slice(0, 6).map((x) => ({ icon: x.icon, title: x.label, run: () => go(x.tab, true) })));
      return out;
    }
    if (can('customers')) add('Customers', list('customers').filter((c) => match(q, c.name, c.email, c.phone, c.mobile, c.address, c.company)).slice(0, 6).map((c) => ({ icon: c.type === 'Residential' ? 'house' : 'building', title: c.name, sub: c.address || c.email, run: () => open('customers', c.id) })));
    if (can('customers')) add('Contacts', list('contacts').filter((c) => match(q, c.name, c.email, c.mobile)).slice(0, 4).map((c) => ({ icon: 'person', title: c.name, sub: get('customers', c.customerId)?.name, run: () => open('customers', c.customerId) })));
    if (can('jobs')) add('Jobs', list('jobs').filter((j) => match(q, j.number, j.title, get('customers', j.customerId)?.name)).slice(0, 6).map((j) => ({ icon: 'wrench', title: `${j.number} · ${j.title}`, sub: `${get('customers', j.customerId)?.name || ''} · ${j.status}`, run: () => open('jobs', j.id) })));
    if (can('quotes')) add('Quotes', list('quotes').filter((x) => match(q, x.number, x.title, get('customers', x.customerId)?.name)).slice(0, 4).map((x) => ({ icon: 'quote', title: `${x.number} · ${get('customers', x.customerId)?.name || ''}`, sub: x.status, run: () => open('quotes', x.id) })));
    if (can('invoices')) add('Invoices', list('invoices').filter((x) => match(q, x.number, get('customers', x.customerId)?.name)).slice(0, 4).map((x) => ({ icon: 'receipt', title: `${x.number} · ${get('customers', x.customerId)?.name || ''}`, sub: fmtDay(x.issueDate), run: () => open('invoices', x.id) })));
    if (can('pipeline')) add('Deals', list('deals').filter((x) => match(q, x.title, x.contactName)).slice(0, 4).map((x) => ({ icon: 'columns', title: x.title, sub: money(x.value), run: () => open('deals', x.id) })));
    if (can('tasks')) add('Tasks', list('tasks').filter((x) => match(q, x.title)).slice(0, 4).map((x) => ({ icon: 'tasks', title: x.title, sub: x.status === 'done' ? 'Completed' : fmtDay(x.due), run: () => open('tasks', x.id) })));
    if (can('documents')) add('Documents', list('documents').filter((x) => match(q, x.name)).slice(0, 4).map((x) => ({ icon: 'doc', title: x.name, run: () => open('documents', x.id) })));
    if (can('team')) add('Team', list('team').filter((x) => match(q, x.name, x.email, x.role)).slice(0, 4).map((x) => ({ icon: 'idcard', title: x.name, sub: x.role, run: () => open('team', x.id) })));
    add('Go to', nav.map((x) => ({ icon: x.icon, title: x.label, run: () => go(x.tab, true) })));
    return out;
  }, [q]);
  const flat = res.flatMap((g) => g.arr);
  useEffect(() => setI(touch && !q ? -1 : 0), [q]);
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(flat.length - 1, x + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    else if (e.key === 'Enter' && flat[i]) { e.preventDefault(); done(flat[i].run); }
    else if (e.key === 'Escape') done();
  };
  useEffect(() => { document.querySelector('.pal-i.on')?.scrollIntoView({ block: 'nearest' }); }, [i]);
  // the drawer follows a finger dragging its top down, and lets go past a third of the way or on a quick flick
  const dg = useRef(null);
  const dStart = (e) => { if (!drawer || e.target.closest('input,button')) return; dg.current = { y: e.clientY, dy: 0, v: 0, t: performance.now() }; pan.current.classList.add('drag'); e.currentTarget.setPointerCapture(e.pointerId); inp.current?.blur(); };
  const dMove = (e) => { const d = dg.current; if (!d) return; const dy = Math.max(0, e.clientY - d.y), now = performance.now(); d.v = (dy - d.dy) / Math.max(1, now - d.t) * 1000; d.dy = dy; d.t = now; pan.current.style.transform = `translateY(${dy}px)`; };
  const dEnd = () => { const d = dg.current; if (!d) return; dg.current = null; const el = pan.current; el.classList.remove('drag'); if (d.dy > el.offsetHeight / 3 || (d.v > 650 && d.dy > 24)) { el.style.setProperty('--from', d.dy + 'px'); done(); } else el.style.transform = ''; };
  const creates = drawer && !q ? newMenu().filter((x) => x && !x.sep).slice(0, 4) : [];
  let n = -1;
  return <div class={`overlay ${drawer ? 'pal-dr' : ''} ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label="Search">
    <div class="backdrop" onClick={() => done()} />
    <div ref={pan} class={`palette ${drawer ? 'drawer' : 'glass-strong'}`} onKeyDown={key} onPointerDown={dStart} onPointerMove={dMove} onPointerUp={dEnd} onPointerCancel={dEnd}>
      {drawer && <span class="grabber" aria-hidden="true" />}
      <div class="pal-in"><Icon name="search" size={22} style="color:var(--label2)" /><input ref={inp} autofocus value={q} placeholder={touch ? 'Search' : 'Search customers, jobs, invoices…'} enterKeyHint="search" autocomplete="off" autocorrect="off" spellcheck={false} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search" />{drawer && q && <button type="button" class="pal-clear" aria-label="Clear search" onClick={() => { setQ(''); inp.current?.focus(); }}><Icon name="xCircle" size={18} /></button>}<button class="btn plain sm" onClick={() => done()}>Cancel</button></div>
      <div class="pal-res">
        {creates.length > 0 && <div class="pal-new">{creates.map((x, k) => <button type="button" class="pal-nt" style={`--i:${k}`} onClick={() => done(x.onClick)}><Ico name={x.icon} soft /><span>{x.label.replace(/^New /, '')}</span></button>)}</div>}
        {res.map((g) => <><div class="pal-g">{g.group}</div>{g.arr.map((r) => { n++; const idx = n; return <button class={`pal-i ${idx === i ? 'on' : ''}`} onPointerMove={(e) => e.pointerType === 'mouse' && setI(idx)} onClick={() => done(r.run)}><Ico name={r.icon} soft /><div class="grow" style="min-width:0"><div class="ellip">{r.title}</div>{r.sub && <div class="c1 muted ellip">{r.sub}</div>}</div>{idx === i && <Icon name="arrowR" size={16} />}</button>; })}</>)}
        {!flat.length && <div class="empty" style="padding:28px"><p>No results for “{q}”</p></div>}
      </div>
    </div>
  </div>;
}

// ---------- Onboarding ----------
// ---------- Onboarding ----------
// Five short steps. On a computer the artwork panel beside them shows what you are setting up, live: the business card
// fills in as you type, the invoice header takes your logo and colour, and import shows a sheet turning into customers.
// documents default to the app's own accent, so the setup art, the app and the invoices all start in one colour
const accentHex = () => {
  try {
    const i = document.createElement('i'); i.style.cssText = 'position:absolute;visibility:hidden;color:var(--accent)'; document.body.appendChild(i);
    const [r, g, b] = getComputedStyle(i).color.match(/[\d.]+/g).map(Number); i.remove();
    const near = BRANDS0.find((c) => { const n = parseInt(c.slice(1), 16); return Math.abs((n >> 16) - r) + Math.abs(((n >> 8) & 255) - g) + Math.abs((n & 255) - b) < 40; });
    return near || '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch { return null; }
};
// how a recently opened record shows in search
const REC_ICON = { customers: 'people', jobs: 'wrench', quotes: 'quote', invoices: 'receipt', deals: 'columns', tasks: 'tasks', team: 'idcard', documents: 'doc', sites: 'pin', submissions: 'form', expenses: 'dollar', templates: 'form' };
const MOD = { customers: 'customers', jobs: 'jobs', quotes: 'quotes', invoices: 'invoices', deals: 'pipeline', tasks: 'tasks', team: 'team', documents: 'documents' };
const BRANDS0 = ['#0A84FF', '#5E5CE6', '#30B0C7', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#1D1D1F'];
// The cards that float over the map for each step. The map itself stays put between steps, only these change.
function StepCards({ g, v }) {
  const b = { name: v.name || 'Your business', brand: v.brand, logo: v.logo };
  if (g === 0) return <WelcomeArt />;
  if (g === 1) return <div class="sa-stage"><div class="sa-bcard"><div class="sa-bc-top"><img src={brandMark(b)} alt="" /><div class="grow"><b>{v.name || 'Your business'}</b><span>{v.abn ? `ABN ${v.abn}` : 'Pest control'}</span></div></div>
    <div class="sa-bc-who"><Avatar name={v.owner.trim() || 'You'} size={38} c={v.brand} /><div class="grow"><b>{v.owner.trim() || 'Your name'}</b><span>Owner</span></div></div>
    <div class="sa-bc-lines"><span><Icon name="phone" size={14} sw={2.2} /><em>{v.phone || '04xx xxx xxx'}</em></span><span><Icon name="mail" size={14} sw={2.2} /><em>{v.email || 'you@business.com.au'}</em></span>{v.address && <span><Icon name="pin" size={14} sw={2.2} /><em>{v.address}</em></span>}</div></div></div>;
  if (g === 3) return <div class="sa-stage"><div class="bp-paper sa-doc"><div class="bp-head"><img class="bp-logo" src={brandMark(b)} alt="" /><div class="bp-biz"><b>{b.name}</b><span>{[v.phone, v.email].filter(Boolean).join(' · ') || 'Phone · email'}</span></div><div class="bp-title"><b>Tax Invoice</b><span>INV-1001</span></div></div>
    <div class="bp-band" style={`--b:${v.brand || BRAND_DEFAULT}`}><span>Amount due</span><b>$279.00</b></div><div class="sa-rows">{[['Termite inspection', '$279.00'], ['Timber pest report', 'Included']].map(([a, c]) => <div><span>{a}</span><span>{c}</span></div>)}</div><i class="bp-l" /><i class="bp-l s" /></div></div>;
  return <ImportArt />;
}
const artGroup = (step) => (step === 2 ? 1 : step);
// cross-fades the cards when the step changes, so a fast Back/Continue never leaves two sets on top of each other
function SetupArt({ step, v }) {
  const g = artGroup(step), [shown, setShown] = useState([{ g, out: false }]);
  useEffect(() => {
    setShown((o) => (o[o.length - 1].g === g ? o : [...o.filter((x) => !x.out).map((x) => ({ ...x, out: true })).slice(-1), { g, out: false }]));
    const t = setTimeout(() => setShown((o) => o.filter((x) => !x.out)), 320);
    return () => clearTimeout(t);
  }, [g]);
  const b = { name: v.name || 'Your business', brand: v.brand, logo: v.logo };
  return <MapArt brand={v.brand} logo={step >= 1 ? brandMark(b) : null} crowd={step === 4 ? 14 : 0}>
    {shown.map((x) => <div key={x.g} class={`ma-set ${x.out ? 'out' : ''}`}><StepCards g={x.g} v={v} /></div>)}
  </MapArt>;
}
function Welcome({ onDone }) {
  const [step, setStep0] = useState(0), [dir, setDir] = useState('f');
  const [v, setV] = useState(() => ({ name: 'PestX', owner: S.me?.name || '', email: S.me?.email || '', phone: '', abn: '', licence: '', address: '', brand: accentHex() || BRAND_DEFAULT, logo: null, start: 'fresh' }));
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState(false), [out, setOut] = useState(false);
  const logoIn = useRef(), pick = useRef(), [cpk, setCpk] = useState(false);
  const set = (k) => (x) => { setV((o) => ({ ...o, [k]: x })); setErr(''); };
  const setStep = (n) => { setDir(n > step ? 'f' : 'b'); setStep0(n); };
  const LAST = 4;
  const next = () => { if (step === 2 && !v.name.trim()) return setErr('Add your business name'); if (step < LAST) setStep(step + 1); else finish(); };
  const finish = async () => {
    if (!v.name.trim()) { setStep(2); return setErr('Add your business name'); }
    setBusy(true);
    try {
      await saveSettings({ ...DEFAULT_SETTINGS, business: { ...DEFAULT_SETTINGS.business, name: v.name.trim(), email: v.email.trim(), phone: v.phone, abn: v.abn, licence: v.licence, address: v.address, brand: v.brand, logo: v.logo }, setupDone: true, createdAt: new Date().toISOString() });
      for (const g of DEFAULT_GROUPS) save('groups', g, { silent: true, skipHooks: true });
      for (const p of DEFAULT_PIPELINES) save('pipelines', p, { silent: true, skipHooks: true });
      for (const f of DEFAULT_FOLDERS) save('folders', f, { silent: true, skipHooks: true });
      for (const f of DEFAULT_FORMS) save('formTemplates', f, { silent: true, skipHooks: true });
      for (const p of DEFAULT_PRICEBOOK) save('pricebook', p, { silent: true, skipHooks: true });
      if (!list('team').some((m) => m.role === 'Owner')) save('team', { id: uid('m'), name: v.owner.trim() || 'Owner', email: v.email, phone: v.phone, role: 'Owner', color: 'var(--orange)', active: true, quals: [], training: [], startedAt: new Date().toISOString() }, { silent: true, skipHooks: true });
      resolveMember();
      setDone(true); go(v.start === 'import' ? 'import' : 'home');
      setTimeout(() => setOut(true), 1300);
      setTimeout(onDone, 1750);
    } catch (e) { setErr(e.message || 'Couldn’t finish setup'); setBusy(false); }
  };
  const takeLogo = async (f) => {
    if (!f || !/^image\//.test(f.type)) return;
    try { const bmp = await createImageBitmap(f), k = Math.min(1, 360 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); set('logo')(c.toDataURL('image/png')); } catch {}
  };
  const key = (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'INPUT' && !e.target.closest('.addr-f')) { e.preventDefault(); next(); } };
  const custom = !BRANDS0.includes((v.brand || '').toUpperCase());
  return <div class={`lock welcome st-${step} ${out ? 'out' : ''}`} onKeyDown={key}>
    <div class="wel-art"><div class="wel-brand">{APP_ICON(34)}{WORDMARK()}</div><div class="wel-frame"><SetupArt step={step} v={v} /></div></div>
    <div class="wel-main"><div class="wel-col">
      {step > 0 && !done && <div class="wel-top"><button class="back wel-back" onClick={() => setStep(step - 1)}><Icon name="chevL" size={22} sw={2.2} />Back</button>
        <div class="wel-prog" aria-label={`Step ${step} of ${LAST}`}>{[1, 2, 3, 4].map((n) => <i class={n < step ? 'done' : n === step ? 'on' : ''} />)}</div></div>}
      {done ? <div class="wel-done"><span class="wel-tick"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg></span><h1 class="t1 mt16">You’re all set</h1><p class="muted mt8">{v.start === 'import' ? 'Opening import…' : `Welcome to ${v.name}.`}</p></div>
      : <div class={`wel-step ${dir}`} key={step}>
        {step === 0 && <div class="col wel-0">
          <h1 class="wel-h">Run every job<br />from one place.</h1>
          <p class="wel-p">Bookings, inspections, photo reports and invoices for {WORDMARK()}.</p>
          <Btn kind="filled" size="lg" block class="mt24" onClick={next}>Get started</Btn>
        </div>}
        {step === 1 && <div class="col gap16">
          <div><h1 class="t1">First, you</h1><p class="muted mt8">So your team and customers know who they’re dealing with.</p></div>
          <Field label="Your name"><Input value={v.owner} onChange={set('owner')} autocomplete="name" placeholder="Full name" autofocus /></Field>
          <div class="form-grid"><Field label="Email"><Input type="email" value={v.email} onChange={set('email')} autocomplete="email" placeholder="you@business.com.au" /></Field>
            <Field label="Mobile"><Input type="tel" value={v.phone} onChange={set('phone')} placeholder="04xx xxx xxx" /></Field></div>
        </div>}
        {step === 2 && <div class="col gap16">
          <div><h1 class="t1">Your business</h1><p class="muted mt8">Printed on every quote, invoice and report.</p></div>
          <Field label="Business name" error={err}><Input value={v.name} onChange={set('name')} autofocus placeholder="e.g. PestX" /></Field>
          <div class="form-grid"><Field label="ABN"><Input value={v.abn} onChange={set('abn')} inputmode="numeric" placeholder="11 digits" /></Field>
            <Field label="Pest management licence"><Input value={v.licence} onChange={set('licence')} placeholder="Licence number" /></Field></div>
          <Field label="Business address"><AddressField value={v.address} onChange={set('address')} /></Field>
        </div>}
        {step === 3 && <div class="col gap16">
          <div><h1 class="t1">Make it yours</h1><p class="muted mt8">Your logo and colour on everything you send.</p></div>
          <div class="wel-phone-prev"><StepCards g={3} v={v} /></div>
          <div class="card wel-logo" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); takeLogo(e.dataTransfer.files[0]); }}>
            <img src={brandMark({ name: v.name, brand: v.brand, logo: v.logo })} alt="" />
            <div class="grow"><div class="head">Logo</div><div class="muted sub">{v.logo ? 'Looking good' : 'PNG or JPG — or skip, we’ll make one'}</div></div>
            <Btn kind="gray" size="sm" onClick={() => logoIn.current.click()}>{v.logo ? 'Replace' : 'Upload'}</Btn>
            <input ref={logoIn} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.currentTarget.files[0]; e.currentTarget.value = ''; takeLogo(f); }} />
          </div>
          <div><div class="flabel mb8">Brand colour</div><div class="swatches">{BRANDS0.map((c) => <button type="button" class={`swatch ${(v.brand || '').toUpperCase() === c ? 'on' : ''}`} style={`--c:${c}`} aria-label={c} onClick={() => set('brand')(c)} />)}
            <button ref={pick} type="button" class={`swatch pick ${custom ? 'on' : ''}`} style={custom ? `--c:${v.brand}` : ''} aria-label="Choose any colour" onClick={() => setCpk(!cpk)} />
            <Floating anchor={pick} open={cpk} onClose={() => setCpk(false)} label="Brand colour" class="pop-cpk"><ColorPop value={v.brand} onChange={set('brand')} /></Floating></div></div>
        </div>}
        {step === 4 && <div class="col gap16">
          <div><h1 class="t1">Your customers</h1><p class="muted mt8">Bring them across now, or add them as you go.</p></div>
          <div class="wel-opts">{[['import', 'importDoc', 'var(--green)', 'Import from a spreadsheet', 'Excel or CSV — names, addresses, last service'], ['fresh', 'star', 'var(--accent)', 'Start fresh', 'Add customers as you book jobs']].map(([k, ic, c, t, d]) =>
            <button type="button" class={`wel-opt ${v.start === k ? 'on' : ''}`} onClick={() => set('start')(k)} aria-pressed={v.start === k}><Ico name={ic} c={c} size="lg" /><div class="grow"><div class="head">{t}</div><div class="muted sub">{d}</div></div><span class="wel-radio" /></button>)}</div>
        </div>}
        {step > 0 && <><div class="grow" />{err && step !== 2 && <div class="ferr">{err}</div>}
          <Btn kind="filled" size="lg" block class="mt24" disabled={busy} onClick={next}>{step < LAST ? 'Continue' : busy ? 'Setting up…' : v.start === 'import' ? 'Finish and import' : 'Finish'}</Btn>
          <button class="wel-skip" style={step === 3 || step === 1 ? '' : 'visibility:hidden'} tabIndex={step === 3 || step === 1 ? 0 : -1} onClick={() => setStep(step + 1)}>Skip for now</button></>}
      </div>}
    </div></div>
  </div>;
}

// ---------- Lock screen ----------
function LockScreen({ onUnlock }) {
  const [pin, setPin] = useState(''), [shake, setShake] = useState(false), [wait, setWait] = useState(0);
  const tries = useRef(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const press = async (d) => {
    if (wait) return;
    const p = (pin + d).slice(0, 6);
    setPin(p);
    if (p.length === 6) {
      const ok = (await hashPin(p, S.prefs.pinSalt || '')) === S.prefs.pinHash;
      if (ok) { tries.current = 0; onUnlock(); return; }
      tries.current++; setShake(true); navigator.vibrate?.(60);
      setTimeout(() => { setShake(false); setPin(''); if (tries.current >= 5) { setWait(30); tries.current = 0; } }, 450);
    }
  };
  useEffect(() => { const k = (e) => { if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') setPin((x) => x.slice(0, -1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const m = S.member;
  return <div class="lock lockscr" role="dialog" aria-label="Locked">
    <i class="aglow lock-glow" />
    <div class="lock-who rise">{m ? <Avatar m={m} size={72} /> : <span class="lock-ic">{APP_ICON(64)}</span>}<div class="head mt12" style="font-size:20px">{wait ? `Try again in ${wait}s` : m && !/^owner$/i.test(m.name || '') ? m.name : 'Welcome back'}</div><div class="muted sub">{wait ? 'Too many attempts' : 'Enter your passcode'}</div></div>
    <div class={`pin-dots ${shake ? 'shake' : ''}`} aria-live="polite" aria-label={`${pin.length} of 6 digits`}>{Array.from({ length: 6 }).map((_, i) => <i class={i < pin.length ? 'on' : ''} />)}</div>
    <div class="keypad mt16">{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d, i) => <button class="key" onClick={() => press(d)}>{d}<small>{['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'][i]}</small></button>)}<span /><button class="key" onClick={() => press('0')}>0</button><button class="key ghost" aria-label="Delete" onClick={() => setPin(pin.slice(0, -1))}><Icon name="delKey" size={26} /></button></div>
  </div>;
}

// ---------- App ----------
function Pages({ tab, layout, active }) {
  const st = useStore();
  const s = NAV.stacks[tab] || [];
  const Root = ROOTS[tab] || Dashboard;
  const split = layout === 'desktop' && SPLIT[tab] && s[0]?.v === SPLIT[tab];
  const rest = split ? s.slice(1) : s;
  const entries = [{ v: '__root', k: 'root' }, ...rest];
  const anim = active ? NAV.anim : null;
  const slide = layout !== 'desktop';
  const all = anim === 'pop' && NAV.popped && !split ? [...entries, NAV.popped] : entries;
  const topIdx = all.length - 1;
  const ref = useRef();
  // iOS edge-swipe back
  useEffect(() => {
    const el = ref.current; if (!el || layout !== 'phone') return;
    let s0 = null;
    const pages = () => [...el.querySelectorAll(':scope > .page-wrap')];
    const down = (e) => { if (e.pointerType !== 'touch' || e.clientX > 22 || (NAV.stacks[tab] || []).length === 0) return; s0 = { x: e.clientX, t: Date.now(), dx: 0 }; };
    const move = (e) => { if (!s0) return; s0.dx = Math.max(0, e.clientX - s0.x); const p = pages(); const top = p.at(-1), under = p.at(-2); if (!top || !under) return; top.style.transition = under.style.transition = 'none'; top.style.transform = `translateX(${s0.dx}px)`; under.style.visibility = 'visible'; under.style.transform = `translateX(${-28 + (s0.dx / innerWidth) * 28}%)`; };
    const up = () => { if (!s0) return; const p = pages(); const top = p.at(-1), under = p.at(-2); const v = s0.dx / Math.max(1, Date.now() - s0.t); const go = s0.dx > innerWidth * 0.35 || v > 0.5; if (top && under) { top.style.transition = under.style.transition = 'transform 300ms var(--ease-ios)'; top.style.transform = go ? 'translateX(100%)' : ''; under.style.transform = go ? '' : 'translateX(-28%)'; setTimeout(() => { top.style.transition = under.style.transition = top.style.transform = under.style.transform = ''; under.style.visibility = ''; if (go) { stack().pop(); NAV.anim = null; NAV.popped = null; NAV.seq++; window.dispatchEvent(new Event('circuit:nav')); } }, 300); } s0 = null; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, [layout, tab]);
  return <div class="stack" ref={ref}>
    {all.map((e, i) => {
      let cls = '';
      const isTop = i === topIdx, isUnder = i === topIdx - 1;
      if (anim === 'push' && isTop && i > 0) cls = slide ? 'push-in' : 'pg-in';
      if (anim === 'push' && isUnder && slide) cls = 'push-under';
      if (anim === 'pop' && isTop && e === NAV.popped) cls = slide ? 'pop-out' : 'pg-out';
      if (anim === 'pop' && isUnder && slide) cls = 'pop-under';
      const visible = isTop || ((anim === 'push' || anim === 'pop') && isUnder && slide) || (anim === 'pop' && isUnder);
      const V = e.v === '__root' ? Root : VIEWS[e.v];
      if (!V) return null;
      const back = i > 0 ? () => pop() : null;
      const prev = all[i - 1];
      const backLabel = i === 1 ? (NAV_ITEMS.flatMap((g) => g.items).find((x) => x.tab === tab)?.label || { preferences: 'Settings', browse: 'Browse', import: 'Import' }[tab] || 'Back') : prev?.p?.title || 'Back';
      return <div key={e.k} class={`page-wrap ${cls}`} style={`position:absolute;inset:0;${visible ? '' : 'visibility:hidden;pointer-events:none'}`} aria-hidden={!isTop}>
        <Boundary><V {...(e.p || {})} view={e.v} back={back} backLabel={backLabel} sel={e.v === '__root' && split ? s[0] : undefined} layout={layout} /></Boundary>
      </div>;
    })}
  </div>;
}

function App() {
  const st = useStore();
  const layout = useLayout();
  setLayoutRef(layout);
  const [, navTick] = useState(0);
  const [locked, setLocked] = useState(false);
  const [sbHidden, setSbHidden0] = useState(() => layout === 'tablet');
  // Showing or hiding the sidebar lays the page out once at its new width and slides it into place, rather than
  // re-laying out every table and chart on every frame of the move.
  const sbFrom = useRef(null);
  const setSbHidden = (v) => { const m = document.querySelector('.main'); sbFrom.current = m ? m.getBoundingClientRect().left : null; setSbHidden0(v); };
  useLayoutEffect(() => {
    const m = document.querySelector('.main'), a = sbFrom.current; sbFrom.current = null; if (!m || a == null) return;
    const d = a - m.getBoundingClientRect().left; if (Math.abs(d) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('rm')) return;
    m.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.32,.72,0,1)' });
  }, [sbHidden]);
  const [booted, setBooted] = useState(false);
  const [mounted, setMounted] = useState(() => [NAV.tab]);
  useEffect(() => onNav(() => navTick((n) => n + 1)), []);
  useEffect(() => { const f = () => navTick((n) => n + 1); addEventListener('circuit:nav', f); return () => removeEventListener('circuit:nav', f); }, []);
  useEffect(() => { initLiquid(); boot().then(() => { applyTheme(); if (S.prefs.pinHash) setLocked(true); try { migrateTrade(); } catch {} setBooted(true); startEngine(); startWeb(); }).catch((e) => { console.error(e); setBooted(true); }); }, []);
  useEffect(() => { applyTheme(); const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', applyTheme); return () => mq.removeEventListener('change', applyTheme); }, [st.prefs.theme, st.prefs.accent, st.prefs.density, st.prefs.motion]);
  useEffect(() => onError((m) => toast(m, { icon: 'warn', color: 'var(--red)', duration: 4200 })), []);
  useEffect(() => { setMounted((m) => [NAV.tab, ...m.filter((t) => t !== NAV.tab)].slice(0, 3)); }, [NAV.tab]);
  useEffect(() => { if (NAV.anim) { const t = setTimeout(clearAnim, 470); return () => clearTimeout(t); } }, [NAV.seq]);
  useEffect(() => { setSbHidden0(layout === 'tablet'); }, [layout]);
  // auto-lock after inactivity
  useEffect(() => {
    if (!st.prefs.pinHash) return;
    let t; const mins = st.prefs.autoLock ?? 5;
    const reset = () => { clearTimeout(t); if (mins > 0) t = setTimeout(() => setLocked(true), mins * 60e3); };
    const lockNow = () => setLocked(true);
    const vis = () => { if (document.hidden) { sessionStorage.setItem('circuit.hiddenAt', Date.now()); } else { const h = +sessionStorage.getItem('circuit.hiddenAt') || 0; if (h && Date.now() - h > mins * 60e3) setLocked(true); } };
    ['pointerdown', 'keydown'].forEach((e) => addEventListener(e, reset)); addEventListener('circuit:lock', lockNow); document.addEventListener('visibilitychange', vis); reset();
    return () => { clearTimeout(t); ['pointerdown', 'keydown'].forEach((e) => removeEventListener(e, reset)); removeEventListener('circuit:lock', lockNow); document.removeEventListener('visibilitychange', vis); };
  }, [st.prefs.pinHash, st.prefs.autoLock]);
  // keyboard shortcuts
  useEffect(() => {
    let g = 0;
    const k = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!e.repeat) togglePalette(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); setSbHidden((x) => !x); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.overlay,.menu-layer')) return;
      // Escape steps back out of an open record: closes the one beside a list, or goes back from a full page
      if (e.key === 'Escape' && stack().length) { e.preventDefault(); const sp = SPLIT[NAV.tab] && stack()[0]?.v === SPLIT[NAV.tab] && layoutNow() === 'desktop'; sp && stack().length === 1 ? deselect() : pop(); return; }
      if (e.key === '/') { e.preventDefault(); openPalette(); }
      if (e.key === 'n' && can('customers', 2)) { e.preventDefault(); openMenu({ clientX: innerWidth / 2 - 110, clientY: 120 }, newMenu()); }
      if (e.key === 'g') { g = Date.now(); return; }
      if (Date.now() - g < 900) { const m = { h: 'home', j: 'jobs', c: 'customers', s: 'schedule', t: 'tasks', i: 'invoices', q: 'quotes', p: 'pipeline', r: 'reports' }[e.key]; if (m) go(m, true); g = 0; }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);

  const ready = st.ready && booted;
  const needsSetup = ready && !st.settings?.setupDone;
  // onboarding stays on screen after setup is saved so its finish moment plays, then lifts away over the app
  const [onb, setOnb] = useState(false);
  useEffect(() => { if (needsSetup) setOnb(true); }, [needsSetup]);
  const canSetup = st.isOwner || st.mode === 'local' || st.dbAdmin;
  const pending = ready && !needsSetup && !st.member && st.mode === 'cloud' && !st.isOwner;
  return <ActiveShell>
    <div class={`app ${sbHidden ? 'sb-hidden' : ''}`} data-l={layout}>
      {ready && !needsSetup && !pending && <>
        {layout !== 'phone' && <><Sidebar hidden={sbHidden} onToggle={() => setSbHidden(true)} /><button class="sb-toggle icon-btn" aria-label="Show sidebar" data-tip="Show sidebar" onClick={() => setSbHidden(false)}><Icon name="sidebar" size={20} /></button><div class="scrim sbs" onClick={() => setSbHidden(true)} /></>}
        <main class="main" onClick={() => { if (layout === 'tablet' && !sbHidden) setSbHidden(true); }}>
          {mounted.map((t) => <div key={t} class={t === NAV.tab ? 'tab-live' : ''} style={t === NAV.tab ? 'position:absolute;inset:0' : 'position:absolute;inset:0;visibility:hidden;pointer-events:none'} aria-hidden={t !== NAV.tab}><Pages tab={t} layout={layout} active={t === NAV.tab} /></div>)}
        </main>
        {layout === 'phone' && <TabBar hidden={false} />}
      </>}
      {(needsSetup || onb) && (canSetup ? <Welcome onDone={() => { setOnb(false); toast('You’re all set', { icon: 'checkCircle' }); setTimeout(() => runEngine(true), 1500); }} /> : <div class="lock"><Empty icon={st.viewOnly ? 'lock' : 'hourglass'} title={st.viewOnly ? 'View-only access' : 'Waiting for setup'} message={st.viewOnly ? 'This CRM is shared with you as view-only. Ask the owner to share it with you as an editor.' : 'The owner hasn’t finished setting up this CRM yet. Check back soon.'} /></div>)}
      {pending && <div class="lock"><Empty icon="lock" title="Ask for access" message={`You’re signed in as ${st.me?.email || 'a guest'}, but you haven’t been added to the team yet. Ask the owner to add your email under Team.`} /></div>}
      <Overlays />
      <Toasts />
      <TooltipLayer />
      {locked && ready && <LockScreen onUnlock={() => setLocked(false)} />}
      <BootSplash ready={ready} pct={st.loadPct} />
    </div>
  </ActiveShell>;
}
const ActiveShell = ({ children }) => children;
// The loading screen lives in index.html so it shows the instant the page opens; the app drives it and hands off to itself.
function BootSplash({ ready, pct }) {
  useEffect(() => {
    const s = document.getElementById('boot-s'), bar = document.getElementById('boot-bar');
    if (s) s.textContent = pct > 0 && pct < 1 ? 'Syncing your data…' : 'Loading';
    if (bar) { bar.classList.toggle('det', pct > 0 && pct < 1); bar.style.setProperty('--p', String(Math.max(0.06, pct || 0))); }
  }, [pct]);
  useEffect(() => {
    if (!ready) return;
    const el = document.getElementById('boot'); if (!el) return;
    // the data is already on screen underneath: the splash just gets out of the way, quickly
    el.classList.add('gone'); document.documentElement.classList.add('booted');
    const t = setTimeout(() => el.remove(), 300), u = setTimeout(() => document.documentElement.classList.add('settled'), 700);
    return () => { clearTimeout(t); clearTimeout(u); };
  }, [ready]);
  return null;
}

// while the on-screen keyboard is up, the tab bar steps aside so the field and its suggestions have the room
(() => {
  const vv = window.visualViewport; let maxH = 0;
  const kb = () => { const h = vv ? vv.height : innerHeight; maxH = Math.max(maxH, h, innerHeight); const t = document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,[contenteditable=true]'); document.documentElement.classList.toggle('kb', !!t && h < maxH - 140); };
  vv?.addEventListener('resize', kb); addEventListener('resize', kb); addEventListener('orientationchange', () => { maxH = 0; setTimeout(kb, 400); });
  addEventListener('focusin', () => setTimeout(kb, 350)); addEventListener('focusout', () => setTimeout(kb, 120));
})();
initNav();
render(<App />, document.getElementById('root'));
// fetch the PDF and spreadsheet engines quietly once the app has settled (not on a data-saving connection)
if (!navigator.connection?.saveData) setTimeout(() => (window.requestIdleCallback || setTimeout)(() => warmFileLibs()), 6000);
// keep the app on the device for weak or no connection (only where it is served from its own site)
if ('serviceWorker' in navigator && location.protocol === 'https:' && /(^|\.)vercel\.app$|^pestx/i.test(location.hostname) && !__DEV__) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
if (typeof __DEV__ !== 'undefined' && __DEV__) import('./debug.js').then((m) => m.install({ openPalette }));
addEventListener('unhandledrejection', (e) => { console.warn('unhandled', e.reason); });
