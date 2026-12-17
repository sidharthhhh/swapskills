# SwapSkills Backend — Architecture, API & Production Design

Node.js + Express 5 + TypeScript modular monolith backing the SwapSkills mobile/web clients, Next.js admin panel, and real-time `/chat` Socket.IO namespace.

---

## 1. Architecture Overview

The backend is structured as a layered **Modular Monolith** (`Routes -> Middlewares -> Controllers -> Services -> Prisma Models -> PostgreSQL / Redis`):

```text
                       ┌────────────────────────────┐
                       │  Express 5 + HTTP Server   │
                       │  app.ts / server.ts        │
                       └─────────────┬──────────────┘
                                     │
        ┌────────────────────────────┴────────────────────────────┐
        ▼                                                         ▼
┌───────────────────┐                                 ┌───────────────────────┐
│ REST API (/api/*) │                                 │ Socket.IO (/chat)     │
│ Helmet, CORS, HPP │                                 │ JWT handshake + room  │
│ RateLimit, Zod    │                                 │ participant guard     │
└─────────┬─────────┘                                 └───────────┬───────────┘
          │                                                       │
          ▼                                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ Domain Modules (backend/src/modules/*)                                      │
│  auth | users | skills | matching | chat | sessions | community |           │
│  reputation | notifications | admin                                         │
└─────────────────────────┬───────────────────────────────┬───────────────────┘
                          ▼                               ▼
              ┌───────────────────────┐       ┌───────────────────────┐
              │ PostgreSQL (Prisma 7) │       │ Redis / In-Memory Mock│
              │ Neon / Self-hosted    │       │ JTI revoke + limits   │
              └───────────────────────┘       └───────────────────────┘
```

### Module Layout (`backend/src/`)

| Path | Responsibility |
|------|----------------|
| `config/prisma.ts` | PrismaPg driver adapter, `pg.Pool` with resilient DNS fallback, query logging |
| `config/redis.ts` | `ioredis` client with graceful `ioredis-mock` fallback when `REDIS_URL` is absent |
| `middlewares/` | `authenticate` (RS256 + revocation check), `adminAuth` (HS256), `rateLimiter`, `validate` (Zod), `upload` (Multer 10MB filter), `errorHandler`, `requestLogger` |
| `modules/auth/` | Registration (random username + 32-hex recovery key), login, refresh rotation, logout JTI revocation, key-based recovery |
| `modules/users/` | Profile CRUD, teach/learn skills, skill gap analysis, search, block/unblock, abuse reports, GDPR cascade delete |
| `modules/skills/` | Skill catalog, categories, supply-vs-demand gap analytics |
| `modules/matching/` | Complementary skill matching, request duplicate guard, transactional match + chat room creation, completion & endorsements |
| `modules/chat/` | Room listing, paginated messages, reactions, read receipts, multipart uploads (`/uploads`), reply/reaction IDOR verification |
| `modules/sessions/` | Exchange scheduling, session status lifecycle, session notes, completion reputation hooks |
| `modules/community/` | Skill community hubs (auto-seeded if empty), posts, transactional post upvote toggling, nested comments, comment votes |
| `modules/reputation/` | Atomic `trust_score` updates (`0–100`), event ledger, cooldown / suspension notifications |
| `modules/notifications/` | Persistent notification ledger + read state management |
| `modules/admin/` | Admin auth, analytics (DAU series, match funnel), moderation, outlier detection, audit log, super-admin & platform settings |
| `sockets/chatHandler.ts` | Authenticated `/chat` namespace handling `join_room`, `send_message`, `typing`, and `read` |

---

## 2. Production Design & Edge Cases Handled

1. **Zero-Downtime Shutdown (`server.ts`)**: Handles `SIGTERM`, `SIGINT`, `uncaughtException`, and `unhandledRejection` — stops accepting connections, closes Socket.IO, closes HTTP, calls `prisma.$disconnect()`, quits Redis, and enforces a 10s safety timeout.
2. **Database & DNS Resilience (`config/prisma.ts`)**: Uses `@prisma/adapter-pg` with `pg.Pool`. When OS/Tailscale DNS fails on cloud Postgres hostnames (e.g., Neon), custom `net.Socket` stream creation falls back from `dns.lookup` to `8.8.8.8` / `1.1.1.1`.
3. **Redis Degrade Mode (`config/redis.ts`, `rateLimiter.ts`, `sockets/rateLimiter.ts`)**: If `REDIS_URL` is omitted (e.g., local dev), falls back to `ioredis-mock` and uses `express-rate-limit`'s `MemoryStore` when `redisClient.call` is absent instead of crashing on startup.
4. **Immediate Access Token Revocation (`utils/tokenService.ts`)**: Each RS256 JWT carries a `jti`. `POST /api/auth/logout` stores the JTI in Redis until expiry; `verifyTokenWithRevocation` rejects logged-out access tokens on both REST and Socket.IO `/chat`.
5. **Admin Auth Fail-Closed in Production (`middlewares/adminAuth.ts`)**: `getAdminJwtSecret()` throws an error if `ADMIN_JWT_SECRET` is unset in `NODE_ENV=production`, and generates a random ephemeral secret in development.
6. **IDOR & Input Sanitization (`chat.service.ts`, `sanitize.ts`)**:
   - Replies (`replyToId`) and reactions verify that both the target message belongs to `:roomId` and the user is a match participant.
   - Chat code snippets (`contentType === 'code'`) bypass HTML character stripping so generics like `List<String>` and operators (`<`, `>`, `&&`) are preserved intact.
