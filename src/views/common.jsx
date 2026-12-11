import { h, Fragment } from 'preact';
import { useState, useMemo, useRef, useLayoutEffect, useEffect } from 'preact/hooks';
import { S, useStore, list, get, save, events, labelOf, NOUN, can, logEvent } from '../store.js';
import { open } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Sheet, Btn, Search, Row, Avatar, Check, Drop, FileThumb, uploadFiles, Empty, Pill, Input, present, toast, IconBtn, openMenu } from '../ui.jsx';
import { rel, fmt, match, money, fmtDay, colorFor } from '../util.js';
import { JOB_STATUSES, QUOTE_STATUSES, INVOICE_STATUSES } from '../defaults.js';

export const jobStatus = (s) => JOB_STATUSES.find((x) => x.name === s) || JOB_STATUSES[0];
export const JobPill = ({ s }) => <Pill c={jobStatus(s).color} dot>{s}</Pill>;
export const QuotePill = ({ s }) => <Pill c={QUOTE_STATUSES[s] || 'var(--gray)'} dot>{s}</Pill>;
export const InvPill = ({ s }) => <Pill c={INVOICE_STATUSES[s] || 'var(--gray)'} dot>{s}</Pill>;
export const jobType = (n) => (S.settings?.jobTypes || []).find((t) => t.name === n) || { name: n || 'Job', icon: 'wrench', color: 'var(--accent)' };
export const taskType = (n) => (S.settings?.taskTypes || []).find((t) => t.name === n) || { name: n || 'Task', icon: 'tasks', color: 'var(--gray)' };
export const assetType = (n) => (S.settings?.assetTypes || []).find((t) => t.name === n) || { name: n, icon: 'box', months: 12 };
export const custIcon = (c) => c?.icon || (c?.type === 'Residential' ? 'house' : c?.type === 'Industrial' ? 'factory' : 'building');
export const member = (id) => get('team', id);
export const memberName = (id) => get('team', id)?.name || '';

const ELINK = { customers: 'people', jobs: 'wrench', quotes: 'quote', invoices: 'receipt', deals: 'columns', tasks: 'tasks', team: 'idcard', documents: 'doc', sites: 'pin', submissions: 'form' };
export function ELink({ c, id, label }) {
  const r = get(c, id);
  if (!r) return null;
  return <button class="elink" onClick={(e) => { e.stopPropagation(); open(c === 'sites' ? 'customers' : c, c === 'sites' ? r.customerId : id); }} title={`Open ${NOUN[c]}`}><Icon name={ELINK[c] || 'link'} size={15} /><span class="ellip">{label || labelOf(c, r)}</span>{r.deleted && <span class="faint">(deleted)</span>}</button>;
}

