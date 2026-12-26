# EM Evidence | Resuscitation Assist 1.13: fixes from the review reports

Date: 26 December 2026. Starting revision: `d3616c2`. Nothing has been committed, pushed or deployed.

This covers every finding in `perplexity-review-astra.md` (01 to 16) and `perplexity-security-neon.md` (F-01 to F-08).
Each was checked in the code first. None was found to be false.

- **Fixed:** all 16 functional findings, and F-01, F-02, F-03, F-07 and F-08.
- **Partly fixed, the rest needs an owner decision:** 03 (its second suggestion), F-04 and F-05.
- **Needs an owner decision, not changed:** F-06.
- **Not real:** none.

No dose, threshold, interval, energy or guideline wording was changed. Two prompts now use different words (02 and 10):
please read those first.

There are no database security rules in this repository, so there are none to publish.

## Findings

"Test" is the label of the checks in `tools/test-review-fixes.mjs`. "Confidence" is how sure I am that the finding was real and that the fix works.

| ID | Severity | Result | What changed | Files | Test | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | High | Fixed | Undo now also puts back the count of newborn compression cycles that controls the adrenaline prompt. | `index.html` | 01 | High |
| 02 | High | Fixed, wording to confirm | After a re-arrest, when the last dose was before ROSC, the timer says "CONSIDER ADRENALINE" and speech says "Consider adrenaline.", as the guidance already did. When the prompt appears is unchanged. | `index.html` | 02 | High |
| 03 | High | Fixed; correcting handover counts needs an owner decision | The minus appears only when a dose logged in this record can be marked as an error, and it uses the same correction as the Event Log. Doses given before arrival can no longer be subtracted. | `index.html` | 03 | High |
| 04 | High | Fixed, behaviour to confirm | Each save carries an id. A tab whose copy is out of date stops saving, prompting and sounding, and offers "Continue this record here", which loads the latest record first. If the other tab holds a different patient, that record moves to Earlier records. | `index.html` | 04 | High |
| 05 | High | Fixed | A record is removed from one place only after it is stored in the other. An arrest always starts, but never writes over a record that could not be moved. New Patient asks before clearing a record whose only copy is on the screen. | `index.html` | 05 | High |
| 06 | High | Fixed | A lasting notice, "Not saved on this device: tap to copy or print the record", shows when storage is blocked or full. The 12-hour promise is not made in that state. | `index.html` | 06 | High |
| 07 | High | Fixed | When a timed check falls due, an information dialog closes. A dialog that asks for a decision stays open with a red button back to the check, which confirms nothing. | `index.html` | 07 | High |
| 08 | Medium | Fixed | The chosen energy is cleared by "Not shocked", by a new rhythm choice and by withholding a shock. | `index.html` | 08 | High |
| 09 | Medium | Fixed | After a correction, each adrenaline interval is worked out again in time order: a missing warning is added, a changed one is updated, and one that no longer applies is withdrawn. New doses store the interval that applied when they were given; doses in older records use the current one. | `index.html` | 09 | High |
| 10 | Medium | Fixed, wording to confirm | From the 5th shock the phone strip labels the starting energy "1st shock 80 J" (example for 20 kg). The number is unchanged. | `index.html` | 10 | High |
| 11 | Medium | Fixed | Dialogs fit the screen, their text scrolls and their buttons stay visible. Android Back and Escape close information dialogs, including manual copy. | `index.html` | 11 | High in the browser; not tried on a phone |
| 12 | Medium | Fixed | Only a confirmed copy or share counts as a copy. Printing, Android sharing and manual copying give a neutral reminder to check that they were completed. | `index.html` | 12 | High |
| 13 | Medium | Fixed | A new version installs only when the page, styles and icons script are all stored. Clean-up removes only this app's old caches. The cache name is now `als-app-v6`. | `sw.js` | 13 | High in simulation; not tried as a real upgrade |
| 14 | Medium | Fixed | On a server error (5xx) the stored copy is used if there is one; otherwise the error is passed on. | `sw.js` | 14 | High in simulation |
| 15 | Medium | Fixed in code, Android build not checked | The Android app reports whether its speech engine has started. Until then the countdown keeps its beeps. | `MainActivity.kt`, `index.html` | 15 | Medium: the page side is tested, the Kotlin is not compiled |
| 16 | Low | Fixed | The two note boxes hold one draft, and adding the note clears both. | `index.html` | 16 | High |
| F-01 | Medium | Fixed | Log entry numbers, pre-arrival counts and the stacked-shock count are forced to numbers on restore and escaped when shown. | `index.html` | F-01 | High |
| F-02 | Medium | Fixed; wider detection needs an owner decision | Removing a note's text also removes it from the time-correction line. A draft that looks like an identifier is not stored. The handover notes warning stays until the text is changed. Year-first and written-month dates are now recognised. | `index.html` | F-02 | High |
| F-03 | Medium | Fixed, sites to confirm before deploying | Only this site, `emevidence.org` and `www.emevidence.org` may frame the app. | `_headers` | F-03 | High that the rule was missing; medium that the list is complete |
| F-04 | Medium | Partly fixed; the rest needs an owner decision | The app and README now say that expired records are removed when the app is next opened. Retention itself is unchanged. | `index.html`, `README.md` | F-04 | High |
| F-05 | Low | Partly fixed; the rest needs an owner decision | The standalone file now carries a policy that blocks all network requests. Inline scripts are still allowed. | `tools/build.mjs`, `als-standalone.html` | F-05 | High; not tried inside SharePoint |
| F-06 | Low | Needs an owner decision | The header is missing from `_headers`. Not added: browsers remember it for as long as it says, so it is hard to undo. | None | None | High that it is missing; the live site was not checked |
| F-07 | Low | Fixed | Outside links send no referrer, from any copy of the app. | `index.html` | F-07 | High |
| F-08 | Low | Fixed in code, Android build not checked | Only the bundled pages open inside the app, only `https` links open outside it, and anything else is ignored. | `MainActivity.kt` | F-08 (reads the source only) | Medium: not compiled |

