# SwapSkills Admin Dashboard — Architecture & Design

Next.js 14 (App Router) administration console for platform analytics, user moderation, report resolution, skill catalog curation, reputation monitoring, audit logs, and system configuration.

---

## 1. Architecture Overview

```text
Browser (Admin Panel UI)
  │
  ▼  NextAuth v5 Session (Cookie)
Next.js 14 App Router (admin-dashboard/app/)
  │  API Proxy / Axios Client (lib/api.ts — 30s timeout)
  ▼  Authorization: Bearer <Admin HS256 JWT>
SwapSkills Backend (/api/v1/admin/*)
```

### Structure (`admin-dashboard/`)

| Path | Responsibility |
|------|----------------|
| `lib/auth.ts` | NextAuth v5 Credentials provider authenticating against `POST /api/v1/admin/auth/login` (`token`, `role`, `username`) |
| `lib/api.ts` | Server/client Axios wrapper attaching admin JWT headers with 30s timeout & response error normalization |
| `app/dashboard/page.tsx` | KPI cards, DAU time-series chart (`dau_series`), and match conversion funnel (`match_funnel`) |
| `app/dashboard/users/` | Searchable user roster + detail view (`/users/[id]`) with suspension/ban actions |
| `app/dashboard/matches/` | Active/completed match explorer + detail view (`/matches/[id]`) |
| `app/dashboard/reports/` | Pending/resolved abuse reports queue with dismiss / remove-content / suspend resolutions |
| `app/dashboard/moderation/` | Reported/flagged community post moderation |
| `app/dashboard/skills/` | Skill supply/demand analytics, trending skills, add/delete skills |
| `app/dashboard/reputation/` | Trust-score outliers (`ghost_count`, no-shows, cooldown inspection) |
| `app/dashboard/settings/` | Super-admin account provisioning + platform configuration (`PlatformConfig`) |

---

## 2. Design & Production Edge Cases Handled

1. **Auth Contract Alignment**: Backend `loginAdmin` returns `{ token, admin: { id, username, role } }`. `lib/auth.ts` maps the backend admin JWT and role cleanly into NextAuth JWT/session callbacks so client and server fetches stay authorized.
2. **Cold-Start & Slow Network Tolerance**: `lib/api.ts` sets a 30-second timeout so initial requests against serverless databases (e.g., Neon cold starts) or Render instances do not prematurely abort.
3. **Graceful Settings Handling**: `GET /api/v1/admin/settings` handles unprovisioned `PlatformConfig` tables (`P2021`) without breaking dashboard navigation, and `PUT /api/v1/admin/settings` surfaces actionable schema-push guidance if needed.
4. **Type Safety & Clean Workspace Config**: `tsconfig.json` explicitly configures `typeRoots`, and build artifacts (`tsconfig.tsbuildinfo`, `.next/`) are excluded from source control.

---

## 3. Environment Variables (`admin-dashboard/.env.local`)

| Variable | Description | Example (Local) |
|----------|-------------|-----------------|
| `BACKEND_API_URL` | Internal or public backend base URL | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | Browser-accessible backend base URL (if used) | `http://localhost:3000` |
| `NEXTAUTH_URL` | Public URL of the admin dashboard | `http://localhost:3001` |
| `NEXTAUTH_SECRET` | Random 32+ char session encryption key | — |
| `AUTH_SECRET` | Auth.js secret (match `NEXTAUTH_SECRET`) | — |

---

## 4. Development & Verification

```bash
cd admin-dashboard
npm install
npx tsc --noEmit --incremental false   # Type-check all App Router pages & lib helpers
npm run dev                            # Starts on http://localhost:3001
npm run build                          # Standalone production bundle
```
