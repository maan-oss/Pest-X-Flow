// Starting configuration for a termite and pest control business (Queensland, Australia). Everything here is editable in Settings.
export const JOB_STATUSES = [
  { name: 'Scheduled', color: 'var(--blue)', icon: 'calendar' },
  { name: 'In progress', color: 'var(--orange)', icon: 'play' },
  { name: 'On hold', color: 'var(--gray)', icon: 'hourglass' },
  { name: 'Completed', color: 'var(--green)', icon: 'checkCircle' },
  { name: 'Invoiced', color: 'var(--purple)', icon: 'receipt' },
  { name: 'Cancelled', color: 'var(--red)', icon: 'xCircle' },
];
export const QUOTE_STATUSES = { Draft: 'var(--gray)', Sent: 'var(--blue)', Accepted: 'var(--green)', Declined: 'var(--red)', Expired: 'var(--orange)' };
export const INVOICE_STATUSES = { Draft: 'var(--gray)', Sent: 'var(--blue)', 'Part paid': 'var(--orange)', Paid: 'var(--green)', Overdue: 'var(--red)', Void: 'var(--label3)' };
export const ROLES = ['Owner', 'Office admin', 'Technician', 'Trainee technician', 'Bookkeeper', 'Subcontractor'];

export const DEFAULT_GROUPS = [
  { id: 'g-admin', name: 'Office & admin', color: 'var(--blue)', perms: { customers: 3, jobs: 3, schedule: 3, tasks: 3, pipeline: 3, quotes: 3, invoices: 3, money: 3, documents: 3, forms: 3, team: 2, reports: 2, settings: 1 } },
  { id: 'g-field', name: 'Field technicians', color: 'var(--orange)', perms: { customers: 2, jobs: 2, schedule: 1, tasks: 2, pipeline: 1, quotes: 2, invoices: 1, money: 2, documents: 1, forms: 2, team: 1, reports: 0, settings: 0 } },
  { id: 'g-app', name: 'Trainees', color: 'var(--green)', perms: { customers: 1, jobs: 1, schedule: 1, tasks: 2, pipeline: 0, quotes: 0, invoices: 0, money: 1, documents: 1, forms: 2, team: 1, reports: 0, settings: 0 } },
  { id: 'g-books', name: 'Bookkeeping', color: 'var(--purple)', perms: { customers: 1, jobs: 1, schedule: 0, tasks: 1, pipeline: 1, quotes: 1, invoices: 3, money: 3, documents: 1, forms: 0, team: 0, reports: 2, settings: 0 } },
];

export const DEFAULT_PIPELINES = [
  { id: 'p-sales', name: 'New work', icon: 'target', color: 'var(--blue)', order: 0, stages: [
    { id: 's-new', name: 'New enquiry', prob: 10, color: 'var(--gray)' }, { id: 's-contact', name: 'Contacted', prob: 25, color: 'var(--cyan)' },
    { id: 's-visit', name: 'Inspection booked', prob: 40, color: 'var(--teal)' }, { id: 's-quoted', name: 'Quoted', prob: 60, color: 'var(--blue)' },
    { id: 's-neg', name: 'Negotiating', prob: 80, color: 'var(--indigo)' }, { id: 's-won', name: 'Won', prob: 100, color: 'var(--green)', won: true }, { id: 's-lost', name: 'Lost', prob: 0, color: 'var(--red)', lost: true } ] },
  { id: 'p-maint', name: 'Annual protection plans', icon: 'repeat', color: 'var(--orange)', order: 1, stages: [
    { id: 'm-lead', name: 'Prospect', prob: 15, color: 'var(--gray)' }, { id: 'm-proposal', name: 'Proposal sent', prob: 45, color: 'var(--blue)' },
    { id: 'm-trial', name: 'Trial service', prob: 70, color: 'var(--purple)' }, { id: 'm-signed', name: 'Signed', prob: 100, color: 'var(--green)', won: true }, { id: 'm-lost', name: 'Not proceeding', prob: 0, color: 'var(--red)', lost: true } ] },
];

