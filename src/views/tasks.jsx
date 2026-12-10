import { h, Fragment } from 'preact';
import { useState, useMemo, useRef } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can } from '../store.js';
import { registerOpener } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Search, Segmented, Row, Avatar, Pill, Empty, Ico, Section, MenuButton, present, toast, confirmBox, useForm, Check, openMenu, useLayout } from '../ui.jsx';
import { ELink, taskType, BulkBar, PickField, MemberChips, Checklist, Attachments, member, DateChip, DataTable } from './common.jsx';
import { Donut, HBars, Ticker } from '../charts.jsx';
import { fmt, fmtDay, fmtTime, match, dayDiff, by, toLocalInput, addDays, groupBy, isoDay } from '../util.js';
import { exportXLSX } from '../files.js';

const TASK_COLS = [{ label: 'Task', key: 'title', w: 40 }, { label: 'Type', key: 'type' }, { label: 'Source', key: 'source' }, { label: 'Status', get: (t) => (t.status === 'done' ? 'Completed' : 'Open') }, { label: 'Due', get: (t) => fmt(t.due) }, { label: 'Assigned', get: (t) => get('team', t.assignee)?.name }, { label: 'Customer', get: (t) => get('customers', t.customerId)?.name }, { label: 'Completed', get: (t) => fmt(t.completedAt) }];
export function TasksRoot() {
  const st = useStore();
  const [who, setWho] = useState(S.member?.role === 'Owner' ? 'all' : 'mine');
  const [q, setQ] = useState(''), [type, setType] = useState(''), [src, setSrc] = useState(''), [bulk, setBulk] = useState(null), [showDone, setShowDone] = useState(false);
  const tasks = list('tasks');
  const wide = useLayout() !== 'phone';
  const rows = useMemo(() => tasks.filter((t) => (who === 'all' || t.assignee === S.member?.id || (!t.assignee && who === 'mine')) && (!type || t.type === type) && (!src || t.source === src) && match(q, t.title, t.notes, get('customers', t.customerId)?.name)), [st.version, who, q, type, src]);
  const open_ = rows.filter((t) => t.status !== 'done');
  const groups = [
    ['Overdue', open_.filter((t) => t.due && dayDiff(t.due) < 0).sort(by((t) => t.due)), 'var(--red)'],
    ['Today', open_.filter((t) => t.due && dayDiff(t.due) === 0).sort(by((t) => t.due)), 'var(--blue)'],
    ['Upcoming', open_.filter((t) => t.due && dayDiff(t.due) > 0).sort(by((t) => t.due)), 'var(--label2)'],
    ['No date', open_.filter((t) => !t.due), 'var(--label2)'],
  ];
  const done = rows.filter((t) => t.status === 'done').sort(by((t) => t.completedAt || '', -1));
  const wkDone = done.filter((t) => t.completedAt && dayDiff(t.completedAt) > -7).length;
  const typeData = Object.entries(groupBy(open_, (t) => t.type || 'Other')).map(([k, v]) => ({ label: k, v: v.length, c: taskType(k).color })).sort(by((d) => d.v, -1));
  const srcData = Object.entries(groupBy(rows, (t) => t.source || 'Manual')).map(([k, v]) => ({ label: k, v: v.length, c: 'var(--indigo)' })).sort(by((d) => d.v, -1)).slice(0, 6);
  const toggle = (id) => setBulk((b) => { const n = new Set(b); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const actions = <>
    <MenuButton icon="filter" label="Filter" items={() => [{ header: 'Type' }, { label: 'All types', checked: !type, onClick: () => setType('') }, ...(S.settings?.taskTypes || []).map((t) => ({ label: t.name, checked: type === t.name, onClick: () => setType(t.name) })), { sep: true }, { header: 'Source' }, { label: 'All sources', checked: !src, onClick: () => setSrc('') }, ...(S.settings?.taskSources || []).map((s) => ({ label: s, checked: src === s, onClick: () => setSrc(s) })), { sep: true }, { label: bulk ? 'Done selecting' : 'Select', icon: 'checkCircle', onClick: () => setBulk(bulk ? null : new Set()) }, { label: showDone ? 'Hide completed' : 'Show completed', icon: 'eye', onClick: () => setShowDone(!showDone) }, { label: 'Export to Excel', icon: 'download', onClick: () => exportXLSX('Tasks', TASK_COLS, rows) }]} />
    {can('tasks', 2) && <IconBtn icon="plus" label="New task" onClick={() => editTask()} />}
  </>;
  return <Page title="Tasks" actions={actions}>
    <div class="grid g4 stg">
      {[['Overdue', groups[0][1].length, 'var(--red)', 'warn'], ['Today', groups[1][1].length, 'var(--blue)', 'calendar'], ['Upcoming', groups[2][1].length, 'var(--orange)', 'clock'], ['Done this week', wkDone, 'var(--green)', 'checkCircle']].map(([l, n, c, ic]) => <div class="card stat"><div class="sl"><Ico name={ic} c={c} round isz={14} />{l}</div><div class="sv"><Ticker value={n} /></div></div>)}
    </div>
    <div class="grid g2 mt16 hide-phone">
      <div class="card pad"><div class="head mb16">Open by type</div>{typeData.length ? <Donut data={typeData} size={140} sw={18} label="Open tasks" format={(v) => String(Math.round(v))} /> : <div class="muted sub">No open tasks</div>}</div>
      <div class="card pad"><div class="head mb16">Where tasks come from</div>{srcData.length ? <HBars data={srcData} format={(v) => String(v)} /> : <div class="muted sub">No tasks yet</div>}</div>
    </div>
    <div class="toolbar mt24"><Segmented options={[{ value: 'mine', label: 'My tasks' }, { value: 'all', label: 'Everyone' }]} value={who} onChange={setWho} /><Search value={q} onChange={setQ} placeholder="Search tasks" /></div>
    {groups.map(([title, items, c]) => items.length > 0 && <Section title={<span style={`color:${c}`}>{title}</span>} more={<span class="muted c1 tnum">{items.length}</span>}>{wide ? <TaskTable rows={items} bulk={bulk} toggle={toggle} label={title} /> : <div class="list" key={who + type + src}>{items.map((t) => <TaskRow key={t.id} t={t} bulk={bulk} toggle={toggle} />)}</div>}</Section>)}
    {!open_.length && <Empty icon="checkCircle" title="All caught up" message="New tasks from reminders, webforms and jobs land here automatically." action={can('tasks', 2) && <Btn kind="filled" icon="plus" onClick={() => editTask()}>New task</Btn>} />}
    {showDone && done.length > 0 && <Section title="Completed">{wide ? <TaskTable rows={done.slice(0, 50)} bulk={bulk} toggle={toggle} label="Completed" /> : <div class="list">{done.slice(0, 50).map((t) => <TaskRow key={t.id} t={t} bulk={bulk} toggle={toggle} />)}</div>}</Section>}
    <BulkBar count={bulk?.size || 0} active={!!bulk} onClear={() => setBulk(null)} actions={[
      { label: 'Complete', icon: 'check', onClick: () => { [...bulk].forEach((id) => complete(get('tasks', id), true)); setBulk(null); } },
      { label: 'Assign', icon: 'person', onClick: (e) => openMenu(e, list('team').map((m) => ({ label: m.name, onClick: () => { [...bulk].forEach((id) => save('tasks', { id, assignee: m.id })); toast(`Assigned to ${m.name}`); setBulk(null); } }))) },
      { label: 'Due', icon: 'calendar', onClick: (e) => openMenu(e, [['Today', 0], ['Tomorrow', 1], ['Next week', 7]].map(([l, d]) => ({ label: l, onClick: () => { const x = addDays(new Date(), d); x.setHours(9, 0, 0, 0); [...bulk].forEach((id) => save('tasks', { id, due: x.toISOString() })); setBulk(null); } }))) },
      can('tasks', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => { [...bulk].forEach((id) => remove('tasks', id)); toast(`${bulk.size} deleted`, { icon: 'trash', color: 'var(--red)' }); setBulk(null); } },
    ].filter(Boolean)} />
  </Page>;
}
// On a computer each group is a table: the task, who it is for, when, who has it, where it came from.
function TaskDone({ t }) {
  const done = t.status === 'done', ty = taskType(t.type);
  const [leaving, setLeaving] = useState(false);
  const fin = (v, el) => {
    if (!v) { complete(t, false); return; }
    setLeaving(true); el?.closest('.dt-r')?.classList.add('completing');
    setTimeout(() => { complete(t, true); toast('Task completed', { icon: 'checkCircle', undo: () => complete(t, false) }); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 720);
  };
  const ref = useRef();
  return <span class="row" ref={ref} style="flex:none" onClick={(e) => e.stopPropagation()}><Check on={done || leaving} c={ty.color} label={done ? 'Mark incomplete' : 'Complete task'} onChange={(v) => !leaving && fin(v, ref.current)} /></span>;
}
function TaskTable({ rows, bulk, toggle, label }) {
  return <DataTable label={`${label} tasks`} rows={rows} bulk={bulk} toggle={toggle} onRow={(t) => editTask(t.id)}
    menu={(t) => [{ label: t.status === 'done' ? 'Mark incomplete' : 'Complete', icon: 'checkCircle', onClick: () => complete(t, t.status !== 'done') }, { label: 'Edit', icon: 'pencil', onClick: () => editTask(t.id) }, { label: 'Tomorrow', icon: 'calendar', onClick: () => { const d = addDays(new Date(), 1); d.setHours(9, 0, 0, 0); save('tasks', { id: t.id, due: d.toISOString() }); } }, { sep: true }, can('tasks', 2) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => { remove('tasks', t.id); toast('Deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('tasks', t.id) }); } }].filter(Boolean)}
    cols={[
      { key: 'title', label: 'Task', w: 'minmax(0,2.4fr)', sort: (t) => t.title.toLowerCase(), render: (t) => { const ty = taskType(t.type), done = t.status === 'done'; return <>{!bulk && <TaskDone t={t} />}<div class="dt-s"><div class={`dt-1 ${done ? 'done-text' : ''}`} style="font-weight:500">{t.priority === 'high' && !done && <span style="color:var(--red);font-weight:700">!! </span>}{t.title}</div><div class="dt-2 row" style={`gap:4px;color:${ty.color}`}><Icon name={ty.icon} size={12} sw={2.2} />{ty.name}{(t.checklist || []).length > 0 && <span class="dim" style="margin-left:6px">{t.checklist.filter((x) => x.done).length}/{t.checklist.length}</span>}</div></div></>; } },
      { key: 'cust', label: 'Customer', w: 'minmax(0,1.3fr)', sort: (t) => (get('customers', t.customerId)?.name || '~').toLowerCase(), render: (t) => <span class="ell dim">{get('customers', t.customerId)?.name || '—'}</span> },
      { key: 'due', label: 'Due', w: '132px', sort: (t) => t.due || '9999', render: (t) => (t.due ? <span class="row tnum" style="gap:6px"><DateChip d={t.due} overdueRed={t.status !== 'done'} />{fmtTime(t.due) !== '9:00am' && <span class="dim">{fmtTime(t.due)}</span>}</span> : <span class="dim">—</span>) },
      { key: 'src', label: 'From', w: '150px', sort: (t) => t.source || 'Manual', render: (t) => <span class="ell dim">{t.source || 'Manual'}</span> },
      { key: 'who', label: 'Assigned', w: '150px', sort: (t) => member(t.assignee)?.name || '~', render: (t) => { const m = member(t.assignee); return m ? <span class="row" style="gap:8px;min-width:0"><Avatar name={m.name} c={m.color} size={24} /><span class="ell">{m.name.split(' ')[0]}</span></span> : <span class="dim">Unassigned</span>; } },
    ]} />;
}
function complete(t, on) { save('tasks', { id: t.id, status: on ? 'done' : 'open', completedAt: on ? new Date().toISOString() : null, checklist: (t.checklist || []).map((x) => ({ ...x, done: on ? true : x.done })) }); }
export function TaskRow({ t, bulk, toggle, compact }) {
  const ty = taskType(t.type);
  const m = member(t.assignee);
  const done = t.status === 'done';
  // Completing a task: the circle fills, the title strikes through, then the row slides away before it moves to Completed.
  const [leaving, setLeaving] = useState(false);
  const finish = (v) => {
    if (!v) { complete(t, false); return; }
    setLeaving(true);
    setTimeout(() => { complete(t, true); toast('Task completed', { icon: 'checkCircle', undo: () => complete(t, false) }); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 720);
  };
  return <Row sepIn={50} class={leaving ? 'completing' : ''} lead={bulk ? <Check on={bulk.has(t.id)} onChange={() => toggle(t.id)} label="Select" /> : <Check on={done || leaving} c={ty.color} label={done ? 'Mark incomplete' : 'Complete task'} onChange={(v) => !leaving && finish(v)} />}
    title={<span class={done ? 'done-text' : leaving ? 'strike-in' : ''}>{t.priority === 'high' && !done && <span style="color:var(--red);font-weight:700">!! </span>}{t.title}</span>}
    sub={<span class="row meta-row"><span class="row" style={`gap:3px;color:${ty.color}`}><Icon name={ty.icon} size={12} sw={2.2} />{ty.name}</span>{t.due && <DateChip d={t.due} overdueRed={!done} />}{t.due && fmtTime(t.due) !== '9:00am' && <span>{fmtTime(t.due)}</span>}{!compact && t.customerId && <span>{get('customers', t.customerId)?.name}</span>}{(t.checklist || []).length > 0 && <span class="row" style="gap:3px"><Icon name="checkSquare" size={12} sw={2.2} />{t.checklist.filter((x) => x.done).length}/{t.checklist.length}</span>}{!compact && t.source && t.source !== 'Manual' && <span class="faint">{t.source}</span>}</span>}
    detail={m && <Avatar name={m.name} c={m.color} size={24} />} onClick={() => (bulk ? toggle(t.id) : editTask(t.id))}
    swipe={can('tasks', 2) ? [{ label: 'Delete', icon: 'trash', c: 'var(--red)', onClick: () => { remove('tasks', t.id); toast('Deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('tasks', t.id) }); } }, { label: 'Tomorrow', icon: 'calendar', c: 'var(--orange)', onClick: () => { const d = addDays(new Date(), 1); d.setHours(9, 0, 0, 0); save('tasks', { id: t.id, due: d.toISOString() }); } }] : null}
    swipeLeft={!done ? [{ label: 'Done', icon: 'check', c: 'var(--green)', onClick: () => finish(true) }] : null}
    menu={() => [{ label: done ? 'Mark incomplete' : 'Complete', icon: 'checkCircle', onClick: () => finish(!done) }, { label: 'Edit', icon: 'pencil', onClick: () => editTask(t.id) }, { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove('tasks', t.id) }]} />;
}

export const editTask = (id, init) => present(TaskSheet, { id, init });
registerOpener('tasks', (id) => editTask(id));
function TaskSheet({ close, id, init = {} }) {
  useStore();
  const prev = get('tasks', id);
  const tomorrow = (() => { const d = addDays(new Date(), 1); d.setHours(9, 0, 0, 0); return d.toISOString(); })();
  const f = useForm(prev ? { ...prev } : { type: S.settings?.taskTypes?.[0]?.name || 'Call', source: 'Manual', status: 'open', priority: 'normal', due: tomorrow, assignee: S.member?.id || '', checklist: [], ...init });
  const { v, set, err } = f;
  const ed = can('tasks', 2);
  const done = () => { if (!ed) return true; try { const r = save('tasks', v); toast(prev ? 'Task saved' : 'Task added', { icon: 'tasks', color: taskType(r.type).color }); return r; } catch (e) { f.fail(e); } };
  const cur = prev ? get('tasks', id) : null;
  return <Sheet close={close} title={prev ? 'Task' : 'New Task'} done={done} doneLabel={ed ? (prev ? 'Save' : 'Add') : 'Done'} footer={prev && ed && <><Btn kind="danger" icon="trash" onClick={() => { remove('tasks', id); toast('Deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('tasks', id) }); close(); }}>Delete</Btn><div class="grow" /><Btn kind={v.status === 'done' ? 'gray' : 'tinted'} icon="checkCircle" onClick={() => { complete(cur, v.status !== 'done'); close(); }}>{v.status === 'done' ? 'Mark incomplete' : 'Complete'}</Btn></>}>
    <div class="form-grid">
      <Field label="Task" error={err.title} class="span2"><Input value={v.title} onChange={set('title')} autofocus placeholder="What needs doing?" /></Field>
      <Field label="Type" class="span2"><div class="chips">{(S.settings?.taskTypes || []).map((t) => <button class={`chip ${v.type === t.name ? 'on' : ''}`} style={v.type === t.name ? `background:${t.color}` : ''} onClick={() => set('type')(t.name)}><Icon name={t.icon} size={15} />{t.name}</button>)}</div></Field>
      <Field label="Due"><Input type="datetime-local" value={toLocalInput(v.due)} onChange={(x) => set('due')(x ? new Date(x).toISOString() : null)} /></Field>
      <Field label="Priority"><Segmented block options={[{ value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }]} value={v.priority} onChange={set('priority')} /></Field>
      <Field label="Assigned to" class="span2"><MemberChips single value={v.assignee} onChange={set('assignee')} /></Field>
      <Field label="Customer"><PickField c="customers" value={v.customerId} onChange={set('customerId')} placeholder="None" allowNone /></Field>
      <Field label="Job"><PickField c="jobs" value={v.jobId} onChange={set('jobId')} placeholder="None" allowNone filter={(j) => !v.customerId || j.customerId === v.customerId} /></Field>
      <Field label="Source" class="span2" hint="Where this task came from — used in task reporting"><Select value={v.source} onChange={set('source')} options={S.settings?.taskSources || ['Manual']} /></Field>
      <div class="span2"><div class="flabel mb8">Checklist</div><Checklist items={v.checklist || []} onChange={set('checklist')} c={taskType(v.type).color} /></div>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={3} /></Field>
      {prev && <div class="span2"><div class="flabel mb8">Attachments</div><Attachments c="tasks" rec={cur} readOnly={!ed} /></div>}
      {prev && <div class="span2 row wrap" style="gap:6px">{v.customerId && <ELink c="customers" id={v.customerId} />}{v.jobId && <ELink c="jobs" id={v.jobId} />}{v.dealId && <ELink c="deals" id={v.dealId} />}{v.memberId && <ELink c="team" id={v.memberId} />}<span class="c1 muted">Created {fmt(prev.createdAt)}{prev.createdBy ? ` by ${member(prev.createdBy)?.name || ''}` : ''}</span></div>}
    </div>
  </Sheet>;
}
