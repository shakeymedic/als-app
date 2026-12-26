# EM Evidence | Resuscitation Assist 1.13

| ID | Finding | Severity | Confidence | Evidence |
| --- | --- | --- | --- | --- |
| 01 | Undo can bring forward the newborn adrenaline prompt | High | High | Chromium |
| 02 | Re-arrest triggers a definite spoken prompt where the screen says to consider a dose | High | High | Chromium, speech calls captured |
| 03 | The minus button can subtract doses given before arrival | High | High | Chromium |
| 04 | A second tab can overwrite a recorded dose | High | High | Chromium, two tabs |
| 05 | Opening an earlier record can delete its only saved copy | High | High | Chromium, simulated quota failure |
| 06 | Blocked storage silently disables recovery | High | High | Chromium, simulated storage failure |
| 07 | An open dialogue can block the next rhythm check on a phone | High | High | Chromium, 360 × 640 |
| 08 | A cancelled shock's energy can be recorded against a later shock | Medium | High | Chromium |
| 09 | Correcting a dose time can leave the interval warning missing or wrong | Medium | High | Chromium and code |
| 10 | The paediatric phone strip still shows the starting energy at shock five | Medium | High | Chromium, 360 × 640 |
| 11 | Dialogue buttons can fall outside a small phone's screen | Medium | High | Chromium, touch emulation |
| 12 | Failed or cancelled exports can suppress the unsaved-copy warning | Medium | High | Chromium and Android code |
| 13 | The web app can install without a working offline copy | Medium | High | Simulated service worker |
| 14 | A server error bypasses a usable offline copy | Medium | High | Simulated service worker |
| 15 | Android can drop speech while also suppressing the fallback beep | Medium | Medium | Code trace |
| 16 | A restored note can be added twice from the two note boxes | Low | High | Chromium, touch emulation |

## Scope and evidence

Reviewed on 26 December 2026 at revision `074ecba`. The table lists **7 high, 8 medium and 1 low** functional findings. Prioritise the incorrect drug prompts and record loss. The comparisons below are against the app's own behaviour and stated intent, not independent clinical recommendations or a security assessment.

The main inline application script was identical in `index.html` and `als-standalone.html`. Line references use the editable source. The Android activity cited below is `android/app/src/main/java/org/emevidence/resusassist/MainActivity.kt`. The Android build bundles the web page but removes service-worker registration (`android/app/build.gradle.kts:59-74`), so findings 13 and 14 concern the installed website, not the APK.

For the additional checks I used synthetic records, local files, offline Chromium contexts, a controlled clock and selected programme-driven button presses. Storage failures were deliberately simulated, not observed on a real phone. The service-worker checks ran the repository's `sw.js` with in-memory cache and network substitutes. No live service, patient data or external clinical content was used.

**Existing tests (high confidence):** `npm test` used the available Playwright installation without installing dependencies. It completed `index.html` and reached `tools/test.mjs:1387` on `als-standalone.html` without reporting any failed assertions. The run then exited with a five-second timeout waiting to click “1 min” in the ROSC time correction dialogue. I reran the standalone cases from line 1381 to the end in a fresh browser using the original setup and assertions: **81 passed, 0 failed**. This covers the interrupted case and the remainder, not a clean full-suite pass. The cause of the timeout is unconfirmed, so it is not counted as an app defect.

## High severity

### 01. Undo can bring forward the newborn adrenaline prompt

**High severity · High confidence.** `index.html:1589-1594, 1747-1749, 2884, 2909-2931, 3022-3026, 3677-3689`.

Start newborn resuscitation, record inflation breaths, choose HR ≥ 60 and let ventilation run for 30 seconds. Choose HR < 60, immediately undo it and select HR < 60 again. I saw one non-voided compression cycle, but `neoCprCycles` was 2 and the timer read **ADRENALINE DUE**. Without Undo, the first compression cycle does not produce this prompt. Undo restores the general cycle count and phase but not the counter that controls the drug prompt.

**Suggested fix:** Include `neoCprCycles` in the undo snapshot. Test both correcting a compression selection and undoing ventilation after a completed compression cycle, since ventilation resets the same counter.

### 02. Re-arrest gives inconsistent adrenaline instructions

**High severity · High confidence.** `index.html:1604-1609, 1758, 2664-2675, 2724-2734, 3053-3061`.

Start adult PEA, record adrenaline, record ROSC, wait 4 minutes 5 seconds and press Re-arrest. Before another rhythm was selected, the timer said “ADRENALINE DUE” and the app requested speech saying “Adrenaline due.” After selecting PEA the guidance said “Consider adrenaline” because the dose preceded ROSC. The app explicitly delegates this case to the team, but only the guidance honours the distinction.

**Suggested fix:** Derive guidance, timer and speech from one prompt status that distinguishes “consider” from “due”. Test a pre-ROSC dose both before and after the next rhythm is entered.

### 03. The minus button can subtract pre-arrival doses

