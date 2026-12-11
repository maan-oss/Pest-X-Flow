// Shared helpers: ids, dates, money, CSV, validation, sanitising.
// street and suburb only, for tight table cells: the state and postcode are the same on almost every row
export const shortAddr = (a) => String(a || '').replace(/,?\s*(QLD|NSW|VIC|SA|WA|TAS|NT|ACT)\b\s*\d{4}\s*$/i, '').replace(/,?\s*Australia\s*$/i, '').trim();
export const uid = (p = '') => p + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2) + Date.now().toString(36));
export const now = () => new Date().toISOString();
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m; }, {});
export const by = (f, dir = 1) => (a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; };
export const uniq = (a) => [...new Set(a)];

const nf = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const nf0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
export const money = (n, whole) => (whole ? nf0 : nf).format(Number(n) || 0);
export const compact = (n) => { n = Number(n) || 0; const a = Math.abs(n); return a >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : a >= 1e4 ? '$' + Math.round(n / 1e3) + 'k' : a >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'k' : money(n, true); };
export const pct = (n) => `${Math.round((Number(n) || 0) * 100)}%`;
export const plural = (n, w, p) => `${n} ${n === 1 ? w : p || w + 's'}`;

// ---- dates (local time) ----
export const D = (x) => (x instanceof Date ? new Date(x) : x ? new Date(x) : new Date());
export const isoDay = (d = new Date()) => { d = D(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const sod = (d) => { d = D(d); d.setHours(0, 0, 0, 0); return d; };
export const addDays = (d, n) => { d = D(d); d.setDate(d.getDate() + n); return d; };
export const addMonths = (d, n) => { d = D(d); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d; };
export const dayDiff = (a, b = new Date()) => Math.round((sod(a) - sod(b)) / 864e5);
export const sameDay = (a, b) => isoDay(a) === isoDay(b);
export const startOfWeek = (d) => { d = sod(d); const w = (d.getDay() + 6) % 7; return addDays(d, -w); };
export const startOfMonth = (d) => { d = sod(d); d.setDate(1); return d; };
export const monthKey = (d) => isoDay(d).slice(0, 7);
const dtf = (o) => new Intl.DateTimeFormat('en-AU', o);
const F = { d: dtf({ day: 'numeric', month: 'short' }), dy: dtf({ day: 'numeric', month: 'short', year: 'numeric' }), w: dtf({ weekday: 'short', day: 'numeric', month: 'short' }), W: dtf({ weekday: 'long', day: 'numeric', month: 'long' }), t: dtf({ hour: 'numeric', minute: '2-digit' }), m: dtf({ month: 'short' }), my: dtf({ month: 'long', year: 'numeric' }), wd: dtf({ weekday: 'short' }) };
export const fmt = (d, s = 'dy') => { if (!d) return ''; const x = D(d); if (isNaN(x)) return ''; return F[s].format(x).replace(' am', 'am').replace(' pm', 'pm'); };
export const fmtTime = (d) => fmt(d, 't');
export const fmtDay = (d) => { if (!d) return ''; const n = dayDiff(d); if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday'; if (n > 1 && n < 7) return fmt(d, 'w').split(' ')[0].replace(/,$/, ''); return fmt(d, D(d).getFullYear() === new Date().getFullYear() ? 'd' : 'dy'); };
export const rel = (d) => { if (!d) return ''; const s = (Date.now() - D(d)) / 1000; if (s < 45) return 'Just now'; if (s < 3600) return `${Math.round(s / 60)}m ago`; if (s < 86400) return `${Math.round(s / 3600)}h ago`; if (s < 604800) return `${Math.round(s / 86400)}d ago`; return fmtDay(d); };
export const dueText = (d) => { if (!d) return ''; const n = dayDiff(d); if (n < -1) return `${-n} days overdue`; if (n === -1) return 'Due yesterday'; if (n === 0) return 'Due today'; if (n === 1) return 'Due tomorrow'; if (n < 31) return `Due in ${n} days`; return `Due ${fmt(d, 'dy')}`; };
export const toLocalInput = (d) => { if (!d) return ''; const x = D(d); return `${isoDay(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };

// ---- strings ----
export const initials = (s = '') => s.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const PALETTE = ['--blue', '--green', '--orange', '--purple', '--pink', '--teal', '--indigo', '--red', '--cyan', '--mint', '--brown'];
export const colorFor = (s = '') => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return `var(${PALETTE[Math.abs(h) % PALETTE.length]})`; };
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
export const match = (q, ...fields) => { const t = norm(q); if (!t) return true; const hay = norm(fields.filter(Boolean).join(' ')); return t.split(/\s+/).every((w) => hay.includes(w)); };
export const isEmail = (s) => /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i.test(String(s || '').trim());
export const cleanPhone = (s) => String(s || '').replace(/[^\d+]/g, '');
export const telHref = (s) => 'tel:' + cleanPhone(s);
export const smsHref = (s, body) => 'sms:' + cleanPhone(s) + (body ? (/iPhone|iPad|Mac/.test(navigator.userAgent) ? '&' : '?') + 'body=' + encodeURIComponent(body) : '');
export const mailHref = (to, subject, body) => `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
export const debounce = (fn, ms = 300) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = (...a) => { clearTimeout(t); fn(...a); }; return f; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fileSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b > 1024 ? Math.round(b / 1024) + ' KB' : (b || 0) + ' B');
export const safeUrl = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

// ---- sanitising (defence against prototype pollution, oversized payloads, control chars) ----
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const COLOR_RE = /^(var\(--[a-z0-9]+\)|#[0-9a-fA-F]{3,8})$/;
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export function sanitize(v, depth = 0) {
  if (depth > 12) return null;
  if (v == null) return v ?? null;
  if (typeof v === 'string') return v.replace(CTRL, '').slice(0, 20000);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.slice(0, 2000).map((x) => sanitize(x, depth + 1));
  if (typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k) || k.length > 80) continue;
      if (k === 'color' && v[k] != null && !COLOR_RE.test(String(v[k]))) continue;
      const s = sanitize(v[k], depth + 1); if (s !== undefined) o[k] = s;
    }
    return o;
  }
  return null;
}

// ---- totals ----
export function totals(items = [], discount = 0, taxRate = 10) {
  let sub = 0, tax = 0;
  for (const it of items) { const line = round2((Number(it.qty) || 0) * (Number(it.price) || 0)); sub += line; if (it.tax !== false) tax += line * taxRate / 100; }
  const disc = round2(Math.min(sub, Number(discount) || 0));
  const ratio = sub ? (sub - disc) / sub : 1;
  tax = round2(tax * ratio);
  return { sub: round2(sub), disc, tax, total: round2(sub - disc + tax) };
}

// ---- CSV (RFC 4180) with spreadsheet formula-injection guard ----
const guard = (s) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
export function toCSV(rows, cols) {
  const esc = (v) => { let s = v == null ? '' : typeof v === 'number' ? String(v) : guard(String(v)); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(','))].join('\r\n');
}
export function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  text = String(text).replace(/^﻿/, '');
  const first = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : 2000);
  const cnt = (ch) => first.split(ch).length;
  const delim = cnt('\t') > cnt(',') && cnt('\t') > cnt(';') ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
    if (rows.length > 20000) break;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}
