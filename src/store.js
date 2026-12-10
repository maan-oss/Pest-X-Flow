// Data layer: live cloud sync through the artifact database (shared with the team, realtime across phone + desktop),
// with an on-device IndexedDB fallback. Every write is sanitised, validated, queued one-at-a-time per document,
// retried on transient errors and recorded in the audit history.
import { useEffect, useReducer } from 'preact/hooks';
import { uid, now, sanitize, isoDay, sleep, isEmail } from './util.js';

export const COLS = ['customers', 'contacts', 'sites', 'assets', 'jobs', 'tasks', 'pipelines', 'deals', 'quotes', 'invoices', 'expenses', 'documents', 'folders', 'formTemplates', 'submissions', 'team', 'groups', 'messages', 'pricebook', 'reportSchedules'];
export const S = { dbAdmin: false, ready: false, mode: null, data: {}, log: new Map(), settings: null, prefs: {}, version: 0, sync: 'idle', pending: 0, me: null, isOwner: false, member: null, caps: {}, canWrite: true, viewOnly: false, loadPct: 0, ephemeral: false, lastError: null };
COLS.forEach((c) => (S.data[c] = new Map()));

// ---------- subscriptions ----------
const subs = new Set();
let queued = false;
export function emit() {
  S.version++;
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; subs.forEach((f) => f()); }, 0);
}
export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => { subs.add(force); return () => subs.delete(force); }, []);
  return S;
}
const ver = {};
const cache = {};
const touch = (c) => { ver[c] = (ver[c] || 0) + 1; };
export function list(c) {
  const v = ver[c] || 0, e = cache[c];
  if (e && e.v === v) return e.arr;
  const arr = [...S.data[c].values()].filter((r) => !r.deleted);
  cache[c] = { v, arr };
  return arr;
}
export const trashed = (c) => [...S.data[c].values()].filter((r) => r.deleted);
export const get = (c, id) => (id ? S.data[c]?.get(id) : undefined);
export const live = (c, id) => { const r = get(c, id); return r && !r.deleted ? r : undefined; };

// ---------- validation ----------
const R = {
  customers: { name: 'req|s160', email: 'email', phone: 's40', mobile: 's40', address: 's300', notes: 's8000', serviceIntervalMonths: 'n+' },
  contacts: { name: 'req|s120', email: 'email', phone: 's40', customerId: 'req' },
  sites: { name: 'req|s160', address: 's300', customerId: 'req' },
  assets: { type: 'req|s80', customerId: 'req', serviceIntervalMonths: 'n+' },
  jobs: { title: 'req|s200', customerId: 'req', description: 's8000' },
  tasks: { title: 'req|s200', notes: 's8000' },
  pipelines: { name: 'req|s80' },
  deals: { title: 'req|s200', value: 'n+', pipelineId: 'req', stageId: 'req' },
  quotes: { customerId: 'req', number: 'req|s30' },
  invoices: { customerId: 'req', number: 'req|s30' },
  expenses: { supplier: 'req|s160', amount: 'n+', date: 'req' },
  documents: { name: 'req|s200' },
  folders: { name: 'req|s80' },
  formTemplates: { name: 'req|s120' },
  submissions: { templateId: 'req' },
  team: { name: 'req|s120', email: 'email' },
  groups: { name: 'req|s80' },
  messages: { channel: 'req' },
  pricebook: { name: 'req|s200', price: 'n+' },
  reportSchedules: { report: 'req' },
};
const LABELS = { name: 'Name', title: 'Title', email: 'Email', customerId: 'Customer', supplier: 'Supplier', amount: 'Amount', date: 'Date', type: 'Type', value: 'Value', number: 'Number', templateId: 'Form', pipelineId: 'Pipeline', stageId: 'Stage', channel: 'Channel', report: 'Report', price: 'Price' };
export class ValidationError extends Error { constructor(m, f) { super(m); this.field = f; } }
function validate(c, r) {
  const rules = R[c] || {};
  for (const [k, spec] of Object.entries(rules)) {
    for (const rule of spec.split('|')) {
      let v = r[k];
      if (rule === 'req' && (v == null || String(v).trim() === '')) throw new ValidationError(`${LABELS[k] || k} is required`, k);
      if (rule[0] === 's' && v != null) r[k] = String(v).trim().slice(0, +rule.slice(1));
      if (rule === 'email' && v && !isEmail(v)) throw new ValidationError('Enter a valid email address', k);
      if (rule === 'email' && v) r[k] = String(v).trim().toLowerCase();
      if (rule === 'n+' && v != null && v !== '') { v = Number(v); if (!Number.isFinite(v) || v < 0) throw new ValidationError(`${LABELS[k] || k} must be zero or more`, k); r[k] = v; }
    }
  }
  return r;
}