const EV_ICON = { create: ['plus', 'var(--blue)'], update: ['pencil', 'var(--gray)'], status: ['checkCircle', 'var(--green)'], delete: ['trash', 'var(--red)'], email: ['mail', 'var(--blue)'], sms: ['message', 'var(--green)'], call: ['phone', 'var(--green)'], note: ['note', 'var(--yellow)'], payment: ['dollar', 'var(--green)'], auto: ['auto', 'var(--purple)'], file: ['clip', 'var(--teal)'], form: ['form', 'var(--orange)'] };
// What each kind of event looks like. A record being created shows that record's own icon (a plus would read as a
// button to add something).
export function evIcon(e) {
  if (e.k === 'create') return [ELINK[e.c] || 'plus', 'var(--blue)'];
  return EV_ICON[e.k] || EV_ICON.update;
}
// where an event leads: the record it is about, if that record still exists and is not the page you are already on
function evTarget(e, here) {
  if (!e.c || !e.i || e.i === here) return null;
  const r = get(e.c, e.i); if (!r || r.deleted) return null;
  if (e.c === 'sites') return r.customerId && r.customerId !== here ? () => open('customers', r.customerId) : null;
  return ELINK[e.c] ? () => open(e.c, e.i) : null;
}
// A run of events, newest first. The line joins the first dot to the last and never runs past either end; every
// event about another record opens it.
export function TimelineList({ items, here, render }) {
  return <ol class="tl">{items.map((e, i) => {
    const [ic, c] = e.icon ? [e.icon, e.color] : evIcon(e), act = e.go !== undefined ? e.go : evTarget(e, here), Tag = act ? 'button' : 'div';
    return <li class="tl-i" key={e.id || i} style={`--d:${Math.min(i, 8) * 35}ms`}><Tag class={`tl-b ${act ? 'click' : ''}`} onClick={act || undefined} type={act ? 'button' : undefined}>
      <span class="tl-dot" style={`--c:${c}`}><Icon name={ic} size={12} sw={2.4} /></span><span class="tt">{e.x}</span><span class="tm">{e.tm ?? <>{rel(e.t)}{e.u && ` · ${memberName(e.u)}`}</>}</span>
      {act && <Icon name="chevR" size={13} sw={2.4} class="tl-go" />}</Tag></li>;
  })}</ol>;
}
export function Timeline({ cu, j, ids, all, limit = 40, empty = 'No activity yet', skip }) {
  useStore();
  const items = useMemo(() => {
    const idset = new Set(ids || []);
    return events().filter((e) => (!skip || !skip(e)) && (all || (cu && e.cu === cu) || (j && (e.j === j || e.i === j)) || (idset.size && idset.has(e.i)))).slice(0, limit);
  }, [S.version, cu, j, all, ids?.join()]);
  if (!items.length) return <div class="muted sub" style="padding:8px 4px">{empty}</div>;
  return <TimelineList items={items} here={cu || j} />;
}

