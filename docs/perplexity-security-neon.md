# Security and Privacy Review: Resuscitation Assist

Reviewed repository: `als-app` (Resuscitation Assist v1.13, commit `074ecba`).
Date of review: 26 December 2026.

Resuscitation Assist is a static client-side HTML/JavaScript progressive web app (`index.html`, compiled into `als-standalone.html` for single-file/SharePoint use) with an offline Android WebView wrapper (`android/`). No backend database, authentication server, or serverless functions exist in this repository.

## Summary of Findings

| ID | Title | Severity | Location | Confidence |
| --- | --- | --- | --- | --- |
| F-01 | Stored DOM XSS via three unvalidated `localStorage` fields | Medium | `index.html:2247-2254`, `2465`, `3376`, `3413`, `3542-3550` | High |
| F-02 | Identifier redaction leaves unredacted text in back-timed correction entries, and declined drafts persist in `localStorage` | Medium | `index.html:2417-2420`, `3954-3961`, `3995-4003` | High |
| F-03 | Unrestricted third-party framing (clickjacking) due to missing `frame-ancestors` directive | Medium | `_headers:3`, `_headers:8` | High |
| F-04 | Cleartext `localStorage` retention of up to four clinical records on shared clinical devices with lazy expiry | Medium | `index.html:1444-1490`, `3288-3294`, `3574-3587` | High |
| F-05 | CSP allows `script-src 'unsafe-inline'` and standalone/Android bundles have no CSP meta policy | Low | `_headers:8`, `index.html:335-499`, `559`, `tools/build.mjs:65-75` | High |
| F-06 | Missing `Strict-Transport-Security` (HSTS) header in Netlify `_headers` | Low | `_headers:4-8` | Medium |
| F-07 | External links omit `noreferrer`, risking SharePoint or intranet URL leakage from `als-standalone.html` | Low | `index.html:399`, `2330`, `3759`, `4318` | High |
| F-08 | Android WebView `shouldOverrideUrlLoading` forwards arbitrary URL schemes to `ACTION_VIEW` | Low | `android/app/src/main/java/org/emevidence/resusassist/MainActivity.kt:218-227` | High |

Note: `als-standalone.html` is generated directly from `index.html` by `tools/build.mjs` and carries the identical application script, so every `index.html` finding also applies to `als-standalone.html`.

## Detailed Findings

### F-01: Stored DOM XSS via three unvalidated `localStorage` fields

- **Severity:** Medium
- **File and line:** `index.html:2247-2254`, `index.html:2465`, `index.html:3376`, `index.html:3413`, `index.html:3542-3550` (and the generated mirror in `als-standalone.html`)
- **Why it is exploitable or risky:** `restoreSaved()` (`index.html:3542-3550`) explicitly enforces a trust boundary on records restored from `localStorage` ("nothing in it is trusted as markup", regression-tested in `tools/test.mjs:328-331`). Three fields are omitted from both `restoreSaved()` sanitisation and HTML escaping at render time:
  1. `state.log[i].seq` is interpolated raw into double-quoted HTML attributes (`data-earlier`, `data-void-note`, `data-void-entry`) inside `list.innerHTML` in `renderLog()` (`index.html:2465`).
  2. `state.pre[k]` is interpolated raw inside `recordTotals()` (`index.html:3413`) and written unescaped into `summaryContent.innerHTML` (`index.html:3376`).
  3. `state.stack.n` is interpolated raw into `guidanceContent.innerHTML` in `renderGuidance()` under `case 'STACKED'` (`index.html:2247-2254`).
  Because `localStorage` is shared across all pages on the same origin, if Resus Assist is hosted alongside other apps on `emevidence.org` or deployed as `als-standalone.html` on a shared NHS Trust SharePoint origin, any XSS or untrusted page on that origin can tamper with `resus-assist-session-v2` or `resus-assist-archive-v1` to inject persistent markup and inline script into Resus Assist (especially as `_headers:8` permits `'unsafe-inline'` scripts). Active records less than 30 minutes old are auto-restored on page load (`index.html:4495-4498`). All three DOM-injection sinks were verified offline in headless Chromium using harmless marker elements.
