// Call, SMS and Email. Email sends through the owner's Gmail connector when it's connected in Claude;
// otherwise it opens their mail app with everything filled in. Every message is logged to the client timeline.
import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { S, save, get, list, logEvent, live } from './store.js';
import { Sheet, Field, Input, TextArea, Btn, toast, toastError, present, Segmented, Toggle, Pill, Select } from './ui.jsx';
import { Icon } from './icons.jsx';
import { money, fmt, mailHref, smsHref, telHref, isEmail, toB64, totals, round2, dayDiff, now, addDays, isoDay } from './util.js';
import { saveFile, payLink } from './files.js';

export function fill(tpl = '', ctx = {}) { return String(tpl).replace(/\{\{(\w+)\}\}/g, (_, k) => (ctx[k] ?? '')).replace(/\n{3,}/g, '\n\n').trim(); }
export function ctxFor({ customer, invoice, quote, asset, site, amount }) {
  const b = S.settings?.business || {};
  const c = customer || get('customers', (invoice || quote || asset)?.customerId) || {};
  const contact = list('contacts').find((x) => x.customerId === c.id && x.primary);
  const first = (contact?.name || c.name || '').split(' ')[0] || 'there';
  const doc = invoice || quote;
  const rate = S.settings?.tax?.rate ?? 10;
  const t = doc ? totals(doc.items, doc.discount, rate) : null;
  const paid = invoice ? (invoice.payments || []).reduce((s, p) => s + (+p.amount || 0), 0) : 0;
  const od = invoice ? -dayDiff(invoice.dueDate) : 0;
  const link = invoice ? payLink(invoice) : '';
  return {
    first, customer: c.name, business: b.name || 'us', phone: b.phone || '', sender: S.member?.name || b.name || '',
    number: doc?.number || '', total: t ? money(t.total) : '', balance: t ? money(round2(t.total - paid)) : '', amount: amount != null ? money(amount) : '',
    due: invoice ? fmt(invoice.dueDate) : '', expiry: quote ? fmt(quote.expiryDate) : '', overdue: od > 0 ? `${od} day${od > 1 ? 's' : ''} overdue` : 'due soon',
    paylink: link ? `Pay securely by card: ${link}` : (S.settings?.terms?.bank ? `Bank transfer: ${S.settings.terms.bank} · Reference ${doc?.number || ''}` : ''),
    asset: asset?.type || '', site: site?.name || get('sites', asset?.siteId)?.name || c.address || 'your property', date: asset?.nextDue ? fmt(asset.nextDue) : '',
  };
}
export const recipientFor = (customerId) => { const c = get('customers', customerId); const p = list('contacts').find((x) => x.customerId === customerId && x.primary && x.email); return p?.email || c?.email || ''; };
export const phoneFor = (customerId) => { const c = get('customers', customerId); const p = list('contacts').find((x) => x.customerId === customerId && x.primary && (x.phone || x.mobile)); return c?.mobile || c?.phone || p?.mobile || p?.phone || ''; };

export const gmailReady = () => !!(S.caps.mcp && S.settings?.integrations?.gmail);
const MCP_MSG = {
  needs_reauth: 'Reconnect Gmail in claude.ai Settings → Connectors, then try again.',
  server_not_connected: 'Add the Gmail connector in claude.ai Settings → Connectors to send from PestX Flow.',
  selection_required: 'Choose which Gmail account to use when Claude asks, then send again.',
  not_in_manifest: 'Gmail isn’t allowed for this page. Allow it when Claude asks.',
  approval_required: 'Approve sending when Claude asks, then try again.',
  blocked_by_policy: 'Your organisation blocks sending email from here.',
};
export async function gmailSend({ to, cc, subject, body, attachments = [] }) {
  const atts = [];
  for (const a of attachments) { const blob = a.blob || (await a.make()); if (blob) atts.push({ content: toB64(await blob.arrayBuffer()), filename: a.filename, mimeType: blob.type || 'application/pdf' }); }
  try {
    const r = await S.caps.mcp.callTool('Gmail', 'send_message', { to: [to], ...(cc ? { cc: [cc] } : {}), subject, body, ...(atts.length ? { attachments: atts } : {}) });
    return r?.payload || true;
  } catch (e) { const err = new Error(MCP_MSG[e?.code] || (e?.code === 'tool_error' ? `Gmail said: ${String(e.message || '').slice(0, 140)}` : 'Gmail didn’t respond. Your message may not have sent — check Gmail before retrying.')); err.code = e?.code; throw err; }
}
export function logMessage({ channel, to, subject, body, status = 'sent', via, customerId, rc, rid, kind = 'general', auto = false, error }) {
  const m = save('messages', { channel, to, subject: subject?.slice(0, 300), body: body?.slice(0, 4000), status, via, customerId, rc, rid, kind, auto, error, sentAt: status === 'sent' ? now() : null }, { silent: true });
  if (status === 'sent') logEvent({ k: channel, c: rc || 'customers', i: rid || customerId, cu: customerId, x: channel === 'email' ? `Email: ${subject}` : channel === 'sms' ? `SMS to ${to}` : `Call ${to}` });
  return m;
}

