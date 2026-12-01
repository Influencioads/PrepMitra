# PrepMithra app (Android + iOS)

One Capacitor project that ships the live site, https://prepmithra.com, as the Android and iOS app.
Every website deploy reaches the app at once; rebuild the app only for app-level changes (name, icon,
permissions, version, new native plugins).

- App ID: `ai.prepmitra.app` (Android package and iOS bundle ID), version 2. Each new release adds 1: set `versionCode` and `versionName` in `android/app/build.gradle` (and `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` in Xcode) to the same next number, and name the file `PrepMithra-v<number>.apk`.
- `capacitor.config.json`: live URL, pages kept in the app (prepmithra.com, Razorpay), splash and status bar.
- `www/offline.html`: shown if the very first launch has no internet (after that the site's own offline copy shows).
- Replaces `../apk-shell` (the plain-Java 1.0.0 APK). Same package and signing key, so version 2 installs as an update over version 1.

## Android (Windows is fine)

Needs JDK 21 and the Android SDK. The signing key lives only in `examapp/release/keystore/`
(never in git; losing it means no more updates to installed or Play Store copies).

```
npm install
npx cap sync android
cd android && gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`. For the Play Store build an AAB instead:
`gradlew bundleRelease` -> `android/app/build/outputs/bundle/release/app-release.aab`.

## iOS (needs a Mac, or a cloud Mac)

Apple only builds iOS apps on macOS with Xcode, and installs go through TestFlight / the App Store, which
needs an Apple Developer Program account ($99/year).

On a Mac with Xcode 16+:
```
npm install
npx cap sync ios
npx cap open ios
```
In Xcode: App target -> Signing & Capabilities -> pick your team; then Product -> Archive -> Distribute
App -> App Store Connect. Packages come from Swift Package Manager (no CocoaPods).

Without a Mac: a cloud build service (for example Codemagic or Ionic Appflow) can build and upload the
same project from this repository once the Apple account is connected.

App Store note: Apple can reject apps that only wrap a website (guideline 4.2). Before submitting, plan
at least one native feature, such as push notifications for results and new mocks.
