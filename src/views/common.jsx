import { h, Fragment } from 'preact';
import { useState, useMemo, useRef } from 'preact/hooks';
import { S, useStore, list, get, save, events, labelOf, NOUN, can, logEvent } from '../store.js';
import { open } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Sheet, Btn, Search, Row, Avatar, Check, Drop, FileThumb, uploadFiles, Empty, Pill, Input, present, toast, IconBtn } from '../ui.jsx';
import { rel, fmt, match, money, fmtDay, colorFor } from '../util.js';
import { JOB_STATUSES, QUOTE_STATUSES, INVOICE_STATUSES } from '../defaults.js';

export const jobStatus = (s) => JOB_STATUSES.find((x) => x.name === s) || JOB_STATUSES[0];
export const JobPill = ({ s }) => <Pill c={jobStatus(s).color} dot>{s}</Pill>;
export const QuotePill = ({ s }) => <Pill c={QUOTE_STATUSES[s] || 'var(--gray)'} dot>{s}</Pill>;
export const InvPill = ({ s }) => <Pill c={INVOICE_STATUSES[s] || 'var(--gray)'} dot>{s}</Pill>;
export const jobType = (n) => (S.settings?.jobTypes || []).find((t) => t.name === n) || { name: n || 'Job', icon: 'wrench', color: 'var(--gray)' };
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
export function Timeline({ cu, j, ids, all, limit = 40, empty = 'No activity yet' }) {
  useStore();
  const items = useMemo(() => {
    const idset = new Set(ids || []);
    return events().filter((e) => all || (cu && e.cu === cu) || (j && (e.j === j || e.i === j)) || (idset.size && idset.has(e.i))).slice(0, limit);
  }, [S.version, cu, j, all, ids?.join()]);
  if (!items.length) return <div class="muted sub" style="padding:8px 4px">{empty}</div>;
  return <div class="tl">{items.map((e, i) => { const [ic, c] = EV_ICON[e.k] || EV_ICON.update; return <div class="tl-i" style={`animation-delay:${Math.min(i, 8) * 35}ms`}><span class="tl-dot" style={`--c:${c}`}><Icon name={ic} size={12} sw={2.4} /></span><div class="tt">{e.x}</div><div class="tm">{rel(e.t)}{e.u && ` · ${memberName(e.u)}`}</div></div>; })}</div>;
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
  return <div class="col gap12">
    {atts.length > 0 && <div class="thumbs">{atts.map((f, i) => <FileThumb f={f} onRemove={readOnly ? null : () => put(cur().filter((_, j) => j !== i), `Removed attachment ${f.name}`)} />)}</div>}
    {!readOnly && touch && <div class="ph-add">
      <label class="ph-btn on"><Icon name="camera" size={21} sw={2} /><span>Take photo</span><input type="file" accept="image/*" capture="environment" hidden onChange={pick} /></label>
      <label class="ph-btn"><Icon name="photo" size={21} sw={2} /><span>Add from library</span><input type="file" accept="image/*" multiple hidden onChange={pick} /></label>
    </div>}
    {!readOnly && <Drop compact={touch} onFiles={add} label={touch ? 'Add a PDF or document' : 'Add photos or files'} icon={touch ? 'clip' : 'camera'} accept="image/*,application/pdf,.docx,.xlsx,.csv,.txt" />}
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
      {onCreate && <Row icon="plus" ic="var(--accent)" soft title={<span style="color:var(--accent)">{createLabel || `New ${NOUN[c]}`}</span>} onClick={async () => { const r = await onCreate(q); if (r) close(r.id); }} />}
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
  return <div class="chips">{team.map((m) => { const on = single ? value === m.id : value.includes(m.id); return <button class={`chip ${on ? 'on' : ''}`} onClick={() => onChange(single ? (on ? '' : m.id) : on ? value.filter((x) => x !== m.id) : [...value, m.id])}><Avatar name={m.name} c={m.color} size={20} />{m.name.split(' ')[0]}</button>; })}{!team.length && <span class="muted sub">Add team members under Team</span>}</div>;
}
export const Avatars = ({ ids: raw = [], size = 24 }) => { const ids = [...new Set(raw || [])]; return <span class="avatars">{ids.slice(0, 3).map((id) => { const m = member(id); return m && <Avatar name={m.name} c={m.color} size={size} />; })}{ids.length > 3 && <span class="c1 muted" style="margin-left:4px">+{ids.length - 3}</span>}</span>; };

// Bulk selection bar
export function BulkBar({ count, actions, onClear }) {
  if (!count) return null;
  return <div class="bulkbar glass-strong" role="toolbar" aria-label="Bulk actions"><span class="head tnum" style="white-space:nowrap">{count} selected</span>{actions.map((a) => <Btn size="sm" kind={a.danger ? 'danger' : 'gray'} icon={a.icon} onClick={a.onClick}>{a.label}</Btn>)}<IconBtn icon="xCircle" label="Clear selection" onClick={onClear} /></div>;
}
export const DateChip = ({ d, overdueRed = true }) => { if (!d) return null; const late = overdueRed && new Date(d) < new Date(new Date().setHours(0, 0, 0, 0)); return <span class="c1 tnum" style={late ? 'color:var(--red);font-weight:600' : 'color:var(--label2)'}>{fmtDay(d)}</span>; };
export { colorFor };
