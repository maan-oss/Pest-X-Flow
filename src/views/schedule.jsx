import { h, Fragment } from 'preact';
import { useState, useMemo, useRef, useEffect } from 'preact/hooks';
import { S, useStore, list, get, save, can } from '../store.js';
import { open } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, Btn, IconBtn, Segmented, Row, Avatar, Empty, MenuButton, toast, useLayout } from '../ui.jsx';
import { JobPill, jobType, Avatars, member } from './common.jsx';
import { fmt, fmtTime, isoDay, addDays, startOfWeek, startOfMonth, sameDay, by, dayDiff, sod } from '../util.js';
import { editJob } from './jobs.jsx';

const H0 = 6, H1 = 20;
// An hour is 56px tall on a phone; on a computer the day stretches so 6am to 8pm fills the window (a multiple of 4, so
// quarter-hour snapping stays on whole pixels).
let ROW = 56;
const rowFor = (wide) => (wide ? Math.max(56, Math.min(112, Math.floor((innerHeight - 176) / (H1 - H0) / 4) * 4)) : 56);
const colorOf = (j, by) => (by === 'tech' ? member(j.assignees?.[0])?.color || 'var(--gray)' : jobType(j.type).color);
// + on the schedule books into the first free hour of the day being looked at (for the person filtered to, if any),
// from 8am, so the new job lands in a gap instead of on top of one
function firstFree(day, who) {
  const d0 = new Date(day); d0.setHours(0, 0, 0, 0); const d1 = new Date(d0.getTime() + 864e5);
  const busy = list('jobs').filter((j) => j.start && !/cancel/i.test(j.status || '') && (!who || (j.assignees || []).includes(who)) && new Date(j.start) >= d0 && new Date(j.start) < d1)
    .map((j) => [new Date(j.start).getTime(), j.end ? new Date(j.end).getTime() : new Date(j.start).getTime() + 2 * 3600e3]).sort((a, b) => a[0] - b[0]);
  let t = new Date(d0).setHours(8, 0, 0, 0); const close = new Date(d0).setHours(17, 0, 0, 0), half = 30 * 60e3;
  for (const [a, b] of busy) if (t < b && t + 3600e3 > a) t = Math.ceil(b / half) * half;
  return new Date(t <= close ? t : new Date(d0).setHours(8, 0, 0, 0));
}
export function ScheduleRoot({ layout }) {
  const st = useStore();
  const L = useLayout();
  const [view, setView] = useState(L === 'phone' ? 'day' : 'week');
  const [day, setDay] = useState(sod(new Date()));
  const [tech, setTech] = useState('');
  const [colorBy, setColorBy] = useState('type');
  useEffect(() => { if (L === 'phone' && view === 'week') setView('day'); }, [L]);
  const jobs = useMemo(() => list('jobs').filter((j) => j.start && j.status !== 'Cancelled' && (!tech || (j.assignees || []).includes(tech))), [st.version, tech]);
  const unscheduled = list('jobs').filter((j) => !j.start && ['Scheduled', 'On hold'].includes(j.status)).length;
  const step = (n) => setDay(view === 'month' ? new Date(day.getFullYear(), day.getMonth() + n, 1) : addDays(day, view === 'week' ? 7 * n : n));
  const title = view === 'month' || (view === 'day' && L === 'phone') ? fmt(day, 'my') : view === 'week' ? `${fmt(startOfWeek(day), 'd')} – ${fmt(addDays(startOfWeek(day), 6), 'dy')}` : fmt(day, 'W');
  const actions = <>
    <MenuButton icon="filter" label="Filter" items={() => [{ header: 'Show' }, { label: 'Everyone', checked: !tech, onClick: () => setTech('') }, ...list('team').filter((m) => m.active !== false).map((m) => ({ label: m.name, checked: tech === m.id, onClick: () => setTech(m.id) })), { sep: true }, { header: 'Colour by' }, { label: 'Job type', checked: colorBy === 'type', onClick: () => setColorBy('type') }, { label: 'Team member', checked: colorBy === 'tech', onClick: () => setColorBy('tech') }]} />
    {can('jobs', 2) && <IconBtn icon="plus" label="New job" onClick={() => editJob(null, { start: firstFree(day, tech).toISOString() })} />}
  </>;
  const viewSeg = <Segmented options={[...(L !== 'phone' ? [{ value: 'week', label: 'Week' }] : []), { value: 'day', label: 'Day' }, { value: 'month', label: 'Month' }]} value={view} onChange={setView} />;
  const stepper = <div class="row nav-step"><IconBtn icon="chevL" label="Previous" onClick={() => step(-1)} /><Btn kind="gray" size="sm" onClick={() => setDay(sod(new Date()))}>Today</Btn><IconBtn icon="chevR" label="Next" onClick={() => step(1)} /></div>;
  const wide = L !== 'phone';
  // On a computer the whole header is one line: where you are on the left, how you look at it and where you go on the right.
  return <Page title={wide ? title : 'Schedule'} subtitle={wide ? 'Schedule' : title} actions={actions} ltExtra={wide && <div class="sch-tools">{stepper}{viewSeg}</div>} class="sch-page">
    {!wide && <div class="toolbar" style="justify-content:space-between">{viewSeg}{stepper}</div>}
    {unscheduled > 0 && <button class="banner" style="--c:var(--blue);width:100%;text-align:left" onClick={() => import('../nav.js').then((n) => n.go('jobs'))}><Icon name="calendar" size={18} /><span class="grow">{unscheduled} job{unscheduled > 1 ? 's' : ''} waiting to be scheduled</span><Icon name="chevR" size={16} /></button>}
    <div key={view} class="fade-in">
      {view === 'week' && <TimeGrid days={Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(day), i))} jobs={jobs} colorBy={colorBy} onDay={(d) => { setDay(d); setView('day'); }} />}
      {view === 'day' && (L === 'phone' ? <Agenda day={day} setDay={setDay} jobs={jobs} colorBy={colorBy} />
        : <div class="sch-day"><TimeGrid days={[day]} jobs={jobs} colorBy={colorBy} /><aside class="sch-side"><Agenda day={day} setDay={setDay} jobs={jobs} colorBy={colorBy} side /></aside></div>)}
      {view === 'month' && <Month day={day} jobs={jobs} colorBy={colorBy} onDay={(d) => { setDay(d); setView('day'); }} />}
    </div>
  </Page>;
}