// ---------- labels ----------
export function labelOf(c, r) {
  if (!r) return '';
  switch (c) {
    case 'jobs': return `${r.number || ''} ${r.title || ''}`.trim();
    case 'quotes': case 'invoices': return r.number || '';
    case 'tasks': case 'deals': return r.title || '';
    case 'expenses': return r.supplier || '';
    case 'assets': return [r.type, r.make, r.location].filter(Boolean).join(' · ');
    case 'submissions': return get('formTemplates', r.templateId)?.name || 'Form';
    default: return r.name || r.title || '';
  }
}
export const NOUN = { customers: 'customer', contacts: 'contact', sites: 'site', assets: 'asset', jobs: 'job', tasks: 'task', pipelines: 'pipeline', deals: 'deal', quotes: 'quote', invoices: 'invoice', expenses: 'expense', documents: 'document', folders: 'folder', formTemplates: 'form', submissions: 'form response', team: 'team member', groups: 'group', messages: 'message', pricebook: 'price book item', reportSchedules: 'report schedule' };

// ---------- backend ----------
let backend = null;
const hooks = [];
export const onSave = (fn) => hooks.push(fn);
function setPending(d) {
  S.pending = Math.max(0, S.pending + d);
  S.sync = S.pending ? 'saving' : S.mode === 'local' ? (S.ephemeral ? 'off' : 'local') : 'saved';
  emit();
}
const errHandlers = [];
export const onError = (fn) => errHandlers.push(fn);
function reportErr(e, what) {
  S.lastError = e; S.sync = 'error';
  const code = e?.code;
  const msg = code === 'quota_exceeded' ? 'Storage is full. Archive or delete old records to keep saving.' : code === 'invalid_argument' ? (S.viewOnly ? 'You have view-only access.' : 'You don’t have permission to change that.') : code === 'revoked' ? 'Access to this CRM changed. Reload to continue.' : `Couldn’t save ${what || 'changes'}. Retrying when you’re back online.`;
  if (code === 'invalid_argument' && S.viewOnly) S.canWrite = false;
  errHandlers.forEach((f) => f(msg));
  emit();
}

// Global concurrency cap keeps bulk actions (imports, sample data) inside the store's write budget.
let inflight = 0; const waiters = [];
const acquire = () => (inflight < 6 ? (inflight++, Promise.resolve()) : new Promise((r) => waiters.push(r)));
const release = () => { const w = waiters.shift(); if (w) w(); else inflight--; };
function queue() {
  const q = new Map();
  return (key, fn) => {
    const prev = q.get(key) || Promise.resolve();
    setPending(1);
    const p = prev.catch(() => {}).then(async () => {
      await acquire();
      try {
        for (let i = 0; ; i++) {
          try { return await fn(); } catch (e) {
            if ((e?.code === 'unavailable' || e?.code === 'resource_exhausted' || e?.name === 'TransactionInactiveError') && i < 5) { await sleep(600 * 2 ** i + Math.random() * 500); continue; }
            throw e;
          }
        }
      } finally { release(); }
    });
    q.set(key, p);
    p.catch((e) => reportErr(e)).finally(() => { setPending(-1); if (q.get(key) === p) q.delete(key); });
    return p;
  };
}

const DEVICE = (() => { try { let d = localStorage.getItem('circuit.device'); if (!d) { d = uid().slice(0, 8); localStorage.setItem('circuit.device', d); } return d; } catch { return uid().slice(0, 8); } })();

