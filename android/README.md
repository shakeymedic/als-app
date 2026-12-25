# Resus Assist for Android

The Android app bundles the web app (`../index.html`, `../vendor`, `../icons`) and shows it full screen in a
WebView, the same way as the HALO QRH app. Everything is inside the app, so it works with no signal from the
very first launch and never depends on the website being up.

What the app adds to the web page:

- **Spoken prompts.** Android's WebView has no built-in speech, so `app/src/web/android-bridge.js` routes the
  page's speech to the phone's own text-to-speech engine (UK English where installed). It works offline once
  the phone has an offline voice, which Samsung and Google voices normally do.
- **Printing.** The record summary's Print button opens Android's print screen (print or save as PDF).
- **Screen stays on** while the app is open.
- **Back button** asks before closing, so the app is not closed by accident during an arrest. The current
  record stays saved on the phone for 12 hours either way, as on the website.
- Guideline links open in the phone's browser. The EM Evidence logo is part of the web app (`icons/`), so nothing is fetched.

The build copies the web app and makes these changes to `index.html` (`copySite` in `app/build.gradle.kts`).
It fails if `index.html` changes in a way that stops them applying.

## Get a test APK

GitHub, **Actions**, **Android app**, the latest run, then the **resus-assist-android** artifact. Unzip it and
install `app-debug.apk` on the phone (allow installs from that source).

## Build locally

You need the Android SDK (platform 36) and JDK 17 or later.

```
cd android
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew assembleDebug bundleRelease
```

## Publishing on Google Play (Jake to do)

1. **Account.** Google Play requires health apps, such as medical apps, to be published from an
   **organisation** account (Play Console Help, "Required information to create a Play Console developer
   account"). The EM Evidence account is currently Personal, so convert it to an organisation account in the
   company's name first (needs the company's D-U-N-S number).
2. **Upload key.** Make one and keep it outside the repository. One upload key can be used for all the EM
   Evidence apps:
   ```
   keytool -genkeypair -v -keystore em-evidence-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
3. **Repository secrets** (GitHub, Settings, Secrets and variables, Actions):
   `RESUS_KEYSTORE_BASE64` (the output of `base64 -w0 em-evidence-upload.jks`), `RESUS_KEYSTORE_PASSWORD`,
   `RESUS_KEY_ALIAS` (`upload`), `RESUS_KEY_PASSWORD`.
4. **Build.** Run the **Android app** action; the artifact holds the signed `app-release.aab`.
5. **Create the app in Play Console** and upload the bundle with Play App Signing (the default). Release to
   **Internal testing** first and check it on a phone and a tablet: a full adult arrest with the countdown
   (sound and speech), a paediatric and a newborn run, the record summary and Print.
6. **Each new release:** raise `resusVersionCode` and `resusVersionName` in `gradle.properties`.

Package name: `org.emevidence.resusassist`. Once published on Play it cannot change.

## Play Console answers

Prepared from what the app does (checked 25 October 2026; health declaration, content rating and the smaller forms updated 29 October 2026). Jake must confirm them before submitting, because
the developer is responsible for their accuracy.

- **Privacy policy:** https://www.emevidence.org/privacy.html (the "Our apps" section covers this app).
- **Data safety:** no data collected and no data shared. The app has no account, analytics or advertising and
  makes no network requests; records are kept only in the app's own storage on the phone. The current record
  expires after 12 hours; after New Patient the last three closed records are kept for 12 hours and then removed.
  Android backup and device-to-device transfer are turned off for the app (`data_extraction_rules.xml`).
- **Permissions:** none.
- **App access:** all functionality is available without special access.
- **Ads:** none. **Advertising ID:** no (no AD_ID permission, no ad or analytics SDK). **Target audience:** 18
  and over (healthcare professionals); not designed for children.
- **Content rating:** answer the questionnaire as a medical reference app. It names drugs and doses used in
  resuscitation and describes cardiac arrest in clinical terms, so answer any question about drugs or medical
  content honestly (it is clinical information, not drug use or misuse). No user interaction, no location
  sharing, no purchases, no gambling.
- **News app:** no. **Government app:** no. **Financial features:** none.
- **Health apps declaration:** Medical, **Medical reference and education**, matching how the app and listing
  present it: an aid for trained staff following the RCUK 2025 algorithms, not a medical device, not replacing
  training, local protocols or clinical judgement (the footer, and the start screen on all but the shortest phones, say this). Don't tick
  "Clinical decision support" or "Medical device apps" unless the intended purpose changes and the app has been
  assessed under UK MHRA rules for software as a medical device. Whether the MHRA would see the dose and timer
  features as a medical device has not been checked; take advice before marketing it as a clinical tool.
- **Store listing:** text and graphics rules are in [play-listing.md](play-listing.md).
- **Target API level:** 36, as Google Play needs for new apps and updates from 31 August 2026.
- **16 KB page size:** not affected; the app has no native code of its own.
- **Play Integrity API:** not used. The app has no server and no paid or protected content, so there is
  nothing for an integrity verdict to protect.
