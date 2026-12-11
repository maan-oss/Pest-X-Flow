import { h, Fragment } from 'preact';
import { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, nextNumber, logEvent } from '../store.js';
import { open, push, registerOpener, pop } from '../nav.js';
import { Icon , APP_ICON } from '../icons.jsx';
import { useIdleLimit, Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, NumInput, Search, Segmented, Row, Avatar, Pill, Empty, Ico, Section, KV, MenuButton, present, toast, toastError, confirmBox, useForm, Check, openMenu, Toggle, Drop, uploadFiles, FileThumb, useLayout } from '../ui.jsx';
import { ELink, QuotePill, InvPill, PickField, BulkBar, DateChip, member, Attachments, DataTable } from './common.jsx';
import { AreaChart, Donut, BarChart, Ticker, Spark } from '../charts.jsx';
import { money, compact, fmt, fmtDay, match, dayDiff, by, isoDay, addDays, sum, round2, totals, uid, monthKey, addMonths, groupBy, debounce, startOfMonth } from '../util.js';
import { invStatus, invBalance, invTotal, invPaid, quoteTotal } from '../automation.js';
import { composeEmail, fill, ctxFor, composeSMS } from '../comms.jsx';
import { financialPdf, docModel, docTone, sharePdf, saveFile, preparing, payLink, exportXLSX, xeroInvoicesCSV, qboInvoicesCSV, xeroBillsCSV } from '../files.js';
import { pick } from './common.jsx';
import { editJob } from './jobs.jsx';

const TAX = () => S.settings?.tax?.rate ?? 10;
const NUM = () => S.settings?.numbering || {};

// ---------- create ----------
export async function newQuote(init = {}) {
  let customerId = init.customerId;
  if (!customerId) { customerId = await pick('customers', { title: 'Quote for' }); if (!customerId) return; }
  const t = S.settings?.terms || {};
  const q = save('quotes', { status: 'Draft', items: [], discount: 0, issueDate: new Date().toISOString(), expiryDate: addDays(new Date(), t.quoteValidDays || 30).toISOString(), ownerId: S.member?.id, ...init, customerId, number: nextNumber('quotes', NUM().quote || 'Q-') });
  open('quotes', q.id);
  return q;
}
export async function newInvoice(init = {}) {
  let customerId = init.customerId;
  if (!customerId) { customerId = await pick('customers', { title: 'Invoice for' }); if (!customerId) return; }
  const t = S.settings?.terms || {};
  const inv = save('invoices', { status: 'Draft', items: [], discount: 0, payments: [], issueDate: new Date().toISOString(), dueDate: addDays(new Date(), t.invoiceDueDays || 14).toISOString(), ...init, customerId, number: nextNumber('invoices', NUM().invoice || 'INV-') });
  if (init.jobId) save('jobs', { id: init.jobId, invoiceId: inv.id, status: 'Invoiced' }, { skipHooks: true });
  open('invoices', inv.id);
  return inv;
}
export function quoteToInvoice(q) { return newInvoice({ customerId: q.customerId, siteId: q.siteId, quoteId: q.id, dealId: q.dealId, title: q.title, items: q.items.map((x) => ({ ...x, id: uid() })), discount: q.discount, jobId: list('jobs').find((j) => j.quoteId === q.id && !j.invoiceId)?.id }); }
export function quoteToJob(q) { return editJob(null, { customerId: q.customerId, siteId: q.siteId, title: q.title || `Work from ${q.number}`, quoteId: q.id, dealId: q.dealId, description: q.items.map((x) => `• ${x.desc}${x.qty > 1 ? ` × ${x.qty}` : ''}`).join('\n') }); }

// ---------- send / print ----------
export async function sendDoc(kind, rec) {
  const c = get('customers', rec.customerId);
  const tpl = S.settings?.templates?.[kind] || { subject: '', body: '' };
  const ctx = ctxFor(kind === 'quote' ? { quote: rec } : { invoice: rec });
  const sent = await composeEmail({ customerId: rec.customerId, rc: kind === 'quote' ? 'quotes' : 'invoices', rid: rec.id, kind, subject: fill(tpl.subject, ctx), body: fill(tpl.body, ctx), title: `Send ${rec.number}`, attachments: [{ filename: `${kind === 'quote' ? 'Quote' : 'Invoice'} ${rec.number}.pdf`, make: () => financialPdf({ kind, rec: get(kind === 'quote' ? 'quotes' : 'invoices', rec.id) }) }] });
  if (sent) { const c2 = kind === 'quote' ? 'quotes' : 'invoices'; const cur = get(c2, rec.id); if (cur.status === 'Draft') save(c2, { id: rec.id, status: 'Sent', sentAt: new Date().toISOString() }); }
  return sent;
}
export async function printDoc(kind, rec) {
  try { await preparing('PDF', async () => { const blob = await financialPdf({ kind, rec }); await saveFile(`${kind === 'quote' ? 'Quote' : kind === 'receipt' ? 'Receipt' : 'Invoice'} ${rec.number}.pdf`, blob); });} catch (e) { toastError(e); }
}

