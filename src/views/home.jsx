import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { S, useStore, list, get, save, can, events, savePrefs } from '../store.js';
import { go, open, push } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, Btn, IconBtn, Segmented, Row, Avatar, Pill, Empty, Ico, Section, MenuButton, toast, openMenu, Check, useLayout } from '../ui.jsx';
import { AreaChart, BarChart, Donut, Spark, Ticker, Ring } from '../charts.jsx';
import { Timeline, JobPill, jobType, Avatars, member, assetType, DateChip, DataTable } from './common.jsx';
import { money, compact, fmt, fmtDay, fmtTime, dayDiff, by, sum, round2, monthKey, addMonths, startOfMonth, sameDay, startOfWeek, addDays, rel, groupBy } from '../util.js';
import { invStatus, invBalance, invTotal, computeAlerts, withAttach } from '../automation.js';
import { sendQueued, gmailReady } from '../comms.jsx';
import { editCustomer } from './customers.jsx';
import { editJob } from './jobs.jsx';
import { newQuote, newInvoice, editExpense } from './money.jsx';
import { editTask, TaskRow } from './tasks.jsx';
import { editDeal } from './pipeline.jsx';
import { openPalette, NAV_ITEMS } from '../app.jsx';

export const newMenu = () => [
  can('customers', 2) && { label: 'Customer', icon: 'personPlus', onClick: () => editCustomer() },
  can('jobs', 2) && { label: 'Job', icon: 'wrench', onClick: () => editJob() },
  can('quotes', 2) && { label: 'Quote', icon: 'quote', onClick: () => newQuote() },
  can('invoices', 2) && { label: 'Invoice', icon: 'receipt', onClick: () => newInvoice() },
  can('tasks', 2) && { label: 'Task', icon: 'tasks', onClick: () => editTask() },
  can('pipeline', 2) && { label: 'Deal', icon: 'columns', onClick: () => editDeal() },
  can('money', 2) && { label: 'Expense', icon: 'cart', onClick: () => editExpense() },
].filter(Boolean);

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
export function Dashboard() {
  const st = useStore();
  const L = useLayout();
  const first = ((S.member?.name !== 'Owner' && S.member?.name) || S.me?.name || '').split(' ')[0];
  const d = useMemo(() => {
    const now = new Date(), m0 = startOfMonth(now), pm0 = addMonths(m0, -1);
    const pays = list('invoices').filter((i) => i.status !== 'Void').flatMap((i) => (i.payments || []).map((p) => ({ ...p, inv: i })));
    const thisM = sum(pays.filter((p) => new Date(p.date) >= m0), (p) => p.amount);
    const lastSame = sum(pays.filter((p) => new Date(p.date) >= pm0 && new Date(p.date) < addDays(pm0, now.getDate())), (p) => p.amount);
    const months = Array.from({ length: 12 }, (_, i) => addMonths(m0, i - 11));
    const series = months.map((m) => { const k = monthKey(m); return { label: fmt(m, 'm'), full: fmt(m, 'my'), income: round2(sum(pays.filter((p) => monthKey(p.date) === k), (p) => p.amount)), expenses: round2(sum(list('expenses').filter((e) => monthKey(e.date) === k), (e) => e.amount)) }; });
    const unpaid = list('invoices').filter((i) => ['Sent', 'Part paid', 'Overdue'].includes(invStatus(i)));
    const overdue = unpaid.filter((i) => invStatus(i) === 'Overdue');
    const deals = list('deals').filter((x) => x.status !== 'won' && x.status !== 'lost');
    const stOf = (x) => get('pipelines', x.pipelineId)?.stages.find((s) => s.id === x.stageId);
    const weighted = sum(deals, (x) => x.value * (stOf(x)?.prob || 0) / 100);
    const wk0 = startOfWeek(now), wk1 = addDays(wk0, 7);
    const wkJobs = list('jobs').filter((j) => j.start && new Date(j.start) >= wk0 && new Date(j.start) < wk1);
    const today = list('jobs').filter((j) => j.start && sameDay(j.start, now) && j.status !== 'Cancelled').sort(by((j) => j.start));
    const due = list('assets').filter((a) => a.nextDue && dayDiff(a.nextDue) <= 30).sort(by((a) => a.nextDue));
    const stageData = list('pipelines').flatMap((p) => p.stages.filter((s) => !s.won && !s.lost).map((s) => ({ label: s.name, v: sum(deals.filter((x) => x.stageId === s.id), (x) => x.value), c: s.color }))).filter((x) => x.v > 0).sort(by((x) => x.v, -1)).slice(0, 6);
    const jobsByWeek = Array.from({ length: 8 }, (_, i) => { const s = addDays(wk0, (i - 6) * 7), e = addDays(s, 7); const js = list('jobs').filter((j) => j.start && new Date(j.start) >= s && new Date(j.start) < e); return { label: fmt(s, 'd'), full: `Week of ${fmt(s, 'd')}`, done: js.filter((j) => ['Completed', 'Invoiced'].includes(j.status)).length, open: js.filter((j) => !['Completed', 'Invoiced', 'Cancelled'].includes(j.status)).length }; });
    const myTasks = list('tasks').filter((t) => t.status !== 'done' && (!t.assignee || t.assignee === S.member?.id) && t.due && dayDiff(t.due) <= 1).sort(by((t) => t.due)).slice(0, 6);
    const outbox = list('messages').filter((m) => m.status === 'queued' || m.status === 'failed');
    const target = Math.max(1, ...series.slice(0, 11).map((x) => x.income)) ;
    return { thisM, lastSame, series, unpaid, overdue, deals, weighted, wkJobs, today, due, stageData, jobsByWeek, myTasks, outbox, target };
  }, [st.version]);
  const delta = d.lastSame ? (d.thisM - d.lastSame) / d.lastSame : 0;
  const quick = [['wrench', 'Job', () => editJob(), 'jobs'], ['quote', 'Quote', () => newQuote(), 'quotes'], ['receipt', 'Invoice', () => newInvoice(), 'invoices'], ['personPlus', 'Customer', () => editCustomer(), 'customers']].filter((q) => can(q[3], 2));
  const empty = !list('customers').length && !list('jobs').length;
  return <Page title={`${greet()}${first ? ', ' + first : ''}`} subtitle={fmt(new Date(), 'W')} actions={<>{L === 'phone' && <IconBtn icon="bell" label="Alerts" onClick={() => go('alerts')} />}{can('customers', 2) && <IconBtn icon="plus" label="New" onClick={(e) => openMenu(e, newMenu())} />}</>}>
    <button type="button" class="pg-search rise" onClick={(e) => openPalette('', e.currentTarget)}><Icon name="search" size={17} sw={2.2} /><span class="grow ellip">Search customers, jobs, invoices</span>{L !== 'phone' && <span class="kbd">⌘K</span>}</button>
    {empty && <div class="card pad row gap16 rise mb16" style="flex-wrap:wrap"><Ico name="importDoc" c="var(--green)" size="lg" /><div class="grow" style="min-width:220px"><div class="head">Bring your customers across</div><div class="sub muted">Import from Excel or a CSV — names, addresses, last service dates and more.</div></div><Btn kind="filled" icon="importDoc" onClick={() => go('import')}>Import</Btn></div>}
    {L === 'phone' && quick.length > 0 && <div class="hero-actions rise" style="margin:4px 0 16px">{quick.map(([ic, l, f]) => <button class="qa" onClick={f}><Icon name={ic} size={22} />{l}</button>)}</div>}
    {d.outbox.length > 0 && can('customers', 2) && <button class="banner rise" style="--c:var(--blue);width:100%;text-align:left" onClick={() => { go('alerts'); }}><Icon name="send" size={18} /><span class="grow"><b>{d.outbox.length} message{d.outbox.length > 1 ? 's' : ''}</b> ready to send</span><Icon name="chevR" size={16} /></button>}
    <div class="grid g4 stg">
      {can('invoices') && <button class="card stat" onClick={() => go('money')}><div class="sl"><Icon name="arrowUR" size={16} />Received</div><div class="sv"><Ticker value={d.thisM} format={compact} /></div><div class="sd">{d.lastSame > 0 && <span class={`delta ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? '+' : ''}{Math.round(delta * 100)}%</span>}{d.lastSame > 0 ? 'vs last month' : 'This month'}</div></button>}
      {can('invoices') && <button class="card stat" onClick={() => go('invoices')}><div class="sl"><Icon name="hourglass" size={16} />Owed to you</div><div class="sv"><Ticker value={sum(d.unpaid, invBalance)} format={compact} /></div><div class="sd">{d.overdue.length ? <span style="color:var(--red);font-weight:600">{money(sum(d.overdue, invBalance), true)} overdue</span> : 'Nothing overdue'}</div></button>}
      {can('pipeline') && <button class="card stat" onClick={() => go('pipeline')}><div class="sl"><Icon name="columns" size={16} />Pipeline</div><div class="sv"><Ticker value={sum(d.deals, (x) => x.value)} format={compact} /></div><div class="sd">{compact(d.weighted)} expected · {d.deals.length} deals</div></button>}
      {can('jobs') && <button class="card stat" onClick={() => go('schedule')}><div class="sl"><Icon name="wrench" size={16} />Jobs this week</div><div class="sv"><Ticker value={d.wkJobs.length} /></div><div class="sd">{d.wkJobs.filter((j) => ['Completed', 'Invoiced'].includes(j.status)).length} done · {d.wkJobs.filter((j) => j.status === 'Scheduled').length} to go</div></button>}
    </div>
    <div class="grid g3 mt16">
      {can('money') && <div class="card pad span2 rise" style="animation-delay:120ms"><div class="row mb16"><div class="grow"><div class="head">Income & expenses</div><div class="c1 muted">Last 12 months</div></div></div>{d.series.some((x) => x.income || x.expenses) ? <AreaChart data={d.series} series={[{ key: 'income', name: 'Income', c: 'var(--accent)' }, { key: 'expenses', name: 'Expenses', c: 'var(--orange)', dash: true }]} height={L === 'phone' ? 190 : 240} per="month" /> : <div class="chart-empty" style={`height:${L === 'phone' ? 150 : 200}px`}><Icon name="chartLine" size={26} /><span>Income and expenses show here once you invoice your first job.</span></div>}</div>}
      <div class="card rise" style="animation-delay:160ms"><div class="card-h"><h3>Today</h3><div class="more"><button class="link sub" onClick={() => go('schedule')}>Schedule</button></div></div>
        {d.today.length ? d.today.slice(0, 6).map((j) => <Row lead={<div class="agenda-time" style="width:48px">{fmtTime(j.start)}</div>} wrap title={j.title} sub={<>{get('customers', j.customerId)?.name}{get('sites', j.siteId)?.address && <span class="row-addr"><Icon name="pin" size={12} sw={2} /><span>{get('sites', j.siteId).address}</span></span>}</>} detail={<Avatars ids={j.assignees} size={22} />} onClick={() => open('jobs', j.id)} sepIn={76} />) : <div class="empty" style="padding:28px 16px"><Icon name="calendar" size={28} style="color:var(--label3)" /><p>No jobs today</p>{can('jobs', 2) && <Btn size="sm" kind="tinted" icon="plus" onClick={() => editJob()}>Book a job</Btn>}</div>}
      </div>
    </div>
    <div class="grid g3 mt16">
      <div class="card rise" style="animation-delay:200ms"><div class="card-h"><h3>My tasks</h3><div class="more"><button class="link sub" onClick={() => go('tasks')}>All</button></div></div>
        {d.myTasks.length ? <div>{d.myTasks.map((t) => <TaskRow t={t} compact />)}</div> : <div class="lr muted sub">Nothing due. Nice work.</div>}
      </div>
      <div class="card rise" style="animation-delay:240ms"><div class="card-h"><h3>Service due</h3><div class="more"><span class="c1 muted">Overdue & next 30 days</span></div></div>
        {d.due.length ? d.due.slice(0, 6).map((a) => <Row icon={assetType(a.type).icon} ic={dayDiff(a.nextDue) < 0 ? 'var(--red)' : 'var(--orange)'} soft title={get('customers', a.customerId)?.name || 'Customer'} sub={a.type} detail={<DateChip d={a.nextDue} />} onClick={() => open('customers', a.customerId)} />) : <div class="lr muted sub">No services due.</div>}
        {d.due.length > 6 && <button class="lr link sub" onClick={() => push('report', { rk: 'assets', title: 'Home' })}>See all {d.due.length}</button>}
      </div>
      {can('pipeline') ? <div class="card pad rise" style="animation-delay:280ms"><div class="row mb16"><div class="head grow">Pipeline by stage</div><button class="link sub" onClick={() => go('pipeline')}>Open</button></div>{d.stageData.length ? <Donut data={d.stageData} size={132} sw={16} label="Open value" /> : <div class="muted sub">No open deals.</div>}</div>
        : <div class="card pad"><div class="head mb16">Recent activity</div><Timeline limit={6} all /></div>}
    </div>
    <div class="grid g2 mt16">
      {can('jobs') && <div class="card pad rise" style="animation-delay:320ms"><div class="row mb16"><div class="head grow">Jobs per week</div></div><BarChart data={d.jobsByWeek} series={[{ key: 'done', name: 'Done', c: 'var(--green)' }, { key: 'open', name: 'Open', c: 'color-mix(in srgb,var(--accent) var(--open-mix,35%),var(--bg2))' }]} height={180} per="week" /></div>}
      <div class="card pad rise" style="animation-delay:360ms"><div class="row mb16"><div class="head grow">Recent activity</div>{can('settings', 2) && <button class="link sub" onClick={() => { go('preferences'); push('prefAudit'); }}>History</button>}</div><ActivityFeed limit={7} /></div>
    </div>
  </Page>;
}
function ActivityFeed({ limit = 8 }) {
  useStore();
  const ev = events().filter((e) => e.k !== 'update').slice(0, limit);
  if (!ev.length) return <div class="muted sub">Activity from you and your team shows here.</div>;
  return <div class="tl">{ev.map((e, i) => <div class="tl-i" style={`animation-delay:${i * 40}ms`}><span class="tl-dot" style={`--c:${{ create: 'var(--blue)', status: 'var(--green)', email: 'var(--blue)', call: 'var(--green)', payment: 'var(--green)', delete: 'var(--red)', auto: 'var(--purple)', form: 'var(--orange)', note: 'var(--yellow)' }[e.k] || 'var(--gray)'}`}><Icon name={{ create: 'plus', status: 'checkCircle', email: 'mail', call: 'phone', sms: 'message', payment: 'dollar', delete: 'trash', auto: 'auto', form: 'form', note: 'note', file: 'clip' }[e.k] || 'pencil'} size={11} sw={2.4} /></span><button class="tt" style="text-align:left" onClick={() => e.c && e.i && open(e.c, e.c === 'customers' ? e.i : e.i)}>{e.x}</button><div class="tm">{rel(e.t)}{e.u ? ` · ${member(e.u)?.name || ''}` : ''}</div></div>)}</div>;
}

const KIND = { tasks: 'Task', invoices: 'Invoice', documents: 'Document', team: 'Licence or training', customers: 'Service due', jobs: 'Job today', outbox: 'Outbox' };
export function AlertsView() {
  const st = useStore();
  const wide = useLayout() !== 'phone';
  const [seg, setSeg] = useState('alerts');
  const alerts = useMemo(() => computeAlerts(), [st.version]);
  const seen = new Set(S.prefs.seenAlerts || []);
  const outbox = list('messages').filter((m) => m.status === 'queued' || m.status === 'failed').sort(by((m) => m.createdAt, -1));
  const markAll = () => savePrefs({ seenAlerts: [...new Set([...(S.prefs.seenAlerts || []), ...alerts.map((a) => a.id)])].slice(-400) });
  const openA = (a) => { savePrefs({ seenAlerts: [...new Set([...(S.prefs.seenAlerts || []), a.id])].slice(-400) }); if (a.c === 'outbox') return setSeg('outbox'); open(a.c, a.rid); };
  const sendAll = async () => { let ok = 0; for (const m of outbox) if (await sendQueued(withAttach(m), { silent: true })) ok++; toast(`${ok} sent`, { icon: 'send', color: 'var(--accent)' }); };
  return <Page title="Alerts" actions={seg === 'alerts' && alerts.length > 0 && <Btn kind="plain" onClick={markAll}>Mark all read</Btn>}>
    <div class="mb16"><Segmented options={[{ value: 'alerts', label: 'Alerts', count: alerts.filter((a) => !seen.has(a.id)).length || null }, { value: 'outbox', label: 'Outbox', count: outbox.length || null }, { value: 'activity', label: 'Activity' }]} value={seg} onChange={setSeg} /></div>
    <div key={seg} class="fade-in">
      {seg === 'alerts' && wide && alerts.length > 0 && <DataTable label="Alerts" rows={alerts} onRow={openA} cols={[
        { key: 'title', label: 'Alert', w: 'minmax(0,2.2fr)', sort: (a) => String(a.title).toLowerCase(), render: (a) => <><Ico name={a.icon} c={a.color} /><div class="dt-s"><div class="dt-1" style={seen.has(a.id) ? 'font-weight:500' : ''}>{a.title}</div></div>{!seen.has(a.id) && <span class="dot" style="--c:var(--accent);flex:none" />}</> },
        { key: 'sub', label: 'About', w: 'minmax(0,1.6fr)', render: (a) => <span class="ell dim">{a.sub}</span> },
        { key: 'kind', label: 'Type', w: '150px', sort: (a) => KIND[a.c] || '', render: (a) => <span class="dim">{KIND[a.c] || 'Alert'}</span> },
        { key: 'when', label: 'Date', w: '120px', align: 'r', sort: (a) => String(a.when || ''), render: (a) => <span class="tnum dim">{a.when ? fmtDay(a.when) : ''}</span> },
      ]} />}
      {seg === 'alerts' && !(wide && alerts.length > 0) && (alerts.length ? <div class="list">{alerts.map((a) => <Row icon={a.icon} ic={a.color} title={<span style={seen.has(a.id) ? '' : 'font-weight:600'}>{a.title}</span>} sub={a.sub} detail={<>{!seen.has(a.id) && <span class="dot" style="--c:var(--accent)" />}<span class="c1 muted">{fmtDay(a.when)}</span></>} chevron onClick={() => openA(a)} />)}</div> : <Empty icon="bell" title="You’re all caught up" message="Overdue tasks, unpaid invoices, expiring licences and service due dates appear here." />)}
      {seg === 'outbox' && <>
        {outbox.length > 0 && <div class="row mb16"><div class="grow sub muted">{gmailReady() ? 'Sends from your Gmail.' : 'Connect Gmail in Settings → Integrations to send these in one tap. Until then each opens in your mail app.'}</div>{gmailReady() && <Btn kind="filled" icon="send" onClick={sendAll}>Send all</Btn>}</div>}
        {outbox.length ? <div class="list">{outbox.map((m) => <Row icon={m.status === 'failed' ? 'warn' : 'mail'} ic={m.status === 'failed' ? 'var(--red)' : 'var(--blue)'} soft title={m.subject} sub={`${m.to} · ${({ reminder: 'Service reminder', chase: 'Overdue reminder', receipt: 'Receipt', followup: 'Quote follow-up', report: 'Scheduled report' })[m.kind] || 'Email'}${m.error ? ' · ' + m.error : ''}`} detail={<Btn size="sm" kind="tinted" onClick={(e) => { e.stopPropagation(); return sendQueued(withAttach(m)); }}>Send</Btn>} onClick={() => sendQueued(withAttach(m))} swipe={[{ label: 'Discard', icon: 'trash', c: 'var(--red)', onClick: () => save('messages', { id: m.id, status: 'discarded' }, { silent: true }) }]} menu={[{ label: 'Send', icon: 'send', onClick: () => sendQueued(withAttach(m)) }, { label: 'Discard', icon: 'trash', danger: true, onClick: () => save('messages', { id: m.id, status: 'discarded' }, { silent: true }) }]} />)}</div> : <Empty icon="send" title="Outbox is empty" message="Automated reminders, follow-ups and receipts wait here until they’re sent." />}
      </>}
      {seg === 'activity' && <div class="card pad"><ActivityFeed limit={60} /></div>}
    </div>
  </Page>;
}

export function BrowseView() {
  const st = useStore();
  const alerts = useMemo(() => computeAlerts().filter((a) => a.sev >= 2 && !(S.prefs.seenAlerts || []).includes(a.id)).length, [st.version]);
  const colors = { alerts: 'var(--red)', jobs: 'var(--orange)', schedule: 'var(--red)', tasks: 'var(--blue)', forms: 'var(--yellow)', customers: 'var(--blue)', pipeline: 'var(--indigo)', quotes: 'var(--teal)', invoices: 'var(--green)', money: 'var(--green)', documents: 'var(--cyan)', team: 'var(--purple)', reports: 'var(--pink)' };
  return <Page title="Browse">
    <button class="input-wrap search-box mb16" style="width:100%" onClick={() => openPalette()}><Icon name="search" size={17} /><div class="input search row" style="padding-left:34px;color:var(--label2)">Search everything</div></button>
    {NAV_ITEMS.map((g) => { const items = g.items.filter((i) => i.tab !== 'home' && (!i.mod || can(i.mod))); return items.length > 0 && <Section title={g.group}><div class="list">{items.map((i) => <Row icon={i.icon} ic={colors[i.tab]} title={i.label} detail={i.tab === 'alerts' && alerts ? <span class="badge">{alerts}</span> : null} chevron onClick={() => go(i.tab)} />)}</div></Section>; })}
    <Section><div class="list">{can('customers', 2) && <Row icon="importDoc" ic="var(--green)" title="Import from Excel" chevron onClick={() => go('import')} />}<Row icon="gear" ic="var(--gray)" title="Settings" chevron onClick={() => go('preferences')} /></div></Section>
  </Page>;
}
