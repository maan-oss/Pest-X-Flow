// PestX Flow and the PestX website. A request made on the website's booking form is collected here and filed as a
// customer (matched to an existing one by phone or email), a site at the address given and a scheduled job on the
// day and time window asked for — with the customer's photos on it, and a task to call and confirm.
import { S, list, save, saveSettings, files, lock, nextNumber, emit } from './store.js';
import { joinAddr, parseAddr, norm, now } from './util.js';
import { JOB_CHECKLIST } from './defaults.js';

export const WEBSITE = 'https://pestx-tawny.vercel.app';
export const web = { busy: false, lastSync: null, error: '', made: 0 }; // live status, shown in Settings
export const webCfg = () => S.settings?.integrations?.website || {};
export const webReady = () => !!(webCfg().key && webCfg().on !== false);
const base = (url) => String(url || webCfg().url || WEBSITE).replace(/\/+$/, '');
const setCfg = (patch) => saveSettings({ integrations: { ...(S.settings.integrations || {}), website: { ...webCfg(), ...patch } } });

async function call(path, key, url) {
  let r;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
  try { r = await fetch(base(url) + path, { headers: { Authorization: 'Bearer ' + (key || webCfg().key) }, cache: 'no-store', signal: ac.signal }); }
  catch { throw new Error('Could not reach the website. Check the connection and try again.'); }
  finally { clearTimeout(t); }
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok || !j?.ok) throw new Error(j?.error || (r.status === 401 ? 'That connection code is not right' : `The website answered ${r.status}`));
  return j;
}

// the link the owner opens once per device: …/#connect=<code>. Read it before anything else rewrites the address,
// and take it out of the address bar and history straight away.
let pendingLink = null;
try {
  const m = /[#&?]connect=([A-Za-z0-9_-]{16,128})(?:&site=([^&]+))?/.exec(location.hash || '');
  if (m) { pendingLink = { key: m[1], url: m[2] ? decodeURIComponent(m[2]) : '' }; history.replaceState(null, '', location.pathname + location.search); }
} catch {}
export const takeConnectLink = () => { const l = pendingLink; pendingLink = null; return l; };
export const okSite = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.hostname === 'localhost' ? x.origin : ''; } catch { return ''; } };

/** Checks the code against the website, stores it and collects whatever is waiting. */
export async function connectWebsite(key, url) {
  key = String(key || '').trim(); const site = url ? okSite(url) : '';
  if (key.length < 16) throw new Error('Paste the whole connection code');
  if (url && !site) throw new Error('That website address is not valid');
  await call('/api/inbox?ping=1', key, site || WEBSITE);
  await setCfg({ key, url: site && site !== WEBSITE ? site : '', on: true, cursor: webCfg().cursor || '', connectedAt: now() });
  return syncWebsite({ manual: true });
}
export const disconnectWebsite = () => setCfg({ key: '', on: false });

const digits = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; };
const addrKey = (a) => { const p = parseAddr(a); return norm([p.street, p.suburb].join('|')).replace(/[.,]/g, '').replace(/\b(road|rd)\b/g, 'rd').replace(/\b(street|st)\b/g, 'st').replace(/\b(avenue|ave)\b/g, 'ave').replace(/\s+/g, ' '); };
const HOURS = { 'Termite inspection': 1.5, 'Pre-purchase inspection': 2, 'General pest control': 1, 'Annual protection': 1.5 };

