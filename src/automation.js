// Automations: service reminders, quote follow-ups, invoice chasing, expiry alerts, deal follow-ups,
// automatic task creation and scheduled reports. One device runs the engine at a time (database lease).
import { S, save, list, get, onSave, lock, logEvent, can, live } from './store.js';
import { now, addDays, addMonths, dayDiff, isoDay, totals, round2, money, fmt } from './util.js';
import { fill, ctxFor, recipientFor, gmailReady, sendQueued } from './comms.jsx';
import { financialPdf } from './files.js';

const A = () => S.settings?.automations || {};
const RM = () => S.settings?.reminders || {};
const T = (k) => S.settings?.templates?.[k] || { subject: '', body: '' };
const owner = () => list('team').find((m) => m.role === 'Owner')?.id || null;
const office = () => list('team').find((m) => m.groupId === 'g-admin' && m.active !== false)?.id || owner();

export const invTotal = (inv) => totals(inv.items, inv.discount, S.settings?.tax?.rate ?? 10).total;
export const invPaid = (inv) => round2((inv.payments || []).reduce((s, p) => s + (+p.amount || 0), 0));
export const invBalance = (inv) => round2(invTotal(inv) - invPaid(inv));
export function invStatus(inv) {
  if (inv.status === 'Void' || inv.status === 'Draft') return inv.status;
  const bal = invBalance(inv), paid = invPaid(inv);
  if (bal <= 0.004 && invTotal(inv) > 0) return 'Paid';
  if (inv.dueDate && dayDiff(inv.dueDate) < 0) return 'Overdue';
  return paid > 0 ? 'Part paid' : 'Sent';
}
export const quoteTotal = (q) => totals(q.items, q.discount, S.settings?.tax?.rate ?? 10).total;
export const nextDueOf = (a) => (a.lastService && a.serviceIntervalMonths ? addMonths(a.lastService, a.serviceIntervalMonths).toISOString() : a.nextDue || null);
export function lastServiceOf(cid) { let d = null; for (const j of list('jobs')) if (j.customerId === cid && (j.status === 'Completed' || j.status === 'Invoiced') && (j.completedAt || j.end)) { const x = j.completedAt || j.end; if (!d || x > d) d = x; } return d; }
export function nextServiceOf(cid) { let d = get('customers', cid)?.nextServiceAt || null; for (const a of list('assets')) if (a.customerId === cid && a.nextDue && (!d || a.nextDue < d)) d = a.nextDue; return d; }

function task(t) { return save('tasks', { status: 'open', priority: 'normal', ...t }, { skipHooks: true }); }
function queueEmail({ kind, customerId, rc, rid, tpl, ctx, auto = true }) {
  const to = recipientFor(customerId);
  if (!to) return null;
  const m = save('messages', { channel: 'email', to, subject: fill(tpl.subject, ctx), body: fill(tpl.body, ctx), status: 'queued', via: null, customerId, rc, rid, kind, auto }, { silent: true });
  if (A().autoSendEmail && gmailReady() && (S.member?.role === 'Owner' || S.isOwner)) setTimeout(() => sendQueued(withAttach(m), { silent: true }), 400);
  return m;
}
export const attachMakers = {};
export function withAttach(m) {
  if (attachMakers[m.kind]) { const a = attachMakers[m.kind](m); if (a) return { ...m, attach: a }; }
  if (m.rc === 'invoices' && (m.kind === 'chase' || m.kind === 'receipt' || m.kind === 'invoice')) { const inv = get('invoices', m.rid); if (inv) return { ...m, attach: { filename: `${m.kind === 'receipt' ? 'Receipt' : 'Invoice'} ${inv.number}.pdf`, make: () => financialPdf({ kind: m.kind === 'receipt' ? 'receipt' : 'invoice', rec: inv }) } }; }
  if (m.rc === 'quotes') { const q = get('quotes', m.rid); if (q) return { ...m, attach: { filename: `Quote ${q.number}.pdf`, make: () => financialPdf({ kind: 'quote', rec: q }) } }; }
  return m;
}