function cloudBackend(db, assets, userId) {
  const enqueue = queue();
  const unsubs = [];
  return {
    async init(progress) {
      const total = COLS.length + 2;
      let done = 0;
      const seen = new Set();
      const mark = (k) => { if (!seen.has(k)) { seen.add(k); done++; progress(done / total); } };
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 10000);
        const check = () => { if (done >= total) { clearTimeout(timer); resolve(); } };
        for (const c of COLS) {
          unsubs.push(db.collection(c).onSnapshot((snap) => {
            for (const ch of snap.docChanges()) {
              if (ch.type === 'removed') S.data[c].delete(ch.doc.id);
              else S.data[c].set(ch.doc.id, { ...sanitize(ch.doc.data()), id: ch.doc.id });
            }
            touch(c); emit(); mark(c); check();
          }, (e) => { console.warn('sync', c, e); mark(c); check(); if (e?.code === 'revoked') reportErr(e); }));
        }
        unsubs.push(db.doc('settings/main').onSnapshot((d) => { S.settings = d.exists ? sanitize(d.data()) : null; emit(); mark('settings'); check(); }, () => { mark('settings'); check(); }));
        unsubs.push(db.collection('log').orderBy('day', 'desc').limit(240).onSnapshot((snap) => {
          for (const ch of snap.docChanges()) { if (ch.type === 'removed') S.log.delete(ch.doc.id); else { const ev = ch.doc.data()?.events; S.log.set(ch.doc.id, Array.isArray(ev) ? sanitize(ev) : []); } }
          touchLog(); emit(); mark('log'); check();
        }, () => { mark('log'); check(); }));
      });
      if (userId) {
        try { const p = await db.doc(`data/users/${userId}/prefs`).get(); if (p.exists) S.prefs = { ...S.prefs, ...sanitize(p.data()) }; } catch {}
      }
    },
    write: (c, rec) => {
      const p = enqueue(`${c}/${rec.id}`, () => db.doc(`${c}/${rec.id}`).set(rec));
      p.catch(async () => { try { const d = await db.doc(`${c}/${rec.id}`).get(); if (d.exists) S.data[c].set(rec.id, { ...sanitize(d.data()), id: rec.id }); else S.data[c].delete(rec.id); touch(c); emit(); } catch {} });
      return p;
    },
    del: (c, id) => enqueue(`${c}/${id}`, () => db.doc(`${c}/${id}`).delete()),
    writeLog: (key, events) => enqueue(`log/${key}`, () => db.doc(`log/${key}`).set({ day: key.slice(0, 10), events })),
    writeSettings: (s) => { const p = enqueue('settings/main', () => db.doc('settings/main').set(s)); p.catch(async () => { try { const d = await db.doc('settings/main').get(); if (d.exists) { S.settings = sanitize(d.data()); emit(); } } catch {} }); return p; },
    writePrefs: (p) => userId ? enqueue('prefs', () => db.doc(`data/users/${userId}/prefs`).set(p)) : Promise.resolve(),
    async lock(name, holder, ttlMs = 90000) { try { const r = await db.doc(`locks/${name}`).acquire({ holder, ttlMs }); return r.acquired; } catch { return false; } },
    files: {
      can: !!assets,
      async put(file) {
        if (!assets) throw new Error('Uploading files needs edit access to this CRM.');
        const a = await assets.upload(file);
        return { aid: a.id, name: file.name, size: a.sizeBytes ?? file.size, type: a.contentType || file.type };
      },
      url: (ref) => (ref?.aid ? '/_blob/' + encodeURIComponent(ref.aid) : null),
      async remove(ref) { try { if (ref?.aid && assets) await assets.delete(ref.aid); } catch {} },
    },
  };
}