- **Suggested fix:**
  1. Escape all three values at the sink: wrap `e.seq` in `esc(e.seq)` at `index.html:2465`, wrap `totals` in `esc(totals)` at `index.html:3376`, and coerce `n` with `Number(...)` or `esc(...)` at `index.html:2247-2254`.
  2. Harden `restoreSaved()` (`index.html:3542-3550`) to coerce `state.pre` properties to non-negative integers, `state.stack` to `{ n: Math.max(1, Math.min(3, Math.floor(num(state.stack.n) || 1))) }` or `null`, and every `state.log` entry's `seq` and `t` to finite numbers.
  3. Extend the `localStorage` sanitisation test in `tools/test.mjs:328-331` to cover `log[i].seq`, `pre`, and `stack.n`.
- **Confidence:** High (verified in source and confirmed offline in Chromium).

### F-02: Identifier redaction leaves unredacted text in back-timed correction entries, and declined drafts persist in `localStorage`

- **Severity:** Medium
- **File and line:** `index.html:2417-2420`, `index.html:3954-3961`, `index.html:3995-4003`
- **Why it is exploitable or risky:** The app provides two explicit privacy controls against accidental entry of patient identifiers: a prompt before logging (`looksLikeIdentifier()` / `identifierCheck()`, `index.html:3932-3954`) and a redaction option (`Remove the text (identifier)`, `index.html:3991-3998`). Both can be defeated during normal clinical use:
  1. When a logged note is back-timed via `earlier…`, `backTime()` (`index.html:2417-2420`) creates a separate correction log entry (`e.corrSeq`) containing a verbatim copy of `e.message` (`Time corrected: "Note: ..." moved from ...`). If the clinician later selects `error` -> `Remove the text (identifier)` (`index.html:3995-3998`), `entry.message` is overwritten with `[text removed – identifier entered by mistake]`, but the linked `e.corrSeq` entry is never updated. The unredacted patient identifier remains in `localStorage`, the Event Log, the Resuscitation Record modal, printed output, and copied/shared plain text. Verified offline in Chromium.
  2. Both note inputs persist every keystroke into `state.noteDraft` in `localStorage` (`index.html:3961`). If the identifier warning fires and the clinician chooses `Change the note` to decline logging it (`index.html:3954`), the declined text remains stored in `localStorage` (and is carried into `resus-assist-archive-v1` on `New Patient`) unless manually cleared or overwritten. Verified offline in Chromium.
  3. Similarly, `handoverNotes` saves to `localStorage` on every keystroke (`index.html:4002`) and only checks `looksLikeIdentifier()` on `blur` with a transient 4-second toast (`index.html:4003`), while `looksLikeIdentifier()` (`index.html:3932-3943`) does not detect names without a title (such as `John Smith`), ISO dates (`YYYY-MM-DD`), written-month dates of birth (`12 Mar 1961`), or hospital MRN/unit numbers.
- **Suggested fix:**
  1. In the `v === 'redact'` branch (`index.html:3995-3998`), also locate `entry.corrSeq` (and any other correction entry referencing that note) and replace its text with a redacted message such as `Time corrected: "[text removed – identifier entered by mistake]" moved from ...`.
  2. Do not persist `state.noteDraft` to `localStorage` when `looksLikeIdentifier(inp.value)` is true, and clear `state.noteDraft` when the clinician declines logging or clicks `New Patient`.
  3. Keep `handoverNotes` warning visible persistently below the textarea (not only a 4-second toast on blur) whilst `looksLikeIdentifier(handoverNotes.value)` matches, and expand `looksLikeIdentifier()` to cover `YYYY-MM-DD` and written-month dates of birth.
- **Confidence:** High (verified in source and confirmed offline in Chromium).

### F-03: Unrestricted third-party framing (clickjacking) due to missing `frame-ancestors` directive

- **Severity:** Medium
- **File and line:** `_headers:3`, `_headers:8`
- **Why it is exploitable or risky:** `_headers:3` deliberately omits `frame-ancestors` so the app can be embedded in `emevidence.org`, and no `X-Frame-Options` header is sent. Per CSP Level 3, `default-src 'self'` does not act as a fallback for `frame-ancestors`. Consequently, any arbitrary external website can frame the hosted app in an `<iframe>`. For a high-stakes resuscitation prompting tool, unrestricted framing allows clickjacking or UI redressing (for example, overlaying misleading drug doses, shock energies, or hidden controls over the genuine interface).
- **Suggested fix:** Add an explicit allowlist to the `Content-Security-Policy` header in `_headers:8`:
  `frame-ancestors 'self' https://emevidence.org https://www.emevidence.org`
  (adding any specific authorised NHS Trust intranet origins if required, rather than leaving framing open to all origins).
