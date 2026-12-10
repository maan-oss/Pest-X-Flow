// Documents out: PDFs (quotes, invoices, receipts, job reports, forms, reports), Excel/CSV exports and
// accounting-system import files (Xero, QuickBooks Online).
import { jsPDF } from 'jspdf';
import writeExcelFile from 'write-excel-file/universal';
import { S, get, list, files } from './store.js';
import { money, fmt, fmtTime, totals, toCSV, round2, isoDay } from './util.js';
import { toast, toastError } from './ui.jsx';

export async function saveFile(filename, data) {
  const dl = S.caps.downloads;
  if (dl) {
    try { await dl.save({ filename, data }); return true; }
    catch (e) { if (e?.code === 'declined') return false; if (!['unavailable', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e?.code)) { toastError(new Error(e?.message || 'Couldn’t save the file')); return false; } }
  }
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: filename.endsWith('.csv') ? 'text/csv' : 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  } catch { toast('Downloads aren’t available here', { icon: 'warn', color: 'var(--orange)' }); return false; }
}
export const canDownload = () => true;

const INK = [29, 29, 31], MUTED = [110, 110, 115], LINE = [229, 229, 234], ACC = [0, 113, 227], FILL = [245, 245, 247];
function biz() { return S.settings?.business || {}; }
// the PestX mark (the interlaced X, white on blue), drawn once to a PNG for documents
let MARK = null;
export function markPNG() {
  if (MARK) return MARK;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.scale(3, 3);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#36AAFF'); gr.addColorStop(1, '#0060D4'); rr(0, 0, 64, 64, 15); g.fillStyle = gr; g.fill();
    // the X: a heavy stroke over a lighter one, with a clear gap where they cross (glyph box 7.6..24.4 of 32, scaled to 64)
    g.save(); g.translate(15.2, 15.2); g.scale(33.6 / 24, 33.6 / 24); g.translate(-4, -4);
    const heavy = () => { g.beginPath(); g.moveTo(4, 4); g.lineTo(11.4, 4); g.lineTo(28, 28); g.lineTo(20.6, 28); g.closePath(); };
    g.fillStyle = 'rgba(255,255,255,.78)'; g.beginPath(); g.moveTo(23.4, 4); g.lineTo(28, 4); g.lineTo(8.6, 28); g.lineTo(4, 28); g.closePath(); g.fill();
    g.globalCompositeOperation = 'destination-out'; heavy(); g.lineWidth = 2.6; g.lineJoin = 'round'; g.stroke(); g.fill();
    g.globalCompositeOperation = 'source-over'; heavy(); g.fillStyle = '#fff'; g.fill(); g.restore();
    MARK = c.toDataURL('image/png');
  } catch { MARK = null; }
  return MARK;
}
function header(doc, title, number, W, M) {
  const b = biz();
  const mk = markPNG(); if (mk) doc.addImage(mk, 'PNG', M, M, 26, 26); else { doc.setFillColor(0, 113, 227); doc.roundedRect(M, M, 26, 26, 6, 6, 'F'); }
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(b.name || 'Your business', M + 36, M + 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  const sub = [b.abn && `ABN ${b.abn}`, b.licence && `Licence ${b.licence}`].filter(Boolean).join('  ·  ');
  doc.text(sub || ' ', M + 36, M + 24);
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(24); doc.text(title, W - M, M + 16, { align: 'right' });
  if (number) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(number, W - M, M + 30, { align: 'right' }); }
  doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  const contact = [b.phone, b.email, b.website].filter(Boolean).join('  ·  ');
  if (contact) doc.text(contact, M + 36, M + 35);
  if (b.address) doc.text(b.address, M + 36, M + 46);
  doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, M + 60, W - M, M + 60);
  return M + 84;
}
function footer(doc, W, H, M) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(`${biz().name || ''}`, M, H - 24); doc.text(`Page ${i} of ${pages}`, W - M, H - 24, { align: 'right' }); }
}
function ensure(doc, y, need, H, M, W, redraw) { if (y + need > H - 60) { doc.addPage(); y = M + 10; redraw?.(y); return M + 30; } return y; }

