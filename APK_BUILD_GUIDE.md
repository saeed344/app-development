# Ahmad Medical Store — Android Release APK Guide

This repository builds the Android app as a **Trusted Web Activity (TWA)** from `android-twa/`. It opens the deployed HTTPS web application; it is not a separate offline-native pharmacy application. The web application and its backend must already be deployed and reachable.

## 1. Set the correct published web URL

You must use the actual public HTTPS URL that opens the deployed Ahmad Medical Store application. Do not use the Google AI Studio editor URL, GitHub repository URL, GitHub Actions URL, or an old `ais-pre-...run.app` address.

There are two ways to provide the URL:

- Recommended: GitHub repository → **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name it `APP_URL` and set its value to the complete published URL, for example `https://your-deployed-app.example.com`.
- Alternatively: **Actions → Build Ahmad Medical Store Android Release APK → Run workflow** and enter the complete URL in the `app_url` field.

The workflow checks that the URL responds successfully before building. The Android manifest receives the URL and hostname at build time; no old deployment hostname is hardcoded in the manifest.

## 2. Create a persistent Android release signing key

A release APK must be signed to install and update reliably. Create one keystore and keep it permanently. Do not regenerate it for future versions, or Android will reject updates signed with a different key.

On a computer with JDK 17 or later installed, run:

```bash
keytool -genkeypair -v -keystore ahmad-medical-store-release.jks -alias ahmadmedicalstore -keyalg RSA -keysize 2048 -validity 10000
```

Choose and safely store the keystore password, key password, and alias. Back up the `.jks` file securely. Never commit the keystore or passwords to GitHub.

### Add these four GitHub Actions secrets

Open GitHub repository → **Settings → Secrets and variables → Actions → Secrets → New repository secret**.

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 text of the `.jks` file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `ahmadmedicalstore` (or the alias you chose) |
| `ANDROID_KEY_PASSWORD` | Key password |

To create the Base64 value on Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("ahmad-medical-store-release.jks")) | Set-Content -NoNewline "keystore-base64.txt"
```

Open `keystore-base64.txt`, copy its entire contents into the `ANDROID_KEYSTORE_BASE64` secret, then securely delete the temporary text file. Do not share the `.jks` file or passwords in chat.

## 3. Build the release APK on GitHub

1. Push the updated project to the `main` branch of `saeed344/app-development`.
2. Open the repository on GitHub.
3. Select **Actions**.
4. Select **Build Ahmad Medical Store Android Release APK**.
5. Click **Run workflow**. If you did not set the `APP_URL` repository variable, enter the deployed URL in `app_url`.
6. Wait for the workflow to finish with a green checkmark.
7. Open that successful run and find **Artifacts**.
8. Download **`ahmad-medical-store-release-apk`**.
9. Extract the artifact ZIP. It contains `app-release.apk`.

The APK is built at:

`android-twa/app/build/outputs/apk/release/app-release.apk`

## 4. Install on an Android phone

1. Transfer `app-release.apk` to the phone.
2. Open it from Downloads or the file manager.
3. If Android asks, allow the file manager/browser to **Install unknown apps**.
4. Return to the APK and tap **Install**.
5. Open **Ahmad Medical Store** and test login, medicine catalogue, POS, purchases, and reports.

The phone needs internet access to reach the deployed web application. This TWA build does not provide an independent local database or offline transaction engine.

## 5. Full-screen TWA verification (optional but recommended)

The app can open before domain verification, but Chrome may show browser UI until Digital Asset Links is configured. To enable verified full-screen TWA behavior, publish this file on the same domain as the app:

`https://YOUR_DOMAIN/.well-known/assetlinks.json`

The JSON must contain the Android package name `pk.ahmadmedical.store` and the SHA-256 fingerprint of the **release signing certificate**. Obtain the fingerprint from the keystore with:

```bash
keytool -list -v -keystore ahmad-medical-store-release.jks -alias ahmadmedicalstore
```

Use the SHA256 value in `assetlinks.json`. The file must be publicly accessible over HTTPS and return valid JSON. Do not use the debug certificate fingerprint for the release app.

## 6. Updating the app later

- Keep the same release keystore and GitHub secrets.
- Increase `versionCode` in `android-twa/app/build.gradle` for every new APK release.
- Deploy the updated web app, then run the workflow again.
- Install the new APK over the old one to verify that the signing key matches.

## Troubleshooting

- **APP_URL missing:** add the `APP_URL` repository variable or enter it in the manual workflow form.
- **URL check returns 404:** the supplied URL is not the live application root, or the deployment is not available. Fix the deployment before building.
- **Release signing secrets missing:** add all four secrets listed above.
- **App opens a browser bar:** configure Digital Asset Links as described above.
- **App installs but shows an error:** check that the deployed website and backend are online and that the published URL is the correct application URL.

Do not publish the APK as a production release until the URL, login, database operations, and signing configuration have been tested on a real Android device.
