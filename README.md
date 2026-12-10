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
