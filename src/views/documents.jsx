import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { S, useStore, list, get, save, remove, restore, can, files, logEvent } from '../store.js';
import { registerOpener } from '../nav.js';
import { Icon, ICON_CHOICES } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, Search, Segmented, Row, Pill, Empty, Ico, Section, MenuButton, present, toast, toastError, confirmBox, useForm, Drop, uploadFiles, FileThumb, Swatches, IconGrid, useFileUrl } from '../ui.jsx';
import { PickField, ELink, member } from './common.jsx';
import { fmt, fmtDay, match, dayDiff, by, isoDay, fileSize, rel, plural } from '../util.js';
import { composeEmail } from '../comms.jsx';
import { saveFile } from '../files.js';

const status = (d) => (!d.expiresAt ? 'No expiry' : dayDiff(d.expiresAt) < 0 ? 'Expired' : dayDiff(d.expiresAt) <= (S.settings?.reminders?.expiryLeadDays ?? 30) ? 'Expiring' : 'Current');
const SC = { Current: 'var(--green)', Expiring: 'var(--orange)', Expired: 'var(--red)', 'No expiry': 'var(--gray)' };
const folderOk = (f) => !f || f.access !== 'admin' || can('documents', 3);
export function DocumentsRoot() {
  const st = useStore();
  const [folder, setFolder] = useState(''), [q, setQ] = useState(''), [stat, setStat] = useState('');
  const folders = list('folders').filter(folderOk);
  const docs = list('documents').filter((d) => folderOk(get('folders', d.folderId)));
  const counts = { Current: 0, Expiring: 0, Expired: 0, 'No expiry': 0 }; docs.forEach((d) => counts[status(d)]++);
  const rows = docs.filter((d) => (!folder || d.folderId === folder) && (!stat || status(d) === stat) && match(q, d.name, (d.tags || []).join(' '), get('customers', d.customerId)?.name)).sort(by((d) => d.updatedAt, -1));
  const upload = async (fl) => { const up = await uploadFiles(fl); for (const f of up) save('documents', { name: f.name.replace(/\.[^.]+$/, ''), file: f, folderId: folder || folders[0]?.id || null, history: [{ at: new Date().toISOString(), by: S.member?.id, action: 'Uploaded', size: f.size }] }); if (up.length) toast(`${up.length} uploaded`, { icon: 'upload', color: 'var(--accent)' }); };
  const f = get('folders', folder);
  return <Page title={f ? f.name : 'Documents'} subtitle={`${plural(docs.length, 'document')}`} actions={<>{can('documents', 3) && <MenuButton items={() => [{ label: 'New folder', icon: 'folder', onClick: () => editFolder() }, f && { label: 'Edit folder', icon: 'pencil', onClick: () => editFolder(f.id) }]} />}{can('documents', 2) && <IconBtn icon="plus" label="New document" onClick={() => editDoc(null, { folderId: folder || folders[0]?.id })} />}</>}>
    <div class="grid g4 stg">{Object.entries(counts).map(([k, n]) => <button class="card stat" style={stat === k ? `box-shadow:0 0 0 2px ${SC[k]}` : ''} onClick={() => setStat(stat === k ? '' : k)}><div class="sl"><span class="dot" style={`--c:${SC[k]}`} />{k}</div><div class="sv">{n}</div></button>)}</div>
    <Section title="Folders" more={can('documents', 3) && <button class="link" onClick={() => editFolder()}>New folder</button>}>
      <div class="chips scroll"><button class={`chip ${!folder ? 'on' : ''}`} onClick={() => setFolder('')}><Icon name="stack" size={15} />All</button>{folders.map((x) => <button class={`chip ${folder === x.id ? 'on' : ''}`} style={folder === x.id ? `background:${x.color}` : ''} onClick={() => setFolder(folder === x.id ? '' : x.id)}><Icon name={x.icon || 'folder'} size={15} />{x.name}<span style="opacity:.6">{docs.filter((d) => d.folderId === x.id).length}</span>{x.access === 'admin' && <Icon name="lock" size={12} />}</button>)}</div>
    </Section>
    <div class="toolbar mt16"><Search value={q} onChange={setQ} placeholder="Search documents" /></div>
    {can('documents', 2) && <div class="mb16"><Drop onFiles={upload} label={`Drop files to upload${f ? ` to ${f.name}` : ''} · PDF, images, Word, Excel up to 20 MB`} /></div>}
    {rows.length ? <div class="list" key={folder + stat}>{rows.map((d) => { const s = status(d), fo = get('folders', d.folderId); return <Row icon={fo?.icon || 'doc'} ic={fo?.color || 'var(--teal)'} soft title={d.name} sub={[fo?.name, d.file && fileSize(d.file.size), d.expiresAt && `Expires ${fmt(d.expiresAt)}`, get('customers', d.customerId)?.name].filter(Boolean).join(' · ')} detail={d.expiresAt && <Pill c={SC[s]} dot>{s === 'Current' ? fmtDay(d.expiresAt) : s}</Pill>} chevron onClick={() => editDoc(d.id)}
      swipe={[{ label: 'Email', icon: 'mail', c: 'var(--blue)', onClick: () => emailDoc(d) }, { label: 'Print', icon: 'printer', c: 'var(--gray)', onClick: () => downloadDoc(d) }]} menu={() => [{ label: 'Email', icon: 'mail', onClick: () => emailDoc(d) }, d.file && { label: 'Download / print', icon: 'printer', onClick: () => downloadDoc(d) }, { label: 'Details', icon: 'info', onClick: () => editDoc(d.id) }, can('documents', 3) && { label: 'Delete', icon: 'trash', danger: true, onClick: () => { remove('documents', d.id); toast('Deleted', { icon: 'trash', color: 'var(--red)', undo: () => restore('documents', d.id) }); } }]} />; })}</div>
      : <Empty icon="folder" title={docs.length ? 'No documents here' : 'No documents yet'} message="Keep licences, insurance, safety data sheets and reports here. PestX Flow alerts you before anything expires." />}
  </Page>;
}
async function downloadDoc(d) { if (!d.file) return toast('No file attached yet', { icon: 'info', color: 'var(--blue)' }); try { const b = await files.blob(d.file); if (!b) throw new Error('File unavailable'); await saveFile(d.file.name || d.name, b); logEvent({ k: 'file', c: 'documents', i: d.id, x: `Downloaded ${d.name}` }); } catch (e) { toastError(e); } }
function emailDoc(d) { composeEmail({ subject: d.name, body: `Hi,\n\nPlease find ${d.name} attached.\n\n${S.member?.name || ''}\n${S.settings?.business?.name || ''}`, customerId: d.customerId, rc: 'documents', rid: d.id, attachments: d.file ? [{ filename: d.file.name, make: () => files.blob(d.file) }] : [] }); }