// ---------- Quotes list ----------
const QCOLS = [{ label: 'Quote', key: 'number' }, { label: 'Customer', get: (q) => get('customers', q.customerId)?.name, w: 28 }, { label: 'Title', key: 'title', w: 32 }, { label: 'Status', key: 'status' }, { label: 'Issued', get: (q) => fmt(q.issueDate) }, { label: 'Expires', get: (q) => fmt(q.expiryDate) }, { label: 'Total', get: (q) => quoteTotal(q), r: 1 }];
export function QuotesRoot() {
  const st = useStore();
  const desk = useLayout() === 'desktop';
  const [q, setQ] = useState(''), [seg, setSeg] = useState('open');
  const all = list('quotes');
  const rows = useMemo(() => all.filter((x) => match(q, x.number, x.title, get('customers', x.customerId)?.name) && (seg === 'all' || (seg === 'open' ? ['Draft', 'Sent'].includes(x.status) : seg === 'closed' ? ['Declined', 'Expired'].includes(x.status) : x.status === seg))).sort(by((x) => x.issueDate, -1)), [st.version, q, seg]);
  const openV = sum(all.filter((x) => x.status === 'Sent'), quoteTotal);
  const decided = all.filter((x) => ['Accepted', 'Declined', 'Expired'].includes(x.status));
  const conv = decided.length ? all.filter((x) => x.status === 'Accepted').length / decided.length : 0;
  return <Page title="Quotes" actions={<><MenuButton items={() => [{ label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Quotes', QCOLS, rows) }]} />{can('quotes', 2) && <IconBtn icon="plus" label="New quote" onClick={() => newQuote()} />}</>}>
    <div class="grid g3 stg">
      <div class="card stat"><div class="sl"><Icon name="send" size={16} />Awaiting reply</div><div class="sv"><Ticker value={openV} format={compact} /></div><div class="sd">{all.filter((x) => x.status === 'Sent').length} sent quotes</div></div>
      <div class="card stat"><div class="sl"><Icon name="target" size={16} />Conversion</div><div class="sv"><Ticker value={conv * 100} format={(v) => Math.round(v) + '%'} /></div><div class="sd">{all.filter((x) => x.status === 'Accepted').length} accepted</div></div>
      <div class="card stat hide-phone"><div class="sl"><Icon name="quote" size={16} />Average quote</div><div class="sv">{compact(all.length ? sum(all, quoteTotal) / all.length : 0)}</div><div class="sd">{all.length} quotes total</div></div>
    </div>
    {desk ? <div class="toolbar dt-bar mt24"><Search value={q} onChange={setQ} placeholder="Search quotes" /><Segmented options={[{ value: 'open', label: 'Open' }, { value: 'Accepted', label: 'Accepted' }, { value: 'closed', label: 'Declined & expired' }, { value: 'all', label: 'All' }]} value={seg} onChange={setSeg} /></div> : <>
    <div class="toolbar mt24"><Search value={q} onChange={setQ} placeholder="Search quotes" /></div>
    <div class="seg-scroll mb16"><Segmented options={[{ value: 'open', label: 'Open' }, { value: 'Accepted', label: 'Accepted' }, { value: 'closed', label: 'Declined & expired' }, { value: 'all', label: 'All' }]} value={seg} onChange={setSeg} /></div></>}
    {rows.length && desk ? <DataTable label="Quotes" rows={rows} onRow={(x) => open('quotes', x.id)} menu={(x) => quoteMenu(x)} cols={[
      { key: 'no', label: 'Quote', w: 'minmax(0,2.2fr)', sort: (x) => x.number || '', render: (x) => <><Ico name="quote" c="var(--blue)" soft /><div class="dt-s"><div class="dt-1">{x.title || 'Quote'}</div><div class="dt-2 tnum">{x.number}</div></div></> },
      { key: 'cust', label: 'Customer', w: 'minmax(0,1.6fr)', sort: (x) => (get('customers', x.customerId)?.name || '~').toLowerCase(), render: (x) => <span class="ell">{get('customers', x.customerId)?.name || 'Customer'}</span> },
      { key: 'date', label: 'Issued', w: '128px', sort: (x) => x.issueDate || '', render: (x) => <span class="tnum dim">{fmtDay(x.issueDate)}</span> },
      { key: 'status', label: 'Status', w: '120px', sort: (x) => x.status || '', render: (x) => <QuotePill s={x.status} /> },
      { key: 'total', label: 'Total', w: '120px', align: 'r', sort: (x) => quoteTotal(x), render: (x) => <span class="tnum" style="font-weight:600">{money(quoteTotal(x))}</span> },
    ]} /> : rows.length ? <div class="list" key={seg}>{rows.map((x) => { const c = get('customers', x.customerId); return <Row icon="quote" ic="var(--blue)" soft title={c?.name || 'Customer'} sub={`${x.number} · ${x.title || 'Quote'}`} detail={<><span class="tnum" style="font-weight:600;color:var(--label)">{money(quoteTotal(x))}</span><QuotePill s={x.status} /><span class="c1 muted nw">{fmtDay(x.issueDate)}</span></>} chevron onClick={() => open('quotes', x.id)}
      swipe={[{ label: 'Email', icon: 'mail', c: 'var(--blue)', onClick: () => sendDoc('quote', x) }, { label: 'PDF', icon: 'printer', c: 'var(--gray)', onClick: () => printDoc('quote', x) }]} menu={() => quoteMenu(x)} />; })}</div>
      : <Empty icon="quote" title={all.length ? 'No quotes here' : 'No quotes yet'} message="Build a quote from your price book in under a minute." action={can('quotes', 2) && <Btn kind="filled" icon="plus" onClick={() => newQuote()}>New quote</Btn>} />}
  </Page>;
}
function quoteMenu(x) {
  const ed = can('quotes', 2);
  return [ed && { label: 'Send by email', icon: 'mail', onClick: () => sendDoc('quote', x) }, { label: 'Download PDF / print', icon: 'printer', onClick: () => printDoc('quote', x) }, { sep: true },
    ed && x.status !== 'Accepted' && { label: 'Mark accepted', icon: 'checkCircle', onClick: () => save('quotes', { id: x.id, status: 'Accepted', acceptedAt: new Date().toISOString() }) },
    ed && x.status === 'Sent' && { label: 'Mark declined', icon: 'xCircle', onClick: () => save('quotes', { id: x.id, status: 'Declined' }) },
    can('jobs', 2) && { label: 'Click to job', icon: 'wrench', onClick: () => quoteToJob(x) }, can('invoices', 2) && { label: 'Click to invoice', icon: 'receipt', onClick: () => quoteToInvoice(x) },
    ed && { label: 'Duplicate', icon: 'copy', onClick: () => newQuote({ ...x, id: undefined, number: undefined, status: 'Draft', sentAt: null, acceptedAt: null, followUps: [], items: x.items.map((i) => ({ ...i, id: uid() })) }) },
    can('quotes', 3) && { sep: true }, can('quotes', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => { remove('quotes', x.id); toast('Quote deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('quotes', x.id) }); } }];
}

// ---------- Invoices list ----------
const ICOLS = [{ label: 'Invoice', key: 'number' }, { label: 'Customer', get: (i) => get('customers', i.customerId)?.name, w: 28 }, { label: 'Status', get: invStatus }, { label: 'Issued', get: (i) => fmt(i.issueDate) }, { label: 'Due', get: (i) => fmt(i.dueDate) }, { label: 'Total', get: invTotal, r: 1 }, { label: 'Paid', get: invPaid, r: 1 }, { label: 'Balance', get: invBalance, r: 1 }];
export function InvoicesRoot() {
  const st = useStore();
  const desk = useLayout() === 'desktop';
  const [q, setQ] = useState(''), [seg, setSeg] = useState('unpaid'), [bulk, setBulk] = useState(null);
  const all = list('invoices');
  const stat = useMemo(() => Object.fromEntries(all.map((i) => [i.id, invStatus(i)])), [st.version]);
  const rows = useMemo(() => all.filter((x) => match(q, x.number, x.title, get('customers', x.customerId)?.name) && (seg === 'all' || (seg === 'unpaid' ? ['Sent', 'Part paid', 'Overdue'].includes(stat[x.id]) : stat[x.id] === seg))).sort(by((x) => x.issueDate, -1)), [st.version, q, seg]);
  const unpaid = all.filter((i) => ['Sent', 'Part paid', 'Overdue'].includes(stat[i.id]));
  const overdue = all.filter((i) => stat[i.id] === 'Overdue');
  const m0 = startOfMonth(new Date()).toISOString();
  const paidMonth = sum(all.flatMap((i) => i.payments || []).filter((p) => p.date >= m0), (p) => p.amount);
  const days = all.filter((i) => stat[i.id] === 'Paid' && i.payments?.length).map((i) => dayDiff(i.payments.at(-1).date, i.issueDate));
  const toggle = (id) => setBulk((b) => { const n = new Set(b); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const exportAcc = (fmt_) => { const invs = (bulk?.size ? [...bulk].map((id) => get('invoices', id)) : rows).filter((i) => i.status !== 'Draft' && i.status !== 'Void'); if (!invs.length) return toast('No invoices to export', { icon: 'info', color: 'var(--blue)' }); saveFile(`${fmt_ === 'xero' ? 'Xero' : 'QuickBooks'} invoices ${isoDay()}.csv`, fmt_ === 'xero' ? xeroInvoicesCSV(invs) : qboInvoicesCSV(invs)); invs.forEach((i) => save('invoices', { id: i.id, [fmt_ === 'xero' ? 'xeroAt' : 'qboAt']: new Date().toISOString() }, { silent: true, skipHooks: true })); };
  return <Page title="Invoices" actions={<><MenuButton items={() => [{ label: bulk ? 'Done selecting' : 'Select', icon: 'checkCircle', onClick: () => setBulk(bulk ? null : new Set()) }, { sep: true }, { label: 'Export for Xero', icon: 'arrowUR', onClick: () => exportAcc('xero') }, { label: 'Export for QuickBooks', icon: 'arrowUR', onClick: () => exportAcc('qbo') }, { label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Invoices', ICOLS, rows) }]} />{can('invoices', 2) && <IconBtn icon="plus" label="New invoice" onClick={() => newInvoice()} />}</>}>
    <div class="grid g4 stg">
      <button class="card stat" onClick={() => setSeg('unpaid')}><div class="sl"><Icon name="hourglass" size={16} />Outstanding</div><div class="sv"><Ticker value={sum(unpaid, invBalance)} format={compact} /></div><div class="sd">{unpaid.length} invoices</div></button>
      <button class="card stat" onClick={() => setSeg('Overdue')}><div class="sl" style="color:var(--red)"><Icon name="warn" size={16} />Overdue</div><div class="sv" style={overdue.length ? 'color:var(--red)' : ''}><Ticker value={sum(overdue, invBalance)} format={compact} /></div><div class="sd">{overdue.length} invoices · chased automatically</div></button>
      <div class="card stat"><div class="sl"><Icon name="checkCircle" size={16} />Paid this month</div><div class="sv"><Ticker value={paidMonth} format={compact} /></div><div class="sd">{fmt(new Date(), 'my')}</div></div>
      <div class="card stat"><div class="sl"><Icon name="clock" size={16} />Avg days to pay</div><div class="sv"><Ticker value={days.length ? sum(days) / days.length : 0} format={(v) => Math.round(v) + ''} /></div><div class="sd">Across {days.length} paid</div></div>
    </div>
    {desk ? <div class="toolbar dt-bar mt24"><Search value={q} onChange={setQ} placeholder="Search invoices" /><Segmented options={[{ value: 'unpaid', label: 'Unpaid' }, { value: 'Overdue', label: 'Overdue' }, { value: 'Paid', label: 'Paid' }, { value: 'Draft', label: 'Drafts' }, { value: 'all', label: 'All' }]} value={seg} onChange={setSeg} /></div> : <>
    <div class="toolbar mt24"><Search value={q} onChange={setQ} placeholder="Search invoices" /></div>
    <div class="seg-scroll mb16"><Segmented options={[{ value: 'unpaid', label: 'Unpaid' }, { value: 'Overdue', label: 'Overdue' }, { value: 'Paid', label: 'Paid' }, { value: 'Draft', label: 'Drafts' }, { value: 'all', label: 'All' }]} value={seg} onChange={setSeg} /></div></>}
    {rows.length && desk ? <DataTable label="Invoices" rows={rows} bulk={bulk} toggle={toggle} onRow={(x) => open('invoices', x.id)} menu={(x) => invMenu(x)} cols={[
      { key: 'no', label: 'Invoice', w: 'minmax(0,1.9fr)', sort: (x) => x.number || '', render: (x) => { const s = stat[x.id]; return <><Ico name="receipt" c={s === 'Overdue' ? 'var(--red)' : s === 'Paid' ? 'var(--green)' : 'var(--purple)'} soft /><div class="dt-s"><div class="dt-1 tnum">{x.number}</div><div class="dt-2">{x.title || (x.chaseLog?.length ? `Reminded ${x.chaseLog.length}×` : 'Invoice')}</div></div></>; } },
      { key: 'cust', label: 'Customer', w: 'minmax(0,1.7fr)', sort: (x) => (get('customers', x.customerId)?.name || '~').toLowerCase(), render: (x) => <span class="ell">{get('customers', x.customerId)?.name || 'Customer'}</span> },
      { key: 'issued', label: 'Issued', w: '118px', sort: (x) => x.issueDate || '', render: (x) => <span class="tnum dim">{fmtDay(x.issueDate)}</span> },
      { key: 'due', label: 'Due', w: '118px', sort: (x) => x.dueDate || '', render: (x) => <span class="tnum dim">{stat[x.id] === 'Paid' ? `Paid ${fmtDay(x.payments?.at(-1)?.date)}` : fmtDay(x.dueDate)}</span> },
      { key: 'status', label: 'Status', w: '118px', sort: (x) => stat[x.id] || '', render: (x) => <InvPill s={stat[x.id]} /> },
      { key: 'bal', label: 'Balance', w: '120px', align: 'r', sort: (x) => (stat[x.id] === 'Paid' ? 0 : invBalance(x)), render: (x) => <div class="dt-s" style="text-align:right"><div class="tnum" style="font-weight:600">{money(stat[x.id] === 'Paid' ? invTotal(x) : invBalance(x))}</div>{stat[x.id] === 'Part paid' && <div class="dt-2 tnum">of {money(invTotal(x))}</div>}</div> },
    ]} /> : rows.length ? <div class="list" key={seg}>{rows.map((x) => { const c = get('customers', x.customerId), s = stat[x.id]; return <Row lead={bulk ? <Check on={bulk.has(x.id)} onChange={() => toggle(x.id)} label="Select" /> : null} icon="receipt" ic={s === 'Overdue' ? 'var(--red)' : s === 'Paid' ? 'var(--green)' : 'var(--purple)'} soft title={c?.name || 'Customer'} sub={`${x.number} · ${s === 'Paid' ? `Paid ${fmtDay(x.payments?.at(-1)?.date)}` : `Due ${fmtDay(x.dueDate)}${x.chaseLog?.length ? ` · reminded ${x.chaseLog.length}×` : ''}`}`}
      detail={<><span class="tnum" style="font-weight:600;color:var(--label)">{money(s === 'Paid' ? invTotal(x) : invBalance(x))}</span><InvPill s={s} /></>} chevron={!bulk} onClick={() => (bulk ? toggle(x.id) : open('invoices', x.id))}
      swipe={[{ label: 'Email', icon: 'mail', c: 'var(--blue)', onClick: () => sendDoc('invoice', x) }, { label: 'PDF', icon: 'printer', c: 'var(--gray)', onClick: () => printDoc('invoice', x) }]} swipeLeft={s !== 'Paid' && can('invoices', 2) ? [{ label: 'Paid', icon: 'dollar', c: 'var(--green)', onClick: () => recordPayment(x) }] : null} menu={() => invMenu(x)} />; })}</div>
      : <Empty icon="receipt" title={all.length ? 'Nothing here' : 'No invoices yet'} message="Complete a job and invoice it in one tap." action={can('invoices', 2) && <Btn kind="filled" icon="plus" onClick={() => newInvoice()}>New invoice</Btn>} />}
    <BulkBar count={bulk?.size || 0} active={!!bulk} onClear={() => setBulk(null)} actions={[{ label: 'Xero', icon: 'arrowUR', onClick: () => exportAcc('xero') }, { label: 'QuickBooks', icon: 'arrowUR', onClick: () => exportAcc('qbo') }, { label: 'Excel', icon: 'download', onClick: () => exportXLSX('Invoices', ICOLS, [...bulk].map((id) => get('invoices', id))) }]} />
  </Page>;
}
function invMenu(x) {
  const ed = can('invoices', 2), s = invStatus(x), link = payLink(x);
  return [ed && { label: 'Send by email', icon: 'mail', onClick: () => sendDoc('invoice', x) }, ed && s === 'Overdue' && { label: 'Send reminder', icon: 'bell', onClick: () => sendChase(x) }, { label: 'Download PDF / print', icon: 'printer', onClick: () => printDoc('invoice', x) },
    link && { label: 'Copy card payment link', icon: 'creditcard', onClick: async () => { try { await navigator.clipboard.writeText(link); toast('Payment link copied'); } catch {} } },
    { sep: true }, ed && s !== 'Paid' && { label: 'Record payment', icon: 'dollar', onClick: () => recordPayment(x) }, s === 'Paid' && { label: 'Download receipt', icon: 'receipt', onClick: () => printDoc('receipt', x) },
    ed && x.status !== 'Void' && { label: 'Void invoice', icon: 'xCircle', danger: true, onClick: async () => { if (await confirmBox({ title: `Void ${x.number}?`, message: 'It stays on record but won’t count as owing.', ok: 'Void', destructive: true })) save('invoices', { id: x.id, status: 'Void' }); } },
    can('invoices', 3) && x.status === 'Draft' && { label: 'Delete draft', icon: 'trash', danger: true, onClick: () => { remove('invoices', x.id); toast('Draft deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('invoices', x.id) }); } }];
}
export function sendChase(inv) { const ctx = ctxFor({ invoice: inv }); const t = S.settings.templates.chase; return composeEmail({ customerId: inv.customerId, rc: 'invoices', rid: inv.id, kind: 'chase', subject: fill(t.subject, ctx), body: fill(t.body, ctx), attachments: [{ filename: `Invoice ${inv.number}.pdf`, make: () => financialPdf({ kind: 'invoice', rec: inv }) }] }); }
export const recordPayment = (inv) => present(PaymentSheet, { inv });
function PaymentSheet({ close, inv }) {
  const bal = invBalance(inv);
  const [v, setV] = useState({ amount: bal, date: isoDay(), method: 'Card', ref: '' });
  const link = payLink(inv);
  const done = () => {
    const amt = round2(+v.amount);
    if (!(amt > 0)) { toast('Enter an amount', { icon: 'warn', color: 'var(--orange)' }); return false; }
    if (amt > bal + 0.01) { toast(`That’s more than the ${money(bal)} owing`, { icon: 'warn', color: 'var(--orange)' }); return false; }
    const cur = get('invoices', inv.id);
    save('invoices', { id: inv.id, status: cur.status === 'Draft' ? 'Sent' : cur.status, payments: [...(cur.payments || []), { id: uid(), amount: amt, date: new Date(v.date + 'T12:00').toISOString(), method: v.method, ref: v.ref.slice(0, 80) }] }, { note: `Payment ${money(amt)} received on ${inv.number}` });
    logEvent({ k: 'payment', c: 'invoices', i: inv.id, cu: inv.customerId, x: `Payment ${money(amt)} · ${inv.number} (${v.method})` });
    const j = inv.jobId && get('jobs', inv.jobId); if (j && j.status !== 'Invoiced') save('jobs', { id: j.id, status: 'Invoiced' }, { skipHooks: true });
    toast(`${money(amt)} recorded`, { icon: 'dollar', color: 'var(--green)', action: { label: 'Receipt', fn: () => printDoc('receipt', get('invoices', inv.id)) } });
  };
  return <Sheet close={close} title={`Payment · ${inv.number}`} done={done} doneLabel="Record" size="sm">
    <div class="col gap12">
      <div class="tc" style="padding:8px 0"><div class="c1 muted">Balance owing</div><div class="t1 tnum">{money(bal)}</div></div>
      <Field label="Amount"><Input type="number" min="0" step="0.01" value={v.amount} onChange={(x) => setV({ ...v, amount: x })} inputmode="decimal" /></Field>
      <Field label="Method"><Segmented block options={S.settings?.payments?.methods || ['Card', 'Bank transfer', 'Cash']} value={v.method} onChange={(x) => setV({ ...v, method: x })} /></Field>
      <Field label="Date"><Input type="date" value={v.date} onChange={(x) => setV({ ...v, date: x })} /></Field>
      <Field label="Reference"><Input value={v.ref} onChange={(x) => setV({ ...v, ref: x })} placeholder="Optional" /></Field>
      {link ? <a class="btn tinted block" href={link} target="_blank" rel="noopener noreferrer"><Icon name="creditcard" size={17} sw={2} /><span class="lbl">Take card payment with Stripe</span></a> : <div class="c1 muted">Add your Stripe payment link in Settings → Integrations to take card payments.</div>}
      {S.settings?.automations?.receipts && <div class="c1 muted">A receipt is prepared automatically and sent from your outbox.</div>}
    </div>
  </Sheet>;
}

// ---------- Quote / invoice editor ----------
export function DocEditor({ id, view, back, backLabel }) {
  const st = useStore();
  const kind = view === 'quote' ? 'quote' : 'invoice';
  const C = kind === 'quote' ? 'quotes' : 'invoices';
  const rec = get(C, id);
  const [d, setD] = useState(rec);
  const [mode, setMode] = useState('edit');
  const [saved, setSaved] = useState(true);
  const L = useLayout();
  const latest = useRef(rec), dirty = useRef(false);
  const flush = useRef(debounce((x) => { if (!dirty.current) return; try { save(C, x); dirty.current = false; setSaved(true); } catch (e) { toastError(e); } }, 650)).current;
  useEffect(() => () => { if (dirty.current) { try { save(C, latest.current); } catch {} } }, []);
  useEffect(() => { if (!dirty.current && rec && rec.updatedAt !== d?.updatedAt) { setD(rec); latest.current = rec; } }, [rec?.updatedAt]);
  if (!rec || !d) return <Page title={kind === 'quote' ? 'Quote' : 'Invoice'} back={back} backLabel={backLabel}><Empty icon="doc" title="Not found" /></Page>;
  const ed = can(C, 2) && rec.status !== 'Void' && !(kind === 'invoice' && invStatus(rec) === 'Paid' && false);
  const upd = (patch) => { const n = { ...latest.current, ...patch }; latest.current = n; dirty.current = true; setD(n); setSaved(false); flush(n); };
  const t = totals(d.items, d.discount, TAX());
  const s = kind === 'quote' ? rec.status : invStatus(rec);
  const c = get('customers', d.customerId);
  const sites = list('sites').filter((x) => x.customerId === d.customerId);
  const setItem = (i, patch) => upd({ items: d.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const addPB = async () => { const pid = await pick('pricebook', { title: 'Price book', render: (p, choose) => <Row title={p.name} sub={p.category} detail={<span class="tnum">{money(p.price)}/{p.unit}</span>} onClick={choose} />, onCreate: async (q) => ({ id: '__custom' }), createLabel: 'Custom line item' }); if (!pid) return; const p = get('pricebook', pid); upd({ items: [...d.items, p ? { id: uid(), desc: p.name, qty: 1, unit: p.unit, price: p.price, tax: true } : { id: uid(), desc: '', qty: 1, unit: 'ea', price: 0, tax: true }] }); };
  const paid = kind === 'invoice' ? invPaid(rec) : 0;
  const primary = kind === 'quote'
    ? (rec.status === 'Draft' ? { l: 'Send quote', i: 'send', f: () => sendDoc('quote', rec) } : rec.status === 'Sent' ? { l: 'Mark accepted', i: 'checkCircle', f: () => save('quotes', { id, status: 'Accepted', acceptedAt: new Date().toISOString() }) } : rec.status === 'Accepted' ? { l: 'Click to job', i: 'wrench', f: () => quoteToJob(rec) } : null)
    : (rec.status === 'Draft' ? { l: 'Send invoice', i: 'send', f: () => sendDoc('invoice', rec) } : s !== 'Paid' && s !== 'Void' ? { l: 'Record payment', i: 'dollar', f: () => recordPayment(rec) } : null);
  return <Page title={rec.number} back={back} backLabel={backLabel} noLT actions={<><span class="c1 muted hide-phone" style="margin-right:4px">{saved ? (st.sync === 'saving' ? 'Saving…' : 'Saved') : 'Editing…'}</span><MenuButton items={() => (kind === 'quote' ? quoteMenu(rec) : invMenu(rec))} /></>}>
    <div class="row wrap rise" style="gap:12px;align-items:flex-end">
      <div class="grow"><div class="c1 muted" style="font-weight:600">{kind === 'quote' ? 'QUOTE' : 'TAX INVOICE'} · {rec.number}</div><h1 class="t1 mt8" style="margin-top:2px">{c?.name || 'Customer'}</h1><div class="row wrap mt8" style="gap:6px">{kind === 'quote' ? <QuotePill s={s} /> : <InvPill s={s} />}<span class="t2 tnum" style="margin-left:6px">{money(t.total)}</span>{paid > 0 && s !== 'Paid' && <span class="sub muted">· {money(invBalance(rec))} owing</span>}</div></div>
      {primary && ed && <Btn kind="filled" size="lg" icon={primary.i} onClick={() => { flush.flush?.(latest.current); return primary.f(); }}>{primary.l}</Btn>}
    </div>
    <div class="row wrap mt16" style="gap:6px">{c && <ELink c="customers" id={c.id} />}{rec.jobId && <ELink c="jobs" id={rec.jobId} />}{rec.quoteId && <ELink c="quotes" id={rec.quoteId} />}{rec.dealId && <ELink c="deals" id={rec.dealId} />}{kind === 'quote' && list('invoices').filter((i) => i.quoteId === id).map((i) => <ELink c="invoices" id={i.id} />)}{rec.xeroAt && <Pill c="var(--teal)">Exported to Xero {fmt(rec.xeroAt, 'd')}</Pill>}</div>
    <div class="hero-actions rise mt16" style="animation-delay:60ms">
      <button class="qa" onClick={() => { flush.flush?.(latest.current); sendDoc(kind, get(C, id)); }}><Icon name="mail" size={22} />Email</button>
      <button class="qa" onClick={() => { flush.flush?.(latest.current); printDoc(kind, get(C, id)); }}><Icon name="download" size={22} />PDF</button>
      <button class="qa" onClick={async () => { flush.flush?.(latest.current); try { await sharePdf(`${kind === 'quote' ? 'Quote' : 'Invoice'} ${rec.number}.pdf`, await financialPdf({ kind, rec: get(C, id) })); } catch (e) { toastError(e); } }}><Icon name="share" size={22} />Share</button>
      <button class="qa" onClick={(e) => openMenu(e, kind === 'quote' ? quoteMenu(rec) : invMenu(rec))}><Icon name="more" size={22} />More</button>
    </div>
    <div class="mt16"><Segmented options={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]} value={mode} onChange={setMode} /></div>
    {mode === 'preview' ? <div class="mt16 fade-in"><Preview kind={kind} d={d} /></div> : <div class="fade-in">
      <Section title="Details"><div class="card pad"><div class="form-grid">
        <Field label="Customer"><PickField c="customers" value={d.customerId} onChange={(x) => upd({ customerId: x, siteId: list('sites').find((y) => y.customerId === x)?.id || null })} disabled={!ed} /></Field>
        <Field label="Service address" hint={get('sites', d.siteId)?.address || (sites.length ? '' : 'Add a site to the customer to show where the work is')}><Select value={d.siteId} onChange={(x) => upd({ siteId: x })} options={sites.map((x) => ({ value: x.id, label: `${x.name}${x.address ? ' · ' + x.address : ''}` }))} placeholder="None" disabled={!ed} /></Field>
        <Field label="Title" class="span2"><Input value={d.title} onChange={(x) => upd({ title: x })} placeholder="e.g. Termite inspection" disabled={!ed} /></Field>
        <Field label="Issue date"><Input type="date" value={isoDay(d.issueDate)} onChange={(x) => x && upd({ issueDate: new Date(x + 'T09:00').toISOString() })} disabled={!ed} /></Field>
        {kind === 'quote' ? <Field label="Valid until"><Input type="date" value={isoDay(d.expiryDate)} onChange={(x) => x && upd({ expiryDate: new Date(x + 'T17:00').toISOString() })} disabled={!ed} /></Field> : <Field label="Due date"><Input type="date" value={isoDay(d.dueDate)} onChange={(x) => x && upd({ dueDate: new Date(x + 'T17:00').toISOString() })} disabled={!ed} /></Field>}
        {kind === 'invoice' && <Field label="Reference / PO" class="span2"><Input value={d.reference} onChange={(x) => upd({ reference: x })} disabled={!ed} /></Field>}
      </div></div></Section>
      <Section title="Line items" more={ed && <button class="link" onClick={addPB}>Add from price book</button>}><div class="card pad">
        <div class="li-head"><span>Description</span><span>Qty</span><span>Unit price</span><span>{S.settings?.tax?.name || 'GST'}</span><span class="tr">Amount</span><span /></div>
        {d.items.map((it, i) => <div class="li" key={it.id}>
          <div class="desc"><TextArea rows={1} value={it.desc} placeholder="Description" maxLength={500} disabled={!ed} onChange={(x) => setItem(i, { desc: x })} label="Description" /></div>
          <div class="li-f li-q" data-l="Qty"><NumInput value={it.qty} min={0} step={0.25} disabled={!ed} onChange={(x) => setItem(i, { qty: x === '' ? 0 : x })} label="Quantity" align="right" /></div>
          <div class="li-f li-p" data-l="Unit price"><NumInput value={it.price} min={0} step={0.01} disabled={!ed} onChange={(x) => setItem(i, { price: x === '' ? 0 : x })} label="Unit price" align="right" /></div>
          <div class="li-f li-t" data-l={S.settings?.tax?.name || 'GST'}><Select value={it.tax === false ? 'free' : 'gst'} disabled={!ed} onChange={(x) => setItem(i, { tax: x !== 'free' })} label="Tax" options={[{ value: 'gst', label: `${TAX()}%` }, { value: 'free', label: 'Free' }]} /></div>
          <span class="tot">{money(round2(it.qty * it.price))}</span>
          {ed ? <IconBtn icon="minusCircle" label="Remove line" size={18} style="color:var(--red)" class="li-x" onClick={() => upd({ items: d.items.filter((_, j) => j !== i) })} /> : <span class="li-x" />}
        </div>)}
        {ed && <div class="row mt12"><Btn kind="tinted" size="sm" icon="plus" onClick={() => upd({ items: [...d.items, { id: uid(), desc: '', qty: 1, unit: 'ea', price: 0, tax: true }] })}>Add line</Btn><Btn kind="gray" size="sm" icon="list" onClick={addPB}>Price book</Btn></div>}
        <div class="totals mt16" style="padding-top:12px;border-top:.5px solid var(--sep)">
          <span class="muted">Subtotal</span><span class="tr">{money(t.sub)}</span>
          <span class="muted">Discount</span><span class="tr"><NumInput value={d.discount || 0} min={0} disabled={!ed} onChange={(x) => upd({ discount: Math.max(0, Number(x) || 0) })} label="Discount" align="right" style="width:120px;height:32px" /></span>
          <span class="muted">{S.settings?.tax?.name || 'GST'}</span><span class="tr">{money(t.tax)}</span>
          <span class="big">Total</span><span class="big tr">{money(t.total)}</span>
          {kind === 'invoice' && paid > 0 && <><span class="muted">Paid</span><span class="tr" style="color:var(--green)">−{money(paid)}</span><span class="head">Balance</span><span class="head tr">{money(invBalance(rec))}</span></>}
        </div>
      </div></Section>
      {kind === 'invoice' && <Section title="Payments" more={ed && s !== 'Paid' && <button class="link" onClick={() => recordPayment(rec)}>Record payment</button>}>
        {(rec.payments || []).length ? <div class="list">{rec.payments.map((p, i) => <Row icon={p.method === 'Card' ? 'creditcard' : p.method === 'Cash' ? 'banknote' : 'dollar'} ic="var(--green)" soft title={money(p.amount)} sub={`${fmt(p.date)} · ${p.method}${p.ref ? ' · ' + p.ref : ''}`} menu={ed && [{ label: 'Remove payment', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: 'Remove this payment?', ok: 'Remove', destructive: true })) save('invoices', { id, payments: rec.payments.filter((_, j) => j !== i) }, { note: `Removed payment ${money(p.amount)}` }); } }]} />)}</div> : <div class="card pad muted sub">No payments yet.{payLink(rec) && <> Customers can pay by card from the link in their invoice.</>}</div>}
      </Section>}
      <Section title="Notes & terms"><div class="card pad col gap12"><Field label="Notes to customer"><TextArea value={d.notes} onChange={(x) => upd({ notes: x })} rows={3} /></Field><Field label="Terms" hint="Leave empty to use your default terms"><TextArea value={d.terms} onChange={(x) => upd({ terms: x })} rows={3} /></Field></div></Section>
      <Section title="Photos & files"><div class="card pad"><Attachments value={d.attachments} onChange={(x) => upd({ attachments: x })} readOnly={!ed} /></div></Section>
      {kind === 'invoice' && (rec.chaseLog || []).length > 0 && <Section title="Automatic reminders"><div class="card pad sub">Overdue reminders prepared at {rec.chaseLog.map((x) => `${x} day${x > 1 ? 's' : ''}`).join(', ')} overdue.</div></Section>}
    </div>}
  </Page>;
}
// The document as the customer gets it: laid out at A4 width and scaled to fit the screen, so a phone shows the same page
function Paper({ children }) {
  const ref = useRef(), inner = useRef(); const [k, setK] = useState(1), [hh, setHh] = useState(0);
  useLayoutEffect(() => {
    const m = () => { const w = ref.current?.clientWidth || 0; if (!w) return; const kk = Math.min(1, w / 720); setK(kk); setHh((inner.current?.offsetHeight || 0) * kk); };
    m(); const ro = new ResizeObserver(m); ro.observe(ref.current); ro.observe(inner.current); return () => ro.disconnect();
  }, []);
  return <div class="paper-wrap" ref={ref} style={hh ? `height:${hh}px` : ''}><div class="paper" ref={inner} style={`transform:scale(${k})`}>{children}</div></div>;
}
function Preview({ kind, d }) {
  const m = docModel(kind, d), tn = docTone(m.band.tone), rgb = (a) => `rgb(${a.join(',')})`;
  return <Paper>
    <div class="pp-head"><div class="pp-biz">{APP_ICON(34)}<div><div class="pp-name">{m.biz.name}</div>{m.biz.lines.map((l) => <div class="pp-mut">{l}</div>)}{!m.biz.lines.length && <div class="pp-warn">Add your address, phone and ABN under Settings → Business details</div>}</div></div><div class="pp-title"><b>{m.title}</b><span>{m.number}</span></div></div>
    <div class="pp-band" style={`background:${rgb(tn.fill)}`}><div><div class="pp-cap" style={`color:${rgb(tn.ink)}`}>{m.band.label}</div><div class="pp-amt">{m.band.amount}</div></div><div class="pp-band-r"><span class="pp-tag" style={`background:${rgb(tn.ink)}`}>{m.band.tag}</span>{m.band.sub && <span style={`color:${rgb(tn.ink)}`}>{m.band.sub}</span>}</div></div>
    <div class="pp-cols">
      <div><div class="pp-cap">{kind === 'quote' ? 'Prepared for' : 'Bill to'}</div>{m.billTo.map((l, i) => <div class={i ? 'pp-l' : 'pp-l b'}>{l}</div>)}</div>
      <div>{m.service.length > 0 && <><div class="pp-cap">Service address</div>{m.service.map((l, i) => <div class={i ? 'pp-l' : 'pp-l b'}>{l}</div>)}</>}</div>
      <div><div class="pp-cap">Details</div>{m.meta.map(([k, v]) => <div class="pp-kv"><span>{k}</span><b>{v}</b></div>)}</div>
    </div>
    {m.heading && <div class="pp-h">{m.heading}</div>}
    <table class="pp-t"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">{m.tx.name}</th><th class="r">Amount</th></tr></thead>
      <tbody>{m.items.map((i) => <tr><td>{i.desc}</td><td class="r">{i.qty}</td><td class="r">{i.price}</td><td class="r mut">{i.tax}</td><td class="r">{i.amount}</td></tr>)}{!m.items.length && <tr><td colSpan={5} class="mut">No line items yet</td></tr>}</tbody></table>
    <div class="pp-sum"><div>{m.pays.length > 0 && kind !== 'quote' && <><div class="pp-cap">Payments received</div>{m.pays.map((p) => <div class="pp-kv"><span>{p.date} · {p.method}{p.ref ? ` · ${p.ref}` : ''}</span><b>{p.amount}</b></div>)}</>}</div>
      <div class="pp-tot">{m.rows.map(([k, v, b]) => <div class={`pp-kv ${b ? 'big' : ''}`}><span>{k}</span><b>{v}</b></div>)}</div></div>
    {m.pay && <div class="pp-pay"><div class="pp-pay-h">How to pay</div>
      {m.pay.bank && <div class="pp-kv l"><span>Bank transfer</span><b>{m.pay.bank}</b></div>}
      <div class="pp-kv l"><span>Payment reference</span><b>{m.pay.ref}</b></div>
      {m.pay.link && <div class="pp-kv l"><span>Card</span><b style="color:#0071e3">Pay securely online</b></div>}
      {!m.pay.bank && !m.pay.link && m.pay.phone && <div class="pp-kv l"><span>By phone</span><b>Call {m.pay.phone} to pay by card</b></div>}
      {m.pay.due && <div class="pp-kv l"><span>Please pay by</span><b>{m.pay.due}</b></div>}
      {!m.pay.bank && !m.pay.link && <div class="pp-warn" style="margin-top:6px">Add bank details or a card payment link under Settings → Quotes, invoices &amp; tax so customers know how to pay</div>}
    </div>}
    {m.notes && <div class="pp-par"><div class="pp-cap">Notes</div><p style="color:#1d1d1f">{m.notes}</p></div>}
    {m.terms && <div class="pp-par"><div class="pp-cap">Terms</div><p>{m.terms}</p></div>}
    {kind === 'quote' && <div class="pp-acc"><b>Acceptance</b><p>I accept quote {m.number} for {m.band.amount} and the terms above.</p><div class="pp-sign"><span>Signature and name</span><span>Date</span></div></div>}
    <div class="pp-foot"><span>{m.foot}</span><span>Page 1</span></div>
  </Paper>;
}

// ---------- Income & expenditure ----------
const ECOLS = [{ label: 'Date', get: (e) => fmt(e.date) }, { label: 'Supplier', key: 'supplier', w: 30 }, { label: 'Category', key: 'category' }, { label: 'Type', get: (e) => (e.kind === 'purchase' ? 'Purchase' : 'Expense') }, { label: 'Reference', key: 'reference' }, { label: 'Job', get: (e) => get('jobs', e.jobId)?.number || '' }, { label: 'Status', key: 'status' }, { label: 'Amount', key: 'amount', r: 1 }, { label: 'GST', get: (e) => (e.gst ? round2(e.amount / 11) : 0), r: 1 }];
export function MoneyRoot() {
  const st = useStore();
  const [range, setRange] = useState(12), [seg, setSeg] = useState('all'), [q, setQ] = useState('');
  const lim = useIdleLimit(40, 200);
  const months = Array.from({ length: range }, (_, i) => addMonths(startOfMonth(new Date()), i - range + 1));
  const from = months[0].toISOString();
  const pays = list('invoices').filter((i) => i.status !== 'Void').flatMap((i) => (i.payments || []).map((p) => ({ ...p, inv: i })));
  const exps = list('expenses');
  const series = months.map((m) => { const k = monthKey(m); return { label: fmt(m, 'm'), full: fmt(m, 'my'), income: round2(sum(pays.filter((p) => monthKey(p.date) === k), (p) => p.amount)), expenses: round2(sum(exps.filter((e) => monthKey(e.date) === k), (e) => e.amount)) }; });
  const inc = sum(series, (x) => x.income), exp = sum(series, (x) => x.expenses);
  const gstIn = round2(inc / 11), gstOut = round2(sum(exps.filter((e) => e.date >= from && e.gst), (e) => e.amount) / 11);
  const cats = Object.entries(groupBy(exps.filter((e) => e.date >= from), (e) => e.category || 'Other')).map(([k, v], i) => ({ label: k, v: round2(sum(v, (e) => e.amount)), c: ['var(--blue)', 'var(--orange)', 'var(--green)', 'var(--purple)', 'var(--teal)', 'var(--pink)', 'var(--indigo)', 'var(--yellow)', 'var(--brown)', 'var(--gray)'][i % 10] })).sort(by((d) => d.v, -1));
  const rows = exps.filter((e) => (seg === 'all' || (seg === 'unpaid' ? e.status === 'Unpaid' : e.kind === seg)) && match(q, e.supplier, e.category, e.reference, e.notes)).sort(by((e) => e.date, -1));
  return <Page title="Income & expenses" actions={<><MenuButton items={() => [{ label: 'Export bills for Xero', icon: 'arrowUR', onClick: () => saveFile(`Xero bills ${isoDay()}.csv`, xeroBillsCSV(rows)) }, { label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Expenses', ECOLS, rows) }]} />{can('money', 2) && <IconBtn icon="plus" label="New expense" onClick={() => editExpense()} />}</>}>
    <div class="toolbar"><Segmented options={[{ value: 1, label: 'This month' }, { value: 3, label: '3 months' }, { value: 12, label: '12 months' }]} value={range} onChange={setRange} /></div>
    <div class="grid g4 stg">
      <div class="card stat"><div class="sl"><Icon name="arrowUR" size={16} />Income received</div><div class="sv" style="color:var(--green)"><Ticker value={inc} format={compact} /></div><div class="sd">Payments on invoices</div></div>
      <div class="card stat"><div class="sl"><Icon name="cart" size={16} />Expenses</div><div class="sv"><Ticker value={exp} format={compact} /></div><div class="sd">{exps.filter((e) => e.date >= from).length} transactions</div></div>
      <div class="card stat"><div class="sl"><Icon name="chartLine" size={16} />Net</div><div class="sv" style={`color:${inc - exp >= 0 ? 'var(--label)' : 'var(--red)'}`}><Ticker value={inc - exp} format={compact} /></div><div class="sd">{inc ? Math.round(((inc - exp) / inc) * 100) : 0}% of income</div></div>
      <div class="card stat"><div class="sl"><Icon name="doc" size={16} />GST to pay</div><div class="sv"><Ticker value={gstIn - gstOut} format={compact} /></div><div class="sd">BAS estimate</div></div>
    </div>
    <div class="grid g3 mt16">
      <div class="card pad span2"><div class="row mb16"><div class="head grow">Income vs expenses</div></div>{range === 1 ? <BarChart data={[{ label: 'Income', v: inc, c: 'var(--green)' }, { label: 'Expenses', v: exp, c: 'var(--orange)' }]} format={compact} height={220} /> : <AreaChart data={series} series={[{ key: 'income', name: 'Income', c: 'var(--green)' }, { key: 'expenses', name: 'Expenses', c: 'var(--orange)' }]} height={230} />}</div>
      <div class="card pad"><div class="head mb16">Spending by category</div>{cats.length ? <Donut data={cats.slice(0, 6)} size={150} sw={20} label="Spent" /> : <div class="muted sub">No expenses in this period.</div>}</div>
    </div>
    <Section title="Expenses & purchases"><div class="toolbar"><Search value={q} onChange={setQ} placeholder="Search suppliers, categories, POs" /><Segmented options={[{ value: 'all', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'purchase', label: 'Purchases' }, { value: 'unpaid', label: 'Unpaid bills' }]} value={seg} onChange={setSeg} /></div>
      {rows.length ? <div class="list" key={seg + range}>{rows.slice(0, lim).map((e) => <Row icon={e.kind === 'purchase' ? 'cart' : 'receipt'} ic={e.status === 'Unpaid' ? 'var(--orange)' : 'var(--teal)'} soft title={e.supplier} sub={`${fmtDay(e.date)} · ${e.category}${e.reference ? ' · ' + e.reference : ''}${e.jobId ? ' · ' + (get('jobs', e.jobId)?.number || '') : ''}${e.receipt ? ' · receipt' : ''}`} detail={<><span class="tnum" style="color:var(--label);font-weight:500">{money(e.amount)}</span>{e.status === 'Unpaid' && <Pill c="var(--orange)">Unpaid</Pill>}</>} onClick={() => editExpense(e.id)} swipe={can('money', 3) ? [{ label: 'Delete', icon: 'trash', c: 'var(--red)', onClick: () => { remove('expenses', e.id); toast('Deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('expenses', e.id) }); } }] : null} />)}</div> : <Empty icon="cart" title="No expenses" message="Snap receipts as you go and they’ll roll into your reports." action={can('money', 2) && <Btn kind="filled" icon="camera" onClick={() => editExpense()}>Add expense</Btn>} />}
    </Section>
  </Page>;
}
export const editExpense = (id, init) => present(ExpenseSheet, { id, init });
registerOpener('expenses', (id) => editExpense(id));
function ExpenseSheet({ close, id, init = {} }) {
  const prev = get('expenses', id);
  const f = useForm(prev ? { ...prev } : { kind: 'expense', date: new Date().toISOString(), category: 'Materials', gst: true, status: 'Paid', method: 'Card', ...init });
  const { v, set, err } = f;
  const ed = can('money', 2);
  const done = () => { if (!ed) return true; try { const r = save('expenses', v); toast(prev ? 'Saved' : 'Expense added', { icon: 'cart', color: 'var(--teal)' }); return r; } catch (e) { f.fail(e); } };
  return <Sheet close={close} title={prev ? 'Expense' : 'New Expense'} done={done} doneLabel={ed ? 'Save' : 'Done'}>
    <div class="form-grid">
      <Field label="Type" class="span2"><Segmented block options={[{ value: 'expense', label: 'Expense' }, { value: 'purchase', label: 'Purchase order' }]} value={v.kind} onChange={set('kind')} /></Field>
      <Field label="Supplier" error={err.supplier} class="span2"><Input value={v.supplier} onChange={set('supplier')} autofocus suggest={[...new Set(list('expenses').map((e) => e.supplier))].slice(0, 60)} /></Field>
      <Field label="Amount (inc GST)" error={err.amount}><Input type="number" min="0" step="0.01" value={v.amount} onChange={set('amount')} inputmode="decimal" /></Field>
      <Field label="Date" error={err.date}><Input type="date" value={v.date ? isoDay(v.date) : ''} onChange={(x) => set('date')(x ? new Date(x + 'T12:00').toISOString() : '')} /></Field>
      <Field label="Category"><Select value={v.category} onChange={set('category')} options={S.settings?.expenseCategories || []} /></Field>
      <Field label="Status"><Segmented block options={['Paid', 'Unpaid']} value={v.status} onChange={set('status')} /></Field>
      <Field label={v.kind === 'purchase' ? 'PO number' : 'Reference'}><Input value={v.reference} onChange={set('reference')} /></Field>
      <Field label="Includes GST"><div class="row" style="height:40px"><Toggle on={v.gst} onChange={set('gst')} label="Includes GST" /><span class="c1 muted">{v.gst && v.amount ? `GST ${money(round2(v.amount / 11))}` : ''}</span></div></Field>
      <Field label="Job" class="span2" hint="Link materials to a job to see job profit"><PickField c="jobs" value={v.jobId} onChange={set('jobId')} placeholder="Not linked" allowNone /></Field>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={2} /></Field>
      <div class="span2"><div class="flabel mb8">Receipt</div>{v.receipt ? <div class="thumbs"><FileThumb f={v.receipt} onRemove={ed ? () => set('receipt')(null) : null} /></div> : ed && <Drop multiple={false} icon="camera" label="Snap or upload the receipt" accept="image/*,application/pdf" onFiles={async (fl) => { const [r] = await uploadFiles(fl); if (r) set('receipt')(r); }} />}</div>
      <div class="span2"><div class="flabel mb8">More photos & files</div><Attachments value={v.attachments} onChange={set('attachments')} readOnly={!ed} /></div>
    </div>
  </Sheet>;
}
