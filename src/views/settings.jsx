import { h, Fragment } from 'preact';
import { useState, useMemo, useRef } from 'preact/hooks';
import { readSheet } from 'read-excel-file/universal';
import { S, useStore, list, get, save, saveSettings, savePrefs, can, COLS, trashed, restore, purge, events, whenSaved, NOUN, labelOf, logEvent, files } from '../store.js';
import { push, go } from '../nav.js';
import { Icon, ICON_CHOICES, APP_ICON } from '../icons.jsx';
import { Page, Sheet, Btn, IconBtn, Field, Input, TextArea, Select, NumInput, Slider, Segmented, Row, Pill, Empty, Ico, Section, FRow, Toggle, present, toast, toastError, confirmBox, Swatches, IconGrid, Drop, openMenu, MenuButton, fmtPhoneAU } from '../ui.jsx';
import { AddressField, Floating, ColorPop } from '../controls.jsx';
import { fmt, rel, uid, hashPin, isEmail, safeUrl, isoDay, sanitize, parseCSV, round2, addMonths, by, match } from '../util.js';
import { saveFile, xlsxBlob, brandMark, BRAND_DEFAULT, preparing } from '../files.js';
import { gmailReady } from '../comms.jsx';
import { runEngine, nextDueOf } from '../automation.js';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { web, webCfg, webReady, connectWebsite, disconnectWebsite, syncWebsite, WEBSITE } from '../web.js';
import { CUST_COLS } from './customers.jsx';
import { member } from './common.jsx';
import { ImportArt, FileArt } from '../art.jsx';

const st = () => S.settings || DEFAULT_SETTINGS;
const setS = (k) => (patch) => saveSettings({ [k]: { ...(st()[k] || {}), ...patch } });
const admin = () => can('settings', 2) && S.dbAdmin;

export function PreferencesRoot() {
  useStore();
  const b = st().business || {};
  const items = [
    [null, [{ v: 'prefBusiness', icon: 'building', c: 'var(--blue)', label: 'Business details', mod: 'settings' }, { v: 'prefMoney', icon: 'receipt', c: 'var(--green)', label: 'Quotes, invoices & tax', mod: 'settings' }, { v: 'prefPricebook', icon: 'tag', c: 'var(--teal)', label: 'Price book', mod: 'quotes' }]],
    ['Connections', [{ v: 'prefIntegrations', icon: 'link', c: 'var(--indigo)', label: 'Integrations', detail: [webReady() && 'Website', gmailReady() && 'Gmail'].filter(Boolean).join(' · '), mod: 'settings' }, { v: 'prefAutomations', icon: 'auto', c: 'var(--purple)', label: 'Automations & reminders', mod: 'settings' }, { v: 'prefTemplates', icon: 'mail', c: 'var(--blue)', label: 'Email templates', mod: 'settings' }, { v: 'prefWebform', icon: 'webform', c: 'var(--orange)', label: 'Website enquiry form', mod: 'pipeline' }]],
    ['Customise', [{ v: 'prefLists', icon: 'sliders', c: 'var(--gray)', label: 'Job types, icons & lists', mod: 'settings' }, { v: 'prefAppearance', icon: 'sun', c: 'var(--blue)', label: 'Appearance' }]],
    ['Security & data', [{ v: 'prefSecurity', icon: 'lock', c: 'var(--gray)', label: 'Passcode & security' }, { v: 'prefAudit', icon: 'clock', c: 'var(--brown)', label: 'History & audit log', mod: 'settings' }, { v: 'prefData', icon: 'archive', c: 'var(--teal)', label: 'Import, export & backup', mod: 'settings' }, { v: 'prefTrash', icon: 'trash', c: 'var(--red)', label: 'Recently deleted', mod: 'settings' }]],
  ];
  return <Page title="Settings" narrow>
    <button class="card pad row gap16 rise" style="width:100%;text-align:left" onClick={() => admin() && push('prefBusiness')}>{APP_ICON(56)}<div class="grow" style="min-width:0"><div class="t3 ellip">{b.name || 'Your business'}</div><div class="sub muted ellip">{[b.abn && `ABN ${b.abn}`, b.licence && `Licence ${b.licence}`].filter(Boolean).join(' · ') || 'Add your ABN and licence'}</div><div class="c1 muted mt8" style="margin-top:4px">{S.mode === 'cloud' ? 'Synced with your team in Claude' : S.ephemeral ? 'Not saved — storage unavailable' : 'Saved on this device'}</div></div><Icon name="chevR" size={16} style="color:var(--label3)" /></button>
    {items.map(([t, rows]) => { const r = rows.filter((x) => !x.mod || can(x.mod)); return r.length > 0 && <Section title={t}><div class="list">{r.map((x) => <Row icon={x.icon} ic={x.c} title={x.label} detail={x.detail} chevron onClick={() => push(x.v)} />)}</div></Section>; })}

  </Page>;
}
const Sub = ({ title, back, backLabel = 'Settings', children, actions }) => <Page title={title} back={back} backLabel={backLabel} narrow actions={actions} class="set-sub">{children}</Page>;
const TF = ({ label, value, onChange, type = 'text', placeholder = 'Add', disabled }) => <FRow label={label}><input class="fin" type={type === 'number' ? 'text' : type} inputMode={type === 'number' ? 'decimal' : type === 'tel' ? 'tel' : type === 'email' ? 'email' : undefined} value={value ?? ''} placeholder={placeholder} disabled={disabled ?? !admin()} maxLength={300} aria-label={typeof label === 'string' ? label : undefined} onChange={(e) => { const v = e.currentTarget.value; if (type === 'number') { const n = Number(v.replace(/[^\d.]/g, '')); if (Number.isFinite(n)) onChange(n); } else onChange(type === 'tel' ? fmtPhoneAU(v) : v); }} /></FRow>;

