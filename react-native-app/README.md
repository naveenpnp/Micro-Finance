# Micro Finance (தினசரி பேரேடு) — Android APK Project

Complete offline-first React Native (Expo SDK 52 + TypeScript) Android app with launcher icons, splash screen, biometric/PIN lock, and EAS/Gradle APK build configuration.

## Option 1: Build APK in the Cloud via Expo EAS (Fastest — No Android Studio Needed)
1. Export/Download this project from AI Studio and open the `react-native-app` folder in your terminal.
2. Run:
   ```bash
   npm install
   npm install -g eas-cli
   eas login
   npm run build:apk
   ```
3. Expo builds the `.apk` in the cloud and gives you a direct download link + QR code to install on your Android phone.

## Option 2: Automatic Free APK via GitHub Actions (No Expo Account Needed)
1. Push this repository to GitHub.
2. Open the **Actions** tab → **Build Android APK** → click **Run workflow**.
3. When it finishes (~5 minutes), download the **MicroFinance-Android-APK** artifact (`app-release.apk`) and install it on your Android phone.

## Option 3: Build APK Locally (Requires JDK 17 + Android Studio SDK)
```bash
npm install
npm run prebuild:android
cd android
./gradlew assembleRelease
```
Your installable APK will be generated at:
`android/app/build/outputs/apk/release/app-release.apk`
