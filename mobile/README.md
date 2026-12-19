# Spendra Mobile

Expo app for iOS and Android. The mobile client talks directly to the existing NestJS API.

## Requirements

- Node.js 22.13 or newer (`.nvmrc` is provided)
- pnpm 10
- Expo Go for basic UI work; an iOS/Android development build for native modules and home screen widgets

## Run locally

```sh
cd mobile
pnpm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` in `.env` to an API address reachable from the target device. The Expo Android emulator uses `http://10.0.2.2:8000` to reach a server running on the host. The iOS simulator can use `http://localhost:8000`; a physical device needs the host computer's LAN address.

Start Expo with `pnpm start`; it opens the custom development client. The API must be running and configured to accept requests from the device. Build and install the Android app with `pnpm android`. Home screen widgets and background SMS detection require a development build; they cannot run in Expo Go. Rebuild the development app after changing widget configuration.

## Features

- Expense list with UTC month selection, create/edit/delete, and server-defined category values mirrored in the client.
- Monthly budgets with essential-item amounts and spending progress.
- Analysis for daily spending, weekly totals, top categories, largest expenses, and budget progress.
- CSV export through the authenticated server endpoint and expense import from a Spendra CSV export (up to 100 expenses per import).
- SQLite-backed offline views and an outbox for expense and budget changes. Pending changes sync when connectivity returns or the user retries. The app keeps local data with its account and blocks sign out while changes are pending.
- Optional iOS and Android home screen widget showing the signed-in account’s current-month spending total. It updates from the local expense cache and clears its amount on sign out.
- Android transaction detection: an explicit opt-in background receiver filters configured senders, parses supported debit alerts on-device, stores only derived review fields, and immediately notifies the user. Users can pause detection, ignore senders, and review/edit/dismiss candidates. Google Play permission declaration approval is still required before Play release. iOS remains manual/import only.

Expense, budget, and analysis queries read SQLite before requesting the API, so revisiting a cached month does not fetch it again. On app resume and network recovery, the sync coordinator silently refreshes saved months in SQLite and updates active SWR data. Offline expense and budget edits stay in the outbox until they sync; the last signed-in profile is cached so an existing session can open offline.

Before enabling offline expense-create retries in production, deploy the server schema change that adds the unique `(userId, clientMutationId)` index. The optional `clientMutationId` field makes an uncertain create retry safe; see [the API contract](../server/API.md#-expenses).

Manual mobile expense creation sends `source: "mobile_manual"`; the SMS review flow sends `source: "mobile_sms"` with the same idempotency key on retries. It sends only the reviewed expense fields. Message text, sender IDs, account hints, and local fingerprints stay on device.

## Configuration

`EXPO_PUBLIC_API_URL` is bundled into the client and must contain no credentials or secrets. Use HTTPS for non-local environments. A missing or invalid URL is reported in the sign-in form.

Authentication tokens are stored in iOS Keychain / Android Keystore through `expo-secure-store`. Sign out removes the local session; the API currently has no logout endpoint.
