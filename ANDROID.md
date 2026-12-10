# Android build — Four Kings Arena

There are **two** routes to an Android app in this repository. Both use the same web
build; neither requires a rewrite.

| Route | What you get | Needs |
|---|---|---|
| **A. PWA** (already live) | Installable from the browser, standalone, offline, portrait | nothing but the published HTTPS site |
| **B. Capacitor** (`android-pwa/`) | A real APK/AAB, own launcher icon, splash, hardware BACK handling | JDK 17 + Android SDK |

> **Status: no APK or AAB is included, and none was built.** This environment has no
> JDK, no Gradle daemon and no Android SDK, so compilation and device installation are
> unverified. The project is complete, configured and its web assets are synced — the
> commands below are the entire remaining step.

---

## A. Install as a PWA (no build)

1. Publish the site over HTTPS (GitHub Pages — see the README).
2. Chrome/Edge on Android: menu → **Install app**, or use the **Install** card on the
   game's home screen.
3. iOS Safari: Share → **Add to Home Screen**.

`manifest.json` declares `display: standalone`, `orientation: portrait`, theme
`#1d2124`, background `#1d2124`, 192/512/maskable PNG icons and an Apple 180 px touch
icon. `service-worker.js` (`CACHE_VERSION = 'fka-v4'`) precaches the app shell and serves it
cache-first with a network fallback, so the game works with no connection. Saved games,
settings, profile and stats live in `localStorage` under `fka:*` and survive
force-quit. Bump `CACHE` whenever the shell changes; old caches are deleted on activate.

---

## B. Capacitor build

### Configuration already in place

| Item | Value |
|---|---|
| appId | `com.fourkingsarena.app` |
| app name | Four Kings Arena |
| `webDir` | `www` (populated by `scripts/sync_android.py`) |
| scheme | `https` (`server.androidScheme`) |
| min / target SDK | 22 / 34 (compile 34) |
| version | `1.0` (`versionCode 1`) |
| orientation | portrait, edge-to-edge, `adjustResize` keyboard |

`MainActivity.java` enables edge-to-edge (`setDecorFitsSystemWindows(window, false)`, so
`safe-area-inset-*` in CSS reaches the status/navigation bars), disables pinch zoom and
text zoom, and delegates the hardware BACK button to the web history first
(`WebView.canGoBack()`) before falling back to exiting — matching the in-app
`history.pushState` guard, so BACK closes the bottom sheet → leaves the game → exits.

Icons and splash screens are generated for every density
(`mipmap-mdpi … xxxhdpi`, `drawable-port-*`, `drawable-land-*`) from
`assets/icons/icon.svg` by `python3 scripts/make_android_assets.py`.

### 1. Sync the web build into the Android project

```bash
python3 scripts/make_android_assets.py                 # regenerate icons + splashes
python3 scripts/sync_android.py                        # index.html, css/, js/ → android-pwa/app/src/main/assets/public
```

Re-run `sync_android.py` after every web change; `android-pwa/` is a copy, not a symlink.

### 2. Build (needs JDK 17 + Android SDK)

```bash
export ANDROID_HOME="$HOME/Android/Sdk"       # wherever the SDK is
export JAVA_HOME=/path/to/jdk-17
cd android-pwa

./gradlew assembleDebug      # → app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease      # → app/build/outputs/bundle/release/app-release.aab
```

Install the debug build on a connected device:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

If Gradle complains it cannot find the Capacitor modules, run `npm install` once at the
repository root (Capacitor's Android libraries resolve from there) and re-sync.

### 3. Signed release APK / AAB

A release build must be signed. Create a keystore **once** and keep it out of Git
(the root `.gitignore` already excludes `*.jks` / `*.keystore`):

```bash
keytool -genkeypair -v -keystore fka-release.jks -alias fka \
  -keyalg RSA -keysize 2048 -validity 10000
```

Create `android-pwa/keystore.properties` (also ignored):

```properties
storeFile=../../fka-release.jks
storePassword=********
keyAlias=fka
keyPassword=********
```

Wire it into `android-pwa/app/build.gradle` inside `android { … }`:

```gradle
def keystorePropsFile = rootProject.file("keystore.properties")
def keystoreProps = new Properties()
if (keystorePropsFile.exists()) keystoreProps.load(new FileInputStream(keystorePropsFile))

android {
    signingConfigs {
        release {
            storeFile file(keystoreProps['storeFile'])
            storePassword keystoreProps['storePassword']
            keyAlias keystoreProps['keyAlias']
            keyPassword keystoreProps['keyPassword']
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled false
        }
    }
}
```

Then:

```bash
cd android-pwa
./gradlew assembleRelease     # → app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease       # → app/build/outputs/bundle/release/app-release.aab  (Play Store)
```

Verify a signature before shipping:

```bash
$ANDROID_HOME/build-tools/34.0.0/apksigner verify --print-certs \
  app/build/outputs/apk/release/app-release.apk
```

`bundleRelease` output (`.aab`) is what Google Play accepts; the `.apk` is for direct
sideloading. Bump `versionCode`/`versionName` in `app/build.gradle` for each upload, and
remember that the keystore must be kept forever — losing it means losing the ability to
update the app on Play.

### 4. Optional: Play Store checklist

- 512×512 PNG icon, 1024×500 feature graphic, at least 2 phone screenshots.
- Content rating questionnaire (no ads, no user data collected — everything is local).
- Privacy policy URL (a one-page statement that all data stays on-device is enough).
- Target API level must satisfy the current Play requirement; raise
  `variables.gradle` → `targetSdkVersion` accordingly.