// ---------- Email ----------
export function composeEmail(opts) { return present(ComposeSheet, opts); }
function ComposeSheet({ close, to: to0, subject: s0 = '', body: b0 = '', attachments = [], customerId, rc, rid, kind = 'general', onSent, title = 'New Email', messageId }) {
  const [to, setTo] = useState(to0 || recipientFor(customerId));
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState(s0);
  const [body, setBody] = useState(b0);
  const [atts, setAtts] = useState(attachments.map((a) => ({ ...a, on: true })));
  const [err, setErr] = useState('');
  const gm = gmailReady();
  const contacts = useMemo(() => {
    const seen = new Set(), out = [];
    const add = (email, name) => { const e = String(email || '').trim(); if (!e || seen.has(e.toLowerCase())) return; seen.add(e.toLowerCase()); out.push({ email: e, name }); };
    list('contacts').filter((c) => c.customerId === customerId).forEach((c) => add(c.email, c.name));
    const cu = customerId && get('customers', customerId); if (cu) add(cu.email, cu.name);
    list('contacts').forEach((c) => add(c.email, `${c.name} · ${get('customers', c.customerId)?.name || ''}`.replace(/ · $/, '')));
    list('customers').forEach((c) => add(c.email, c.name));
    return out;
  }, [customerId]);
  const finish = (via) => {
    const m = messageId ? save('messages', { id: messageId, status: 'sent', via, sentAt: now(), to, subject, body }, { silent: true }) : logMessage({ channel: 'email', to, subject, body, via, customerId, rc, rid, kind });
    if (messageId) logEvent({ k: 'email', c: rc || 'customers', i: rid || customerId, cu: customerId, x: `Email: ${subject}` });
    onSent?.(m); return m;
  };
  const send = async () => {
    if (!isEmail(to)) { setErr('Enter a valid email address'); return false; }
    if (cc && !isEmail(cc)) { setErr('Enter a valid CC address'); return false; }
    await gmailSend({ to, cc, subject, body, attachments: atts.filter((a) => a.on) });
    finish('gmail'); toast('Sent', { icon: 'send', color: 'var(--accent)' });
  };
  const openMail = () => { if (!isEmail(to)) return setErr('Enter a valid email address'); window.open(mailHref(to, subject, body), '_blank'); };
  return <Sheet close={close} title={title} done={gm ? send : undefined} doneLabel={gm ? 'Send' : undefined} doneDisabled={!to}
    footer={!gm && <><Btn kind="gray" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(`To: ${to}\nSubject: ${subject}\n\n${body}`); toast('Copied'); } catch { toast('Select the text to copy it', { icon: 'info', color: 'var(--blue)' }); } }}>Copy</Btn>
      <a class="btn tinted" href={mailHref(to, subject, body)} target="_blank" rel="noopener" onClick={(e) => { if (!isEmail(to)) { e.preventDefault(); setErr('Enter a valid email address'); } }}><Icon name="mail" size={17} sw={2} /><span class="lbl">Open in Mail</span></a>
      <Btn kind="filled" icon="check" onClick={() => { if (!isEmail(to)) return setErr('Enter a valid email address'); finish('mail app'); toast('Marked as sent'); close(true); }}>Mark as sent</Btn></>}>
    <div class="col gap12">
      {!gm && <div class="banner" style="--c:var(--blue)"><Icon name="info" size={18} /><span>Connect Gmail under <b>Integrations</b> to send straight from PestX Flow. For now this opens your mail app — attach the PDF from your downloads.</span></div>}
      <Field label="To" error={err}><Input type="email" value={to} onChange={(v) => { setTo(v); setErr(''); }} placeholder="name@example.com" autocomplete="email" suggest={contacts.map((c) => ({ value: c.email, label: c.email, sub: c.name }))} /></Field>
      <Field label="Cc"><Input type="email" value={cc} onChange={setCc} placeholder="Optional" /></Field>
      <Field label="Subject"><Input value={subject} onChange={setSubject} maxLength={300} /></Field>
      <Field label="Message"><TextArea value={body} onChange={setBody} rows={10} /></Field>
      {atts.length > 0 && <Field label="Attachments"><div class="chips">{atts.map((a, i) => <button class={`chip ${a.on ? 'on' : ''}`} onClick={() => setAtts(atts.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))}><Icon name="doc" size={15} />{a.filename}</button>)}
        {!gm && atts.map((a) => <Btn size="sm" kind="plain" icon="download" onClick={async () => saveFile(a.filename, a.blob || (await a.make()))}>Save</Btn>)}</div></Field>}
    </div>
  </Sheet>;
}

