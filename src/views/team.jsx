import { h, Fragment } from 'preact';
import { useState, useMemo, useRef } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, MODULES, LEVELS, resolveMember, savePrefs } from '../store.js';
import { open, push, select } from '../nav.js';
import { Icon } from '../icons.jsx';
import { Page, usePanel, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Search, Segmented, Row, Avatar, Pill, Empty, Ico, Section, KV, MenuButton, present, toast, confirmBox, useForm, Toggle, Swatches, Drop, uploadFiles } from '../ui.jsx';
import { JobPill, jobType, Timeline, member } from './common.jsx';
import { BarChart, Ticker } from '../charts.jsx';
import { fmt, fmtDay, fmtTime, match, dayDiff, by, isoDay, uid, sum, startOfWeek, addDays, telHref, round2, startOfMonth, plural } from '../util.js';
import { ROLES } from '../defaults.js';
import { startCall, composeEmail, composeSMS } from '../comms.jsx';
import { editDoc } from './documents.jsx';

const QUALS = ['Pest management technician licence (QLD)', 'Timber pest inspection (AS 4349.3)', 'Fumigation licence', 'First aid HLTAID011', 'CPR HLTAID009', 'White card', 'Working at heights', 'Chemical handling', 'Asbestos awareness', 'Confined spaces', 'Driver licence'];
const qState = (q) => (!q.expiresAt ? ['No expiry', 'var(--gray)'] : dayDiff(q.expiresAt) < 0 ? ['Expired', 'var(--red)'] : dayDiff(q.expiresAt) <= 30 ? [`Expires ${fmtDay(q.expiresAt)}`, 'var(--orange)'] : [`Valid to ${fmt(q.expiresAt, 'dy')}`, 'var(--green)']);
const worst = (m) => { const all = [...(m.quals || []), ...(m.training || [])].filter((q) => q.expiresAt); if (all.some((q) => dayDiff(q.expiresAt) < 0)) return 'var(--red)'; if (all.some((q) => dayDiff(q.expiresAt) <= 30)) return 'var(--orange)'; return null; };

