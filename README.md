# PestX Flow

The job app for PestX: customers and sites, jobs and scheduling, on-site photos, inspection and treatment reports as PDFs, quotes, invoices, payments, tasks, team and reports. Built for iPhone and Android first, works on any computer.

## Build

```
npm ci
npm run build      # writes dist/index.html (one self-contained file)
```

`npm run dev` builds without minifying. Vercel runs `npm run build` and serves `dist/`.

## Data

Deployed on its own (Vercel), PestX Flow keeps its data in the browser on each device. Opened inside Claude as an artifact, it syncs across devices and the team and can send email through Gmail.

## Website bookings

PestX Flow collects booking requests from the PestX website (`/api/inbox` on that site) and files each one as a customer — matched to an existing one by phone or email — a site at the address given, and a scheduled job on the day and time window asked for, with the customer's photos attached and a call-to-confirm task.

Connect a device once by opening `…/#connect=<connection code>` or pasting the code in Settings → Integrations → PestX website. The code is the website's `INBOX_KEY`; it is stored in this workspace's settings and never in the code.