export function NoteBox({ cu, j, c, i }) {
  const [t, set] = useState('');
  const add = () => { if (!t.trim()) return; logEvent({ k: 'note', c, i, cu, j, x: t.trim().slice(0, 1000) }); set(''); toast('Note added', { icon: 'note', color: 'var(--yellow)' }); };
  return <div class="row" style="margin-bottom:12px"><input class="input" placeholder="Add a note…" value={t} maxLength={1000} onInput={(e) => set(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /><Btn kind="tinted" onClick={add} disabled={!t.trim()}>Add</Btn></div>;
}

export function Checklist({ items = [], onChange, readOnly, c = 'var(--accent)' }) {
  const [txt, set] = useState('');
  const done = items.filter((x) => x.done).length;
  const add = () => { if (!txt.trim()) return; onChange([...items, { id: Math.random().toString(36).slice(2, 10), text: txt.trim().slice(0, 300), done: false }]); set(''); };
  return <div>
    {items.length > 0 && <div class="row" style="padding:0 4px 8px"><div class="progress grow"><i style={`width:${(done / items.length) * 100}%;background:${c}`} /></div><span class="c1 muted tnum">{done}/{items.length}</span></div>}
    <div class="list">
      {items.map((it) => <div class="lr" style="--sep-in:50px"><Check on={it.done} c={c} label={it.text} onChange={(v) => !readOnly && onChange(items.map((x) => (x.id === it.id ? { ...x, done: v } : x)))} /><div class={`grow ${it.done ? 'done-text' : ''}`}>{it.text}</div>{!readOnly && <IconBtn icon="x" size={15} label="Remove item" style="color:var(--label3)" onClick={() => onChange(items.filter((x) => x.id !== it.id))} />}</div>)}
      {!readOnly && <div class="lr" style="--sep-in:50px"><span class="check" style="border-style:dashed" /><input class="grow" style="border:0;background:none;height:32px;font-size:var(--fs-body)" placeholder="Add item" value={txt} maxLength={300} onInput={(e) => set(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />{txt && <Btn size="sm" kind="tinted" onClick={add}>Add</Btn>}</div>}
    </div>
  </div>;
}

const coarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;
// Photos and files on any record. Given c + rec it saves straight to that record; given value + onChange it edits a
// list held by a form, for a record that is saved when its sheet is. On a phone: the camera, the library, or a file.
export function Attachments({ c, rec, readOnly, value, onChange }) {
  const held = !!onChange, atts = (held ? value : rec?.attachments) || [];
  const latest = useRef(atts); latest.current = atts;
  const cur = () => (held ? latest.current : get(c, rec.id)?.attachments || []);
  const put = (next, note) => { if (held) { latest.current = next; onChange(next); } else save(c, { id: rec.id, attachments: next }, { note }); };
  const add = async (fl) => { const up = await uploadFiles(fl); if (up.length) { put([...cur(), ...up], `Added ${up.length} attachment${up.length > 1 ? 's' : ''}`); if (!held) toast(`${up.length} file${up.length > 1 ? 's' : ''} attached`, { icon: 'clip', color: 'var(--teal)' }); } };
  const pick = (e) => { const fl = e.currentTarget.files; if (fl?.length) add(fl); e.currentTarget.value = ''; };
  const touch = coarse();
  const [over, setOver] = useState(0), [busy, setBusy] = useState(0);
  const inp = useRef(), cam = useRef(), lib = useRef();
  const take = async (fl) => { const n = fl?.length || 0; if (!n) return; setBusy(n); try { await add(fl); } finally { setBusy(0); } };
  const pickIt = (e) => { const fl = e.currentTarget.files; if (fl?.length) take([...fl]); e.currentTarget.value = ''; };
  const addMenu = (e) => {
    if (!touch) return inp.current.click();
    openMenu(e.currentTarget, [{ label: 'Take photo', icon: 'camera', onClick: () => cam.current.click() }, { label: 'Photo library', icon: 'photo', onClick: () => lib.current.click() }, { label: 'Choose file', icon: 'doc', onClick: () => inp.current.click() }]);
  };
  // one grid: every file is the same tile, and adding is the last tile in the row; drop files anywhere on it
  return <div class={`fgrid ${over ? 'over' : ''}`}
    onDragEnter={readOnly ? undefined : (e) => { e.preventDefault(); setOver((n) => n + 1); }} onDragOver={readOnly ? undefined : (e) => e.preventDefault()}
    onDragLeave={readOnly ? undefined : () => setOver((n) => Math.max(0, n - 1))} onDrop={readOnly ? undefined : (e) => { e.preventDefault(); setOver(0); take([...e.dataTransfer.files]); }}>
    {atts.map((f, i) => <FileThumb key={f.aid || f.lid || i} f={f} list={atts} onRemove={readOnly ? null : () => put(cur().filter((_, j) => j !== i), `Removed attachment ${f.name}`)} />)}
    {Array.from({ length: busy }).map(() => <div class="ft"><div class="ft-tile up"><span class="spinner" /></div><div class="ft-name faint">Uploading…</div></div>)}
    {!readOnly && <div class="ft ft-add"><button type="button" class="ft-tile" onClick={addMenu} aria-label="Add photos or files"><span class="ft-plus"><Icon name={over ? 'download' : 'plus'} size={22} sw={2.2} /></span></button><div class="ft-name">{over ? 'Drop to add' : atts.length ? 'Add' : 'Add files'}</div>
      <input ref={inp} type="file" accept="image/*,application/pdf,.docx,.xlsx,.csv,.txt" multiple hidden onChange={pickIt} /><input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={pickIt} /><input ref={lib} type="file" accept="image/*" multiple hidden onChange={pickIt} /></div>}
    {readOnly && !atts.length && <div class="c1 muted">Nothing attached.</div>}
  </div>;
}

// Generic record picker sheet
function PickerSheet({ close, c, title, filter, allowNone, render: rnd, createLabel, onCreate }) {
  useStore();
  const [q, setQ] = useState('');
  const rows = list(c).filter((r) => (!filter || filter(r)) && match(q, labelOf(c, r), r.email, r.address, r.mobile, r.phone)).slice(0, 200);
  return <Sheet close={close} title={title} doneLabel={null}>
    <Search value={q} onChange={setQ} autofocus placeholder={`Search ${NOUN[c]}s`} />
    <div class="list mt12">
      {onCreate && <Row icon="plus" ic="var(--accent)" soft title={<span style="color:var(--accent-ink)">{createLabel || `New ${NOUN[c]}`}</span>} onClick={async () => { const r = await onCreate(q); if (r) close(r.id); }} />}
      {allowNone && <Row title={<span class="muted">None</span>} onClick={() => close('')} />}
      {rows.map((r) => rnd ? rnd(r, () => close(r.id)) : <Row wrap title={labelOf(c, r)} sub={r.address || r.email || r.role} onClick={() => close(r.id)} />)}
      {!rows.length && <div class="lr muted">No matches</div>}
    </div>
  </Sheet>;
}
export const pick = (c, opts = {}) => present(PickerSheet, { c, ...opts, title: opts.title || `Choose ${NOUN[c]}` });
export function PickField({ c, value, onChange, placeholder = 'Choose', title, filter, allowNone, onCreate, createLabel, error, disabled }) {
  useStore();
  const r = get(c, value);
  return <button class={`input row ${error ? 'err' : ''}`} style="text-align:left;justify-content:space-between;cursor:pointer" disabled={disabled} onClick={async () => { const id = await pick(c, { title, filter, allowNone, onCreate, createLabel }); if (id !== undefined) onChange(id); }}>
    <span class={`ellip ${r ? '' : 'faint'}`}>{r ? labelOf(c, r) : placeholder}</span><Icon name="chevUD" size={14} style="color:var(--label3)" />
  </button>;
}
export function MemberChips({ value = [], onChange, single }) {
  useStore();
  const team = list('team').filter((m) => m.active !== false);
  return <div class="chips">{team.map((m) => { const on = single ? value === m.id : value.includes(m.id); return <button class={`chip ${on ? 'on' : ''}`} onClick={() => onChange(single ? (on ? '' : m.id) : on ? value.filter((x) => x !== m.id) : [...value, m.id])}><Avatar m={m} size={20} />{m.name.split(' ')[0]}</button>; })}{!team.length && <span class="muted sub">Add team members under Team</span>}</div>;
}
export const Avatars = ({ ids: raw = [], size = 24 }) => { const ids = [...new Set(raw || [])]; return <span class="avatars">{ids.slice(0, 3).map((id) => { const m = member(id); return m && <Avatar m={m} size={size} />; })}{ids.length > 3 && <span class="c1 muted" style="margin-left:4px">+{ids.length - 3}</span>}</span>; };

// Bulk selection bar
export function BulkBar({ count, actions, onClear, active }) {
  const show = active === undefined ? count > 0 : !!active;
  const [mounted, setM] = useState(show), [out, setOut] = useState(false);
  const keep = useRef({ count, actions });
  if (show) keep.current = { count, actions };
  useEffect(() => {
    if (show) { setM(true); setOut(false); return; }
    if (!mounted) return;
    setOut(true); const t = setTimeout(() => { setM(false); setOut(false); }, 300);
    return () => clearTimeout(t);
  }, [show]);
  if (!show && !mounted) return null;
  const k = keep.current, none = !k.count;
  return <div class={`bulkbar glass-strong ${out || !show ? 'out' : ''}`} role="toolbar" aria-label="Bulk actions" inert={out || !show || undefined}>
    <span class="head tnum bulk-n" style="white-space:nowrap">{none ? 'Select items' : <><span key={k.count} class="num-pop">{k.count}</span> selected</>}</span>
    {k.actions.filter(Boolean).map((a) => <Btn size="sm" kind={a.danger ? 'danger' : 'gray'} icon={a.icon} disabled={none} onClick={a.onClick}>{a.label}</Btn>)}
    <IconBtn icon="xCircle" label="Done selecting" onClick={onClear} />
  </div>;
}
export const DateChip = ({ d, overdueRed = true }) => { if (!d) return null; const late = overdueRed && new Date(d) < new Date(new Date().setHours(0, 0, 0, 0)); return <span class="c1 tnum" style={late ? 'color:var(--red);font-weight:600' : 'color:var(--label2)'}>{fmtDay(d)}</span>; };
export { colorFor };

// ---------- Desktop table ----------
// On a computer a list is a table: one line per record across the whole window, with columns you can sort by.
// cols: [{ key, label, w (a grid track), render(row), sort(row), align: 'r' }]
export function DataTable({ cols, rows, onRow, menu, bulk, toggle, label }) {
  const [sort, setSort] = useState(null);
  const sorted = useMemo(() => {
    const c = sort && cols.find((x) => x.key === sort.k); if (!c?.sort) return rows;
    return [...rows].sort((a, b) => { const x = c.sort(a), y = c.sort(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, sort]);
  const tpl = (bulk ? '28px ' : '') + cols.map((c) => c.w || 'minmax(0,1fr)').join(' ');
  const flip = (k) => setSort((x) => (x?.k !== k ? { k, dir: 1 } : x.dir === 1 ? { k, dir: -1 } : null));
  // FLIP: remember where every row was, and when the order changes let each one travel from there
  const box = useRef(), was = useRef(new Map()), order = useRef('');
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const now = new Map(), rowsEl = el.querySelectorAll(':scope>.dt-r'), sig = sorted.map((r) => r.id).join();
    rowsEl.forEach((n) => now.set(n.dataset.k, n.offsetTop));
    const moved = order.current && order.current !== sig && rowsEl.length <= 600 && !matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (moved) {
      const vh = innerHeight; let i = 0;
      rowsEl.forEach((n) => {
        const a = was.current.get(n.dataset.k), b = now.get(n.dataset.k); if (a == null || a === b) return;
        const r = n.getBoundingClientRect(); if (r.bottom < -vh || r.top > vh * 2) return;
        const d = Math.max(-vh, Math.min(vh, a - b));
        n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 460, delay: Math.min(i++, 14) * 9, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
      });
    }
    was.current = now; order.current = sig;
  });
  return <div class="dt card" role="table" aria-label={label} style={`--dt:${tpl}`} ref={box}>
    <div class="dt-h" role="row">{bulk && <span />}{cols.map((c) => (c.sort
      ? <button role="columnheader" class={`dt-th ${c.align || ''} ${sort?.k === c.key ? 'on' : ''}`} aria-sort={sort?.k === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} onClick={() => flip(c.key)}>{c.label}<Icon name={sort?.k === c.key && sort.dir === -1 ? 'chevD' : 'chevU'} size={11} sw={2.8} class="dt-arrow" /></button>
      : <span role="columnheader" class={`dt-th ${c.align || ''}`}>{c.label}</span>))}</div>
    {sorted.map((r) => <div key={r.id} data-k={r.id} role="row" tabIndex={0} class={`dt-r ${bulk?.has(r.id) ? 'sel' : ''}`} onClick={() => (bulk ? toggle(r.id) : onRow(r))} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRow(r); }}
      onContextMenu={menu ? (e) => { e.preventDefault(); openMenu(e, menu(r)); } : undefined}>
      {bulk && <span onClick={(e) => e.stopPropagation()}><Check on={bulk.has(r.id)} onChange={() => toggle(r.id)} label="Select row" /></span>}
      {cols.map((c) => <div role="cell" class={`dt-c ${c.align || ''}`}>{c.render(r)}</div>)}
    </div>)}
  </div>;
}

// ---------- Boards that fit ----------
// A board never scrolls sideways on a tablet or computer. Its columns share the width; when there are more stages than
// fit at a readable width they wrap onto a second row, using the height of the window instead.
export function useBoardFit(n, min = 190) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => { const w = el.clientWidth; if (!w) return; const per = Math.max(1, Math.floor((w + 12) / (min + 12))), rows = Math.ceil(n / per); el.style.setProperty('--kcols', Math.ceil(n / rows)); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [n, min]);
  return ref;
}
/** While a card is dragged near the top or bottom of the page, the page scrolls to follow. */
export function dragScroll(el, y) {
  const sc = el?.closest?.('.scroller'); if (!sc) return; const r = sc.getBoundingClientRect();
  if (y > r.bottom - 70) sc.scrollTop += 16; else if (y < r.top + 110) sc.scrollTop -= 16;
}