export function TeamRoot({ sel, layout }) {
  const st = useStore();
  const [q, setQ] = useState(''), [seg, setSeg] = useState('active');
  const team = list('team');
  const rows = team.filter((m) => (seg === 'all' || (seg === 'active' ? m.active !== false : m.active === false)) && match(q, m.name, m.role, m.email)).sort(by((m) => (m.role === 'Owner' ? '0' : '1') + m.name));
  const split = layout === 'desktop';
  const selId = sel?.p?.id;
  const wk = startOfWeek(new Date()).toISOString(), wkEnd = addDays(startOfWeek(new Date()), 7).toISOString();
  const load = team.filter((m) => m.active !== false).map((m) => ({ label: m.name.split(' ')[0], full: m.name, v: list('jobs').filter((j) => j.start >= wk && j.start < wkEnd && (j.assignees || []).includes(m.id)).length, c: m.color }));
  const expiring = team.filter((m) => worst(m)).length;
  const listEl = <>
    {!split && <div class="grid g3 stg mb16">
      <div class="card stat"><div class="sl"><Icon name="people" size={16} />Active</div><div class="sv">{team.filter((m) => m.active !== false).length}</div></div>
      <div class="card stat"><div class="sl" style={expiring ? 'color:var(--orange)' : ''}><Icon name="idcard" size={16} />Licences due</div><div class="sv">{expiring}</div></div>
      <div class="card stat hide-phone"><div class="sl"><Icon name="calendar" size={16} />Jobs this week</div><div class="sv">{sum(load, (x) => x.v)}</div></div>
    </div>}
    <div class="toolbar"><Search value={q} onChange={setQ} placeholder="Search team" /></div>
    <div class="mb16"><Segmented options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} value={seg} onChange={setSeg} /></div>
    {rows.length ? <div key={seg} class={`list ${split ? 'plain' : ''}`}>{rows.map((m) => { const w = worst(m); return <Row sel={m.id === selId} avatar={<Avatar m={m} size={36} />} title={m.name} sub={`${m.role}${get('groups', m.groupId) ? ' · ' + get('groups', m.groupId).name : ''}`} detail={w && <span class="dot" style={`--c:${w}`} title="Licence or training needs attention" />} chevron={!split} onClick={() => (split ? select('member', { id: m.id }) : push('member', { id: m.id }))} swipeLeft={m.phone ? [{ label: 'Call', icon: 'phone', c: 'var(--green)', onClick: () => startCall({ to: m.phone, name: m.name }) }] : null} />; })}</div> : <Empty icon="people" title="No team members" />}
    {can('team', 2) && <Section title="Groups & permissions" footer="Groups set what each person can see and change. Owners always have full access.">
      <div class="list">{list('groups').map((g) => <Row icon="shield" ic={g.color} title={g.name} sub={`${plural(team.filter((m) => m.groupId === g.id).length, 'member')} · ${plural(MODULES.filter((x) => (g.perms?.[x.key] || 0) > 0).length, 'area')}`} chevron onClick={() => editGroup(g.id)} />)}<Row icon="plus" ic="var(--accent)" soft title={<span style="color:var(--accent-ink)">New group</span>} onClick={() => editGroup()} /></div>
    </Section>}
    {!split && load.length > 0 && <Section title="Workload this week"><div class="card pad"><BarChart data={load} height={170} /></div></Section>}
  </>;
  const actions = can('team', 3) && S.dbAdmin && <IconBtn icon="personPlus" label="Add team member" onClick={() => editMember()} />;
  if (split) return <div class="split"><div class="split-list"><Page title="Team" actions={actions}>{listEl}</Page></div><div class="split-detail">{selId && get('team', selId) ? <MemberDetail id={selId} embedded key={selId} /> : <TeamOverview load={load} />}</div></div>;
  return <Page title="Team" actions={actions}>{listEl}</Page>;
}
function TeamOverview({ load }) {
  const team = list('team').filter((m) => m.active !== false);
  const alerts = team.flatMap((m) => [...(m.quals || []), ...(m.training || [])].filter((q) => q.expiresAt && dayDiff(q.expiresAt) <= 60).map((q) => ({ m, q }))).sort(by((x) => x.q.expiresAt));
  return <Page title="Overview" noLT>
    <div class="t1 mb16" style="margin-top:8px">Team overview</div>
    <div class="grid g2"><div class="card pad"><div class="head mb16">Jobs this week</div><BarChart data={load} height={190} /></div>
      <div class="card"><div class="card-h"><h3>Expiring soon</h3></div>{alerts.length ? alerts.slice(0, 8).map(({ m, q }) => { const [l, c] = qState(q); return <Row avatar={<Avatar m={m} size={28} />} title={q.name || q.course} sub={m.name} detail={<Pill c={c}>{l}</Pill>} onClick={() => open('team', m.id)} />; }) : <div class="lr muted sub">Everything’s current.</div>}</div></div>
  </Page>;
}

