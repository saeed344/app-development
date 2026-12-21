# Android APK Build Guide — Ahmad Medical Store

This project is now an **installable Progressive Web App (PWA)** with a Web App Manifest, standalone/maskable icons, service worker, offline notice, and in-app install button.

Because Ahmad Medical Store uses a live **Express + Cloud SQL (PostgreSQL)** backend and **Firebase Google Sign-In**, the Android APK must load your **published HTTPS URL** instead of static offline files.

---

## Step 1: Publish Your Live App URL

1. In AI Studio, publish/deploy the app and copy your live HTTPS URL (for example, `https://ais-pre-gjjkb434yrhtmpjxmaaaxl-647856287737.asia-southeast1.run.app`).
2. Confirm `<YOUR-URL>/manifest.webmanifest` loads in a browser.

> **Quick install without an APK:** On Android Chrome, open your live URL and tap **Install App** in the sidebar (or sign-in page) to install it directly as a full-screen home-screen app.

---

## Step 2: Initialize the Android Wrapper (One-Time Setup)

Clone your pushed GitHub repo locally (Node.js 18+ required) and choose **one** option:

### Option A — Trusted Web Activity (Bubblewrap) ⭐ Recommended

TWA opens your PWA full-screen in Chrome Custom Tabs, which keeps **Google Sign-In**, thermal/PDF printing, and live updates working with zero extra plugins.

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://ais-pre-gjjkb434yrhtmpjxmaaaxl-647856287737.asia-southeast1.run.app/manifest.webmanifest
```

When prompted:
- Use package ID: `pk.ahmadmedical.store`
- Keep start URL: `/`
- Keep the generated `twa-manifest.json`, `gradlew`, `app/`, and Gradle files in your repository root.

Then commit and push to `main`:

```bash
git add .
git commit -m "Initialize Bubblewrap TWA Android project"
git push origin main
```

### Option B — Capacitor (Alternative)

`capacitor.config.json` is already preconfigured with `appId`, `appName`, and `server.url` (update `server.url` if you deploy to a custom domain).

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
```

> **Google Sign-In caveat:** Standard Android WebViews block Google OAuth popups. If you choose Capacitor instead of TWA, configure native sign-in via `@capacitor-firebase/authentication` or use Option A (TWA).

Commit and push the generated `android/` folder to `main`:

```bash
git add .
git commit -m "Initialize Capacitor Android project"
git push origin main
```

---

## Step 3: Download Your APK from GitHub Actions

1. Open your repository on GitHub and go to the **Actions** tab.
2. Select **Build Android APK** (`.github/workflows/build-apk.yml`).
3. Wait for the build to finish — it auto-detects Bubblewrap TWA or Capacitor and runs `./gradlew assembleDebug`.
4. Under **Artifacts**, download **`ahmad-medical-store-apk`**, unzip it, and install the `.apk` on your Android device (enable *Install unknown apps* if prompted).

For a Play Store **release** build (signed `.aab`), generate a keystore and store it as GitHub Actions secrets rather than committing keystores to Git.
