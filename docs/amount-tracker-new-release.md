# Amount Tracker New — build, signing, and device verification

This repository produces two Android applications from one source tree:

| Variant | Display name | Application ID | Transaction listener |
| --- | --- | --- | --- |
| `stableRelease` | `AmountTracker` | `com.john.amounttracker` | Disabled |
| `newAppRelease` | `Amount Tracker New` | `com.john.amounttracker.new` | Enabled |

Android keeps each application's databases, preferences, files, and cache in a sandbox keyed by its application ID. Both the Expo SQLite ledger (`amount-tracker.db`) and native notification queue (`amounttracker-notification-queue.db`) are therefore independent. The app does not automatically copy or migrate data between variants.

## Generate the Android project

The Android directory is generated and ignored by Git. After cloning or after changing the Expo config plugin, run:

```bash
pnpm install
pnpm exec expo prebuild --platform android
```

For development builds, use an emulator or a connected device:

```bash
pnpm android:stable
pnpm android:new
```

The second command explicitly selects `newAppDebug` and `com.john.amounttracker.new`. Development builds use Metro; the release APK below does not.

## Configure a permanent release key

Do this before installing a new-app build that will hold real data. Android permits future APK updates only when the application ID is unchanged, the version code increases, and the signing certificate is the same.

Generate a dedicated key outside this repository, choosing and safely recording your own passwords:

```bash
keytool -genkeypair -v -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 -keystore /secure/private/path/amount-tracker-new-release.jks -alias amount-tracker-new
```

Do not put the keystore or passwords in this repository. Add these four properties to your user-level `~/.gradle/gradle.properties` file:

```properties
AMOUNT_TRACKER_NEW_STORE_FILE=<absolute path to amount-tracker-new-release.jks>
AMOUNT_TRACKER_NEW_STORE_PASSWORD=<your keystore password>
AMOUNT_TRACKER_NEW_KEY_ALIAS=<your key alias>
AMOUNT_TRACKER_NEW_KEY_PASSWORD=<your key password>
```

The same names can instead be supplied as environment variables. The normal new release task stops with an error when these values are absent, preventing an accidental unsigned or debug-signed distribution build.

Back up the keystore and its credentials securely. Losing them makes it impossible to update the installed new application while retaining its data.

## Build the standalone new APK

```bash
pnpm android:build:new:release
```

Exact Gradle task:

```bash
cd android
./gradlew assembleNewAppRelease
```

Output:

```text
android/app/build/outputs/apk/newApp/release/app-newApp-release.apk
```

The release task embeds `assets/index.android.bundle` and application assets in the APK. The installed app does not need Metro, Expo CLI, Android Studio, USB, or a computer.

`pnpm android:build:new:verification` exists only for automated local packaging checks. It opts into the generated Android debug certificate. Do not use that artifact for long-term installation or distribution.

## Verify before installing

On the SDK used for this project, run:

```bash
"$ANDROID_HOME/build-tools/36.0.0/aapt" dump badging android/app/build/outputs/apk/newApp/release/app-newApp-release.apk
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --verbose --print-certs android/app/build/outputs/apk/newApp/release/app-newApp-release.apk
"$ANDROID_HOME/build-tools/36.0.0/aapt" list android/app/build/outputs/apk/newApp/release/app-newApp-release.apk
```

Before installation, confirm:

- package name is exactly `com.john.amounttracker.new`, never `com.john.amounttracker`;
- application label is `Amount Tracker New`;
- `assets/index.android.bundle` is present;
- APK signature verification succeeds;
- certificate is your permanent new-app release certificate, not `CN=Android Debug`.

If the package name is the stable ID, stop and do not install the APK.

## Mandatory dual-install test

No automated build can prove that data on a particular phone remained unchanged. Complete these steps manually:

1. In the existing `AmountTracker`, record a harmless reference: expense count, balance, and one recent entry. Do not clear data.
2. Verify the new APK identity as described above.
3. Install only `app-newApp-release.apk`. Android must offer a new installation, not an update/replacement.
4. Confirm both launcher entries appear: `AmountTracker` and `Amount Tracker New`.
5. Open the old app and confirm the recorded balance, expense count, entry, and settings are unchanged.
6. Open the new app and confirm it starts with independent data. Do not restore the old app's backup unless intentional.
7. Add a credit and expense in the new app. Confirm the old app remains unchanged.
8. Add a test entry in the old app. Confirm the new app remains unchanged.
9. In the new app, open Settings and grant Android Notification Access. Android must show the `Amount Tracker New` service separately. Access cannot and must not be granted automatically.
10. Ensure notification access is not granted to an older transaction-listener build of the stable app. The current `stable` flavor disables that service, but code changes cannot alter an already installed older binary.
11. Verify supported outgoing payments, pending review, saved merchant auto-add, unknown formats, incoming credits, self-transfers, and multi-source duplicate handling using `docs/notification-detection-test-matrix.md`.
12. Stop Metro, disconnect USB, close Android Studio, and reboot if practical. Confirm the new release app still opens and processes a supported notification.

No install command has been automated in this work because no connected Android device was available and the existing installed app must not be touched.

## Test future upgrades

Never change `com.john.amounttracker.new` after beginning real use. For the next build:

1. Increase `android.versionCode` in `app.config.ts` from `1` to `2` or higher.
2. Regenerate Android and build with the same permanent new-app keystore.
3. Install the new APK as an update to `Amount Tracker New`.
4. Confirm its test data remains.
5. Reopen `AmountTracker` and confirm its reference data also remains unchanged.

Version names are user-facing. Version codes determine Android update ordering and must always increase for a newer APK of the same application ID.

## Third-party configuration

None is currently required. The project has no package-bound Firebase project, Google Sign-In, Maps, OAuth, Play Integrity, analytics, or backend allowlist configuration. Local reminders and notification-listener access do not require a server account.