export function MemberDetail({ id, back, backLabel, embedded }) {
  const st = useStore();
  const m = get('team', id);
  const [tab, setTab] = useState('profile'); const panelCls = usePanel(tab);
  if (!m) return <Page title="Team member" back={back} backLabel={backLabel}><Empty icon="person" title="Not found" /></Page>;
  const ed = can('team', 2) && S.dbAdmin;
  const admin = can('team', 3) && S.dbAdmin;
  const g = get('groups', m.groupId);
  const jobs = list('jobs').filter((j) => (j.assignees || []).includes(id)).sort(by((j) => j.start || '', -1));
  const upcoming = jobs.filter((j) => j.start && dayDiff(j.start) >= 0 && j.status === 'Scheduled').sort(by((j) => j.start));
  const m0 = startOfMonth(new Date()).toISOString();
  const hours = round2(sum(list('jobs').flatMap((j) => (j.time || []).filter((t) => t.memberId === id && t.date >= m0)), (t) => t.hours));
  const done30 = jobs.filter((j) => ['Completed', 'Invoiced'].includes(j.status) && j.completedAt && dayDiff(j.completedAt) > -30).length;
  const docs = list('documents').filter((d) => d.memberId === id);
  const isMe = S.member?.id === id;
  const prefs = S.prefs.alertPrefs || { jobs: true, tasks: true, expiry: true, payments: true };
  const addQual = (kind) => present(QualSheet, { m, kind });
  return <Page title={m.name} back={embedded ? null : back} backLabel={backLabel} noLT actions={<>{admin && <Btn kind="plain" onClick={() => editMember(id)}>Edit</Btn>}</>}>
    <div class="hero rise"><Avatar m={m} size={72} /><div class="grow" style="min-width:0"><h1 class="ellip">{m.name}</h1><div class="row wrap mt8" style="gap:6px"><Pill c={m.color} lg>{m.role}</Pill>{g && <Pill lg>{g.name}</Pill>}{m.active === false && <Pill c="var(--red)" lg>Inactive</Pill>}{isMe && <Pill c="var(--blue)" lg>You</Pill>}</div></div></div>
    <div class="hero-actions rise" style="animation-delay:60ms"><button class="qa" disabled={!m.phone} onClick={() => startCall({ to: m.phone, name: m.name })}><Icon name="phone" size={22} />Call</button><button class="qa" disabled={!m.phone} onClick={() => composeSMS({ to: m.phone })}><Icon name="message" size={22} />Message</button><button class="qa" disabled={!m.email} onClick={() => composeEmail({ to: m.email })}><Icon name="mail" size={22} />Email</button><button class="qa" onClick={() => setTab('jobs')}><Icon name="wrench" size={22} />Jobs</button></div>
    <div class="grid g3 mt16 stg"><div class="card stat"><div class="sl">Upcoming</div><div class="sv"><Ticker value={upcoming.length} /></div><div class="sd">Jobs</div></div><div class="card stat"><div class="sl">Completed</div><div class="sv"><Ticker value={done30} /></div><div class="sd">Last 30 days</div></div><div class="card stat"><div class="sl">Hours</div><div class="sv"><Ticker value={hours} format={(v) => v.toFixed(1)} /></div><div class="sd">This month</div></div></div>
    <div class="seg-scroll mt16"><Segmented options={[{ value: 'profile', label: 'Profile' }, { value: 'quals', label: 'Licences & training' }, { value: 'jobs', label: 'Jobs' }, { value: 'docs', label: 'Documents' }, { value: 'alerts', label: 'Alerts' }, { value: 'notes', label: 'Notes' }]} value={tab} onChange={setTab} /></div>
    <div key={tab} class={panelCls}>
      {tab === 'profile' && <>
        <Section title="Details"><div class="card pad"><KV rows={[['Email', m.email], ['Phone', m.phone && <a href={telHref(m.phone)}>{m.phone}</a>], ['Started', fmt(m.startedAt)], ['Hourly cost', can('money') && m.hourlyCost ? `$${m.hourlyCost}/hr` : null], ['Sign-in', m.email ? (S.mode === 'cloud' ? 'Signs in with this email in Claude' : 'Matched by email when shared') : 'Add an email to give access']]} /></div></Section>
        <Section title="Access" footer={m.role === 'Owner' ? 'Owners have full access to everything.' : 'Change access by moving them to another group, or override single areas.'}>
          <div class="list">{MODULES.map((x) => { const lv = m.role === 'Owner' ? 3 : (m.perms?.[x.key] ?? g?.perms?.[x.key] ?? 0); const over = m.perms?.[x.key] != null; return <div class="lr"><div class="grow">{x.label}{over && <span class="c1" style="color:var(--orange)"> · custom</span>}</div>{admin && m.role !== 'Owner' ? <Select size="sm" value={lv} onChange={(n) => save('team', { id, perms: { ...(m.perms || {}), [x.key]: n } })} label={`${x.label} access`} options={LEVELS.map((l, k) => ({ value: k, label: l }))} /> : <Pill c={['var(--gray)', 'var(--blue)', 'var(--orange)', 'var(--green)'][lv]}>{LEVELS[lv]}</Pill>}</div>; })}</div>
          {admin && m.perms && Object.keys(m.perms).length > 0 && <Btn kind="plain" class="mt8" onClick={() => save('team', { id, perms: {} })}>Reset to group defaults</Btn>}
        </Section>
      </>}
      {tab === 'quals' && <>
        <Section title="Licences & qualifications" more={ed && <button class="link" onClick={() => addQual('quals')}>Add</button>}>{(m.quals || []).length ? <div class="list">{m.quals.map((q) => { const [l, c] = qState(q); return <Row icon="idcard" ic={c} soft title={q.name} sub={[q.number && `No. ${q.number}`, q.issuedAt && `Issued ${fmt(q.issuedAt)}`].filter(Boolean).join(' · ')} detail={<Pill c={c}>{l}</Pill>} onClick={() => ed && present(QualSheet, { m, kind: 'quals', q })} />; })}</div> : <div class="card pad muted sub">No licences recorded.</div>}</Section>
        <Section title="Training records" more={ed && <button class="link" onClick={() => addQual('training')}>Add</button>}>{(m.training || []).length ? <div class="list">{m.training.map((q) => { const [l, c] = qState(q); return <Row icon="grad" ic="var(--indigo)" soft title={q.course} sub={[q.provider, q.completedAt && `Completed ${fmt(q.completedAt)}`].filter(Boolean).join(' · ')} detail={q.expiresAt && <Pill c={c}>{l}</Pill>} onClick={() => ed && present(QualSheet, { m, kind: 'training', q })} />; })}</div> : <div class="card pad muted sub">No training recorded.</div>}</Section>
      </>}
      {tab === 'jobs' && <><Section title="Upcoming">{upcoming.length ? <div class="list">{upcoming.slice(0, 15).map((j) => <Row icon={jobType(j.type).icon} ic={jobType(j.type).color} title={j.title} sub={`${fmtDay(j.start)} ${fmtTime(j.start)} · ${get('customers', j.customerId)?.name || ''}`} detail={<JobPill s={j.status} />} chevron onClick={() => open('jobs', j.id)} />)}</div> : <div class="card pad muted sub">No upcoming jobs.</div>}</Section>
        <Section title="Recent">{jobs.filter((j) => !upcoming.includes(j)).slice(0, 20).map((j) => <Row icon={jobType(j.type).icon} ic={jobType(j.type).color} title={j.title} sub={`${fmt(j.start || j.createdAt)} · ${j.number}`} detail={<JobPill s={j.status} />} chevron onClick={() => open('jobs', j.id)} />)}</Section></>}
      {tab === 'docs' && <Section title="Documents">{docs.length > 0 && <div class="list mb16">{docs.map((d) => <Row icon="doc" ic="var(--teal)" soft title={d.name} sub={d.expiresAt ? `Expires ${fmt(d.expiresAt)}` : ''} chevron onClick={() => editDoc(d.id)} />)}</div>}{can('documents', 2) && <Drop label="Upload licence copies, certificates or contracts" onFiles={async (fl) => { const up = await uploadFiles(fl); for (const f of up) save('documents', { name: `${m.name} — ${f.name.replace(/\.[^.]+$/, '')}`, file: f, memberId: id, folderId: 'fd-lic', history: [{ at: new Date().toISOString(), by: S.member?.id, action: 'Uploaded' }] }); if (up.length) toast('Uploaded'); }} />}</Section>}
      {tab === 'alerts' && (isMe ? <Section title="My app alerts" footer="Each person sets their own.">
        <div class="list">{[['jobs', 'Jobs assigned and starting today'], ['tasks', 'Tasks due and overdue'], ['expiry', 'Licence, training and document expiry'], ['payments', 'Overdue invoices and payments']].map(([k, l]) => <div class="fr"><label class="grow">{l}</label><Toggle on={prefs[k] !== false} onChange={(v) => savePrefs({ alertPrefs: { ...prefs, [k]: v } })} label={l} /></div>)}</div>
      </Section> : <Section title="App alerts"><div class="card pad muted sub">{m.name.split(' ')[0]} chooses their own alerts when they sign in. They’re alerted about jobs assigned to them, their tasks and their licence expiry dates.</div></Section>)}
      {tab === 'notes' && <Section title="Private notes">{can('team', 2) && S.dbAdmin ? <div class="card pad"><TextArea rows={6} value={m.notes || ''} placeholder="Reviews, reminders, toolbox talks…" onChange={(x) => save('team', { id, notes: x }, { silent: true, debounce: 800 })} label="Private notes" /></div> : <div class="card pad muted sub">Only managers can see notes.</div>}<div class="card pad mt16"><Timeline ids={[id]} empty="No changes recorded." /></div></Section>}
    </div>
  </Page>;
}
function QualSheet({ close, m, kind, q }) {
  const [v, setV] = useState(q ? { ...q } : { id: uid(), name: '', course: '', number: '', provider: '', issuedAt: null, completedAt: null, expiresAt: null });
  const d = (k) => (v[k] ? isoDay(v[k]) : '');
  const setD = (k) => (x) => setV({ ...v, [k]: x ? new Date(x + 'T09:00').toISOString() : null });
  const arr = m[kind] || [];
  const done = () => { if (!(kind === 'quals' ? v.name : v.course)?.trim()) return false; const next = q ? arr.map((x) => (x.id === q.id ? { ...v, alerted: v.expiresAt === q.expiresAt ? q.alerted : null } : x)) : [...arr, v]; save('team', { id: m.id, [kind]: next }, { note: `${q ? 'Updated' : 'Added'} ${kind === 'quals' ? 'licence' : 'training'} for ${m.name}` }); toast('Saved', { icon: kind === 'quals' ? 'idcard' : 'grad' }); };
  return <Sheet close={close} title={kind === 'quals' ? 'Licence or qualification' : 'Training record'} done={done} doneLabel="Save" size="sm" footer={q && <Btn kind="danger" icon="trash" onClick={() => { save('team', { id: m.id, [kind]: arr.filter((x) => x.id !== q.id) }); close(); }}>Delete</Btn>}>
    <div class="col gap12">{kind === 'quals' ? <><Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} autofocus suggest={QUALS} placeholder="e.g. Pest management technician licence" /></Field><Field label="Number"><Input value={v.number} onChange={(x) => setV({ ...v, number: x })} /></Field><Field label="Issued"><Input type="date" value={d('issuedAt')} onChange={setD('issuedAt')} /></Field></>
      : <><Field label="Course"><Input value={v.course} onChange={(x) => setV({ ...v, course: x })} autofocus /></Field><Field label="Provider"><Input value={v.provider} onChange={(x) => setV({ ...v, provider: x })} /></Field><Field label="Completed"><Input type="date" value={d('completedAt')} onChange={setD('completedAt')} /></Field></>}
      <Field label="Expires" hint="Leave empty if it doesn’t expire. You’ll be alerted 30 days before."><Input type="date" value={d('expiresAt')} onChange={setD('expiresAt')} /></Field></div>
  </Sheet>;
}
export const editMember = (id) => present(MemberSheet, { id });
// a profile photo is cropped to a centred square and scaled to 400px, so it is small and never stretched
async function squareImage(file) {
  try {
    const bmp = await createImageBitmap(file), s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas'); c.width = c.height = Math.min(400, s);
    c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)); return new File([blob], 'profile.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}
function MemberSheet({ close, id }) {
  const prev = get('team', id);
  const photoIn = useRef();
  const f = useForm(prev ? { ...prev } : { role: 'Technician', groupId: 'g-field', color: 'var(--blue)', active: true, quals: [], training: [], startedAt: new Date().toISOString() });
  const { v, set, err } = f;
  const done = () => { try { if (v.role === 'Owner' && prev?.role !== 'Owner' && !S.isOwner && S.member?.role !== 'Owner') throw new Error('Only an owner can add another owner'); const r = save('team', v); resolveMember(); toast(prev ? 'Saved' : `${r.name} added`, { icon: 'personPlus' }); return r; } catch (e) { f.fail(e); } };
  return <Sheet close={close} title={prev ? 'Edit Team Member' : 'New Team Member'} done={done} doneLabel="Save" footer={prev && prev.role !== 'Owner' && <Btn kind="danger" icon="trash" onClick={async () => { if (await confirmBox({ title: `Remove ${prev.name}?`, message: 'They lose access. Their history stays.', ok: 'Remove', destructive: true })) { save('team', { id, active: false }); close(); } }}>Deactivate</Btn>}>
    <div class="mem-head"><button type="button" class="mem-av" aria-label={v.photo ? 'Change photo' : 'Add photo'} onClick={() => photoIn.current.click()}><Avatar name={v.name} c={v.color} photo={v.photo} size={84} /><span class="mem-cam"><Icon name="camera" size={14} sw={2.3} /></span></button>
      <div class="mem-acts"><button type="button" class="link" onClick={() => photoIn.current.click()}>{v.photo ? 'Change photo' : 'Add photo'}</button>{v.photo && <button type="button" class="link" style="color:var(--red)" onClick={() => set('photo')(null)}>Remove</button>}</div>
      <input ref={photoIn} type="file" accept="image/*" hidden onChange={async (e) => { const fl = e.currentTarget.files; e.currentTarget.value = ''; if (!fl?.length) return; const [r] = await uploadFiles([await squareImage(fl[0])]); if (r) set('photo')(r); }} /></div>
    <div class="form-grid">
      <Field label="Name" error={err.name} class="span2"><Input value={v.name} onChange={set('name')} autofocus={!prev} /></Field>
      <Field label="Email" error={err.email} hint="They’ll sign in with this email"><Input type="email" value={v.email} onChange={set('email')} /></Field>
      <Field label="Phone"><Input type="tel" value={v.phone} onChange={set('phone')} /></Field>
      <Field label="Role"><Select value={v.role} onChange={set('role')} options={ROLES} /></Field>
      <Field label="Group"><Select value={v.groupId} onChange={set('groupId')} options={list('groups').map((g) => ({ value: g.id, label: g.name }))} placeholder="No group" /></Field>
      <Field label="Hourly cost" hint="For job profit"><Input type="number" min="0" value={v.hourlyCost} onChange={set('hourlyCost')} /></Field>
      <Field label="Start date"><Input type="date" value={v.startedAt ? isoDay(v.startedAt) : ''} onChange={(x) => set('startedAt')(x ? new Date(x).toISOString() : null)} /></Field>
      <Field label="Colour" class="span2"><Swatches value={v.color} onChange={set('color')} /></Field>
      <div class="span2 row" style="justify-content:space-between"><span class="sub">Active</span><Toggle on={v.active !== false} onChange={set('active')} label="Active" /></div>
    </div>
    {!prev && S.mode === 'cloud' && <div class="banner mt16" style="--c:var(--blue)"><Icon name="info" size={18} />After saving, share PestX Flow with their email from the Share button in Claude so they can sign in.</div>}
  </Sheet>;
}
export const editGroup = (id) => present(GroupSheet, { id });
function GroupSheet({ close, id }) {
  const prev = get('groups', id);
  const [v, setV] = useState(prev ? { ...prev, perms: { ...prev.perms } } : { name: '', color: 'var(--blue)', perms: Object.fromEntries(MODULES.map((x) => [x.key, 1])) });
  const ed = can('team', 3) && S.dbAdmin;
  return <Sheet close={close} title={prev ? prev.name : 'New Group'} done={() => { if (!ed) return true; if (!v.name.trim()) return false; save('groups', v); toast('Permissions saved', { icon: 'shield' }); }} doneLabel={ed ? 'Save' : 'Done'} footer={prev && ed && <Btn kind="danger" icon="trash" onClick={() => { if (list('team').some((m) => m.groupId === id)) return toast('Move its members first', { icon: 'warn', color: 'var(--orange)' }); remove('groups', id); close(); }}>Delete group</Btn>}>
    <div class="col gap16"><Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} disabled={!ed} /></Field><Field label="Colour"><Swatches value={v.color} onChange={(x) => setV({ ...v, color: x })} /></Field>
      <div><div class="flabel mb8">Permissions</div><div class="list">{MODULES.map((x) => <div class="lr" style="flex-wrap:wrap"><div class="grow" style="min-width:150px">{x.label}</div><Segmented options={LEVELS.map((l, i) => ({ value: i, label: l === 'No access' ? 'None' : l }))} value={v.perms[x.key] ?? 0} onChange={(n) => ed && setV({ ...v, perms: { ...v.perms, [x.key]: n } })} /></div>)}</div></div></div>
  </Sheet>;
}