export const editDoc = (id, init) => present(DocSheet, { id, init });
registerOpener('documents', (id) => editDoc(id));
function DocSheet({ close, id, init = {} }) {
  useStore();
  const prev = get('documents', id);
  const f = useForm(prev ? { ...prev } : { folderId: list('folders')[0]?.id, tags: [], history: [], ...init });
  const { v, set, err } = f;
  const ed = can('documents', 2);
  const url = useFileUrl(v.file);
  const done = () => { if (!ed) return true; try { const r = save('documents', { ...v, history: prev ? [...(prev.history || []), { at: new Date().toISOString(), by: S.member?.id, action: 'Details edited' }].slice(-40) : [{ at: new Date().toISOString(), by: S.member?.id, action: 'Created' }] }); toast('Document saved'); return r; } catch (e) { f.fail(e); } };
  const replace = async (fl) => { const [r] = await uploadFiles(fl); if (!r) return; set('file')(r); set('history')([...(v.history || []), { at: new Date().toISOString(), by: S.member?.id, action: prev?.file ? 'New version uploaded' : 'File uploaded', size: r.size }]); if (!v.name) set('name')(r.name.replace(/\.[^.]+$/, '')); };
  return <Sheet close={close} title={prev ? 'Document' : 'New Document'} done={done} doneLabel={ed ? 'Save' : 'Done'} footer={prev && <><Btn kind="gray" icon="mail" onClick={() => emailDoc(prev)}>Email</Btn>{prev.file && <Btn kind="gray" icon="printer" onClick={() => downloadDoc(prev)}>Download</Btn>}<div class="grow" />{can('documents', 3) && <Btn kind="danger" icon="trash" onClick={() => { remove('documents', id); close(); }}>Delete</Btn>}</>}>
    <div class="form-grid">
      <Field label="Name" error={err.name} class="span2"><Input value={v.name} onChange={set('name')} autofocus /></Field>
      <Field label="Folder"><Select value={v.folderId} onChange={set('folderId')} options={list('folders').filter(folderOk).map((x) => ({ value: x.id, label: x.name }))} /></Field>
      <Field label="Expires" hint="You’ll be alerted before it expires"><Input type="date" value={v.expiresAt ? isoDay(v.expiresAt) : ''} onChange={(x) => set('expiresAt')(x ? new Date(x + 'T09:00').toISOString() : null)} /></Field>
      <Field label="Customer"><PickField c="customers" value={v.customerId} onChange={set('customerId')} allowNone placeholder="None" /></Field>
      <Field label="Team member"><PickField c="team" value={v.memberId} onChange={set('memberId')} allowNone placeholder="None" /></Field>
      <Field label="Notes" class="span2"><TextArea value={v.notes} onChange={set('notes')} rows={2} /></Field>
      <div class="span2"><div class="flabel mb8">File</div>
        {v.file && <div class="row gap12 card pad mb8"><Ico name={/pdf/.test(v.file.type) ? 'doc' : /image/.test(v.file.type) ? 'photo' : 'docPlain'} c="var(--teal)" soft /><div class="grow" style="min-width:0"><div class="ellip">{v.file.name}</div><div class="c1 muted">{fileSize(v.file.size)}</div></div>{url && <a class="btn tinted sm" href={url} target="_blank" rel="noopener noreferrer"><span class="lbl">Open</span></a>}</div>}
        {ed && <Drop multiple={false} onFiles={replace} label={v.file ? 'Upload a new version' : 'Upload file'} />}
      </div>
      {(v.history || []).length > 0 && <div class="span2"><div class="flabel mb8">History</div><div class="list">{v.history.slice().reverse().map((x) => <div class="lr"><Icon name="clock" size={16} style="color:var(--label3)" /><div class="grow sub">{x.action}{x.size ? ` · ${fileSize(x.size)}` : ''}</div><span class="c1 muted">{rel(x.at)}{x.by ? ` · ${member(x.by)?.name || ''}` : ''}</span></div>)}</div></div>}
    </div>
  </Sheet>;
}
export const editFolder = (id) => present(FolderSheet, { id });
function FolderSheet({ close, id }) {
  const prev = get('folders', id);
  const [v, setV] = useState(prev ? { ...prev } : { name: '', icon: 'folder', color: 'var(--blue)', access: 'all' });
  return <Sheet close={close} title={prev ? 'Edit Folder' : 'New Folder'} done={() => { if (!v.name.trim()) return false; save('folders', v); toast('Folder saved', { icon: 'folder', color: v.color }); }} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={async () => { if (list('documents').some((d) => d.folderId === id)) return toast('Move its documents first', { icon: 'warn', color: 'var(--orange)' }); remove('folders', id); close(); }}>Delete folder</Btn>}>
    <div class="col gap16"><div class="tc"><Ico name={v.icon} c={v.color} size="xl" /></div>
      <Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} autofocus /></Field>
      <Field label="Who can see it"><Segmented block options={[{ value: 'all', label: 'Everyone' }, { value: 'admin', label: 'Managers only' }]} value={v.access} onChange={(x) => setV({ ...v, access: x })} /></Field>
      <Field label="Colour"><Swatches value={v.color} onChange={(x) => setV({ ...v, color: x })} /></Field>
      <Field label="Icon"><IconGrid value={v.icon} onChange={(x) => setV({ ...v, icon: x })} color={v.color} choices={ICON_CHOICES} /></Field></div>
  </Sheet>;
}