export const toB64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };

// ---- crypto (passcode) ----
export async function hashPin(pin, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 210000, hash: 'SHA-256' }, key, 256);
  return toB64(bits);
}

// ---------- addresses: one canonical line, "12 Oak St, Ashgrove QLD 4060" ----------
export const AU_STATES = ['QLD', 'NSW', 'VIC', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
const ST_RE = 'QLD|NSW|VIC|SA|WA|TAS|NT|ACT';
export function parseAddr(v) {
  const t = String(v || '').replace(/\s+/g, ' ').trim();
  const out = { street: '', suburb: '', state: '', postcode: '' };
  if (!t) return out;
  let rest = t;
  const m = t.match(new RegExp(`^(.*?)[,\\s]+(${ST_RE})\\b[,\\s]*(\\d{4})?$`, 'i')) || t.match(/^(.*?)[,\s]+()(\d{4})$/);
  if (m) { rest = m[1].replace(/,\s*$/, '').trim(); out.state = (m[2] || '').toUpperCase(); out.postcode = m[3] || ''; }
  const k = rest.lastIndexOf(',');
  if (m && k >= 0) { out.street = rest.slice(0, k).trim(); out.suburb = rest.slice(k + 1).trim(); }
  else out.street = rest;
  return out;
}
export function joinAddr(p) {
  const street = String(p.street || '').replace(/\s+/g, ' ').trim().replace(/,+$/, ''), suburb = String(p.suburb || '').replace(/\s+/g, ' ').trim(), pc = String(p.postcode || '').replace(/\D/g, '').slice(0, 4);
  if (!street && !suburb && !pc) return '';
  const tail = [suburb, (suburb || pc) && p.state, pc].filter(Boolean).join(' ');
  return [street, tail].filter(Boolean).join(', ');
}
// what is still missing from an address, in words — '' when it is complete
export function addrMissing(v) {
  if (!String(v || '').trim()) return '';
  const p = parseAddr(v), need = [!p.street && 'street', !p.suburb && 'suburb', !p.state && 'state', !/^\d{4}$/.test(p.postcode) && 'postcode'].filter(Boolean);
  return need.length ? `Add the ${need.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : '';
}
export const mapsUrl = (addr) => `https://maps.apple.com/?daddr=${encodeURIComponent(addr || '')}`;