export function financialPdf({ kind, rec }) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 48;
  const c = get('customers', rec.customerId) || {};
  const site = get('sites', rec.siteId);
  const contact = list('contacts').find((x) => x.customerId === c.id && x.primary) || null;
  const tx = S.settings?.tax || { name: 'GST', rate: 10 };
  const t = totals(rec.items, rec.discount, tx.rate);
  const paid = round2((rec.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0));
  let y = header(doc, kind === 'quote' ? 'Quote' : kind === 'receipt' ? 'Receipt' : 'Tax Invoice', rec.number, W, M);
  // parties
  doc.setFontSize(8); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text(kind === 'quote' ? 'PREPARED FOR' : 'BILL TO', M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(...INK);
  const toLines = [c.name, contact?.name && contact.name !== c.name ? `Attn: ${contact.name}` : null, c.address, c.email, c.phone || c.mobile].filter(Boolean);
  toLines.forEach((l, i) => doc.text(String(l), M, y + 16 + i * 14));
  const meta = kind === 'quote'
    ? [['Date', fmt(rec.issueDate)], ['Valid until', fmt(rec.expiryDate)], site && ['Site', site.name]]
    : kind === 'receipt' ? [['Invoice', rec.number], ['Paid', fmt((rec.payments || []).at(-1)?.date)], ['Amount', money(paid)]]
      : [['Issued', fmt(rec.issueDate)], ['Due', fmt(rec.dueDate)], site && ['Site', site.name], rec.reference && ['Reference', rec.reference]];
  meta.filter(Boolean).forEach(([k, v], i) => { doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(k, W - M - 150, y + 16 + i * 15); doc.setTextColor(...INK); doc.setFontSize(10); doc.text(String(v || '—'), W - M, y + 16 + i * 15, { align: 'right' }); });
  y += Math.max(toLines.length, meta.length) * 15 + 34;
  if (rec.title) { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text(doc.splitTextToSize(rec.title, W - 2 * M), M, y); y += 22; doc.setFont('helvetica', 'normal'); }
  // items
  const cols = [M, W - M - 250, W - M - 175, W - M - 90, W - M];
  const head = (yy) => { doc.setFillColor(...FILL); doc.roundedRect(M - 8, yy - 13, W - 2 * M + 16, 22, 5, 5, 'F'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text('DESCRIPTION', cols[0], yy + 1); doc.text('QTY', cols[1] + 30, yy + 1, { align: 'right' }); doc.text('UNIT PRICE', cols[3] - 6, yy + 1, { align: 'right' }); doc.text(tx.name, cols[3] + 22, yy + 1, { align: 'right' }); doc.text('AMOUNT', cols[4], yy + 1, { align: 'right' }); doc.setFont('helvetica', 'normal'); };
  if (kind !== 'receipt') {
    head(y); y += 24;
    for (const it of rec.items || []) {
      const lines = doc.splitTextToSize(String(it.desc || ''), cols[1] - M - 20);
      y = ensure(doc, y, lines.length * 13 + 12, H, M, W, (yy) => head(yy));
      doc.setFontSize(10); doc.setTextColor(...INK); doc.text(lines, cols[0], y);
      doc.text(String(it.qty ?? ''), cols[1] + 30, y, { align: 'right' });
      doc.text(money(it.price), cols[3] - 6, y, { align: 'right' });
      doc.setTextColor(...MUTED); doc.text(it.tax === false ? '—' : `${tx.rate}%`, cols[3] + 22, y, { align: 'right' });
      doc.setTextColor(...INK); doc.text(money(round2(it.qty * it.price)), cols[4], y, { align: 'right' });
      y += lines.length * 13 + 8; doc.setDrawColor(...LINE); doc.line(M, y - 4, W - M, y - 4); y += 6;
    }
  }
  // totals
  y = ensure(doc, y, 120, H, M, W);
  const rows = kind === 'receipt' ? [['Invoice total', money(t.total)], ['Paid to date', money(paid)], ['Balance', money(round2(t.total - paid)), true]]
    : [['Subtotal', money(t.sub)], t.disc ? ['Discount', '−' + money(t.disc)] : null, [`${tx.name} (${tx.rate}%)`, money(t.tax)], ['Total (AUD)', money(t.total), true], kind === 'invoice' && paid ? ['Paid', '−' + money(paid)] : null, kind === 'invoice' && paid ? ['Balance due', money(round2(t.total - paid)), true] : null].filter(Boolean);
  y += 6;
  rows.forEach(([k, v, b]) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(b ? 12 : 10); doc.setTextColor(...(b ? INK : MUTED)); doc.text(k, W - M - 200, y); doc.setTextColor(...INK); doc.text(v, W - M, y, { align: 'right' }); y += b ? 20 : 16; });
  if (kind === 'receipt' || (kind === 'invoice' && paid >= t.total && t.total > 0)) { doc.setDrawColor(52, 199, 89); doc.setTextColor(52, 199, 89); doc.setLineWidth(1.5); doc.roundedRect(M, y - 52, 90, 30, 8, 8, 'S'); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text('PAID', M + 45, y - 32, { align: 'center' }); doc.setLineWidth(0.6); }
  doc.setFont('helvetica', 'normal');
  // payment / terms
  y += 14;
  const st = S.settings || {};
  if (kind === 'invoice' && paid < t.total) {
    y = ensure(doc, y, 90, H, M, W);
    doc.setFillColor(...FILL); doc.roundedRect(M - 8, y - 4, W - 2 * M + 16, 64, 8, 8, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text('How to pay', M + 4, y + 14);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...MUTED);
    doc.text(st.terms?.bank ? `Bank transfer: ${st.terms.bank} · Reference ${rec.number}` : `Reference ${rec.number}`, M + 4, y + 30);
    if (st.payments?.stripeLink) { doc.setTextColor(...ACC); doc.textWithLink('Pay securely by card online', M + 4, y + 46, { url: payLink(rec) || st.payments.stripeLink }); }
    y += 84;
  }
  const terms = kind === 'quote' ? (rec.terms || st.terms?.quoteTerms) : kind === 'invoice' ? (rec.terms || st.terms?.invoiceTerms) : '';
  if (rec.notes) { y = ensure(doc, y, 40, H, M, W); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text('NOTES', M, y); doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK); const l = doc.splitTextToSize(rec.notes, W - 2 * M); doc.text(l, M, y + 14); y += l.length * 12 + 26; }
  if (terms) { y = ensure(doc, y, 40, H, M, W); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.text('TERMS', M, y); doc.setFont('helvetica', 'normal'); const l = doc.splitTextToSize(terms, W - 2 * M); doc.text(l, M, y + 14); y += l.length * 12 + 20; }
  if (kind === 'quote') { y = ensure(doc, y, 60, H, M, W); doc.setDrawColor(...LINE); doc.line(M, y + 30, M + 200, y + 30); doc.line(W - M - 140, y + 30, W - M, y + 30); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text('Accepted by (signature & name)', M, y + 44); doc.text('Date', W - M - 140, y + 44); }
  footer(doc, W, H, M);
  return doc.output('blob');
}
export function payLink(inv) {
  const base = S.settings?.payments?.stripeLink;
  if (!base) return '';
  try { const u = new URL(base); if (u.protocol !== 'https:') return ''; u.searchParams.set('client_reference_id', inv.number.replace(/[^\w-]/g, '')); const c = get('customers', inv.customerId); if (c?.email) u.searchParams.set('prefilled_email', c.email); return u.href; } catch { return ''; }
}

