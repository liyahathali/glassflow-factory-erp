<div align="center">

<img src="public/icons/icon-192.png" width="72" alt="GlassFlow logo" />

# GlassFlow · Smart Glass Bottle Factory ERP

**Production · Trucks · Workforce · Effectiveness analytics** — one app for desktop, mobile web, Android and iOS.

Next.js 14 · TypeScript · Tailwind CSS · Framer Motion · Recharts · Supabase (PostgreSQL + Auth + Realtime) · Installable PWA

### ▶ [Open the live demo](https://liyahathali.github.io/glassflow-factory-erp/)

[Features](#features) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Connect Supabase](#connect-a-real-database-supabase) · [Mobile apps](#android--ios) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md)

</div>

---

## Features

| Module | What it does |
|---|---|
| **Dashboard** | 12 animated KPIs (bottles made / loaded / unloaded, trucks arrived / inside / completed, employees present & working, target vs actual, factory efficiency, rejections, pending orders), the live truck yard, line performance, a 7-day trend and the latest alerts. |
| **Trucks** | Register arrival (registration no., driver, phone, loading/unloading, bottle type or raw material, quantity, linked order), then advance **Arrived → Waiting → Loading/Unloading → Completed → Exited**. Waiting, service and turnaround minutes are calculated automatically. Trucks glide between columns in the animated yard view. |
| **Production** | Runs per line × shift × bottle model with target, actual and rejected quantities. **Accepted = Total − Rejected** and **Efficiency = Actual ÷ Target × 100** are computed by the database. Daily / weekly / monthly reports, output by model and by shift, machine downtime log. |
| **Employees** | Directory, one-tap daily attendance with check-in/out, worked hours and overtime, daily work logs, department-wise workforce, production per shift, team productivity, and a **fair performance leaderboard**. |
| **Analytics** | Factory effectiveness (OEE: availability × performance × quality), production & loading efficiency, employee productivity, downtime by cause, rejection %, target-achievement days, period-over-period comparison. Date and department filters; daily / weekly / monthly views. |
| **Notifications** | New truck, truck waiting too long, loading completed, target achieved, below target, high rejection, attendance issues, machine downtime. Delivered per role. |
| **Reports** | Daily factory, weekly production, monthly performance, truck movement, employee attendance, department efficiency → **PDF, Excel, CSV** (or print). |
| **Orders** | Customer orders whose dispatched quantity rolls up automatically when a linked truck finishes loading. |
| **Roles** | Admin · Manager · Supervisor · Security · Employee — enforced by PostgreSQL Row Level Security. |
| **Languages** | English and Tamil (தமிழ்) — switch with the EN / தமிழ் button in the top bar; each person's choice is remembered. PDF exports stay in English. |

### Fair performance scoring
People are scored against **their own assigned daily target**, not raw unit counts, so a loader moving 6 trucks and an IS operator forming 2,500 bottles are compared fairly:

`score = 45% output (completed ÷ assigned, capped at 100) + 20% quality + 20% reliability (attendance & punctuality, approved leave not penalised) + 15% team (line/department average)`

Anyone with fewer than 3 logged days isn't ranked.

### Data honesty
- **No fake live data.** Without a database the app runs in *Demo mode*: a clearly-labelled sample dataset (every row `is_demo = true`) stored only in your browser, with an amber banner on every page. Nothing changes unless a user enters it.
- In live mode, demo rows (if you loaded `seed.sql`) are flagged with a "Contains demo data" badge and can be removed in one click (**Settings → Remove demo data**, admin only) or `select public.purge_demo_data();`.
- Exports containing sample data are labelled *SAMPLE / DEMO DATA*.

## Screenshots

> Taken from the app running in demo mode with sample data.

| Dashboard (dark) | Dashboard (light) |
|---|---|
| ![Dashboard dark](docs/screenshots/dashboard-dark.png) | ![Dashboard light](docs/screenshots/dashboard-light.png) |
| **Truck management** | **Register truck** |
| ![Trucks](docs/screenshots/trucks-dark.png) | ![Truck form](docs/screenshots/truck-form-dark.png) |
| **Production** | **Fair leaderboard** |
| ![Production](docs/screenshots/production-dark.png) | ![Leaderboard](docs/screenshots/leaderboard-dark.png) |
| **Analytics** | **Reports & export** |
| ![Analytics](docs/screenshots/analytics-dark.png) | ![Reports](docs/screenshots/reports-dark.png) |

| Mobile dashboard | Mobile trucks | Mobile menu |
|---|---|---|
| <img src="docs/screenshots/dashboard-mobile.png" width="240"/> | <img src="docs/screenshots/trucks-mobile.png" width="240"/> | <img src="docs/screenshots/more-mobile.png" width="240"/> |

## Quick start

Requires **Node.js 18.18+** (20 LTS recommended).

```bash
git clone https://github.com/liyahathali/glassflow-factory-erp.git
cd glassflow-factory-erp
npm install
npm run dev          # http://localhost:3000
```

With no environment variables the app starts in **Demo mode**.

### Demo accounts
On the login screen pick any role — no password needed in demo mode:

| Role | Lands on | Can do |
|---|---|---|
| Admin | Dashboard | Everything, incl. removing demo data and audit history |
| Manager | Dashboard | Production, trucks, employees, orders, analytics, reports |
| Supervisor | Dashboard | Production runs, downtime, attendance & work logs, truck stage updates |
| Security | Trucks | Register truck arrivals, update stages, record exits |
| Employee | My work | Own attendance, hours, assigned work and score |

Use **Settings → Reset demo data** to regenerate the sample set.

## Connect a real database (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the schema — either with the CLI:
   ```bash
   npx supabase link --project-ref <your-ref>
   npx supabase db push                     # runs supabase/migrations/*
   ```
   or paste each file in `supabase/migrations/` (in order) into the SQL editor.
3. Edit `supabase/seed.sql` (departments, shifts, lines, machines, bottle types) to match your plant and run it. `supabase/seed-demo.sql` adds flagged sample data — only for a demo/staging database.
4. Copy the environment file and fill in **Project Settings → API**:
   ```bash
   cp .env.example .env.local
   ```
5. People open the app and choose **Create account**. Every new account starts as a plain `employee` with no factory data.
   Make your own account admin once in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
   From then on use the in-app **Users** page to give each person a role, link them to their employee record, or switch access off.
   For a staging project you can create one account per role with random passwords:
   ```bash
   node --env-file=.env.local scripts/create-demo-users.mjs
   ```
6. *(Recommended)* enable the `pg_cron` extension and schedule the waiting-truck sweep so alerts fire even with no one online:
   ```sql
   select cron.schedule('truck-wait-alerts', '*/5 * * * *', 'select public.check_truck_wait_alerts()');
   ```
7. `npm run build && npm start` (or deploy to Vercel — add the same env vars there).

The website and the installed mobile app use the same Supabase backend, and **Realtime** pushes every change to every open screen instantly.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser | Project URL. Empty → demo mode |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser | Public anon key — safe only because RLS restricts every table |
| `SUPABASE_SERVICE_ROLE_KEY` | scripts only | Used by `create-demo-users.mjs`. **Never** expose to the browser |
| `NEXT_PUBLIC_TRUCK_WAIT_ALERT_MINUTES` | browser | Waiting alert threshold (default 45) |
| `NEXT_PUBLIC_REJECTION_ALERT_PERCENT` | browser | Rejection alert threshold (default 5) |

## Publish on GitHub Pages

`.github/workflows/pages.yml` builds a static version of the app and publishes it to
`https://<user>.github.io/<repo>/` on every push to `main`.

1. **Settings → Pages → Build and deployment → Source: GitHub Actions** (one-time).
2. Push to `main` (or run the workflow from the **Actions** tab).

With no Supabase variables the site runs in demo mode. To publish a live, database-backed site, add
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` under **Settings → Secrets and variables → Actions → Variables**.
Local check: `GITHUB_PAGES=true npm run build` writes the site to `out/`.

## Android & iOS

GlassFlow ships as an **installable Progressive Web App** — one codebase, same backend, instant updates, no app-store review for each change.

- **Android (Chrome):** open the site → menu → *Install app*.
- **iOS (Safari):** Share → *Add to Home Screen*.

It runs full-screen with its own icon, bottom navigation, safe-area support and an offline app shell. If you need store listings, wrap the same build with [Capacitor](https://capacitorjs.com) or publish a Trusted Web Activity for Google Play — see [docs/MOBILE.md](docs/MOBILE.md).

## Project structure

```
src/
  app/
    login/                 Sign-in (Supabase Auth or demo role picker)
    (app)/                 Authenticated area, wrapped in AppShell
      page.tsx             Dashboard
      trucks/ production/ employees/ orders/ analytics/ reports/ notifications/ me/ settings/
  components/
    layout/                AppShell (sidebar, top bar, mobile bottom nav), logo
    ui/                    Cards, counters, gauges, modal, tabs, data table, filters, toasts
    charts/                Recharts theme helpers
    trucks/ production/ employees/   Module forms & visualisations
  lib/
    calculations.ts        All formulas (mirrors DB generated columns + views)
    store.tsx              Data provider: Supabase + Realtime, or demo localStorage
    auth.tsx  rbac.ts      Login and role permissions
    rules.ts               Notification rules
    metrics.ts reports.ts export.ts   Analytics, report builders, PDF/Excel/CSV
    demo-data.ts           Deterministic, flagged sample data
supabase/
  migrations/              Schema, automation triggers, RLS, analytics views
  seed.sql                 Master data (part A) + flagged demo data (part B)
scripts/                   DB test harness, demo-user creation
tests/                     Vitest unit tests for every formula
docs/                      Architecture, database design, mobile guide, screenshots
```

## Quality checks

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm test             # formula unit tests
npm run build        # production build
bash scripts/test-migrations.sh   # applies migrations + seed on PostgreSQL 16 and asserts triggers, views & RLS
```

All of the above run in GitHub Actions (`.github/workflows/ci.yml`).

## Security

- Row Level Security on every table; roles live in `profiles`, which only admins can change (no self-promotion).
- Audit log trigger records old/new values and user for every change to operational data.
- Input validation on every form (zod + database CHECK constraints, e.g. rejected ≤ actual, ordered truck timeline).
- CSV exports neutralise spreadsheet formula injection; security headers set in `next.config.mjs`.
- No secrets in the repo — `.env*` is git-ignored; only `.env.example` is committed.

## License

[MIT](LICENSE) © 2026 liyahathali

Developed by **[liyahathali](https://github.com/liyahathali)**.
