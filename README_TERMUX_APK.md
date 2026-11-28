# Building Zaika APK in Termux

## Current Status
Building a native Android APK directly in Termux is **not currently possible** due to missing Android SDK framework files. The required `android.jar` is not available in the Termux package repository.

## What Works Instead

### 1. PWA (Progressive Web App) - WORKS NOW
Add Zaika to your home screen:
1. Open Chrome on your Android phone
2. Go to: `http://localhost:3000/table/T1` (make sure your computer running the server is on the same Wi-Fi)
3. Tap ⋮ (menu) → "Add to Home screen"
4. Name it "Zaika"
4. The app appears in your app drawer with full functionality

### 2. Capacitor Project - READY FOR GITHUB ACTIONS
The Android project is fully configured at `~/zaika-app/android/`:
- `capacitor.config.json`: `appId: com.zaika.restaurant`, `appName: Zaika`, `webDir: public`
- `.github/workflows/build-apk.yml`: GitHub Actions workflow for building APK
- `www/`: All web assets synced

**To build APK on a development workstation:**
1. Install Android Studio: https://developer.android.com/studio
2. Open `~/zaika-app/android/` in Android Studio
3. Build → Build APK(s)
4. APK: `android/app/build/outputs/debug/app-debug.apk`

### 3. Web App Features (All Working)
- ✅ Browse menu with categories (Starters, Mains, Breads, Drinks)
- ✅ Add dishes to cart with quantity selectors
- ✅ Place orders with special notes
- ✅ Live order status (Placed → Preparing → Ready → Served)
- ✅ 1-tap Call Waiter (Water/Napkins/Bill)
- ✅ Bill split (1/2/3 ways)
- ✅ Tip (5%/10%/15%)
- ✅ Payment method (Cash/UPI/Card)
- ✅ Digital receipt
- ✅ 5-star review system
- ✅ Spice Quiz mini-game
- ✅ Loyalty points display
- ✅ Live cooking countdown
- ✅ QR codes for tables T1-T6

## If You Must Build an APK

For a true debug APK, you need:
1. **Android Studio** installed (includes full SDK, aapt2, d8, apksigner)
2. Or use the GitHub Actions workflow (`.github/workflows/build-apk.yml`) on a Windows/macOS/Linux workstation with Android SDK installed

**Do not waste time trying to build APK in Termux** - the Android SDK framework files are not available.

