# SwapSkills — Peer-to-Peer Skill Exchange Platform

SwapSkills is a peer-to-peer skill exchange platform where users teach what they know, learn what they need, match by complementary skills, schedule learning sessions, chat in real time, and build trust through an event-driven reputation system.

## Tech Stack

| Component | Stack | Documentation |
|-----------|-------|---------------|
| Backend API | Node.js, Express 5, TypeScript, Prisma, PostgreSQL, Redis, Socket.IO | [Backend Architecture & API Docs](./backend/README.md) |
| Mobile & Web App | Flutter / Dart, Riverpod, GoRouter, Dio, Socket.IO Client | [Flutter App Architecture & Design](./flutter-app/README.md) |
| Admin Dashboard | Next.js 14 (App Router), NextAuth v5, React 18, TailwindCSS | [Admin Dashboard Architecture & Design](./admin-dashboard/README.md) |
| Deployment | Docker, Docker Compose, Nginx / Render / Neon PostgreSQL | — |

## Repository Structure

```text
swapskills/
├── backend/            # Modular Express API, Prisma schema, Socket.IO chat & E2E tests
├── flutter-app/        # Cross-platform Flutter client (Android / iOS / Web)
├── admin-dashboard/    # Next.js moderation, analytics & platform settings panel
├── docker-compose.yml  # Local Redis service
├── docker-compose.prod.yml
├── LICENSE
└── README.md
```

## Quick Start

> Detailed setup, environment variables, architecture diagrams, API endpoints, and edge-case design live in each subproject's README linked above.

1. **Backend (`http://localhost:3000`)**
   ```bash
   cd backend
   npm install
   npx prisma generate
   npm run dev
   ```
2. **Admin Dashboard (`http://localhost:3001`)**
   ```bash
   cd admin-dashboard
   npm install
   npm run dev
   ```
3. **Flutter App**
   ```bash
   cd flutter-app
   flutter pub get
   flutter run -d chrome
   ```

## Author & Contact

- **Author:** Sidharth
- **Email:** swayam1044@gmail.com

## License

Source-available for review only — explicit written permission is required before copying, modifying, redistributing, or deploying any part of this codebase. See [LICENSE](./LICENSE).