export const DEFAULT_SETTINGS = {
  trade: 'pest',
  business: { name: '', legalName: '', abn: '', licence: '', email: '', phone: '', address: '', website: '' },
  tax: { name: 'GST', rate: 10 },
  numbering: { job: 'J-', quote: 'Q-', invoice: 'INV-' },
  terms: { quoteValidDays: 30, invoiceDueDays: 14, bank: '', quoteTerms: 'This quote is valid for 30 days. Treatments are carried out by licensed pest management technicians to AS 3660.2 and the product label. Termite barrier and baiting warranties require an annual timber pest inspection to stay current.', invoiceTerms: 'Payment is due within 14 days. Please use the invoice number as your payment reference.' },
  payments: { stripeLink: '', methods: ['Card', 'Bank transfer', 'Cash', 'Cheque'] },
  reminders: { serviceLeadDays: 30, quoteFollowUps: [3, 7], invoiceChase: [1, 7, 14], expiryLeadDays: 30, defaultServiceMonths: 12 },
  automations: { serviceReminders: true, quoteFollowUp: true, invoiceChasing: true, expiryAlerts: true, receipts: true, dealFollowUp: true, jobCompleteInvoiceTask: true, wonDealJobTask: true, webformTask: true, welcomeTask: true, autoSendEmail: false },
  jobTypes: [
    { name: 'Termite inspection', icon: 'ant', color: 'var(--red)' }, { name: 'Termite treatment', icon: 'shield', color: 'var(--orange)' },
    { name: 'Pre-purchase inspection', icon: 'house', color: 'var(--blue)' }, { name: 'General pest control', icon: 'spray', color: 'var(--teal)' },
    { name: 'Bait station service', icon: 'station', color: 'var(--purple)' }, { name: 'Rodent control', icon: 'rodent', color: 'var(--brown,var(--orange))' },
    { name: 'Spiders & cockroaches', icon: 'spider', color: 'var(--indigo)' }, { name: 'Annual protection', icon: 'repeat', color: 'var(--green)' },
    { name: 'Moisture & damage check', icon: 'drop', color: 'var(--cyan)' }, { name: 'Quote visit', icon: 'pin', color: 'var(--gray)' },
  ],
  taskTypes: [
    { name: 'Call', icon: 'phone', color: 'var(--green)' }, { name: 'Email', icon: 'mail', color: 'var(--blue)' }, { name: 'Follow-up', icon: 'repeat', color: 'var(--indigo)' },
    { name: 'Site visit', icon: 'pin', color: 'var(--purple)' }, { name: 'Admin', icon: 'doc', color: 'var(--gray)' }, { name: 'Compliance', icon: 'shield', color: 'var(--orange)' }, { name: 'Order chemicals', icon: 'cart', color: 'var(--teal)' },
  ],
  taskSources: ['Manual', 'Automation', 'Service reminder', 'Webform', 'Job', 'Pipeline', 'Quote follow-up', 'Invoice chase', 'Expiry alert'],
  assetTypes: [
    { name: 'In-ground termite bait station', icon: 'station', months: 2 }, { name: 'Termite monitoring system', icon: 'ant', months: 3 },
    { name: 'Chemical termite barrier', icon: 'shield', months: 12 }, { name: 'Physical termite barrier', icon: 'stack', months: 12 },
    { name: 'Rodent bait station', icon: 'rodent', months: 3 }, { name: 'Annual pest protection', icon: 'spray', months: 12 },
    { name: 'Timber pest inspection', icon: 'house', months: 12 },
  ],
  customerTypes: ['Residential', 'Commercial', 'Strata', 'Real estate agent', 'Property manager', 'Builder'],
  leadSources: ['Google', 'Referral', 'Website form', 'Repeat customer', 'Facebook', 'Real estate agent', 'hipages', 'Builder partner'],
  expenseCategories: ['Materials', 'Chemicals & baits', 'Fuel', 'Vehicle', 'Equipment', 'Subcontractors', 'Insurance', 'Licences & training', 'Phone & software', 'Office', 'Other'],
  templates: {
    quote: { subject: 'Your quote {{number}} from {{business}}', body: 'Hi {{first}},\n\nThanks for the opportunity. Your quote {{number}} for {{total}} is attached.\n\nIt’s valid until {{expiry}}. Reply to this email to accept, or call us on {{phone}} with any questions.\n\nKind regards,\n{{sender}}\n{{business}}' },
    invoice: { subject: 'Invoice {{number}} from {{business}}', body: 'Hi {{first}},\n\nPlease find invoice {{number}} for {{total}} attached, due {{due}}.\n\n{{paylink}}\n\nThank you for your business.\n{{sender}}\n{{business}}' },
    chase: { subject: 'Reminder: invoice {{number}} is {{overdue}}', body: 'Hi {{first}},\n\nA friendly reminder that invoice {{number}} for {{balance}} was due on {{due}}.\n\n{{paylink}}\n\nIf you’ve already paid, thank you — please ignore this message.\n\n{{sender}}\n{{business}}' },
    receipt: { subject: 'Payment received — {{number}}', body: 'Hi {{first}},\n\nThanks — we’ve received your payment of {{amount}} for invoice {{number}}. Your receipt is attached.\n\n{{business}}' },
    followUp: { subject: 'Following up on quote {{number}}', body: 'Hi {{first}},\n\nJust checking in on the quote we sent for {{total}}. Happy to answer any questions or adjust the scope.\n\n{{sender}}\n{{business}}' },
    reminder: { subject: '{{asset}} service due at {{site}}', body: 'Hi {{first}},\n\nOur records show your {{asset}} at {{site}} is due for its service on {{date}}. Reply with a time that suits and we’ll book it in.\n\n{{business}} · {{phone}}' },
    welcome: { subject: 'Welcome to {{business}}', body: 'Hi {{first}},\n\nThanks for choosing {{business}}. Save this email — you can reach us any time on {{phone}}.\n\n{{sender}}' },
  },
  integrations: { gmail: false, xeroAccount: '200', xeroTax: 'GST on Income', xeroExpenseAccount: '310', xeroExpenseTax: 'GST on Expenses', qbIncome: 'Sales' },
};

