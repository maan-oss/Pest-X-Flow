import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { S, useStore, list, get, save, remove, can, events } from '../store.js';
import { push } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, Select, Segmented, Row, Pill, Empty, Ico, Section, MenuButton, present, toast, toastError, Toggle, confirmBox } from '../ui.jsx';
import { AreaChart, BarChart, Donut, HBars, Spark, Ticker } from '../charts.jsx';
import { money, compact, fmt, fmtDay, dayDiff, by, isoDay, addDays, addMonths, sum, round2, monthKey, startOfMonth, groupBy, isEmail, now, toCSV, plural } from '../util.js';
import { invStatus, invBalance, invTotal, invPaid, quoteTotal, registerReportRunner, attachMakers } from '../automation.js';
import { tablePdf, xlsxBlob, saveFile } from '../files.js';
import { gmailSend, gmailReady, logMessage } from '../comms.jsx';
import { member, jobType, taskType } from './common.jsx';

const n0 = (v) => String(Math.round(v));
function rangeOf(key) {
  const to = new Date();
  if (key === 'fy') { const y = to.getMonth() >= 6 ? to.getFullYear() : to.getFullYear() - 1; return { from: new Date(y, 6, 1), to, label: `FY ${y}–${String(y + 1).slice(2)}` }; }
  const days = { '30d': 30, '90d': 90, '12m': 365 }[key] || 30;
  return { from: addDays(to, -days), to, label: { '30d': 'Last 30 days', '90d': 'Last 90 days', '12m': 'Last 12 months' }[key] };
}
const inR = (d, r) => d && new Date(d) >= r.from && new Date(d) <= r.to;
function monthsIn(r) { const out = []; let m = startOfMonth(r.from); while (m <= r.to) { out.push(m); m = addMonths(m, 1); } return out; }
function weeksIn(r) { const out = []; let d = new Date(r.from); while (d <= r.to) { out.push(new Date(d)); d = addDays(d, 7); } return out; }
const buckets = (r) => (r.to - r.from > 100 * 864e5 ? monthsIn(r).map((m) => ({ s: m, e: addMonths(m, 1), label: fmt(m, 'm'), full: fmt(m, 'my') })) : weeksIn(r).map((w) => ({ s: w, e: addDays(w, 7), label: fmt(w, 'd'), full: `Week of ${fmt(w, 'd')}` })));
const inB = (d, b) => d && new Date(d) >= b.s && new Date(d) < b.e;

