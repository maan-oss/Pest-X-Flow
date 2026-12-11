// Documents out: PDFs (quotes, invoices, receipts, job reports, forms, reports), Excel/CSV exports and
// accounting-system import files (Xero, QuickBooks Online).
// The PDF and spreadsheet engines are big and only needed when a file is made, so they load on first use (and are
// fetched quietly in the background a little after start-up, so they are usually there already, even offline).
let JSPDF = null, XLSXW = null;
const pdfLib = () => (JSPDF ? Promise.resolve(JSPDF) : import('jspdf').then((m) => (JSPDF = m.jsPDF)));
const xlsxLib = () => (XLSXW ? Promise.resolve(XLSXW) : import('write-excel-file/universal').then((m) => (XLSXW = m.default)));
export const readSheetLib = () => import('read-excel-file/universal').then((m) => m.readSheet);
export function warmFileLibs() { pdfLib().catch(() => {}); xlsxLib().catch(() => {}); readSheetLib().catch(() => {}); }
import { S, get, list, files } from './store.js';
import { money, fmt, fmtTime, totals, toCSV, round2, isoDay } from './util.js';
import { toast, toastError } from './ui.jsx';

export async function saveFile(filename, data) {
  const dl = S.caps.downloads;
  if (dl) {
    try { await dl.save({ filename, data }); savedToast(filename); return true; }
    catch (e) { if (e?.code === 'declined') return false; if (!['unavailable', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e?.code)) { toastError(new Error(e?.message || 'Couldn’t save the file')); return false; } }
  }
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: filename.endsWith('.csv') ? 'text/csv' : 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    savedToast(filename);
    return true;
  } catch { toast('Downloads aren’t available here', { icon: 'warn', color: 'var(--orange)' }); return false; }
}
export const canDownload = () => true;
// an export reads as one smooth moment: a "Preparing…" toast only if building the file takes a beat, then a saved
// toast with the file's own kind, so a quick CSV never flashes two toasts
const KIND_ICON = { pdf: 'doc', xlsx: 'table', csv: 'table', json: 'archive', png: 'photo', jpg: 'photo' };
let prepOff = null;
function savedToast(filename) {
  if (prepOff) { prepOff(); prepOff = null; }
  const ext = (filename.split('.').pop() || '').toLowerCase();
  toast(`Saved ${filename}`, { icon: KIND_ICON[ext] || 'download', color: ext === 'pdf' ? 'var(--red)' : ext === 'xlsx' || ext === 'csv' ? 'var(--green)' : 'var(--accent)', file: true });
}
export async function preparing(label, fn) {
  const t = setTimeout(() => { prepOff = toast(`Preparing ${label}…`, { icon: 'hourglass', color: 'var(--accent)', duration: 60000, busy: true }); }, 220);
  try { return await fn(); } finally { clearTimeout(t); if (prepOff) { const o = prepOff; prepOff = null; setTimeout(o, 50); } }
}

