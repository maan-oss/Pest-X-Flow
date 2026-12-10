// Job photos taken while working, and the job report built from them at the end.
import { h, Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { S, useStore, get, save, can, list } from '../store.js';
import { Icon } from '../icons.jsx';
import { Sheet, Btn, Field, TextArea, Segmented, Toggle, Section, Empty, Drop, FileThumb, present, toast, toastError, confirmBox, useFileUrl, uploadFiles } from '../ui.jsx';
import { MemberChips, member } from './common.jsx';
import { Signature } from './forms.jsx';
import { fmt, now } from '../util.js';
import { composeEmail } from '../comms.jsx';
import { jobReportPdf, sharePdf, reportOutcomes, reportTitle } from '../files.js';

const isImg = (f) => /^image\//.test(f?.type || '');
export const STAGES = ['Before', 'During', 'After'];
const stageNow = (j) => (j.status === 'Scheduled' ? 'Before' : j.status === 'In progress' ? 'During' : 'After');
export const reportPhotos = (j) => (j.attachments || []).filter((f) => isImg(f) && f.report !== false);

async function addPhotos(jobId, fl, stage) {
  const up = await uploadFiles(fl);
  if (!up.length) return;
  const j = get('jobs', jobId); const st = stage || stageNow(j);
  save('jobs', { id: jobId, attachments: [...(j.attachments || []), ...up.map((u) => (isImg(u) ? { ...u, stage: st, report: true, takenAt: now() } : u))] }, { note: `Added ${up.length} photo${up.length > 1 ? 's' : ''}` });
  toast(`${up.length} photo${up.length > 1 ? 's' : ''} added · ${st}`, { icon: 'camera', color: 'var(--accent)' });
}

function PhotoTile({ f, onOpen }) {
  const url = useFileUrl(f);
  return <button type="button" class="ph-tile" onClick={onOpen} aria-label={f.caption || `${f.stage || ''} photo`}>
    {url ? <img src={url} alt="" loading="lazy" /> : <span class="ph-ph"><Icon name="photo" size={26} /></span>}
    {f.caption && <span class="ph-cap">{f.caption}</span>}
    {f.report === false && <span class="ph-off" title="Not in report"><Icon name="eye" size={13} sw={2.2} /></span>}
  </button>;
}

export function JobPhotos({ j, ed }) {
  useStore();
  const atts = j.attachments || [];
  const items = atts.map((f, i) => ({ f, i }));
  const photos = items.filter((x) => isImg(x.f)), docs = items.filter((x) => !isImg(x.f));
  const pick = (capture) => (e) => { const fl = e.currentTarget.files; if (fl?.length) addPhotos(j.id, fl); e.currentTarget.value = ''; };
  return <div class="col gap16">
    {ed && <div class="ph-add">
      <label class="ph-btn on"><Icon name="camera" size={21} sw={2} /><span>Take photo</span><input type="file" accept="image/*" capture="environment" hidden onChange={pick(true)} /></label>
      <label class="ph-btn"><Icon name="photo" size={21} sw={2} /><span>Add from library</span><input type="file" accept="image/*" multiple hidden onChange={pick(false)} /></label>
    </div>}
    {ed && photos.length > 0 && <div class="c1 muted" style="margin:-6px 4px 0">New photos are filed under <b>{stageNow(j)}</b>. Tap a photo to caption it or move it.</div>}
    {photos.length ? STAGES.map((s) => { const ps = photos.filter((x) => (x.f.stage || 'During') === s); return ps.length > 0 && <Section title={s} more={<span class="muted tnum">{ps.length}</span>}>
      <div class="ph-grid">{ps.map((x) => <PhotoTile f={x.f} onOpen={() => present(PhotoSheet, { jobId: j.id, index: x.i, ed })} />)}</div>
    </Section>; })
      : <Empty icon="camera" title="No photos yet" message="Take before, during and after photos as you work. They go straight into the job report." />}
    {(docs.length > 0 || ed) && <Section title="Files">
      {docs.length > 0 && <div class="thumbs mb12">{docs.map((x) => <FileThumb f={x.f} onRemove={ed ? () => save('jobs', { id: j.id, attachments: (get('jobs', j.id).attachments || []).filter((_, k) => k !== x.i) }, { note: `Removed ${x.f.name}` }) : null} />)}</div>}
      {ed && <Drop compact onFiles={async (fl) => { const up = await uploadFiles(fl); if (up.length) save('jobs', { id: j.id, attachments: [...(get('jobs', j.id).attachments || []), ...up] }, { note: `Added ${up.length} file${up.length > 1 ? 's' : ''}` }); }} label="Add certificates, PDFs or documents" icon="clip" accept="application/pdf,.docx,.xlsx,.csv,.txt,image/*" />}
    </Section>}
  </div>;
}

function PhotoSheet({ close, jobId, index, ed }) {
  const j = get('jobs', jobId), f0 = (j?.attachments || [])[index] || {};
  const url = useFileUrl(f0);
  const [v, setV] = useState({ caption: f0.caption || '', stage: f0.stage || 'During', report: f0.report !== false });
  const commit = () => { const a = [...(get('jobs', jobId).attachments || [])]; if (!a[index]) return; a[index] = { ...a[index], caption: v.caption.trim(), stage: v.stage, report: v.report }; save('jobs', { id: jobId, attachments: a }, { silent: true }); };
  return <Sheet close={close} title="Photo" done={ed ? () => { commit(); } : undefined} doneLabel={ed ? 'Save' : null}>
    <div class="col gap16">
      <div class="ph-big">{url ? <img src={url} alt={v.caption || 'Job photo'} /> : <span class="ph-ph"><Icon name="photo" size={34} /></span>}</div>
      {f0.takenAt && <div class="c1 muted" style="text-align:center;margin-top:-6px">Added {fmt(f0.takenAt, 'w')}</div>}
      {ed ? <>
        <Field label="Stage"><Segmented block options={STAGES} value={v.stage} onChange={(s) => setV({ ...v, stage: s })} /></Field>
        <Field label="Caption" hint="Shown under the photo in the report"><TextArea value={v.caption} onChange={(c) => setV({ ...v, caption: c })} rows={2} placeholder="e.g. Mud leads on the slab edge, rear left corner" maxLength={240} /></Field>
        <div class="card"><div class="lr"><div class="grow"><div class="lt1">Include in job report</div></div><Toggle on={v.report} onChange={(x) => setV({ ...v, report: x })} label="Include in job report" /></div></div>
        <Btn kind="danger" icon="trash" onClick={async () => { if (!(await confirmBox({ title: 'Delete this photo?', ok: 'Delete', destructive: true }))) return; save('jobs', { id: jobId, attachments: (get('jobs', jobId).attachments || []).filter((_, k) => k !== index) }, { note: 'Removed a photo' }); close(); }}>Delete photo</Btn>
      </> : v.caption && <p class="sub">{v.caption}</p>}
    </div>
  </Sheet>;
}

// ---------- the report ----------
export const openReport = (jobId) => present(ReportSheet, { jobId });
const reportName = (j) => `${reportTitle(j)} ${j.number || ''}`.trim() + '.pdf';
async function makePdf(jobId) { return jobReportPdf(get('jobs', jobId)); }
export async function shareReport(jobId) {
  const j = get('jobs', jobId); if (!j) return;
  try { toast('Preparing the report…', { icon: 'doc', color: 'var(--accent)', duration: 1400 }); const blob = await makePdf(jobId); await sharePdf(reportName(j), blob); } catch (e) { toastError(e); }
}
export function emailReport(jobId) {
  const j = get('jobs', jobId), c = get('customers', j.customerId), b = S.settings?.business || {};
  const first = (c?.name || '').split(' ')[0] || 'there';
  return composeEmail({
    customerId: j.customerId, rc: 'jobs', rid: j.id, kind: 'report', title: `Send ${reportTitle(j).toLowerCase()}`,
    subject: `${reportTitle(j)} — ${j.title}${j.number ? ` (${j.number})` : ''}`,
    body: `Hi ${first},\n\nThanks for having us out. Attached is the report for the work we did${j.start ? ` on ${fmt(j.start, 'W')}` : ''}: what we did, what we found, photos and our recommendations.\n\nAny questions, just reply to this email or give us a call.\n\nKind regards,\n${b.name || ''}${b.phone ? `\n${b.phone}` : ''}`,
    attachments: [{ filename: reportName(j), make: () => makePdf(jobId) }],
  });
}

function ReportSheet({ close, jobId }) {
  useStore();
  const j = get('jobs', jobId);
  const rp = j?.report || {};
  const [v, setV] = useState({
    outcome: rp.outcome || 'compliant',
    work: rp.work ?? j?.description ?? '',
    findings: rp.findings || '',
    recommendations: rp.recommendations || '',
    techId: rp.techId || (j?.assignees || [])[0] || S.member?.id || '',
    signature: rp.signature || '',
  });
  if (!j) return null;
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const persist = () => save('jobs', { id: jobId, report: { ...v, updatedAt: now(), signedAt: v.signature ? (rp.signature === v.signature ? rp.signedAt : now()) : null } }, { note: rp.updatedAt ? 'Updated the job report' : 'Created the job report' });
  const photos = (j.attachments || []).map((f, i) => ({ f, i })).filter((x) => isImg(x.f));
  const togglePhoto = (i) => { const a = [...(j.attachments || [])]; a[i] = { ...a[i], report: a[i].report === false }; save('jobs', { id: jobId, attachments: a }, { silent: true }); };
  const cl = j.checklist || [], done = cl.filter((x) => x.done).length;
  const [busy, setBusy] = useState('');
  const act = (k, fn) => async () => { setBusy(k); try { persist(); await fn(); } catch (e) { toastError(e); } finally { setBusy(''); } };
  return <Sheet close={close} title={reportTitle(j)} done={() => { persist(); toast('Report saved', { icon: 'doc', color: 'var(--accent)' }); }} doneLabel="Save" size="wide"
    footer={<>
      <Btn kind="gray" icon="share" class={busy === 'share' ? 'loading' : ''} disabled={!!busy} onClick={act('share', () => shareReport(jobId))}>Share PDF</Btn>
      <Btn kind="filled" icon="send" disabled={!!busy} onClick={act('mail', async () => { close(true); emailReport(jobId); })}>Email to customer</Btn>
    </>}>
    <div class="col gap16">
      <div class="rp-head card pad">
        <div class="c1 muted tnum" style="font-weight:600">{j.number} · {j.type}</div>
        <div class="rp-title">{j.title}</div>
        <div class="c1 muted">{[get('customers', j.customerId)?.name, get('sites', j.siteId)?.address].filter(Boolean).join(' · ')}</div>
      </div>
      <Field label="Outcome"><div class="rp-out">{reportOutcomes(j).map((o) => <button type="button" class={`rp-o ${v.outcome === o.value ? 'on' : ''}`} data-o={o.value} aria-pressed={v.outcome === o.value} onClick={() => set('outcome')(o.value)}><i />{o.label}</button>)}</div></Field>
      <Field label="Work carried out"><TextArea value={v.work} onChange={set('work')} rows={4} placeholder="What you did, in plain words for the customer" /></Field>
      <Field label="Findings"><TextArea value={v.findings} onChange={set('findings')} rows={3} placeholder="Live termites, damage, moisture readings, conducive conditions" /></Field>
      <Field label="Recommendations"><TextArea value={v.recommendations} onChange={set('recommendations')} rows={3} placeholder="Treatment, repairs, next inspection date" /></Field>
      <Field label={`Photos in the report · ${photos.filter((x) => x.f.report !== false).length} of ${photos.length}`} hint={photos.length ? 'Tap a photo to leave it out' : 'Add photos from the job’s Photos tab while you work'}>
        {photos.length ? <div class="ph-grid sm">{photos.map((x) => <PickTile f={x.f} on={x.f.report !== false} onClick={() => togglePhoto(x.i)} />)}</div> : <div class="card pad c1 muted">No photos on this job yet.</div>}
      </Field>
      {cl.length > 0 && <div class="card pad row gap12"><Icon name="checkSquare" size={20} style="color:var(--accent-ink)" /><span class="grow">Checklist</span><span class={`tnum ${done === cl.length ? '' : 'muted'}`}>{done} of {cl.length} done</span></div>}
      <Field label="Inspected by"><MemberChips single value={v.techId} onChange={set('techId')} /></Field>
      <Field label="Signature"><Signature value={v.signature} onChange={set('signature')} /></Field>
    </div>
  </Sheet>;
}
function PickTile({ f, on, onClick }) {
  const url = useFileUrl(f);
  return <button type="button" class={`ph-tile pick ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
    {url ? <img src={url} alt="" loading="lazy" /> : <span class="ph-ph"><Icon name="photo" size={22} /></span>}
    <span class="ph-chk">{on && <Icon name="check" size={13} sw={3} />}</span>
  </button>;
}

// the card on a job that leads to the report
export function ReportCard({ j }) {
  const n = reportPhotos(j).length, r = j.report;
  return <button type="button" class="card rp-card" onClick={() => openReport(j.id)}>
    <span class="rp-ic"><Icon name="doc" size={22} sw={1.9} /></span>
    <span class="grow" style="min-width:0;text-align:left"><span class="lt1" style="display:block;font-weight:600">{r ? reportTitle(j) : `Create the ${reportTitle(j).toLowerCase()}`}</span>
      <span class="c1 muted ellip" style="display:block">{r ? `Updated ${fmt(r.updatedAt, 'd')} · ${n} photo${n === 1 ? '' : 's'}` : `Work done, findings, ${n} photo${n === 1 ? '' : 's'} and sign-off in one PDF`}</span></span>
    <Icon name="chevR" size={16} sw={2.2} class="chev" />
  </button>;
}
