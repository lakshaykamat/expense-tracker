# Mobile release checklist

Use this checklist for internal, closed, and production releases. Record the build number, device/OS, result, and issue link for each device check.

## Before building

- [ ] Set `EXPO_PUBLIC_API_URL` to the release API origin and confirm it uses HTTPS.
- [ ] Confirm the API deployment includes the unique `(userId, clientMutationId)` index before enabling offline expense creation.
- [ ] Confirm the API supports the additive `source` value before enabling reviewed SMS expenses.
- [ ] Obtain Google Play approval for the SMS-based money-management permission declaration before publishing the Android build. SMS-based money management is listed as an exception use case subject to review. The app requests only `RECEIVE_SMS` for incoming message delivery. See [Google Play SMS and Call Log policy](https://support.google.com/googleplay/android-developer/answer/10208820) and [permissions declaration guidance](https://support.google.com/googleplay/android-developer/answer/9214102).
- [ ] Review the privacy policy, Play Data safety answers, permission disclosure, and store listing against the exact data collected by this build.
- [ ] Select a crash reporting service only after reviewing its data handling. Redact credentials, message bodies, sender identifiers, account hints, expense descriptions, and API payloads from crash reports and logs.
- [ ] Prepare a release note, database migration note, rollback owner, and staged rollout plan.

## Device checks

- [ ] Test the release build on the oldest supported and a current Android device, plus a small-screen Android device.
- [ ] Test the release build on the oldest supported and a current iPhone, plus a small-screen iPhone.
- [ ] Check sign in, registration, session restoration, token refresh, and local sign out with network loss and recovery.
- [ ] Check expense, budget, and essential-item edits offline; confirm queued changes show their status, retry with backoff, and sync once after connectivity returns.
- [ ] Check uncertain expense-create retries do not create duplicates, and confirm account switching is blocked while local work belongs to another account.
- [ ] Check empty, loading, server-error, timeout, and stale-cache states on each main screen.
- [ ] Check text scaling, VoiceOver, TalkBack, keyboard navigation, touch target sizes, dark appearance, and chart descriptions.
- [ ] Check month boundaries and expense dates around UTC midnight; verify amounts remain INR and dates display in `Asia/Kolkata`.
- [ ] Check CSV import cancellation, malformed input, the 100-record limit, export sharing, and temporary-file cleanup.
- [ ] Confirm iOS messaging copy offers manual entry/import and makes no inbox-reading claim.

## SMS release gate

- [ ] Validate SMS permission grant/denial/revocation and background receiver delivery in an Android development build. Do not publish until the Play permission declaration is approved.
- [ ] For an approved Android build, test permission grant, denial, revocation, pause/resume, background delivery, reboot, duplicate delivery, ignored sender, OTP/promotional filtering, review, dismissal, local clearing, and offline confirmed-expense sync across supported Android versions and representative OEM devices.
- [ ] Confirm raw message text is transient and never appears in logs, crash reports, analytics, network requests, or persistent storage.
- [ ] Confirm iOS continues to use manual entry and supported import/share flows.

## Release and rollback

- [ ] Run the internal release smoke checks and resolve all release-blocking defects.
- [ ] Verify the generated Android manifest contains only the `RECEIVE_SMS` capability needed for detection and contains no SMS read, send, or write permissions.
- [ ] Roll out to internal testers, then a small staged cohort; monitor redacted crash and sync-failure rates.
- [ ] Stop rollout and revert the app release if authentication, expense sync, or local data migration causes data loss or duplicate writes.
- [ ] Record the released version, API compatibility, migration state, policy declaration status, and rollback decision owner.