export const REPORTS = [
  { key: 'income', title: 'Income & expenditure', icon: 'wallet', c: 'var(--green)', mod: 'money', desc: 'Payments received against expenses, by month, with GST.', run: (r) => {
    const pays = list('invoices').filter((i) => i.status !== 'Void').flatMap((i) => (i.payments || []).map((p) => ({ ...p, inv: i }))).filter((p) => inR(p.date, r));
    const exps = list('expenses').filter((e) => inR(e.date, r));
    const B = buckets(r).map((b) => ({ ...b, income: round2(sum(pays.filter((p) => inB(p.date, b)), (p) => p.amount)), expenses: round2(sum(exps.filter((e) => inB(e.date, b)), (e) => e.amount)) }));
    const inc = sum(pays, (p) => p.amount), exp = sum(exps, (e) => e.amount);
    return { kpis: [['Income', money(inc, true)], ['Expenses', money(exp, true)], ['Net', money(inc - exp, true)], ['GST payable (est.)', money(round2(inc / 11 - sum(exps.filter((e) => e.gst), (e) => e.amount) / 11), true)]], chart: { type: 'area', data: B, series: [{ key: 'income', name: 'Income', c: 'var(--green)' }, { key: 'expenses', name: 'Expenses', c: 'var(--orange)' }] },
      columns: [{ label: 'Period', get: (b) => b.full }, { label: 'Income', get: (b) => b.income, r: 1, f: money }, { label: 'Expenses', get: (b) => b.expenses, r: 1, f: money }, { label: 'Net', get: (b) => round2(b.income - b.expenses), r: 1, f: money }], rows: B };
  } },
  { key: 'jobs', title: 'Jobs', icon: 'wrench', c: 'var(--orange)', mod: 'jobs', desc: 'Volume by status and type, completion and value per job.', run: (r) => {
    const js = list('jobs').filter((j) => inR(j.start || j.createdAt, r));
    const byType = Object.entries(groupBy(js, (j) => j.type || 'Other')).map(([k, v]) => ({ label: k, v: v.length, c: jobType(k).color })).sort(by((d) => d.v, -1));
    const done = js.filter((j) => ['Completed', 'Invoiced'].includes(j.status));
    const val = sum(done.map((j) => get('invoices', j.invoiceId)).filter(Boolean), invTotal);
    return { kpis: [['Jobs', js.length], ['Completed', done.length], ['Completion', js.length ? Math.round((done.length / js.length) * 100) + '%' : '—'], ['Avg invoiced', money(done.length ? val / done.length : 0, true)]], chart: { type: 'bar', data: buckets(r).map((b) => ({ label: b.label, full: b.full, v: js.filter((j) => inB(j.start || j.createdAt, b)).length })), format: n0 }, side: { type: 'donut', data: byType, label: 'Jobs' },
      columns: [{ label: 'Job', get: (j) => j.number }, { label: 'Title', get: (j) => j.title }, { label: 'Customer', get: (j) => get('customers', j.customerId)?.name }, { label: 'Type', get: (j) => j.type }, { label: 'Status', get: (j) => j.status }, { label: 'Date', get: (j) => fmt(j.start) }, { label: 'Invoiced', get: (j) => (get('invoices', j.invoiceId) ? invTotal(get('invoices', j.invoiceId)) : ''), r: 1, f: (v) => (v === '' ? '' : money(v)) }], rows: js.sort(by((j) => j.start || '', -1)) };
  } },
  { key: 'pipeline', title: 'Sales pipeline', icon: 'columns', c: 'var(--blue)', mod: 'pipeline', desc: 'Open value by stage, win rate and won revenue.', run: (r) => {
    const ds = list('deals'); const st = (d) => get('pipelines', d.pipelineId)?.stages.find((s) => s.id === d.stageId);
    const open = ds.filter((d) => !st(d)?.won && !st(d)?.lost), won = ds.filter((d) => st(d)?.won && inR(d.closedAt || d.updatedAt, r)), lost = ds.filter((d) => st(d)?.lost && inR(d.closedAt || d.updatedAt, r));
    const stages = list('pipelines').flatMap((p) => p.stages.filter((s) => !s.won && !s.lost).map((s) => ({ label: `${s.name}`, v: sum(open.filter((d) => d.stageId === s.id), (d) => d.value), c: s.color, extra: p.name })));
    return { kpis: [['Open value', money(sum(open, (d) => d.value), true)], ['Weighted', money(sum(open, (d) => d.value * (st(d)?.prob || 0) / 100), true)], ['Won', money(sum(won, (d) => d.value), true)], ['Win rate', won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) + '%' : '—']], chart: { type: 'hbar', data: stages },
      columns: [{ label: 'Deal', get: (d) => d.title }, { label: 'Pipeline', get: (d) => get('pipelines', d.pipelineId)?.name }, { label: 'Stage', get: (d) => st(d)?.name }, { label: 'Customer', get: (d) => get('customers', d.customerId)?.name || d.contactName }, { label: 'Source', get: (d) => d.source }, { label: 'Value', get: (d) => d.value, r: 1, f: money }, { label: 'Expected close', get: (d) => fmt(d.expectedClose) }], rows: ds.filter((d) => inR(d.createdAt, r) || open.includes(d)).sort(by((d) => d.value, -1)) };
  } },
  { key: 'quotes', title: 'Quotes & conversion', icon: 'quote', c: 'var(--indigo)', mod: 'quotes', desc: 'How many quotes are accepted and how fast.', run: (r) => {
    const qs = list('quotes').filter((q) => inR(q.issueDate, r)); const acc = qs.filter((q) => q.status === 'Accepted');
    const by_ = Object.entries(groupBy(qs, (q) => q.status)).map(([k, v]) => ({ label: k, v: v.length, c: { Draft: 'var(--gray)', Sent: 'var(--blue)', Accepted: 'var(--green)', Declined: 'var(--red)', Expired: 'var(--orange)' }[k] }));
    const days = acc.filter((q) => q.acceptedAt).map((q) => dayDiff(q.acceptedAt, q.issueDate));
    return { kpis: [['Quoted', money(sum(qs, quoteTotal), true)], ['Accepted', money(sum(acc, quoteTotal), true)], ['Conversion', qs.length ? Math.round((acc.length / qs.length) * 100) + '%' : '—'], ['Days to accept', days.length ? Math.round(sum(days) / days.length) : '—']], chart: { type: 'donut', data: by_, label: 'Quotes', format: n0 },
      columns: [{ label: 'Quote', get: (q) => q.number }, { label: 'Customer', get: (q) => get('customers', q.customerId)?.name }, { label: 'Status', get: (q) => q.status }, { label: 'Issued', get: (q) => fmt(q.issueDate) }, { label: 'Total', get: quoteTotal, r: 1, f: money }], rows: qs.sort(by((q) => q.issueDate, -1)) };
  } },
  { key: 'aging', title: 'Money owed (aged debtors)', icon: 'hourglass', c: 'var(--red)', mod: 'invoices', desc: 'Unpaid invoices grouped by how overdue they are.', run: () => {
    const un = list('invoices').filter((i) => ['Sent', 'Part paid', 'Overdue'].includes(invStatus(i)));
    const age = (i) => -dayDiff(i.dueDate); const B = [['Not due', (a) => a <= 0], ['1–30 days', (a) => a > 0 && a <= 30], ['31–60 days', (a) => a > 30 && a <= 60], ['61–90 days', (a) => a > 60 && a <= 90], ['90+ days', (a) => a > 90]];
    const data = B.map(([l, f], i) => ({ label: l, v: round2(sum(un.filter((x) => f(age(x))), invBalance)), c: ['var(--green)', 'var(--yellow)', 'var(--orange)', 'var(--red)', 'var(--purple)'][i] }));
    return { kpis: [['Outstanding', money(sum(un, invBalance), true)], ['Overdue', money(sum(un.filter((i) => age(i) > 0), invBalance), true)], ['Invoices', un.length], ['Oldest', un.length ? `${Math.max(0, ...un.map(age))} days` : '—']], chart: { type: 'bar', data }, columns: [{ label: 'Invoice', get: (i) => i.number }, { label: 'Customer', get: (i) => get('customers', i.customerId)?.name }, { label: 'Due', get: (i) => fmt(i.dueDate) }, { label: 'Days overdue', get: (i) => Math.max(0, age(i)), r: 1 }, { label: 'Balance', get: invBalance, r: 1, f: money }], rows: un.sort(by(age, -1)) };
  } },
  { key: 'assets', title: 'Assets & compliance', icon: 'shield', c: 'var(--purple)', mod: 'customers', desc: 'Every asset you look after, due and overdue services.', run: (r) => {
    const as = list('assets'); const od = as.filter((a) => a.nextDue && dayDiff(a.nextDue) < 0), due = as.filter((a) => a.nextDue && dayDiff(a.nextDue) >= 0 && dayDiff(a.nextDue) <= 30);
    const byType = Object.entries(groupBy(as, (a) => a.type)).map(([k, v]) => ({ label: k, v: v.length, c: 'var(--indigo)', extra: `${v.filter((a) => a.nextDue && dayDiff(a.nextDue) < 0).length} overdue` })).sort(by((d) => d.v, -1));
    return { kpis: [['Assets', as.length], ['Overdue', od.length], ['Due in 30 days', due.length], ['Failed last test', as.filter((a) => a.status === 'Fail').length]], chart: { type: 'hbar', data: byType, format: n0 },
      columns: [{ label: 'Customer', get: (a) => get('customers', a.customerId)?.name }, { label: 'Site', get: (a) => get('sites', a.siteId)?.name }, { label: 'Asset', get: (a) => a.type }, { label: 'Make', get: (a) => a.make }, { label: 'Qty', get: (a) => a.quantity || 1, r: 1 }, { label: 'Last service', get: (a) => fmt(a.lastService) }, { label: 'Next due', get: (a) => fmt(a.nextDue) }, { label: 'Result', get: (a) => a.status }], rows: as.sort(by((a) => a.nextDue || '9999')) };
  } },
  { key: 'contacts', title: 'Customers & contacts', icon: 'people', c: 'var(--teal)', mod: 'customers', desc: 'New customers, where they come from and top spenders.', run: (r) => {
    const cs = list('customers'); const nw = cs.filter((c) => inR(c.createdAt, r));
    const paidBy = {}; for (const i of list('invoices')) for (const p of i.payments || []) if (inR(p.date, r)) paidBy[i.customerId] = (paidBy[i.customerId] || 0) + p.amount;
    const src = Object.entries(groupBy(nw, (c) => c.source || 'Unknown')).map(([k, v]) => ({ label: k, v: v.length, c: 'var(--teal)' })).sort(by((d) => d.v, -1));
    return { kpis: [['Customers', cs.length], ['New', nw.length], ['Contacts', list('contacts').length], ['Paying customers', Object.keys(paidBy).length]], chart: { type: 'hbar', data: src, format: n0 },
      columns: [{ label: 'Customer', get: (c) => c.name }, { label: 'Type', get: (c) => c.type }, { label: 'Source', get: (c) => c.source }, { label: 'Added', get: (c) => fmt(c.createdAt) }, { label: 'Paid in period', get: (c) => round2(paidBy[c.id] || 0), r: 1, f: money }], rows: cs.sort(by((c) => paidBy[c.id] || 0, -1)) };
  } },
  { key: 'tasks', title: 'Tasks', icon: 'tasks', c: 'var(--blue)', mod: 'tasks', desc: 'Created vs completed, by type, source and person.', run: (r) => {
    const ts = list('tasks').filter((t) => inR(t.createdAt, r) || inR(t.completedAt, r));
    const B = buckets(r).map((b) => ({ label: b.label, full: b.full, created: ts.filter((t) => inB(t.createdAt, b)).length, done: ts.filter((t) => inB(t.completedAt, b)).length }));
    return { kpis: [['Created', ts.filter((t) => inR(t.createdAt, r)).length], ['Completed', ts.filter((t) => inR(t.completedAt, r)).length], ['Overdue now', list('tasks').filter((t) => t.status !== 'done' && t.due && dayDiff(t.due) < 0).length], ['Automated', ts.filter((t) => t.source && t.source !== 'Manual').length]], chart: { type: 'bar', data: B, series: [{ key: 'created', name: 'Created', c: 'var(--fill)' }, { key: 'done', name: 'Completed', c: 'var(--blue)' }], format: n0 },
      columns: [{ label: 'Task', get: (t) => t.title }, { label: 'Type', get: (t) => t.type }, { label: 'Source', get: (t) => t.source }, { label: 'Assigned', get: (t) => member(t.assignee)?.name }, { label: 'Due', get: (t) => fmt(t.due) }, { label: 'Status', get: (t) => (t.status === 'done' ? 'Completed' : 'Open') }], rows: ts.sort(by((t) => t.createdAt, -1)) };
  } },
  { key: 'forms', title: 'Forms', icon: 'form', c: 'var(--orange)', mod: 'forms', desc: 'Records completed per template and pass/fail results.', run: (r) => {
    const ss = list('submissions').filter((s) => inR(s.submittedAt || s.createdAt, r));
    const fail = (s) => get('formTemplates', s.templateId)?.fields.some((f) => f.type === 'passfail' && s.values?.[f.id] === 'fail');
    const data = list('formTemplates').map((t) => ({ label: t.name, v: ss.filter((s) => s.templateId === t.id).length, c: t.color, extra: `${ss.filter((s) => s.templateId === t.id && fail(s)).length} fail` }));
    return { kpis: [['Completed', ss.length], ['With a fail', ss.filter(fail).length], ['Templates used', data.filter((d) => d.v).length], ['By team', new Set(ss.map((s) => s.submittedBy)).size]], chart: { type: 'hbar', data, format: n0 },
      columns: [{ label: 'Form', get: (s) => get('formTemplates', s.templateId)?.name }, { label: 'Customer', get: (s) => get('customers', s.customerId)?.name }, { label: 'Job', get: (s) => get('jobs', s.jobId)?.number }, { label: 'By', get: (s) => member(s.submittedBy)?.name }, { label: 'Date', get: (s) => fmt(s.submittedAt || s.createdAt) }, { label: 'Result', get: (s) => (fail(s) ? 'Fail' : 'Pass') }], rows: ss };
  } },
  { key: 'emails', title: 'Emails & messages sent', icon: 'mail', c: 'var(--blue)', mod: 'customers', desc: 'Every email, SMS and call logged, by kind and channel.', run: (r) => {
    const ms = list('messages').filter((m) => inR(m.sentAt || m.createdAt, r));
    const kinds = Object.entries(groupBy(ms, (m) => m.kind || 'general')).map(([k, v]) => ({ label: { quote: 'Quotes', invoice: 'Invoices', chase: 'Overdue reminders', receipt: 'Receipts', reminder: 'Service reminders', followup: 'Quote follow-ups', call: 'Calls', report: 'Reports', general: 'General' }[k] || k, v: v.length, c: 'var(--blue)' })).sort(by((d) => d.v, -1));
    return { kpis: [['Sent', ms.filter((m) => m.status === 'sent').length], ['Waiting in outbox', list('messages').filter((m) => m.status === 'queued').length], ['Failed', ms.filter((m) => m.status === 'failed').length], ['Automated', ms.filter((m) => m.auto).length]], chart: { type: 'hbar', data: kinds, format: n0 },
      columns: [{ label: 'Date', get: (m) => fmt(m.sentAt || m.createdAt) }, { label: 'Channel', get: (m) => m.channel }, { label: 'Kind', get: (m) => m.kind }, { label: 'To', get: (m) => m.to }, { label: 'Subject', get: (m) => m.subject }, { label: 'Status', get: (m) => m.status }, { label: 'Via', get: (m) => m.via }], rows: ms.sort(by((m) => m.sentAt || m.createdAt, -1)) };
  } },
  { key: 'reminders', title: 'Service reminders', icon: 'bell', c: 'var(--yellow)', mod: 'customers', desc: 'Reminders raised, sent and turned into booked jobs.', run: (r) => {
    const ts = list('tasks').filter((t) => t.source === 'Service reminder' && inR(t.createdAt, r)); const ms = list('messages').filter((m) => m.kind === 'reminder' && inR(m.createdAt, r));
    const booked = ts.filter((t) => list('jobs').some((j) => j.customerId === t.customerId && j.createdAt >= t.createdAt));
    return { kpis: [['Reminders raised', ts.length], ['Emails sent', ms.filter((m) => m.status === 'sent').length], ['Turned into jobs', booked.length], ['Upcoming (30 days)', list('assets').filter((a) => a.nextDue && dayDiff(a.nextDue) >= 0 && dayDiff(a.nextDue) <= 30).length]], chart: { type: 'bar', data: buckets(r).map((b) => ({ label: b.label, full: b.full, v: ts.filter((t) => inB(t.createdAt, b)).length, c: 'var(--yellow)' })), format: n0 },
      columns: [{ label: 'Reminder', get: (t) => t.title }, { label: 'Customer', get: (t) => get('customers', t.customerId)?.name }, { label: 'Raised', get: (t) => fmt(t.createdAt) }, { label: 'Status', get: (t) => (t.status === 'done' ? 'Done' : 'Open') }, { label: 'Booked', get: (t) => (booked.includes(t) ? 'Yes' : 'No') }], rows: ts };
  } },
  { key: 'users', title: 'Team performance', icon: 'idcard', c: 'var(--pink)', mod: 'team', desc: 'Jobs, hours, forms and tasks completed per person.', run: (r) => {
    const team = list('team').filter((m) => m.active !== false);
    const rows = team.map((m) => { const js = list('jobs').filter((j) => (j.assignees || []).includes(m.id) && inR(j.completedAt, r)); return { m, jobs: js.length, hours: round2(sum(list('jobs').flatMap((j) => (j.time || []).filter((t) => t.memberId === m.id && inR(t.date, r))), (t) => t.hours)), forms: list('submissions').filter((s) => s.submittedBy === m.id && inR(s.submittedAt, r)).length, tasks: list('tasks').filter((t) => t.assignee === m.id && inR(t.completedAt, r)).length, value: round2(sum(js.map((j) => get('invoices', j.invoiceId)).filter(Boolean), invTotal)) }; });
    return { kpis: [['Team', team.length], ['Jobs completed', sum(rows, (x) => x.jobs)], ['Hours logged', sum(rows, (x) => x.hours)], ['Forms', sum(rows, (x) => x.forms)]], chart: { type: 'bar', data: rows.map((x) => ({ label: x.m.name.split(' ')[0], full: x.m.name, v: x.jobs, c: x.m.color })), format: n0 },
      columns: [{ label: 'Person', get: (x) => x.m.name }, { label: 'Role', get: (x) => x.m.role }, { label: 'Jobs', get: (x) => x.jobs, r: 1 }, { label: 'Hours', get: (x) => x.hours, r: 1 }, { label: 'Forms', get: (x) => x.forms, r: 1 }, { label: 'Tasks', get: (x) => x.tasks, r: 1 }, { label: 'Invoiced', get: (x) => x.value, r: 1, f: money }], rows };
  } },
];
const RANGES = [{ value: '30d', label: '30 days' }, { value: '90d', label: '90 days' }, { value: '12m', label: '12 months' }, { value: 'fy', label: 'This FY' }];

