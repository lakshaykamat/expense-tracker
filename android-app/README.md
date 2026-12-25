# Spendra for Android

Native Kotlin and Jetpack Compose client for the existing Spendra NestJS API.

## Setup

1. Install Android Studio with Android SDK Platform 37 and the Android SDK Platform Tools. Use JDK 25 for Gradle, as selected by the checked-in daemon JVM configuration.
2. Open `android-app/` in Android Studio and sync Gradle.
3. The app defaults to the hosted API. For local development, start the NestJS API from `server/` using its documented configuration and a running MongoDB instance.
4. Run the app on an emulator or device.

The default API URL is `https://busty-expense-tracker-api.vercel.app/`. Override it with the Gradle property `spendraApiUrl` for local development, for example

```powershell
.\gradlew.bat :app:assembleDebug -PspendraApiUrl=http://192.168.1.20:8000/
```

For the Android emulator, use `-PspendraApiUrl=http://10.0.2.2:8000/` to reach a local API. For a USB-connected device, run `adb reverse tcp:8000 tcp:8000` and use `-PspendraApiUrl=http://127.0.0.1:8000/`. A physical device must be able to reach the API. Release builds require an HTTPS URL. The default is the hosted API. An override can be supplied as `-PspendraApiUrl=https://api.example.com/`. URLs are public build configuration and must never contain credentials. Cleartext is enabled only for debug builds.

## Build and test

```powershell
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest
.\gradlew.bat :app:connectedDebugAndroidTest
```

The debug APK is under `app/build/outputs/apk/debug/`. Install with `adb install -r <apk>`. The project uses the Gradle wrapper and requires access to Google Maven and Maven Central.

## Workspaces and synchronization

The app requires account creation or sign-in before opening the tracker. The session is stored with an Android Keystore AES-GCM key. Cloud Mode is the default when no workspace mode has been saved. Users can turn on Local Mode in Settings. Switching from cloud mode downloads the latest account data before Local Mode opens. After the initial transfer, Local Mode works offline. Local edits and imports do not enter the cloud mutation queue. Routine refreshes and update checks do not make API requests while Local Mode is active.

Existing installations keep their saved mode, including Local Mode if already enabled. If a local workspace still needs its initial download, it retries when connectivity is available. Switching modes never deletes either workspace. Turning Local Mode off resumes the cloud account and its pending operations. Cloud use may require connectivity. Signing out preserves local data and cloud pending changes.

Cloud changes are applied locally and queued in order. Expense creations carry a stable `clientMutationId`. Deploy the backend schema's unique user/mutation index before relying on retry safety. Failed operations remain visible in Synchronization. Retry after resolving the cause, or explicitly discard pending changes. Discarding cannot undo requests already accepted by the server.

CSV export uses local Room data in Local Mode and the authenticated `/users/export/csv` endpoint in cloud mode. Import accepts the EXPENSES section of Spendra exports, validates all rows and limits each import to 100 expenses. Imported records are stored locally in Local Mode and use the mutation queue in cloud mode.

The profile API exposes read-only account information. No profile update endpoint exists in the current backend. Budget amounts are calculated from essential items.

## Android update notifications

In cloud mode, the app checks `GET mobile-version/android` on startup. Set
`ANDROID_LATEST_VERSION_CODE` on the API deployment to the published Android
version code and `ANDROID_UPDATE_URL` to the HTTPS page where users can
download the update. The default latest code is 2. The prompt is dismissible
and unavailable checks do not block offline use. Increase `versionCode` for
each release and publish the update before raising the server value.

Installed builds must already include the update checker to show the prompt.

## SMS detection

Debug and release builds include SMS detection and its manifest permission. Google Play restricts SMS permissions. SMS-based money management may qualify for an exception subject to declaration and review. Review the current [Google Play policy](https://support.google.com/googleplay/android-developer/answer/10208820) and [Android guidance](https://developer.android.com/guide/topics/permissions/default-handlers) before distribution.

The user must explicitly opt in and grant RECEIVE_SMS. Incoming messages are checked locally for debit content without a sender allowlist. Notifications also require permission on Android 13 and later. The receiver parses supported INR debit alerts on-device, rejects common promotional and credit messages, opens a review queue. Approved expenses are saved to the local workspace in Local Mode and use the cloud mutation queue in cloud mode. Raw message text and sender IDs are never uploaded. Detection can be paused in Settings. Manual entry remains available without permission.

## Widget

Add the Spendra spending widget from the launcher. It reads the active workspace's current-month expenses and clears the displayed amount on sign-out. Android controls periodic widget refresh timing.

## Known limitations

SMS parsing covers a conservative subset of bank alert formats. Play approval and real bank-message testing remain necessary. The API provides no profile editing endpoint. Room data is protected by the app sandbox and device storage encryption; the database itself is not encrypted. Server-side concurrent edits have no version field, so updates use the backend's existing last-write behavior.

## Debug SMS detection

Install a debug build on a test phone, sign in, and enable SMS detection.
With the phone connected, run `adb logcat -v time -s SpendraSms:D`.
Wait for a bank SMS and compare its arrival in Messages with the log times.
`RECEIVER_STARTED` means Android delivered the broadcast. A skip code explains
why parsing stopped. `SAVED` means the item is ready in Review transactions.
`NOTIFICATION_REQUESTED` means the app requested an alert. Check phone settings
if the alert is not visible.

The debug log contains status codes and elapsed times only. Release builds do
not write these logs. If Messages itself receives the SMS late, check with the
bank or carrier.

For users without USB debugging, open **Settings → SMS diagnostics** after
the next bank SMS. The screen shows the latest receipt time, result and
notification status. Users can share a screenshot or clear the result. Only
the latest time and status are stored on the device. SMS text and sender
details are never stored in the diagnostics.

## UPI payment detection

UPI detection is a separate opt-in Android AccessibilityService for PhonePe. It
does not use SMS permissions. After the in-app disclosure, the user must enable
Spendra in Android Accessibility settings. While enabled, Android exposes
PhonePe screen text to the service; Spendra checks supported success screens
on-device and does not retain or upload the screen text. Only a fully parsed
outgoing payment is added to the existing Review screen. A notification opens
Review, and the user confirms or edits the expense before it is saved. SMS and
UPI detections use the same review notification and their settings are independent.

UPI capture is available in all builds. It starts only after the user opts in
and enables Spendra in Android Accessibility settings. Screens without a clear
outgoing signal or complete payment details are skipped. Verify the PhonePe
hierarchy on the target device before distribution. Google Play requires an
Accessibility API declaration and a prominent disclosure/affirmative consent
for non-accessibility use; review
the current [Accessibility API policy](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)
and [sensitive data policy](https://support.google.com/googleplay/android-developer/answer/16558241?hl=en)
before distribution.
