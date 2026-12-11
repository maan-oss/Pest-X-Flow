import { h, Fragment } from 'preact';
import { useState, useMemo, useRef } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, nextNumber } from '../store.js';
import { open, push, select, deselect } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, usePanel, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Search, Segmented, Row, Avatar, Pill, Empty, Ico, Section, KV, MenuButton, present, toast, confirmBox, useForm, Check, openMenu, useLayout } from '../ui.jsx';
import { Timeline, NoteBox, ELink, JobPill, jobStatus, jobType, Attachments, BulkBar, PickField, MemberChips, Avatars, Checklist, member, assetType, DataTable, useBoardFit, dragScroll } from './common.jsx';
import { money, fmt, fmtDay, fmtTime, match, dayDiff, by, toLocalInput, sum, round2, isoDay, addDays } from '../util.js';
import { JOB_STATUSES, JOB_CHECKLIST } from '../defaults.js';
import { startCall, composeSMS, composeEmail } from '../comms.jsx';
import { invTotal } from '../automation.js';
import { exportXLSX } from '../files.js';
import { JobPhotos, ReportCard, openReport, shareReport } from './report.jsx';
import { editCustomer } from './customers.jsx';
import { newInvoice, newQuote } from './money.jsx';
import { fillForm } from './forms.jsx';

const SEGS = [{ value: 'active', label: 'Active' }, { value: 'Scheduled', label: 'Scheduled' }, { value: 'In progress', label: 'In progress' }, { value: 'Completed', label: 'To invoice' }, { value: 'all', label: 'All' }];
export const JOB_COLS = [{ label: 'Job', key: 'number' }, { label: 'Title', key: 'title', w: 36 }, { label: 'Customer', get: (j) => get('customers', j.customerId)?.name, w: 28 }, { label: 'Type', key: 'type' }, { label: 'Status', key: 'status' }, { label: 'Start', get: (j) => (j.start ? `${fmt(j.start)} ${fmtTime(j.start)}` : '') }, { label: 'Assigned', get: (j) => (j.assignees || []).map((id) => get('team', id)?.name).filter(Boolean).join(', ') }, { label: 'Invoice', get: (j) => get('invoices', j.invoiceId)?.number || '' }];