// Brand: the logo and colour that go on every quote, invoice and report, with a live preview of the document header.
const BRANDS = ['#0A84FF', '#5E5CE6', '#30B0C7', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#1D1D1F'];
async function logoData(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 360 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
function BrandCard({ b, set }) {
  const inp = useRef(), pick = useRef(), [open, setOpen] = useState(false), [over, setOver] = useState(false);
  const col = /^#[0-9a-f]{6}$/i.test(b.brand || '') ? b.brand : BRAND_DEFAULT, custom = !BRANDS.includes(col.toUpperCase()) && !BRANDS.includes(col);
  const take = async (f) => { if (!f || !/^image\//.test(f.type)) return toast('Choose an image file', { icon: 'warn', color: 'var(--orange)' }); try { set({ logo: await logoData(f) }); toast('Logo updated', { icon: 'photo' }); } catch (e) { toastError(e); } };
  const ed = admin();
  return <div class="card brand-card">
    <div class="brand-prev" aria-label="How your documents start">
      <div class="bp-paper"><div class="bp-head"><img class="bp-logo" src={brandMark(b)} alt="" /><div class="bp-biz"><b>{b.name || 'Your business'}</b><span>{[b.phone, b.email].filter(Boolean).join(' · ') || 'Phone · email'}</span></div><div class="bp-title"><b>Tax Invoice</b><span>INV-1001</span></div></div>
        <div class="bp-band" style={`--b:${col}`}><span>Amount due</span><b>$279.00</b></div><i class="bp-l" /><i class="bp-l s" /></div>
    </div>
    <div class="brand-ctl">
      <div class={`brand-logo ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); ed && take(e.dataTransfer.files[0]); }}>
        <img src={brandMark(b)} alt="Logo" />
        <div class="grow"><div class="head">Logo</div><div class="muted sub">{b.logo ? 'On every quote, invoice and report' : 'PNG or JPG, square or wide'}</div></div>
        {ed && <div class="row gap8"><Btn kind="gray" size="sm" onClick={() => inp.current.click()}>{b.logo ? 'Replace' : 'Upload'}</Btn>{b.logo && <IconBtn icon="trash" label="Remove logo" onClick={() => set({ logo: null })} />}</div>}
        <input ref={inp} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => { const f = e.currentTarget.files[0]; e.currentTarget.value = ''; take(f); }} />
      </div>
      <div class="brand-col"><div class="head">Brand colour</div>
        <div class="swatches">{BRANDS.map((c) => <button type="button" class={`swatch ${col.toUpperCase() === c ? 'on' : ''}`} style={`--c:${c}`} aria-label={c} aria-pressed={col.toUpperCase() === c} disabled={!ed} onClick={() => set({ brand: c })} />)}
          <button ref={pick} type="button" class={`swatch pick ${custom ? 'on' : ''}`} style={custom ? `--c:${col}` : ''} aria-label="Choose any colour" disabled={!ed} onClick={() => setOpen(!open)} />
          <Floating anchor={pick} open={open} onClose={() => setOpen(false)} label="Brand colour" class="pop-cpk"><ColorPop value={col} onChange={(hx) => set({ brand: hx })} /></Floating></div></div>
    </div>
  </div>;
}
function PrefBusiness(p) {
  useStore(); const b = st().business || {}; const set = setS('business');
  return <Sub title="Business details" {...p}>
    <Section title="Brand"><BrandCard b={b} set={set} /></Section>
    <Section title="Details"><div class="list">
      <TF label="Trading name" placeholder="PestX" value={b.name} onChange={(v) => set({ name: v })} /><TF label="Legal name" placeholder="e.g. PestX Pty Ltd" value={b.legalName} onChange={(v) => set({ legalName: v })} /><TF label="ABN" placeholder="11 digits" value={b.abn} onChange={(v) => set({ abn: v })} /><TF label="Contractor licence" placeholder="Licence number" value={b.licence} onChange={(v) => set({ licence: v })} />
    </div></Section>
    <Section title="Contact"><div class="list"><TF label="Email" placeholder="hello@business.com.au" type="email" value={b.email} onChange={(v) => (!v || isEmail(v) ? set({ email: v }) : toast('Check the email', { icon: 'warn', color: 'var(--orange)' }))} /><TF label="Phone" placeholder="07 3000 0000" type="tel" value={b.phone} onChange={(v) => set({ phone: v })} /><TF label="Website" placeholder="business.com.au" value={b.website} onChange={(v) => set({ website: v })} /></div></Section>
    <Section title="Business address" footer="Printed in full on every quote, invoice, receipt and report."><div class="card pad"><AddressField value={b.address} onChange={(v) => set({ address: v })} disabled={!admin()} /></div></Section>
  </Sub>;
}
function SliderRow({ label, value, onChange, min, max, step, unit }) {
  const [v, setV] = useState(value);
  const t = useRef();
  return <div class="fr" style="flex-wrap:wrap;row-gap:0;padding-top:12px;padding-bottom:10px;min-height:0"><label style="min-width:0" class="grow">{label}</label><span class="tnum muted">{v} {unit}</span><div style="flex-basis:100%"><Slider value={v} min={min} max={max} step={step} label={label} format={(x) => `${x} ${unit}`} disabled={!admin()} onChange={(x) => { setV(x); clearTimeout(t.current); t.current = setTimeout(() => onChange(x), 400); }} /></div></div>;
}
function PrefMoney(p) {
  useStore(); const t = st().terms || {}, tx = st().tax || {}, n = st().numbering || {};
  return <Sub title="Quotes, invoices & tax" {...p}>
    <Section title="Tax"><div class="list"><TF label="Tax name" value={tx.name} onChange={(v) => setS('tax')({ name: v })} /><TF label="Rate (%)" type="number" value={tx.rate} onChange={(v) => setS('tax')({ rate: Math.max(0, Math.min(30, v)) })} /></div></Section>
    <Section title="Numbering"><div class="list"><TF label="Job prefix" value={n.job} onChange={(v) => setS('numbering')({ job: v })} /><TF label="Quote prefix" value={n.quote} onChange={(v) => setS('numbering')({ quote: v })} /><TF label="Invoice prefix" value={n.invoice} onChange={(v) => setS('numbering')({ invoice: v })} /></div></Section>
    <Section title="Defaults"><div class="list"><TF label="Quotes valid for (days)" type="number" value={t.quoteValidDays} onChange={(v) => setS('terms')({ quoteValidDays: v })} /><TF label="Invoices due in (days)" type="number" value={t.invoiceDueDays} onChange={(v) => setS('terms')({ invoiceDueDays: v })} /><TF label="Bank details" value={t.bank} onChange={(v) => setS('terms')({ bank: v })} placeholder="BSB 000-000 · Acc 0000 0000" /></div></Section>
    <Section title="Quote terms"><div class="card pad"><TextArea rows={4} value={t.quoteTerms} disabled={!admin()} onChange={(x) => setS('terms')({ quoteTerms: x })} label="Quote terms" /></div></Section>
    <Section title="Invoice terms"><div class="card pad"><TextArea rows={3} value={t.invoiceTerms} disabled={!admin()} onChange={(x) => setS('terms')({ invoiceTerms: x })} label="Invoice terms" /></div></Section>
  </Sub>;
}
function PrefPricebook(p) {
  useStore(); const [q, setQ] = useState('');
  const items = list('pricebook').filter((x) => match(q, x.name, x.category)).sort(by((x) => (x.category || '') + x.name));
  return <Sub title="Price book" {...p} actions={can('quotes', 2) && <IconBtn icon="plus" label="Add item" onClick={() => present(PBSheet, {})} />}>
    <div class="toolbar"><input class="input search" placeholder="Search items" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
    <div class="list">{items.map((x) => <Row title={x.name} sub={`${x.category || 'Item'}${x.cost ? ` · cost $${x.cost}` : ''}`} detail={<span class="tnum">${x.price}/{x.unit}</span>} onClick={() => can('quotes', 2) && present(PBSheet, { id: x.id })} />)}</div>
  </Sub>;
}
function PBSheet({ close, id }) {
  const prev = get('pricebook', id);
  const [v, setV] = useState(prev ? { ...prev } : { name: '', unit: 'ea', price: 0, cost: 0, category: 'Materials' });
  return <Sheet close={close} title={prev ? 'Edit Item' : 'New Item'} size="sm" done={() => { try { save('pricebook', v); } catch (e) { toastError(e); return false; } }} doneLabel="Save" footer={prev && <Btn kind="danger" icon="trash" onClick={() => { save('pricebook', { id, deleted: true }); close(); }}>Delete</Btn>}>
    <div class="col gap12"><Field label="Name"><Input value={v.name} onChange={(x) => setV({ ...v, name: x })} autofocus /></Field><div class="form-grid"><Field label="Price (ex GST)"><Input type="number" min="0" step="0.01" value={v.price} onChange={(x) => setV({ ...v, price: x })} /></Field><Field label="Unit"><Select value={v.unit} onChange={(x) => setV({ ...v, unit: x })} options={['ea', 'hr', 'm', 'lot', 'day']} /></Field><Field label="Your cost"><Input type="number" min="0" step="0.01" value={v.cost} onChange={(x) => setV({ ...v, cost: x })} /></Field><Field label="Category"><Select value={v.category} onChange={(x) => setV({ ...v, category: x })} options={['Labour', 'Materials', 'Packages', 'Testing', 'Other']} /></Field></div></div>
  </Sheet>;
}

// The PestX website: bookings made there are filed here as a customer, a site and a scheduled job.
function WebsiteCard({ Card }) {
  useStore(); const cfg = webCfg(), on = webReady(), host = (() => { try { return new URL(cfg.url || WEBSITE).host; } catch { return ''; } })();
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn, okMsg) => { setBusy(true); try { const n = await fn(); toast(typeof okMsg === 'function' ? okMsg(n) : okMsg, { icon: 'webform', color: 'var(--blue)' }); } catch (e) { toast(e.message || 'Could not reach the website', { icon: 'warn', color: 'var(--red)', duration: 5200 }); } setBusy(false); };
  const status = on ? (web.error ? web.error : `Connected to ${host}${web.lastSync ? ` · checked ${rel(web.lastSync).toLowerCase()}` : ''}`) : 'Bookings made on your website become customers, sites and scheduled jobs here';
  return <Card icon="webform" c="var(--blue)" title="PestX website" status={status}>
    {on ? <>
      <div class="c1 muted">Each booking is matched to an existing customer by phone or email, or added as a new one, with a site at the address given and a job on the day and time they asked for. Their photos land on the job.</div>
      <div class="row"><span class="grow sub">Add a call-to-confirm task for each booking</span><Toggle on={st().automations?.webformTask !== false} disabled={!admin()} onChange={(v) => setS('automations')({ webformTask: v })} label="Call-to-confirm task" /></div>
      <div class="row wrap">
        <Btn kind="tinted" size="sm" icon="refresh" disabled={busy || web.busy} onClick={() => run(() => syncWebsite({ manual: true }), (n) => (n ? `${n} new booking${n > 1 ? 's' : ''} filed` : 'No new bookings'))}>{busy || web.busy ? 'Checking…' : 'Check now'}</Btn>
        {admin() && <Btn kind="gray" size="sm" icon="link" onClick={async () => { const l = `${location.origin}${location.pathname}#connect=${cfg.key}${cfg.url ? `&site=${encodeURIComponent(cfg.url)}` : ''}`; try { await navigator.clipboard.writeText(l); toast('Link copied — open it on the other device'); } catch { toast('Copy is not available here', { icon: 'info', color: 'var(--blue)' }); } }}>Copy link for another device</Btn>}
        {admin() && <Btn kind="gray" size="sm" icon="x" onClick={async () => { if (await confirmBox({ title: 'Disconnect the website?', message: 'Bookings will wait on the website until you connect again. Nothing already filed here changes.', ok: 'Disconnect', destructive: true })) { disconnectWebsite(); toast('Website disconnected', { icon: 'info', color: 'var(--blue)' }); } }}>Disconnect</Btn>}
      </div>
    </> : <>
      <div class="row"><input class="input grow" placeholder="Connection code" value={code} disabled={!admin() || busy} autocomplete="off" autocapitalize="off" spellcheck={false} aria-label="Connection code" onInput={(e) => setCode(e.currentTarget.value)} /><Btn kind="tinted" disabled={!admin() || busy || code.trim().length < 16} onClick={() => run(() => connectWebsite(code), (n) => (n ? `Connected · ${n} booking${n > 1 ? 's' : ''} collected` : 'Connected to the PestX website'))}>{busy ? 'Connecting…' : 'Connect'}</Btn></div>
      <div class="c1 muted">Open your connection link once on each phone or computer, or paste the code here. The code is the key to your booking inbox, so keep it private.</div>
    </>}
  </Card>;
}
function PrefIntegrations(p) {
  useStore(); const ig = st().integrations || {}, pay = st().payments || {};
  const [link, setLink] = useState(pay.stripeLink || '');
  const mcp = !!S.caps.mcp;
  const Card = ({ icon, c, title, status, children }) => <div class="card pad col gap12 rise"><div class="row gap12"><Ico name={icon} c={c} size="lg" /><div class="grow"><div class="head" style="font-size:16px">{title}</div><div class="c1 muted">{status}</div></div></div>{children}</div>;
  return <Sub title="Integrations" {...p}>
    <div class="col gap16">
      <WebsiteCard Card={Card} />
      <Card icon="mail" c="var(--red)" title="Gmail" status={gmailReady() ? 'Connected — quotes, invoices, reminders and reports send from your Gmail' : mcp ? 'Available through your Claude connectors' : 'Open PestX Flow in Claude with the Gmail connector to send email directly'}>
        <div class="row"><span class="grow sub">Send email through Gmail</span><Toggle on={!!ig.gmail} disabled={!mcp || !admin()} onChange={(v) => setS('integrations')({ gmail: v })} label="Use Gmail" /></div>
        {ig.gmail && mcp && <div class="row"><span class="grow sub">Send automated emails without asking</span><Toggle on={!!st().automations?.autoSendEmail} onChange={(v) => setS('automations')({ autoSendEmail: v })} label="Auto-send" /></div>}
        {ig.gmail && mcp && <Btn kind="gray" size="sm" icon="send" onClick={async () => { const { gmailSend } = await import('../comms.jsx'); const to = S.member?.email || st().business?.email; if (!to) return toast('Add your email to your profile first', { icon: 'warn', color: 'var(--orange)' }); try { await gmailSend({ to, subject: 'PestX Flow test email', body: 'Gmail is connected to PestX Flow.' }); toast('Test email sent', { icon: 'send' }); } catch (e) { toastError(e); } }}>Send a test email</Btn>}
      </Card>
      <Card icon="creditcard" c="var(--indigo)" title="Card payments (Stripe)" status={pay.stripeLink ? 'Payment link added to every invoice and email' : 'Paste a Stripe Payment Link where customers choose the amount'}>
        <div class="row"><input class="input grow" placeholder="https://buy.stripe.com/…" value={link} disabled={!admin()} onInput={(e) => setLink(e.currentTarget.value)} /><Btn kind="tinted" disabled={!admin()} onClick={() => { const u = link ? safeUrl(link) : ''; if (link && !/^https:\/\/(buy\.stripe\.com|checkout\.stripe\.com|pay\.stripe\.com)\//.test(u)) return toast('Use a Stripe payment link (https://buy.stripe.com/…)', { icon: 'warn', color: 'var(--orange)' }); saveSettings({ payments: { ...pay, stripeLink: u } }); toast(u ? 'Payment link saved' : 'Removed'); }}>Save</Btn></div>
        <div class="c1 muted">In Stripe: Payment Links → New → “Let customers choose what to pay”. PestX Flow adds the invoice number and customer email to the link so payments match up in Stripe.</div>
      </Card>
      <Card icon="table" c="var(--blue)" title="Xero" status={ig.xeroLastExport ? `Last export ${rel(ig.xeroLastExport)}` : 'Export invoices, bills and contacts in Xero’s import format'}>
        <div class="list"><TF label="Sales account code" value={ig.xeroAccount} onChange={(v) => setS('integrations')({ xeroAccount: v })} /><TF label="Sales tax type" value={ig.xeroTax} onChange={(v) => setS('integrations')({ xeroTax: v })} /><TF label="Expense account code" value={ig.xeroExpenseAccount} onChange={(v) => setS('integrations')({ xeroExpenseAccount: v })} /></div>
        <div class="row wrap"><Btn kind="gray" size="sm" icon="receipt" onClick={() => go('invoices')}>Export invoices</Btn><Btn kind="gray" size="sm" icon="cart" onClick={() => go('money')}>Export bills</Btn><Btn kind="gray" size="sm" icon="people" onClick={async () => { const { xeroContactsCSV } = await import('../files.js'); saveFile(`Xero contacts ${isoDay()}.csv`, xeroContactsCSV(list('customers'))); setS('integrations')({ xeroLastExport: new Date().toISOString() }); }}>Export contacts</Btn></div>
        <div class="c1 muted">In Xero: Business → Invoices → Import, then upload the file.</div>
      </Card>
      <Card icon="table" c="var(--green)" title="QuickBooks Online" status="Export invoices and customers in QuickBooks’ import format">
        <div class="list"><TF label="Product / service" value={ig.qbIncome} onChange={(v) => setS('integrations')({ qbIncome: v })} /></div>
        <div class="row wrap"><Btn kind="gray" size="sm" icon="receipt" onClick={() => go('invoices')}>Export invoices</Btn><Btn kind="gray" size="sm" icon="people" onClick={async () => { const { qboCustomersCSV } = await import('../files.js'); saveFile(`QuickBooks customers ${isoDay()}.csv`, qboCustomersCSV(list('customers'))); }}>Export customers</Btn></div>
      </Card>
      <Card icon="message" c="var(--green)" title="Calls & SMS" status="Uses your phone’s Phone and Messages apps — every call and message is logged to the customer timeline">
        <div class="c1 muted">On iPhone, tap Call or Message on any customer or job. On a computer, the number is shown so you can call from your phone.</div>
      </Card>
    </div>
  </Sub>;
}
function PrefAutomations(p) {
  useStore(); const a = st().automations || {}, r = st().reminders || {};
  const T = ({ k, label, sub }) => <div class="fr"><div class="grow" style="padding:6px 0"><div>{label}</div>{sub && <div class="c1 muted">{sub}</div>}</div><Toggle on={a[k] !== false} disabled={!admin()} onChange={(v) => setS('automations')({ [k]: v })} label={label} /></div>;
  const days = (k, v) => { const arr = String(v).split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0 && x < 366).slice(0, 6); setS('reminders')({ [k]: arr }); };
  return <Sub title="Automations" {...p} actions={<Btn kind="plain" onClick={async () => { await runEngine(true); toast('Automations checked', { icon: 'auto', color: 'var(--purple)' }); }}>Run now</Btn>}>
    <Section title="Reminders & follow-ups" footer="Reminder emails go to your outbox, or send automatically if Gmail auto-send is on."><div class="list">
      <T k="serviceReminders" label="Service reminders" sub={`Task + email ${r.serviceLeadDays ?? 30} days before an asset or site is due`} />
      <T k="quoteFollowUp" label="Auto quote follow-up" sub={`After ${(r.quoteFollowUps || [3, 7]).join(' and ')} days with no response`} />
      <T k="invoiceChasing" label="Auto invoice chasing" sub={`At ${(r.invoiceChase || [1, 7, 14]).join(', ')} days overdue; call task at 14+`} />
      <T k="receipts" label="Automated receipts" sub="Email a PDF receipt when a payment is recorded" />
      <T k="dealFollowUp" label="Pipeline auto follow-up" sub="Task when a deal’s follow-up date arrives" />
      <T k="expiryAlerts" label="Auto expiry alerts" sub="Documents, licences and training" />
    </div></Section>
    <Section title="Automatic tasks"><div class="list">
      <T k="jobCompleteInvoiceTask" label="Invoice reminder when a job is completed" /><T k="wonDealJobTask" label="Schedule-work task when a deal is won" /><T k="webformTask" label="Call-back task for website enquiries" /><T k="welcomeTask" label="Welcome task for new customers" />
    </div></Section>
    <Section title="Timing"><div class="list">
      <SliderRow label="Service reminder lead time" value={r.serviceLeadDays ?? 30} min={7} max={90} step={1} unit="days" onChange={(v) => setS('reminders')({ serviceLeadDays: v })} />
      <FRow label="Quote follow-up days"><input class="fin" defaultValue={(r.quoteFollowUps || []).join(', ')} disabled={!admin()} onChange={(e) => days('quoteFollowUps', e.currentTarget.value)} /></FRow>
      <FRow label="Invoice chase days"><input class="fin" defaultValue={(r.invoiceChase || []).join(', ')} disabled={!admin()} onChange={(e) => days('invoiceChase', e.currentTarget.value)} /></FRow>
      <SliderRow label="Expiry warning" value={r.expiryLeadDays ?? 30} min={7} max={120} step={1} unit="days" onChange={(v) => setS('reminders')({ expiryLeadDays: v })} />
      <TF label="Default service interval (months)" type="number" value={r.defaultServiceMonths} onChange={(v) => setS('reminders')({ defaultServiceMonths: v })} />
    </div></Section>
  </Sub>;
}
function PrefTemplates(p) {
  useStore(); const t = st().templates || {};
  const names = { quote: 'Send quote', invoice: 'Send invoice', chase: 'Overdue reminder', receipt: 'Payment receipt', followUp: 'Quote follow-up', reminder: 'Service reminder', welcome: 'Welcome' };
  return <Sub title="Email templates" {...p}>
    <p class="sub muted mb16">Placeholders: {'{{first}} {{customer}} {{business}} {{number}} {{total}} {{balance}} {{due}} {{expiry}} {{paylink}} {{asset}} {{site}} {{date}} {{sender}} {{phone}}'}</p>
    {Object.keys(names).map((k) => <Section title={names[k]}><div class="card pad col gap8"><input class="input" value={t[k]?.subject} disabled={!admin()} maxLength={300} onChange={(e) => saveSettings({ templates: { ...t, [k]: { ...t[k], subject: e.currentTarget.value } } })} aria-label="Subject" /><TextArea rows={5} value={t[k]?.body} disabled={!admin()} onChange={(x) => saveSettings({ templates: { ...t, [k]: { ...t[k], body: x } } })} label="Body" /></div></Section>)}
  </Sub>;
}
function PrefWebform(p) {
  const b = st().business || {};
  const code = `<form id="pestx-enquiry" style="display:grid;gap:10px;max-width:420px;font-family:-apple-system,system-ui,sans-serif">\n  <input name="Name" placeholder="Name" required style="padding:12px;border-radius:10px;border:1px solid #d2d2d7">\n  <input name="Email" type="email" placeholder="Email" required style="padding:12px;border-radius:10px;border:1px solid #d2d2d7">\n  <input name="Phone" type="tel" placeholder="Phone" style="padding:12px;border-radius:10px;border:1px solid #d2d2d7">\n  <textarea name="Message" placeholder="How can we help?" rows="4" style="padding:12px;border-radius:10px;border:1px solid #d2d2d7"></textarea>\n  <button style="padding:12px;border-radius:999px;border:0;background:#0071e3;color:#fff;font-weight:600">Request a quote</button>\n</form>\n<script>\n// Opens the visitor's email app with the enquiry already written, addressed to you. Works on any website.\ndocument.getElementById('pestx-enquiry').addEventListener('submit', function (e) {\n  e.preventDefault();\n  var f = e.target, v = function (n) { return (f.elements[n].value || '').trim(); };\n  var body = 'Name: ' + v('Name') + '\\nEmail: ' + v('Email') + '\\nPhone: ' + v('Phone') + '\\nMessage: ' + v('Message');\n  location.href = 'mailto:${b.email || 'you@example.com'}?subject=' + encodeURIComponent('Website enquiry from ' + v('Name')) + '&body=' + encodeURIComponent(body);\n});\n</script>`;
  return <Sub title="Website enquiry form" {...p}>
    <div class="card pad col gap12"><div class="head">How it works</div><ol class="sub" style="margin:0;padding-left:18px;--lh:1.6"><li>Paste this form into your website (or use your site builder’s form pointed at {b.email || 'your email'}).</li><li>When an enquiry email arrives, open Pipeline → ⋯ → <b>Add web enquiry</b> and paste it.</li><li>PestX Flow creates the deal and a one-hour call-back task automatically.</li></ol></div>
    <Section title="Embed code"><div class="code">{code}</div><div class="row mt12"><Btn kind="tinted" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(code); toast('Copied'); } catch { toast('Select the code to copy', { icon: 'info', color: 'var(--blue)' }); } }}>Copy code</Btn><Btn kind="gray" icon="webform" onClick={async () => { const { EnquirySheet } = await import('./pipeline.jsx'); const pid = list('pipelines')[0]?.id; if (pid) present(EnquirySheet, { pipelineId: pid }); }}>Add an enquiry now</Btn></div></Section>
  </Sub>;
}
function ListEditor({ k, title, withIcon, withMonths }) {
  useStore(); const arr = st()[k] || [];
  const isObj = typeof arr[0] === 'object';
  const upd = (next) => saveSettings({ [k]: next });
  const [txt, setTxt] = useState('');
  return <Section title={title}><div class="list">
    {arr.map((x, i) => <div class="lr" style="gap:10px">
      {withIcon && <button aria-label="Change icon" onClick={(e) => openMenu(e, ICON_CHOICES.map((n) => ({ label: n, icon: n, onClick: () => upd(arr.map((y, j) => (j === i ? { ...y, icon: n } : y))) })))}><Ico name={x.icon} c={x.color || 'var(--indigo)'} /></button>}
      {withIcon && x.color && <button class="dot" style={`--c:${x.color};width:16px;height:16px`} aria-label="Change colour" onClick={(e) => openMenu(e, ['var(--blue)', 'var(--green)', 'var(--orange)', 'var(--red)', 'var(--purple)', 'var(--pink)', 'var(--teal)', 'var(--indigo)', 'var(--yellow)', 'var(--gray)'].map((c) => ({ label: c.replace(/var\(--|\)/g, ''), onClick: () => upd(arr.map((y, j) => (j === i ? { ...y, color: c } : y))) })))} />}
      <input class="grow" style="border:0;background:none;height:32px;font-size:var(--fs-body)" value={isObj ? x.name : x} maxLength={60} disabled={!admin()} onChange={(e) => upd(arr.map((y, j) => (j === i ? (isObj ? { ...y, name: e.currentTarget.value } : e.currentTarget.value) : y)))} aria-label="Name" />
      {withMonths && <span class="row c1 muted" style="gap:4px">every<NumInput value={x.months} min={1} max={120} decimals={0} align="right" style="width:58px;height:30px" label="Months" onChange={(n) => n !== '' && upd(arr.map((y, j) => (j === i ? { ...y, months: n || 12 } : y)))} />mo</span>}
      {admin() && <IconBtn icon="minusCircle" size={18} label="Remove" style="color:var(--red)" onClick={() => upd(arr.filter((_, j) => j !== i))} />}
    </div>)}
    {admin() && <div class="lr"><input class="grow input" placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}`} value={txt} onInput={(e) => setTxt(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && txt.trim()) { upd([...arr, isObj || withIcon ? { name: txt.trim(), icon: 'ant', color: 'var(--blue)', months: 12 } : txt.trim()]); setTxt(''); } }} /><Btn size="sm" kind="tinted" disabled={!txt.trim()} onClick={() => { upd([...arr, isObj || withIcon ? { name: txt.trim(), icon: 'bolt', color: 'var(--blue)', months: 12 } : txt.trim()]); setTxt(''); }}>Add</Btn></div>}
  </div></Section>;
}
const PrefLists = (p) => <Sub title="Lists & icons" {...p}><ListEditor k="jobTypes" title="Job types" withIcon /><ListEditor k="taskTypes" title="Task types" withIcon /><ListEditor k="assetTypes" title="Asset types" withIcon withMonths /><ListEditor k="customerTypes" title="Customer types" /><ListEditor k="leadSources" title="Lead sources" /><ListEditor k="expenseCategories" title="Expense categories" /></Sub>;
function CustomSwatch({ cur, custom }) {
  const ref = useRef(), [open, setOpen] = useState(false);
  return <><button ref={ref} type="button" class={`swatch pick ${custom ? 'on' : ''}`} style={custom ? `--c:${cur}` : ''} aria-label="Choose any colour" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} />
    <Floating anchor={ref} open={open} onClose={() => setOpen(false)} label="Choose a colour" class="pop-cpk"><ColorPop value={custom ? cur : '#5E5CE6'} onChange={(hx) => savePrefs({ accent: hx })} /></Floating></>;
}
function PrefAppearance(p) {
  useStore();
  const acc = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'mint', 'teal', 'cyan', 'brown', 'graphite'];
  const cur = S.prefs.accent || 'blue', custom = /^#[0-9a-f]{6}$/i.test(cur);
  return <Sub title="Appearance" {...p}>
    <Section title="Theme"><div class="card pad"><Segmented block options={[{ value: 'auto', label: 'Automatic', icon: 'display' }, { value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }]} value={S.prefs.theme || 'light'} onChange={(v) => savePrefs({ theme: v })} size="lg" /></div></Section>
    <Section title="Accent colour">
      <div class="card pad"><div class="swatches">{acc.map((a) => <button class={`swatch ${cur === a ? 'on' : ''}`} style={`--c:var(--${a})`} aria-label={a} aria-pressed={cur === a} onClick={() => savePrefs({ accent: a })} />)}
        <CustomSwatch cur={cur} custom={custom} />
      </div></div>
    </Section>
    <Section title="Density"><div class="card pad"><Segmented block options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} value={S.prefs.density === 'compact' ? 'compact' : 'comfortable'} onChange={(v) => savePrefs({ density: v })} size="lg" /></div></Section>
    <Section title="Motion"><div class="card pad"><Segmented block options={[{ value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }]} value={S.prefs.motion === 'reduced' ? 'reduced' : 'full'} onChange={(v) => savePrefs({ motion: v })} size="lg" /></div></Section>
  </Sub>;
}
function PrefSecurity(p) {
  useStore();
  const setPin = () => present(PinSheet, {});
  return <Sub title="Passcode & security" {...p}>
    <Section footer="Locks the app after a few minutes idle."><div class="list">
      <Row icon="lock" ic="var(--gray)" title={S.prefs.pinHash ? 'Change passcode' : 'Turn passcode on'} chevron onClick={setPin} />
      {S.prefs.pinHash && <Row icon="xCircle" ic="var(--red)" title={<span style="color:var(--red)">Turn passcode off</span>} onClick={async () => { if (await confirmBox({ title: 'Turn off passcode?', ok: 'Turn off', destructive: true })) { savePrefs({ pinHash: null, pinSalt: null }); toast('Passcode off'); } }} />}
      {S.prefs.pinHash && <FRow label="Auto-lock"><Select inline value={S.prefs.autoLock ?? 5} onChange={(v) => savePrefs({ autoLock: v })} label="Auto-lock" options={[[1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [60, '1 hour'], [0, 'Never']].map(([v, l]) => ({ value: v, label: l }))} /></FRow>}
    </div></Section>
    <Section title="How your data is protected"><div class="card pad col gap12 sub">
      {[['shield', 'Access is by invitation', 'Only people you share PestX Flow with in Claude can open it. Each person’s role controls what they see and change.'], ['lock', 'Admin-only settings', 'Business settings, team and permissions can only be changed by owners and editors.'], ['checkCircle', 'Every change is recorded', 'Who changed what and when is kept in the audit log and on each record’s timeline.'], ['trash', 'Nothing disappears by accident', 'Deleted items go to Recently deleted and can be restored.'], ['warn', 'Safe files and exports', 'Uploads are limited to documents and images up to 20 MB. Spreadsheet exports are protected against formula injection.']].map(([ic, t, d]) => <div class="row gap12" style="align-items:flex-start"><Ico name={ic} c="var(--green)" soft /><div><div style="font-weight:600">{t}</div><div class="muted c1" style="font-size:13px">{d}</div></div></div>)}
    </div></Section>
    {S.mode === 'local' && can('team', 3) && list('team').length > 1 && <Section title="View as a team member"><div class="list">{list('team').map((m) => <Row title={m.name} sub={m.role} detail={(S.prefs.viewAs || '') === m.id || (!S.prefs.viewAs && m.role === 'Owner') ? <Icon name="check" size={18} style="color:var(--accent-ink)" /> : null} onClick={async () => { await savePrefs({ viewAs: m.role === 'Owner' ? null : m.id }); const { resolveMember } = await import('../store.js'); resolveMember(); toast(`Viewing as ${m.name}`, { icon: 'eye' }); }} />)}</div></Section>}
  </Sub>;
}
function PinSheet({ close }) {
  const [a, setA] = useState(''), [b, setB] = useState('');
  return <Sheet close={close} title="Set passcode" size="sm" done={async () => { if (!/^\d{6}$/.test(a)) { toast('Use 6 digits', { icon: 'warn', color: 'var(--orange)' }); return false; } if (a !== b) { toast('Passcodes don’t match', { icon: 'warn', color: 'var(--orange)' }); return false; } const salt = uid(); await savePrefs({ pinHash: await hashPin(a, salt), pinSalt: salt, autoLock: S.prefs.autoLock ?? 5 }); toast('Passcode on', { icon: 'lock' }); }} doneLabel="Save">
    <div class="col gap12"><Field label="New 6-digit passcode"><Input type="password" inputmode="numeric" maxLength={6} value={a} onChange={(x) => setA(x.replace(/\D/g, ''))} autofocus autocomplete="new-password" /></Field><Field label="Confirm"><Input type="password" inputmode="numeric" maxLength={6} value={b} onChange={(x) => setB(x.replace(/\D/g, ''))} autocomplete="new-password" /></Field></div>
  </Sheet>;
}
function PrefAudit(p) {
  useStore(); const [q, setQ] = useState('');
  const ev = events().filter((e) => match(q, e.x, member(e.u)?.name)).slice(0, 400);
  return <Sub title="History & audit log" {...p}>
    <div class="toolbar"><input class="input search" placeholder="Search history" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
    {ev.length ? <div class="list">{ev.map((e) => <Row title={e.x} sub={`${rel(e.t)} · ${fmt(e.t)} ${new Date(e.t).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}${e.u ? ' · ' + (member(e.u)?.name || '') : ''}`} />)}</div> : <Empty icon="clock" title="No history yet" />}
  </Sub>;
}
function PrefTrash(p) {
  useStore();
  const items = COLS.flatMap((c) => trashed(c).map((r) => ({ c, r }))).sort(by((x) => x.r.deletedAt || '', -1));
  return <Sub title="Recently deleted" {...p}>
    {items.length ? <div class="list">{items.slice(0, 300).map(({ c, r }) => <Row title={labelOf(c, r) || NOUN[c]} sub={`${NOUN[c]} · deleted ${rel(r.deletedAt)}`} detail={<span class="row"><Btn size="sm" kind="tinted" onClick={() => { restore(c, r.id); toast('Restored', { icon: 'undo' }); }}>Restore</Btn>{can('settings', 3) && <IconBtn icon="trash" size={17} label="Delete forever" style="color:var(--red)" onClick={async () => { if (await confirmBox({ title: 'Delete forever?', message: 'This can’t be undone.', ok: 'Delete', destructive: true })) purge(c, r.id); }} />}</span>} />)}</div> : <Empty icon="trash" title="Nothing deleted" message="Deleted customers, jobs and other records appear here." />}
  </Sub>;
}
function PrefData(p) {
  useStore(); const [busy, setBusy] = useState(0);
  const total = COLS.reduce((s, c) => s + list(c).length, 0);
  const backup = async () => { const data = { app: 'circuit', version: 1, exportedAt: new Date().toISOString(), settings: S.settings, data: Object.fromEntries(COLS.map((c) => [c, list(c)])) }; await saveFile(`PestX Flow backup ${isoDay()}.json`, JSON.stringify(data)); };
  const excel = async () => { try { await preparing('your workbook', async () => { const sheets = [{ sheet: 'Customers', columns: CUST_COLS, rows: list('customers') }, ...['contacts', 'sites', 'assets', 'jobs', 'quotes', 'invoices', 'expenses', 'tasks', 'deals'].map((c) => { const rows = list(c); const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !['items', 'payments', 'checklist', 'attachments', 'history', 'values', 'stageHistory', 'quals', 'training', 'time', 'perms'].includes(k)).slice(0, 30); return { sheet: c[0].toUpperCase() + c.slice(1), columns: keys.map((k) => ({ label: k, get: (r) => (typeof r[k] === 'object' && r[k] ? JSON.stringify(r[k]) : r[k]) })), rows }; })]; await saveFile(`PestX Flow export ${isoDay()}.xlsx`, await xlsxBlob(sheets)); }); } catch (e) { toastError(e); } };
  const restoreFile = async (fl) => {
    const f = fl[0]; if (!f) return;
    if (f.size > 30 * 1048576) return toast('Backup too large', { icon: 'warn', color: 'var(--orange)' });
    try {
      const j = JSON.parse(await f.text());
      if (j?.app !== 'circuit' || typeof j.data !== 'object') throw new Error('That isn’t a PestX Flow backup file');
      if (!(await confirmBox({ title: 'Restore this backup?', message: `Adds or updates ${Object.values(j.data).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0)} records from ${fmt(j.exportedAt)}. Existing records with the same ID are replaced.`, ok: 'Restore' }))) return;
      setBusy(0.01); let n = 0, tot = 0; for (const c of COLS) tot += (j.data[c] || []).length;
      for (const c of COLS) for (const r of (Array.isArray(j.data[c]) ? j.data[c] : []).slice(0, 25000)) { const clean = sanitize(r); if (clean?.id && typeof clean.id === 'string' && /^[\w.~:@+-]{1,120}$/.test(clean.id)) { try { save(c, clean, { silent: true, skipHooks: true }); } catch {} } if (++n % 40 === 0) { setBusy(n / tot); await new Promise((r2) => setTimeout(r2, 0)); } }
      if (j.settings && admin()) saveSettings(sanitize(j.settings));
      await whenSaved(); setBusy(0); logEvent({ k: 'auto', c: 'customers', x: `Restored backup from ${fmt(j.exportedAt)}` }); toast('Backup restored');
    } catch (e) { setBusy(0); toastError(e); }
  };
  return <Sub title="Import, export & backup" {...p}>
    <Section footer={`${total.toLocaleString()} records · ${S.mode === 'cloud' ? 'stored in your PestX Flow cloud database' : 'stored in this browser'}`}><div class="list">
      <Row icon="importDoc" ic="var(--green)" title="Import from Excel or CSV" chevron onClick={() => go('import')} />
      <Row icon="table" ic="var(--green)" title="Export everything to Excel" onClick={excel} />
      <Row icon="download" ic="var(--blue)" title="Download full backup" sub="JSON file you can restore later" onClick={backup} />
    </div></Section>
    <Section title="Restore">{busy ? <div class="card pad"><div class="progress"><i style={`width:${busy * 100}%`} /></div></div> : <Drop multiple={false} accept="application/json,.json" icon="refresh" label="Drop a PestX Flow backup file to restore" onFiles={restoreFile} />}</Section>
  </Sub>;
}
export const PREF_VIEWS = { prefBusiness: PrefBusiness, prefMoney: PrefMoney, prefPricebook: PrefPricebook, prefIntegrations: PrefIntegrations, prefAutomations: PrefAutomations, prefTemplates: PrefTemplates, prefWebform: PrefWebform, prefLists: PrefLists, prefAppearance: PrefAppearance, prefSecurity: PrefSecurity, prefAudit: PrefAudit, prefTrash: PrefTrash, prefData: PrefData };

// ---------- Excel / CSV import ----------
const TARGETS = {
  customers: { label: 'Customers', icon: 'people', c: 'var(--blue)', fields: [['name', 'Name', true], ['type', 'Type'], ['email', 'Email'], ['mobile', 'Mobile'], ['phone', 'Phone'], ['address', 'Address'], ['abn', 'ABN'], ['source', 'Source'], ['notes', 'Notes'], ['tags', 'Tags'], ['lastService', 'Last service date'], ['serviceIntervalMonths', 'Service interval (months)']] },
  contacts: { label: 'Contacts', icon: 'person', c: 'var(--teal)', fields: [['customer', 'Customer name', true], ['name', 'Contact name', true], ['role', 'Role'], ['email', 'Email'], ['mobile', 'Mobile']] },
  assets: { label: 'Assets & service dates', icon: 'station', c: 'var(--indigo)', fields: [['customer', 'Customer name', true], ['site', 'Site / address'], ['type', 'Asset type', true], ['make', 'Make / model'], ['location', 'Location'], ['quantity', 'Quantity'], ['lastService', 'Last service date'], ['serviceIntervalMonths', 'Interval (months)']] },
  pricebook: { label: 'Price book', icon: 'tag', c: 'var(--green)', fields: [['name', 'Item', true], ['price', 'Price (ex GST)', true], ['unit', 'Unit'], ['cost', 'Cost'], ['category', 'Category']] },
  expenses: { label: 'Expenses', icon: 'cart', c: 'var(--orange)', fields: [['supplier', 'Supplier', true], ['amount', 'Amount', true], ['date', 'Date', true], ['category', 'Category'], ['reference', 'Reference'], ['notes', 'Notes']] },
};
const ALIASES = { name: ['name', 'customer', 'customer name', 'client', 'full name', 'company', 'business', 'contact name', 'item'], email: ['email', 'e-mail', 'email address'], mobile: ['mobile', 'cell', 'mobile phone', 'mob'], phone: ['phone', 'telephone', 'landline', 'phone number', 'work phone'], address: ['address', 'street', 'billing address', 'site address', 'location address'], customer: ['customer', 'customer name', 'client', 'company'], type: ['type', 'asset', 'asset type', 'category type'], lastService: ['last service', 'last serviced', 'service date', 'last test', 'last tested', 'date serviced'], serviceIntervalMonths: ['interval', 'service interval', 'frequency', 'months'], abn: ['abn', 'tax number'], amount: ['amount', 'total', 'value', 'cost inc gst'], price: ['price', 'rate', 'sell', 'unit price'], date: ['date', 'invoice date', 'transaction date'], supplier: ['supplier', 'vendor', 'payee'], site: ['site', 'site address', 'property'] };
const parseDate = (v) => { if (v instanceof Date) return isNaN(v) ? null : v.toISOString(); if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString(); const s = String(v || '').trim(); if (!s) return null; const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; const d = new Date(y, +m[2] - 1, +m[1], 9); return isNaN(d) ? null : d.toISOString(); } const d = new Date(s); return isNaN(d) ? null : d.toISOString(); };

export function ImportRoot({ back, backLabel }) {
  useStore();
  const [step, setStep] = useState(0), [target, setTarget] = useState('customers');
  const [head, setHead] = useState([]), [rows, setRows] = useState([]), [map, setMap] = useState({}), [mode, setMode] = useState('skip');
  const [pct, setPct] = useState(0), [result, setResult] = useState(null), [fname, setFname] = useState('');
  const T = TARGETS[target];
  if (!can('customers', 2)) return <Page title="Import"><Empty icon="lock" title="No access" message="Ask an owner for edit access to import data." /></Page>;
  const read = async (fl) => {
    const f = fl[0]; if (!f) return;
    if (f.size > 15 * 1048576) return toast('File is over 15 MB', { icon: 'warn', color: 'var(--orange)' });
    setFname(f.name);
    try {
      let data;
      if (/\.xlsx$/i.test(f.name) || /spreadsheetml/.test(f.type)) data = await readSheet(f);
      else if (/\.(csv|txt|tsv)$/i.test(f.name) || /csv|text/.test(f.type)) data = parseCSV(await f.text());
      else throw new Error('Use an .xlsx or .csv file. In Excel, choose File → Save As → Excel Workbook or CSV.');
      data = (data || []).filter((r) => r && r.some((c) => c != null && String(c).trim() !== ''));
      if (data.length < 2) throw new Error('The file needs a header row and at least one row of data');
      const hi = data.slice(0, 5).findIndex((r) => r.filter((c) => typeof c === 'string' && c.trim()).length >= 2); const h0 = Math.max(0, hi);
      const hdr = data[h0].map((c, i) => String(c ?? `Column ${i + 1}`).trim().slice(0, 80));
      const body = data.slice(h0 + 1).slice(0, 10000).map((r) => hdr.map((_, i) => r[i]));
      const auto = {};
      for (const [k] of T.fields) { const al = ALIASES[k] || [k.toLowerCase()]; const idx = hdr.findIndex((x) => al.includes(x.toLowerCase().replace(/[_*]/g, ' ').replace(/\s+/g, ' ').trim())); if (idx >= 0 && !Object.values(auto).includes(idx)) auto[k] = idx; }
      setHead(hdr); setRows(body); setMap(auto); setStep(2);
    } catch (e) { toastError(e); }
  };
  const recs = useMemo(() => rows.map((r) => { const o = {}; for (const [k] of T.fields) if (map[k] != null && map[k] !== '') o[k] = r[map[k]]; return o; }), [rows, map, target]);
  const errs = useMemo(() => recs.map((o) => { for (const [k, l, req] of T.fields) if (req && (o[k] == null || String(o[k]).trim() === '')) return `Missing ${l.toLowerCase()}`; if (o.email && !isEmail(String(o.email).trim())) return 'Invalid email'; if ((target === 'expenses') && o.date && !parseDate(o.date)) return 'Bad date'; return null; }), [recs]);
  const good = recs.filter((_, i) => !errs[i]);
  const tpl = async () => saveFile(`PestX Flow ${T.label} template.xlsx`, await xlsxBlob([{ sheet: T.label, columns: T.fields.map(([k, l]) => ({ label: l, key: k, w: 22 })), rows: [] }]));
  const run = () => runImport().catch((e) => { toastError(e); setStep(2); });
  const runImport = async () => {
    setStep(3); setPct(0.01);
    const custByName = new Map(list('customers').map((c) => [c.name.trim().toLowerCase(), c]));
    const custByEmail = new Map(list('customers').filter((c) => c.email).map((c) => [c.email, c]));
    let added = 0, updated = 0, skipped = 0, failed = 0; const types = st().assetTypes || [];
    const str = (v) => (v == null ? '' : v instanceof Date ? isoDay(v) : String(v).trim());
    for (let i = 0; i < good.length; i++) {
      const o = good[i];
      try {
        if (target === 'customers') {
          const email = str(o.email).toLowerCase(); const ex = (email && custByEmail.get(email)) || custByName.get(str(o.name).toLowerCase());
          if (ex && mode === 'skip') { skipped++; continue; }
          const rec = { name: str(o.name), type: str(o.type) || 'Residential', email, mobile: str(o.mobile), phone: str(o.phone), address: str(o.address), abn: str(o.abn), source: str(o.source), notes: str(o.notes), tags: str(o.tags) ? str(o.tags).split(/[,;]/).map((t) => t.trim()).filter(Boolean) : [], serviceIntervalMonths: +o.serviceIntervalMonths || st().reminders?.defaultServiceMonths || 12, status: 'Active' };
          const ls = parseDate(o.lastService); if (ls) rec.nextServiceAt = addMonths(ls, rec.serviceIntervalMonths).toISOString();
          const c = save('customers', ex ? { ...rec, id: ex.id } : rec, { silent: true, skipHooks: true }); ex ? updated++ : added++;
          if (!ex) { custByName.set(c.name.toLowerCase(), c); if (c.email) custByEmail.set(c.email, c); if (c.address) save('sites', { customerId: c.id, name: c.type === 'Residential' ? 'Home' : 'Main site', address: c.address }, { silent: true, skipHooks: true }); }
          if (ls) logEvent({ k: 'auto', c: 'customers', i: c.id, cu: c.id, x: `Imported last service ${fmt(ls)}` });
        } else if (target === 'contacts' || target === 'assets') {
          let c = custByName.get(str(o.customer).toLowerCase());
          if (!c) { c = save('customers', { name: str(o.customer), type: 'Residential', status: 'Active' }, { silent: true, skipHooks: true }); custByName.set(c.name.toLowerCase(), c); }
          if (target === 'contacts') { save('contacts', { customerId: c.id, name: str(o.name), role: str(o.role), email: str(o.email).toLowerCase(), mobile: str(o.mobile) }, { silent: true, skipHooks: true }); added++; }
          else {
            const sName = str(o.site); let site = list('sites').find((s) => s.customerId === c.id && (!sName || s.name.toLowerCase() === sName.toLowerCase() || s.address?.toLowerCase() === sName.toLowerCase()));
            if (!site) site = save('sites', { customerId: c.id, name: sName || 'Main site', address: sName.length > 12 ? sName : c.address || '' }, { silent: true, skipHooks: true });
            const t = types.find((x) => x.name.toLowerCase() === str(o.type).toLowerCase()); const months = +o.serviceIntervalMonths || t?.months || 12; const ls = parseDate(o.lastService);
            const a = { customerId: c.id, siteId: site.id, type: t?.name || str(o.type), make: str(o.make), location: str(o.location), quantity: +o.quantity || 1, serviceIntervalMonths: months, lastService: ls, status: 'Pass' }; a.nextDue = nextDueOf(a);
            save('assets', a, { silent: true, skipHooks: true }); added++;
          }
        } else if (target === 'pricebook') { save('pricebook', { name: str(o.name), price: round2(+String(o.price).replace(/[^\d.]/g, '') || 0), unit: str(o.unit) || 'ea', cost: round2(+String(o.cost || 0).replace(/[^\d.]/g, '') || 0), category: str(o.category) || 'Materials' }, { silent: true, skipHooks: true }); added++; }
        else if (target === 'expenses') { save('expenses', { supplier: str(o.supplier), amount: round2(+String(o.amount).replace(/[^\d.-]/g, '') || 0), date: parseDate(o.date), category: str(o.category) || 'Other', reference: str(o.reference), notes: str(o.notes), kind: 'expense', gst: true, status: 'Paid' }, { silent: true, skipHooks: true }); added++; }
      } catch { failed++; }
      if (i % 10 === 0) { setPct(i / good.length); await new Promise((r) => setTimeout(r, good.length < 60 ? 16 : 0)); }
    }
    setPct(1); await whenSaved(); await new Promise((r) => setTimeout(r, 450));
    logEvent({ k: 'auto', c: target, x: `Imported ${added} ${T.label.toLowerCase()} from ${fname}${updated ? `, updated ${updated}` : ''}` });
    setResult({ added, updated, skipped, failed: failed + (recs.length - good.length) }); setPct(1); setStep(4);
  };
  const done = Math.round(pct * good.length);
  return <Page title="Import from Excel" back={back} backLabel={backLabel} narrow>
    <div class="imp-steps" aria-label={`Step ${Math.min(step, 3) + 1} of 4`}>{['Type', 'File', 'Match', 'Import'].map((s, i) => <div class={`imp-st ${step > i || step === 4 ? 'done' : step === i ? 'on' : ''}`}><span class="imp-dot">{step > i || step === 4 ? <Icon name="check" size={12} sw={3} /> : i + 1}</span><span class="imp-lb">{s}</span></div>)}</div>
    <div key={step} class="imp-body">
      {step === 0 && <>
        <div class="imp-hero"><ImportArt /><div><div class="t2">Bring your records across</div><p class="sub muted mt8">From Excel, Google Sheets or another CRM. Columns are matched for you.</p></div></div>
        <div class="imp-grid">{Object.entries(TARGETS).map(([k, t], n) => <button type="button" class="imp-card" style={`--i:${n}`} onClick={() => { setTarget(k); setStep(1); }}><Ico name={t.icon} c={t.c} size="lg" /><div class="grow"><div class="head">{t.label}</div><div class="c1 muted">{t.fields.filter((f) => f[2]).map((f) => f[1]).join(', ')} required</div></div><Icon name="chevR" size={16} sw={2.4} class="imp-chev" /></button>)}</div>
      </>}
      {step === 1 && <div class="col gap16"><div class="row"><Btn kind="plain" icon="chevL" onClick={() => setStep(0)}>Back</Btn><div class="grow" /><Btn kind="gray" size="sm" icon="download" onClick={tpl}>Template</Btn></div>
        <ImpDrop label={T.label} onFiles={read} />
        <p class="c1 muted">The first row should be column headings. You can change how columns match on the next step.</p></div>}
      {step === 2 && <div class="col gap16">
        <div class="row"><Btn kind="plain" icon="chevL" onClick={() => setStep(1)}>Back</Btn><div class="grow" /><span class="imp-file"><Icon name="table" size={14} sw={2.2} />{fname}<b class="tnum">{rows.length} rows</b></span></div>
        <Section title="Match columns"><div class="list">{T.fields.map(([k, l, req]) => <FRow label={<>{l}{req && <span style="color:var(--red)"> *</span>}</>}><Select inline value={map[k] ?? ''} onChange={(v) => setMap({ ...map, [k]: v === '' ? undefined : v })} label={l} options={[{ value: '', label: 'Don’t import', muted: true }, ...head.map((x, n) => ({ value: n, label: x }))]} /></FRow>)}</div></Section>
        {target === 'customers' && <Section title="If a customer already exists"><Segmented block options={[{ value: 'skip', label: 'Skip it' }, { value: 'update', label: 'Update it' }]} value={mode} onChange={setMode} /></Section>}
        <Section title={`Preview · ${good.length} ready${recs.length - good.length ? ` · ${recs.length - good.length} with problems` : ''}`}><div class="tbl-wrap imp-prev"><table class="tbl"><thead><tr><th /> {T.fields.filter(([k]) => map[k] != null).map(([, l]) => <th>{l}</th>)}</tr></thead><tbody>{recs.slice(0, 50).map((o, i) => <tr style={`cursor:default;--i:${Math.min(i, 12)}`}><td>{errs[i] ? <span data-tip={errs[i]} style="color:var(--red)"><Icon name="warn" size={15} /></span> : <span style="color:var(--green)"><Icon name="checkCircle" size={15} /></span>}</td>{T.fields.filter(([k]) => map[k] != null).map(([k]) => <td>{o[k] instanceof Date ? fmt(o[k]) : String(o[k] ?? '')}</td>)}</tr>)}</tbody></table></div>{recs.length - good.length > 0 && <div class="sec-f">Rows with problems are skipped: {[...new Set(errs.filter(Boolean))].join(', ')}.</div>}</Section>
        <Btn kind="filled" size="lg" block disabled={!good.length} onClick={run}>Import {good.length} {T.label.toLowerCase()}</Btn>
      </div>}
      {step === 3 && <div class="imp-run"><ImportArt run names={good.slice(0, 3).map((o) => String(o.name || o.customer || o.supplier || 'Row').trim().slice(0, 22))} sub={() => T.label} /><div class="head mt8">Importing {T.label.toLowerCase()}</div><div class="c1 muted tnum">{done} of {good.length}</div><div class="progress imp-bar"><i style={`width:${Math.max(4, pct * 100)}%`} /></div></div>}
      {step === 4 && result && <div class="imp-done"><span class="wel-tick"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg></span><div class="t1">Import complete</div>
        <div class="imp-stats">{[['Added', result.added, 'var(--green)'], ['Updated', result.updated, 'var(--blue)'], ['Already there', result.skipped, 'var(--label2)'], ['Skipped', result.failed, 'var(--orange)']].filter(([, n], k) => k === 0 || n).map(([l, n, c], k) => <div class="imp-stat" style={`--i:${k};--c:${c}`}><b class="tnum">{n}</b><span>{l}</span></div>)}</div>
        <div class="row"><Btn kind="filled" onClick={() => go(target === 'pricebook' ? 'preferences' : target === 'expenses' ? 'money' : 'customers')}>View {T.label.toLowerCase()}</Btn><Btn kind="gray" onClick={() => { setStep(0); setRows([]); setResult(null); }}>Import more</Btn></div></div>}
    </div>
  </Page>;
}
function ImpDrop({ label, onFiles }) {
  const [over, setOver] = useState(0), [busy, setBusy] = useState(false), inp = useRef();
  const take = async (fl) => { if (!fl?.length || busy) return; setBusy(true); try { await onFiles(fl); } finally { setBusy(false); } };
  return <div class={`imp-drop ${over ? 'over' : ''} ${busy ? 'busy' : ''}`} role="button" tabIndex={0} aria-label={`Choose your ${label.toLowerCase()} file`} onClick={() => !busy && inp.current.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), inp.current.click())}
    onDragEnter={(e) => { e.preventDefault(); setOver((n) => n + 1); }} onDragOver={(e) => e.preventDefault()} onDragLeave={() => setOver((n) => Math.max(0, n - 1))} onDrop={(e) => { e.preventDefault(); setOver(0); take(e.dataTransfer.files); }}>
    <FileArt kind="xlsx" />
    <div class="t3">{busy ? 'Reading your file…' : over ? 'Release to read it' : `Drop your ${label.toLowerCase()} file here`}</div>
    <div class="c1 muted">.xlsx or .csv · up to 15 MB</div>
    <span class="btn filled sm imp-choose">{busy ? <span class="spinner" style="width:14px;height:14px" /> : <Icon name="upload" size={15} sw={2.2} />}Choose file</span>
    <input ref={inp} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { take(e.currentTarget.files); e.currentTarget.value = ''; }} />
  </div>;
}
