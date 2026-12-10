// One-off move from the app's first life (an electrician's job app) to PestX Flow: anything still on the old
// starting configuration becomes the pest-control one. Whatever the business changed itself is left alone.
import { S, list, get, save, remove, saveSettings, can } from './store.js';
import { DEFAULT_SETTINGS, DEFAULT_FORMS, DEFAULT_PRICEBOOK } from './defaults.js';

const OLD = {
  jobTypes: ['Installation', 'Fault finding', 'Switchboard upgrade', 'Smoke alarm compliance', 'Test & tag', 'Emergency lighting', 'EV charger', 'Solar & battery', 'Maintenance', 'Quote visit'],
  assetTypes: ['Switchboard', 'Safety switch (RCD)', 'Smoke alarm', 'Emergency & exit lighting', 'Test & tag (portable appliances)', 'Solar inverter', 'Battery system', 'EV charger', 'Hot water system', 'Generator'],
  customerTypes: ['Residential', 'Commercial', 'Strata', 'Industrial', 'Property manager', 'Builder'],
  leadSources: ['Google', 'Referral', 'Website form', 'Repeat customer', 'Facebook', 'Signage', 'hipages', 'Builder partner'],
  expenseCategories: ['Materials', 'Fuel', 'Vehicle', 'Tools & equipment', 'Subcontractors', 'Insurance', 'Licences & training', 'Phone & software', 'Office', 'Other'],
  forms: { 'ft-smoke': 'Smoke alarm compliance check', 'ft-rcd': 'RCD test record', 'ft-swms': 'Pre-start safety check (SWMS)', 'ft-eml': 'Emergency lighting 6-monthly test', 'ft-handover': 'Job completion & customer sign-off' },
  price: { 'pb-1': 'Call-out and first hour', 'pb-2': 'Labour — licensed electrician', 'pb-3': 'Labour — apprentice', 'pb-4': 'Photoelectric smoke alarm, 240V interconnected', 'pb-5': 'Safety switch (RCBO) supply and fit', 'pb-6': 'Switchboard upgrade — single phase, 12 pole', 'pb-7': 'Double power point supply and install', 'pb-8': 'LED downlight 10W, tri-colour', 'pb-9': '7kW EV charger install (standard run)', 'pb-10': 'Test and tag per item', 'pb-11': 'RCD trip-time testing per board', 'pb-12': 'Emergency light test per fitting' },
};
const same = (arr, names) => Array.isArray(arr) && arr.length === names.length && arr.every((x, i) => (typeof x === 'string' ? x : x?.name) === names[i]);
const q = { silent: true, skipHooks: true };

export function migrateTrade() {
  const st = S.settings;
  if (!S.ready || !S.canWrite || !st?.setupDone || st.trade === 'pest') return false;
  if (!(S.isOwner || S.member?.role === 'Owner' || S.mode === 'local' || can('settings', 3))) return false;
  try {
    const patch = { trade: 'pest' };
    for (const k of ['jobTypes', 'assetTypes', 'customerTypes', 'leadSources', 'expenseCategories']) if (same(st[k], OLD[k])) patch[k] = DEFAULT_SETTINGS[k];
    if (Array.isArray(st.taskTypes)) patch.taskTypes = st.taskTypes.map((t) => (t.name === 'Order parts' ? { ...t, name: 'Order chemicals' } : t));
    if (/AS\/NZS 3000/.test(st.terms?.quoteTerms || '')) patch.terms = { ...st.terms, quoteTerms: DEFAULT_SETTINGS.terms.quoteTerms };
    saveSettings(patch);
    // forms and price book: only the untouched starting ones, and only forms nobody has filled in
    const used = new Set(list('submissions').map((s) => s.templateId));
    const swap = (c, olds, defs, skip) => {
      for (const [id, name] of Object.entries(olds)) { const cur = S.data[c]?.get(id); if (!cur || cur.deleted || cur.name !== name || skip?.(id)) continue; const nd = defs.find((d) => d.id === id); if (nd) save(c, { ...nd, deleted: false }, q); else remove(c, id); }
      for (const d of defs) if (!S.data[c]?.get(d.id)) save(c, d, q);
    };
    swap('formTemplates', OLD.forms, DEFAULT_FORMS, (id) => used.has(id));
    swap('pricebook', OLD.price, DEFAULT_PRICEBOOK);
    for (const g of list('groups')) { if (g.id === 'g-field' && g.name === 'Field electricians') save('groups', { id: g.id, name: 'Field technicians' }, q); if (g.id === 'g-app' && g.name === 'Apprentices') save('groups', { id: g.id, name: 'Trainees' }, q); }
    for (const p of list('pipelines')) {
      if (p.id === 'p-maint' && p.name === 'Maintenance contracts') save('pipelines', { id: p.id, name: 'Annual protection plans' }, q);
      if (p.id === 'p-sales' && (p.icon === 'bolt' || (p.stages || []).some((s) => s.id === 's-visit' && s.name === 'Site visit'))) save('pipelines', { id: p.id, icon: p.icon === 'bolt' ? 'target' : p.icon, stages: (p.stages || []).map((s) => (s.id === 's-visit' && s.name === 'Site visit' ? { ...s, name: 'Inspection booked' } : s)) }, q);
    }
    for (const m of list('team')) { if (m.role === 'Electrician') save('team', { id: m.id, role: 'Technician' }, q); if (m.role === 'Apprentice') save('team', { id: m.id, role: 'Trainee technician' }, q); }
    return true;
  } catch { return false; }
}