export const DEFAULT_FOLDERS = [
  { id: 'fd-lic', name: 'Licences & insurance', icon: 'shield', color: 'var(--orange)', access: 'admin' },
  { id: 'fd-cert', name: 'Inspection reports & certificates', icon: 'checkCircle', color: 'var(--green)', access: 'all' },
  { id: 'fd-swms', name: 'Safety data sheets & SWMS', icon: 'warn', color: 'var(--red)', access: 'all' },
  { id: 'fd-supp', name: 'Supplier price lists', icon: 'cart', color: 'var(--teal)', access: 'admin' },
  { id: 'fd-cust', name: 'Customer documents', icon: 'people', color: 'var(--blue)', access: 'all' },
];

export const DEFAULT_FORMS = [
  { id: 'ft-tpi', name: 'Timber pest inspection (AS 4349.3)', icon: 'ant', color: 'var(--red)', category: 'Inspections', fields: [
    { id: 'h1', type: 'heading', label: 'Property' }, { id: 'f1', type: 'text', label: 'Property address', required: true },
    { id: 'f2', type: 'select', label: 'Construction', options: ['Slab on ground', 'Suspended timber floor', 'Mixed', 'Highset'] },
    { id: 'f3', type: 'select', label: 'Weather on the day', options: ['Dry', 'Recent rain', 'Raining'] },
    { id: 'h2', type: 'heading', label: 'Findings' }, { id: 'f4', type: 'passfail', label: 'No live termites found', required: true }, { id: 'f5', type: 'passfail', label: 'No termite damage found', required: true },
    { id: 'f6', type: 'passfail', label: 'No conducive conditions (moisture, timber–soil contact, bridged slab edge)' }, { id: 'f7', type: 'passfail', label: 'Existing barrier or bait system intact' },
    { id: 'f8', type: 'checkbox', label: 'Thermal imaging used' }, { id: 'f9', type: 'checkbox', label: 'Moisture meter readings taken' }, { id: 'f10', type: 'textarea', label: 'Areas not accessible' },
    { id: 'f11', type: 'textarea', label: 'Findings and recommendations' }, { id: 'f12', type: 'photo', label: 'Photos' }, { id: 'f13', type: 'signature', label: 'Inspector signature', required: true } ] },
  { id: 'ft-treat', name: 'Termite treatment record', icon: 'shield', color: 'var(--orange)', category: 'Treatments', fields: [
    { id: 'f1', type: 'select', label: 'Treatment type', options: ['Chemical soil barrier', 'Baiting system', 'Direct (nest/workings)', 'Foam'], required: true },
    { id: 'f2', type: 'text', label: 'Product used', required: true }, { id: 'f3', type: 'text', label: 'Batch number' }, { id: 'f4', type: 'number', label: 'Volume applied (litres)' },
    { id: 'f5', type: 'number', label: 'Linear metres treated' }, { id: 'f6', type: 'textarea', label: 'Areas treated' }, { id: 'f7', type: 'checkbox', label: 'Durable notice fixed in meter box' },
    { id: 'f8', type: 'date', label: 'Next inspection due' }, { id: 'f9', type: 'photo', label: 'Photos' }, { id: 'f10', type: 'signature', label: 'Technician signature', required: true } ] },
  { id: 'ft-bait', name: 'Bait station service', icon: 'station', color: 'var(--purple)', category: 'Treatments', fields: [
    { id: 'f1', type: 'number', label: 'Stations checked', required: true }, { id: 'f2', type: 'number', label: 'Stations with termite activity' }, { id: 'f3', type: 'number', label: 'Stations re-baited' },
    { id: 'f4', type: 'passfail', label: 'Colony elimination confirmed' }, { id: 'f5', type: 'textarea', label: 'Notes' }, { id: 'f6', type: 'date', label: 'Next service due' }, { id: 'f7', type: 'signature', label: 'Signature', required: true } ] },
  { id: 'ft-swms', name: 'Pre-start safety check (SWMS)', icon: 'warn', color: 'var(--red)', category: 'Safety', fields: [
    { id: 'f1', type: 'checkbox', label: 'SDS for every product on board' }, { id: 'f2', type: 'checkbox', label: 'PPE worn (respirator, gloves, eyewear, overalls)' }, { id: 'f3', type: 'checkbox', label: 'Children, pets and fish tanks cleared from the area' },
    { id: 'f4', type: 'checkbox', label: 'Roof void and subfloor access safe' }, { id: 'f5', type: 'checkbox', label: 'Spill kit in vehicle' }, { id: 'f6', type: 'textarea', label: 'Site hazards' }, { id: 'f7', type: 'signature', label: 'Technician signature', required: true } ] },
  { id: 'ft-handover', name: 'Job completion & customer sign-off', icon: 'signature', color: 'var(--blue)', category: 'Jobs', fields: [
    { id: 'f1', type: 'textarea', label: 'Work completed', required: true }, { id: 'f2', type: 'checkbox', label: 'Re-entry times explained' }, { id: 'f3', type: 'checkbox', label: 'Customer shown treated areas' },
    { id: 'f4', type: 'select', label: 'Customer satisfaction', options: ['Very happy', 'Happy', 'Neutral', 'Unhappy'] }, { id: 'f5', type: 'photo', label: 'Completion photos' }, { id: 'f6', type: 'signature', label: 'Customer signature', required: true } ] },
];