7. **Concurrent Duplicate & State Guards**:
   - Bidirectional pending-request check and active-match exclusion prevent duplicate `POST /api/v1/matches/request` requests (`409 Conflict`) and filter already-matched pairs from `/suggestions`.
   - Transactional `postVote` toggling and `prisma.$transaction` in `applyDelta` prevent negative upvote counts and out-of-bounds trust scores.
   - Missing `CommentVote` or `PlatformConfig` tables (`P2021`) degrade gracefully instead of returning HTTP `500`.

---

## 3. API Endpoint Reference

Base prefix: `/api`

### Health & Auth
- `GET /api/health` — Database connectivity & server timestamp
- `POST /api/auth/register` — Create user, issue tokens & 32-hex recovery key
- `POST /api/auth/login` — Authenticate with username & password
- `POST /api/auth/refresh` — Rotate refresh token & reject reuse (`401`)
- `POST /api/auth/recover` — Case-insensitive recovery key verification + key rotation
- `POST /api/auth/logout` — Revoke access token JTI (Redis) + refresh token (DB)

### Users & Skills (`/api/v1/users`, `/api/v1/skills`)
- `GET /api/v1/skills`, `GET /api/v1/skills/categories`, `GET /api/v1/skills/gap`
- `GET /api/v1/users/me`, `PUT /api/v1/users/me`, `DELETE /api/v1/users/me`
- `GET /api/v1/users/me/skills/gap`
- `POST|DELETE /api/v1/users/me/skills/teach`, `POST|DELETE /api/v1/users/me/skills/learn`
- `POST|DELETE /api/v1/users/me/block/:uid`, `POST /api/v1/users/me/report`
- `GET /api/v1/users/search?q=...`, `GET /api/v1/users/:uid`

### Matching & Sessions (`/api/v1/matches`, `/api/v1/sessions`)
- `GET /api/v1/matches/suggestions`
- `POST /api/v1/matches/request`, `GET /api/v1/matches/request`, `PUT /api/v1/matches/request/:id` (`accept` | `reject`, returns `matchId` + `chatRoomId`)
- `GET /api/v1/matches`, `GET /api/v1/matches/:id`, `PUT /api/v1/matches/:id/complete`, `POST /api/v1/matches/:id/endorse`
- `GET /api/v1/sessions`, `POST /api/v1/sessions`, `GET /api/v1/sessions/match/:matchId`
- `PUT /api/v1/sessions/:id/status` (`completed` | `cancelled` | `no_show`)
- `POST /api/v1/sessions/:id/notes`, `GET /api/v1/sessions/:id/notes`

### Chat REST & Socket.IO `/chat` (`/api/v1/chat`)
- `GET /api/v1/chat/rooms`
- `POST /api/v1/chat/upload` (multipart `file`, served at `/uploads/*`)
- `GET /api/v1/chat/rooms/:roomId/messages`, `POST /api/v1/chat/rooms/:roomId/messages`
- `POST /api/v1/chat/rooms/:roomId/read`
- `POST /api/v1/chat/rooms/:roomId/messages/:messageId/reactions`, `DELETE .../reactions/:emoji`, `GET .../reactions`
- **Socket Events (`/chat` namespace)**: client emits `join_room`, `send_message`, `typing`, `read`; server broadcasts `new_message`, `typing`, `read_receipt`, `reaction_updated`, `error`.

### Community, Reputation & Notifications
- `GET /api/v1/community`, `GET /api/v1/community/trending`
- `GET|POST /api/v1/community/:id/posts`, `POST /api/v1/community/posts/:id/upvote`, `DELETE /api/v1/community/posts/:id`
- `GET|POST /api/v1/community/posts/:id/comments`, `POST /api/v1/community/comments/:id/upvote`
- `GET /api/v1/reputation/me`
- `GET /api/v1/notifications`, `PUT /api/v1/notifications/:id/read`, `PUT /api/v1/notifications/read-all`

### Admin (`/api/v1/admin`)
- `POST /api/v1/admin/auth/login`
- `GET /dashboard/stats`, `GET|PUT /users`, `GET /matches`, `GET|PUT /reports`, `GET|DELETE /posts`
- `POST|DELETE /skills`, `GET /skills/analytics`, `GET /skills/trending`, `GET /reputation/outliers`, `GET /audit-log`
- `GET|POST /admins`, `GET|PUT /settings` (`super_admin` only)

---

## 4. Environment Variables (`backend/.env`)

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | `development`, `production`, or `test` | `development` |
| `PORT` | HTTP/Socket.IO port | `3000` |
| `DATABASE_URL` | PostgreSQL pooled connection string | — |
| `DIRECT_URL` | Direct PostgreSQL URL (Prisma CLI / migrations) | — |
| `REDIS_URL` | Redis URL (falls back to in-memory mock if unset) | — |
| `JWT_PRIVATE_KEY` / `JWT_PRIVATE_KEY_PEM` | RS256 private key file path or inline PEM | `./keys/private.pem` |
| `JWT_PUBLIC_KEY` / `JWT_PUBLIC_KEY_PEM` | RS256 public key file path or inline PEM | `./keys/public.pem` |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | Access / Refresh TTL in seconds | `900` / `604800` |
| `ADMIN_JWT_SECRET` | HS256 secret for admin dashboard JWTs (required in prod) | ephemeral in dev |
| `CORS_ORIGINS` | Comma-separated origin whitelist in production | — |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_MAX` | Rate-limit configuration | `900000` / `100` / `10` |

---

## 5. Build, Seed & E2E Tests

```bash
cd backend
npm install
npx prisma generate
npm run db:push      # Push schema to PostgreSQL
npm run seed         # Optional: seeds sample users, skills, communities & admin/admin123
npm run build        # TypeScript compile to dist/
npm test             # Runs tests/e2e.test.ts against live DB + Socket.IO /chat
```