// ---------- SMS ----------
export function composeSMS(opts) { return present(SmsSheet, opts); }
function SmsSheet({ close, to: to0, body: b0 = '', customerId, rc, rid, kind = 'general' }) {
  const [to, setTo] = useState(to0 || phoneFor(customerId));
  const [body, setBody] = useState(b0);
  const done = () => { logMessage({ channel: 'sms', to, subject: body.slice(0, 60), body, via: 'messages', customerId, rc, rid, kind }); toast('Logged to timeline'); };
  return <Sheet close={close} title="New Message" doneLabel={null} footer={<>
    <Btn kind="gray" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(body); toast('Copied'); } catch {} }}>Copy</Btn>
    <a class="btn tinted" href={smsHref(to, body)} target="_blank" rel="noopener"><Icon name="message" size={17} sw={2} /><span class="lbl">Open Messages</span></a>
    <Btn kind="filled" icon="check" onClick={() => { done(); close(true); }}>Mark as sent</Btn></>}>
    <div class="col gap12">
      <Field label="To" hint="Messages opens on your phone with this text ready to send."><Input type="tel" value={to} onChange={setTo} inputmode="tel" /></Field>
      <Field label="Message" hint={`${body.length} characters · ${Math.max(1, Math.ceil(body.length / 160))} SMS`}><TextArea value={body} onChange={setBody} rows={5} maxLength={918} /></Field>
      <div class="chips">{['On my way — see you in about 20 minutes.', 'Running about 15 minutes late, sorry for the wait.', 'Job’s all done. Invoice is on its way by email.', 'Just confirming your booking for tomorrow.'].map((t) => <button class="chip" onClick={() => setBody(t)}>{t.slice(0, 28)}…</button>)}</div>
    </div>
  </Sheet>;
}

// ---------- Call ----------
export function startCall(opts) { return present(CallSheet, opts); }
function CallSheet({ close, to: to0, customerId, rc, rid, name }) {
  const to = to0 || phoneFor(customerId);
  const [outcome, setOutcome] = useState('Connected');
  const [notes, setNotes] = useState('');
  const [follow, setFollow] = useState(false);
  const [mins, setMins] = useState('');
  const c = get('customers', customerId);
  const done = () => {
    logMessage({ channel: 'call', to, subject: outcome, body: notes, via: 'phone', customerId, rc, rid, kind: 'call' });
    logEvent({ k: 'note', c: 'customers', i: customerId, cu: customerId, x: `Call outcome: ${outcome}${mins ? ` · ${mins} min` : ''}${notes ? ` — ${notes.slice(0, 120)}` : ''}` });
    if (follow) save('tasks', { title: `Follow up call with ${c?.name || name || to}`, type: 'Call', source: 'Manual', status: 'open', due: addDays(new Date(), 1).toISOString(), customerId, assignee: S.member?.id || null });
    toast('Call logged');
  };
  return <Sheet close={close} title="Call" done={done} doneLabel="Log call">
    <div class="col gap16" style="align-items:center;padding:8px 0 4px">
      <div class="ico xl round" style="--c:var(--green)"><Icon name="phone" size={32} sw={2} /></div>
      <div class="tc"><div class="t2">{c?.name || name || 'Call'}</div><div class="muted tnum mt8" style="font-size:20px;letter-spacing:.02em;user-select:all">{to || 'No number on file'}</div></div>
      {to && <a class="btn filled lg" href={telHref(to)} style="--accent:var(--green);min-width:200px"><Icon name="phone" size={19} sw={2} /><span class="lbl">Call now</span></a>}
    </div>
    <div class="col gap12 mt16">
      <Field label="Outcome"><Segmented block options={['Connected', 'No answer', 'Voicemail', 'Wrong number']} value={outcome} onChange={setOutcome} /></Field>
      <Field label="Duration (minutes)"><Input type="number" min="0" value={mins} onChange={setMins} inputmode="numeric" /></Field>
      <Field label="Notes"><TextArea value={notes} onChange={setNotes} rows={3} placeholder="What was discussed?" /></Field>
      <div class="list"><div class="fr"><label>Follow-up task tomorrow</label><div class="grow" /><Toggle on={follow} onChange={setFollow} label="Create follow-up task" /></div></div>
    </div>
  </Sheet>;
}

// Send a queued (automated) message: Gmail if connected, otherwise open composer.
export async function sendQueued(m, { silent } = {}) {
  if (gmailReady()) {
    try {
      await gmailSend({ to: m.to, subject: m.subject, body: m.body, attachments: m.attach ? [{ filename: m.attach.filename, make: m.attach.make }] : [] });
      save('messages', { id: m.id, status: 'sent', via: 'gmail', sentAt: now() }, { silent: true });
      logEvent({ k: 'email', c: m.rc || 'customers', i: m.rid || m.customerId, cu: m.customerId, x: `Email: ${m.subject}` });
      if (!silent) toast('Sent', { icon: 'send', color: 'var(--accent)' });
      return true;
    } catch (e) { save('messages', { id: m.id, status: 'failed', error: e.message }, { silent: true }); if (!silent) toastError(e); return false; }
  }
  if (silent) return false;
  return composeEmail({ to: m.to, subject: m.subject, body: m.body, customerId: m.customerId, rc: m.rc, rid: m.rid, kind: m.kind, messageId: m.id, title: 'Send message' });
}