**High severity · High confidence.** `index.html:45-49, 1521-1527, 1574-1578, 1921-1923, 2869-2874, 3412-3413, 3875-3887`.

On a desktop with a mouse, choose Already in arrest, enter two pre-arrival adrenaline doses, continue, select PEA and press the minus on adrenaline without giving a local dose. The total became 1, the log still said 2 before arrival, and the totals formatter returned “Adrenaline ×1 (2 before arrival)”. The handler decrements before checking whether a local dose exists to void. Taking the count to zero also removes the pre-arrival timing basis.

**Suggested fix:** Only offer the minus when a non-voided local entry exists and use the same correction routine as the Event Log. Provide a separate correction for handover quantities that updates the baseline, totals and audit trail together.

### 04. A second tab can overwrite a recorded dose

**High severity · High confidence.** `index.html:568, 1440-1448, 1493-1497, 3520-3562, 4476-4481, 4495-4499`.

Start PEA in tab A and open the same app in tab B so it restores that episode. Record adrenaline in A, then add a note in B. The stored count changed from 1 to 0 and the note remained. Each tab writes its entire local snapshot to one shared key without checking whether another tab has saved newer events. Reloading now restores the version missing the dose.

**Suggested fix:** Give each record a stable identity and revision. Allow one active writer, warn other tabs that they are read-only and require an explicit handover that reloads the latest revision. Check for conflicts before writing or clearing the session.

### 05. Opening an earlier record can delete its only saved copy

**High severity · High confidence.** `index.html:1440-1449, 1486-1489, 2787-2789, 3573-3587, 3727-3735`.

Close a record into Earlier records. With the archive still readable, make writes to the current session fail for lack of space and reopen the record. The app reported a failed save but still removed the archive entry. I observed no current record and zero archive entries after reload. The reverse move also ignores failures: starting over a pending record discards the result of `archiveRecord`, and New Patient clears the in-memory record even when archiving fails.

**Suggested fix:** Return an explicit success result from each write. Preserve the source until the destination is confirmed and retain a recoverable copy on failure. Test both transfers with a full store and with a previously saved record already present.

### 06. Blocked storage silently disables recovery

**High severity · High confidence.** `index.html:561-568, 1440-1449, 3608-3614, 4483-4486`.

Block writes before loading the page, start an adult episode and select PEA. The initial storage probe falls back to a plain object whose writes succeed, so `saveFailed` stayed false and no storage warning appeared. A reload recovered neither a current nor a pending record. The ordinary leave-page prompt does not tell the user that the session exists only in memory.

**Suggested fix:** Track persistent storage availability separately from the in-memory fallback. Show a persistent “not saved on this device” notice for non-practice records, offer copying or printing, and do not promise 12-hour recovery while persistence is unavailable.

### 07. A dialogue can block the next rhythm check on a phone

**High severity · High confidence.** `index.html:115-118, 1331-1335, 2544-2556, 2741-2765, 4134-4137`.

At 360 × 640, start paediatric CPR with a weight, tap the dose strip and leave the WETFLAG dialogue open across the cycle boundary. The app moved to `ASSESS_RHYTHM`, but the dialogue stayed open, the main controls remained inert and the check banner had `display: none`. The cycle handler closes the record and the drugs sheet, not this dialogue. The operator has to dismiss it to use the rhythm controls.

**Suggested fix:** At a timed check, dismiss or suspend informational dialogues and restore access to the rhythm buttons. For decisions that cannot be dismissed safely, show an accessible check prompt above the dialogue with a way back that does not confirm the pending action.

## Medium severity

### 08. A cancelled shock's energy can be recorded against a later shock

**Medium severity · High confidence.** `index.html:2215-2218, 2941-2955, 2993-3001, 3655-3663`.

Select adult VF, select 200 J, then choose Not shocked and select PEA. At the next check choose VF and record a shock without choosing an energy. The log read “Shock 1 delivered (200 J)”. The old choice survives leaving the shock screen without delivering the shock.

**Suggested fix:** Bind the energy selection to one pending shock. Clear it on cancellation, a new rhythm assessment or withholding a shock, and test the path through a non-shockable cycle.

### 09. Correcting a dose time can leave the interval warning missing or wrong

**Medium severity · High confidence.** `index.html:2406-2437, 2441-2449, 3838-3840, 3851`.

Record two adult adrenaline doses four minutes apart. In the Event Log move the second two minutes earlier. The corrected gap was 120 seconds, with zero warning entries, although recording that interval directly triggers a warning. The recheck skips doses without an existing warning and reuses the original wording rather than recalculating the displayed interval.

**Suggested fix:** Recalculate affected neighbouring intervals in event-time order after a correction or void. Add a missing warning, update the gap or withdraw an obsolete warning while preserving the correction history and the applicable interval at the time.

### 10. The paediatric phone strip still shows the starting energy at shock five

**Medium severity · High confidence.** `index.html:1054-1057, 1084-1087, 1140, 2220-2223, 4077-4080`.