- **Confidence:** High (verified directly in `_headers`).

### F-04: Cleartext `localStorage` retention of up to four clinical records on shared clinical devices with lazy expiry

- **Severity:** Medium
- **File and line:** `index.html:1444-1490`, `index.html:3288-3294`, `index.html:3574-3587`
- **Why it is exploitable or risky:** The app's CSS explicitly targets shared resus bay wall screens and trolley workstations (`index.html:230-232`). On such shared devices, every episode is written in cleartext to `localStorage` (`resus-assist-session-v2`), and clicking `New Patient` resets `savedAt: Date.now()` (`index.html:3574`) and retains up to three previous records in `resus-assist-archive-v1` ("Earlier records") for a further 12 hours, with no single-action "Clear all records" button. Even without an NHS number or patient name, a record can contain staff personal data (`teamLeader`, `index.html:3290`) plus location, exact arrest date/time, collapse time, paediatric age and weight, and clinical notes — sufficient to indirectly re-identify an emergency department patient under UK GDPR and NHS information governance rules. Additionally, expiry (`index.html:1458`, `1481`) is only enforced lazily when the page is next opened; if a browser profile is not reopened to this page, records remain on disk indefinitely despite the privacy wording ("removed after that", `index.html:3758`).
- **Suggested fix:**
  1. Add a prominent `Clear all saved records on this device` control on the start screen whenever any active or archived record exists.
  2. Preserve the original episode timestamp when archiving on `New Patient` rather than resetting `savedAt` to `Date.now()`, and consider a shorter default retention window (or an explicit "Shared device: do not archive after New Patient" toggle) for hospital workstations.
  3. Clarify in the About & privacy dialog (`index.html:3758`) and `README.md` that automatic removal runs when the app is next opened after 12 hours.
- **Confidence:** High (verified directly in source; impact is greatest on shared hospital PCs/tablets and lower on single-user personal devices).

### F-05: CSP allows `script-src 'unsafe-inline'` and standalone/Android bundles have no CSP meta policy

- **Severity:** Low
- **File and line:** `_headers:8`, `index.html:335`, `342`, `345`, `348`, `351`, `395`, `435`, `493`, `496`, `499`, `559`, `tools/build.mjs:65-75`
- **Why it is exploitable or risky:** On Netlify, `_headers:8` sets `script-src 'self' 'unsafe-inline'` because the application JavaScript (`index.html:559`) and ten `onclick`/`onerror` handler attributes (`index.html:335-499`) are inline. `'unsafe-inline'` disables CSP's primary XSS mitigation, allowing any DOM injection (such as F-01) to execute arbitrary inline scripts. Furthermore, `als-standalone.html` (used on SharePoint or local machines) and the Android WebView bundle (`assets/site/index.html`) do not receive Netlify `_headers` and have no `<meta http-equiv="Content-Security-Policy">` tag, leaving them with no CSP restrictions on outbound connections or script sources.
- **Suggested fix:**
  1. Move the main `<script>` block from `index.html` into an external `app.js` file (keeping `tools/build.mjs` inlining it only for `als-standalone.html`) and replace the ten inline `onclick`/`onerror` attributes with `addEventListener` bindings.
  2. Remove `'unsafe-inline'` from `script-src` in `_headers:8` so it becomes `script-src 'self'`.
  3. Add a restrictive `<meta http-equiv="Content-Security-Policy">` inside `als-standalone.html` (and Android assets) with `default-src 'none'; connect-src 'none'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'` (plus `script-src 'self'` on Android and `'unsafe-inline'` or a SHA-256 script hash for `als-standalone.html`) so no script can exfiltrate data over the network.
- **Confidence:** High (verified directly in `_headers`, `index.html`, and `tools/build.mjs`).

### F-06: Missing `Strict-Transport-Security` (HSTS) header in Netlify `_headers`