// ---------- event-driven automations ----------
onSave((c, r, prev) => {
  const a = A();
  if (c === 'jobs' && r.status === 'Completed' && prev?.status !== 'Completed') {
    const t = now();
    if (!r.completedAt) save('jobs', { id: r.id, completedAt: t }, { silent: true, skipHooks: true });
    for (const id of r.assetIds || []) { const as = get('assets', id); if (as) { const upd = { ...as, lastService: t, status: 'Pass' }; save('assets', { id, lastService: t, status: 'Pass', nextDue: nextDueOf(upd), reminded: null }, { note: `Serviced on job ${r.number}` }); } }
    if (a.jobCompleteInvoiceTask && !r.invoiceId) task({ title: `Invoice ${r.number} · ${get('customers', r.customerId)?.name || ''}`, type: 'Admin', source: 'Job', jobId: r.id, customerId: r.customerId, due: addDays(new Date(), 1).toISOString(), assignee: office() });
  }
  if (c === 'deals' && prev && r.stageId !== prev.stageId) {
    const p = get('pipelines', r.pipelineId); const st = p?.stages.find((s) => s.id === r.stageId);
    if (st?.won && a.wonDealJobTask) task({ title: `Schedule work for ${r.title}`, type: 'Admin', source: 'Pipeline', dealId: r.id, customerId: r.customerId, due: addDays(new Date(), 1).toISOString(), assignee: office(), priority: 'high' });
  }
  if (c === 'deals' && !prev && r.source === 'Website form' && a.webformTask) task({ title: `Call new enquiry: ${r.contactName || r.title}`, type: 'Call', source: 'Webform', dealId: r.id, customerId: r.customerId, due: new Date(Date.now() + 3600e3).toISOString(), assignee: office(), priority: 'high' });
  if (c === 'customers' && !prev && a.welcomeTask && !r.sample) task({ title: `Welcome ${r.name}`, type: 'Email', source: 'Automation', customerId: r.id, due: addDays(new Date(), 1).toISOString(), assignee: office() });
  if (c === 'quotes' && r.status === 'Accepted' && prev?.status !== 'Accepted') {
    task({ title: `Book job for accepted quote ${r.number}`, type: 'Admin', source: 'Quote follow-up', customerId: r.customerId, due: addDays(new Date(), 1).toISOString(), assignee: office(), priority: 'high' });
    if (r.dealId) { const d = get('deals', r.dealId); const p = d && get('pipelines', d.pipelineId); const won = p?.stages.find((s) => s.won); if (d && won && d.stageId !== won.id) save('deals', { id: d.id, stageId: won.id, status: 'won', closedAt: now() }); }
  }
  if (c === 'invoices' && a.receipts && (r.payments?.length || 0) > (prev?.payments?.length || 0)) {
    const p = r.payments.at(-1);
    queueEmail({ kind: 'receipt', customerId: r.customerId, rc: 'invoices', rid: r.id, tpl: T('receipt'), ctx: ctxFor({ invoice: r, amount: p.amount }) });
  }
});