export const DEFAULT_PRICEBOOK = [
  { id: 'pb-1', name: 'Termite inspection (thermal imaging, written report)', unit: 'ea', price: 279, cost: 0, category: 'Inspections' },
  { id: 'pb-2', name: 'Pre-purchase timber pest inspection', unit: 'ea', price: 330, cost: 0, category: 'Inspections' },
  { id: 'pb-3', name: 'General pest control — house', unit: 'ea', price: 199, cost: 38, category: 'Treatments' },
  { id: 'pb-4', name: 'Annual protection (inspection + general pest)', unit: 'ea', price: 349, cost: 45, category: 'Packages' },
  { id: 'pb-5', name: 'Chemical termite barrier', unit: 'm', price: 85, cost: 22, category: 'Treatments' },
  { id: 'pb-6', name: 'In-ground bait station supply and install', unit: 'ea', price: 160, cost: 48, category: 'Materials' },
  { id: 'pb-7', name: 'Bait station service visit', unit: 'ea', price: 120, cost: 15, category: 'Treatments' },
  { id: 'pb-8', name: 'Rodent control (3 stations)', unit: 'ea', price: 180, cost: 30, category: 'Treatments' },
  { id: 'pb-9', name: 'Spider and cockroach treatment', unit: 'ea', price: 165, cost: 25, category: 'Treatments' },
  { id: 'pb-10', name: 'Labour — licensed technician', unit: 'hr', price: 110, cost: 48, category: 'Labour' },
  { id: 'pb-11', name: 'Call-out fee', unit: 'ea', price: 95, cost: 0, category: 'Labour' },
];

// the checklist a new job starts with
export const JOB_CHECKLIST = [{ id: 'c1', text: 'SWMS and safety data sheets checked', done: false }, { id: 'c2', text: 'Roof void, subfloor and perimeter inspected', done: false }, { id: 'c3', text: 'Thermal imaging and moisture readings taken', done: false }, { id: 'c4', text: 'Photos taken of findings and treated areas', done: false }, { id: 'c5', text: 'Customer walked through findings and re-entry times', done: false }];