export async function formPdf(sub) {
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

export function tablePdf({ title, subtitle, kpis = [], columns, rows }) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: columns.length > 5 ? 'landscape' : 'portrait' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40;
  let y = header(doc, title, subtitle, W, M);
  if (kpis.length) { const bw = (W - 2 * M - (kpis.length - 1) * 10) / kpis.length; kpis.forEach(([k, v], i) => { const x = M + i * (bw + 10); doc.setFillColor(...FILL); doc.roundedRect(x, y - 10, bw, 46, 8, 8, 'F'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(String(k).toUpperCase(), x + 10, y + 4); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); doc.text(String(v), x + 10, y + 24); doc.setFont('helvetica', 'normal'); }); y += 60; }
  const cw = (W - 2 * M) / columns.length;
  const head = (yy) => { doc.setFillColor(...FILL); doc.rect(M, yy - 12, W - 2 * M, 20, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...MUTED); columns.forEach((c, i) => doc.text(String(c.label).toUpperCase(), c.r ? M + (i + 1) * cw - 6 : M + i * cw + 6, yy + 1, { align: c.r ? 'right' : 'left' })); doc.setFont('helvetica', 'normal'); };
  head(y); y += 22;
  for (const r of rows.slice(0, 2000)) {
    y = ensure(doc, y, 18, H, M, W, (yy) => head(yy));
    doc.setFontSize(8.5); doc.setTextColor(...INK);
    columns.forEach((c, i) => { const v = c.get ? c.get(r) : r[c.key]; const s = doc.splitTextToSize(String(v ?? ''), cw - 10)[0] || ''; doc.text(s, c.r ? M + (i + 1) * cw - 6 : M + i * cw + 6, y, { align: c.r ? 'right' : 'left' }); });
    doc.setDrawColor(...LINE); doc.line(M, y + 6, W - M, y + 6); y += 18;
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
  return writeExcelFile(data).toBlob();
}
export const exportCSV = (name, columns, rows) => saveFile(`${name}.csv`, toCSV(rows, columns));
export async function exportXLSX(name, columns, rows) { try { return saveFile(`${name}.xlsx`, await xlsxBlob([{ sheet: name, columns, rows }])); } catch (e) { toastError(e); } }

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
// the PDF's built-in fonts carry Latin-1 only: spell out the few symbols technicians actually type
const pdfSafe = (t) => String(t ?? '').replace(/MΩ/g, ' MOhm').replace(/kΩ/g, ' kOhm').replace(/Ω/g, ' Ohm').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/[✓✔]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/  +/g, ' ');
export async function jobReportPdf(j0) {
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
    ['CUSTOMER', c.name || '—'], ['SITE', site?.address || c.address || '—'],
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