- **Severity:** Low
- **File and line:** `_headers:4-8`
- **Why it is exploitable or risky:** `_headers` configures `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`, but omits `Strict-Transport-Security`. If HSTS is not injected separately by Netlify's platform settings or DNS/CDN proxy, an initial plain `http://` request on an untrusted or hospital guest Wi-Fi network can be intercepted or downgraded before redirect to HTTPS, potentially allowing tampering with clinical prompts or doses in transit.
- **Suggested fix:** Add `Strict-Transport-Security: max-age=31536000; includeSubDomains` under `/*` in `_headers` (confirming first that all subdomains on the deployment domain support HTTPS before adding `includeSubDomains`).
- **Confidence:** Medium (absence from `_headers` is verified with high certainty; live Netlify platform headers were not probed per session rules).

### F-07: External links omit `noreferrer`, risking SharePoint or intranet URL leakage from `als-standalone.html`

- **Severity:** Low
- **File and line:** `index.html:399`, `index.html:2330`, `index.html:3759`, `index.html:4318` (mirrored in `als-standalone.html`)
- **Why it is exploitable or risky:** External links to RCUK PDFs (`resus.org.uk`), the ERC paper (`doi.org`), and `emevidence.org/privacy.html` use `target="_blank" rel="noopener"` without `noreferrer`, and `index.html` has no `<meta name="referrer" content="no-referrer">`. On Netlify, `_headers:6` sets `Referrer-Policy: no-referrer`, so no referrer is sent. However, `als-standalone.html` is intended to be hosted inside NHS Trust SharePoint or hospital intranets (`README.md:6`), where `_headers` is not applied; clicking a guideline link there can disclose the Trust's SharePoint host or internal document path in the HTTP `Referer` header to third-party servers.
- **Suggested fix:** Add `<meta name="referrer" content="no-referrer">` to `<head>` in `index.html` and change `rel="noopener"` to `rel="noopener noreferrer"` on all external `target="_blank"` links (`index.html:399`, `2330`, `3759`, `4318`), then rebuild `als-standalone.html`.
- **Confidence:** High (verified directly in `index.html` and `als-standalone.html`).

### F-08: Android WebView `shouldOverrideUrlLoading` forwards arbitrary URL schemes to `ACTION_VIEW`

- **Severity:** Low
- **File and line:** `android/app/src/main/java/org/emevidence/resusassist/MainActivity.kt:218-227`
- **Why it is exploitable or risky:** `shouldOverrideUrlLoading` permits internal WebView loads whenever `request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN` without verifying `request.url.scheme == "https"` and the `/assets/site/` path prefix. For all other URLs, it unconditionally invokes `startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))` without restricting the scheme. While all links currently in `index.html` are `https://`, any future link error or WebView DOM injection could launch arbitrary local URI schemes (`tel:`, `sms:`, `content:`, `file:`, or third-party app deep links). Notably, `AndroidManifest.xml:31` already declares queries only for `https`.
- **Suggested fix:** Restrict internal navigation to `request.url.scheme == "https" && request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN && (request.url.path?.startsWith("/assets/site/") == true)`, and only call `startActivity(Intent.ACTION_VIEW, ...)` when `request.url.scheme == "https"`; return `true` (blocking navigation) for any other scheme.
- **Confidence:** High (verified directly in `MainActivity.kt` and `AndroidManifest.xml`).

## Checked Areas with No Vulnerabilities Found