At 360 × 640, enter 20 kg, use Already in arrest with four shocks and select VF. The strip read “20 kg · shock 80 J” while the main panel said to escalate stepwise up to 160 J and labelled 80 J as the first shock. The strip always displays the initial calculation without labelling it as such. The problem is the conflicting presentation, not that the upper limit should automatically be given.

**Suggested fix:** Use the same shock-stage logic in both places. From shock five, label the initial value explicitly or replace it with a short escalation prompt pointing to the full guidance.

### 11. Dialogue buttons can fall outside a small phone's screen

**Medium severity · High confidence.** `index.html:359-365, 1353-1358, 1363-1379, 1427-1433, 3753-3764`.

On a 320 × 568 touch viewport, open About from the footer during an episode. Close occupied vertical pixels 678 to 726 and remained there after requesting a scroll into view. At 360 × 640 it started at pixel 654. The fixed, centred dialogue has no height limit or internal scrolling. With automatic copy blocked at 568 × 320, almost all of Done was below the screen; the Android Back handler returned true but left this dialogue open because Done is not a cancellation value.

**Suggested fix:** Constrain the panel to the available viewport height, give the body its own vertical scrolling and keep actions visible. Let Back dismiss informational dialogues, including manual copy, without reporting success.

### 12. An export attempt can suppress the missing-copy warning

**Medium severity · High confidence.** `index.html:1398-1434, 3466-3494, 3610-3613, 3716-3719`; `MainActivity.kt:184-194, 199-204`.

Block both automatic clipboard methods and select Copy. While the manual-copy box was still open, before any manual copy, `state.exported` was already true. Printing sets the flag before the print UI opens, and Android sharing sets it when the request is handed to the bridge, not when the user completes it. These paths can remove the warning on closing a finished record or deleting a previous one even if no copy exists.

**Suggested fix:** Mark automatic copy only after success. Distinguish attempted from confirmed exports; where completion cannot be observed, retain a neutral reminder to check that the record has been saved.

### 13. The web app can install without a working offline copy

**Medium severity · High confidence.** `sw.js:6-37, 63-76`; `sw-register.js:3-6`.

In a simulated installation, I rejected the cache additions for both the root page and `index.html` but allowed the remaining assets. The worker still called `skipWaiting`, activation deleted the previous cache, and the next offline navigation failed. Each precache failure is swallowed, including failures for essential files. Activation also deletes unrelated cache names on the same origin.

**Suggested fix:** Require a complete usable application shell before activating a new version. Keep the previous cache if installation fails, tolerate failures only for optional assets, and restrict clean-up to this app's versioned caches.

### 14. A server error bypasses a usable offline copy

**Medium severity · High confidence.** `sw.js:44-49, 63-77`.

With a cached home page available, I returned a simulated HTTP 503 immediately from the network. The worker returned the 503 rather than the cached page. It falls back for rejected requests and slow responses, but a fast server error resolves the request and cancels the fallback timer.

**Suggested fix:** For app-shell navigation and essential static assets, try a known-good cached response on transient 5xx errors. Return the original error if no suitable cached response exists. Test separately from a completely disconnected network.

### 15. Android can drop speech while suppressing the fallback beep

**Medium severity · Medium confidence.** `MainActivity.kt:135-140, 159-165`; `android/app/src/web/android-bridge.js:15-22`; `index.html:2583-2588, 2600-2612`.

If a spoken countdown number falls before text-to-speech has initialised, the native method returns true without queuing speech. The bridge treats true as success. Meanwhile the page suppresses the beep for spoken numbers if speech appears available and no failure is recorded. That number can therefore be silent. The branch is explicit, but I did not measure how often initialisation takes that long on a phone.

**Suggested fix:** Report a distinct “not ready” status and keep beeps enabled until the engine is ready. Do not replay stale countdown numbers. Test with delayed initialisation and a restored cycle close to its check.

## Low severity

### 16. A restored note can be added twice from the two note boxes

**Low severity · High confidence.** `index.html:509-516, 537-544, 3552-3554, 3949-3965`.

On a phone, type a note without adding it, reload, then submit the restored draft in the Event Log. The other note box still contained the same text. Submitting it produced two identical timed entries. Restore populates both inputs but submission clears only the originating one.

**Suggested fix:** Bind both controls to one draft and synchronise them on input, restore and successful submission. Verify that submitting either box clears the other without discarding newly edited text.

## Areas not checked

- Security vulnerability discovery, access-control bypasses, XSS, injection and privacy-leak testing. This report is not security clearance.
- Firebase, Firestore or Realtime Database rules, sign-in and payment flows. I found no implementation of those features or rule files in this checkout; no external configuration was inspected.
- Physical Android devices, APK builds, native print or share completion, real speech engines, memory pressure and actual WebView process recovery.
- Production hosting, live network behaviour, installed-PWA upgrades on a device, other browser engines and assistive technologies.
- Independent guideline, dosing or clinical validation, and exhaustive combinations of special circumstances.
