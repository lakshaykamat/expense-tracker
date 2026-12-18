# Repository guide for agents

## Project overview

This repository is a personal expense and budget tracker. It is a monorepo with a Next.js PWA in `web/` and a NestJS API in `server/`.

- `web/`: Next.js 16 App Router, React 19, Tailwind 4, shadcn/ui, SWR, and PWA support. Main routes include home/expense tracking, budgets, analysis, profile, login, signup, and developer API keys.
- `server/`: NestJS 11, MongoDB/Mongoose, JWT authentication, user management, expenses, budgets, analysis, email, and health endpoints. The API reference is `server/API.md`.
- Root `README.md` has setup instructions. More detailed frontend/backend conventions are in `web/CLAUDE.md` and `server/CLAUDE.md`.

## Local commands

Run each app from its own directory with pnpm:

- API: `cd server && pnpm install && pnpm start:dev` (default port 8000)
- Web: `cd web && pnpm install && pnpm dev` (port 3001)
- Build: `pnpm build` in either app directory
- Lint: `pnpm lint` in either app directory

Use the app-specific lockfile and package manager. Do not hardcode API hostnames; the web proxy/environment configuration supplies the API base URL.

## Implementation conventions

- Keep web code organized by domain under `web/features/`; keep routes in `web/app/`. Use existing shared UI primitives and SWR patterns before adding dependencies or abstractions.
- Keep API behavior in Nest modules and validate request DTOs with `class-validator`. Responses pass through the common response interceptor; preserve existing response shapes and authenticated user scoping.
- The budgets module uses a domain/application/presentation layout. The expenses module uses controller/service/repository layers. Follow the existing layout of the module being changed.
- Server TypeScript imports use `.js` extensions for NodeNext resolution.
- Preserve current API compatibility unless a change explicitly requires a versioned or backward-compatible migration.
- Avoid committing secrets, local environment files, generated build output, or dependency directories.

## Product baseline

The existing product supports authentication, expense CRUD and bulk operations, monthly budgets and essential items, spending analysis/charts, CSV import/export, profile management, developer API keys, and an installable PWA. Consult the actual route and API implementation before assuming documentation is current.

## Mobile app direction

The mobile app plan is in `docs/mobile-app-plan.md`. Treat the existing API as the source of truth for expense and budget behavior. SMS access is highly platform-constrained: design it as an explicit, opt-in Android capability, with narrow sender filtering, on-device parsing, user review, deduplication, and controls to pause/delete data. Do not imply that iOS apps can read the general SMS inbox; provide manual entry/import there. Verify current OS and app-store policy before implementation or release.
