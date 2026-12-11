import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can } from '../store.js';
import { open, push, select, go, deselect } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, usePanel, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Search, Segmented, Row, Avatar, Pill, Empty, Ico, Card, Section, KV, MenuButton, present, toast, toastError, confirmBox, useForm, Toggle, Check, openMenu, IconGrid, Swatches, useLayout, FileThumb } from '../ui.jsx';
import { Timeline, NoteBox, ELink, JobPill, QuotePill, InvPill, custIcon, assetType, Attachments, BulkBar, PickField, DateChip, jobType, DataTable } from './common.jsx';
import { money, fmt, fmtDay, match, dayDiff, addMonths, telHref, by, colorFor, dueText, isoDay, sum, plural, addrMissing, shortAddr } from '../util.js';
import { AddressField } from '../controls.jsx';
import { startCall, composeSMS, composeEmail, recipientFor, phoneFor, fill, ctxFor } from '../comms.jsx';
import { invStatus, invBalance, invTotal, invPaid, lastServiceOf, nextServiceOf, nextDueOf, quoteTotal } from '../automation.js';
import { exportCSV, exportXLSX } from '../files.js';
import { editJob } from './jobs.jsx';
import { newQuote, newInvoice } from './money.jsx';

const SEG = [{ value: 'all', label: 'All' }, { value: 'due', label: 'Service due' }, { value: 'owing', label: 'Owing' }, { value: 'leads', label: 'Leads' }];
const wrapEmail = (e) => { const i = String(e).indexOf('@'); return i < 0 ? e : <>{e.slice(0, i + 1)}<wbr />{e.slice(i + 1)}</>; };
export function CustomersRoot({ sel, layout }) {
  const st = useStore();
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState('all');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('name');
  const [bulk, setBulk] = useState(null);
  const custs = list('customers');
  const owing = useMemo(() => { const m = {}; for (const i of list('invoices')) { const s = invStatus(i); if (s === 'Overdue' || s === 'Sent' || s === 'Part paid') m[i.customerId] = (m[i.customerId] || 0) + invBalance(i); } return m; }, [st.version]);
  const nextDue = useMemo(() => { const m = {}; for (const c of custs) m[c.id] = nextServiceOf(c.id); return m; }, [st.version]);
  const rows = useMemo(() => {
    let r = custs.filter((c) => match(q, c.name, c.email, c.phone, c.mobile, c.address, c.company, (c.tags || []).join(' ')));
    if (type) r = r.filter((c) => c.type === type);
    if (seg === 'due') r = r.filter((c) => nextDue[c.id] && dayDiff(nextDue[c.id]) <= 45);
    if (seg === 'owing') r = r.filter((c) => owing[c.id] > 0);
    if (seg === 'leads') r = r.filter((c) => c.status === 'Lead');
    const f = { name: by((c) => c.name.toLowerCase()), recent: by((c) => c.createdAt, -1), due: by((c) => nextDue[c.id] || '9999'), owing: by((c) => owing[c.id] || 0, -1) }[sort];
    return [...r].sort(f);
  }, [q, seg, type, sort, st.version]);
  const selId = sel?.p?.id;
  const split = layout === 'desktop';
  const toggle = (id) => setBulk((b) => { const n = new Set(b); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const bulkEl = <BulkBar count={bulk?.size || 0} active={!!bulk} onClear={() => setBulk(null)} actions={[
      { label: 'Email', icon: 'mail', onClick: () => { const to = [...bulk].map(recipientFor).filter(Boolean); composeEmail({ to: to[0], title: `Email ${plural(to.length, 'customer')}`, subject: '', body: '' }); } },
      { label: 'Tag', icon: 'tag', onClick: () => present(TagSheet, { ids: [...bulk] }) },
      { label: 'Export', icon: 'download', onClick: () => exportXLSX('Customers', CUST_COLS, [...bulk].map((id) => get('customers', id))) },
      can('customers', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Delete ${bulk.size} customers?`, message: 'They move to Recently deleted.', ok: 'Delete', destructive: true })) { [...bulk].forEach((id) => remove('customers', id)); toast(`${bulk.size} deleted`, { icon: 'trash', color: 'var(--red)' }); setBulk(null); } } },
    ].filter(Boolean)} />;
  const listEl = <>
    <div class="toolbar">
      <Search value={q} onChange={setQ} placeholder={custs.length > 1 ? `Search ${plural(custs.length, 'customer')}` : "Search customers"} />
      {!split && <Select value={type} onChange={setType} placeholder="All types" options={S.settings?.customerTypes || []} class="hide-phone" />}
    </div>
    <div class="seg-scroll mb16"><Segmented options={SEG} value={seg} onChange={setSeg} /></div>
    {rows.length ? <div key={seg + type} class={`list ${split ? 'plain' : ''}`}>{rows.map((c) => {
      const due = nextDue[c.id];
      return <Row key={c.id} sel={c.id === selId} lead={bulk ? <Check on={bulk.has(c.id)} onChange={() => toggle(c.id)} label={`Select ${c.name}`} /> : null}
        icon={custIcon(c)} ic={c.color || colorFor(c.name)}
        title={c.name} wrap sub={seg === 'due' && due ? dueText(due).replace('Due', 'Service due') : c.address || c.email || c.type}
        detail={owing[c.id] > 0 ? <span class="tnum" style="color:var(--orange);font-weight:600">{money(owing[c.id], true)}</span> : due && dayDiff(due) < 0 ? <Pill c="var(--red)">Overdue</Pill> : null}
        chevron={!split} onClick={() => (bulk ? toggle(c.id) : split ? select('customer', { id: c.id }) : push('customer', { id: c.id }))}
        swipe={can('customers', 2) ? [{ label: 'Email', icon: 'mail', c: 'var(--blue)', onClick: () => composeEmail({ customerId: c.id, rc: 'customers', rid: c.id }) }, { label: 'Delete', icon: 'trash', c: 'var(--red)', onClick: () => delCustomer(c) }] : null}
        swipeLeft={[{ label: 'Call', icon: 'phone', c: 'var(--green)', onClick: () => startCall({ customerId: c.id }) }]}
        menu={() => custMenu(c)} />;
    })}</div> : <Empty icon="people" title={q ? 'No matches' : custs.length ? 'No customers here' : 'No customers yet'} message={!custs.length ? 'Add your first customer or import your list from Excel.' : 'Try a different search or filter.'} action={!custs.length && can('customers', 2) && <div class="row"><Btn kind="filled" icon="plus" onClick={() => editCustomer()}>New customer</Btn><Btn kind="gray" icon="importDoc" onClick={() => go('import')}>Import</Btn></div>} />}
    {bulkEl}
  </>;
  const actions = <>
    <MenuButton icon="sort" label="Sort and filter" items={() => [{ header: 'Sort by' }, ...[['name', 'Name'], ['recent', 'Recently added'], ['due', 'Service due'], ['owing', 'Amount owing']].map(([k, l]) => ({ label: l, checked: sort === k, onClick: () => setSort(k) })), { sep: true }, { header: 'Type' }, { label: 'All types', checked: !type, onClick: () => setType('') }, ...(S.settings?.customerTypes || []).map((t) => ({ label: t, checked: type === t, onClick: () => setType(t) })), { sep: true }, { label: bulk ? 'Done selecting' : 'Select', icon: 'checkCircle', onClick: () => setBulk(bulk ? null : new Set()) }, { label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Customers', CUST_COLS, rows) }, { label: 'Export CSV', icon: 'table', onClick: () => exportCSV('Customers', CUST_COLS, rows) }]} />
    {can('customers', 2) && <IconBtn icon="plus" label="New customer" onClick={() => editCustomer()} />}
  </>;
  // on a computer with nobody selected, customers are a table across the whole window; choosing one opens it beside the list
  if (split && !(selId && get('customers', selId))) {
    const cols = [
      { key: 'name', label: 'Name', w: 'minmax(0,2fr)', sort: (c) => c.name.toLowerCase(), render: (c) => <><Ico name={custIcon(c)} c={c.color || colorFor(c.name)} soft /><div class="dt-s"><div class="dt-1">{c.name}</div><div class="dt-2">{[c.type, c.status === 'Lead' && 'Lead'].filter(Boolean).join(' · ')}</div></div></> },
      { key: 'addr', label: 'Address', w: 'minmax(0,1.8fr)', render: (c) => <span class="ell dim" data-tip={c.address}>{shortAddr(c.address) || '—'}</span> },
      { key: 'phone', label: 'Phone', w: '120px', render: (c) => <span class="tnum">{c.mobile || c.phone || <span class="dim">—</span>}</span> },
      { key: 'email', label: 'Email', w: 'minmax(0,1.5fr)', sort: (c) => (c.email || '~').toLowerCase(), render: (c) => <span class="ell dim">{c.email || '—'}</span> },
      innerWidth >= 1500 && { key: 'source', label: 'Lead source', w: '150px', sort: (c) => (c.source || '~').toLowerCase(), render: (c) => <span class="ell dim">{c.source || '—'}</span> },
      { key: 'due', label: 'Next service', w: '118px', sort: (c) => nextDue[c.id] || '9999', render: (c) => { const d = nextDue[c.id]; return d ? (dayDiff(d) < 0 ? <Pill c="var(--red)">Overdue</Pill> : <span class="tnum">{fmtDay(d)}</span>) : <span class="dim">—</span>; } },
      { key: 'owing', label: 'Owing', w: '92px', align: 'r', sort: (c) => -(owing[c.id] || 0), render: (c) => (owing[c.id] > 0 ? <span class="tnum" style="color:var(--orange);font-weight:600">{money(owing[c.id], true)}</span> : <span class="dim">—</span>) },
    ].filter(Boolean);
    return <Page title="Customers" subtitle={rows.length === custs.length ? plural(custs.length, 'customer') : `${rows.length} of ${custs.length}`} actions={actions}>
      <div class="toolbar dt-bar"><Search value={q} onChange={setQ} placeholder={custs.length > 1 ? `Search ${plural(custs.length, 'customer')}` : 'Search customers'} /><Segmented options={SEG} value={seg} onChange={setSeg} /><Select value={type} onChange={setType} placeholder="All types" options={S.settings?.customerTypes || []} /></div>
      {rows.length ? <DataTable label="Customers" cols={cols} rows={rows} bulk={bulk} toggle={toggle} onRow={(c) => select('customer', { id: c.id })} menu={(c) => custMenu(c)} /> : <Empty icon="people" title={q ? 'No matches' : custs.length ? 'No customers here' : 'No customers yet'} message={!custs.length ? 'Add your first customer or import your list from Excel.' : 'Try a different search or filter.'} action={!custs.length && can('customers', 2) && <div class="row"><Btn kind="filled" icon="plus" onClick={() => editCustomer()}>New customer</Btn><Btn kind="gray" icon="importDoc" onClick={() => go('import')}>Import</Btn></div>} />}
      {bulkEl}
    </Page>;
  }
  if (split) return <div class="split">
    <div class="split-list"><Page title="Customers" subtitle={`${custs.length} customer${custs.length === 1 ? "" : "s"}`} actions={actions}>{listEl}</Page></div>
    <div class="split-detail">{selId && get('customers', selId) ? <CustomerDetail id={selId} embedded key={selId} /> : <div class="split-empty"><div class="tc"><Icon name="people" size={44} /><div class="mt8 sub">Select a customer</div></div></div>}</div>
  </div>;
  return <Page title="Customers" subtitle={`${custs.length} customer${custs.length === 1 ? "" : "s"}`} actions={actions}>{listEl}</Page>;
}
export const CUST_COLS = [{ label: 'Name', key: 'name', w: 28 }, { label: 'Type', key: 'type' }, { label: 'Email', key: 'email', w: 28 }, { label: 'Mobile', key: 'mobile' }, { label: 'Phone', key: 'phone' }, { label: 'Address', key: 'address', w: 40 }, { label: 'ABN', key: 'abn' }, { label: 'Source', key: 'source' }, { label: 'Tags', get: (c) => (c.tags || []).join(', ') }, { label: 'Last service', get: (c) => fmt(lastServiceOf(c.id)) }, { label: 'Next service', get: (c) => fmt(nextServiceOf(c.id)) }, { label: 'Created', get: (c) => fmt(c.createdAt) }];

function custMenu(c) {
  return [
    { label: 'Call', icon: 'phone', onClick: () => startCall({ customerId: c.id }) },
    { label: 'Message', icon: 'message', onClick: () => composeSMS({ customerId: c.id, rc: 'customers', rid: c.id }) },
    { label: 'Email', icon: 'mail', onClick: () => composeEmail({ customerId: c.id, rc: 'customers', rid: c.id }) },
    { sep: true },
    can('jobs', 2) && { label: 'New job', icon: 'wrench', onClick: () => editJob(null, { customerId: c.id }) },
    can('quotes', 2) && { label: 'New quote', icon: 'quote', onClick: () => newQuote({ customerId: c.id }) },
    can('invoices', 2) && { label: 'New invoice', icon: 'receipt', onClick: () => newInvoice({ customerId: c.id }) },
    { sep: true },
    can('customers', 2) && { label: 'Edit', icon: 'pencil', onClick: () => editCustomer(c.id) },
    can('customers', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => delCustomer(c) },
  ];
}
async function delCustomer(c) {
  if (!(await confirmBox({ title: `Delete ${c.name}?`, message: 'Their jobs, quotes and invoices stay in your records. You can restore from Settings → Recently deleted.', ok: 'Delete', destructive: true }))) return;
  remove('customers', c.id); toast('Customer deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('customers', c.id) });
}

// ---------- Detail ----------
export function CustomerDetail({ id, back, backLabel, embedded }) {
  const st = useStore();
  const c = get('customers', id);
  const [tab, setTab] = useState('overview'); const panelCls = usePanel(tab);
  const layout = useLayout();
  if (!c) return <Page title="Customer" back={back} backLabel={backLabel}><Empty icon="people" title="Customer not found" message="It may have been deleted." /></Page>;
  const ed = can('customers', 2);
  const contacts = list('contacts').filter((x) => x.customerId === id);
  const sites = list('sites').filter((x) => x.customerId === id);
  const assets = list('assets').filter((x) => x.customerId === id);
  const jobs = list('jobs').filter((x) => x.customerId === id).sort(by((j) => j.start || j.createdAt, -1));
  const quotes = list('quotes').filter((x) => x.customerId === id).sort(by((x) => x.issueDate, -1));
  const invoices = list('invoices').filter((x) => x.customerId === id).sort(by((x) => x.issueDate, -1));
  const subs = list('submissions').filter((x) => x.customerId === id);
  const docs = list('documents').filter((x) => x.customerId === id);
  const lifetime = sum(invoices, invPaid), owing = sum(invoices.filter((i) => ['Sent', 'Part paid', 'Overdue'].includes(invStatus(i))), invBalance);
  const last = lastServiceOf(id), next = nextServiceOf(id);
  const phone = phoneFor(id), email = recipientFor(id);
  const tabs = [{ value: 'overview', label: 'Overview' }, { value: 'sites', label: 'Sites & assets', count: assets.length || null }, { value: 'jobs', label: 'Jobs', count: jobs.length || null }, can('quotes') || can('invoices') ? { value: 'money', label: 'Quotes & invoices' } : null, { value: 'docs', label: 'Files & forms' }, { value: 'history', label: 'Timeline' }].filter(Boolean);
  const detailsEl = () => <Section title="Details" more={ed && <button class="link" onClick={() => editCustomer(id)}>Edit</button>}>
          <div class="card pad"><KV rows={[['Email', c.email && <a href={`mailto:${c.email}`} onClick={(e) => { e.preventDefault(); composeEmail({ customerId: id, rc: 'customers', rid: id }); }}>{wrapEmail(c.email)}</a>], ['Mobile', c.mobile && <a href={telHref(c.mobile)}>{c.mobile}</a>], ['Phone', c.phone && <a href={telHref(c.phone)}>{c.phone}</a>], ['Billing address', c.address], ['ABN', c.abn], ['Source', c.source], ['Service interval', c.serviceIntervalMonths ? `Every ${c.serviceIntervalMonths} months` : null], ['Customer since', fmt(c.createdAt)]]} />
            {c.notes && <p class="sub mt12" style="white-space:pre-wrap;border-top:.5px solid var(--sep);padding-top:12px">{c.notes}</p>}</div>
        </Section>;
  return <Page title={c.name} back={embedded ? null : back} backLabel={backLabel} noLT actions={<>{ed && <Btn kind="plain" onClick={() => editCustomer(id)}>Edit</Btn>}<MenuButton items={() => custMenu(c)} />{embedded && <IconBtn icon="x" label="Close and show all customers" onClick={() => deselect()} />}</>}>
    <div class="dwrap"><div class="dgrid">
    <div class="d-head"><div class="hero rise">
      <Ico name={custIcon(c)} c={c.color || colorFor(c.name)} size="xl" />
      <div class="grow" style="min-width:0">
        <h1>{c.name}</h1>
        <div class="row wrap mt8" style="gap:6px"><Pill c="var(--blue)">{c.type || 'Customer'}</Pill>{c.status === 'Lead' && <Pill c="var(--orange)">Lead</Pill>}{(c.tags || []).map((t) => <Pill>{t}</Pill>)}{next && <Pill c={dayDiff(next) < 0 ? 'var(--red)' : dayDiff(next) < 31 ? 'var(--orange)' : 'var(--green)'} dot>{dayDiff(next) < 0 ? 'Service overdue' : `Service ${fmtDay(next)}`}</Pill>}</div>
      </div>
    </div>
    </div>
    <aside class="d-side">
    <div class="hero-actions rise" style="animation-delay:60ms">
      <button class="qa" disabled={!phone} onClick={() => startCall({ customerId: id })}><Icon name="phone" size={22} />Call</button>
      <button class="qa" disabled={!phone} onClick={() => composeSMS({ customerId: id, rc: 'customers', rid: id })}><Icon name="message" size={22} />Message</button>
      <button class="qa" disabled={!email} onClick={() => composeEmail({ customerId: id, rc: 'customers', rid: id })}><Icon name="mail" size={22} />Email</button>
      <button class="qa" disabled={!ed} onClick={(e) => openMenu(e, [can('jobs', 2) && { label: 'Job', icon: 'wrench', onClick: () => editJob(null, { customerId: id, siteId: sites[0]?.id }) }, can('quotes', 2) && { label: 'Quote', icon: 'quote', onClick: () => newQuote({ customerId: id, siteId: sites[0]?.id }) }, can('invoices', 2) && { label: 'Invoice', icon: 'receipt', onClick: () => newInvoice({ customerId: id }) }, { label: 'Task', icon: 'tasks', onClick: () => import('./tasks.jsx').then((m) => m.editTask(null, { customerId: id })) }, { label: 'Site', icon: 'pin', onClick: () => editSite(null, { customerId: id }) }, { label: 'Asset', icon: 'station', onClick: () => editAsset(null, { customerId: id, siteId: sites[0]?.id }) }, { label: 'Contact', icon: 'personPlus', onClick: () => editContact(null, { customerId: id }) }])}><Icon name="plusCircle" size={22} />New</button>
    </div>
    <div class="d-wide rise" style="animation-delay:110ms">{detailsEl()}</div>
    </aside>
    <div class="d-body">
    <div class="seg-scroll" style="margin-top:6px"><Segmented options={tabs} value={tab} onChange={setTab} /></div>
    <div key={tab} class={`${panelCls} ${tab === 'overview' ? 'cols' : ''}`}>
      {tab === 'overview' && <>
        <div class="grid g3 mt16 stg">
          <div class="card stat"><div class="sl"><Icon name="dollar" size={16} />Lifetime</div><div class="sv">{money(lifetime, true)}</div><div class="sd">{invoices.length} invoices</div></div>
          <div class="card stat"><div class="sl"><Icon name="receipt" size={16} />Owing</div><div class="sv" style={owing > 0 ? 'color:var(--orange)' : ''}>{money(owing, true)}</div><div class="sd">{invoices.filter((i) => invStatus(i) === 'Overdue').length} overdue</div></div>
          <div class="card stat span2-phone"><div class="sl"><Icon name="clock" size={16} />Last service</div><div class="sv" style="font-size:22px">{last ? fmtDay(last) : '—'}</div><div class="sd">{next ? `Next: ${fmt(next)}` : 'No service schedule'}</div></div>
        </div>
        <div class="d-narrow">{detailsEl()}</div>
        <Section title="Contacts" more={ed && <button class="link" onClick={() => editContact(null, { customerId: id })}>Add</button>}>
          {contacts.length ? <div class="list">{contacts.map((p) => <Row avatar={<Avatar name={p.name} />} title={<>{p.name}{p.primary && <span class="pill" style="margin-left:6px;--c:var(--blue)">Primary</span>}</>} sub={[p.role, p.email, p.mobile || p.phone].filter(Boolean).join(' · ')} onClick={() => ed && editContact(p.id)}
            detail={<span class="row" style="gap:2px">{(p.mobile || p.phone) && <IconBtn icon="phone" label={`Call ${p.name}`} onClick={(e) => { e.stopPropagation(); startCall({ customerId: id, to: p.mobile || p.phone, name: p.name }); }} />}{p.email && <IconBtn icon="mail" label={`Email ${p.name}`} onClick={(e) => { e.stopPropagation(); composeEmail({ to: p.email, customerId: id, rc: 'customers', rid: id }); }} />}</span>} />)}</div> : <div class="card pad muted sub">No extra contacts. The customer’s own details are used for calls and email.</div>}
        </Section>
        <Section title="Coming up">
          <div class="list">
            {jobs.filter((j) => j.status === 'Scheduled' || j.status === 'In progress').slice(0, 3).map((j) => <Row icon={jobType(j.type).icon} ic={jobType(j.type).color} title={j.title} sub={`${j.number} · ${fmtDay(j.start)} ${j.start ? fmt(j.start, 't') : ''}`} detail={<JobPill s={j.status} />} chevron onClick={() => open('jobs', j.id)} />)}
            {assets.filter((a) => a.nextDue && dayDiff(a.nextDue) <= 60).sort(by((a) => a.nextDue)).slice(0, 4).map((a) => <Row icon={assetType(a.type).icon} ic="var(--orange)" soft title={`${a.type} service`} sub={`${get('sites', a.siteId)?.name || ''} · ${dueText(a.nextDue)}`} detail={<DateChip d={a.nextDue} />} onClick={() => setTab('sites')} />)}
            {!jobs.some((j) => j.status === 'Scheduled' || j.status === 'In progress') && !assets.some((a) => a.nextDue && dayDiff(a.nextDue) <= 60) && <div class="lr muted sub">Nothing scheduled.</div>}
          </div>
        </Section>
      </>}
      {tab === 'sites' && <>
        {sites.map((s) => { const as = assets.filter((a) => a.siteId === s.id); return <Section title={s.name} more={ed && <span class="row"><button class="link" onClick={() => editAsset(null, { customerId: id, siteId: s.id })}>Add asset</button><button class="link" onClick={() => editSite(s.id)}>Edit</button></span>}>
          <div class="card">
            <div class="row" style="padding:12px 16px;gap:12px"><Ico name="pin" c="var(--red)" /><div class="grow"><div class="sub addr">{s.address || 'No address'}</div>{addrMissing(s.address) && <div class="c1" style="color:var(--orange);margin-top:2px">{addrMissing(s.address)}</div>}{s.access && <div class="c1 muted mt8" style="margin-top:2px">{s.access}</div>}</div>{s.address && <a class="btn tinted sm" href={`https://maps.apple.com/?daddr=${encodeURIComponent(s.address)}`} target="_blank" rel="noopener noreferrer"><Icon name="location" size={15} sw={2} /><span class="lbl">Directions</span></a>}</div>
            {(s.attachments || []).length > 0 && <div class="thumbs" style="padding:0 16px 14px">{s.attachments.map((f) => <FileThumb f={f} />)}</div>}
            {as.length > 0 && <div style="border-top:.5px solid var(--sep)">{as.map((a) => { const t = assetType(a.type); return <Row icon={t.icon} ic={a.status === 'Fail' ? 'var(--red)' : 'var(--indigo)'} soft title={<>{a.type}{a.quantity > 1 && <span class="muted"> × {a.quantity}</span>}</>} sub={[a.make, a.location, a.serial].filter(Boolean).join(' · ') + (a.lastService ? ` · Last ${fmt(a.lastService, 'd')}` : '')} detail={a.nextDue && <Pill c={dayDiff(a.nextDue) < 0 ? 'var(--red)' : dayDiff(a.nextDue) < 31 ? 'var(--orange)' : 'var(--green)'}>{dayDiff(a.nextDue) < 0 ? 'Overdue' : fmtDay(a.nextDue)}</Pill>} onClick={() => ed && editAsset(a.id)} menu={ed && [{ label: 'Mark serviced today', icon: 'checkCircle', onClick: () => { const now = new Date().toISOString(); save('assets', { id: a.id, lastService: now, status: 'Pass', nextDue: nextDueOf({ ...a, lastService: now }), reminded: null }, { note: `${a.type} serviced` }); toast('Service recorded'); } }, { label: 'Send reminder', icon: 'mail', onClick: () => { const ctx = ctxFor({ customer: c, asset: a }); composeEmail({ customerId: id, rc: 'assets', rid: a.id, kind: 'reminder', subject: fill(S.settings.templates.reminder.subject, ctx), body: fill(S.settings.templates.reminder.body, ctx) }); } }, { label: 'Book service job', icon: 'wrench', onClick: () => editJob(null, { customerId: id, siteId: s.id, assetIds: [a.id], type: 'Maintenance', title: `${a.type} service` }) }, { sep: true }, { label: 'Delete', icon: 'trash', danger: true, onClick: () => { remove('assets', a.id); toast('Asset deleted', { undo: () => restore('assets', a.id), icon: 'trash', color: 'var(--red)' }); } }]} />; })}</div>}
          </div>
        </Section>; })}
        {!sites.length && <Empty icon="pin" title="No sites yet" message="Add each property or location you service for this customer." action={ed && <Btn kind="filled" icon="plus" onClick={() => editSite(null, { customerId: id, name: 'Main site', address: c.address })}>Add site</Btn>} />}
        {sites.length > 0 && ed && <Btn kind="gray" icon="plus" class="mt16" onClick={() => editSite(null, { customerId: id })}>Add another location</Btn>}
      </>}
      {tab === 'jobs' && <Section title={`${plural(jobs.length, 'job')}`} more={can('jobs', 2) && <button class="link" onClick={() => editJob(null, { customerId: id, siteId: sites[0]?.id })}>New job</button>}>
        {jobs.length ? <div class="list">{jobs.map((j) => <Row icon={jobType(j.type).icon} ic={jobType(j.type).color} title={j.title} sub={`${j.number} · ${fmt(j.start || j.createdAt)}`} detail={<JobPill s={j.status} />} chevron onClick={() => open('jobs', j.id)} />)}</div> : <Empty icon="wrench" title="No jobs yet" />}
      </Section>}
      {tab === 'money' && <>
        {can('quotes') && <Section title="Quotes" more={can('quotes', 2) && <button class="link" onClick={() => newQuote({ customerId: id, siteId: sites[0]?.id })}>New quote</button>}>{quotes.length ? <div class="list">{quotes.map((x) => <Row icon="quote" ic="var(--blue)" soft title={`${x.number} · ${x.title || 'Quote'}`} sub={fmt(x.issueDate)} detail={<><span class="tnum">{money(quoteTotal(x))}</span><QuotePill s={x.status} /></>} chevron onClick={() => open('quotes', x.id)} />)}</div> : <div class="card pad muted sub">No quotes.</div>}</Section>}
        {can('invoices') && <Section title="Invoices" more={can('invoices', 2) && <button class="link" onClick={() => newInvoice({ customerId: id })}>New invoice</button>}>{invoices.length ? <div class="list">{invoices.map((x) => <Row icon="receipt" ic="var(--green)" soft title={`${x.number} · ${x.title || 'Invoice'}`} sub={`${fmt(x.issueDate)} · due ${fmt(x.dueDate, 'd')}`} detail={<><span class="tnum">{money(invTotal(x))}</span><InvPill s={invStatus(x)} /></>} chevron onClick={() => open('invoices', x.id)} />)}</div> : <div class="card pad muted sub">No invoices.</div>}</Section>}
      </>}
      {tab === 'docs' && <>
        <Section title="Attachments"><Attachments c="customers" rec={c} readOnly={!ed} /></Section>
        <Section title="Forms">{subs.length ? <div class="list">{subs.map((s) => <Row icon="form" ic={get('formTemplates', s.templateId)?.color || 'var(--orange)'} title={get('formTemplates', s.templateId)?.name || 'Form'} sub={`${fmt(s.submittedAt || s.createdAt)}${s.jobId ? ' · ' + (get('jobs', s.jobId)?.number || '') : ''}`} chevron onClick={() => open('submissions', s.id)} />)}</div> : <div class="card pad muted sub">No completed forms.</div>}</Section>
        {docs.length > 0 && <Section title="Documents"><div class="list">{docs.map((d) => <Row icon="doc" ic="var(--teal)" soft title={d.name} sub={d.expiresAt ? `Expires ${fmt(d.expiresAt)}` : ''} chevron onClick={() => open('documents', d.id)} />)}</div></Section>}
      </>}
      {tab === 'history' && <Section title="Timeline">{ed && <NoteBox cu={id} c="customers" i={id} />}<div class="card pad"><Timeline cu={id} /></div></Section>}
    </div>
    </div>
    </div></div>
  </Page>;
}

// ---------- Edit sheets ----------
export const editCustomer = (id, init, opts = {}) => present(CustomerSheet, { id, init, noOpen: opts.noOpen });
function CustomerSheet({ close, id, init = {}, noOpen }) {
  const prev = get('customers', id);
  const s = S.settings || {};
  const f = useForm(prev ? { ...prev } : { type: 'Residential', status: 'Active', serviceIntervalMonths: s.reminders?.defaultServiceMonths ?? 12, source: '', ...init });
  const { v, set, err } = f;
  const [mkSite, setMkSite] = useState(!prev);
  const done = () => {
    try {
      const r = save('customers', { ...v, tags: typeof v.tags === 'string' ? v.tags.split(',').map((t) => t.trim()).filter(Boolean) : v.tags || [] });
      if (mkSite && !prev && v.address) save('sites', { customerId: r.id, name: v.type === 'Residential' ? 'Home' : 'Main site', address: v.address });
      toast(prev ? 'Saved' : 'Customer added');
      if (!prev && !noOpen) setTimeout(() => open('customers', r.id), 50);
      return r;
    } catch (e) { f.fail(e); }
  };
  return <Sheet close={close} title={prev ? 'Edit Customer' : 'New Customer'} done={done} doneLabel={prev ? 'Save' : 'Add'}>
    <div class="form-grid">
      <Field label="Name" error={err.name} class="span2"><Input value={v.name} onChange={set('name')} autofocus placeholder="Person or business name" /></Field>
      <Field label="Type"><Select value={v.type} onChange={set('type')} options={s.customerTypes || []} /></Field>
      <Field label="Status"><Select value={v.status} onChange={set('status')} options={['Active', 'Lead', 'Inactive']} /></Field>
      <Field label="Email" error={err.email}><Input type="email" value={v.email} onChange={set('email')} autocomplete="email" /></Field>
      <Field label="Mobile"><Input type="tel" value={v.mobile} onChange={set('mobile')} inputmode="tel" /></Field>
      <Field label="Phone"><Input type="tel" value={v.phone} onChange={set('phone')} inputmode="tel" /></Field>
      <Field label="ABN"><Input value={v.abn} onChange={set('abn')} inputmode="numeric" /></Field>
      <Field label="Billing address" class="span2"><AddressField value={v.address} onChange={set('address')} /></Field>
      {!prev && <div class="span2 row" style="justify-content:space-between"><span class="sub">Also add this address as a service site</span><Toggle on={mkSite} onChange={setMkSite} label="Add as site" /></div>}
      <Field label="Lead source"><Select value={v.source} onChange={set('source')} placeholder="Unknown" options={s.leadSources || []} /></Field>
      <Field label="Service every (months)" hint="Used for service reminders"><Input type="number" stepper min="0" max="120" value={v.serviceIntervalMonths} onChange={set('serviceIntervalMonths')} inputmode="numeric" /></Field>
      <Field label="Next service visit" class="span2" hint="Optional — overrides asset dates for a site visit reminder"><Input type="date" value={v.nextServiceAt ? isoDay(v.nextServiceAt) : ''} onChange={(x) => set('nextServiceAt')(x ? new Date(x + 'T09:00').toISOString() : null)} /></Field>
      <Field label="Tags" class="span2" hint="Separate with commas"><Input value={Array.isArray(v.tags) ? v.tags.join(', ') : v.tags} onChange={set('tags')} placeholder="e.g. Maintenance contract, VIP" /></Field>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={3} /></Field>
      <Field label="Icon colour" class="span2"><Swatches value={v.color} onChange={set('color')} /></Field>
    </div>
  </Sheet>;
}
export const editContact = (id, init) => present(ContactSheet, { id, init });
function ContactSheet({ close, id, init = {} }) {
  const prev = get('contacts', id);
  const f = useForm(prev ? { ...prev } : { primary: false, ...init });
  const { v, set, err } = f;
  const done = () => { try { const r = save('contacts', v); if (v.primary) list('contacts').filter((x) => x.customerId === v.customerId && x.id !== r.id && x.primary).forEach((x) => save('contacts', { id: x.id, primary: false }, { silent: true })); toast('Contact saved'); return r; } catch (e) { f.fail(e); } };
  return <Sheet close={close} title={prev ? 'Edit Contact' : 'New Contact'} done={done} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={() => { remove('contacts', id); toast('Contact deleted', { undo: () => restore('contacts', id), icon: 'trash', color: 'var(--red)' }); close(); }}>Delete</Btn>}>
    <div class="form-grid">
      <Field label="Name" error={err.name}><Input value={v.name} onChange={set('name')} autofocus /></Field>
      <Field label="Role"><Input value={v.role} onChange={set('role')} placeholder="e.g. Property manager" /></Field>
      <Field label="Email" error={err.email}><Input type="email" value={v.email} onChange={set('email')} /></Field>
      <Field label="Mobile"><Input type="tel" value={v.mobile} onChange={set('mobile')} /></Field>
      <div class="span2 row" style="justify-content:space-between"><span class="sub">Primary contact for emails and calls</span><Toggle on={v.primary} onChange={set('primary')} /></div>
    </div>
  </Sheet>;
}
export const editSite = (id, init) => present(SiteSheet, { id, init });
function SiteSheet({ close, id, init = {} }) {
  const prev = get('sites', id);
  const f = useForm(prev ? { ...prev } : { ...init });
  const { v, set, err } = f;
  const done = () => { try { const r = save('sites', v); toast('Site saved'); return r; } catch (e) { f.fail(e); } };
  return <Sheet close={close} title={prev ? 'Edit Site' : 'New Site'} done={done} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={async () => { if (await confirmBox({ title: 'Delete this site?', ok: 'Delete', destructive: true })) { remove('sites', id); close(); } }}>Delete site</Btn>}>
    <div class="form-grid">
      <Field label="Site name" error={err.name} class="span2"><Input value={v.name} onChange={set('name')} autofocus placeholder="e.g. Head office, Unit 4" /></Field>
      <Field label="Site address" class="span2"><AddressField value={v.address} onChange={set('address')} /></Field>
      <Field label="Access notes" class="span2"><TextArea value={v.access} onChange={set('access')} rows={3} placeholder="Gate codes, keys, parking, pets…" /></Field>
      <Field label="Site contact"><Input value={v.contactName} onChange={set('contactName')} /></Field>
      <Field label="Site phone"><Input type="tel" value={v.contactPhone} onChange={set('contactPhone')} /></Field>
      <div class="span2"><div class="flabel mb8">Photos & files</div><Attachments value={v.attachments} onChange={set('attachments')} /></div>
    </div>
  </Sheet>;
}
export const editAsset = (id, init) => present(AssetSheet, { id, init });
function AssetSheet({ close, id, init = {} }) {
  const prev = get('assets', id);
  const types = S.settings?.assetTypes || [];
  const f = useForm(prev ? { ...prev } : { type: types[0]?.name, serviceIntervalMonths: types[0]?.months || 12, quantity: 1, status: 'Pass', ...init });
  const { v, set, err } = f;
  const sites = list('sites').filter((s) => s.customerId === v.customerId);
  const nd = nextDueOf(v);
  const done = () => { try { const r = save('assets', { ...v, nextDue: nd, reminded: prev && prev.nextDue !== nd ? null : v.reminded }); toast('Asset saved'); return r; } catch (e) { f.fail(e); } };
  return <Sheet close={close} title={prev ? 'Edit Asset' : 'New Asset'} done={done} doneLabel="Save">
    <div class="form-grid">
      <Field label="Type" error={err.type}><Select value={v.type} onChange={(t) => { set('type')(t); const m = types.find((x) => x.name === t)?.months; if (m && !prev) set('serviceIntervalMonths')(m); }} options={types.map((t) => t.name)} /></Field>
      <Field label="Site"><Select value={v.siteId} onChange={set('siteId')} options={sites.map((s) => ({ value: s.id, label: s.name }))} placeholder="Choose site" /></Field>
      <Field label="Make / model"><Input value={v.make} onChange={set('make')} /></Field>
      <Field label="Location on site"><Input value={v.location} onChange={set('location')} placeholder="e.g. Garage" /></Field>
      <Field label="Serial number"><Input value={v.serial} onChange={set('serial')} /></Field>
      <Field label="Quantity"><Input type="number" stepper min="1" value={v.quantity} onChange={set('quantity')} /></Field>
      <Field label="Last serviced"><Input type="date" value={v.lastService ? isoDay(v.lastService) : ''} onChange={(x) => set('lastService')(x ? new Date(x + 'T09:00').toISOString() : null)} /></Field>
      <Field label="Service every (months)"><Input type="number" stepper min="1" max="120" value={v.serviceIntervalMonths} onChange={set('serviceIntervalMonths')} /></Field>
      <Field label="Last result"><Segmented block options={['Pass', 'Fail', 'Not tested']} value={v.status} onChange={set('status')} /></Field>
      <Field label="Next due"><div class="input row" style="pointer-events:none"><span class="tnum">{nd ? fmt(nd) : '—'}</span></div></Field>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={2} /></Field>
      <div class="span2"><div class="flabel mb8">Photos & files</div><Attachments value={v.attachments} onChange={set('attachments')} /></div>
    </div>
  </Sheet>;
}
function TagSheet({ close, ids }) {
  const [t, setT] = useState('');
  return <Sheet close={close} title="Add tag" size="sm" done={() => { if (!t.trim()) return false; ids.forEach((id) => { const c = get('customers', id); save('customers', { id, tags: [...new Set([...(c.tags || []), t.trim()])] }); }); toast(`Tagged ${ids.length}`); }} doneLabel="Apply">
    <Field label="Tag"><Input value={t} onChange={setT} autofocus placeholder="e.g. Bait stations" /></Field>
  </Sheet>;
}