export function ReportsRoot() {
  const st = useStore();
  const reps = REPORTS.filter((r) => can(r.mod));
  const sch = list('reportSchedules');
  const preview = useMemo(() => Object.fromEntries(reps.map((r) => { try { return [r.key, r.run(rangeOf('90d'))]; } catch { return [r.key, null]; } })), [st.version]);
  return <Page title="Reports" actions={can('reports', 2) && <IconBtn icon="clock" label="Schedule a report" onClick={() => editSchedule()} />}>
    <div class="grid g-auto stg">{reps.map((r) => { const p = preview[r.key]; return <button class="card stat" style="text-align:left;gap:10px" onClick={() => push('report', { rk: r.key, title: 'Reports' })}>
      <div class="row gap12"><Ico name={r.icon} c={r.c} /><div class="head grow">{r.title}</div><Icon name="chevR" size={16} style="color:var(--label3)" /></div>
      <div class="c1 muted" style="min-height:32px">{r.desc}</div>
      {p && <div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="c2 muted">{p.kpis[0][0]} · 90 days</div><div class="tnum" style="font:700 22px var(--font-d);letter-spacing:-.02em">{p.kpis[0][1]}</div></div>{p.chart?.data && <Spark values={p.chart.data.map((d) => d.v ?? d.income ?? d.created ?? 0)} c={r.c} />}</div>}
    </button>; })}</div>
    <Section title="Scheduled reports" more={can('reports', 2) && <button class="link" onClick={() => editSchedule()}>New schedule</button>} footer={gmailReady() ? 'Sent from your Gmail when due.' : 'When Gmail is connected these send automatically. Until then they wait in your outbox.'}>
      {sch.length ? <div class="list">{sch.map((s) => { const r = REPORTS.find((x) => x.key === s.report); return <Row icon={r?.icon || 'chart'} ic={r?.c} title={s.name || r?.title} sub={`${s.frequency === 'weekly' ? 'Every week' : 'Every month'} · ${s.format?.toUpperCase()} · ${s.recipients || 'No recipients'}`} detail={s.active === false ? <Pill>Paused</Pill> : <span class="c1 muted">Next {fmtDay(s.nextRun)}</span>} chevron onClick={() => editSchedule(s.id)} />; })}</div> : <div class="card pad muted sub">Get any report emailed weekly or monthly.</div>}
    </Section>
  </Page>;
}

