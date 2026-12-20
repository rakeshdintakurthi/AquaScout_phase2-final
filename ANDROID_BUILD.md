# AquaScout Android APK — Installation & Build Guide

## 1. App Identity
- **App Name**: `AquaScout`
- **Package ID**: `com.aquascout.marine`
- **Web Bundle**: Packaged offline React + Vite production build (`frontend/dist` -> `android/app/src/main/assets/public`)
- **Generated Debug APK**: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`

## 2. Installing the Debug APK on an Android Device

### Option A — Via USB (`adb`)
1. Enable **Developer Options** and **USB Debugging** on your Android phone/tablet.
2. Connect the device via USB and run:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r frontend\android\app\build\outputs\apk\debug\app-debug.apk
   ```

### Option B — Direct APK Transfer
1. Copy `frontend\android\app\build\outputs\apk\debug\app-debug.apk` to your Android device.
2. Tap the `.apk` file and allow **Install from unknown sources** when prompted.

## 3. Connecting the Android App to the Backend
1. Start the FastAPI backend bound to all LAN interfaces:
   ```powershell
   cd backend
   .\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000
   ```
2. Open **AquaScout** on Android -> go to **Settings** -> enter your PC/Raspberry Pi LAN IP in **Backend API Server URL** (e.g. `http://192.168.1.100:8000`) -> tap **Test** -> tap **Save Settings**.
   *(For Android Emulator, the default `http://10.0.2.2:8000` connects automatically to the host PC.)*

## 4. Rebuilding After Future Frontend Updates
```powershell
cd frontend
npm run build
npx cap sync android
cd android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleDebug
```

## 5. Generating a Signed Release APK
1. Create a release keystore (one-time):
   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkey -v -keystore aquascout-release.keystore -alias aquascout -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Add `signingConfigs { release { ... } }` in `frontend/android/app/build.gradle` (referencing `aquascout-release.keystore`, store/key passwords, and key alias `aquascout`) and assign `signingConfig signingConfigs.release` under `buildTypes.release`.
3. Build the signed release APK:
   ```powershell
   cd frontend\android
   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
   .\gradlew.bat assembleRelease
   ```
   Output: `frontend/android/app/build/outputs/apk/release/app-release.apk`
