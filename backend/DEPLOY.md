# Deployment Guide (Render + Vercel)

## 1. Supabase Setup
Run [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase SQL Editor to create `public.inquiries` (with `timeline` nullable and Row Level Security enabled).

---

## 2. Backend on Render
Create a **Web Service** on Render connected to your repository:

- **Root Directory:** `backend`
- **Environment:** `Node`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

### Required Environment Variables (Render)
Set these in **Render → Environment** (never commit real values):

- `NODE_ENV=production`
- `PORT=5001` *(Render also injects `PORT` automatically)*
- `FRONTEND_URL=https://your-site.vercel.app` *(comma-separated if you also use a custom domain)*
- `SUPABASE_URL=https://your-project-ref.supabase.co`
- `SUPABASE_SECRET_KEY=<your-supabase-secret-or-service-role-key>`
- `ADMIN_EXPORT_KEY=<your-long-random-admin-export-secret>`
- `TEAM_EMAIL=<your-team-notification-email>`

**Email Provider (choose one):**
- **Resend (recommended):**
  - `RESEND_API_KEY=<your-resend-api-key>`
  - `RESEND_FROM=MirenSwan Inquiries <no-reply@yourdomain.com>`
- **Nodemailer SMTP:**
  - `SMTP_HOST=<smtp-host>`
  - `SMTP_PORT=587`
  - `SMTP_USER=<smtp-user>`
  - `SMTP_PASS=<smtp-password>`

---

## 3. Frontend on Vercel
Deploy the repository root as a **Static Site** on Vercel:

- **Root Directory:** `.` *(repository root)*
- **Framework Preset:** `Other`
- **Build Command:** *(leave empty / none)*
- **Output Directory:** `.`

### Pointing the Frontend to Render
In `index.html` `<head>` (or via an inline script before `main.js`), set your Render backend URL:

```html
<meta name="mirenswan-api-base" content="https://your-render-service.onrender.com">
```

*(Alternatively, set `window.API_BASE = "https://your-render-service.onrender.com";` before `main.js` loads.)*

Then update `FRONTEND_URL` in Render to match your exact Vercel URL (e.g. `https://merin-swan.vercel.app`) so CORS allows form submissions.

---

## 4. Download Inquiries CSV to Desktop
Replace `<ADMIN_EXPORT_KEY>` and `<BACKEND_URL>` (e.g. `http://localhost:5001` locally or `https://your-render-service.onrender.com` in production):

```bash
curl -fSL -H "x-admin-key: <ADMIN_EXPORT_KEY>" "<BACKEND_URL>/api/inquiries/export.csv" -o ~/Desktop/inquiries.csv
```
