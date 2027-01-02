# Resus Assist for iPhone and iPad

The same web app as the website and the Android app (`../index.html`, `../vendor`, `../icons`), bundled inside
a small Swift app so that it works with no signal. Nothing here changes the website.

## What the app adds to the web page

- The screen stays on while the app is open (`AppDelegate.swift`).
- Spoken prompts use iOS's own speech, and the beeps and speech are heard with the ring/silent switch on
  silent (audio session "playback").
- `ios-bridge.js` gives the page the same `window.ResusAndroid` interface as the Android app
  (`../android/app/src/web/android-bridge.js`): speech, media volume (the page warns at zero), share sheet and
  printing. So `index.html` needs no iPhone-only code.
- Links (the RCUK PDFs and so on) open in Safari. Only the bundled pages are shown in the app.
- If iOS stops the web view for memory, the page is loaded again and restores the record from local storage.

## Build

`copy-site.sh` copies the web app into `site/` (without the service worker). `project.yml` is turned into an
Xcode project by [XcodeGen](https://github.com/yonaskolb/XcodeGen):

```sh
cd ios && ./copy-site.sh && xcodegen generate && open ResusAssist.xcodeproj
```

Nobody working on this has a Mac, so `.github/workflows/ios.yml` does it on GitHub's Mac machines for every
pull request that changes the app: it builds for the simulator, starts the app on a simulated iPhone and iPad,
runs a self-test (page loaded, local storage works, the bridge is in place) and saves screenshots under the
run's Artifacts. It does not sign or upload.

## Still needed for the App Store

1. The company's Apple Developer Program membership.
2. An App Store Connect app record for the bundle id `org.emevidence.resusassist`.
3. An App Store Connect API key (Issuer ID, Key ID and the .p8 file) saved as repository secrets, so a
   workflow can sign and upload a build without a Mac.
4. Listing text (reuse `../android/play-listing.md`), screenshots (iPhone 6.9-inch, iPad 13-inch), privacy
   answers (no data collected), age rating, and the "regulated medical device" status (Medical category).

Never run on a real iPhone or iPad yet.
