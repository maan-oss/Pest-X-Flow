import { h, Fragment } from 'preact';
import { useState, useMemo, useRef, useEffect } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, logEvent } from '../store.js';
import { registerOpener, open } from '../nav.js';
import { Icon, ICON_CHOICES } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, NumInput, Slider, Segmented, Row, Avatar, Pill, Empty, Ico, Section, MenuButton, present, toast, confirmBox, useForm, openMenu, Swatches, IconGrid, chooseBox, useLayout } from '../ui.jsx';
import { ELink, PickField, MemberChips, member, Timeline, Attachments, useBoardFit, dragScroll } from './common.jsx';
import { HBars, BarChart, Ticker } from '../charts.jsx';
import { money, compact, fmt, fmtDay, dayDiff, by, isoDay, addDays, sum, uid, isEmail, round2, monthKey, addMonths } from '../util.js';
import { newQuote, newInvoice } from './money.jsx';
import { editJob } from './jobs.jsx';
import { editCustomer } from './customers.jsx';

const stageOf = (d) => get('pipelines', d.pipelineId)?.stages.find((s) => s.id === d.stageId);
const probOf = (d) => (d.prob != null && d.prob !== '' ? d.prob : stageOf(d)?.prob ?? 0) / 100;
export function PipelineRoot() {
  const st = useStore();
  const L = useLayout();
  const pipes = list('pipelines').sort(by((p) => p.order ?? 0));
  const [pid, setPid] = useState(S.prefs.pipeline || pipes[0]?.id);
  const [mode, setMode] = useState('board');
  const p = get('pipelines', pid) || pipes[0];
  useEffect(() => { if (!get('pipelines', pid) && pipes[0]) setPid(pipes[0].id); }, [st.version]);
  if (!p) return <Page title="Pipeline"><Empty icon="columns" title="No pipelines" message="Create a pipeline to track enquiries through to won work." action={can('pipeline', 3) && <Btn kind="filled" icon="plus" onClick={() => editPipeline()}>New pipeline</Btn>} /></Page>;
  const deals = list('deals').filter((d) => d.pipelineId === p.id);
  const openD = deals.filter((d) => !stageOf(d)?.won && !stageOf(d)?.lost);
  const won = deals.filter((d) => stageOf(d)?.won), lost = deals.filter((d) => stageOf(d)?.lost);
  const value = sum(openD, (d) => d.value), weighted = round2(sum(openD, (d) => d.value * probOf(d)));
  const winRate = won.length + lost.length ? won.length / (won.length + lost.length) : 0;
  const actions = <>
    <MenuButton icon="columns" label="Pipelines" items={() => [{ header: 'Pipelines' }, ...pipes.map((x) => ({ label: x.name, checked: x.id === p.id, onClick: () => { setPid(x.id); import('../store.js').then((m) => m.savePrefs({ pipeline: x.id })); } })), { sep: true }, can('pipeline', 3) && { label: 'Edit stages', icon: 'sliders', onClick: () => editPipeline(p.id) }, can('pipeline', 3) && { label: 'New pipeline', icon: 'plus', onClick: () => editPipeline() }, can('pipeline', 2) && { label: 'Add web enquiry', icon: 'webform', onClick: () => present(EnquirySheet, { pipelineId: p.id }) }]} />
    {can('pipeline', 2) && <IconBtn icon="plus" label="New deal" onClick={() => editDeal(null, { pipelineId: p.id, stageId: p.stages[0]?.id })} />}
  </>;
  return <Page title={p.name} subtitle={`${openD.length} open · ${money(value, true)}`} actions={actions}>
    <div class="grid g4 stg">
      <div class="card stat"><div class="sl"><Icon name="dollar" size={16} />Pipeline value</div><div class="sv"><Ticker value={value} format={(v) => compact(v)} /></div><div class="sd">{openD.length} open deals</div></div>
      <div class="card stat"><div class="sl"><Icon name="target" size={16} />Expected value</div><div class="sv"><Ticker value={weighted} format={(v) => compact(v)} /></div><div class="sd">Weighted by stage</div></div>
      <div class="card stat"><div class="sl"><Icon name="star" size={16} />Win rate</div><div class="sv"><Ticker value={winRate * 100} format={(v) => Math.round(v) + '%'} /></div><div class="sd">{won.length} won · {lost.length} lost</div></div>
      <div class="card stat"><div class="sl"><Icon name="chart" size={16} />Avg won deal</div><div class="sv">{compact(won.length ? sum(won, (d) => d.value) / won.length : 0)}</div><div class="sd">{money(sum(won, (d) => d.value), true)} won total</div></div>
    </div>
    <div class="toolbar mt16"><Segmented options={[{ value: 'board', label: 'Board' }, { value: 'insights', label: 'Insights' }]} value={mode} onChange={setMode} /><span class="c1 muted hide-phone">Drag cards between stages</span></div>
    {mode === 'board' ? (L === 'phone' ? <StageList p={p} deals={deals} /> : <Board p={p} deals={deals} />) : <Insights p={p} deals={deals} />}
  </Page>;
}
function Board({ p, deals }) {
  const [over, setOver] = useState(null);
  const fit = useBoardFit(p.stages.length);
  const d0 = useRef(null), ghost = useRef(), lp = useRef();
  const prevent = (e) => e.preventDefault();
  const begin = (d) => {
    d.active = true; d.el.classList.add('lift'); navigator.vibrate?.(10);
    const g = d.el.cloneNode(true); g.classList.remove('lift'); g.classList.add('kghost'); g.style.width = d.w + 'px'; g.style.left = d.x - d.ox + 'px'; g.style.top = d.y - d.oy + 'px'; document.body.appendChild(g); ghost.current = g;
    document.addEventListener('touchmove', prevent, { passive: false });
  };
  const down = (e, deal) => {
    if (!can('pipeline', 2) || e.button > 0) return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    d0.current = { deal, el, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, active: false, touch: e.pointerType === 'touch', moved: false };
    if (e.pointerType === 'touch') lp.current = setTimeout(() => { if (d0.current && !d0.current.moved) { begin(d0.current); el.setPointerCapture?.(e.pointerId); } }, 380);
    else el.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = d0.current; if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    const dist = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
    if (!d.active) { if (dist > 6) { d.moved = true; if (!d.touch) begin(d); else { clearTimeout(lp.current); d0.current = null; } } return; }
    ghost.current.style.left = e.clientX - d.ox + 'px'; ghost.current.style.top = e.clientY - d.oy + 'px';
    const col = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.dataset?.stage);
    setOver(col?.dataset.stage || null);
    dragScroll(d.el, e.clientY);
  };
  const up = () => {
    clearTimeout(lp.current);
    const d = d0.current; d0.current = null; document.removeEventListener('touchmove', prevent);
    if (!d) return;
    d.el.classList.remove('lift'); ghost.current?.remove(); ghost.current = null;
    if (!d.active) { if (!d.moved) editDeal(d.deal.id); return; }
    if (over && over !== d.deal.stageId) moveDeal(d.deal, over);
    setOver(null);
  };
  return <div class="kanban fit" ref={fit}>{p.stages.map((s) => {
    const items = deals.filter((d) => d.stageId === s.id).sort(by((d) => d.updatedAt, -1));
    return <div class={`kcol ${over === s.id ? 'over' : ''}`} data-stage={s.id}>
      <div class="kcol-h"><span class="dot" style={`--c:${s.color}`} />{s.name}<span class="tot">{compact(sum(items, (d) => d.value))}</span></div>
      {items.map((d) => { const c = get('customers', d.customerId); const late = d.followUpAt && dayDiff(d.followUpAt) <= 0 && !s.won && !s.lost; return <button class="kcard" style="touch-action:pan-x pan-y" onPointerDown={(e) => down(e, d)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => { e.preventDefault(); openMenu(e, dealMenu(d)); }} onKeyDown={(e) => e.key === 'Enter' && editDeal(d.id)}>
        <div class="row" style="align-items:flex-start;gap:8px"><div class="grow" style="min-width:0"><div style="font-weight:600;font-size:14px;line-height:1.3">{d.title}</div><div class="c1 muted ellip mt8" style="margin-top:3px">{c?.name || d.contactName || 'No contact'}{d.source ? ` · ${d.source}` : ''}</div></div>{member(d.ownerId) && <Avatar name={member(d.ownerId).name} c={member(d.ownerId).color} size={22} />}</div>
        <div class="row mt8" style="justify-content:space-between;margin-top:10px"><span class="tnum" style="font-weight:650;font-size:15px">{money(d.value, true)}</span><span class="row" style="gap:6px">{late && <Pill c="var(--orange)">Follow up</Pill>}{d.expectedClose && <span class="c1 muted">{fmtDay(d.expectedClose)}</span>}</span></div>
      </button>; })}
      {!items.length && <div class="c1 faint tc" style="padding:18px 8px">No deals</div>}
      {can('pipeline', 2) && !s.won && !s.lost && <button class="btn plain sm" style="justify-content:flex-start" onClick={() => editDeal(null, { pipelineId: p.id, stageId: s.id })}><Icon name="plus" size={15} />Add deal</button>}
    </div>;
  })}</div>;
}
// On a phone the pipeline is one stage at a time: a strip of stages across the top, that stage's deals as a full-width
// list under it. Swipe sideways to step through the stages; touch and hold a deal to move it.
function StageList({ p, deals }) {
  const [sid, setSid] = useState(() => (p.stages.find((s) => deals.some((d) => d.stageId === s.id)) || p.stages[0])?.id);
  const idx = Math.max(0, p.stages.findIndex((s) => s.id === sid)), s = p.stages[idx];
  const [dir, setDir] = useState(0);
  const strip = useRef(), t0 = useRef(null), lp = useRef();
  const to = (i) => { if (i < 0 || i >= p.stages.length || i === idx) return; setDir(i > idx ? 1 : -1); setSid(p.stages[i].id); };
  useEffect(() => { strip.current?.querySelector('[aria-selected="true"],.on')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, [sid]);
  if (!s) return null;
  const items = deals.filter((d) => d.stageId === s.id).sort(by((d) => d.updatedAt, -1));
  const count = (st) => deals.filter((d) => d.stageId === st.id).length;
  const hold = (e, d) => { const t = e.touches[0], x = t.clientX, y = t.clientY; lp.current = setTimeout(() => { lp.current = 'fired'; navigator.vibrate?.(8); openMenu({ clientX: x, clientY: y }, dealMenu(d)); }, 480); };
  const letGo = () => { if (lp.current !== 'fired') clearTimeout(lp.current); };
  return <>
    <div class="seg-scroll mb12" ref={strip}><Segmented options={p.stages.map((x) => ({ value: x.id, label: x.name, count: count(x) || undefined }))} value={s.id} onChange={(v) => to(p.stages.findIndex((x) => x.id === v))} /></div>
    <div class={`kstage ${dir > 0 ? 'fwd' : dir < 0 ? 'back' : ''}`} key={s.id}
      onTouchStart={(e) => { const t = e.touches[0]; t0.current = { x: t.clientX, y: t.clientY }; }}
      onTouchEnd={(e) => { const a = t0.current, t = e.changedTouches[0]; t0.current = null; if (!a || lp.current === 'fired') return; const dx = t.clientX - a.x, dy = t.clientY - a.y; if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.8) to(idx + (dx < 0 ? 1 : -1)); }}>
      <div class="kstage-h"><span class="dot" style={`--c:${s.color}`} /><span class="grow">{items.length ? `${items.length} deal${items.length > 1 ? 's' : ''}` : 'No deals'}</span><span class="tnum">{money(sum(items, (d) => d.value), true)}</span></div>
      {items.map((d) => { const c = get('customers', d.customerId); const late = d.followUpAt && dayDiff(d.followUpAt) <= 0 && !s.won && !s.lost; return <button class="kcard" key={d.id} onClick={() => { if (lp.current === 'fired') { lp.current = null; return; } editDeal(d.id); }}
        onTouchStart={(e) => hold(e, d)} onTouchMove={letGo} onTouchEnd={letGo} onContextMenu={(e) => { e.preventDefault(); if (lp.current !== 'fired') openMenu(e, dealMenu(d)); }}>
        <div class="row" style="align-items:flex-start;gap:10px"><div class="grow" style="min-width:0"><div style="font-weight:600;font-size:16px;line-height:1.3">{d.title}</div><div class="sub muted ellip" style="margin-top:3px">{c?.name || d.contactName || 'No contact'}{d.source ? ` · ${d.source}` : ''}</div></div>{member(d.ownerId) && <Avatar name={member(d.ownerId).name} c={member(d.ownerId).color} size={26} />}</div>
        <div class="row" style="justify-content:space-between;margin-top:12px"><span class="tnum" style="font-weight:650;font-size:17px">{money(d.value, true)}</span><span class="row" style="gap:6px">{late && <Pill c="var(--orange)">Follow up</Pill>}{d.expectedClose && <span class="c1 muted">{fmtDay(d.expectedClose)}</span>}</span></div>
      </button>; })}
      {can('pipeline', 2) && !s.won && !s.lost && <Btn kind="gray" icon="plus" block onClick={() => editDeal(null, { pipelineId: p.id, stageId: s.id })}>Add deal to {s.name}</Btn>}
      <div class="kstage-nav"><button class="link" disabled={idx === 0} onClick={() => to(idx - 1)}><Icon name="chevL" size={14} sw={2.4} />{p.stages[idx - 1]?.name || ''}</button><span class="c1 faint">{idx + 1} of {p.stages.length}</span><button class="link" disabled={idx === p.stages.length - 1} onClick={() => to(idx + 1)}>{p.stages[idx + 1]?.name || ''}<Icon name="chevR" size={14} sw={2.4} /></button></div>
    </div>
  </>;
}
export async function moveDeal(d, stageId) {
  const p = get('pipelines', d.pipelineId); const s = p.stages.find((x) => x.id === stageId);
  let lostReason = d.lostReason;
  if (s.lost) { const r = await chooseBox('Why was it lost?', d.title, ['Price', 'Went with competitor', 'Timing', 'No response', 'Other'].map((x) => ({ label: x, value: x }))); if (r == null) return; lostReason = r; }
  save('deals', { id: d.id, stageId, status: s.won ? 'won' : s.lost ? 'lost' : 'open', closedAt: s.won || s.lost ? new Date().toISOString() : null, lostReason, stageHistory: [...(d.stageHistory || []), { stageId, at: new Date().toISOString() }] }, { note: `${d.title} moved to ${s.name}` });
  toast(s.won ? 'Deal won' : `Moved to ${s.name}`, { icon: s.won ? 'star' : 'columns', color: s.color, action: s.won ? { label: 'Create job', fn: () => editJob(null, { customerId: d.customerId, title: d.title, dealId: d.id }) } : undefined });
}
function dealMenu(d) {
  const p = get('pipelines', d.pipelineId);
  return [{ header: 'Move to' }, ...(p?.stages || []).map((s) => ({ label: s.name, checked: d.stageId === s.id, onClick: () => moveDeal(d, s.id) })), { sep: true },
    can('quotes', 2) && { label: 'Click to quote', icon: 'quote', onClick: () => quoteFromDeal(d) },
    can('jobs', 2) && { label: 'Click to job', icon: 'wrench', onClick: () => jobFromDeal(d) },
    can('invoices', 2) && { label: 'Click to invoice', icon: 'receipt', onClick: () => invoiceFromDeal(d) },
    { label: 'Edit', icon: 'pencil', onClick: () => editDeal(d.id) },
    can('pipeline', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => { remove('deals', d.id); toast('Deal deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('deals', d.id) }); } }];
}
async function ensureCustomer(d) {
  if (d.customerId && get('customers', d.customerId)) return d.customerId;
  const r = await editCustomer(null, { name: d.contactName || d.title, email: d.contactEmail || '', mobile: d.contactPhone || '', status: 'Lead', source: d.source }, { noOpen: true });
  if (r && r.id) { save('deals', { id: d.id, customerId: r.id }); return r.id; }
  return null;
}
async function quoteFromDeal(d) { const cid = await ensureCustomer(d); if (!cid) return; newQuote({ customerId: cid, dealId: d.id, title: d.title }); const q = list('pipelines'); const p = get('pipelines', d.pipelineId); const qs = p?.stages.find((s) => /quot/i.test(s.name)); if (qs && d.stageId !== qs.id) moveDeal(get('deals', d.id), qs.id); }
async function jobFromDeal(d) { const cid = await ensureCustomer(d); if (cid) editJob(null, { customerId: cid, title: d.title, dealId: d.id }); }
async function invoiceFromDeal(d) { const cid = await ensureCustomer(d); if (cid) newInvoice({ customerId: cid, title: d.title, items: [{ id: uid(), desc: d.title, qty: 1, unit: 'ea', price: round2(d.value / 1.1), tax: true }] }); }

function Insights({ p, deals }) {
  const stageData = p.stages.map((s) => { const ds = deals.filter((d) => d.stageId === s.id); return { label: s.name, v: sum(ds, (d) => d.value), c: s.color, extra: `${ds.length}` }; });
  const months = Array.from({ length: 6 }, (_, i) => addMonths(new Date(), i - 5));
  const trend = months.map((m) => { const k = monthKey(m); return { label: fmt(m, 'm'), full: fmt(m, 'my'), won: sum(deals.filter((d) => stageOf(d)?.won && d.closedAt && monthKey(d.closedAt) === k), (d) => d.value), created: sum(deals.filter((d) => monthKey(d.createdAt) === k), (d) => d.value) }; });
  const srcs = {}; for (const d of deals) { const k = d.source || 'Unknown'; srcs[k] = (srcs[k] || 0) + d.value; }
  const lostR = {}; for (const d of deals.filter((d) => stageOf(d)?.lost)) { const k = d.lostReason || 'Unknown'; lostR[k] = (lostR[k] || 0) + 1; }
  return <div class="grid g2 fade-in">
    <div class="card pad"><div class="head mb16">Value by stage</div><HBars data={stageData} share={false} /></div>
    <div class="card pad"><div class="head mb16">Won vs new pipeline</div><BarChart data={trend} series={[{ key: 'created', c: 'color-mix(in srgb,var(--accent) 35%,var(--bg2))', name: 'New' }, { key: 'won', c: 'var(--green)', name: 'Won' }]} format={compact} height={200} per="month" /></div>
    <div class="card pad"><div class="head mb16">By lead source</div><HBars data={Object.entries(srcs).map(([k, v]) => ({ label: k, v, c: 'var(--indigo)' })).sort(by((d) => d.v, -1))} /></div>
    <div class="card pad"><div class="head mb16">Lost reasons</div>{Object.keys(lostR).length ? <HBars data={Object.entries(lostR).map(([k, v]) => ({ label: k, v, c: 'var(--red)' }))} format={(v) => String(v)} /> : <div class="muted sub">No lost deals.</div>}</div>
  </div>;
}

export const editDeal = (id, init) => present(DealSheet, { id, init });
registerOpener('deals', (id) => editDeal(id));
function DealSheet({ close, id, init = {} }) {
  useStore();
  const prev = get('deals', id);
  const pipes = list('pipelines');
  const f = useForm(prev ? { ...prev } : { pipelineId: pipes[0]?.id, stageId: pipes[0]?.stages[0]?.id, value: 0, ownerId: S.member?.id, source: '', expectedClose: addDays(new Date(), 30).toISOString(), ...init });
  const { v, set, err } = f;
  const p = get('pipelines', v.pipelineId) || pipes[0];
  const ed = can('pipeline', 2);
  const done = () => { if (!ed) return true; try { if (v.contactEmail && !isEmail(v.contactEmail)) throw Object.assign(new Error('Enter a valid email'), {}); const s = p.stages.find((x) => x.id === v.stageId); const r = save('deals', { ...v, status: s?.won ? 'won' : s?.lost ? 'lost' : 'open', stageHistory: prev ? (prev.stageId !== v.stageId ? [...(prev.stageHistory || []), { stageId: v.stageId, at: new Date().toISOString() }] : prev.stageHistory) : [{ stageId: v.stageId, at: new Date().toISOString() }] }); toast(prev ? 'Deal saved' : 'Deal added', { icon: 'columns', color: s?.color }); return r; } catch (e) { f.fail(e); } };
  const cur = prev && get('deals', id);
  return <Sheet close={close} title={prev ? 'Deal' : 'New Deal'} done={done} doneLabel={ed ? 'Save' : 'Done'} size="wide" footer={prev && ed && <><Btn kind="danger" icon="trash" onClick={() => { remove('deals', id); close(); toast('Deal deleted', { undo: () => restore('deals', id), icon: 'trash', color: 'var(--red)' }); }}>Delete</Btn><div class="grow" />{can('quotes', 2) && <Btn kind="gray" icon="quote" onClick={() => { close(); quoteFromDeal(cur); }}>Quote</Btn>}{can('jobs', 2) && <Btn kind="gray" icon="wrench" onClick={() => { close(); jobFromDeal(cur); }}>Job</Btn>}{can('invoices', 2) && <Btn kind="gray" icon="receipt" onClick={() => { close(); invoiceFromDeal(cur); }}>Invoice</Btn>}</>}>
    <div class="form-grid">
      <Field label="Deal" error={err.title} class="span2"><Input value={v.title} onChange={set('title')} autofocus placeholder="e.g. Kitchen renovation rewire" /></Field>
      <Field label="Pipeline"><Select value={v.pipelineId} onChange={(x) => { set('pipelineId')(x); set('stageId')(get('pipelines', x)?.stages[0]?.id); }} options={pipes.map((x) => ({ value: x.id, label: x.name }))} /></Field>
      <Field label="Value (inc GST)" error={err.value}><Input type="number" min="0" step="50" value={v.value} onChange={set('value')} inputmode="decimal" /></Field>
      <Field label="Stage" class="span2"><div class="chips">{p?.stages.map((s) => <button class={`chip ${v.stageId === s.id ? 'on' : ''}`} style={v.stageId === s.id ? `background:${s.color}` : ''} onClick={() => set('stageId')(s.id)}>{s.name}<span style="opacity:.7">{s.prob}%</span></button>)}</div></Field>
      <Field label={<span class="row" style="justify-content:space-between;width:100%">Win probability<span class="tnum" style="color:var(--label)">{v.prob != null && v.prob !== '' ? v.prob : (p?.stages.find((x) => x.id === v.stageId)?.prob ?? 0)}%{v.prob != null && v.prob !== '' && <button type="button" class="link" style="margin-left:8px;font-size:12px" onClick={() => set('prob')(null)}>Use stage</button>}</span></span>} class="span2" hint="Expected value = deal value × probability. Defaults to the stage’s probability."><Slider value={v.prob != null && v.prob !== '' ? v.prob : (p?.stages.find((x) => x.id === v.stageId)?.prob ?? 0)} min={0} max={100} step={5} format={(x) => `${x}%`} label="Win probability" onChange={(x) => set('prob')(x)} color={p?.stages.find((x) => x.id === v.stageId)?.color} /></Field>
      <Field label="Customer" hint="Or leave empty and enter the enquiry’s contact details"><PickField c="customers" value={v.customerId} onChange={set('customerId')} placeholder="New enquiry (no customer yet)" allowNone /></Field>
      <Field label="Expected close"><Input type="date" value={v.expectedClose ? isoDay(v.expectedClose) : ''} onChange={(x) => set('expectedClose')(x ? new Date(x + 'T12:00').toISOString() : null)} /></Field>
      {!v.customerId && <><Field label="Contact name"><Input value={v.contactName} onChange={set('contactName')} /></Field><Field label="Contact phone"><Input type="tel" value={v.contactPhone} onChange={set('contactPhone')} /></Field><Field label="Contact email" class="span2"><Input type="email" value={v.contactEmail} onChange={set('contactEmail')} /></Field></>}
      <Field label="Source"><Select value={v.source} onChange={set('source')} placeholder="Unknown" options={S.settings?.leadSources || []} /></Field>
      <Field label="Follow up on" hint="Creates a follow-up task automatically"><Input type="date" value={v.followUpAt ? isoDay(v.followUpAt) : ''} onChange={(x) => set('followUpAt')(x ? new Date(x + 'T09:00').toISOString() : null)} /></Field>
      <Field label="Owner" class="span2"><MemberChips single value={v.ownerId} onChange={set('ownerId')} /></Field>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={3} /></Field>
      <div class="span2"><div class="flabel mb8">Photos & files</div><Attachments value={v.attachments} onChange={set('attachments')} readOnly={!ed} /></div>
      {prev && <div class="span2"><div class="flabel mb8">History</div><div class="card pad"><div class="tl">{(prev.stageHistory || []).slice().reverse().map((hx) => { const s = p?.stages.find((x) => x.id === hx.stageId); return <div class="tl-i"><span class="tl-dot" style={`--c:${s?.color || 'var(--gray)'}`}><Icon name="columns" size={11} sw={2.4} /></span><div class="tt">{s?.name || 'Stage'}</div><div class="tm">{fmt(hx.at)}</div></div>; })}</div></div></div>}
      {prev && <div class="span2 row wrap" style="gap:6px">{v.customerId && <ELink c="customers" id={v.customerId} />}{list('quotes').filter((q) => q.dealId === id).map((q) => <ELink c="quotes" id={q.id} />)}{list('jobs').filter((j) => j.dealId === id).map((j) => <ELink c="jobs" id={j.id} />)}</div>}
    </div>
  </Sheet>;
}

export const editPipeline = (id) => present(PipelineSheet, { id });
function PipelineSheet({ close, id }) {
  const prev = get('pipelines', id);
  const [v, setV] = useState(prev ? JSON.parse(JSON.stringify(prev)) : { name: '', icon: 'target', color: 'var(--blue)', order: list('pipelines').length, stages: [{ id: uid('s'), name: 'New', prob: 10, color: 'var(--gray)' }, { id: uid('s'), name: 'Quoted', prob: 50, color: 'var(--blue)' }, { id: uid('s'), name: 'Won', prob: 100, color: 'var(--green)', won: true }, { id: uid('s'), name: 'Lost', prob: 0, color: 'var(--red)', lost: true }] });
  const up = (i, patch) => setV({ ...v, stages: v.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const mv = (i, d) => { const a = [...v.stages]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); setV({ ...v, stages: a }); };
  const done = () => { if (!v.name.trim()) { toast('Name the pipeline', { icon: 'warn', color: 'var(--orange)' }); return false; } if (!v.stages.length) return false; save('pipelines', v); toast('Pipeline saved'); };
  return <Sheet close={close} title={prev ? 'Edit Pipeline' : 'New Pipeline'} done={done} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={async () => { const n = list('deals').filter((d) => d.pipelineId === id).length; if (n) return toast(`Move or delete its ${n} deals first`, { icon: 'warn', color: 'var(--orange)' }); if (await confirmBox({ title: 'Delete pipeline?', ok: 'Delete', destructive: true })) { remove('pipelines', id); close(); } }}>Delete pipeline</Btn>}>
    <div class="col gap16">
      <Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} autofocus /></Field>
      <Field label="Colour"><Swatches value={v.color} onChange={(x) => setV({ ...v, color: x })} /></Field>
      <Field label="Icon"><IconGrid value={v.icon} onChange={(x) => setV({ ...v, icon: x })} color={v.color} choices={ICON_CHOICES.slice(0, 24)} /></Field>
      <div><div class="flabel mb8">Stages</div><div class="list">{v.stages.map((s, i) => <div class="lr" style="gap:8px;flex-wrap:wrap">
        <button class="dot" style={`--c:${s.color};width:18px;height:18px`} aria-label="Stage colour" onClick={(e) => openMenu(e, ['var(--gray)', 'var(--blue)', 'var(--cyan)', 'var(--teal)', 'var(--indigo)', 'var(--purple)', 'var(--orange)', 'var(--green)', 'var(--red)'].map((c) => ({ label: c.replace(/var\(--|\)/g, ''), onClick: () => up(i, { color: c }) })))} />
        <input class="input grow" style="height:34px;min-width:120px" value={s.name} maxLength={40} onInput={(e) => up(i, { name: e.currentTarget.value })} aria-label="Stage name" />
        <NumInput value={s.prob} min={0} max={100} decimals={0} onChange={(x) => up(i, { prob: Math.max(0, Math.min(100, Number(x) || 0)) })} label="Probability %" align="right" style="height:34px;width:64px" />
        <Select value={s.won ? 'won' : s.lost ? 'lost' : 'open'} onChange={(x) => up(i, { won: x === 'won', lost: x === 'lost' })} options={[{ value: 'open', label: 'Open' }, { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }]} class="" />
        <IconBtn icon="chevU" label="Move up" size={16} disabled={i === 0} onClick={() => mv(i, -1)} /><IconBtn icon="chevD" label="Move down" size={16} disabled={i === v.stages.length - 1} onClick={() => mv(i, 1)} />
        <IconBtn icon="minusCircle" label="Remove stage" size={18} style="color:var(--red)" onClick={() => { if (list('deals').some((d) => d.stageId === s.id)) return toast('This stage has deals', { icon: 'warn', color: 'var(--orange)' }); setV({ ...v, stages: v.stages.filter((_, j) => j !== i) }); }} />
      </div>)}</div>
      <Btn kind="plain" icon="plus" class="mt8" onClick={() => setV({ ...v, stages: [...v.stages.filter((s) => !s.won && !s.lost), { id: uid('s'), name: 'New stage', prob: 50, color: 'var(--blue)' }, ...v.stages.filter((s) => s.won || s.lost)] })}>Add stage</Btn></div>
    </div>
  </Sheet>;
}

// Web enquiries: paste a website form email (or fill it in) and it becomes a deal with an auto follow-up task.
export function EnquirySheet({ close, pipelineId }) {
  const [raw, setRaw] = useState('');
  const [v, setV] = useState({ name: '', email: '', phone: '', message: '', value: 0 });
  const parse = (t) => {
    const get_ = (re) => (t.match(re) || [])[1]?.trim() || '';
    setV({ name: get_(/name\s*[:\-]\s*(.+)/i), email: (t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0], phone: (t.match(/(\+?61|0)[\d\s]{8,12}/) || [''])[0].trim(), message: get_(/(?:message|enquiry|details|comments)\s*[:\-]\s*([\s\S]+)/i).slice(0, 2000) || t.slice(0, 600), value: 0 });
  };
  const p = get('pipelines', pipelineId);
  const done = () => {
    if (!v.name && !v.email && !v.phone) { toast('Add a name, email or phone', { icon: 'warn', color: 'var(--orange)' }); return false; }
    if (v.email && !isEmail(v.email)) { toast('That email looks wrong', { icon: 'warn', color: 'var(--orange)' }); return false; }
    const existing = v.email && list('customers').find((c) => c.email === v.email.toLowerCase());
    save('deals', { pipelineId, stageId: p.stages[0].id, title: v.message ? v.message.split(/[.\n]/)[0].slice(0, 80) : `Enquiry from ${v.name || v.email}`, customerId: existing?.id || null, contactName: v.name, contactEmail: v.email, contactPhone: v.phone, notes: v.message, value: Number(v.value) || 0, source: 'Website form', ownerId: S.member?.id, status: 'open', stageHistory: [{ stageId: p.stages[0].id, at: new Date().toISOString() }] });
    toast('Enquiry added — call task created', { icon: 'webform', color: 'var(--blue)' });
  };
  return <Sheet close={close} title="Web Enquiry" done={done} doneLabel="Add">
    <div class="col gap12">
      <Field label="Paste the enquiry email or form submission" hint="Name, email, phone and message are picked out automatically."><TextArea value={raw} onChange={(x) => { setRaw(x); parse(x); }} rows={5} placeholder={'Name: Sarah Chen\nEmail: sarah@example.com\nPhone: 0412 345 678\nMessage: Need two extra power points…'} /></Field>
      <div class="form-grid"><Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} /></Field><Field label="Phone"><Input value={v.phone} onChange={(x) => setV({ ...v, phone: x })} /></Field><Field label="Email" class="span2"><Input type="email" value={v.email} onChange={(x) => setV({ ...v, email: x })} /></Field><Field label="Message" class="span2"><TextArea value={v.message} onChange={(x) => setV({ ...v, message: x })} rows={3} /></Field><Field label="Estimated value"><Input type="number" min="0" value={v.value} onChange={(x) => setV({ ...v, value: x })} /></Field></div>
    </div>
  </Sheet>;
}