function TimeGrid({ days, jobs, colorBy, onDay }) {
  const body = useRef();
  const wide = useLayout() !== 'phone';
  const [, setVH] = useState(0);
  useEffect(() => { const f = () => setVH(innerHeight); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  ROW = rowFor(wide);
  const [drag, setDrag] = useState(null);
  const today = new Date();
  useEffect(() => { const el = body.current; if (el) el.scrollTop = Math.max(0, (Math.min(today.getHours(), 16) - H0 - 1) * ROW); }, []);
  const cols = `56px repeat(${days.length},minmax(0,1fr))`;
  const byDay = days.map((d) => jobs.filter((j) => sameDay(j.start, d)).sort(by((j) => j.start)));
  const slotClick = (d, h) => { if (!can('jobs', 2)) return; const x = new Date(d); x.setHours(h, 0, 0, 0); editJob(null, { start: x.toISOString() }); };
  const down = (e, j) => {
    if (!can('jobs', 2) || e.button > 0) return;
    e.stopPropagation();
    const rect = body.current.getBoundingClientRect();
    setDrag({ j, sx: e.clientX, sy: e.clientY, moved: false, dy: 0, dcol: 0, rect, colW: (rect.width - 56) / days.length });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => { if (!drag) return; const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy; if (!drag.moved && Math.hypot(dx, dy) < 5) return; setDrag({ ...drag, moved: true, dy: Math.round(dy / (ROW / 4)) * (ROW / 4), dcol: Math.round(dx / drag.colW) }); };
  const up = () => {
    if (!drag) return; const d = drag; setDrag(null);
    if (!d.moved) return open('jobs', d.j.id);
    const mins = (d.dy / ROW) * 60;
    const s = new Date(d.j.start); s.setDate(s.getDate() + d.dcol); s.setMinutes(s.getMinutes() + mins);
    const len = d.j.end ? new Date(d.j.end) - new Date(d.j.start) : 3600e3;
    save('jobs', { id: d.j.id, start: s.toISOString(), end: new Date(s.getTime() + len).toISOString() }, { note: `Rescheduled ${d.j.number} to ${fmt(s, 'w')} ${fmtTime(s)}` });
    toast(`Moved to ${fmt(s, 'w')} ${fmtTime(s)}`, { icon: 'calendar', color: 'var(--blue)' });
  };
  const nowTop = ((today.getHours() + today.getMinutes() / 60) - H0) * ROW;
  return <div class="cal" style={`--row:${ROW}px`}>
    <div class="cal-head" style={`grid-template-columns:${cols}`}><div />{days.map((d) => <button class={`cal-dh ${sameDay(d, today) ? 'today' : ''}`} onClick={() => onDay?.(d)}>{fmt(d, 'wd')}<b>{d.getDate()}</b></button>)}</div>
    <div class="cal-body" ref={body} style={`grid-template-columns:${cols}`}>
      <div class="cal-hours">{Array.from({ length: H1 - H0 }, (_, i) => <div class="cal-hr">{i === 0 ? '' : new Intl.DateTimeFormat('en-AU', { hour: 'numeric' }).format(new Date(2000, 0, 1, H0 + i)).replace(' ', '')}</div>)}</div>
      {days.map((d, di) => <div class="cal-col" style="position:relative">
        {Array.from({ length: H1 - H0 }, (_, i) => <div class="cal-slot" onClick={() => slotClick(d, H0 + i)} />)}
        {sameDay(d, today) && nowTop > 0 && nowTop < (H1 - H0) * ROW && <div class="now-line" style={`top:${nowTop}px`} />}
        {layoutEvents(byDay[di]).map(({ j, col, cols: n }) => {
          const s = new Date(j.start), e = j.end ? new Date(j.end) : new Date(s.getTime() + 3600e3);
          const top = (s.getHours() + s.getMinutes() / 60 - H0) * ROW, hgt = Math.max(24, ((e - s) / 3600e3) * ROW - 2);
          const isD = drag?.j.id === j.id && drag.moved;
          const c = colorOf(j, colorBy);
          // Two overlaps sit side by side; heavier overlaps cascade (like Calendar) so every title stays readable.
          const casc = n > 2 && days.length > 1, ind = Math.min(col * 14, 70);
          const pos = casc ? `left:${ind + 3}px;width:calc(100% - ${ind + 6}px);z-index:${col + 1};box-shadow:0 0 0 1.5px var(--bg2)` : `left:calc(${(col / n) * 100}% + 3px);width:calc(${100 / n}% - 6px)`;
          return <button class="cal-ev" style={`--c:${c};top:${top + (isD ? drag.dy : 0)}px;height:${hgt}px;${pos};right:auto;${isD ? `transform:translateX(${drag.dcol * drag.colW}px) scale(1.02);box-shadow:var(--shadow-l);z-index:5;opacity:.92;transition:none` : ''};touch-action:none`} onPointerDown={(ev) => down(ev, j)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={(ev) => ev.key === 'Enter' && open('jobs', j.id)}>
            <b>{j.title}</b><span class="ellip" style="display:block;opacity:.85">{fmtTime(j.start)} · {get('customers', j.customerId)?.name}</span>
          </button>;
        })}
      </div>)}
    </div>
  </div>;
}
function layoutEvents(evs) {
  const out = []; let group = [], end = 0;
  const flush = () => { const cols = []; for (const j of group) { const s = +new Date(j.start); let c = cols.findIndex((x) => x <= s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = +new Date(j.end || s + 3600e3); out.push({ j, col: c, cols: 0 }); } const n = Math.max(1, cols.length); out.slice(out.length - group.length).forEach((o) => (o.cols = n)); group = []; };
  for (const j of evs) { const s = +new Date(j.start); if (group.length && s >= end) flush(); group.push(j); end = Math.max(end, +new Date(j.end || s + 3600e3)); }
  if (group.length) flush();
  return out;
}

const suburb = (a) => { if (!a) return ''; const p = a.split(',').map((x) => x.trim()).filter(Boolean); return (p.length > 1 ? p.at(-1) : p[0]).replace(/\s+(QLD|NSW|VIC|SA|WA|TAS|NT|ACT)\b.*$/i, ''); };
function Agenda({ day, setDay, jobs, colorBy }) {
  const wk = startOfWeek(day), today = new Date();
  const items = jobs.filter((j) => sameDay(j.start, day)).sort(by((j) => j.start));
  const [slide, setSlide] = useState('');
  const sw = useRef(null);
  const week = (n) => { setSlide(n > 0 ? 'ws-in-r' : 'ws-in-l'); setDay(addDays(day, 7 * n)); };
  return <>
    <div class="week-strip" onPointerDown={(e) => { sw.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={(e) => { const s0 = sw.current; sw.current = null; if (!s0) return; const dx = e.clientX - s0.x, dy = e.clientY - s0.y; if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.5) week(dx < 0 ? 1 : -1); }} onPointerCancel={() => (sw.current = null)}>
      <div key={isoDay(wk)} class={`ws-row ${slide}`}>{Array.from({ length: 7 }, (_, i) => { const d = addDays(wk, i); const has = jobs.some((j) => sameDay(j.start, d)); return <button type="button" class={`ws-d ${sameDay(d, day) ? 'on' : ''} ${sameDay(d, today) ? 'today' : ''}`} aria-label={fmt(d, 'W')} aria-pressed={sameDay(d, day)} onClick={() => setDay(d)}><span class="ws-w">{fmt(d, 'wd').slice(0, 1)}</span><b>{d.getDate()}</b><i class={has ? 'has' : ''} /></button>; })}</div>
    </div>
    <div class="ag-head"><div>{sameDay(day, today) && <span class="ag-today">Today</span>}<span class="ag-date">{fmt(day, 'W')}</span></div>{items.length > 0 && <span class="ag-n">{items.length} job{items.length > 1 ? 's' : ''}</span>}</div>
    {items.length ? <div class="list ag-list">{items.map((j) => { const site = get('sites', j.siteId), cust = get('customers', j.customerId)?.name || ''; return <button type="button" class="lr ag-row" onClick={() => open('jobs', j.id)}>
        <div class="ag-t"><b>{fmtTime(j.start)}</b>{j.end && <span>{fmtTime(j.end)}</span>}</div>
        <i class="ag-bar" style={`--c:${colorOf(j, colorBy)}`} />
        <div class="ag-m"><div class={`ag-title ${j.status === 'Completed' ? 'done' : ''}`}>{j.title}</div><div class="ag-sub">{cust}</div>{site?.address && <div class="ag-addr"><Icon name="pin" size={13} sw={2} />{site.address}</div>}</div>
        <Avatars ids={j.assignees} size={24} />
      </button>; })}</div>
      : <Empty icon="calendar" title="Nothing scheduled" message="Tap + to book a job for this day." />}
  </>;
}

function Month({ day, jobs, colorBy, onDay }) {
  const m0 = startOfMonth(day), g0 = startOfWeek(m0);
  const L = useLayout(), ph = L === 'phone';
  const last = addDays(startOfMonth(new Date(m0.getFullYear(), m0.getMonth() + 1, 1)), -1);
  const weeks = Math.ceil((dayDiff(last, g0) + 1) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(g0, i));
  return <div class={`cal ${ph ? 'mcal' : ''}`}>
    <div class="month mhead">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div class="cal-dh" style="cursor:default">{ph ? d[0] : d}</div>)}</div>
    <div class="month">{cells.map((d) => { const evs = jobs.filter((j) => sameDay(j.start, d)).sort(by((j) => j.start)); return <button type="button" aria-label={`${fmt(d, 'W')}${evs.length ? `, ${evs.length} job${evs.length > 1 ? 's' : ''}` : ''}`} class={`mday ${d.getMonth() !== m0.getMonth() ? 'out' : ''} ${sameDay(d, new Date()) ? 'today' : ''}`} onClick={() => onDay(d)}>
      <span class="dn">{d.getDate()}</span>
      {ph ? <span class="mdots">{evs.slice(0, 3).map((j) => <i style={`--c:${colorOf(j, colorBy)}`} />)}{evs.length > 3 && <em>+</em>}</span>
        : <>{evs.slice(0, 3).map((j) => <span class="mev" style={`--c:${colorOf(j, colorBy)}`}>{fmtTime(j.start)} {j.title}</span>)}{evs.length > 3 && <span class="c2 muted">+{evs.length - 3} more</span>}</>}
    </button>; })}</div>
  </div>;
}