const INK = [29, 29, 31], MUTED = [110, 110, 115], LINE = [229, 229, 234], ACC = [0, 113, 227], FILL = [245, 245, 247];
function biz() { return S.settings?.business || {}; }
// the PestX Flow mark (two crossing ribbons, white on blue), drawn once to a PNG for documents
let MARK = null;
export function markPNG() {
  if (MARK) return MARK;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.scale(3, 3);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#36AAFF'); gr.addColorStop(1, '#0060D4'); rr(0, 0, 64, 64, 15); g.fillStyle = gr; g.fill();
    // two ribbons flowing across each other; the lighter one passes under, with a clear gap either side of the crossing
    const rib = (x, flip) => { x.beginPath(); x.moveTo(14.5, flip ? 45.5 : 18.5); x.bezierCurveTo(30, flip ? 45.5 : 18.5, 34, flip ? 18.5 : 45.5, 49.5, flip ? 18.5 : 45.5); };
    const o = document.createElement('canvas'); o.width = o.height = 192; const u = o.getContext('2d'); u.scale(3, 3); u.lineCap = 'round';
    u.strokeStyle = 'rgba(255,255,255,.6)'; u.lineWidth = 8.6; rib(u, true); u.stroke();
    u.globalCompositeOperation = 'destination-out'; u.lineCap = 'butt'; u.strokeStyle = '#000'; u.lineWidth = 15; rib(u, false); u.stroke();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, 0); g.restore();
    g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 8.6; rib(g, false); g.stroke();
    MARK = c.toDataURL('image/png');
  } catch { MARK = null; }
  return MARK;
}
// the PDF's built-in fonts carry Latin-1 only: spell out the few symbols technicians actually type
const pdfSafe = (t) => String(t ?? '').replace(/MΩ/g, ' MOhm').replace(/kΩ/g, ' kOhm').replace(/Ω/g, ' Ohm').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/[✓✔]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/−/g, '-').replace(/[^\S\n] {2,}/g, '  ');
// The business's own mark: its uploaded logo, or a tile in its brand colour carrying its initials (PestX gets its X).
export const BRAND_DEFAULT = '#0A84FF';
const brandCache = new Map();
export function brandMark(b = biz()) {
  if (b.logo && /^data:image\//.test(b.logo)) return b.logo;
  const col = /^#[0-9a-f]{6}$/i.test(b.brand || '') ? b.brand : BRAND_DEFAULT, name = (b.name || '').trim(), key = col + '|' + name;
  if (brandCache.has(key)) return brandCache.get(key);
  let out = null;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.scale(3, 3);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, col); gr.addColorStop(1, col); rr(0, 0, 64, 64, 15); g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,.14)'; rr(0, 0, 64, 32, 15); g.fill(); g.fillRect(0, 16, 64, 16);
    if (/^pest\s*-?\s*x\b/i.test(name)) { g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(20, 20); g.lineTo(44, 44); g.moveTo(44, 20); g.lineTo(20, 44); g.stroke(); }
    else { const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'B'; g.fillStyle = '#fff'; g.font = `700 ${ini.length > 1 ? 24 : 30}px -apple-system, "Helvetica Neue", Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ini, 32, 34); }
    out = c.toDataURL('image/png');
  } catch {}
  brandCache.set(key, out); return out;
}
function header(doc, title, number, W, M) {
  const b = biz(); let lx = M + 36;
  const mk = brandMark(b); if (mk) { const p = doc.getImageProperties(mk), r = p.width / p.height, hh = 26, ww = Math.min(110, hh * r); doc.addImage(mk, mk.startsWith('data:image/png') ? 'PNG' : 'JPEG', M, M + (26 - ww / r) / 2, ww, ww / r); lx = M + ww + 10; } else { doc.setFillColor(0, 113, 227); doc.roundedRect(M, M, 26, 26, 6, 6, 'F'); }
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(b.name || 'Your business', lx, M + 12);
  // the title is sized to the room left beside the business details, so the two never run into each other
  const bl = [b.address, [b.phone, b.email, b.website].filter(Boolean).join('  ·  '), [b.abn && `ABN ${b.abn}`, b.licence && `Licence ${b.licence}`].filter(Boolean).join('  ·  ')].filter(Boolean).map(pdfSafe);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); const bizW = Math.max(doc.getTextWidth(pdfSafe(b.name || 'Your business')) * 1.9, ...bl.map((l) => doc.getTextWidth(l))) + 36;
  const room = W - 2 * M - bizW - 24; let fs = 24; doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); while (fs > 13 && doc.getTextWidth(pdfSafe(title)) > room) { fs -= 1; doc.setFontSize(fs); }
  doc.setTextColor(...INK); doc.text(pdfSafe(title), W - M, M + 16, { align: 'right' });
  if (number) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(pdfSafe(number), W - M, M + 30, { align: 'right' }); }
  // the business in full, one fact per line: address, how to reach it, registration
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  [b.address, [b.phone, b.email, b.website].filter(Boolean).join('  ·  '), [b.abn && `ABN ${b.abn}`, b.licence && `Licence ${b.licence}`].filter(Boolean).join('  ·  ')].filter(Boolean).forEach((l, i) => doc.text(pdfSafe(l), lx, M + 24 + i * 11));
  doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, M + 60, W - M, M + 60);
  return M + 84;
}
function footer(doc, W, H, M, line) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, H - 38, W - M, H - 38); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(pdfSafe(line || [biz().name, biz().abn && `ABN ${biz().abn}`, biz().phone, biz().email].filter(Boolean).join('  ·  ')), M, H - 24); doc.text(`Page ${i} of ${pages}`, W - M, H - 24, { align: 'right' }); }
}
function ensure(doc, y, need, H, M, W, redraw) { if (y + need > H - 60) { doc.addPage(); y = M + 10; redraw?.(y); return M + 30; } return y; }

// ---------- quotes, invoices and receipts: one model, drawn the same on screen and on paper ----------
const TONES = { green: { fill: [232, 247, 236], ink: [27, 122, 52] }, orange: { fill: [255, 243, 224], ink: [176, 96, 0] }, red: { fill: [253, 233, 235], ink: [196, 22, 28] }, blue: { fill: [232, 241, 253], ink: [0, 96, 204] }, gray: { fill: [242, 242, 247], ink: [99, 99, 102] } };
export const docTone = (t) => TONES[t] || TONES.gray;
const dayGap = (d) => Math.round((new Date(new Date(d).toDateString()) - new Date(new Date().toDateString())) / 864e5);
export function docModel(kind, rec) {
  const st = S.settings || {}, b = st.business || {}, c = get('customers', rec.customerId) || {}, site = get('sites', rec.siteId);
  const contact = list('contacts').find((x) => x.customerId === c.id && x.primary) || null;
  const tx = st.tax || { name: 'GST', rate: 10 };
  const t = totals(rec.items, rec.discount, tx.rate);
  const pays = (rec.payments || []).map((p) => ({ date: fmt(p.date), method: p.method || 'Payment', ref: p.ref || '', amount: money(p.amount) }));
  const paid = round2((rec.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)), balance = round2(t.total - paid);
  const job = get('jobs', rec.jobId), quote = kind !== 'quote' ? get('quotes', rec.quoteId) : null;
  const title = kind === 'quote' ? 'Quote' : kind === 'receipt' ? 'Receipt' : 'Tax Invoice';
  // the band under the header: the one number that matters, and where it stands
  let band;
  if (kind === 'quote') {
    const g = rec.expiryDate ? dayGap(rec.expiryDate) : null, s0 = rec.status || 'Draft';
    const tone = s0 === 'Accepted' ? 'green' : s0 === 'Declined' ? 'red' : s0 === 'Expired' || (g != null && g < 0 && s0 !== 'Accepted') ? 'orange' : 'blue';
    band = { label: 'Quote total', amount: money(t.total), tag: s0 === 'Accepted' ? 'Accepted' : s0 === 'Declined' ? 'Declined' : g != null && g < 0 ? 'Expired' : s0 === 'Draft' ? 'Draft' : 'Awaiting acceptance', tone,
      sub: rec.expiryDate ? (g < 0 ? `Expired ${fmt(rec.expiryDate)}` : `Valid until ${fmt(rec.expiryDate)}${g <= 14 ? ` · ${g === 0 ? 'last day' : `${g} day${g === 1 ? '' : 's'} left`}` : ''}`) : '' };
  } else if (kind === 'receipt' || (t.total > 0 && balance <= 0)) {
    band = { label: kind === 'receipt' ? 'Payment received' : 'Paid in full', amount: money(paid), tag: 'Paid', tone: 'green', sub: pays.length ? `Last payment ${pays.at(-1).date} · ${pays.at(-1).method}` : '' };
  } else {
    const g = rec.dueDate ? dayGap(rec.dueDate) : null, draft = rec.status === 'Draft', vd = rec.status === 'Void';
    band = { label: paid > 0 ? 'Balance due' : 'Amount due', amount: money(balance), tone: vd ? 'gray' : g != null && g < 0 && !draft ? 'red' : paid > 0 ? 'orange' : 'blue',
      tag: vd ? 'Void' : draft ? 'Draft' : g != null && g < 0 ? 'Overdue' : paid > 0 ? 'Part paid' : 'Due',
      sub: rec.dueDate ? (g < 0 && !draft && !vd ? `Was due ${fmt(rec.dueDate)} · ${-g} day${g === -1 ? '' : 's'} overdue` : `Due ${fmt(rec.dueDate)}${g >= 0 && g <= 14 ? ` · ${g === 0 ? 'today' : `in ${g} day${g === 1 ? '' : 's'}`}` : ''}`) : '' };
  }
  const meta = [
    [kind === 'quote' ? 'Quote no.' : 'Invoice no.', rec.number],
    [kind === 'quote' ? 'Date' : 'Issued', fmt(rec.issueDate)],
    kind === 'quote' ? ['Valid until', fmt(rec.expiryDate)] : ['Due', fmt(rec.dueDate)],
    rec.reference && ['Reference / PO', rec.reference],
    job && ['Job', job.number],
    quote && ['Quote', quote.number],
    kind === 'invoice' && st.terms?.invoiceDueDays ? ['Payment terms', `${st.terms.invoiceDueDays} days`] : null,
  ].filter((x) => x && x[1]);
  return {
    kind, title, number: rec.number, heading: rec.title || '', band, meta, tx,
    biz: { name: b.name || 'Your business', lines: [b.address, [b.phone, b.email].filter(Boolean).join('  ·  '), b.website, [b.abn && `ABN ${b.abn}`, b.licence && `Licence ${b.licence}`].filter(Boolean).join('  ·  ')].filter(Boolean) },
    billTo: [c.name || 'Customer', contact?.name && contact.name !== c.name ? `Attn: ${contact.name}` : null, c.address, c.email, c.mobile || c.phone, c.abn && `ABN ${c.abn}`].filter(Boolean),
    service: site ? [site.name, site.address || null, site.contactName && `Contact: ${site.contactName}${site.contactPhone ? ` · ${site.contactPhone}` : ''}`].filter(Boolean) : c.address ? ['Same as billing address'] : [],
    items: (rec.items || []).map((it) => ({ desc: String(it.desc || ''), qty: `${it.qty ?? ''}${it.unit && it.unit !== 'ea' ? ` ${it.unit}` : ''}`, price: money(it.price), tax: it.tax === false ? 'Free' : `${tx.rate}%`, amount: money(round2((Number(it.qty) || 0) * (Number(it.price) || 0))) })),
    rows: [['Subtotal', money(t.sub)], t.disc ? ['Discount', '−' + money(t.disc)] : null, [`${tx.name} (${tx.rate}%)`, money(t.tax)], ['Total (AUD)', money(t.total), 'b'], kind !== 'quote' && paid ? ['Paid', '−' + money(paid)] : null, kind !== 'quote' && paid ? ['Balance due', money(Math.max(0, balance)), 'b'] : null].filter(Boolean),
    pays, paid, balance, total: t.total,
    pay: kind === 'invoice' && balance > 0 && rec.status !== 'Void' ? { bank: st.terms?.bank || '', link: payLink(rec) || st.payments?.stripeLink || '', ref: rec.number, phone: b.phone || '', due: fmt(rec.dueDate) } : null,
    notes: rec.notes || '', terms: kind === 'quote' ? (rec.terms || st.terms?.quoteTerms || '') : kind === 'invoice' ? (rec.terms || st.terms?.invoiceTerms || '') : '',
    foot: [b.name, b.abn && `ABN ${b.abn}`, b.phone, b.email].filter(Boolean).join('  ·  '),
  };
}
export async function financialPdf({ kind, rec }) {
  const jsPDF = await pdfLib();
  const m = docModel(kind, rec);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 46, CW = W - 2 * M;
  const T = (t) => pdfSafe(t);
  let y = header(doc, m.title, m.number, W, M);
  // band
  const tn = docTone(m.band.tone);
  doc.setFillColor(...tn.fill); doc.roundedRect(M, y - 16, CW, 50, 10, 10, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...tn.ink); doc.text(m.band.label.toUpperCase(), M + 16, y);
  doc.setFontSize(19); doc.setTextColor(...INK); doc.text(m.band.amount, M + 16, y + 22);
  doc.setFontSize(8); const tw = doc.getTextWidth(m.band.tag.toUpperCase()) + 16;
  doc.setFillColor(...tn.ink); doc.roundedRect(W - M - 16 - tw, y - 7, tw, 16, 8, 8, 'F'); doc.setTextColor(255, 255, 255); doc.text(m.band.tag.toUpperCase(), W - M - 16 - tw / 2, y + 4, { align: 'center' });
  if (m.band.sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...tn.ink); doc.text(T(m.band.sub), W - M - 16, y + 23, { align: 'right' }); }
  y += 60;
  // parties and details, three columns
  const cw = [CW * 0.36, CW * 0.31, CW * 0.33], cx = [M, M + cw[0], M + cw[0] + cw[1]];
  const cap = (t, x) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(t, x, y); };
  const block = (lines, x, w) => { let yy = y + 15; lines.forEach((l, i) => { doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(...(i === 0 ? INK : [60, 60, 67])); const ls = doc.splitTextToSize(T(l), w - 14); doc.text(ls, x, yy); yy += ls.length * 13; }); return yy; };
  cap(m.kind === 'quote' ? 'PREPARED FOR' : 'BILL TO', cx[0]); const y1 = block(m.billTo, cx[0], cw[0]);
  let y2 = y; if (m.service.length) { cap('SERVICE ADDRESS', cx[1]); y2 = block(m.service, cx[1], cw[1]); }
  cap('DETAILS', cx[2]); let y3 = y + 15;
  m.meta.forEach(([k, v]) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(k, cx[2], y3); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(T(v), W - M, y3, { align: 'right' }); y3 += 14.5; });
  y = Math.max(y1, y2, y3) + 16;
  if (m.heading) { doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...INK); const hl = doc.splitTextToSize(T(m.heading), CW); doc.text(hl, M, y); y += hl.length * 15 + 8; }
  // items
  const X = { qty: W - M - 205, price: W - M - 118, tax: W - M - 74, amt: W - M }, dw = X.qty - 52 - M;
  const head = (yy) => { doc.setFillColor(...FILL); doc.roundedRect(M - 8, yy - 13, CW + 16, 22, 5, 5, 'F'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text('DESCRIPTION', M, yy + 1); doc.text('QTY', X.qty, yy + 1, { align: 'right' }); doc.text('UNIT PRICE', X.price, yy + 1, { align: 'right' }); doc.text(m.tx.name.toUpperCase(), X.tax, yy + 1, { align: 'right' }); doc.text('AMOUNT', X.amt, yy + 1, { align: 'right' }); doc.setFont('helvetica', 'normal'); };
  head(y); y += 25;
  if (!m.items.length) { doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text('No line items yet', M, y); y += 20; }
  for (const it of m.items) {
    const lines = doc.splitTextToSize(T(it.desc), dw);
    y = ensure(doc, y, lines.length * 13 + 12, H, M, W, (yy) => head(yy));
    doc.setFontSize(10); doc.setTextColor(...INK); doc.text(lines, M, y);
    doc.text(it.qty, X.qty, y, { align: 'right' }); doc.text(it.price, X.price, y, { align: 'right' });
    doc.setTextColor(...MUTED); doc.text(it.tax, X.tax, y, { align: 'right' });
    doc.setTextColor(...INK); doc.text(it.amount, X.amt, y, { align: 'right' });
    y += lines.length * 13 + 7; doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, y - 4, W - M, y - 4); y += 7;
  }
  // totals on the right, payments received on the left
  y = ensure(doc, y, 30 + m.rows.length * 18, H, M, W); y += 6;
  let yl = y;
  if (m.pays.length && m.kind !== 'quote') {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text('PAYMENTS RECEIVED', M, yl); yl += 14;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    for (const p of m.pays) { doc.setTextColor(60, 60, 67); doc.text(T(`${p.date}  ·  ${p.method}${p.ref ? `  ·  ${p.ref}` : ''}`), M, yl); doc.setTextColor(...INK); doc.text(p.amount, M + 215, yl, { align: 'right' }); yl += 14; }
  }
  m.rows.forEach(([k, v, bold]) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 12 : 10); doc.setTextColor(...(bold ? INK : MUTED)); doc.text(T(k), W - M - 200, y); doc.setTextColor(...INK); doc.text(T(v), W - M, y, { align: 'right' }); y += bold ? 21 : 16; });
  y = Math.max(y, yl) + 14; doc.setFont('helvetica', 'normal');
  // how to pay
  if (m.pay) {
    const rows = [m.pay.bank && ['Bank transfer', m.pay.bank], ['Payment reference', m.pay.ref], m.pay.link && ['Card', 'Pay securely online', m.pay.link], !m.pay.bank && !m.pay.link && m.pay.phone && ['By phone', `Call ${m.pay.phone} to pay by card`], m.pay.due && ['Please pay by', m.pay.due]].filter(Boolean);
    const lw = CW - 150, hgt = 30 + rows.reduce((a, r) => a + doc.splitTextToSize(T(r[1]), lw).length * 13 + 3, 0);
    y = ensure(doc, y, hgt + 20, H, M, W);
    doc.setFillColor(...FILL); doc.roundedRect(M - 8, y - 6, CW + 16, hgt, 9, 9, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK); doc.text('How to pay', M + 6, y + 12);
    let yy = y + 30;
    for (const [k, v, url] of rows) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(k, M + 6, yy); doc.setFontSize(10); const ls = doc.splitTextToSize(T(v), lw); if (url) { doc.setTextColor(...ACC); doc.textWithLink(ls[0], M + 126, yy, { url }); } else { doc.setTextColor(...INK); doc.text(ls, M + 126, yy); } yy += ls.length * 13 + 3; }
    y += hgt + 16;
  }
  const para = (capt, txt, ink) => { const l = doc.splitTextToSize(T(txt), CW); y = ensure(doc, y, Math.min(l.length, 6) * 12 + 26, H, M, W); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text(capt, M, y); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...ink); for (const ln of l) { y += 12.5; y = ensure(doc, y, 14, H, M, W); doc.text(ln, M, y); } y += 22; };
  if (m.notes) para('NOTES', m.notes, INK);
  if (m.terms) para('TERMS', m.terms, [60, 60, 67]);
  if (m.kind === 'quote') { y = ensure(doc, y, 70, H, M, W); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK); doc.text('Acceptance', M, y + 4); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(60, 60, 67); doc.text(T(`I accept quote ${m.number} for ${m.band.amount} and the terms above.`), M, y + 19); doc.setDrawColor(...LINE); doc.line(M, y + 58, M + 220, y + 58); doc.line(W - M - 150, y + 58, W - M, y + 58); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text('Signature and name', M, y + 71); doc.text('Date', W - M - 150, y + 71); }
  footer(doc, W, H, M, m.foot);
  return doc.output('blob');
}
export function payLink(inv) {
  const base = S.settings?.payments?.stripeLink;
  if (!base) return '';
  try { const u = new URL(base); if (u.protocol !== 'https:') return ''; u.searchParams.set('client_reference_id', inv.number.replace(/[^\w-]/g, '')); const c = get('customers', inv.customerId); if (c?.email) u.searchParams.set('prefilled_email', c.email); return u.href; } catch { return ''; }
}

export async function formPdf(sub) {
  const jsPDF = await pdfLib();
  const tpl = get('formTemplates', sub.templateId) || { name: 'Form', fields: [] };
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 48;
  let y = header(doc, 'Form record', tpl.name, W, M);
  const c = get('customers', sub.customerId), j = get('jobs', sub.jobId);
  doc.setFontSize(9.5); doc.setTextColor(...MUTED);
  doc.text([c && `Customer: ${c.name}`, j && `Job: ${j.number} ${j.title}`, `Completed: ${fmt(sub.submittedAt || sub.createdAt)} by ${get('team', sub.submittedBy)?.name || '—'}`].filter(Boolean), M, y); y += 46;
  for (const f of tpl.fields) {
    const v = sub.values?.[f.id];
    if (f.type === 'heading') { y = ensure(doc, y, 30, H, M, W); y += 8; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text(f.label, M, y); y += 18; doc.setFont('helvetica', 'normal'); continue; }
    if (f.type === 'signature') { y = ensure(doc, y, 90, H, M, W); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(f.label.toUpperCase(), M, y); if (typeof v === 'string' && v.startsWith('data:image/png')) { try { doc.addImage(v, 'PNG', M, y + 6, 180, 60); } catch {} } doc.setDrawColor(...LINE); doc.line(M, y + 70, M + 220, y + 70); y += 90; continue; }
    if (f.type === 'photo') { const n = Array.isArray(v) ? v.length : 0; y = ensure(doc, y, 30, H, M, W); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(f.label.toUpperCase(), M, y); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(n ? `${n} photo${n > 1 ? 's' : ''} attached in PestX Flow` : '—', M, y + 14); y += 30; continue; }
    const txt = f.type === 'checkbox' ? (v ? 'Yes' : 'No') : f.type === 'passfail' ? (v === 'pass' ? 'Pass' : v === 'fail' ? 'Fail' : v === 'na' ? 'N/A' : '—') : f.type === 'date' ? fmt(v) || '—' : v == null || v === '' ? '—' : String(v);
    const lines = doc.splitTextToSize(txt, W - 2 * M - 220);
    y = ensure(doc, y, lines.length * 13 + 14, H, M, W);
    doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(doc.splitTextToSize(f.label, 200), M, y);
    if (f.type === 'passfail' && (v === 'pass' || v === 'fail')) doc.setTextColor(...(v === 'pass' ? [36, 138, 61] : [215, 0, 21])); else doc.setTextColor(...INK);
    doc.text(lines, W - M, y, { align: 'right' }); y += Math.max(1, lines.length) * 13 + 8;
    doc.setDrawColor(...LINE); doc.line(M, y - 4, W - M, y - 4); y += 6;
  }
  footer(doc, W, H, M);
  return doc.output('blob');
}

export async function tablePdf({ title, subtitle, kpis = [], columns, rows, totals }) {
  const jsPDF = await pdfLib();
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: columns.length > 5 ? 'landscape' : 'portrait' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40, CW = W - 2 * M;
  let y = header(doc, title, subtitle, W, M);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(pdfSafe(`${rows.length} row${rows.length === 1 ? '' : 's'}  ·  Prepared ${fmt(new Date())}`), M, y - 8); y += 12;
  if (kpis.length) { const bw = (CW - (kpis.length - 1) * 10) / kpis.length; kpis.forEach(([k, v], i) => { const x = M + i * (bw + 10); doc.setFillColor(...FILL); doc.roundedRect(x, y - 10, bw, 46, 8, 8, 'F'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(pdfSafe(String(k).toUpperCase()), x + 10, y + 4); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); doc.text(pdfSafe(v), x + 10, y + 24); doc.setFont('helvetica', 'normal'); }); y += 60; }
  // column widths follow what is in them (within limits), so names and addresses get room and print in full
  const cell = (c, r) => pdfSafe(c.get ? c.get(r) : r[c.key]);
  const need = columns.map((c) => Math.min(42, Math.max(String(c.label).length + 2, ...rows.slice(0, 200).map((r) => Math.min(42, cell(c, r).length))) ) + 3);
  const tot = need.reduce((a2, b2) => a2 + b2, 0), cw = need.map((n) => (n / tot) * CW), cx = cw.map((_, i) => M + cw.slice(0, i).reduce((a2, b2) => a2 + b2, 0));
  const at = (c, i) => (c.r ? cx[i] + cw[i] - 6 : cx[i] + 6);
  const head = (yy) => { doc.setFillColor(...FILL); doc.roundedRect(M, yy - 12, CW, 20, 4, 4, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); columns.forEach((c, i) => doc.text(pdfSafe(String(c.label).toUpperCase()), at(c, i), yy + 1, { align: c.r ? 'right' : 'left' })); doc.setFont('helvetica', 'normal'); };
  head(y); y += 22;
  if (!rows.length) { doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text('Nothing in this period.', M + 6, y + 4); y += 20; }
  for (const r of rows.slice(0, 2000)) {
    doc.setFontSize(8.5);
    const cells = columns.map((c, i) => doc.splitTextToSize(cell(c, r), cw[i] - 10)), n = Math.max(1, ...cells.map((l) => l.length));
    y = ensure(doc, y, n * 11 + 9, H, M, W, (yy) => head(yy));
    doc.setFontSize(8.5); doc.setTextColor(...INK);
    columns.forEach((c, i) => doc.text(cells[i], at(c, i), y, { align: c.r ? 'right' : 'left' }));
    y += (n - 1) * 11; doc.setDrawColor(...LINE); doc.setLineWidth(0.5); doc.line(M, y + 6, W - M, y + 6); y += 18;
  }
  if (totals && rows.length > 1) {
    y = ensure(doc, y, 26, H, M, W); doc.setFillColor(...FILL); doc.roundedRect(M, y - 12, CW, 22, 4, 4, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...INK);
    columns.forEach((c, i) => { const v = i === 0 ? 'Total' : totals[i]; if (v != null && v !== '') doc.text(pdfSafe(v), at(c, i), y + 2, { align: c.r ? 'right' : 'left' }); });
    doc.setFont('helvetica', 'normal');
  }
  footer(doc, W, H, M);
  return doc.output('blob');
}

export async function xlsxBlob(sheets) {
  const data = sheets.map(({ sheet, columns, rows }) => ({
    sheet: sheet.slice(0, 31),
    data: [columns.map((c) => ({ value: c.label, fontWeight: 'bold' })), ...rows.map((r) => columns.map((c) => { const v = c.get ? c.get(r) : r[c.key]; return typeof v === 'number' ? { value: v, type: Number } : { value: v == null ? '' : String(v).replace(/^[=+\-@]/, "'$&"), type: String }; }))],
    columns: columns.map((c) => ({ width: c.w || Math.min(48, Math.max(10, String(c.label).length + 4)) })),
  }));
  return (await xlsxLib())(data).toBlob();
}
export const exportCSV = (name, columns, rows) => saveFile(`${name}.csv`, toCSV(rows, columns));
export async function exportXLSX(name, columns, rows) { try { return await preparing('spreadsheet', async () => saveFile(`${name}.xlsx`, await xlsxBlob([{ sheet: name, columns, rows }]))); } catch (e) { toastError(e); } }

// ---- Accounting: import templates ----
const dmy = (d) => { const x = new Date(d); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
export function xeroInvoicesCSV(invs) {
  const s = S.settings?.integrations || {};
  const rows = [];
  for (const inv of invs) {
    const c = get('customers', inv.customerId) || {};
    for (const it of inv.items || []) rows.push({ c, inv, it });
  }
  return toCSV(rows, [
    { label: '*ContactName', get: (r) => r.c.name }, { label: 'EmailAddress', get: (r) => r.c.email }, { label: 'POAddressLine1', get: (r) => r.c.address },
    { label: '*InvoiceNumber', get: (r) => r.inv.number }, { label: 'Reference', get: (r) => r.inv.reference || get('jobs', r.inv.jobId)?.number || '' },
    { label: '*InvoiceDate', get: (r) => dmy(r.inv.issueDate) }, { label: '*DueDate', get: (r) => dmy(r.inv.dueDate) },
    { label: 'InventoryItemCode', get: () => '' }, { label: '*Description', get: (r) => r.it.desc }, { label: '*Quantity', get: (r) => r.it.qty }, { label: '*UnitAmount', get: (r) => r.it.price },
    { label: 'Discount', get: () => '' }, { label: '*AccountCode', get: () => s.xeroAccount || '200' }, { label: '*TaxType', get: (r) => (r.it.tax === false ? 'GST Free Income' : s.xeroTax || 'GST on Income') }, { label: 'Currency', get: () => 'AUD' },
  ]);
}
export function xeroContactsCSV(custs) {
  return toCSV(custs, [{ label: '*ContactName', get: (c) => c.name }, { label: 'EmailAddress', key: 'email' }, { label: 'POAddressLine1', key: 'address' }, { label: 'PhoneNumber', get: (c) => c.phone || c.mobile }, { label: 'TaxNumber', key: 'abn' }]);
}
export function xeroBillsCSV(exps) {
  const s = S.settings?.integrations || {};
  return toCSV(exps, [{ label: '*ContactName', key: 'supplier' }, { label: '*InvoiceNumber', get: (e) => e.reference || e.id.slice(0, 8) }, { label: '*InvoiceDate', get: (e) => dmy(e.date) }, { label: '*DueDate', get: (e) => dmy(e.dueDate || e.date) }, { label: '*Description', get: (e) => `${e.category}${e.notes ? ' — ' + e.notes : ''}` }, { label: '*Quantity', get: () => 1 }, { label: '*UnitAmount', get: (e) => e.amount }, { label: '*AccountCode', get: () => s.xeroExpenseAccount || '310' }, { label: '*TaxType', get: (e) => (e.gst ? s.xeroExpenseTax || 'GST on Expenses' : 'GST Free Expenses') }, { label: 'Currency', get: () => 'AUD' }]);
}
export function qboInvoicesCSV(invs) {
  const rows = [];
  for (const inv of invs) for (const it of inv.items || []) rows.push({ inv, it, c: get('customers', inv.customerId) || {} });
  return toCSV(rows, [
    { label: 'InvoiceNo', get: (r) => r.inv.number }, { label: 'Customer', get: (r) => r.c.name }, { label: 'InvoiceDate', get: (r) => dmy(r.inv.issueDate) }, { label: 'DueDate', get: (r) => dmy(r.inv.dueDate) },
    { label: 'Terms', get: () => '' }, { label: 'Memo', get: (r) => r.inv.title || '' }, { label: 'Item(Product/Service)', get: () => S.settings?.integrations?.qbIncome || 'Sales' }, { label: 'ItemDescription', get: (r) => r.it.desc },
    { label: 'ItemQuantity', get: (r) => r.it.qty }, { label: 'ItemRate', get: (r) => r.it.price }, { label: 'ItemAmount', get: (r) => round2(r.it.qty * r.it.price) }, { label: 'ItemTaxCode', get: (r) => (r.it.tax === false ? 'GST free' : 'GST') },
  ]);
}
export function qboCustomersCSV(custs) { return toCSV(custs, [{ label: 'Name', key: 'name' }, { label: 'Company', key: 'company' }, { label: 'Email', key: 'email' }, { label: 'Phone', get: (c) => c.phone || c.mobile }, { label: 'Billing address', key: 'address' }, { label: 'ABN', key: 'abn' }]); }
export const stamp = () => isoDay();
export { files };

/* ---------- Job report: what was done, what was found, the photos and the sign-off, as one A4 document ---------- */
// termite work (inspections, treatments, bait stations, pre-purchase, moisture) reports on termites; other jobs on the treatment
export const isTermiteJob = (j) => /termite|inspection|bait|pre-purchase|moisture/i.test(j?.type || '');
const OUT_TONE = { compliant: { fill: [232, 247, 236], ink: [27, 122, 52] }, followup: { fill: [255, 243, 224], ink: [176, 96, 0] }, unsafe: { fill: [253, 233, 235], ink: [196, 22, 28] } };
const OUT_LABEL = {
  termite: { compliant: 'No termite activity found', followup: 'Conducive conditions — action recommended', unsafe: 'Active termites found — treatment required' },
  pest: { compliant: 'Treatment completed', followup: 'Treated — follow-up recommended', unsafe: 'Heavy activity — return visit required' },
};
export const reportOutcomes = (j) => Object.entries(OUT_LABEL[isTermiteJob(j) ? 'termite' : 'pest']).map(([value, label]) => ({ value, label }));
export const reportTitle = (j) => (isTermiteJob(j) && /inspection/i.test(j?.type || '') ? 'Inspection report' : isTermiteJob(j) ? 'Termite report' : 'Service report');
async function imageData(ref, max = 1400) {
  try {
    const blob = await files.blob(ref); if (!blob) return null;
    const url = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    return { data: c.toDataURL('image/jpeg', 0.84), w, h };
  } catch { return null; }
}
export async function jobReportPdf(j0) {
  const jsPDF = await pdfLib();
  const j = { ...j0, title: pdfSafe(j0.title), description: j0.description && pdfSafe(j0.description), checklist: (j0.checklist || []).map((x) => ({ ...x, text: pdfSafe(x.text) })), attachments: (j0.attachments || []).map((f) => ({ ...f, caption: f.caption && pdfSafe(f.caption) })) };
  const rp0 = j0.report || {}, rp = { ...rp0, work: rp0.work && pdfSafe(rp0.work), findings: rp0.findings && pdfSafe(rp0.findings), recommendations: rp0.recommendations && pdfSafe(rp0.recommendations) };
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 46, CW = W - 2 * M;
  const c = get('customers', j.customerId) || {}, site = get('sites', j.siteId);
  const tech = get('team', rp.techId) || get('team', (j.assignees || [])[0]);
  const kind = isTermiteJob(j0) ? 'termite' : 'pest', ok = OUT_TONE[rp.outcome] ? rp.outcome : 'compliant';
  let y = header(doc, reportTitle(j0).replace(/ r/, ' R'), j.number, W, M);
  const oc = { ...OUT_TONE[ok], label: OUT_LABEL[kind][ok] };
  // outcome band
  doc.setFillColor(...oc.fill); doc.roundedRect(M, y - 14, CW, 34, 9, 9, 'F');
  doc.setFillColor(...oc.ink); doc.circle(M + 17, y + 3, 4, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...oc.ink); doc.text(oc.label, M + 30, y + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(fmt(j.completedAt || rp0.signedAt || rp0.updatedAt || new Date(), 'dy'), W - M - 14, y + 7, { align: 'right' });
  y += 44;
  // facts, two columns
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...INK);
  const tl = doc.splitTextToSize(j.title || 'Job', CW); doc.text(tl, M, y + 4); y += tl.length * 20 + 10;
  const hrs = (j.time || []).reduce((a, x) => a + (+x.hours || 0), 0);
  const facts = [
    ['CUSTOMER', [c.name || '—', c.mobile || c.phone, c.email].filter(Boolean).join('\n')], ['SITE ADDRESS', [site?.name && site.name !== 'Home' ? site.name : null, site?.address || c.address || '—'].filter(Boolean).join('\n')],
    ['DATE OF WORK', j.start ? `${fmt(j.start, 'W')}` : '—'], ['TECHNICIAN', tech ? tech.name : '—'],
    ['JOB TYPE', j.type || '—'], ['TIME ON SITE', hrs ? `${hrs % 1 ? hrs.toFixed(1) : hrs} hour${hrs === 1 ? '' : 's'}` : (j.start && j.end ? `${fmtTime(j.start)} – ${fmtTime(j.end)}` : '—')],
  ];
  const colW = (CW - 24) / 2;
  for (let i = 0; i < facts.length; i += 2) {
    let rowH = 0;
    [facts[i], facts[i + 1]].forEach((f, k) => {
      if (!f) return; const x = M + k * (colW + 24);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(f[0], x, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(...INK); const l = doc.splitTextToSize(String(f[1]), colW); doc.text(l, x, y + 14);
      rowH = Math.max(rowH, 14 + l.length * 13);
    });
    y += rowH + 12;
  }
  doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, y, W - M, y); y += 26;
  const section = (title) => { y = ensure(doc, y, 60, H, M, W); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...INK); doc.text(title, M, y); y += 16; };
  const para = (txt) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(50, 50, 55); for (const ln of doc.splitTextToSize(txt, CW)) { y = ensure(doc, y, 14, H, M, W); doc.text(ln, M, y); y += 14.5; } y += 14; };
  if (rp.work || j.description) { section('Work carried out'); para(rp.work || j.description); }
  if (rp.findings) { section('Findings'); para(rp.findings); }
  if (rp.recommendations) { section('Recommendations'); para(rp.recommendations); }
  const cl = j.checklist || [];
  if (cl.length) {
    section('Checklist');
    for (const it of cl) {
      const l = doc.splitTextToSize(it.text, CW - 24); y = ensure(doc, y, l.length * 13 + 8, H, M, W);
      if (it.done) { doc.setFillColor(52, 199, 89); doc.circle(M + 6, y - 3.5, 6, 'F'); doc.setDrawColor(255, 255, 255); doc.setLineWidth(1.4); doc.line(M + 3.2, y - 3.6, M + 5.4, y - 1.4); doc.line(M + 5.4, y - 1.4, M + 9, y - 6); }
      else { doc.setDrawColor(199, 199, 204); doc.setLineWidth(1); doc.circle(M + 6, y - 3.5, 5.5, 'S'); }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(...(it.done ? INK : MUTED)); doc.text(l, M + 20, y); y += l.length * 13 + 8;
    }
    y += 10;
  }
  const assets = (j.assetIds || []).map((a) => get('assets', a)).filter(Boolean);
  if (assets.length) {
    section('Equipment serviced');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text('ITEM', M, y); doc.text('LOCATION', M + CW * 0.45, y); doc.text('NEXT SERVICE', W - M, y, { align: 'right' }); y += 8;
    for (const a of assets) {
      y = ensure(doc, y, 24, H, M, W); doc.setDrawColor(...LINE); doc.line(M, y, W - M, y); y += 15;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(doc.splitTextToSize([a.type, a.make].filter(Boolean).join(' — '), CW * 0.43)[0], M, y);
      doc.setTextColor(...MUTED); doc.text(String(a.location || '—'), M + CW * 0.45, y); doc.text(a.nextDue ? fmt(a.nextDue, 'dy') : '—', W - M, y, { align: 'right' }); y += 8;
    }
    y += 22;
  }
  // photos, two to a row, in stage order
  const order = { Before: 0, During: 1, After: 2 };
  const ph = (j.attachments || []).filter((f) => /^image\//.test(f.type || '') && f.report !== false).sort((a, b) => (order[a.stage] ?? 1) - (order[b.stage] ?? 1));
  if (ph.length) {
    const imgs = await Promise.all(ph.map((f) => imageData(f)));
    y = ensure(doc, y, 240, H, M, W); section('Photos'); y += 2;
    const gap = 16, cw = (CW - gap) / 2, chMax = 186;
    for (let i = 0; i < ph.length; i += 2) {
      const pair = [0, 1].map((k) => (ph[i + k] ? { f: ph[i + k], im: imgs[i + k] } : null)).filter(Boolean);
      const hts = pair.map((p) => (p.im ? Math.min(chMax, cw * (p.im.h / p.im.w)) : 120));
      const capH = pair.map((p) => (p.f.caption ? doc.splitTextToSize(p.f.caption, cw).length * 12 : 0));
      const rowH = Math.max(...hts) + 24 + Math.max(...capH);
      y = ensure(doc, y, rowH, H, M, W);
      pair.forEach((p, k) => {
        const x = M + k * (cw + gap), h = hts[k];
        if (p.im) {
          const iw = Math.min(cw, h * (p.im.w / p.im.h));
          try { doc.saveGraphicsState(); doc.roundedRect(x, y, iw, h, 8, 8, null); doc.clip(); doc.discardPath(); doc.addImage(p.im.data, 'JPEG', x, y, iw, h); doc.restoreGraphicsState(); }
          catch { doc.addImage(p.im.data, 'JPEG', x, y, iw, h); }
        } else { doc.setFillColor(...FILL); doc.roundedRect(x, y, cw, h, 8, 8, 'F'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text('Photo unavailable', x + cw / 2, y + h / 2, { align: 'center' }); }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...ACC); doc.text(String(p.f.stage || 'Photo').toUpperCase(), x, y + h + 14);
        if (p.f.caption) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text(doc.splitTextToSize(p.f.caption, cw), x, y + h + 27); }
      });
      y += rowH + 12;
    }
    y += 6;
  }
  // sign-off
  y = ensure(doc, y, 120, H, M, W);
  doc.setDrawColor(...LINE); doc.line(M, y, W - M, y); y += 24;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...INK); doc.text('Sign-off', M, y); y += 18;
  const b = biz();
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(50, 50, 55);
  const so = doc.splitTextToSize(`${kind === 'termite' ? 'Inspected and reported by' : 'Treatment carried out by'} ${tech?.name || 'our licensed technician'}${b.licence ? ` (licence ${b.licence})` : ''}. ${kind === 'termite' ? (ok === 'unsafe' ? 'Live termites were found. Do not disturb the workings; treatment should start as soon as possible.' : ok === 'followup' ? 'Conditions that attract termites were found; the recommendations above reduce the risk.' : 'No live termites or termite damage were found in the areas inspected on the day of inspection.') + ' This report covers visible and accessible areas only.' : (ok === 'unsafe' ? 'Activity was heavy; a return visit is needed to finish the job.' : ok === 'followup' ? 'Treatment is complete; the recommendations above will keep pests from coming back.' : 'Treatment is complete. Keep children and pets off treated areas until they are dry.')}`, CW);
  doc.text(so, M, y); y += so.length * 14 + 12;
  if (rp.signature && String(rp.signature).startsWith('data:image/png')) { try { doc.addImage(rp.signature, 'PNG', M, y, 150, 50); } catch {} }
  doc.setDrawColor(...LINE); doc.line(M, y + 56, M + 200, y + 56); doc.line(W - M - 150, y + 56, W - M, y + 56);
  doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(tech?.name || 'Technician', M, y + 70); doc.text(fmt(rp.signedAt || j.completedAt || new Date(), 'dy'), W - M - 150, y + 70);
  footer(doc, W, H, M);
  return doc.output('blob');
}
export async function sharePdf(filename, blob) {
  try {
    const f = new File([blob], filename, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: filename.replace(/\.pdf$/, '') }); return true; }
  } catch (e) { if (e?.name === 'AbortError') return false; }
  return saveFile(filename, blob);
}
