# Spendra Mobile

Expo app for iOS and Android. The mobile client talks directly to the existing NestJS API.

## Requirements

- Node.js 22.13 or newer (`.nvmrc` is provided)
- pnpm 10
- Expo Go or an iOS/Android development build

## Run locally

```sh
cd mobile
pnpm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` in `.env` to an API address reachable from the target device. The Expo Android emulator uses `http://10.0.2.2:8000` to reach a server running on the host. The iOS simulator can use `http://localhost:8000`; a physical device needs the host computer's LAN address.

Start Expo with `pnpm start`; it opens the custom development client. The API must be running and configured to accept requests from the device. Build and install the Android app with `pnpm android`. Background SMS detection cannot run in Expo Go.

## Features

- Expense list with UTC month selection, create/edit/delete, and server-defined category values mirrored in the client.
- Monthly budgets with essential-item amounts and spending progress.
- Analysis for daily spending, weekly totals, top categories, largest expenses, and budget progress.
- CSV export through the authenticated server endpoint and expense import from a Spendra CSV export (up to 100 expenses per import).
- SQLite-backed offline views and an outbox for expense and budget changes. Pending changes sync when connectivity returns or the user retries. The app keeps local data with its account and blocks sign out while changes are pending.
- Android transaction detection: an explicit opt-in background receiver filters configured senders, parses supported debit alerts on-device, stores only derived review fields, and immediately notifies the user. Users can pause detection, ignore senders, review/edit/dismiss candidates, and clear local detection data. Google Play permission declaration approval is still required before Play release. iOS remains manual/import only.

Remote expense, budget, and analysis data uses SWR hooks in `src/features/expenses/hooks.ts`. SWR revalidates on app resume and network recovery; SQLite remains the persistent offline cache, and the existing outbox handles writes made offline.

Before enabling offline expense-create retries in production, deploy the server schema change that adds the unique `(userId, clientMutationId)` index. The optional `clientMutationId` field makes an uncertain create retry safe; see [the API contract](../server/API.md#-expenses).

Manual mobile expense creation sends `source: "mobile_manual"`; the SMS review flow sends `source: "mobile_sms"` with the same idempotency key on retries. It sends only the reviewed expense fields. Message text, sender IDs, account hints, and local fingerprints stay on device.

## Configuration

`EXPO_PUBLIC_API_URL` is bundled into the client and must contain no credentials or secrets. Use HTTPS for non-local environments. A missing or invalid URL is reported in the sign-in form.

Authentication tokens are stored in iOS Keychain / Android Keystore through `expo-secure-store`. Sign out removes the local session; the API currently has no logout endpoint.