// ---------- scheduled engine ----------
const reportRunners = {};
export const registerReportRunner = (fn) => (reportRunners.run = fn);
let running = false;
export async function runEngine(force) {
  if (running || !S.ready || !S.canWrite || !S.settings?.setupDone || !can('tasks', 2)) return;
  running = true;
  try {
    if (!force && !(await lock('engine', 5 * 60e3))) return;
    const a = A(), rm = RM(), today = new Date();
    let n = 0;
    // 1. service reminders (assets + customer-level dates)
    if (a.serviceReminders) {
      const lead = rm.serviceLeadDays ?? 30;
      for (const as of list('assets')) {
        if (!as.nextDue || as.reminded === as.nextDue || dayDiff(as.nextDue) > lead) continue;
        const c = live('customers', as.customerId); if (!c) continue;
        task({ title: `Service due: ${as.type} · ${c.name}`, type: 'Call', source: 'Service reminder', customerId: c.id, assetId: as.id, due: as.nextDue, assignee: office() });
        queueEmail({ kind: 'reminder', customerId: c.id, rc: 'assets', rid: as.id, tpl: T('reminder'), ctx: ctxFor({ customer: c, asset: as }) });
        save('assets', { id: as.id, reminded: as.nextDue }, { silent: true, skipHooks: true }); n++;
      }
      for (const c of list('customers')) {
        if (!c.nextServiceAt || c.reminded === c.nextServiceAt || dayDiff(c.nextServiceAt) > lead) continue;
        task({ title: `Service visit due · ${c.name}`, type: 'Call', source: 'Service reminder', customerId: c.id, due: c.nextServiceAt, assignee: office() });
        queueEmail({ kind: 'reminder', customerId: c.id, rc: 'customers', rid: c.id, tpl: T('reminder'), ctx: { ...ctxFor({ customer: c }), asset: 'pest protection', date: fmt(c.nextServiceAt) } });
        save('customers', { id: c.id, reminded: c.nextServiceAt }, { silent: true, skipHooks: true }); n++;
      }
    }
    // 2. quote follow-ups and expiry
    for (const q of list('quotes')) {
      if (q.status !== 'Sent' || !q.sentAt) continue;
      if (q.expiryDate && dayDiff(q.expiryDate) < 0) { save('quotes', { id: q.id, status: 'Expired' }); continue; }
      if (!a.quoteFollowUp) continue;
      const since = -dayDiff(q.sentAt), done = q.followUps || [];
      const due = (rm.quoteFollowUps || [3, 7]).filter((d) => since >= d && !done.includes(d));
      if (!due.length) continue;
      task({ title: `Follow up quote ${q.number} · ${get('customers', q.customerId)?.name || ''}`, type: 'Follow-up', source: 'Quote follow-up', customerId: q.customerId, due: today.toISOString(), assignee: q.ownerId || office() });
      queueEmail({ kind: 'followup', customerId: q.customerId, rc: 'quotes', rid: q.id, tpl: T('followUp'), ctx: ctxFor({ quote: q }) });
      save('quotes', { id: q.id, followUps: [...done, ...due] }, { silent: true, skipHooks: true }); n++;
    }
    // 3. invoice chasing
    if (a.invoiceChasing) for (const inv of list('invoices')) {
      const st = invStatus(inv);
      if (st !== 'Overdue') continue;
      const od = -dayDiff(inv.dueDate), done = inv.chaseLog || [];
      const due = (rm.invoiceChase || [1, 7, 14]).filter((d) => od >= d && !done.includes(d));
      if (!due.length) continue;
      queueEmail({ kind: 'chase', customerId: inv.customerId, rc: 'invoices', rid: inv.id, tpl: T('chase'), ctx: ctxFor({ invoice: inv }) });
      if (Math.max(...due) >= 14) task({ title: `Call about overdue ${inv.number} (${money(invBalance(inv))})`, type: 'Call', source: 'Invoice chase', customerId: inv.customerId, due: today.toISOString(), assignee: office(), priority: 'high' });
      save('invoices', { id: inv.id, chaseLog: [...done, ...due] }, { silent: true, skipHooks: true }); n++;
    }
    // 4. expiry alerts — documents, qualifications, training
    if (a.expiryAlerts) {
      const lead = rm.expiryLeadDays ?? 30;
      for (const d of list('documents')) if (d.expiresAt && d.alerted !== d.expiresAt && dayDiff(d.expiresAt) <= lead) { task({ title: `${dayDiff(d.expiresAt) < 0 ? 'Expired' : 'Expiring'}: ${d.name}`, type: 'Compliance', source: 'Expiry alert', due: d.expiresAt, assignee: owner() }); save('documents', { id: d.id, alerted: d.expiresAt }, { silent: true, skipHooks: true }); n++; }
      if (S.dbAdmin) for (const m of list('team')) {
        let changed = false;
        const mark = (arr) => (arr || []).map((q) => { if (q.expiresAt && q.alerted !== q.expiresAt && dayDiff(q.expiresAt) <= lead) { changed = true; task({ title: `${m.name}: ${q.name || q.course} ${dayDiff(q.expiresAt) < 0 ? 'expired' : 'expires ' + fmt(q.expiresAt, 'd')}`, type: 'Compliance', source: 'Expiry alert', due: q.expiresAt, assignee: owner(), memberId: m.id }); return { ...q, alerted: q.expiresAt }; } return q; });
        const quals = mark(m.quals), training = mark(m.training);
        if (changed) { save('team', { id: m.id, quals, training }, { silent: true, skipHooks: true }); n++; }
      }
    }
    // 5. pipeline follow-ups
    if (a.dealFollowUp) for (const d of list('deals')) if (d.status !== 'won' && d.status !== 'lost' && d.followUpAt && d.followed !== d.followUpAt && dayDiff(d.followUpAt) <= 0) { task({ title: `Follow up: ${d.title}`, type: 'Follow-up', source: 'Pipeline', dealId: d.id, customerId: d.customerId, due: d.followUpAt, assignee: d.ownerId || office() }); save('deals', { id: d.id, followed: d.followUpAt }, { silent: true, skipHooks: true }); n++; }
    // 6. scheduled reports
    for (const sch of list('reportSchedules')) if (sch.active !== false && sch.nextRun && sch.nextRun <= now() && reportRunners.run) { try { await reportRunners.run(sch); } catch (e) { console.warn(e); } }
    if (n) logEvent({ k: 'auto', c: 'tasks', x: `Automations ran: ${n} action${n > 1 ? 's' : ''}` });
  } finally { running = false; }
}
export function startEngine() { setTimeout(() => runEngine(), 2500); setInterval(() => runEngine(), 10 * 60e3); }

