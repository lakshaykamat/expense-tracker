# Expense Tracker

Personal expense and budget tracker. Monorepo with a NestJS API, Next.js PWA, and Expo mobile app.

## Apps

| Path     | Stack                                                              | Dev port |
| -------- | ------------------------------------------------------------------ | -------- |
| `server` | NestJS 11, MongoDB (Mongoose), JWT auth                            | 8000     |
| `web`    | Next.js 16 (App Router), React 19, Tailwind 4, shadcn/ui, SWR, PWA | 3001     |
| `mobile` | Expo SDK 58, React Native, Expo Router                              | —        |

## Getting started

Requires Node ≥ 18 and pnpm.

```bash
# server
cd server && pnpm install && pnpm start:dev

# web (in another shell)
cd web && pnpm install && pnpm dev
```

The web app expects the API at the URL configured in `web/proxy.ts` / env.

The mobile app requires Node.js 22.13+ and a device-reachable API URL. See [mobile/README.md](mobile/README.md) for setup.

## Environment

- **server**: `PORT`, MongoDB connection string, JWT secret, CORS origins (see `server/src/common/utils/cors.utils.ts`).
- **web**: API base URL / proxy config.
- **mobile**: `EXPO_PUBLIC_API_URL` (copy `mobile/.env.example` to `mobile/.env`).

## Docs

- `server/CLAUDE.md` — backend layout and conventions
- `server/API.md` — HTTP API reference
- `web/CLAUDE.md` — frontend layout and conventions
- `web/README-PWA.md` — PWA setup notes
