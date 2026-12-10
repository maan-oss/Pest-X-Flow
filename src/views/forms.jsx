import { h, Fragment } from 'preact';
import { useState, useRef, useEffect, useMemo } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, logEvent } from '../store.js';
import { open, push, registerOpener } from '../nav.js';
import { Icon, ICON_CHOICES } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Segmented, Row, Pill, Empty, Ico, Section, MenuButton, present, toast, toastError, confirmBox, Toggle, Drop, uploadFiles, FileThumb, Swatches, IconGrid, openMenu } from '../ui.jsx';
import { PickField, ELink, member } from './common.jsx';
import { HBars, Ticker } from '../charts.jsx';
import { fmt, fmtDay, by, uid, isoDay, dayDiff } from '../util.js';
import { formPdf, saveFile } from '../files.js';
import { composeEmail } from '../comms.jsx';

const FIELD_TYPES = [{ type: 'text', label: 'Short text', icon: 'textformat' }, { type: 'textarea', label: 'Paragraph', icon: 'note' }, { type: 'number', label: 'Number', icon: 'number' }, { type: 'date', label: 'Date', icon: 'calendar' }, { type: 'checkbox', label: 'Tick box', icon: 'checkSquare' }, { type: 'passfail', label: 'Pass / fail', icon: 'shield' }, { type: 'select', label: 'Choice', icon: 'chevUD' }, { type: 'photo', label: 'Photos', icon: 'camera' }, { type: 'signature', label: 'Signature', icon: 'signature' }, { type: 'heading', label: 'Section heading', icon: 'heading' }];

export function FormsRoot() {
  const st = useStore();
  const tpls = list('formTemplates').sort(by((t) => t.name));
  const subs = list('submissions').sort(by((s) => s.submittedAt || s.createdAt, -1));
  const month = subs.filter((s) => dayDiff(s.submittedAt || s.createdAt) > -30);
  const fails = subs.filter((s) => { const t = get('formTemplates', s.templateId); return t?.fields.some((f) => f.type === 'passfail' && s.values?.[f.id] === 'fail'); });
  return <Page title="Forms" actions={can('forms', 3) && <IconBtn icon="plus" label="New form" onClick={() => newTemplate()} />}>
    <div class="grid g3 stg">
      <div class="card stat"><div class="sl"><Icon name="form" size={16} />Completed</div><div class="sv"><Ticker value={month.length} /></div><div class="sd">Last 30 days</div></div>
      <div class="card stat"><div class="sl" style="color:var(--red)"><Icon name="warn" size={16} />With a fail</div><div class="sv"><Ticker value={fails.length} /></div><div class="sd">{subs.length ? Math.round((fails.length / subs.length) * 100) : 0}% of all records</div></div>
      <div class="card stat hide-phone"><div class="sl"><Icon name="stack" size={16} />Form templates</div><div class="sv">{tpls.length}</div></div>
    </div>
    <Section title="Templates" more={can('forms', 3) && <button class="link" onClick={() => newTemplate()}>New template</button>}>
      <div class="grid g-auto stg">{tpls.map((t) => { const n = subs.filter((s) => s.templateId === t.id).length; return <div class="card pad col gap12" style="justify-content:space-between">
        <div class="row gap12"><Ico name={t.icon || 'form'} c={t.color} size="lg" /><div class="grow" style="min-width:0"><div class="head clamp2" style="font-size:16px">{t.name}</div><div class="c1 muted">{t.category || 'Form'} · {t.fields.filter((f) => f.type !== 'heading').length} fields · {n} completed</div></div></div>
        <div class="row">{can('forms', 2) && <Btn kind="filled" size="sm" icon="pencil" onClick={() => fillForm(t.id)}>Fill in</Btn>}{can('forms', 3) && <Btn kind="gray" size="sm" onClick={() => push('formBuilder', { id: t.id, title: 'Forms' })}>Edit</Btn>}</div>
      </div>; })}</div>
    </Section>
    <Section title="By template"><div class="card pad"><HBars data={tpls.map((t) => ({ label: t.name, v: subs.filter((s) => s.templateId === t.id).length, c: t.color }))} format={(v) => String(v)} /></div></Section>
    <Section title="Recent records">{subs.length ? <div class="list">{subs.slice(0, 40).map((s) => { const t = get('formTemplates', s.templateId); const fail = t?.fields.some((f) => f.type === 'passfail' && s.values?.[f.id] === 'fail'); return <Row icon={t?.icon || 'form'} ic={t?.color} soft title={t?.name || 'Form'} sub={[get('customers', s.customerId)?.name, get('jobs', s.jobId)?.number, member(s.submittedBy)?.name, fmtDay(s.submittedAt || s.createdAt)].filter(Boolean).join(' · ')} detail={fail ? <Pill c="var(--red)">Fail</Pill> : <Pill c="var(--green)">Pass</Pill>} chevron onClick={() => viewSubmission(s.id)}
      swipe={[{ label: 'Email', icon: 'mail', c: 'var(--blue)', onClick: () => emailSub(s) }, { label: 'Print', icon: 'printer', c: 'var(--gray)', onClick: () => printSub(s) }]} />; })}</div> : <Empty icon="form" title="No records yet" message="Fill in a form on site — it attaches to the job and customer." />}</Section>
  </Page>;
}
async function newTemplate() { const t = save('formTemplates', { name: 'Untitled form', icon: 'form', color: 'var(--blue)', category: 'General', fields: [{ id: uid('f'), type: 'text', label: 'Question', required: false }] }); push('formBuilder', { id: t.id, title: 'Forms' }); }
async function printSub(s) { try { await saveFile(`${get('formTemplates', s.templateId)?.name || 'Form'} ${isoDay(s.submittedAt || s.createdAt)}.pdf`, await formPdf(s)); } catch (e) { toastError(e); } }
function emailSub(s) { const t = get('formTemplates', s.templateId); composeEmail({ customerId: s.customerId, rc: 'submissions', rid: s.id, subject: `${t?.name || 'Form'} — ${fmt(s.submittedAt || s.createdAt)}`, body: `Hi,\n\nPlease find the ${t?.name || 'form'} record attached.\n\n${S.settings?.business?.name || ''}`, attachments: [{ filename: `${t?.name || 'Form'}.pdf`, make: () => formPdf(get('submissions', s.id)) }] }); }