function jobTypeFor(service) {
  const types = (S.settings?.jobTypes || []).map((t) => t.name), has = (n) => types.find((t) => norm(t) === norm(n));
  return has(service) || (/quote|not sure/i.test(service) && (has('Quote visit') || has('Termite treatment'))) || types[0] || service;
}
async function photoRefs(photos, at) {
  const out = [];
  for (const p of photos || []) {
    try {
      const bin = atob(p.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const ref = await files.put(new File([u8], p.name || 'photo.jpg', { type: p.type || 'image/jpeg' }));
      out.push({ ...ref, stage: 'Before', report: true, takenAt: at, caption: 'Sent by the customer' });
    } catch (e) { console.error(e); }
  }
  return out;
}

/** Files one website booking. Returns the job, or null when that booking is already here. */
export async function importBooking(entry) {
  const b = entry.booking || {}, id = entry.id; if (!id || !b.name) return null;
  for (const j of S.data.jobs.values()) if (j.webBookingId === id) return null; // also true for one that was deleted here
  const s = S.settings || {}, address = joinAddr({ street: b.street, suburb: b.suburb, state: 'QLD', postcode: b.postcode });
  const mobile = /^(\+?61\s?4|04)/.test(String(b.phone || '').trim());

  // customer: the one already on file with this phone or email, or a new one
  const p = digits(b.phone), e = norm(b.email);
  let cust = list('customers').find((c) => (p && (digits(c.mobile) === p || digits(c.phone) === p)) || (e && norm(c.email) === e));
  if (cust) {
    const fill = {}; if (!cust.email && b.email) fill.email = b.email; if (!cust.mobile && !cust.phone && b.phone) fill[mobile ? 'mobile' : 'phone'] = b.phone; if (!cust.address && address) fill.address = address;
    if (Object.keys(fill).length) cust = save('customers', { id: cust.id, ...fill }, { note: 'Details added from a website booking' });
  } else {
    cust = save('customers', { name: b.name, type: b.property === 'Commercial' ? 'Commercial' : 'Residential', status: 'Active', email: b.email || '', [mobile ? 'mobile' : 'phone']: b.phone || '', address,
      source: 'Website form', serviceIntervalMonths: s.reminders?.defaultServiceMonths ?? 12 });
  }

  // site: the customer's site at this address, or a new one
  const mine = list('sites').filter((x) => x.customerId === cust.id);
  let site = address ? mine.find((x) => addrKey(x.address) === addrKey(address)) : mine[0];
  if (!site && address) {
    const first = !mine.length, name = first ? (b.property === 'Commercial' ? 'Main site' : 'Home') : (b.street || b.suburb);
    site = save('sites', { customerId: cust.id, name, address, access: [b.pets && 'Pets at home', b.builtOn && b.builtOn !== 'Not sure' && `Built on ${b.builtOn.toLowerCase()}`].filter(Boolean).join(' · ') });
  }

  // job: on the day asked for, at the start of the window
  const pm = b.window === 'Afternoon'; let start = b.day ? new Date(`${b.day}T${pm ? '13' : '08'}:00:00`) : null;
  if (!start || isNaN(start) || start < new Date(Date.now() - 864e5)) { start = new Date(); start.setDate(start.getDate() + 1); start.setHours(8, 0, 0, 0); }
  const hours = HOURS[b.service] || 1.5, unsure = /not sure/i.test(b.service || '');
  const lines = [`Booked on the website${b.dayLabel ? ` for ${b.dayLabel}` : ''}, ${pm ? 'afternoon (12–5)' : 'morning (7–12)'}. Call to confirm the time.`,
    [b.property, b.builtOn && b.builtOn !== 'Not sure' && `built on ${b.builtOn.toLowerCase()}`].filter(Boolean).join(', '),
    b.pets && 'Pets at home.', b.textOnTheWay && 'Text when on the way.', b.notes && `\nFrom the customer: ${b.notes}`].filter(Boolean);
  const attachments = await photoRefs(entry.photos, entry.receivedAt || now());
  const job = save('jobs', {
    title: unsure ? 'Website enquiry — not sure what is needed' : b.service, type: jobTypeFor(b.service || ''), customerId: cust.id, siteId: site?.id || null,
    status: 'Scheduled', priority: 'normal', start: start.toISOString(), end: new Date(start.getTime() + hours * 3600e3).toISOString(), assignees: [],
    description: lines.join('\n'), checklist: JOB_CHECKLIST.map((x) => ({ ...x })), attachments,
    number: nextNumber('jobs', s.numbering?.job || 'J-'), source: 'Website', webBookingId: id, webWindow: b.window || 'Morning', webReceivedAt: entry.receivedAt || now(),
  });
  if (s.automations?.webformTask !== false) {
    save('tasks', { status: 'open', priority: 'high', title: `Confirm website booking: ${b.name}${b.dayLabel ? `, ${b.dayLabel} ${pm ? 'afternoon' : 'morning'}` : ''}`, type: 'Call', source: 'Webform',
      jobId: job.id, customerId: cust.id, due: new Date(Date.now() + 3600e3).toISOString(), notes: b.phone ? `Call ${b.phone}` : '' }, { skipHooks: true });
  }
  return job;
}

let running = null; const listeners = new Set();
export const onWebBookings = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
/** Collects new bookings from the website. Safe to call often: it does nothing unless connected, and never runs twice at once. */
export function syncWebsite(opts = {}) { if (!running) running = run(opts).finally(() => { running = null; }); return running; }
async function run({ manual }) {
  if (!webReady() || !S.canWrite || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  if (!(await lock('websync', 60e3)) && !manual) return 0;
  web.busy = true; emit(); const jobs = [];
  try {
    for (let page = 0; page < 12; page++) {
      const r = await call('/api/inbox?after=' + encodeURIComponent(webCfg().cursor || ''));
      for (const entry of r.bookings || []) { const j = await importBooking(entry); if (j) jobs.push(j); }
      if (r.bookings?.length) await setCfg({ cursor: r.bookings[r.bookings.length - 1].key });
      if (!r.more || !r.bookings?.length) break;
    }
    web.error = ''; web.lastSync = now(); web.made += jobs.length;
  } catch (e) { web.error = e.message || 'Could not reach the website'; if (manual) throw e; }
  finally { web.busy = false; emit(); }
  if (jobs.length) for (const fn of listeners) { try { fn(jobs); } catch (e) { console.error(e); } }
  return jobs.length;
}
/** Checks on start, every 90 seconds while the app is in front, and whenever it comes back to the front or back online. */
export function startWebSync() {
  const tick = () => { if (document.visibilityState === 'visible') syncWebsite().catch(() => {}); };
  setTimeout(tick, 1800); setInterval(tick, 90e3);
  document.addEventListener('visibilitychange', tick); addEventListener('online', tick);
}
