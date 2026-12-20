# AquaScout Android APK Installation & Setup Guide

## 1. APK Location & Build Details

- **Project Root Copy:** `AquaScout.apk` (`c:\allmyprogramfiles\AquaScout\AquaScout.apk`)
- **Gradle Build Output:** `frontend/android/app/build/outputs/apk/debug/app-debug.apk` (`c:\allmyprogramfiles\AquaScout\frontend\android\app\build\outputs\apk\debug\app-debug.apk`)
- **File Size:** `15.09 MB` (`15,826,188` bytes)
- **Package ID:** `com.aquascout.marine`
- **Minimum Android Version:** Android 8.0 (API 26)

---

## 2. Transfer the APK to Your Android Phone

Choose any of the following methods:

### Option A: USB File Transfer
1. Connect your Android phone to your Windows PC via a USB cable.
2. On the phone, set the USB mode to **File Transfer (MTP)**.
3. Copy `AquaScout.apk` from `c:\allmyprogramfiles\AquaScout\` into your phone's `Download` folder.

### Option B: ADB Install (USB Debugging)
If you have USB Debugging enabled on your phone and ADB installed (`%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`):
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r AquaScout.apk
```

### Option C: Local Share / Cloud Drive
Send `AquaScout.apk` to your phone via Quick Share, Google Drive, or a local file share, then open it on the phone.

---

## 3. Enable Installation from Unknown Sources

Because this is a locally built debug APK (not downloaded from the Google Play Store), Android requires permission to install from your file manager or browser:

1. Open your phone's **Files** app (or **My Files**) and tap `AquaScout.apk` in `Downloads`.
2. When prompted *"For your security, your phone isn't allowed to install unknown apps from this source"*, tap **Settings**.
3. Toggle **Allow from this source** ON.
4. Go back and tap **Install**.

*(On older Android versions: **Settings → Security → Unknown sources**.)*

---

## 4. Install and Launch AquaScout

1. Tap **Install** and wait for installation to complete.
2. Tap **Open** (or find **AquaScout** in your app drawer).
3. Grant **Location** permissions when prompted so GPS features can operate.
4. The app launches full-screen without a browser address bar. Even without a backend connected, **Simulation Mode** runs locally on the device so you can test the 3D satellite map, boat controls, water-quality testing, heatmap, and multilingual UI (`English`, `Telugu`, `Hindi`, etc.).

---

## 5. Connect Phone & Computer to the Same Wi-Fi

To connect the Android app to your PC's FastAPI backend (and ESP32 hardware bridge):

1. Connect **both your Windows PC and your Android phone** to the **same Wi-Fi network** (or connect your PC to your phone's mobile hotspot).
2. Find your PC's local Wi-Fi IPv4 address on Windows PowerShell:
   ```powershell
   ipconfig
   ```
   Look for **Wireless LAN adapter Wi-Fi → IPv4 Address** (for example, `192.168.1.42`).
3. Start the AquaScout FastAPI backend bound to all interfaces (`0.0.0.0`) so it accepts LAN connections from your phone:
   ```powershell
   cd c:\allmyprogramfiles\AquaScout\backend
   .\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000
   ```

---

## 6. Configure the Backend IP Address in AquaScout

1. Open **AquaScout** on your Android phone.
2. Go to **Settings** (or open the Backend URL configuration in the app).
3. Set the **Backend URL** to your PC's LAN IP and port `8000`, for example:
   ```text
   http://192.168.1.42:8000
   ```
   *(Do not use `localhost` or `127.0.0.1` on the phone, as those refer to the phone itself.)*
4. Save the setting. The app automatically derives the WebSocket telemetry URL (`ws://192.168.1.42:8000/ws/telemetry`) from the configured Backend URL.

---

## 7. Troubleshooting Connection Problems

- **Cannot reach `http://192.168.x.x:8000` from the phone:**
  - Verify the backend was started with `--host 0.0.0.0` (not `127.0.0.1`).
  - Allow TCP port `8000` in **Windows Defender Firewall** (Private/Public network inbound rule), or temporarily test with a firewall rule:
    ```powershell
    New-NetFirewallRule -DisplayName "AquaScout Backend 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow
    ```
  - Test reachability in the phone's browser by opening `http://192.168.x.x:8000/api/health`.
- **Same Wi-Fi but devices cannot see each other:**
  - Some public/campus/router guest Wi-Fi networks enable **AP/Client Isolation**, which blocks device-to-device traffic. Use a home Wi-Fi router or your phone's mobile hotspot.
- **Satellite map tiles do not load:**
  - Verify the phone has active internet access. If offline, the app falls back gracefully while preserving boat controls and simulation telemetry.
- **Hardware Mode (ESP32) does not move the physical boat:**
  - Ensure the ESP32 is powered on, connected to the same Wi-Fi/backend, and **Hardware Mode** is explicitly enabled and connected. Never expect physical movement when hardware is disconnected.

---

## 8. Rebuilding the APK After Future Changes

From Windows PowerShell:
```powershell
cd c:\allmyprogramfiles\AquaScout\frontend
npm run build
npx cap sync android
cd android
$env:GRADLE_USER_HOME = "C:\Users\Rakesh\.gradle"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "C:\Users\Rakesh\AppData\Local\Android\Sdk"
.\gradlew.bat assembleDebug
Copy-Item "app\build\outputs\apk\debug\app-debug.apk" "..\..\AquaScout.apk" -Force
```