// ---------- live alerts (computed) ----------
export function computeAlerts() {
  const me = S.member?.id, out = [];
  const ap = S.prefs.alertPrefs || {};
  const mine = (t) => !t.assignee || t.assignee === me || S.member?.role === 'Owner';
  for (const t of list('tasks')) if (t.status !== 'done' && t.due && dayDiff(t.due) < 0 && mine(t)) out.push({ id: `t-${t.id}-${isoDay(t.due)}`, c: 'tasks', rid: t.id, icon: 'tasks', color: 'var(--red)', title: t.title, sub: `Task · ${-dayDiff(t.due)} day${-dayDiff(t.due) > 1 ? 's' : ''} overdue`, when: t.due, sev: 2 });
  if (can('invoices')) for (const i of list('invoices')) if (invStatus(i) === 'Overdue') out.push({ id: `i-${i.id}`, c: 'invoices', rid: i.id, icon: 'receipt', color: 'var(--orange)', title: `${i.number} overdue · ${money(invBalance(i))}`, sub: get('customers', i.customerId)?.name, when: i.dueDate, sev: 2 });
  for (const d of list('documents')) if (d.expiresAt && dayDiff(d.expiresAt) <= 30) out.push({ id: `d-${d.id}-${d.expiresAt}`, c: 'documents', rid: d.id, icon: 'doc', color: dayDiff(d.expiresAt) < 0 ? 'var(--red)' : 'var(--yellow)', title: `${d.name} ${dayDiff(d.expiresAt) < 0 ? 'expired' : 'expires ' + fmt(d.expiresAt, 'd')}`, sub: 'Document', when: d.expiresAt, sev: dayDiff(d.expiresAt) < 0 ? 2 : 1 });
  for (const m of list('team')) for (const q of [...(m.quals || []), ...(m.training || [])]) if (q.expiresAt && dayDiff(q.expiresAt) <= 30) out.push({ id: `q-${m.id}-${q.id}-${q.expiresAt}`, c: 'team', rid: m.id, icon: 'idcard', color: dayDiff(q.expiresAt) < 0 ? 'var(--red)' : 'var(--yellow)', title: `${q.name || q.course} ${dayDiff(q.expiresAt) < 0 ? 'expired' : 'expires ' + fmt(q.expiresAt, 'd')}`, sub: m.name, when: q.expiresAt, sev: dayDiff(q.expiresAt) < 0 ? 2 : 1 });
  for (const a of list('assets')) if (a.nextDue && dayDiff(a.nextDue) < 0) out.push({ id: `a-${a.id}-${a.nextDue}`, c: 'customers', rid: a.customerId, icon: 'shield', color: 'var(--orange)', title: `${a.type} service overdue`, sub: get('customers', a.customerId)?.name, when: a.nextDue, sev: 1 });
  for (const j of list('jobs')) if (j.start && dayDiff(j.start) === 0 && (j.assignees || []).includes(me) && j.status === 'Scheduled') out.push({ id: `j-${j.id}-${isoDay()}`, c: 'jobs', rid: j.id, icon: 'wrench', color: 'var(--blue)', title: `Today: ${j.title}`, sub: `${fmt(j.start, 't')} · ${get('customers', j.customerId)?.name || ''}`, when: j.start, sev: 1 });
  const q = list('messages').filter((m) => m.status === 'queued' || m.status === 'failed');
  if (q.length && can('customers', 2)) out.push({ id: `outbox-${q.length}-${q[0].id}`, c: 'outbox', icon: 'send', color: 'var(--blue)', title: `${q.length} message${q.length > 1 ? 's' : ''} ready to send`, sub: 'Reminders, follow-ups and receipts', when: q[0].createdAt, sev: 1 });
  const off = (a) => (ap.jobs === false && a.c === 'jobs') || (ap.tasks === false && a.c === 'tasks') || (ap.expiry === false && (a.c === 'documents' || a.c === 'team')) || (ap.payments === false && a.c === 'invoices');
  return out.filter((a) => !off(a)).sort((a, b) => b.sev - a.sev || (a.when < b.when ? -1 : 1));
}