`als-standalone.html` was regenerated by `npm run build`, so every `index.html` change is in it too. `MainActivity.kt` is
`android/app/src/main/java/org/emevidence/resusassist/MainActivity.kt`. `package.json` now runs the new test file as part of `npm test`.

## For the owner to decide

1. **Wording after a re-arrest (02).** Confirm "CONSIDER ADRENALINE" on the timer and "Consider adrenaline." in speech. They follow the guidance line already in the app, but they are clinical prompts.
2. **Phone strip from the 5th shock (10).** Confirm "1st shock 80 J" is the label you want, rather than a prompt to escalate.
3. **Correcting handover counts (03).** A wrong number of doses before arrival can no longer be changed with the minus, and there is no other control for it. Until one is designed, the options are a note in the log or starting the record again.
4. **Two tabs (04).** Opening the app in a second tab now takes the record over and stops the first tab. Confirm that suits the way it is used on shared screens.
5. **Who may frame the app (F-03).** Any other site that shows the app inside a page, such as a Trust intranet, must be added to `_headers` before deploying or it will show a blank frame.
6. **Records on shared devices (F-04).** Decide on a "Clear all saved records" button, a shorter time than 12 hours, counting the 12 hours from the last use rather than from New Patient, and a "do not keep" setting for shared computers.
7. **Privacy wording (F-04).** The online privacy notice, `android/play-listing.md` and `android/README.md` may need the same "removed when the app is next opened" wording. They were not changed.
8. **Identifier detection (F-02).** Names without a title and local hospital numbers are still not recognised. Hospital number formats differ between Trusts, and matching bare names would also flag ordinary clinical text.
9. **Strict script policy (F-05).** Removing `'unsafe-inline'` means moving the whole script and the inline button handlers into separate files. The Android copy also has no policy of its own. Both are larger changes that need testing on a device.
10. **HTTPS-only header (F-06).** Decide on `Strict-Transport-Security: max-age=31536000`. Add `includeSubDomains` only if every subdomain works over HTTPS. [Netlify's changelog](https://www.netlify.com/changelog/tag/security/) says custom domains should send this header themselves, and that `*.netlify.app` addresses are already covered.
11. **Release.** The version is still 1.13. The Android app needs its own build and release for 15 and F-08.
12. **Automatic tests.** `.github/workflows/tests.yml` does not run when only `sw.js`, `_headers` or `android/` change. Adding those paths would make the new checks run for them.

## Tests and build

| Check | Result |
| --- | --- |
| Build (`npm run build`) | Passed. Building again gives identical files. |
| New tests (`tools/test-review-fixes.mjs`), final code | **153 passed, 0 failed** |
| The same new tests on the original code | 36 passed, 115 failed. Every fixed or partly fixed finding has at least one check that fails there. |
| Existing tests, `index.html` | **527 passed, 0 failed**, run in sections (see below) |
| Existing tests, `als-standalone.html` | **527 passed, 0 failed**, run in sections |
| One uninterrupted `npm test` | **Not achieved on this machine** |

**Why there is no uninterrupted `npm test`.** Other work kept this 4-core machine heavily overloaded (load 20 to 180). The existing
suite uses 5-second limits and real time, and stops at the first one it misses. It stopped at a different place each time, and
also stopped on the original code. The last plain attempt reached line 1238 of `tools/test.mjs` with no failed check before it.

So the existing tests were run from a temporary copy outside the repository: the same checks, longer waits, and each of the 29
sections repeated from its start if it stopped or failed. All 58 section runs passed first time except one: "ROSC logged late" on `index.html`
failed once because two times differed by 2 milliseconds, then passed. That check compares two separate clock readings, so it can
fail on a slow machine; the app code it covers was not changed. The new tests were also run with longer waits.

**Before merging:** let the GitHub "Tests" workflow, or a quiet machine, complete one plain `npm test`.

## Not checked

- The Android app was not compiled or run: there is no Android SDK on this machine. The two Kotlin changes are small, but build them before release.
- No real phone, speech engine, print, share sheet, SharePoint page or installed-app upgrade was tried.
- The live site and its headers were not contacted.