export function FormBuilder({ id, back, backLabel }) {
  useStore();
  const t = get('formTemplates', id);
  const [prev, setPrev] = useState(false);
  if (!t) return <Page title="Form" back={back} backLabel={backLabel}><Empty icon="form" title="Form not found" /></Page>;
  const upd = (patch) => save('formTemplates', { id, ...patch }, { silent: true, debounce: 700 });
  const setF = (i, patch) => upd({ fields: t.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const mv = (i, d) => { const a = [...t.fields]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); upd({ fields: a }); };
  const add = (e) => openMenu(e, FIELD_TYPES.map((ft) => ({ label: ft.label, icon: ft.icon, onClick: () => upd({ fields: [...t.fields, { id: uid('f'), type: ft.type, label: ft.label, required: false, options: ft.type === 'select' ? ['Option 1', 'Option 2'] : undefined }] }) })));
  return <Page title={t.name} back={back} backLabel={backLabel} noLT actions={<><Segmented options={[{ value: false, label: 'Build' }, { value: true, label: 'Preview' }]} value={prev} onChange={setPrev} /><MenuButton items={() => [{ label: 'Duplicate', icon: 'copy', onClick: () => { const c = save('formTemplates', { ...t, id: undefined, name: t.name + ' copy', fields: t.fields.map((f) => ({ ...f })) }); push('formBuilder', { id: c.id }); } }, { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: 'Delete this form?', message: 'Completed records are kept.', ok: 'Delete', destructive: true })) { remove('formTemplates', id); back?.(); } } }]} /></>}>
    <div class="row gap16 rise" style="margin-top:8px"><button onClick={(e) => openMenu(e, ICON_CHOICES.slice(0, 30).map((n) => ({ label: n, icon: n, onClick: () => upd({ icon: n }) })))} aria-label="Change icon"><Ico name={t.icon || 'form'} c={t.color} size="xl" /></button>
      <div class="grow col gap8"><input class="input t2" style="height:46px;font-weight:700" value={t.name} maxLength={120} onInput={(e) => upd({ name: e.currentTarget.value })} aria-label="Form name" /><div class="row wrap"><Input value={t.category} onChange={(x) => upd({ category: x })} placeholder="Category" class="" /><Swatches value={t.color} onChange={(x) => upd({ color: x })} /></div></div></div>
    {prev ? <div class="card pad mt24 fade-in" style="max-width:640px"><FormFields tpl={t} values={{}} onChange={() => {}} /></div> : <div class="col gap12 mt24 fade-in">
      {t.fields.map((f, i) => { const ft = FIELD_TYPES.find((x) => x.type === f.type); return <div class="card pad row gap12 rise" style={`align-items:flex-start;animation-delay:${i * 25}ms`}>
        <Ico name={ft?.icon || 'form'} c={f.type === 'heading' ? 'var(--gray)' : t.color} soft />
        <div class="grow col gap8" style="min-width:0">
          <input class="input" value={f.label} maxLength={200} style={f.type === 'heading' ? 'font-weight:700' : ''} onInput={(e) => setF(i, { label: e.currentTarget.value })} aria-label="Field label" />
          {f.type === 'select' && <Input value={(f.options || []).join(', ')} onChange={(x) => setF(i, { options: x.split(',').map((o) => o.trim()).filter(Boolean) })} placeholder="Options, separated by commas" />}
          <div class="row c1 muted">{ft?.label}{f.type !== 'heading' && <><span class="grow" /><span>Required</span><Toggle on={f.required} onChange={(x) => setF(i, { required: x })} label="Required" /></>}</div>
        </div>
        <div class="col"><IconBtn icon="chevU" size={16} label="Move up" disabled={i === 0} onClick={() => mv(i, -1)} /><IconBtn icon="chevD" size={16} label="Move down" disabled={i === t.fields.length - 1} onClick={() => mv(i, 1)} /><IconBtn icon="trash" size={16} label="Delete field" style="color:var(--red)" onClick={() => upd({ fields: t.fields.filter((_, j) => j !== i) })} /></div>
      </div>; })}
      <Btn kind="tinted" icon="plus" onClick={add}>Add field</Btn>
    </div>}
  </Page>;
}