- **Firebase / Firestore / Realtime Database / Storage security rules:** Not applicable — no Firebase SDKs, configuration, or rules files exist anywhere in the repository or git history. Confidence: High.
- **Authentication and role checks in the browser:** Not applicable — the application has no user accounts, login mechanism, tokens, or role-based access control. Confidence: High.
- **Netlify Functions and input validation:** Not applicable — no Netlify Functions (`netlify/functions/`, `netlify.toml`, or server-side endpoints) exist in the repository or git history. (`sw.js:102` merely bypasses caching for `/(.netlify|api|__)/` paths.) Confidence: High.
- **Secrets or keys committed to the repository:** Checked the working tree and full git commit history. No API keys, tokens, passwords, private keys, `.env` files, or Android signing keystores (`.jks`/`.keystore`) are committed. Android signing reads exclusively from GitHub Actions environment secrets (`android/app/build.gradle.kts:24-32`, `.github/workflows/android.yml:26-39`), and `android/.gitignore:5-6` excludes keystores. Only the public organisational contact email (`hello@emevidence.org`) appears in source files. Note as a minor metadata observation: two historical git commits carry a personal email domain in their git author metadata (not reproduced here). Confidence: High.
- **Cross-site scripting via direct user-entered text:** Checked all interactive form inputs (log notes, handover notes, summary detail fields, age/weight/temperature, pre-arrival counts). Every directly entered free-text value is escaped via `esc()` (`index.html:577`) or written via `textContent`, and numeric fields are strictly parsed by `numIn()` (`index.html:3192`) or `parseInt()`. No direct XSS through normal UI input was found. Confidence: High.
- **Personal data sent to third parties:** Checked `index.html`, `als-standalone.html`, `vendor/inter.css`, `vendor/tailwind.css`, `vendor/icons.js`, `sw.js`, and `android/`. Fonts are base64-inlined WOFF2 data URIs, Tailwind CSS and Lucide icons are bundled locally, and there are zero `fetch()`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, analytics, or CDN calls. Speech synthesis (`voice.say` and `ResusAndroid.speak`) speaks only hardcoded English countdown phrases and never user-entered text. In Android, `AndroidManifest.xml` declares no `INTERNET` permission, `allowBackup="false"`, and `data_extraction_rules.xml` blocks both cloud backup and device-to-device transfer. Data leaves the device only when the user explicitly clicks Copy, Share, Print, or an external guideline link. Confidence: High.
- **Android WebView JavaScript bridge (`ResusAndroid`):** Checked `MainActivity.kt:94-109`, `156-206`, and `android/app/src/web/android-bridge.js`. `allowFileAccess` and `allowContentAccess` are disabled, WebView debugging is not enabled, `speak()` coerces speech rate to `0.5f..2f` and truncates text to `TextToSpeech.getMaxSpeechInputLength()`, and `share()` truncates text to 100,000 characters. Confidence: High.

## Existing Tests Run

- **Playwright browser test suite (`npm test` / `tools/test.mjs`):** Executed offline using the locally installed Playwright Chromium (`NODE_PATH=/opt/node-tools/node_modules npm test`). All checks on `index.html` up to `tools/test.mjs:832` (including the existing `localStorage` XSS sanitisation test at lines 328-331 and HTML-escaping test at line 811) passed. The run stopped at `tools/test.mjs:833-834` with one failure (`a tap in the first 0.6 s after the screen changes by itself is ignored`) followed by a `TimeoutError` waiting for `#rhythm-vf-btn`, caused by fake-clock advancement exceeding the 600 ms tap-guard window in that test. Because the script exited on that uncaught timeout, the remainder of `tools/test.mjs` for `index.html` (lines 835-1673) and the second pass against `als-standalone.html` did not complete in this run.
- **Security rules tests:** None exist (no Firebase/Firestore/RTDB/Storage backend).

## Areas Not Checked

- **Live production deployment and hosting configuration:** Live Netlify headers, TLS/HSTS settings, custom domain DNS, and how `emevidence.org` embeds Resus Assist in an `<iframe>` were not probed (excluded by review scope).
- **Android APK/AAB build and dynamic Android device testing:** Gradle/Android SDK build (`./gradlew`) and runtime inspection of the compiled APK/AAB (including merged manifest verification of third-party AndroidX dependencies) were not executed.
- **Third-party dependency CVE audit (`npm audit` / Gradle dependency verification):** No live vulnerability database queries were run against `package-lock.json` (`lucide@1.48.0`, `tailwindcss@3.4.19`, build-time dev dependencies only) or AndroidX libraries (`core-ktx:1.16.0`, `activity-ktx:1.10.1`, `webkit:1.14.0`).
- **Clinical guideline accuracy and UK MHRA SaMD regulatory classification:** Clinical wording, dosing logic, and medical-device regulatory compliance were outside this security and privacy review.
- **Remaining Playwright browser tests after `tools/test.mjs:834` and `als-standalone.html` pass:** Did not finish due to the clock-timing failure at `tools/test.mjs:833-834`.
- **Service Worker (`sw.js`) live browser registration and offline cache lifecycle:** Reviewed statically only (`sw.js` and `sw-register.js`); not exercised over an HTTPS/localhost server.
