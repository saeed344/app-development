# Android APK Build Guide — Ahmad Medical Store

This repository includes a **ready-to-build Trusted Web Activity (TWA) Android project** in `android-twa/`, so GitHub Actions can build your Android APK automatically **with zero local setup**.

Because Ahmad Medical Store uses a live **Express + Cloud SQL (PostgreSQL)** backend and **Firebase Google Sign-In**, the TWA opens your live HTTPS URL in Chrome Custom Tabs — keeping Google Sign-In, printing, and live database sync working.

---

## Build & Download Your APK (No Local Setup Needed)

1. Push your updated code to the `main` branch on GitHub.
2. Open your repository on GitHub and click the **Actions** tab.
3. Click **Build Android APK** (`.github/workflows/build-apk.yml`). It runs automatically on push, or click **Run workflow**.
4. Once the build shows a green checkmark, scroll down to **Artifacts** and download **`ahmad-medical-store-apk`**.
5. Unzip the downloaded file on your Android phone, tap `app-debug.apk`, and allow *Install unknown apps* if prompted.

---

## Changing the Live URL Later

If you deploy to a custom domain or new URL, update both lines in `android-twa/app/src/main/AndroidManifest.xml`:
- `android.support.customtabs.trusted.DEFAULT_URL`
- `<data android:scheme="https" android:host="..." />`

Then push to `main` to rebuild the APK automatically.

---

## Optional: Hide the Chrome Address Bar (Full-Screen Verification)

By default, an unsigned debug TWA shows a thin browser top bar until domain ownership is verified with Digital Asset Links (`/.well-known/assetlinks.json`). For Play Store release builds, sign the APK/AAB with your release keystore (stored in GitHub Actions secrets) and add your SHA-256 fingerprint to `public/.well-known/assetlinks.json`.