export function ReportView({ rk, back, backLabel }) {
  useStore();
  const def = REPORTS.find((r) => r.key === rk);
  const [range, setRange] = useState('90d');
  const [sort, setSort] = useState(null);
  const R = rangeOf(range);
  const res = useMemo(() => { try { return def.run(R); } catch (e) { console.error(e); return null; } }, [S.version, range]);
  if (!def || !res) return <Page title="Report" back={back} backLabel={backLabel}><Empty icon="chart" title="Report unavailable" /></Page>;
  const cols = res.columns;
  let rows = res.rows;
  if (sort) { const c = cols[sort.i]; rows = [...rows].sort(by((x) => { const v = c.get(x); return typeof v === 'number' ? v : String(v ?? '').toLowerCase(); }, sort.dir)); }
  const ch = res.chart;
  const out = (fmt_) => exportReport(def, R, fmt_);
  return <Page title={def.title} subtitle={R.label} back={back} backLabel={backLabel} actions={<><MenuButton icon="share" label="Export" items={[{ label: 'PDF', icon: 'printer', onClick: () => out('pdf') }, { label: 'Excel', icon: 'table', onClick: () => out('xlsx') }, { label: 'CSV', icon: 'download', onClick: () => out('csv') }, { sep: true }, can('reports', 2) && { label: 'Schedule…', icon: 'clock', onClick: () => editSchedule(null, { report: def.key, name: def.title }) }]} /></>}>
    <div class="toolbar"><Segmented class="range-seg" options={RANGES} value={range} onChange={setRange} /></div>
    <div class="grid g4 stg">{res.kpis.map(([k, v]) => <div class="card stat"><div class="sl">{k}</div><div class="sv" style="font-size:24px">{v}</div></div>)}</div>
    <div class={`grid ${res.side ? 'g3' : ''} mt16`}>
      <div class={`card pad ${res.side ? 'span2 chart-card' : ''}`} key={range}>{ch.type === 'area' ? <AreaChart data={ch.data} series={ch.series} height={res.side ? 'fill' : 240} /> : ch.type === 'bar' ? <BarChart data={ch.data} series={ch.series} format={ch.format || compact} height={res.side ? 'fill' : 240} /> : ch.type === 'donut' ? <Donut data={ch.data} label={ch.label} format={ch.format || compact} /> : <HBars data={ch.data} format={ch.format || compact} />}</div>
      {res.side && <div class="card pad"><Donut data={res.side.data} label={res.side.label} size={140} sw={18} format={n0} /></div>}
    </div>
    <Section title={`${plural(rows.length, 'row')}`}>
      {rows.length ? <div class="tbl-wrap" style="max-height:70vh"><table class="tbl"><thead><tr>{cols.map((c, i) => <th class={`sortable ${c.r ? 'r' : ''}`} onClick={() => setSort(sort?.i === i ? { i, dir: -sort.dir } : { i, dir: c.r ? -1 : 1 })} aria-sort={sort?.i === i ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>{c.label}{sort?.i === i && <Icon name={sort.dir > 0 ? 'chevU' : 'chevD'} size={11} sw={2.6} style="margin-left:3px;vertical-align:-1px" />}</th>)}</tr></thead>
        <tbody>{rows.slice(0, 500).map((x) => <tr style="cursor:default">{cols.map((c) => { const v = c.get(x); return <td class={c.r || /^(status|date|job|number|due|issued|paid|stage|invoiced|created|expires|expiry|sent|value|total|amount|qty|hours)$/i.test(c.label) ? 'nw' : 'wide'}>{c.f ? c.f(v) : v ?? ''}</td>; })}</tr>)}</tbody>{rows.length > 1 && cols.some((c) => c.r && rows.some((x) => typeof c.get(x) === 'number')) && <tfoot><tr>{cols.map((c, i) => { const nums = c.r ? rows.map((x) => c.get(x)).filter((v) => typeof v === 'number') : []; const isPct = /%|rate|days|age/i.test(c.label); return <td class={c.r ? 'nw' : 'wide'}>{i === 0 ? `Total · ${plural(rows.length, 'row')}` : nums.length && !isPct ? (c.f ? c.f(round2(nums.reduce((a, b) => a + b, 0))) : round2(nums.reduce((a, b) => a + b, 0)).toLocaleString()) : ''}</td>; })}</tr></tfoot>}</table></div> : <Empty icon="chart" title="No data for this period" />}
    </Section>
  </Page>;
}
async function buildFile(def, R, fmt_) {
  const res = def.run(R);
  const columns = res.columns.map((c) => ({ label: c.label, get: (x) => { const v = c.get(x); return fmt_ === 'pdf' && c.f ? c.f(v) : v; }, r: c.r }));
  const name = `${def.title} — ${R.label}`;
  const totals = res.columns.map((c) => { const nums = c.r ? res.rows.map((x) => c.get(x)).filter((v) => typeof v === 'number') : []; if (!nums.length || /%|rate|days|age/i.test(c.label)) return ''; const t = round2(nums.reduce((a, b) => a + b, 0)); return c.f ? c.f(t) : t.toLocaleString(); });
  if (fmt_ === 'pdf') return { filename: `${name}.pdf`, blob: tablePdf({ title: def.title, subtitle: R.label, kpis: res.kpis.slice(0, 4), columns, rows: res.rows, totals }) };
  if (fmt_ === 'xlsx') return { filename: `${name}.xlsx`, blob: await xlsxBlob([{ sheet: def.title, columns, rows: res.rows }]) };
  return { filename: `${name}.csv`, blob: new Blob([toCSV(res.rows, columns)], { type: 'text/csv' }) };
}
async function exportReport(def, R, fmt_) { try { const f = await buildFile(def, R, fmt_); await saveFile(f.filename, f.blob); } catch (e) { toastError(e); } }

attachMakers.report = (m) => { const def = REPORTS.find((r) => r.key === m.report); if (!def) return null; const R = rangeOf(m.range || '30d'); return { filename: `${def.title}.${m.format || 'pdf'}`, make: async () => (await buildFile(def, R, m.format || 'pdf')).blob }; };
registerReportRunner(async (s) => {
  const def = REPORTS.find((r) => r.key === s.report); if (!def) return;
  const next = s.frequency === 'weekly' ? addDays(new Date(), 7) : addMonths(new Date(), 1); next.setHours(7, 0, 0, 0);
  save('reportSchedules', { id: s.id, nextRun: next.toISOString(), lastRun: now() }, { silent: true, skipHooks: true });
  const to = (s.recipients || '').split(',').map((x) => x.trim()).filter(isEmail);
  if (!to.length) return;
  const R = rangeOf(s.range || '30d');
  const subject = `${s.name || def.title} — ${R.label}`;
  const body = `Your scheduled report from ${S.settings?.business?.name || 'PestX Flow'} is attached.\n\n${def.run(R).kpis.map(([k, v]) => `${k}: ${v}`).join('\n')}`;
  if (gmailReady()) { try { const f = await buildFile(def, R, s.format || 'pdf'); for (const t of to) { await gmailSend({ to: t, subject, body, attachments: [{ filename: f.filename, blob: f.blob }] }); logMessage({ channel: 'email', to: t, subject, body, via: 'gmail', kind: 'report', auto: true }); } return; } catch (e) { console.warn(e); } }
  for (const t of to) save('messages', { channel: 'email', to: t, subject, body, status: 'queued', kind: 'report', report: s.report, range: s.range, format: s.format, auto: true }, { silent: true });
});

export const editSchedule = (id, init) => present(ScheduleSheet, { id, init });
function ScheduleSheet({ close, id, init = {} }) {
  const prev = get('reportSchedules', id);
  const [v, setV] = useState(prev ? { ...prev } : { report: 'income', name: '', frequency: 'weekly', range: '30d', format: 'pdf', recipients: S.member?.email || S.settings?.business?.email || '', active: true, ...init });
  const set = (k) => (x) => setV({ ...v, [k]: x });
  const done = () => { const bad = v.recipients.split(',').map((x) => x.trim()).filter(Boolean).filter((x) => !isEmail(x)); if (bad.length) { toast(`Check: ${bad[0]}`, { icon: 'warn', color: 'var(--orange)' }); return false; } const next = new Date(); next.setDate(next.getDate() + (v.frequency === 'weekly' ? ((8 - next.getDay()) % 7 || 7) : 1)); if (v.frequency === 'monthly') next.setMonth(next.getMonth() + 1, 1); next.setHours(7, 0, 0, 0); save('reportSchedules', { ...v, nextRun: prev?.nextRun && prev.frequency === v.frequency ? prev.nextRun : next.toISOString() }); toast('Schedule saved', { icon: 'clock' }); };
  return <Sheet close={close} title={prev ? 'Report Schedule' : 'Schedule a Report'} done={done} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={() => { remove('reportSchedules', id); close(); }}>Delete</Btn>}>
    <div class="form-grid">
      <Field label="Report" class="span2"><Select value={v.report} onChange={set('report')} options={REPORTS.filter((r) => can(r.mod)).map((r) => ({ value: r.key, label: r.title }))} /></Field>
      <Field label="Name" class="span2"><Input value={v.name} onChange={set('name')} placeholder={REPORTS.find((r) => r.key === v.report)?.title} /></Field>
      <Field label="How often"><Segmented block options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} value={v.frequency} onChange={set('frequency')} /></Field>
      <Field label="Period covered"><Select value={v.range} onChange={set('range')} options={RANGES} /></Field>
      <Field label="Format"><Segmented block options={[{ value: 'pdf', label: 'PDF' }, { value: 'xlsx', label: 'Excel' }]} value={v.format} onChange={set('format')} /></Field>
      <Field label="Active"><div class="row" style="height:40px"><Toggle on={v.active !== false} onChange={set('active')} /></div></Field>
      <Field label="Send to" class="span2" hint="Separate addresses with commas"><Input value={v.recipients} onChange={set('recipients')} type="email" /></Field>
    </div>
  </Sheet>;
}