export function Signature({ value, onChange }) {
  const ref = useRef(), drawing = useRef(false), dirty = useRef(false);
  useEffect(() => { const c = ref.current; const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2; const x = c.getContext('2d'); x.scale(2, 2); x.lineWidth = 2.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--label').trim() || '#000'; if (value) { const im = new Image(); im.onload = () => x.drawImage(im, 0, 0, r.width, r.height); im.src = value; } }, []);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e) => { drawing.current = true; ref.current.setPointerCapture(e.pointerId); const x = ref.current.getContext('2d'); x.beginPath(); x.moveTo(...pos(e)); };
  const move = (e) => { if (!drawing.current) return; const x = ref.current.getContext('2d'); x.lineTo(...pos(e)); x.stroke(); dirty.current = true; };
  const up = () => { if (!drawing.current) return; drawing.current = false; if (dirty.current) { const c = ref.current; const o = document.createElement('canvas'); o.width = 600; o.height = 200; const ox = o.getContext('2d'); ox.drawImage(c, 0, 0, 600, 200); const d = ox.getImageData(0, 0, 600, 200); for (let i = 0; i < d.data.length; i += 4) { if (d.data[i + 3] > 0) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 20; } } ox.putImageData(d, 0, 0); onChange(o.toDataURL('image/png')); } };
  return <div><canvas ref={ref} class="sig" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Signature pad" /><div class="row mt8"><span class="c1 muted grow">Sign with your finger or mouse</span><Btn size="sm" kind="plain" onClick={() => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>Clear</Btn></div></div>;
}
export function FormFields({ tpl, values, onChange, errors = {}, readOnly }) {
  const set = (id) => (v) => onChange({ ...values, [id]: v });
  return <div class="col gap16">{tpl.fields.map((f) => {
    const v = values[f.id];
    if (f.type === 'heading') return <div class="t3" style="margin-top:8px">{f.label}</div>;
    const label = <>{f.label}{f.required && <span style="color:var(--red)"> *</span>}</>;
    const ctl = f.type === 'text' ? <Input value={v} onChange={set(f.id)} disabled={readOnly} error={!!errors[f.id]} />
      : f.type === 'textarea' ? <TextArea value={v} onChange={set(f.id)} rows={3} disabled={readOnly} error={!!errors[f.id]} />
      : f.type === 'number' ? <Input type="number" value={v} onChange={set(f.id)} inputmode="decimal" disabled={readOnly} error={!!errors[f.id]} />
      : f.type === 'date' ? <Input type="date" value={v || ''} onChange={set(f.id)} disabled={readOnly} error={!!errors[f.id]} />
      : f.type === 'checkbox' ? <div class="row"><Toggle on={!!v} onChange={set(f.id)} label={f.label} disabled={readOnly} /><span class="sub muted">{v ? 'Yes' : 'No'}</span></div>
      : f.type === 'passfail' ? <Segmented block options={[{ value: 'pass', label: 'Pass', icon: 'checkCircle' }, { value: 'fail', label: 'Fail', icon: 'xCircle' }, { value: 'na', label: 'N/A' }]} value={v} onChange={readOnly ? () => {} : set(f.id)} />
      : f.type === 'select' ? <Select value={v} onChange={set(f.id)} options={f.options || []} placeholder="Choose" disabled={readOnly} />
      : f.type === 'photo' ? <div class="col gap8">{(v || []).length > 0 && <div class="thumbs">{v.map((p, i) => <FileThumb f={p} onRemove={readOnly ? null : () => set(f.id)(v.filter((_, j) => j !== i))} />)}</div>}{!readOnly && <Drop icon="camera" label="Add photos" accept="image/*" onFiles={async (fl) => { const up = await uploadFiles(fl); set(f.id)([...(v || []), ...up]); }} />}</div>
      : f.type === 'signature' ? (readOnly ? (v ? <img src={v} alt="Signature" style="max-width:280px;background:#fff;border-radius:10px" /> : <span class="muted">Not signed</span>) : <Signature value={v} onChange={set(f.id)} />) : null;
    return <Field label={label} error={errors[f.id]}>{ctl}</Field>;
  })}</div>;
}
export const fillForm = (templateId, ctx = {}) => present(FillSheet, { templateId, ctx });
function FillSheet({ close, templateId, ctx }) {
  useStore();
  const [tid, setTid] = useState(templateId || '');
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [cust, setCust] = useState(ctx.customerId || get('jobs', ctx.jobId)?.customerId || '');
  const tpl = get('formTemplates', tid);
  const done = () => {
    if (!tpl) return false;
    const e = {};
    for (const f of tpl.fields) if (f.required && f.type !== 'heading') { const v = values[f.id]; if (v == null || v === '' || (Array.isArray(v) && !v.length) || (f.type === 'checkbox' && !v)) e[f.id] = 'Required'; }
    setErrors(e);
    if (Object.keys(e).length) { toast(`${Object.keys(e).length} required field${Object.keys(e).length > 1 ? 's' : ''} left`, { icon: 'warn', color: 'var(--orange)' }); return false; }
    const s = save('submissions', { templateId: tid, jobId: ctx.jobId || null, customerId: cust || null, values, submittedBy: S.member?.id || null, submittedAt: new Date().toISOString(), status: 'Submitted' });
    logEvent({ k: 'form', c: 'submissions', i: s.id, cu: cust, j: ctx.jobId, x: `Completed form: ${tpl.name}` });
    toast('Form saved', { icon: 'form', color: tpl.color, action: { label: 'PDF', fn: () => printSub(s) } });
  };
  if (!tpl) return <Sheet close={close} title="Choose a form" doneLabel={null}><div class="list">{list('formTemplates').map((t) => <Row icon={t.icon} ic={t.color} title={t.name} sub={t.category} chevron onClick={() => setTid(t.id)} />)}</div></Sheet>;
  return <Sheet close={close} title={tpl.name} done={done} doneLabel="Submit" size="wide">
    <div class="col gap16">
      <div class="row wrap" style="gap:6px">{ctx.jobId && <ELink c="jobs" id={ctx.jobId} />}{!ctx.jobId && <Field label="Customer" class="grow"><PickField c="customers" value={cust} onChange={setCust} allowNone placeholder="Optional" /></Field>}</div>
      <FormFields tpl={tpl} values={values} onChange={(nv) => { setValues(nv); if (Object.keys(errors).length) setErrors(Object.fromEntries(Object.entries(errors).filter(([k]) => nv[k] == null || nv[k] === '' || (Array.isArray(nv[k]) && !nv[k].length)))); }} errors={errors} />
    </div>
  </Sheet>;
}
export const viewSubmission = (id) => present(SubSheet, { id });
registerOpener('submissions', (id) => viewSubmission(id));
function SubSheet({ close, id }) {
  useStore();
  const s = get('submissions', id);
  if (!s) return <Sheet close={close} title="Form">Not found</Sheet>;
  const t = get('formTemplates', s.templateId) || { name: 'Form', fields: [] };
  return <Sheet close={close} title={t.name} cancel={null} doneLabel="Done" footer={<><Btn kind="gray" icon="mail" onClick={() => emailSub(s)}>Email</Btn><Btn kind="gray" icon="printer" onClick={() => printSub(s)}>PDF</Btn><div class="grow" />{can('forms', 3) && <Btn kind="danger" icon="trash" onClick={async () => { if (await confirmBox({ title: 'Delete this record?', ok: 'Delete', destructive: true })) { remove('submissions', id); close(); } }}>Delete</Btn>}</>}>
    <div class="row wrap mb16" style="gap:6px">{s.customerId && <ELink c="customers" id={s.customerId} />}{s.jobId && <ELink c="jobs" id={s.jobId} />}<span class="c1 muted">{fmt(s.submittedAt || s.createdAt)} · {member(s.submittedBy)?.name || ''}</span></div>
    <FormFields tpl={t} values={s.values || {}} onChange={() => {}} readOnly />
  </Sheet>;
}
