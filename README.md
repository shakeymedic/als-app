# Resuscitation Assist (RCUK ALS / PLS / NLS)

Static web app to prompt and record in-hospital resuscitation.

- `index.html` – the app (source of truth). Loads its CSS/icons from `vendor/` – no CDNs, works offline.
- `als-standalone.html` – generated single-file version (everything inlined), e.g. for SharePoint. **Do not edit by hand.**

## Making changes

```sh
npm install
npm run build   # compiles Tailwind, bundles icons, regenerates als-standalone.html
npm test        # browser tests of the arrest flows, run offline against both files (needs Playwright)
```

Always run `npm run build` after editing `index.html` and commit the regenerated `vendor/` files and `als-standalone.html`.

## Data on the device

The current record is autosaved to the browser's local storage (so a reload or closed tab does not lose it) until
**New Patient**; the last three closed records are then kept under "Earlier records". Saved records expire after 12 hours
(an expired record is removed when the app is next opened). No patient identifiers are requested by the app.

## Countdown to each rhythm / pulse check

15 s before the end of each 2-minute cycle the screen gets an amber frame and a spoken "Rhythm and pulse check in
15 seconds" prompt; in the last 10 s the whole screen flashes red once a second with a beep each second and a spoken
10, 5, 4, 3, 2, 1, then "Pause compressions. Check rhythm now." (NLS: a 5 s countdown to each heart-rate check.)
Speech uses the browser's built-in voices, so it works offline. Browsers only allow sound after someone has tapped the
page, so if a record is restored after a reload the timer card shows **Tap here to turn sound on**. The
**Countdown sound** button turns the sound off (the flash stays) and is remembered on the device.

## Special circumstance pathways

Each special circumstance is one entry in the `specialCircumstances` table in `index.html`: its actions (ticked and
time-stamped in the record), what it changes in the standard algorithm, its paediatric wording and its sources. Choose
a pathway on the start screen, from the **Special circumstance** tab at any time, or when the app offers one after a
reversible cause is ticked as likely. More than one can run together. A pathway never starts by itself.

Every line is listed beside the guideline sentence it comes from in
[docs/special-circumstances-sources.md](docs/special-circumstances-sources.md). Change the table and that file together.
Resuscitation Council UK 2025 takes precedence; where the European Resuscitation Council 2025 paper says something
different or extra, the app says so and names it. No pathway is shown in newborn mode, and the eight adult-only
pathways are not offered in paediatric mode (see the sources file for the two that RCUK does cover in children).

## Android app

`android/` builds the Play Store app, which bundles `index.html` and its files so it works offline from the first
launch, with spoken prompts and printing through Android. See [android/README.md](android/README.md).