function idb() {
  return new Promise((res, rej) => {
    try {
      const r = indexedDB.open('circuit-crm', 2);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs'); if (!d.objectStoreNames.contains('files')) d.createObjectStore('files'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
}
const tx = (d, store, mode, fn) => new Promise((res, rej) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });

async function localBackend() {
  let d = null;
  try { d = await idb(); } catch { S.ephemeral = true; }
  const enqueue = queue();
  const urls = new Map();
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('circuit-crm') : null;
  const put = (k, v) => (d ? enqueue(k, () => tx(d, 'docs', 'readwrite', (s) => s.put(v, k))).then(() => bc?.postMessage({ k, v })) : Promise.resolve());
  const apply = (k, v) => {
    const [c, id] = k.split('/');
    if (c === 'settings') S.settings = v;
    else if (c === 'log') S.log.set(id, v?.events || []);
    else if (S.data[c]) { if (v == null) S.data[c].delete(id); else S.data[c].set(id, v); touch(c); }
  };
  if (bc) bc.onmessage = (e) => { apply(e.data.k, e.data.v); touchLog(); emit(); };
  return {
    async init(progress) {
      if (!d) return progress(1);
      const keys = await tx(d, 'docs', 'readonly', (s) => s.getAllKeys());
      const vals = await tx(d, 'docs', 'readonly', (s) => s.getAll());
      keys.forEach((k, i) => apply(k, vals[i]));
      COLS.forEach(touch); touchLog(); progress(1);
      try { S.prefs = { ...S.prefs, ...JSON.parse(localStorage.getItem('circuit.prefs') || '{}') }; } catch {}
    },
    write: (c, rec) => put(`${c}/${rec.id}`, rec),
    del: (c, id) => (d ? enqueue(`${c}/${id}`, () => tx(d, 'docs', 'readwrite', (s) => s.delete(`${c}/${id}`))).then(() => bc?.postMessage({ k: `${c}/${id}`, v: null })) : Promise.resolve()),
    writeLog: (key, events) => put(`log/${key}`, { day: key.slice(0, 10), events }),
    writeSettings: (s) => put('settings/main', s),
    writePrefs: (p) => { try { localStorage.setItem('circuit.prefs', JSON.stringify(p)); } catch {} return Promise.resolve(); },
    lock: async () => true,
    files: {
      can: true,
      async put(file) {
        const id = uid('f');
        if (d) await tx(d, 'files', 'readwrite', (s) => s.put(file, id));
        urls.set(id, URL.createObjectURL(file));
        return { lid: id, name: file.name, size: file.size, type: file.type };
      },
      url: (ref) => (ref?.lid ? urls.get(ref.lid) || null : null),
      async load(ref) {
        if (!ref?.lid || !d) return null;
        if (urls.has(ref.lid)) return urls.get(ref.lid);
        const b = await tx(d, 'files', 'readonly', (s) => s.get(ref.lid));
        if (!b) return null;
        const u = URL.createObjectURL(b); urls.set(ref.lid, u); emit(); return u;
      },
      async blob(ref) { if (!ref?.lid || !d) return null; return tx(d, 'files', 'readonly', (s) => s.get(ref.lid)); },
      async remove(ref) { if (ref?.lid && d) await tx(d, 'files', 'readwrite', (s) => s.delete(ref.lid)); },
    },
  };
}

// ---------- boot ----------
const capP = (name) => {
  try {
    if (!window.claude?.use) return Promise.resolve(null);
    return Promise.race([window.claude.use(name).catch(() => null), sleep(12000).then(() => null)]);
  } catch { return Promise.resolve(null); }
};
export async function boot() {
  try { S.prefs = JSON.parse(localStorage.getItem('circuit.prefs') || '{}'); } catch {}
  const [db, user, assets, downloads, mcp] = await Promise.all(['db', 'user', 'assets', 'downloads', 'mcp'].map(capP));
  S.caps = { db: !!db, user, downloads, mcp, assets: !!assets };
  let userId = null;
  if (user) {
    try { userId = await user.id(); } catch {}
    try { S.isOwner = !!(await user.isOwner()); } catch {}
    try { S.dbAdmin = S.isOwner || !!(await user.canEdit()); } catch {}
    try { const me = await user.me(); S.me = { id: userId, name: me?.name || '', email: (me?.email || '').toLowerCase() }; } catch {}
    try { const w = await user.can('data.write'); if (w === false) { S.canWrite = false; S.viewOnly = true; } } catch {}
  }
  if (db) { S.mode = 'cloud'; backend = cloudBackend(db, assets, userId); }
  else { S.mode = 'local'; backend = await localBackend(); S.isOwner = true; S.dbAdmin = true; }
  await backend.init((p) => { S.loadPct = p; emit(); });
  S.sync = S.mode === 'local' ? (S.ephemeral ? 'off' : 'local') : 'saved';
  resolveMember();
  S.ready = true; emit();
}
export function resolveMember() {
  const team = list('team');
  let m = null;
  if (S.prefs.viewAs && (S.mode === 'local')) m = team.find((t) => t.id === S.prefs.viewAs);
  if (!m && S.me?.email) m = team.find((t) => t.active !== false && (t.email || '').toLowerCase() === S.me.email);
  if (!m && (S.isOwner || S.mode === 'local')) m = team.find((t) => t.role === 'Owner') || null;
  S.member = m;
}

// ---------- writes ----------
const deferred = new Map();
export function flushDeferred() { for (const [k, d] of deferred) { clearTimeout(d.t); backend?.write(d.c, S.data[d.c].get(d.id)); } deferred.clear(); }
addEventListener('pagehide', () => flushDeferred());
const CHANGE_SKIP = new Set(['updatedAt', 'updatedBy', 'createdAt', 'createdBy', 'id', 'history', 'items', 'checklist', 'payments', 'attachments', 'followUps', 'chaseLog', 'reminded', 'values', 'stageHistory', 'readBy']);
export function save(c, patch, opts = {}) {
  if (!S.canWrite) throw new ValidationError('You have view-only access to this CRM.');
  const prev = patch.id ? S.data[c].get(patch.id) : null;
  const rec = validate(c, sanitize({ ...(prev || {}), ...patch }));
  const t = now();
  if (!rec.id) rec.id = uid();
  if (!prev) { rec.createdAt ||= t; rec.createdBy ||= S.member?.id || null; }
  rec.updatedAt = t; rec.updatedBy = S.member?.id || null;
  S.data[c].set(rec.id, rec); touch(c); emit();
  const key = `${c}/${rec.id}`;
  if (opts.debounce) { clearTimeout(deferred.get(key)?.t); deferred.set(key, { c, id: rec.id, t: setTimeout(() => { deferred.delete(key); backend.write(c, S.data[c].get(rec.id)); }, opts.debounce) }); }
  else { if (deferred.has(key)) { clearTimeout(deferred.get(key).t); deferred.delete(key); } backend.write(c, rec); }
  if (!opts.silent) {
    const custId = c === 'customers' ? rec.id : rec.customerId;
    if (!prev) logEvent({ k: 'create', c, i: rec.id, cu: custId, j: rec.jobId || (c === 'jobs' ? rec.id : undefined), x: `Created ${NOUN[c]} ${labelOf(c, rec)}` });
    else if (patch.deleted && !prev.deleted) logEvent({ k: 'delete', c, i: rec.id, cu: custId, x: `Deleted ${NOUN[c]} ${labelOf(c, rec)}` });
    else {
      const changed = Object.keys(patch).filter((k) => !CHANGE_SKIP.has(k) && JSON.stringify(prev[k]) !== JSON.stringify(rec[k]));
      if (changed.length || opts.note) {
        const x = opts.note || (changed.includes('status') ? `${NOUN[c][0].toUpperCase() + NOUN[c].slice(1)} ${labelOf(c, rec)} → ${rec.status}` : `Edited ${NOUN[c]} ${labelOf(c, rec)} (${changed.slice(0, 4).join(', ')})`);
        logEvent({ k: changed.includes('status') ? 'status' : 'update', c, i: rec.id, cu: custId, j: rec.jobId || (c === 'jobs' ? rec.id : undefined), x, f: changed.slice(0, 8) });
      }
    }
  }
  if (!opts.skipHooks) for (const fn of hooks) { try { fn(c, rec, prev); } catch (e) { console.error(e); } }
  return rec;
}
export const remove = (c, id) => save(c, { id, deleted: true, deletedAt: now() });
export const restore = (c, id) => save(c, { id, deleted: false, deletedAt: null }, { note: `Restored ${NOUN[c]}` });
export async function purge(c, id) {
  const r = S.data[c].get(id);
  if (!r) return;
  for (const a of r.attachments || []) await backend.files.remove(a);
  if (r.file) await backend.files.remove(r.file);
  S.data[c].delete(id); touch(c); emit();
  return backend.del(c, id);
}
export function saveSettings(patch) {
  if (!S.canWrite) throw new ValidationError('You have view-only access.');
  S.settings = sanitize({ ...(S.settings || {}), ...patch, updatedAt: now(), updatedBy: S.member?.id || null });
  emit();
  return backend.writeSettings(S.settings);
}
export function savePrefs(patch) {
  S.prefs = { ...S.prefs, ...patch };
  try { localStorage.setItem('circuit.prefs', JSON.stringify(S.prefs)); } catch {}
  emit();
  return backend?.writePrefs(sanitize(S.prefs));
}
export const whenSaved = async () => { while (S.pending > 0) await sleep(250); };
export const lock = (name, ttl) => backend?.lock(name, DEVICE, ttl) ?? Promise.resolve(false);
export const files = {
  get can() { return backend?.files.can; },
  put: (f) => backend.files.put(f),
  url: (ref) => backend?.files.url(ref),
  load: (ref) => backend?.files.load?.(ref),
  blob: async (ref) => { if (backend?.files.blob) return backend.files.blob(ref); const u = backend?.files.url(ref); if (!u) return null; const r = await fetch(u); return r.ok ? r.blob() : null; },
  remove: (ref) => backend?.files.remove(ref),
};

// ---------- history log (per-device daily buckets: no write conflicts between devices) ----------
let logVer = 0; let logCache = null;
function touchLog() { logVer++; }
const logWriters = new Map();
export function logEvent(e) {
  const ev = sanitize({ id: uid(), t: now(), u: S.member?.id || null, ...e });
  const key = `${isoDay()}_${DEVICE}`;
  const arr = S.log.get(key) || [];
  const next = [...arr, ev].slice(-900);
  S.log.set(key, next); touchLog(); emit();
  let w = logWriters.get(key);
  if (!w) { w = { t: 0 }; logWriters.set(key, w); }
  clearTimeout(w.t);
  w.t = setTimeout(() => backend?.writeLog(key, S.log.get(key)), 700);
  return ev;
}
export function events() {
  if (logCache && logCache.v === logVer) return logCache.arr;
  const arr = [];
  for (const evs of S.log.values()) for (const e of evs) arr.push(e);
  arr.sort((a, b) => (a.t < b.t ? 1 : -1));
  logCache = { v: logVer, arr };
  return arr;
}

// ---------- numbering ----------
export function nextNumber(c, prefix, start = 1001) {
  let max = start - 1;
  for (const r of S.data[c].values()) { const n = parseInt(String(r.number || '').replace(/\D/g, ''), 10); if (n > max) max = n; }
  return `${prefix}${max + 1}`;
}

// ---------- permissions ----------
export const MODULES = [
  { key: 'customers', label: 'Customers & contacts' }, { key: 'jobs', label: 'Jobs' }, { key: 'schedule', label: 'Schedule' }, { key: 'tasks', label: 'Tasks' },
  { key: 'pipeline', label: 'Sales pipeline' }, { key: 'quotes', label: 'Quotes' }, { key: 'invoices', label: 'Invoices & payments' }, { key: 'money', label: 'Expenses & purchases' },
  { key: 'documents', label: 'Documents' }, { key: 'forms', label: 'Forms' }, { key: 'team', label: 'Team' }, { key: 'reports', label: 'Reports' }, { key: 'settings', label: 'Settings & integrations' },
];
export const LEVELS = ['No access', 'View', 'Edit', 'Full'];
export function can(mod, lvl = 1) {
  if (S.viewOnly && lvl > 1) return false;
  const m = S.member;
  if (!m) return S.isOwner || S.mode === 'local';
  if (m.role === 'Owner') return true;
  const g = get('groups', m.groupId);
  const lv = (m.perms && m.perms[mod] != null ? m.perms[mod] : g?.perms?.[mod]) ?? 0;
  return lv >= lvl;
}
