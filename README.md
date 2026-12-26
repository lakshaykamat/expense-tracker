<p align="center">
  <img src="docs/images/spendra-banner.svg" alt="Spendra — personal expense tracking and budgeting for Android and the web" width="100%">
</p>

<h1 align="center">Spendra</h1>

<p align="center">
  A personal expense tracker and budget planner with an Android app, an installable web app, and a shared API.
</p>

<p align="center">
  <a href="https://your-spendra.vercel.app/">Landing page</a> ·
  <a href="https://github.com/lakshaykamat/expense-tracker/releases/latest">Android APK</a> ·
  <a href="server/API.md">API reference</a> ·
  <a href="https://github.com/lakshaykamat/expense-tracker/issues">Issues</a>
</p>

## Overview

Spendra helps you record expenses, plan monthly budgets, and understand spending by category. The Android app supports a local workspace for offline use after setup and an authenticated cloud workspace backed by the API.

- **Expense tracking** — Create, review, edit, and organize transactions.
- **Monthly budgets** — Plan essential items and follow spending progress.
- **Insights** — Explore spending trends and category breakdowns.
- **Android payment review** — Optionally detect supported completed PhonePe payments on-device and review each suggestion before saving.
- **CSV tools** — Import and export Spendra expense CSV files on Android.
- **Web PWA** — Use the Next.js app on desktop or install it from a supported browser.

## Screenshots

<p align="center">
  <img src="landing/assets/expenses-2026-786.webp" alt="Spendra Android expense overview and recent transactions" width="190">
  &nbsp;
  <img src="landing/assets/budgets-2026-786.webp" alt="Spendra Android monthly budget and essential items" width="190">
  &nbsp;
  <img src="landing/assets/insights-2026-786.webp" alt="Spendra Android weekly spending insights and category breakdown" width="190">
</p>
<p align="center"><sub>Expenses · Monthly budgets · Spending insights</sub></p>

## Repository

| Directory | Purpose | Stack |
| --- | --- | --- |
| `android-app/` | Android expense tracker and local/cloud workspaces | Kotlin, Jetpack Compose, Room, Retrofit |
| `web/` | Installable web app | Next.js, React, Tailwind CSS, SWR |
| `server/` | Authentication, expenses, budgets, and API services | NestJS, MongoDB, Mongoose, JWT |
| `landing/` | Static product landing page | HTML, CSS, JavaScript, Node.js |

## Getting started

### API

Install Node.js 22+, pnpm, and MongoDB. From the repository root, copy the example environment file if you do not already have a local `.env`, then configure it for your environment.

```bash
cp server/.env.example server/.env
cd server
pnpm install
pnpm start:dev
```

The API defaults to port `8000`. Set `MONGODB_URI`, strong unique `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values, and `FRONTEND_URL` for your web origin. Configure SMTP credentials if you use email features. Keep environment files and secrets out of Git.

Check the API at [http://localhost:8000/health](http://localhost:8000/health).

### Web app

Create `web/.env.local` with the URL of your running API.

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Then start the web app in a separate terminal.

```bash
cd web
pnpm install
pnpm dev
```

Open [http://localhost:3001](http://localhost:3001). For production PWA testing, run `pnpm build` followed by `pnpm start` and use HTTPS or localhost. The service worker is disabled in development. Browser developer tools can inspect the manifest and service worker.

### Android app

Install Android Studio, Android SDK Platform 37, and JDK 25 for the Gradle daemon. Use an Android 10 or newer device or emulator.

Open `android-app/` in Android Studio and run the `app` configuration, or build a debug APK from the command line.

```bash
cd android-app
./gradlew :app:assembleDebug
```

On Windows, use `./gradlew.bat :app:assembleDebug`. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

The app uses its configured hosted API by default. To use a local API in an Android emulator, pass `-PspendraApiUrl=http://10.0.2.2:8000/` to the Gradle command. Physical devices need a device-reachable address. Release builds require HTTPS.

### Landing page

```bash
cd landing
npm test
npm run build
python -m http.server 4173 --directory dist
```

Open [http://localhost:4173](http://localhost:4173). The Vercel configuration uses `landing/` as the project root and `dist/` as the build output. The social card can be regenerated with Pillow using `python scripts/generate-social.py`.

## Android data and payment review

Cloud Mode is the default for a new install. Local Mode works offline after its initial setup. Switching modes preserves both workspaces. Cloud changes are queued for synchronization, and failed operations can be retried or discarded in Synchronization.

PhonePe detection is opt-in and requires Android accessibility permission. Supported completed outgoing payment screens are checked on-device. Screen text is not stored or uploaded, and suggestions require review before saving. Detection depends on the PhonePe screen layout. Paytm and Google Pay support is planned. Manual entry remains available.

CSV imports accept the `EXPENSES` section of a Spendra export and are limited to 100 expenses per import. Treat exported files as sensitive personal data.

## Development

Run checks from the relevant app directory.

| App | Commands |
| --- | --- |
| API | `pnpm build`, `pnpm test --runInBand`, `pnpm test:e2e` |
| Web | `pnpm build`, `pnpm lint`, `pnpm generate-icons` |
| Android | `./gradlew :app:testDebugUnitTest`, `./gradlew :app:assembleDebug` |
| Landing | `npm test`, `npm run build` |

More implementation details are available in the [API reference](server/API.md), [server conventions](server/CLAUDE.md), and [web conventions](web/CLAUDE.md).

## Contributing

Issues and pull requests are welcome. Include reproduction steps and relevant platform versions for bugs. Use synthetic examples and remove personal financial information, payment screenshots, tokens, and credentials before sharing logs.

## License

The repository does not currently include a project-wide license. Contact the maintainer for reuse or redistribution permissions. Third-party icon licensing is documented in [the Lucide license](landing/assets/lucide-LICENSE.txt).
