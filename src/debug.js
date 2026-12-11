// Development-only hooks used by the automated UI tests (stripped from production builds).
import { go, push, open, NAV } from './nav.js';
import { list, S, files, save, get } from './store.js';
import { financialPdf, jobReportPdf } from './files.js';
export function install(app = {}) {
  window.__dbg = { files, save, get, financialPdf, jobReportPdf,
    go, push, open, NAV, S, ids: (c) => list(c).map((r) => r.id), prefs: (p) => import('./store.js').then((x) => x.savePrefs(p)), setBiz: (b, t) => import('./store.js').then((x) => x.saveSettings({ business: { ...S.settings.business, ...b }, terms: { ...S.settings.terms, ...(t || {}) } })),
    async sheet(name, arg) {
      const m = {
        job: () => import('./views/jobs.jsx').then((x) => x.editJob(arg)),
        customer: () => import('./views/customers.jsx').then((x) => x.editCustomer(arg)),
        asset: () => import('./views/customers.jsx').then((x) => x.editAsset(null, { customerId: list('customers')[0].id, siteId: list('sites').find((s) => s.customerId === list('customers')[0].id)?.id })),
        task: () => import('./views/tasks.jsx').then((x) => x.editTask(arg)),
        deal: () => import('./views/pipeline.jsx').then((x) => x.editDeal(arg || list('deals')[0].id)),
        expense: () => import('./views/money.jsx').then((x) => x.editExpense()),
        payment: () => import('./views/money.jsx').then((x) => x.recordPayment(list('invoices')[0])),
        email: () => import('./comms.jsx').then((x) => x.composeEmail({ customerId: list('customers')[0].id, subject: 'Invoice INV-1001 from Brightline Electrical', body: 'Hi there,\n\nPlease find your invoice attached.', attachments: [{ filename: 'Invoice INV-1001.pdf', make: async () => new Blob(['x']) }] })),
        sms: () => import('./comms.jsx').then((x) => x.composeSMS({ customerId: list('customers')[0].id })),
        call: () => import('./comms.jsx').then((x) => x.startCall({ customerId: list('customers')[0].id })),
        form: () => import('./views/forms.jsx').then((x) => x.fillForm(list('formTemplates')[0].id, {})),
        member: () => import('./views/team.jsx').then((x) => x.editMember(arg)),
        doc: () => import('./views/documents.jsx').then((x) => x.editDoc(list('documents')[0]?.id)),
      };
      m[name]?.();
    },
    async overlay(name) {
      const ui = await import('./ui.jsx');
      if (name === 'palette') { app.openPalette('smoke'); return; }
      if (name === 'palette0') { app.openPalette(''); return; }
      if (name === 'alert') { ui.confirmBox({ title: 'Delete Harbourview Apartments CTS 41122?', message: 'Their jobs, quotes and invoices stay in your records. You can restore from Settings → Recently deleted.', ok: 'Delete', destructive: true }); return; }
      if (name === 'menu' || name === 'menuR') {
        const items = [{ label: 'Call', icon: 'phone', onClick() {} }, { label: 'Message', icon: 'message', onClick() {} }, { label: 'Email', icon: 'mail', onClick() {} }, { sep: true }, { label: 'Mark invoice as paid and send receipt', icon: 'check', onClick() {} }, { label: 'Delete', icon: 'trash', danger: true, onClick() {} }];
        const x = name === 'menuR' ? innerWidth - 20 : 20;
        ui.openMenu({ clientX: x, clientY: 80, currentTarget: null }, items); return;
      }
      if (name === 'toast') ui.toast('Invoice INV-1061 sent to accounts.toowong@example.com', { icon: 'check' });
    },
  };
}