export function JobsRoot({ sel, layout }) {
  const st = useStore();
  const [q, setQ] = useState(''), [seg, setSeg] = useState('active'), [mode, setMode] = useState('list'), [tech, setTech] = useState(''), [bulk, setBulk] = useState(null);
  const jobs = list('jobs');
  const rows = useMemo(() => {
    let r = jobs.filter((j) => match(q, j.number, j.title, j.type, get('customers', j.customerId)?.name, get('sites', j.siteId)?.address));
    if (tech) r = r.filter((j) => (j.assignees || []).includes(tech));
    if (seg === 'active') r = r.filter((j) => ['Scheduled', 'In progress', 'On hold'].includes(j.status));
    else if (seg !== 'all') r = r.filter((j) => j.status === seg);
    return r.sort(seg === 'all' || seg === 'Completed' ? by((j) => j.start || j.createdAt, -1) : by((j) => j.start || '9999'));
  }, [q, seg, tech, st.version]);
  const split = layout === 'desktop' && mode === 'list';
  const selId = sel?.p?.id;
  const toggle = (id) => setBulk((b) => { const n = new Set(b); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const counts = useMemo(() => Object.fromEntries(SEGS.map((s) => [s.value, s.value === 'all' ? jobs.length : s.value === 'active' ? jobs.filter((j) => ['Scheduled', 'In progress', 'On hold'].includes(j.status)).length : jobs.filter((j) => j.status === s.value).length])), [st.version]);
  const actions = <>
    {layout !== 'phone' && <Segmented options={[{ value: 'list', label: '', icon: 'list', title: 'List' }, { value: 'board', label: '', icon: 'columns', title: 'Board' }]} value={mode} onChange={setMode} />}
    <MenuButton icon="filter" label="Filter" items={() => [{ header: 'Assigned to' }, { label: 'Everyone', checked: !tech, onClick: () => setTech('') }, ...list('team').map((m) => ({ label: m.name, checked: tech === m.id, onClick: () => setTech(m.id) })), { sep: true }, { label: bulk ? 'Done selecting' : 'Select', icon: 'checkCircle', onClick: () => setBulk(bulk ? null : new Set()) }, { label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Jobs', JOB_COLS, rows) }]} />
    {can('jobs', 2) && <IconBtn icon="plus" label="New job" onClick={() => editJob()} />}
  </>;
  const bulkEl = <BulkBar count={bulk?.size || 0} active={!!bulk} onClear={() => setBulk(null)} actions={[
      { label: 'Status', icon: 'checkCircle', onClick: (e) => openMenu(e, JOB_STATUSES.map((s) => ({ label: s.name, icon: s.icon, onClick: () => { [...bulk].forEach((id) => save('jobs', { id, status: s.name })); toast(`${bulk.size} jobs → ${s.name}`); setBulk(null); } }))) },
      { label: 'Assign', icon: 'person', onClick: (e) => openMenu(e, list('team').map((m) => ({ label: m.name, onClick: () => { [...bulk].forEach((id) => save('jobs', { id, assignees: [m.id] })); toast(`Assigned to ${m.name}`); setBulk(null); } }))) },
      { label: 'Export', icon: 'download', onClick: () => exportXLSX('Jobs', JOB_COLS, [...bulk].map((id) => get('jobs', id))) },
      can('jobs', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Delete ${bulk.size} jobs?`, ok: 'Delete', destructive: true })) { [...bulk].forEach((id) => remove('jobs', id)); setBulk(null); } } },
    ].filter(Boolean)} />;
  const listEl = <>
    <div class="toolbar"><Search value={q} onChange={setQ} placeholder="Search jobs, customers, addresses" />{tech && <button class="chip on" onClick={() => setTech('')}><Avatar name={member(tech)?.name} size={18} />{member(tech)?.name}<Icon name="x" size={13} /></button>}</div>
    {mode === 'list' && <div class="seg-scroll mb16"><Segmented options={SEGS.map((s) => ({ ...s, count: counts[s.value] }))} value={seg} onChange={setSeg} /></div>}
    {mode === 'board' ? <JobBoard rows={jobs.filter((j) => match(q, j.number, j.title, get('customers', j.customerId)?.name) && (!tech || (j.assignees || []).includes(tech)))} /> :
      rows.length ? <div key={seg + tech} class={`list ${split ? 'plain' : ''}`}>{rows.map((j) => <JobRow j={j} sel={j.id === selId} bulk={bulk} toggle={toggle} split={split} />)}</div> : <Empty icon="wrench" title={jobs.length ? 'No jobs here' : 'No jobs yet'} message={jobs.length ? 'Try another filter.' : 'Create a job, or convert an accepted quote.'} action={!jobs.length && can('jobs', 2) && <Btn kind="filled" icon="plus" onClick={() => editJob()}>New job</Btn>} />}
    {bulkEl}
  </>;
  // on a computer with nothing selected, the list is a table across the whole window; choosing a job opens it beside the list
  if (split && !(selId && get('jobs', selId))) {
    const ORDER = Object.fromEntries(JOB_STATUSES.map((x, i) => [x.name, i]));
    const cols = [
      { key: 'job', label: 'Job', w: 'minmax(0,2.7fr)', sort: (j) => (j.title || '').toLowerCase(), render: (j) => { const t = jobType(j.type); return <><Ico name={t.icon} c={t.color} soft /><div class="dt-s"><div class="dt-1">{j.title}</div><div class="dt-2 tnum">{j.number} · {j.type}</div></div></>; } },
      { key: 'cust', label: 'Customer', w: 'minmax(0,1.4fr)', sort: (j) => (get('customers', j.customerId)?.name || '~').toLowerCase(), render: (j) => <span class="ell">{get('customers', j.customerId)?.name || 'No customer'}</span> },
      { key: 'site', label: 'Site', w: 'minmax(0,1.7fr)', render: (j) => <span class="ell dim">{get('sites', j.siteId)?.address || '—'}</span> },
      { key: 'when', label: 'When', w: '150px', sort: (j) => j.start || '9999', render: (j) => (j.start ? <div class="dt-s"><div class="tnum">{fmtDay(j.start)}</div><div class="dt-2 tnum">{fmtTime(j.start)}</div></div> : <span class="dim">Unscheduled</span>) },
      { key: 'who', label: 'Assigned', w: '92px', render: (j) => ((j.assignees || []).length ? <Avatars ids={j.assignees} size={24} /> : <span class="dim">—</span>) },
      { key: 'status', label: 'Status', w: '128px', sort: (j) => ORDER[j.status] ?? 99, render: (j) => <JobPill s={j.status} /> },
    ];
    return <Page title="Jobs" subtitle={`${rows.length} of ${jobs.length}`} actions={actions}>
      <div class="toolbar dt-bar"><Search value={q} onChange={setQ} placeholder="Search jobs, customers, addresses" /><Segmented options={SEGS.map((s) => ({ ...s, count: counts[s.value] }))} value={seg} onChange={setSeg} />{tech && <button class="chip on" onClick={() => setTech('')}><Avatar name={member(tech)?.name} size={18} />{member(tech)?.name}<Icon name="x" size={13} /></button>}</div>
      {rows.length ? <DataTable label="Jobs" cols={cols} rows={rows} bulk={bulk} toggle={toggle} onRow={(j) => select('job', { id: j.id })} menu={(j) => jobMenu(j)} /> : <Empty icon="wrench" title={jobs.length ? 'No jobs here' : 'No jobs yet'} message={jobs.length ? 'Try another filter.' : 'Create a job, or convert an accepted quote.'} action={!jobs.length && can('jobs', 2) && <Btn kind="filled" icon="plus" onClick={() => editJob()}>New job</Btn>} />}
      {bulkEl}
    </Page>;
  }
  if (split) return <div class="split"><div class="split-list"><Page title="Jobs" actions={actions}>{listEl}</Page></div><div class="split-detail">{selId && get('jobs', selId) ? <JobDetail id={selId} embedded key={selId} /> : <div class="split-empty"><div class="tc"><Icon name="wrench" size={44} /><div class="mt8 sub">Select a job</div></div></div>}</div></div>;
  return <Page title="Jobs" actions={actions}>{listEl}</Page>;
}
function JobRow({ j, sel, bulk, toggle, split }) {
  const c = get('customers', j.customerId), t = jobType(j.type);
  return <Row sel={sel} lead={bulk ? <Check on={bulk.has(j.id)} onChange={() => toggle(j.id)} label={`Select ${j.number}`} /> : null} icon={t.icon} ic={t.color}
    wrap title={j.title} sub={<>{j.number} · {c?.name || 'No customer'}{j.start ? ` · ${fmtDay(j.start)} ${fmtTime(j.start)}` : ''}{get('sites', j.siteId)?.address && <span class="row-addr"><Icon name="pin" size={12} sw={2} />{get('sites', j.siteId).address}</span>}</>}
    detail={<><Avatars ids={j.assignees} size={22} /><JobPill s={j.status} /></>} chevron={!split}
    onClick={() => (bulk ? toggle(j.id) : split ? select('job', { id: j.id }) : push('job', { id: j.id }))}
    swipe={can('jobs', 2) && j.status !== 'Completed' && j.status !== 'Invoiced' ? [{ label: 'Complete', icon: 'check', c: 'var(--green)', onClick: () => setStatus(j, 'Completed') }] : null}
    swipeLeft={c ? [{ label: 'Call', icon: 'phone', c: 'var(--green)', onClick: () => startCall({ customerId: c.id }) }] : null}
    menu={() => jobMenu(j)} />;
}
function JobBoard({ rows }) {
  const cols = JOB_STATUSES.filter((s) => s.name !== 'Cancelled');
  const fit = useBoardFit(cols.length);
  const [over, setOver] = useState(null);
  const drag = useRef(null);
  const ghost = useRef();
  const down = (e, j) => {
    if (!can('jobs', 2) || e.button > 0) return;
    const el = e.currentTarget; const r = el.getBoundingClientRect();
    drag.current = { j, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, el, moved: false, w: r.width };
    el.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    if (!d.moved) { d.moved = true; d.el.classList.add('lift'); const g = d.el.cloneNode(true); g.classList.remove('lift'); g.classList.add('kghost'); g.style.width = d.w + 'px'; document.body.appendChild(g); ghost.current = g; }
    ghost.current.style.left = e.clientX - d.ox + 'px'; ghost.current.style.top = e.clientY - d.oy + 'px';
    dragScroll(d.el, e.clientY);
    const col = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.dataset?.col);
    setOver(col?.dataset.col || null);
  };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    d.el.classList.remove('lift'); ghost.current?.remove(); ghost.current = null;
    if (!d.moved) { open('jobs', d.j.id); return; }
    if (over && over !== d.j.status) { setStatus(d.j, over); }
    setOver(null);
  };
  return <div class="kanban fit" ref={fit}>{cols.map((s) => { const items = rows.filter((j) => j.status === s.name).sort(by((j) => j.start || '9999')); return <div class={`kcol ${over === s.name ? 'over' : ''}`} data-col={s.name}>
    <div class="kcol-h"><span class="dot" style={`--c:${s.color}`} />{s.name}<span class="tot">{items.length}</span></div>
    {items.slice(0, 60).map((j) => { const t = jobType(j.type); return <button class="kcard" onPointerDown={(e) => down(e, j)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => e.key === 'Enter' && open('jobs', j.id)}>
      <div class="row" style="gap:8px"><Ico name={t.icon} c={t.color} soft /><div class="grow" style="min-width:0"><div class="ellip" style="font-weight:600;font-size:14px">{j.title}</div><div class="c1 muted ellip">{j.number} · {get('customers', j.customerId)?.name}</div></div></div>
      <div class="row mt8" style="justify-content:space-between"><span class="c1 muted tnum">{j.start ? `${fmtDay(j.start)} ${fmtTime(j.start)}` : 'Unscheduled'}</span><Avatars ids={j.assignees} size={20} /></div>
    </button>; })}
    {!items.length && <div class="c1 faint tc" style="padding:16px">Drop jobs here</div>}
  </div>; })}</div>;
}
export function setStatus(j, status) {
  save('jobs', { id: j.id, status, ...(status === 'In progress' && !j.startedAt ? { startedAt: new Date().toISOString() } : {}) });
  toast(`${j.number} → ${status}`, { icon: jobStatus(status).icon, color: jobStatus(status).color, action: status === 'Completed' && can('invoices', 2) && !j.invoiceId ? { label: 'Invoice', fn: () => invoiceJob(j) } : undefined });
}
export function invoiceJob(j) {
  const q = get('quotes', j.quoteId);
  const pb = list('pricebook');
  const items = q ? q.items.map((x) => ({ ...x })) : [{ id: Math.random().toString(36).slice(2), desc: `${j.title}${j.number ? ` (${j.number})` : ''}`, qty: j.hours || 1, unit: 'hr', price: pb.find((p) => p.unit === 'hr')?.price || 98, tax: true }, ...(j.materials || []).map((m) => ({ ...m }))];
  return newInvoice({ customerId: j.customerId, siteId: j.siteId, jobId: j.id, quoteId: j.quoteId, title: j.title, items });
}
function jobMenu(j) {
  const ed = can('jobs', 2);
  return [
    ed && { header: 'Status' }, ...(ed ? JOB_STATUSES.map((s) => ({ label: s.name, checked: j.status === s.name, onClick: () => setStatus(j, s.name) })) : []),
    { sep: true },
    can('invoices', 2) && !j.invoiceId && { label: 'Click to invoice', icon: 'receipt', onClick: () => invoiceJob(j) },
    j.invoiceId && { label: 'Open invoice', icon: 'receipt', onClick: () => open('invoices', j.invoiceId) },
    { label: 'Report', icon: 'doc', onClick: () => openReport(j.id) },
    j.report && { label: 'Share report PDF', icon: 'share', onClick: () => shareReport(j.id) },
    can('forms', 2) && { label: 'Fill a form', icon: 'form', onClick: () => fillForm(null, { jobId: j.id, customerId: j.customerId }) },
    ed && { label: 'Duplicate', icon: 'copy', onClick: () => editJob(null, { ...j, id: undefined, number: undefined, status: 'Scheduled', invoiceId: null, completedAt: null, checklist: (j.checklist || []).map((x) => ({ ...x, done: false })), attachments: [] }) },
    ed && { label: 'Edit', icon: 'pencil', onClick: () => editJob(j.id) },
    can('jobs', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Delete ${j.number}?`, ok: 'Delete', destructive: true })) { remove('jobs', j.id); toast('Job deleted', { undo: () => restore('jobs', j.id), icon: 'trash', color: 'var(--red)' }); } } },
  ];
}

export function JobDetail({ id, back, backLabel, embedded }) {
  const st = useStore();
  const j = get('jobs', id);
  const [tab, setTab] = useState('details'); const panelCls = usePanel(tab);
  if (!j) return <Page title="Job" back={back} backLabel={backLabel}><Empty icon="wrench" title="Job not found" /></Page>;
  const ed = can('jobs', 2);
  const c = get('customers', j.customerId), site = get('sites', j.siteId), t = jobType(j.type), sStat = jobStatus(j.status);
  const subs = list('submissions').filter((s) => s.jobId === id);
  const exps = list('expenses').filter((e) => e.jobId === id);
  const inv = get('invoices', j.invoiceId);
  const labour = round2(sum(j.time || [], (x) => x.hours * (member(x.memberId)?.hourlyCost || 0)));
  const materials = round2(sum(exps, (e) => e.amount / (e.gst ? 1.1 : 1)));
  const revenue = inv ? round2(invTotal(inv) / 1.1) : 0;
  const nextAction = j.status === 'Scheduled' ? { label: 'Start job', icon: 'play', kind: 'filled', fn: () => setStatus(j, 'In progress') } : j.status === 'In progress' ? { label: 'Complete job', icon: 'checkCircle', kind: 'filled', fn: () => setStatus(j, 'Completed') } : j.status === 'Completed' && !j.invoiceId && can('invoices', 2) ? { label: 'Create invoice', icon: 'receipt', kind: 'filled', fn: () => invoiceJob(j) } : null;
  const assets = (j.assetIds || []).map((a) => get('assets', a)).filter(Boolean);
  const scheduleEl = () => <Section title="Schedule"><div class="card pad"><KV rows={[['When', j.start ? `${fmt(j.start, 'W')} · ${fmtTime(j.start)}${j.end ? '–' + fmtTime(j.end) : ''}` : 'Not scheduled'], ['Assigned', [...new Set(j.assignees || [])].length ? <span class="row wrap" style="justify-content:flex-end;gap:6px">{[...new Set(j.assignees)].map((a) => <span class="row" style="gap:5px"><Avatar name={member(a)?.name} c={member(a)?.color} size={22} />{member(a)?.name?.split(' ')[0]}</span>)}</span> : 'Unassigned'], ['Site', site ? `${site.name} · ${site.address || ''}` : '—'], ['Access', site?.access], ['Source', j.source]]} /></div></Section>;
  return <Page title={j.title} back={embedded ? null : back} backLabel={backLabel} noLT actions={<>{ed && <Btn kind="plain" onClick={() => editJob(id)}>Edit</Btn>}<MenuButton items={() => jobMenu(j)} />{embedded && <IconBtn icon="x" label="Close and show all jobs" onClick={() => deselect()} />}</>}>
    <div class="dwrap"><div class="dgrid">
    <div class="d-head"><div class="hero rise">
      <Ico name={t.icon} c={t.color} size="xl" />
      <div class="grow" style="min-width:0"><div class="c1 muted tnum" style="font-weight:600">{j.number} · {j.type}</div><h1 style="font-size:24px">{j.title}</h1>
        <div class="row wrap mt8" style="gap:6px"><button onClick={(e) => ed && openMenu(e, JOB_STATUSES.map((s) => ({ label: s.name, checked: j.status === s.name, onClick: () => setStatus(j, s.name) })))} aria-label="Change status"><Pill c={sStat.color} dot lg>{j.status}<Icon name="chevD" size={12} sw={2.4} /></Pill></button>{j.priority === 'high' && <Pill c="var(--red)" lg>High priority</Pill>}{j.source === 'Website' && <Pill c="var(--blue)" lg><Icon name="webform" size={13} sw={2.2} />Website booking</Pill>}</div></div>
    </div></div>
    <aside class="d-side">
    <div class="hero-actions rise" style="animation-delay:60ms">
      <button class="qa" disabled={!c} onClick={() => startCall({ customerId: c.id })}><Icon name="phone" size={22} />Call</button>
      <button class="qa" disabled={!c} onClick={() => composeSMS({ customerId: c.id, rc: 'jobs', rid: id, body: j.status === 'Scheduled' ? 'On my way — see you in about 20 minutes.' : '' })}><Icon name="message" size={22} />Message</button>
      {site?.address ? <a class="qa" href={`https://maps.apple.com/?daddr=${encodeURIComponent(site.address)}`} target="_blank" rel="noopener noreferrer"><Icon name="location" size={22} />Directions</a> : <button class="qa" disabled><Icon name="location" size={22} />Directions</button>}
      <button class="qa" disabled={!ed} onClick={(e) => openMenu(e, jobMenu(j))}><Icon name="more" size={22} />More</button>
    </div>
    {nextAction && ed && <div class="mt12 rise cta-row" style="animation-delay:90ms"><Btn kind={nextAction.kind} icon={nextAction.icon} size="lg" block onClick={nextAction.fn}>{nextAction.label}</Btn></div>}
    {(j.report || ['In progress', 'Completed', 'Invoiced'].includes(j.status)) && <div class="mt12 rise" style="animation-delay:110ms"><ReportCard j={j} /></div>}
    <div class="d-wide rise" style="animation-delay:130ms">{scheduleEl()}</div>
    </aside>
    <div class="d-body">
    <div class="row wrap mt16 d-links" style="gap:6px">{c && <ELink c="customers" id={c.id} />}{site && <ELink c="sites" id={site.id} label={site.name} />}{j.quoteId && <ELink c="quotes" id={j.quoteId} />}{inv && <ELink c="invoices" id={inv.id} />}{j.dealId && <ELink c="deals" id={j.dealId} />}</div>
    <div class="seg-scroll" style="margin-top:8px"><Segmented options={[{ value: 'details', label: 'Details' }, { value: 'checklist', label: 'Checklist', count: (j.checklist || []).length ? `${(j.checklist || []).filter((x) => x.done).length}/${j.checklist.length}` : null }, { value: 'forms', label: 'Forms', count: subs.length || null }, { value: 'files', label: 'Photos', count: (j.attachments || []).filter((f) => /^image\//.test(f.type || '')).length || null }, can('money') ? { value: 'costs', label: 'Time & costs' } : null, { value: 'history', label: 'Timeline' }].filter(Boolean)} value={tab} onChange={setTab} /></div>
    <div key={tab} class={`${panelCls} ${tab === 'details' ? 'cols' : ''}`}>
      {tab === 'details' && <>
        <div class="d-narrow">{scheduleEl()}</div>
        {!j.description && !assets.length && <div class="d-wide"><Section title="Scope of work"><div class="card pad muted sub">No scope of work written yet.{ed && <> <button class="link" onClick={() => editJob(id)}>Add it</button></>}</div></Section></div>}
        {j.description && <Section title="Scope of work"><div class="card pad sub" style="white-space:pre-wrap">{j.description}</div></Section>}
        {assets.length > 0 && <Section title="Assets on this job" footer="Completing the job records a service on each asset and schedules the next one."><div class="list">{assets.map((a) => <Row icon={assetType(a.type).icon} ic="var(--indigo)" soft title={a.type} sub={[a.make, a.location].filter(Boolean).join(' · ')} detail={a.nextDue && <span class="c1 muted">Next {fmt(a.nextDue, 'd')}</span>} />)}</div></Section>}
      </>}
      {tab === 'checklist' && <Section title="Checklist"><Checklist items={j.checklist || []} readOnly={!ed} c={t.color} onChange={(items) => save('jobs', { id, checklist: items })} /></Section>}
      {tab === 'forms' && <Section title="Forms" more={can('forms', 2) && <button class="link" onClick={() => fillForm(null, { jobId: id, customerId: j.customerId })}>Fill form</button>}>{subs.length ? <div class="list">{subs.map((s) => { const tp = get('formTemplates', s.templateId); return <Row icon={tp?.icon || 'form'} ic={tp?.color} title={tp?.name || 'Form'} sub={`${fmt(s.submittedAt || s.createdAt)} · ${member(s.submittedBy)?.name || ''}`} chevron onClick={() => open('submissions', s.id)} />; })}</div> : <Empty icon="form" title="No forms yet" message="Compliance checks, test records and customer sign-off live here." action={can('forms', 2) && <Btn kind="filled" icon="form" onClick={() => fillForm(null, { jobId: id, customerId: j.customerId })}>Fill a form</Btn>} />}</Section>}
      {tab === 'files' && <div class="mt16"><JobPhotos j={j} ed={ed} /></div>}
      {tab === 'costs' && <>
        <div class="grid g3 mt16 stg"><div class="card stat"><div class="sl">Revenue (ex GST)</div><div class="sv">{money(revenue, true)}</div></div><div class="card stat"><div class="sl">Costs</div><div class="sv">{money(labour + materials, true)}</div><div class="sd">Labour {money(labour, true)} · Materials {money(materials, true)}</div></div><div class="card stat"><div class="sl">Gross profit</div><div class="sv" style={`color:${revenue - labour - materials >= 0 ? 'var(--green)' : 'var(--red)'}`}>{money(revenue - labour - materials, true)}</div><div class="sd">{revenue ? Math.round(((revenue - labour - materials) / revenue) * 100) + '% margin' : 'Not invoiced yet'}</div></div></div>
        <Section title="Time" more={ed && <button class="link" onClick={() => present(TimeSheet, { j })}>Log time</button>}>{(j.time || []).length ? <div class="list">{j.time.map((x, i) => <Row avatar={<Avatar name={member(x.memberId)?.name} c={member(x.memberId)?.color} />} title={member(x.memberId)?.name || 'Someone'} sub={`${fmt(x.date)}${x.note ? ' · ' + x.note : ''}`} detail={<span class="tnum">{x.hours} h</span>} menu={ed && [{ label: 'Remove', icon: 'trash', danger: true, onClick: () => save('jobs', { id, time: j.time.filter((_, k) => k !== i) }) }]} />)}</div> : <div class="card pad muted sub">No time logged.</div>}</Section>
        <Section title="Materials & purchases" more={can('money', 2) && <button class="link" onClick={() => import('./money.jsx').then((m) => m.editExpense(null, { jobId: id, category: 'Materials', kind: 'purchase' }))}>Add</button>}>{exps.length ? <div class="list">{exps.map((e) => <Row icon="cart" ic="var(--teal)" soft title={e.supplier} sub={`${fmt(e.date)} · ${e.category}${e.reference ? ' · ' + e.reference : ''}`} detail={<span class="tnum">{money(e.amount)}</span>} onClick={() => open('expenses', e.id)} />)}</div> : <div class="card pad muted sub">No purchases linked to this job.</div>}</Section>
      </>}
      {tab === 'history' && <Section title="Timeline">{ed && <NoteBox cu={j.customerId} j={id} c="jobs" i={id} />}<div class="card pad"><Timeline j={id} /></div></Section>}
    </div>
    </div>
    </div></div>
  </Page>;
}
function TimeSheet({ close, j }) {
  const [v, setV] = useState({ memberId: S.member?.id || list('team')[0]?.id, hours: 1, date: isoDay(), note: '' });
  return <Sheet close={close} title="Log time" size="sm" done={() => { if (!(v.hours > 0)) return false; save('jobs', { id: j.id, time: [...(get('jobs', j.id).time || []), { ...v, hours: Number(v.hours), date: new Date(v.date + 'T12:00').toISOString() }], hours: round2(sum([...(j.time || []), v], (x) => +x.hours)) }, { note: `Logged ${v.hours} h on ${j.number}` }); toast('Time logged', { icon: 'clock' }); }} doneLabel="Save">
    <div class="col gap12"><Field label="Who"><MemberChips single value={v.memberId} onChange={(x) => setV({ ...v, memberId: x })} /></Field><Field label="Hours"><Input type="number" stepper min="0.25" step="0.25" value={v.hours} onChange={(x) => setV({ ...v, hours: x })} /></Field><Field label="Date"><Input type="date" value={v.date} onChange={(x) => setV({ ...v, date: x })} /></Field><Field label="Note"><Input value={v.note} onChange={(x) => setV({ ...v, note: x })} /></Field></div>
  </Sheet>;
}

export const editJob = (id, init) => present(JobSheet, { id, init });
function JobSheet({ close, id, init = {} }) {
  const prev = get('jobs', id);
  const s = S.settings || {};
  const start0 = init.start || (() => { const d = addDays(new Date(), 1); d.setHours(8, 0, 0, 0); return d.toISOString(); })();
  const f = useForm(prev ? { ...prev, duration: prev.end && prev.start ? (new Date(prev.end) - new Date(prev.start)) / 3600e3 : 2 } : { type: s.jobTypes?.[0]?.name, status: 'Scheduled', priority: 'normal', start: start0, duration: 2, assignees: S.member && S.member.role !== 'Office admin' ? [S.member.id] : [], checklist: [], ...init });
  const { v, set, err } = f;
  const sites = list('sites').filter((x) => x.customerId === v.customerId);
  const siteAssets = list('assets').filter((a) => a.siteId === v.siteId);
  const done = () => {
    try {
      const startD = v.start ? new Date(v.start) : null;
      const end = startD ? new Date(startD.getTime() + (Number(v.duration) || 1) * 3600e3).toISOString() : null;
      const { duration, ...rest } = v;
      const checklist = rest.checklist?.length ? rest.checklist : JOB_CHECKLIST.map((x) => ({ ...x }));
      const r = save('jobs', { ...rest, checklist, start: startD?.toISOString() || null, end, number: rest.number || nextNumber('jobs', s.numbering?.job || 'J-') });
      toast(prev ? 'Job saved' : `${r.number} created`, { icon: 'wrench', color: jobType(r.type).color });
      if (!prev) setTimeout(() => open('jobs', r.id), 40);
      return r;
    } catch (e) { f.fail(e); }
  };
  return <Sheet close={close} title={prev ? `Edit ${prev.number}` : 'New Job'} done={done} doneLabel={prev ? 'Save' : 'Create'} size="wide">
    <div class="form-grid">
      <Field label="Customer" error={err.customerId} class="span2"><PickField c="customers" value={v.customerId} onChange={(x) => { set('customerId')(x); const s1 = list('sites').find((y) => y.customerId === x); set('siteId')(s1?.id || ''); }} placeholder="Choose customer" onCreate={async (q) => { const r = await editCustomer(null, { name: q }, { noOpen: true }); return r && typeof r === 'object' ? r : null; }} createLabel="New customer" error={err.customerId} /></Field>
      <Field label="Job title" error={err.title} class="span2"><Input value={v.title} onChange={set('title')} placeholder="e.g. Annual termite inspection" autofocus={!!v.customerId} /></Field>
      <Field label="Type"><Select value={v.type} onChange={set('type')} options={(s.jobTypes || []).map((t) => t.name)} /></Field>
      <Field label="Site"><Select value={v.siteId} onChange={set('siteId')} options={sites.map((x) => ({ value: x.id, label: `${x.name}${x.address ? ' · ' + x.address : ''}` }))} placeholder={sites.length ? 'Choose site' : 'No sites — add one to the customer'} /></Field>
      <Field label="Start"><Input type="datetime-local" value={toLocalInput(v.start)} onChange={(x) => set('start')(x ? new Date(x).toISOString() : null)} /></Field>
      <Field label="Duration (hours)"><Input type="number" stepper min="0.25" step="0.25" value={v.duration} onChange={set('duration')} /></Field>
      <Field label="Status"><Select value={v.status} onChange={set('status')} options={JOB_STATUSES.map((x) => x.name)} /></Field>
      <Field label="Priority"><Segmented block options={[{ value: 'low', label: 'Low' }, { value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }]} value={v.priority} onChange={set('priority')} /></Field>
      <Field label="Assign to" class="span2"><MemberChips value={v.assignees || []} onChange={set('assignees')} /></Field>
      {siteAssets.length > 0 && <Field label="Assets being serviced" class="span2"><div class="chips">{siteAssets.map((a) => { const on = (v.assetIds || []).includes(a.id); return <button class={`chip ${on ? 'on' : ''}`} onClick={() => set('assetIds')(on ? v.assetIds.filter((x) => x !== a.id) : [...(v.assetIds || []), a.id])}><Icon name={assetType(a.type).icon} size={15} />{a.type}</button>; })}</div></Field>}
      <Field label="Scope of work" class="span2"><TextArea value={v.description} onChange={set('description')} rows={4} /></Field>
    </div>
  </Sheet>;
}
