![Spendra for Android — Know where your money goes](docs/images/spendra-readme-banner.svg)

![Android](https://img.shields.io/badge/Platform-Android-3DDC84?logo=android&logoColor=white) ![Kotlin](https://img.shields.io/badge/Language-Kotlin-7F52FF?logo=kotlin&logoColor=white) ![Jetpack Compose](https://img.shields.io/badge/UI-Jetpack%20Compose-4285F4?logo=jetpackcompose&logoColor=white) ![Android 10+](https://img.shields.io/badge/Minimum%20Android-10-34A853)

---

Spendra is the Android app in the Expense Tracker project. It works with the existing NestJS API for cloud sync and also offers a local workspace for offline tracking. The app is built with Kotlin and Jetpack Compose.

> **Project status:** Active development. PhonePe payment detection depends on PhonePe screen content and Android accessibility settings; test it on your device before relying on it. Paytm and Google Pay support is coming soon.

## What you can do

- Track expenses and monthly budgets, including essential items.
- Choose cloud sync or a local workspace that works offline after setup.
- Review supported completed PhonePe payments before saving them.
- Import and export Spendra expense CSV files.
- See current-month spending in a home-screen widget.
- Keep sessions in Android Keystore protected storage.

## Payment review flow

Detected transactions are only suggestions. Spendra queues a candidate for review; you confirm or edit it before it becomes an expense.

<p align="center">
  <img src="docs/images/payment-review-flow.svg" alt="A completed PhonePe payment is checked on-device, added to Review, and confirmed by the user before saving as an expense" width="760" />
</p>

## Get started

### Requirements

- Android Studio and Android SDK Platform 37
- JDK 25 for the Gradle daemon
- Android device or emulator running Android 10 (API 29) or newer
- Google Maven and Maven Central access for the first Gradle sync

Open `android-app/` in Android Studio, sync Gradle, then run the `app` configuration on a device or emulator.

### Build and run

```powershell
./gradlew.bat :app:assembleDebug
```

The debug APK is created at `app/build/outputs/apk/debug/app-debug.apk`. Install it with:

```powershell
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The app uses the configured hosted API by default. To point a debug build at a locally running API, pass a device-reachable URL:

```powershell
# Android emulator
./gradlew.bat :app:assembleDebug -PspendraApiUrl=http://10.0.2.2:8000/

# USB-connected device, after adb reverse tcp:8000 tcp:8000
./gradlew.bat :app:assembleDebug -PspendraApiUrl=http://127.0.0.1:8000/
```

For a physical device on Wi-Fi, use the development machine's LAN address. Release builds require HTTPS. API URLs are public build configuration; never put credentials in them.

## How workspaces behave

Cloud Mode is the default for a new install and uses the existing authenticated API. Local Mode stores expenses on the device and works offline after its initial transfer. Switching modes does not delete either workspace. Cloud changes are applied locally and queued for synchronization; failed operations stay visible in Synchronization so they can be retried or discarded.

CSV import accepts the `EXPENSES` section of a Spendra export and validates the complete file before importing, with a limit of 100 expenses per import. Export reads local data in Local Mode and the API in Cloud Mode. The current API exposes profile details as read-only, and budget totals are calculated from essential items.

## PhonePe payment detection

PhonePe is the currently supported payment app. Paytm and Google Pay are coming soon. Detection is opt-in and reads supported completed outgoing payment screens directly in PhonePe on this device. It adds the payee, amount, and displayed date to Review; you confirm or edit each item before it becomes an expense. PhonePe screen text is checked on-device and is not stored or uploaded. The v2 release no longer registers the SMS receiver or declares SMS permissions.

PhonePe detection uses Android's AccessibilityService after a separate in-app disclosure and the user enabling Spendra in Android Accessibility settings. Only complete, clearly outgoing success screens are queued for review. Manual entry remains available when detection is off.

PhonePe screen structures can change between app versions. Verify detection on supported devices before release. Google Play requires an Accessibility API declaration and prominent disclosure with affirmative consent for this non-accessibility use; check the current [Accessibility API policy](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en) before distribution.

## Development

Useful project locations:

| Path | Purpose |
| --- | --- |
| `app/src/main/java/app/vercel/yourspendra/ui/` | Compose screens and UI components |
| `app/src/main/java/app/vercel/yourspendra/data/` | API, local database, and repository |
| `app/src/main/java/app/vercel/yourspendra/detection/` | Payment app detection and parsing |
| `app/src/main/res/` | App icon, strings, and Android resources |
| `docs/images/` | README diagrams and project visuals |

The app is part of the [Expense Tracker monorepo](../README.md). The API reference and backend setup live in `../server/API.md` and `../server/README.md`.

## Diagnostics

Settings → Payment apps shows the latest PhonePe detection result and time. Diagnostics contain status information only; payment screen text is not retained.

## Contributing

Bug reports, device compatibility notes, and pull requests are welcome. Please include Android version, device model, and the steps to reproduce an issue. Never attach real bank messages, payment screenshots, access tokens, or other personal financial data; use synthetic examples instead.

This directory does not currently include a license file. Check the repository licensing before reusing or redistributing the code.
