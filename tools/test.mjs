// Browser tests for the resuscitation flows. Runs against index.html and als-standalone.html
// with all network access blocked (to prove the app works offline).
//
//   npm test            (requires Playwright: `npm i -g playwright` or a local install)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['index.html', 'als-standalone.html'];
let failures = 0, passes = 0;
const check = (cond, name, detail = '') => {
  if (cond) { passes++; }
  else { failures++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await playwright.chromium.launch();

for (const file of FILES) {
  console.log(`\n${file}`);
  const url = 'file://' + path.join(root, file);

  const open = [];
  const fresh = async ({ width = 1280, height = 900, keepStorageFrom = null } = {}) => {
    const ctx = keepStorageFrom || await browser.newContext({ viewport: { width, height } });

    await ctx.route(/^https?:/, r => r.abort()); // offline
    const p = await ctx.newPage(); p.setDefaultTimeout(5000);
    p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) p.errs.push(m.text()); });
    // Pages from earlier tests stay open with their clocks running, and an unanswered rhythm check repeats its tone.
    // Dozens of them beeping at once overload the audio device, so pages that are well behind have their beeps silenced.
    open.push(p);
    while (open.length > 8) await open.shift().evaluate(() => { audio.beep = () => {}; }).catch(() => {});
    await p.clock.install();
    await p.goto(url);
    await p.waitForTimeout(100);
    return p;
  };
  const S = (p, fn) => p.evaluate(fn);
  const log = p => S(p, () => state.log.map(e => e.message));
  const text = (p, sel) => p.locator(sel).innerText();
  const closeModal = p => p.click('#summary-modal button:has-text("Close")');
  const dialogChoose = (p, label) => p.click(`#app-dialog-buttons button:has-text("${label}")`);

  // --- Adult, non-shockable: adrenaline prompted immediately; log order correct
  let p = await fresh();
  check((await text(p, '#protocol-badge')).toUpperCase() === 'ADULT ALS', 'badge shows protocol on load');
  await p.click('#start-arrest-btn');
  await p.click('#rhythm-pea-btn');
  let l = await log(p);
  check(l[0].includes('resuscitation started') && l[1].startsWith('Rhythm: PEA') && l[2].startsWith('CPR cycle 1'), 'log is chronological within the same second', JSON.stringify(l));
  check((await text(p, '#guidance-content')).includes('Give adrenaline 1 mg'), 'non-shockable: adrenaline prompted ASAP');
  check((await text(p, '#timer-subline')).includes('DUE'), 'timer sub-line shows adrenaline due');
  await p.click('button[data-drug="adrenaline"]');
  check(!(await text(p, '#guidance-content')).includes('Give adrenaline'), 'prompt clears after adrenaline given');
  await p.clock.runFor(121000);
  check(await S(p, () => state.currentStep) === 'ASSESS_RHYTHM', 'cycle ends after 2 min (clock-based timer)');
  await p.click('#rhythm-pea-btn');
  check(!(await text(p, '#guidance-content')).includes('Give adrenaline'), 'adrenaline not yet due at 2 min');
  await p.clock.runFor(61000);
  check((await text(p, '#guidance-content')).includes('Give adrenaline'), 'adrenaline due again after 3 min (updates mid-cycle)');
  await p.clock.runFor(60000);
  check(await p.isHidden('#cycle-reset-btn'), 'cycle reset button hidden outside CPR');

  // shockable path: amiodarone + pad vector after 3 shocks, energy recorded
  for (let i = 0; i < 3; i++) {
    await p.click('#rhythm-vf-btn');
    if (i === 0) await p.click('button[data-energy="200"]');
    await p.click('#deliver-shock-btn');
    if (i < 2) await p.clock.runFor(121000);
  }
  const g = await text(p, '#guidance-content');
  check(g.includes('Give amiodarone 300 mg') && g.includes('pad position'), 'after 3rd shock: amiodarone 300 + pad vector prompts', g);
  check((await log(p)).includes('Shock 1 delivered (200 J)'), 'adult shock energy recorded when chosen');
  await p.click('button[data-drug="amiodarone"]');
  check((await log(p)).includes('Amiodarone 300 mg given'), 'amiodarone 300 logged first');
  check(!(await text(p, '#guidance-content')).includes('amiodarone 300'), 'amiodarone prompt clears once given');

  // undo marks entry as entered in error (not deleted)
  await p.click('button[data-drug="amiodarone"] .decrement-btn');
  check(await S(p, () => state.log.find(e => e.key === 'amiodarone').voided === true), 'undo voids entry, keeps it in the record');
  check((await text(p, '#guidance-content')).includes('Give amiodarone 300 mg'), 'after undo, amiodarone 300 prompted again');

  // End arrest requires confirmation and actually ends
  await p.click('#end-arrest-btn');
  check(await p.isVisible('#app-dialog'), 'End Arrest asks for confirmation');
  await dialogChoose(p, 'Cancel');
  check(await S(p, () => state.isArrestActive), 'cancel keeps arrest running');
  await p.click('#end-arrest-btn');
  await dialogChoose(p, 'Resuscitation stopped');
  check(await S(p, () => [state.currentStep, state.isArrestActive, state.isCprInProgress].join()) === 'ENDED,false,false', 'End Arrest ends the episode');
  check(await p.isHidden('#rosc-btn') && await p.isDisabled('#end-arrest-btn'), 'ROSC hidden and End disabled after end');
  const sum = await text(p, '#summary-content');
  check(sum.includes('Resuscitation stopped') && /\d{2}\/\d{2}\/\d{4}/.test(sum), 'summary shows outcome and date', sum.slice(0, 200));
  await closeModal(p);
  await p.click('#view-summary-btn');
  check((await text(p, '#summary-content')).includes('Resuscitation stopped'), 'header Summary button shows real outcome');
  await closeModal(p);
  await p.click('button[data-action="undo-end"]');
  check(await S(p, () => state.isArrestActive && state.currentStep === 'ASSESS_RHYTHM'), 'ended-by-mistake can be resumed');

  // Print: full log, record-only
  await p.click('#log-tab');
  await p.evaluate(() => { window.__printed = 0; window.print = () => window.__printed++; });
  await p.click('#print-log-btn');
  check(await S(p, () => window.__printed) === 1, 'Event Log Print button prints');
  await p.emulateMedia({ media: 'print' });
  const logBox = await p.locator('.summary-log').evaluate(el => el.scrollHeight <= el.clientHeight + 1);
  check(logBox, 'printed event log is not truncated');
  await p.emulateMedia({ media: 'screen' });

  // Copy: clipboard fallback path
  await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); document.execCommand = () => false; });
  await p.click('#copy-log-btn');
  check(await p.isVisible('#manual-copy'), 'copy falls back to manual-copy dialog when clipboard blocked');
  const copied = await p.inputValue('#manual-copy');
  check(copied.includes('RESUSCITATION RECORD') && copied.includes('Date:') && copied.includes('T+'), 'record text has date and elapsed times');
  await dialogChoose(p, 'Done');

  // Metronome works without any external library
  await p.click('#metronome-btn');
  check((await text(p, '#metronome-btn')).includes('On'), 'metronome toggles on');
  await p.click('#metronome-btn');
  check(p.errs.length === 0, 'no page errors (adult flow)', p.errs.join(' | '));

  // New Patient uses in-page dialog (works where confirm() is blocked)
  await p.click('#reset-app-btn');
  await dialogChoose(p, 'Close record');
  check(await S(p, () => state.currentStep === 'START' && !state.startTime), 'New Patient resets via in-page dialog');

  // --- Reset cycle timer cannot flip ROSC / START screens
  p = await fresh();
  check(await p.isHidden('#cycle-reset-btn'), 'reset timer hidden before start');
  await p.evaluate(() => resetCycleTimer());
  await p.clock.runFor(121000);
  check(await S(p, () => state.currentStep) === 'START', 'resetCycleTimer ignored before start');
  await p.click('#start-arrest-btn'); await p.click('#rhythm-asys-btn'); await p.click('#rosc-btn');
  await p.evaluate(() => resetCycleTimer());
  await p.clock.runFor(121000);
  check(await S(p, () => state.currentStep) === 'POST_ROSC', 'resetCycleTimer ignored post-ROSC');
  check(!(await p.isVisible('#summary-modal')), 'ROSC does not cover post-ROSC guidance with a modal');

  // --- Rearrest: outcome ongoing, arrest time excludes ROSC period
  await p.click('#rearrest-btn');
  await p.clock.runFor(30000);
  await p.click('#view-summary-btn');
  const rs = await text(p, '#summary-content');
  check(rs.includes('In progress') && rs.includes('Re-arrest'), 'summary during rearrest shows In progress + timeline', rs.slice(0, 300));
  const secs = await S(p, () => arrestSeconds());
  check(secs >= 29 && secs <= 32, 'arrest time excludes the ROSC interval', String(secs));
  await closeModal(p);

  // --- Persistence: reload mid-arrest restores automatically
  const ctx = p.context();
  await p.close();
  const p2 = await ctx.newPage();
  p2.errs = [];
  p2.on('pageerror', e => p2.errs.push(e.message));
  await p2.goto(url);
  check(await S(p2, () => state.isArrestActive && state.rearrestTimes.length === 1), 'page reload restores the arrest in progress');
  check((await log(p2)).some(m => m.includes('restored after page reload')), 'restore is logged');
  await ctx.close();

  // --- Neonatal flow
  p = await fresh();
  await p.click('button[data-mode="NEO"]');
  check(await p.isHidden('#pre-arrested-btn'), 'NEO: no "arrived in arrest" option');
  await p.click('#start-arrest-btn');
  check(await S(p, () => state.currentStep) === 'NEO_AIRWAY', 'NEO starts with airway/inflation breaths');
  check((await log(p)).some(m => m.includes('3.5 kg (assumed')), 'NEO: assumed weight is recorded as assumed');
  await p.click('#neo-inflation-btn');
  await p.click('#neo-chest-btn');
  check((await text(p, '#guidance-content')).includes('Chest not moving'), 'NEO: chest not moving → airway manoeuvres');
  await p.click('#neo-inflation-btn');
  await p.click('#neo-hr-ge60-btn');
  check(await S(p, () => state.currentStep === 'PERFORMING_CPR' && state.neoPhase === 'VENT'), 'NEO: HR ≥ 60 → ventilation (no shock, no compressions)');
  await p.clock.runFor(31000);
  await p.click('#neo-hr-lt60-btn');
  check(await S(p, () => state.neoPhase) === 'CPR', 'NEO: HR < 60 → compressions');
  check(!(await text(p, '#guidance-content')).toLowerCase().includes('shock'), 'NEO: never shows a shock screen');
  await p.clock.runFor(31000);
  await p.click('#neo-hr-lt60-btn');
  check((await text(p, '#guidance-content')).includes('Give adrenaline 70 mcg'), 'NEO: adrenaline 20 mcg/kg prompted after compressions fail');
  check((await text(p, '#patient-info-display')).includes('Glucose 10%: 7 ml (2 ml/kg'), 'NEO glucose 2 ml/kg (RCUK 2025)');
  await p.click('button[data-drug="adrenaline"]');
  for (let i = 0; i < 7; i++) { await p.clock.runFor(31000); await p.click('#neo-hr-lt60-btn'); } // ~3.6 min after the dose
  check(!(await text(p, '#guidance-content')).includes('Give adrenaline'), 'NEO: repeat adrenaline not due before 4 min (RCUK 2025)');
  await p.clock.runFor(31000); await p.click('#neo-hr-lt60-btn'); // ~4.1 min
  check((await text(p, '#guidance-content')).includes('repeat dose due'), 'NEO: repeat adrenaline due every 4 min (RCUK 2025)');
  check(p.errs.length === 0, 'no page errors (NEO)', p.errs.join(' | '));

  // --- Paediatric doses
  p = await fresh();
  await p.click('button[data-mode="PAEDS"]');
  const ageWeight = async (age) => { await p.fill('#input-age', String(age)); await p.click('button[data-action="calc-age"]'); return S(p, () => state.patientWeight); };
  check(await ageWeight(0.5) === 7, 'RCUK chart weight 6 months = 7 kg');
  check(await ageWeight(5) === 18, 'RCUK chart weight 5 yr = 18 kg');
  check(await ageWeight(6) === 20, 'RCUK chart weight 6 yr = 20 kg');
  check(await ageWeight(10) === 30, 'RCUK chart weight 10 yr = 30 kg');
  check(await ageWeight(11) === 34, 'RCUK chart weight 11 yr = 34 kg (between the 10 and 12 year rows)');
  check(await ageWeight(14) === 50, 'RCUK chart weight 14 yr = 50 kg');
  check(await ageWeight(5.1) === 18.2, 'chart weight 5.1 yr = 18.2 kg (read in proportion between rows)');
  check(await ageWeight(5.9) === 19.8, 'chart weight 5.9 yr = 19.8 kg');
  check(await S(p, () => state.weightSource) === 'estimated from age', 'age 14 or under: plain "estimated from age"');
  check(await ageWeight(15) === 50 && (await S(p, () => state.weightSource)).includes('RCUK chart stops at 14'), 'over 14 years: estimate stays at 50 kg and is flagged');
  check((await text(p, '#toast')).includes('Over 14 years'), 'over 14 years: warning shown');
  p = await fresh();
  await p.click('button[data-mode="PAEDS"]');
  await p.fill('#input-weight', '120'); await p.locator('#input-weight').blur();
  let wf = await text(p, '#wetflag-results');
  check(wf.includes('1000 mcg') && wf.includes('capped at 1 mg') && wf.includes('300 mg') && wf.includes('adult dose'), 'paeds dose caps (adrenaline 1 mg, amiodarone 300 mg, energy)', wf);
  check(wf.includes('enter age for tube size'), 'no tube size shown when age unknown');
  check(wf.includes('Fluid bolus: 500 ml (10 ml/kg, capped at 500 ml)') && wf.includes('Glucose 10%: 50 ml (2 ml/kg, capped at 50 ml)'), 'paeds volume caps at 120 kg (fluid 500 ml, glucose 50 ml as the RCUK chart)', wf);
  await p.fill('#input-weight', '50'); await p.locator('#input-weight').blur();
  wf = await text(p, '#wetflag-results');
  check(wf.includes('Fluid bolus: 500 ml (10 ml/kg)') && wf.includes('Glucose 10%: 50 ml (2 ml/kg, capped at 50 ml)'), 'paeds 50 kg: fluid not capped, glucose capped at 50 ml', wf);
  await p.fill('#input-weight', '60'); await p.locator('#input-weight').blur();
  wf = await text(p, '#wetflag-results');
  check(wf.includes('Fluid bolus: 500 ml (10 ml/kg, capped at 500 ml)') && wf.includes('Glucose 10%: 50 ml (2 ml/kg, capped at 50 ml)'), 'paeds 60 kg: fluid and glucose capped', wf);
  await p.fill('#input-weight', '20'); await p.locator('#input-weight').blur();
  await p.click('#start-arrest-btn');
  await p.click('#rhythm-asys-btn');
  check((await text(p, '#guidance-content')).includes('Give adrenaline 200 mcg'), 'paeds non-shockable: adrenaline prompted');
  await p.click('button[data-drug="fluids"]');
  check((await log(p)).includes('Fluid 200 ml (10 ml/kg) given'), 'paeds fluid labelled 10 ml/kg');
  await p.click('button[data-drug="glucose"]');
  await p.click('#view-summary-btn');
  check((await text(p, '#summary-content')).includes('Glucose ×1'), 'glucose appears in summary totals');
  await closeModal(p);

  // --- Weight corrected during a paediatric arrest: logged, later doses recalculated, earlier doses stand
  check(await p.isVisible('#weight-change-open'), 'PLS: change-weight button shown during the arrest');
  check((await text(p, '#patient-info-display')).includes('Weight: 20 kg (entered)'), 'PLS: weight in use shown in the quick reference');
  await p.click('#weight-change-open');
  await p.fill('#weight-change-input', '999'); await p.click('#weight-change-set');
  check(await S(p, () => state.patientWeight) === 20, 'PLS: impossible weight refused');
  await p.fill('#weight-change-input', '2');
  await S(p, () => updateUI());
  check(await p.inputValue('#weight-change-input') === '2', 'PLS: a redraw does not wipe the weight being typed');
  await p.waitForTimeout(600); // the redraw made a new Set button: a second tap in the same place within half a second is ignored
  await p.fill('#weight-change-input', '30'); await p.click('#weight-change-set');
  l = await log(p);
  check(l.some(m => m.startsWith('Weight corrected: 20 kg (entered) → 30 kg (entered)')), 'PLS: weight correction logged with old and new weight', JSON.stringify(l.slice(-3)));
  check(l.includes('Fluid 200 ml (10 ml/kg) given'), 'PLS: dose given before the correction stays as logged');
  check((await text(p, '#patient-info-display')).includes('300 mcg'), 'PLS: quick reference recalculated for the new weight');
  check((await text(p, '#interventions-buttons-grid')).includes('Adrenaline 300mcg'), 'PLS: drug buttons recalculated for the new weight');
  check((await text(p, '#guidance-content')).includes('Give adrenaline 300 mcg'), 'PLS: prompt on screen updates to the corrected weight at once');
  await p.click('button[data-drug="fluids"]');
  check((await log(p)).includes('Fluid 300 ml (10 ml/kg) given'), 'PLS: doses after the correction use the new weight');
  check(p.errs.length === 0, 'no page errors (PLS weight correction)', p.errs.join(' | '));

  // --- December 2026 review: double taps, typed weight kept, tube sizes, pad position, saved-record checks
  {
    // Double tap on ROSC at a rhythm check must not also log a re-arrest
    let q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.waitForTimeout(600);
    let box = await q.locator('#rosc-btn').boundingBox();
    await q.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await q.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    check(await S(q, () => state.outcome + ',' + state.rearrestTimes.length) === 'ROSC,0', 'double tap on ROSC does not log a re-arrest', await S(q, () => state.outcome + ',' + state.rearrestTimes.length));
    await q.waitForTimeout(600);
    await q.click('#rearrest-btn');
    check(await S(q, () => state.rearrestTimes.length) === 1, 'a deliberate Re-arrest tap half a second later still works');

    // Double tap on End Arrest on a phone must not choose an outcome
    q = await fresh({ width: 360, height: 640 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.waitForTimeout(600); // End Arrest scrolls to where PEA was: no person gets there within the half-second tap guard
    await q.locator('#end-arrest-btn').scrollIntoViewIfNeeded();
    box = await q.locator('#end-arrest-btn').boundingBox();
    await q.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await q.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    check(await S(q, () => state.outcome) === 'ONGOING' && await q.isVisible('#app-dialog'), 'double tap on End Arrest leaves the outcome question open', await S(q, () => state.outcome));
    await q.waitForTimeout(600);
    await dialogChoose(q, 'Cancel');
    check(await q.isHidden('#app-dialog'), 'the outcome question still answers to a later tap');
    // Keyboard activation is never treated as a double tap
    await q.focus('#bar-rosc'); await q.keyboard.press('Enter');
    check(await S(q, () => state.outcome) === 'ROSC', 'keyboard Enter on a button still works');

    // WETFLAG: a typed weight is not replaced by the age estimate
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-age', '5'); await q.fill('#input-weight', '25'); await q.click('button[data-action="calc-age"]');
    check(await S(q, () => [state.patientWeight, state.weightSource, state.patientAge].join()) === '25,entered,5', 'WETFLAG: typed weight kept when Calculate is pressed with an age', await S(q, () => [state.patientWeight, state.weightSource, state.patientAge].join()));
    check((await text(q, '#wetflag-results')).includes('cuffed 4.5–5.0, uncuffed 5.0–5.5 mm'), 'tube size given as a range on the RCUK chart is shown as both', await text(q, '#wetflag-results'));
    await q.fill('#input-weight', ''); await q.locator('#input-weight').blur();
    check(await S(q, () => [state.patientWeight, state.weightSource].join()) === '18,estimated from age', 'WETFLAG: emptying the weight box goes back to the age estimate');
    await q.fill('#input-weight', '0.2'); await q.locator('#input-weight').blur();
    check(await S(q, () => state.patientWeight) === 0, 'WETFLAG: weight under 0.5 kg refused, and the earlier weight is not kept in its place (1.13)', await S(q, () => state.patientWeight));
    await q.fill('#input-age', '6'); await q.fill('#input-weight', '25'); await q.locator('#input-weight').blur(); await q.click('button[data-action="calc-age"]');
    check((await text(q, '#wetflag-results')).includes('cuffed 5.0, uncuffed 5.5 mm'), 'tube size given as one size on the RCUK chart is shown as one size', await text(q, '#wetflag-results'));
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn');
    check((await text(q, '#pad-note')).includes('25 kg or more') && (await text(q, '#pad-note')).includes('left armpit'), 'PLS pads: 25 kg or more wording', await text(q, '#pad-note'));
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]'); await q.fill('#input-weight', '12'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn');
    check((await text(q, '#pad-note')).includes('under 25 kg: front and back'), 'PLS pads: front and back under 25 kg', await text(q, '#pad-note'));
    await q.click('#deliver-shock-btn'); await q.click('button[data-intervention="airway_ett"]');
    check((await text(q, '#guidance-content')).includes('DOPES'), 'PLS: DOPES shown with a tracheal tube');
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn');
    check((await text(q, '#pad-note')).includes('directly below the armpit in the mid-axillary line'), 'adult pad wording follows RCUK 2025 ALS');
    await q.click('#deliver-shock-btn'); await q.click('#rosc-btn');
    { const pr = await text(q, '#guidance-content');
      check(pr.includes('Maintain normoglycaemia') && !pr.includes('4-10 mmol'), 'adult post-ROSC: glucose wording follows RCUK 2025 (no numeric range)', pr);
      check(pr.includes('Prevent fever for at least 72 h'), 'adult post-ROSC: fever prevention for at least 72 h (RCUK algorithm March 2026)', pr); }

    // Adult hypothermia below 30 °C: logging adrenaline adds the RCUK warning
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]');
    await q.click('[data-hypo-estimate="severe"]'); await q.click('#guidance-tab'); await q.click('#rhythm-pea-btn');
    await q.click('button[data-drug="adrenaline"]');
    check((await log(q)).some(m => m.includes('RCUK advises giving adrenaline once the core temperature reaches 30 °C')), 'adult hypothermia < 30 °C: warning logged when adrenaline is given');

    // A saved record with markup in a number field is not written into the page as markup
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]'); await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await S(q, () => { const s = JSON.parse(localStorage.getItem('resus-assist-session-v2')); s.patientAge = '"><img src=x onerror="window.__xss=1">'; s.counts.adrenaline = '<img src=x onerror="window.__xss=1">'; localStorage.setItem('resus-assist-session-v2', JSON.stringify(s)); window.onbeforeunload = null; });
    const q2 = await fresh({ keepStorageFrom: q.context() });
    await q2.waitForTimeout(200);
    check(await S(q2, () => !window.__xss && state.patientAge === null && state.counts.adrenaline === 0 && state.patientWeight === 20), 'saved record: non-numeric values are dropped, not written into the page', await S(q2, () => JSON.stringify([window.__xss, state.patientAge, state.counts.adrenaline, state.patientWeight])));
    await S(q2, () => { const s = JSON.parse(localStorage.getItem('resus-assist-session-v2')); s.mode = 'NOPE'; localStorage.setItem('resus-assist-session-v2', JSON.stringify(s)); });
    check(await S(q2, () => loadSaved()) === null, 'saved record with an unknown protocol is not reopened');
  }

  // --- Weight corrected during neonatal resuscitation (starts on an assumed 3.5 kg)
  p = await fresh();
  await p.click('button[data-mode="NEO"]');
  await p.click('#start-arrest-btn');
  check((await text(p, '#patient-info-display')).includes('Weight: 3.5 kg (assumed'), 'NLS: assumed weight shown in the quick reference');
  await p.click('#weight-change-open');
  await p.fill('#weight-change-input', '20'); await p.click('#weight-change-set');
  check(await S(p, () => state.patientWeight) === 3.5, 'NLS: weight outside 0.3-7 kg refused');
  await p.fill('#weight-change-input', '1.2'); await p.click('#weight-change-set');
  check((await log(p)).some(m => m.startsWith('Weight corrected: 3.5 kg (assumed – not entered) → 1.2 kg (entered)')), 'NLS: weight correction logged');
  check((await text(p, '#patient-info-display')).includes('24 mcg'), 'NLS: quick reference recalculated (20 mcg/kg)');
  check((await text(p, '#interventions-buttons-grid')).includes('0.24ml of 1:10,000'), 'NLS: drug buttons recalculated', await text(p, '#interventions-buttons-grid'));
  { const ctxN = p.context(); const pN = await ctxN.newPage(); pN.errs = []; pN.on('pageerror', e => pN.errs.push(e.message)); await pN.goto(url);
    check(await S(pN, () => state.patientWeight) === 1.2, 'NLS: corrected weight survives a page reload'); check(pN.errs.length === 0, 'no page errors (NLS reload)', pN.errs.join(' | ')); await pN.close(); }
  check(p.errs.length === 0, 'no page errors (NLS weight correction)', p.errs.join(' | '));

  // --- Android app: warn when the media volume is at zero or speech did not start (the app reports both)
  p = await fresh();
  await p.click('#start-arrest-btn');
  await p.clock.runFor(2000);
  check(await p.isHidden('#sound-warning'), 'no sound warning outside the Android app');
  await S(p, () => { window.__vol = 0; window.ResusAndroid = { mediaVolume: () => window.__vol }; });
  await p.clock.runFor(2500);
  check((await text(p, '#sound-warning')).includes('volume is at zero'), 'Android: warning when media volume is zero');
  await S(p, () => { window.__vol = 40; });
  await p.clock.runFor(2500);
  check(await p.isHidden('#sound-warning'), 'Android: warning clears when the volume is turned up');
  await S(p, () => window.dispatchEvent(new Event('resus-speech-failed')));
  await p.clock.runFor(500);
  check((await text(p, '#sound-warning')).includes('Spoken prompts are not working'), 'Android: warning when speech fails to start');
  await p.click('#sound-btn');
  await p.clock.runFor(500);
  check(await p.isHidden('#sound-warning'), 'no sound warning when countdown sound is switched off');
  await p.click('#sound-btn');
  check(p.errs.length === 0, 'no page errors (sound warning)', p.errs.join(' | '));

  // --- Paediatric shockable (RCUK 2025 PLS): 2nd amiodarone max 150 mg; energy escalates from the 5th shock (RCUK 2025 PLS algorithm)
  p = await fresh();
  await p.click('button[data-mode="PAEDS"]');
  await p.fill('#input-weight', '50'); await p.locator('#input-weight').blur();
  await p.click('#start-arrest-btn');
  for (let i = 0; i < 5; i++) {
    await p.click('#rhythm-vf-btn');
    const eg = await text(p, '#guidance-content');
    if (i === 0) check(eg.includes('adult dose') && !eg.includes('escalate'), 'paeds 1st shock: 4 J/kg capped at adult dose', eg);
    if (i === 3) check(eg.includes('adult dose') && !eg.includes('increase stepwise'), 'paeds 4th shock: still 4 J/kg', eg);
    if (i === 4) check(eg.includes('from the 5th shock') && eg.includes('increase stepwise up to 360 J'), 'paeds 5th shock: increase stepwise up to 8 J/kg, max 360 J', eg);
    await p.click('#deliver-shock-btn');
    if (i === 2) {
      check((await text(p, '#guidance-content')).includes('Give amiodarone 250 mg'), 'paeds 1st amiodarone 5 mg/kg after 3rd shock');
      await p.click('button[data-drug="amiodarone"]');
    }
    if (i < 4) await p.clock.runFor(121000);
  }
  check((await text(p, '#guidance-content')).includes('Give amiodarone 150 mg (2nd dose)'), 'paeds 2nd amiodarone capped at 150 mg');
  await p.clock.runFor(121000);
  await p.click('#rhythm-vf-btn');
  { const eg6 = await text(p, '#guidance-content');
    check(eg6.includes('from the 5th shock') && eg6.includes('increase stepwise up to 360 J'), 'paeds 6th shock: still escalated', eg6); }

  // --- Weight does not leak across protocols
  p = await fresh();
  await p.click('button[data-mode="PAEDS"]');
  await p.fill('#input-weight', '20'); await p.locator('#input-weight').blur();
  await p.click('button[data-mode="ADULT"]');
  await p.click('#start-arrest-btn'); await p.click('#rhythm-vf-btn');
  check(!(await text(p, '#guidance-content')).includes('80'), 'paeds weight not used for adult energy');
  await p.click('#deliver-shock-btn');
  check((await log(p)).includes('Shock 1 delivered'), 'adult shock logged without paeds energy');

  // --- Special circumstances adapt prompts
  p = await fresh();
  await p.click('#start-arrest-btn');
  await p.click('#special-circs-tab');
  await p.click('[data-circ="hypothermia"]'); await p.click('[data-hypo-estimate="severe"]');
  await p.click('#guidance-tab');
  await p.click('#rhythm-pea-btn');
  check((await text(p, '#guidance-content')).includes('withhold adrenaline'), 'hypothermia < 30: adrenaline withheld');
  {
    const q = await fresh();
    await q.click('#start-arrest-btn');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]'); await q.click('[data-hypo-estimate="severe"]'); await q.click('#guidance-tab');
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); if (i < 2) await q.clock.runFor(121000); }
    const hg = await text(q, '#guidance-content');
    check(hg.includes('Give amiodarone 300 mg') && hg.includes('loading dose') && !hg.includes('Give adrenaline'), 'hypothermia < 30 (RCUK 2025): amiodarone loading dose, adrenaline withheld', hg);
  }

  // --- Paediatric hypothermia (RCUK 2025 PLS): < 30 °C single adrenaline dose, no amiodarone; 30–35 °C every 8 min
  {
    const q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]'); await q.click('[data-hypo-estimate="severe"]');
    const card = await text(q, '[data-circ="hypothermia"]');
    check(card.includes('Paediatric') && card.includes('single dose of adrenaline (200 mcg') && card.includes('Do not give amiodarone'), 'PLS hypothermia < 30 card: paediatric rules with weight-based dose', card);
    await q.click('#guidance-tab');
    await q.click('#rhythm-pea-btn');
    let hg = await text(q, '#guidance-content');
    check(hg.includes('Give adrenaline 200 mcg') && hg.includes('single dose'), 'PLS hypothermia < 30: one adrenaline dose prompted', hg);
    await q.click('button[data-drug="adrenaline"]');
    await q.clock.runFor(100000);
    hg = await text(q, '#guidance-content');
    check(hg.includes('single adrenaline dose given') && !hg.includes('Give adrenaline'), 'PLS hypothermia < 30: no further adrenaline after the single dose', hg);
    await q.clock.runFor(21000); await q.click('#rhythm-pea-btn'); await q.clock.runFor(300000);
    check(!(await text(q, '#timer-subline')).includes('DUE'), 'PLS hypothermia < 30: adrenaline never falls due again');
    await q.click('button[data-drug="adrenaline"]');
    check((await log(q)).some(m => m.includes('single adrenaline dose')), 'PLS hypothermia < 30: a 2nd dose is flagged');
    check(q.errs.length === 0, 'no page errors (PLS hypothermia < 30)', q.errs.join(' | '));
  }
  {
    const q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]'); await q.click('[data-hypo-estimate="severe"]'); await q.click('#guidance-tab');
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); if (i < 2) await q.clock.runFor(121000); }
    const hg = await text(q, '#guidance-content');
    check(!hg.includes('Give amiodarone') && hg.includes('no amiodarone until') && hg.includes('Give adrenaline 200 mcg') && hg.includes('no further shocks'), 'PLS hypothermia < 30 shockable: adrenaline once, no amiodarone, max 3 shocks', hg);
  }
  {
    const q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]'); await q.click('[data-hypo-estimate="moderate"]');
    const card = await text(q, '[data-circ="hypothermia"]');
    check(card.includes('every 8 min (6–10 min)') && card.includes('100 mg') && card.includes('after 8 min'), 'PLS hypothermia 30–35 card: 8-min adrenaline, 2nd amiodarone after 8 min', card);
    await q.click('#guidance-tab');
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); if (i < 2) await q.clock.runFor(121000); }
    await q.click('button[data-drug="adrenaline"]'); await q.waitForTimeout(600); /* the next Given button moves into the same spot: the double-tap guard ignores a tap within half a second */ await q.click('button[data-drug="amiodarone"]');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); // 5th shock, ~4 min after amiodarone
    let hg = await text(q, '#guidance-content');
    check(!hg.includes('Give amiodarone') && !hg.includes('Give adrenaline'), 'PLS hypothermia 30–35: nothing due at 4 min (not the 5th-shock rule)', hg);
    await q.clock.runFor(130000); // ~6.2 min
    check(!(await text(q, '#timer-subline')).includes('DUE'), 'PLS hypothermia 30–35: adrenaline not due at 6 min (adult interval not used)');
    await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.clock.runFor(110000); // ~8.1 min
    hg = await text(q, '#guidance-content');
    check((await text(q, '#timer-subline')).includes('DUE') && hg.includes('every 8 min (6–10 min)'), 'PLS hypothermia 30–35: adrenaline due at 8 min', hg);
    check(hg.includes('Give amiodarone 100 mg (2nd dose)') && hg.includes('8 min after 1st dose'), 'PLS hypothermia 30–35: 2nd amiodarone 8 min after the 1st', hg);
    await q.click('button[data-drug="adrenaline"]'); await q.clock.runFor(60000); await q.click('button[data-drug="adrenaline"]');
    check((await log(q)).some(m => m.includes('recommended interval 8 min (6–10 min)')), 'PLS hypothermia 30–35: early dose warns with the 8-min interval');
  }
  {
    // Adult hypothermia 30–35 °C keeps the 6-minute interval
    const q = await fresh();
    await q.click('#start-arrest-btn');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]'); await q.click('[data-hypo-estimate="moderate"]'); await q.click('#guidance-tab');
    await q.click('#rhythm-pea-btn'); await q.click('button[data-drug="adrenaline"]');
    await q.clock.runFor(121000); await q.click('#rhythm-pea-btn'); await q.clock.runFor(120000); await q.click('#rhythm-pea-btn');
    await q.clock.runFor(100000);
    check(!(await text(q, '#timer-subline')).includes('DUE'), 'adult hypothermia 30–35: adrenaline not due at 5.7 min');
    await q.clock.runFor(22000); await q.click('#rhythm-pea-btn');
    check((await text(q, '#timer-subline')).includes('DUE') && (await text(q, '#guidance-content')).includes('every 6–10 min'), 'adult hypothermia 30–35: adrenaline due at 6 min (unchanged)');
  }

  // --- PLS: bradycardia < 60 with poor perfusion is a non-shockable rhythm (RCUK 2025 PLS); button only in PLS mode
  {
    let q = await fresh();
    await q.click('#start-arrest-btn');
    check(!(await q.isVisible('#rhythm-brady-btn')), 'adult mode: no bradycardia rhythm button');
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#start-arrest-btn');
    check(await q.isVisible('#rhythm-brady-btn'), 'PLS mode: bradycardia rhythm button shown');
    await q.click('#rhythm-brady-btn');
    check(await S(q, () => state.currentRhythm + ',' + state.isCprInProgress) === 'NON_SHOCKABLE,true', 'PLS bradycardia: non-shockable, CPR restarts', await S(q, () => state.currentRhythm + ',' + state.isCprInProgress));
    check((await log(q)).includes('Rhythm: Bradycardia < 60/min with poor perfusion (non-shockable)'), 'PLS bradycardia: logged', await log(q));
    check(q.errs.length === 0, 'no page errors (PLS bradycardia)', q.errs.join(' | '));
  }

  // --- Special Circs cards in PLS / NLS mode: paediatric doses from the weight, never adult doses
  {
    // Hypokalaemia in PLS: RCUK 2025 PLS wording, 1 mmol/kg potassium (max 30 mmol), never the adult 20 mmol + 10 mmol
    const q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#special-circs-tab'); await q.click('[data-circ="hypokalaemia"]');
    let hk = await text(q, '[data-circ="hypokalaemia"]');
    check(hk.includes('potassium 20 mmol (1 mmol/kg, max 30 mmol) IV at 2 mmol/min for 10 min') && !hk.includes('over 2–3 min'), 'PLS hypokalaemia at 20 kg: 20 mmol, RCUK PLS rate', hk);
    await q.click('#guidance-tab');
    await q.fill('#input-weight', '45'); await q.locator('#input-weight').blur();
    hk = await text(q, '[data-circ="hypokalaemia"]');
    check(hk.includes('potassium 30 mmol (1 mmol/kg, max 30 mmol)'), 'PLS hypokalaemia: capped at 30 mmol', hk);
  }
  {
    const q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.click('#special-circs-tab'); await q.click('[data-circ="hyperkalaemia"]');
    let hk = await text(q, '[data-circ="hyperkalaemia"]');
    check(hk.includes('0.1 units/kg, max 10 units') && hk.includes('Enter the weight'), 'PLS hyperkalaemia without weight: per-kg doses', hk);
    await q.click('#guidance-tab');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    hk = await text(q, '[data-circ="hyperkalaemia"]');
    check(hk.includes('insulin 2 units (0.1 units/kg, max 10 units)') && hk.includes('10% glucose 100 ml (5 ml/kg, max 250 ml)') && hk.includes('salbutamol 100 mcg'), 'PLS hyperkalaemia at 20 kg: insulin 2 units + 10% glucose 100 ml', hk);
    check(hk.includes('Do not use calcium') && !hk.includes('calcium chloride') && !hk.includes('bicarbonate') && !hk.includes('25 g'), 'PLS hyperkalaemia: no adult calcium/bicarbonate/glucose doses', hk);
    await q.fill('#input-weight', '120'); await q.locator('#input-weight').blur();
    hk = await text(q, '[data-circ="hyperkalaemia"]');
    check(hk.includes('insulin 10 units') && hk.includes('glucose 250 ml'), 'PLS hyperkalaemia: insulin and glucose capped (10 units, 250 ml)', hk);
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#special-circs-tab');
    // 600 ms apart: the cards move up as each is chosen, and a second tap on the same spot within 500 ms is ignored (double-tap guard)
    for (const id of ['pe', 'trauma', 'anaphylaxis', 'pregnancy', 'toxins', 'asthma', 'drowning']) { await q.click(`[data-circ="${id}"]`); await q.waitForTimeout(600); }
    const all = await text(q, '#special-circs-content');
    check(all.includes('alteplase 6–10 mg (0.3–0.5 mg/kg, max 50 mg)') && all.includes('Tranexamic acid 300–400 mg') && all.includes('cardiac arrest dose: 200 mcg') && all.includes('200 ml (10 ml/kg) boluses'), 'PLS cards: weight-based alteplase, tranexamic acid, adrenaline and fluid', all);
    check(!all.includes('1mg IV') && !all.includes('ALS doses') && !all.includes('calcium chloride'), 'PLS cards: no adult doses', all);
    check((await text(q, '[data-circ="pregnancy"]')).includes('Adult guidance – no separate RCUK paediatric guidance'), 'PLS pregnancy card labelled as adult guidance');
    await q.click('#guidance-tab'); await q.click('#start-arrest-btn');
    await q.click('#rhythm-pea-btn');
    const g = await text(q, '#guidance-content');
    check(g.includes('PE: consider thrombolysis, e.g. alteplase 6–10 mg') && !g.includes('60–90 min'), 'PLS PE prompt: paediatric alteplase dose', g);
    check(g.includes('prepare for resuscitative hysterotomy now – deliver as soon as possible after the 2nd cycle'), 'pregnancy prompt: prepare, deliver after 2nd cycle', g);
    for (let i = 0; i < 2; i++) { await q.clock.runFor(121000); await q.click('#rhythm-pea-btn'); }
    const g3 = await text(q, '#guidance-content');
    check(g3.includes('no ROSC after 2 cycles – resuscitative hysterotomy now'), 'pregnancy prompt: hysterotomy now after the 2nd cycle', g3);
    check(q.errs.length === 0, 'no page errors (PLS special circs)', q.errs.join(' | '));
  }
  {
    const q = await fresh();
    await q.click('#special-circs-tab'); await q.click('[data-circ="hyperkalaemia"]');
    const hk = await text(q, '[data-circ="hyperkalaemia"]');
    check(hk.includes('soluble insulin 10 units with glucose 25 g') && hk.includes('Calcium chloride 10% 10 ml') && hk.includes('Sodium bicarbonate 50 mmol'), 'adult hyperkalaemia pathway: RCUK 2025 doses', hk);
    await q.click('#guidance-tab'); await q.click('button[data-mode="NEO"]');
    check(await q.isHidden('#special-circs-tab'), 'NLS mode: the Special circumstances tab is hidden');
    const neo = await S(q, () => document.getElementById('special-circs-content').textContent);
    check(!/\d+ ?(mg|units|mmol|mcg|ml)\b/.test(neo) && await q.locator('#special-circs-content [data-circ]').count() === 0, 'NLS mode: no pathways and no adult or paediatric doses', neo);
    check(await q.isHidden('#circ-count'), 'NLS mode: no active-pathway count on the tab');
  }

  // --- Special circumstance pathways: chooser, tick and log, changed prompts, record
  {
    // Chosen on the start screen, before the arrest starts
    const q = await fresh();
    await q.click('#start-circs-btn');
    check(await q.isVisible('#special-circs-content'), 'start screen button opens the pathway chooser');
    check(await q.locator('#special-circs-content button[data-circ]').count() === 18, 'adult chooser lists all 18 pathways');
    await q.click('[data-circ="pe"]');
    check((await text(q, '#circ-count')) === '1' && await q.isVisible('#circ-count'), 'tab shows the number of active pathways');
    await q.click('[data-circ="pe"] [data-step="lysis"]');
    check(!(await S(q, () => stepDone('pe', 'lysis'))), 'actions cannot be ticked before the arrest starts');
    await q.click('#guidance-tab'); await q.click('#start-arrest-btn');
    check((await log(q)).some(m => m.includes('Special circumstance pathway started: Pulmonary embolism')), 'pathway chosen before the start is logged at the start');
    await q.click('#rhythm-pea-btn');
    let g = await text(q, '#guidance-content');
    check(await q.isVisible('[data-banner="pe"]') && g.includes('Pulmonary embolism: Give a fibrinolytic drug per local protocol, for example alteplase 50 mg IV bolus (European Resuscitation Council 2025)'), 'PE: banner and thrombolysis prompt with the agreed wording', g);
    check(g.includes('Give adrenaline 1 mg'), 'PE: standard adrenaline unchanged');
    check((await text(q, '[data-banner="pe"]')).includes('Bedside echocardiography') && !(await text(q, '[data-banner="pe"]')).includes('fibrinolytic'), 'strip does not repeat the action already shown as a large prompt');
    await q.click('[data-path-step="pe:lysis"]');
    check((await log(q)).some(m => m.startsWith('Pulmonary embolism: thrombolysis (fibrinolytic drug) given')), 'pathway button beside the drugs logs the action', JSON.stringify(await log(q)));
    await q.click('[data-banner="pe"] [data-action="path-tick"]');
    check((await log(q)).some(m => m.startsWith('Pulmonary embolism: Bedside echocardiography')), 'strip Done button logs its action');
    await q.click('#special-circs-tab'); await q.click('[data-circ="pe"] [data-step-undo="echo"]'); await q.click('#guidance-tab');
    await q.clock.runFor(61000);
    g = await text(q, '#guidance-content');
    check(g.includes('PE: thrombolysis given 01:0') && g.includes('60–90 min') && !g.includes('Give a fibrinolytic'), 'PE: clock since thrombolysis replaces the prompt', g);
    await q.click('#end-arrest-btn');
    check((await text(q, '#end-reminders')).includes('thrombolysis was given 1 min ago') , 'End Arrest reminds about 60–90 min after thrombolysis', await text(q, '#app-dialog'));
    await dialogChoose(q, 'Cancel');
    await q.click('#special-circs-tab');
    check((await text(q, '[data-circ="pe"] [data-step="lysis"]')).includes('✓'), 'pathway card shows the action ticked with its time');
    await q.click('[data-circ="pe"] [data-step-undo="lysis"]');
    check(await S(q, () => state.log.find(e => e.key === 'p:pe:lysis').voided === true && !stepDone('pe', 'lysis')), 'undo voids the pathway action and keeps it in the record');
    await q.click('[data-circ="pe"] [data-step="lysis"]');
    await q.click('[data-circ="pe"] [data-step="echo"]');
    await q.click('#guidance-tab');
    await q.click('#end-arrest-btn'); await dialogChoose(q, 'Resuscitation stopped');
    const sum = await text(q, '#summary-content');
    check(sum.includes('Pulmonary embolism') && sum.includes('Thrombolysis given') && sum.includes('Not ticked'), 'summary lists the pathway, actions done and not ticked', sum.slice(0, 1500));
    check(q.errs.length === 0, 'no page errors (PE pathway)', q.errs.join(' | '));
  }
  {
    // Hypothermia: rules follow the entered core temperature
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="hypothermia"]');
    await q.click('#guidance-tab'); await q.click('#rhythm-pea-btn');
    let g = await text(q, '#guidance-content');
    check(g.includes('enter the core temperature') && g.includes('Give adrenaline 1 mg'), 'hypothermia without a temperature: asks for it, standard rules meanwhile', g);
    await q.click('#special-circs-tab');
    await q.fill('[data-temp-input="hypothermia"]', '60'); await q.click('[data-temp-set="hypothermia"]');
    check(await S(q, () => state.hypo === null), 'impossible temperature refused');
    await q.fill('[data-temp-input="hypothermia"]', '27.5'); await q.click('[data-temp-set="hypothermia"]');
    const card = await text(q, '[data-circ="hypothermia"]');
    check(card.includes('27.5 °C') && card.includes('below 30 °C rules apply') && card.includes('European Resuscitation Council 2025: a single 1 mg dose of adrenaline may be reasonable below 30 °C'), 'hypothermia 27.5 °C: RCUK rule applied and the European position stated', card);
    check((await log(q)).some(m => m.includes('core temperature 27.5 °C – below 30 °C rules apply')), 'temperature logged with the rule applied');
    await q.click('#guidance-tab');
    g = await text(q, '#guidance-content');
    check(g.includes('withhold adrenaline') && !g.includes('Give adrenaline'), 'hypothermia 27.5 °C: adrenaline withheld', g);
    await q.click('#special-circs-tab');
    await q.fill('[data-temp-input="hypothermia"]', '31'); await q.click('[data-temp-set="hypothermia"]');
    await q.click('#guidance-tab');
    g = await text(q, '#guidance-content');
    check(g.includes('Give adrenaline 1 mg') && (await text(q, '[data-banner="hypothermia"]')).includes('30–35 °C'), 'hypothermia rewarmed to 31 °C: adrenaline prompted again, 30–35 °C rules', g);
    // combination: hypothermia and PE
    await q.click('#special-circs-tab'); await q.click('[data-circ="pe"]'); await q.click('#guidance-tab');
    check(await q.isVisible('[data-banner="hypothermia"]') && await q.isVisible('[data-banner="pe"]') && (await text(q, '#circ-count')) === '2', 'two pathways run together');
    check(q.errs.length === 0, 'no page errors (hypothermia pathway)', q.errs.join(' | '));
  }
  {
    // Drowning offers hypothermia; 5 ventilations is the urgent first action
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="drowning"]');
    await q.click('[data-circ-offer="hypothermia"]');
    check(await S(q, () => !!state.specialCircs.drowning && !!state.specialCircs.hypothermia), 'drowning card offers the hypothermia pathway');
    await q.click('#guidance-tab');
    check((await text(q, '[data-banner="drowning"]')).includes('Give 5 ventilations with 100% oxygen'), 'drowning: 5 ventilations shown first');
    await q.click('[data-banner="drowning"] [data-action="path-tick"]');
    check((await log(q)).includes('Drowning: 5 initial ventilations with 100% oxygen given'), 'drowning: ventilations logged');
  }
  {
    // Local anaesthetic toxicity: reduced adrenaline, lipid emulsion prompts and running total
    const q = await fresh();
    await q.click('#start-circs-btn'); await q.click('[data-circ="last"]');
    await q.fill('[data-weight-input]', '70'); await q.click('[data-weight-set]');
    await q.click('#guidance-tab'); await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    let g = await text(q, '#guidance-content');
    check(g.includes('1 mcg/kg or less') && g.includes('70 mcg or less') && !g.includes('Give adrenaline 1 mg'), 'LAST: adrenaline 1 mcg/kg or less, not 1 mg', g);
    check(g.includes('20% lipid emulsion bolus 1.5 ml/kg IV over 1 min = 105 ml at 70 kg'), 'LAST: lipid bolus prompt with the calculated volume', g);
    await q.click('[data-path-step="last:bolus"]');
    g = await text(q, '#guidance-content');
    check(g.includes('start 20% lipid emulsion infusion 15 ml/kg/h = 1050 ml/h at 70 kg'), 'LAST: infusion prompted after the bolus', g);
    await q.click('[data-path-step="last:infusion"]');
    check((await log(q)).some(m => m.includes('20% lipid emulsion bolus 1.5 ml/kg IV given = 105 ml at 70 kg (1 of up to 3)')), 'LAST: bolus logged with volume and count');
    await q.clock.runFor(121000); await q.click('#rhythm-pea-btn'); await q.clock.runFor(121000); await q.click('#rhythm-pea-btn'); await q.clock.runFor(61000);
    g = await text(q, '#guidance-content');
    check(g.includes('No ROSC 5 min after the lipid bolus: double the infusion to 30 ml/kg/h and give a further bolus (1 of up to 3 given)'), 'LAST: at 5 min, double the infusion and repeat the bolus', g);
    check(/20% lipid emulsion so far \(estimate from the logged times\): 2\.[78] ml\/kg of the 12 ml\/kg maximum/.test(g), 'LAST: running total is bolus plus infusion time', g);
    await q.click('button[data-drug="adrenaline"]');
    check((await log(q)).some(m => /Adrenaline .*1 mcg\/kg or less/.test(m)), 'LAST: adrenaline logged with the reduced dose', JSON.stringify(await log(q)));
    await q.click('#end-arrest-btn');
    check((await text(q, '#end-reminders')).includes('prolonged resuscitation (more than 1 h)'), 'LAST: End Arrest reminds about prolonged resuscitation');
    await dialogChoose(q, 'Cancel');
    check(q.errs.length === 0, 'no page errors (LAST pathway)', q.errs.join(' | '));
  }
  {
    // After cardiac surgery: stacked shocks count as the first shock; reduced adrenaline; re-sternotomy clock
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="cardiac-surgery"]'); await q.click('#guidance-tab');
    await q.click('#rhythm-vf-btn');
    check(await q.isVisible('#stack-note'), 'cardiac surgery: stacked shocks announced before the first shock');
    await q.click('#deliver-shock-btn');
    check(await S(q, () => state.currentStep) === 'STACKED', 'cardiac surgery: after shock 1 the app asks about a further shock');
    await q.click('#stack-shock-btn'); await q.waitForTimeout(600); /* a second tap in the same place within half a second is ignored */ await q.click('#stack-shock-btn');
    check(await S(q, () => [state.currentStep, state.counts.shocks, state.shocksDelivered].join()) === 'PERFORMING_CPR,3,1', 'three stacked shocks: 3 shocks recorded, counted as 1 for the algorithm');
    let g = await text(q, '#guidance-content');
    check(!g.includes('Give amiodarone') && !g.includes('Give adrenaline'), 'after the stacked shocks: no adrenaline or amiodarone yet (counted as the first shock)', g);
    check(g.includes('re-sternotomy within 5 min'), 'cardiac surgery: re-sternotomy clock shown', g);
    await q.click('[data-banner="cardiac-surgery"] [data-action="path-open"]');
    await q.click('[data-circ="cardiac-surgery"] [data-step="resternotomy"]');
    await q.click('#guidance-tab');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn');
    check(await q.isHidden('#stack-note') && (await text(q, '#deliver-shock-btn')).includes('4'), 'stacked shocks are offered once only; next shock is number 4');
    await q.click('#deliver-shock-btn');
    check(await S(q, () => state.currentStep) === 'PERFORMING_CPR' && (await log(q)).some(m => m.includes('Shock 4 delivered') && m.includes('shock 2 for adrenaline and amiodarone timing')), 'later shocks are single and the record explains the count', JSON.stringify(await log(q)));
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    g = await text(q, '#guidance-content');
    check(g.includes('0.05–0.1 mg IV (reduced dose)') && g.includes('Give amiodarone 300 mg') && !g.includes('Give adrenaline 1 mg'), 'cardiac surgery: reduced adrenaline and amiodarone after the 3rd algorithm shock', g);
    check(q.errs.length === 0, 'no page errors (cardiac surgery pathway)', q.errs.join(' | '));
  }
  {
    // Catheter laboratory: stacked shocks can stop early
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="cath-lab"]'); await q.click('#guidance-tab');
    await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); await q.click('#stack-cpr-btn');
    check(await S(q, () => [state.currentStep, state.counts.shocks, state.shocksDelivered].join()) === 'PERFORMING_CPR,1,1', 'catheter laboratory: stacked shocks can be stopped after one');
    check((await text(q, '#guidance-content')).includes('Give adrenaline') === false, 'catheter laboratory: standard adrenaline timing after the first shock');
  }
  {
    // Traumatic arrest with pregnancy: reversible causes first, adrenaline demoted, both pathways shown
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#special-circs-tab'); await q.click('[data-circ="trauma"]'); await q.click('[data-circ="pregnancy"]'); await q.click('#guidance-tab');
    await q.click('#rhythm-pea-btn');
    let g = await text(q, '#guidance-content');
    check(await q.locator('[data-banner="trauma"] [data-action="path-tick"]').count() === 8, 'trauma: all eight interventions can be ticked from the banner');
    check(g.includes('traumatic arrest: reversible causes first') && !g.includes('Give adrenaline 1 mg (non-shockable'), 'trauma: adrenaline prompt kept but demoted', g);
    check(g.includes('elapsed time from loss of vital signs less than 15 min'), 'trauma: thoracotomy criteria shown', g);
    check(!/4th|5th|intercostal/i.test(await text(q, '[data-banner="trauma"]')), 'trauma: no thoracostomy site named');
    await q.waitForTimeout(600); // the banner button sits where the rhythm button was: a tap there within half a second is ignored
    await q.click('[data-banner="trauma"] [data-step="thor-l"]'); await q.click('[data-banner="trauma"] [data-step="thor-r"]');
    const l2 = await log(q);
    check(l2.includes('Traumatic arrest: left thoracostomy') && l2.includes('Traumatic arrest: right thoracostomy'), 'trauma: thoracostomies logged by side');
    check(g.includes('prepare for resuscitative hysterotomy now'), 'trauma + pregnancy: hysterotomy preparation still prompted', g);
    for (let i = 0; i < 2; i++) { await q.clock.runFor(121000); await q.click('#rhythm-pea-btn'); }
    check((await text(q, '[data-banner="pregnancy"]')).includes('resuscitative hysterotomy') && (await q.locator('[data-banner="pregnancy"]').getAttribute('class')).includes('border-red-500'), 'pregnancy: hysterotomy becomes the alert from the 3rd cycle');
    await q.click('[data-banner="pregnancy"] [data-action="path-tick"]');
    g = await text(q, '#guidance-content');
    check(!g.includes('resuscitative hysterotomy now') && (await log(q)).includes('Pregnancy: resuscitative hysterotomy started'), 'pregnancy: prompt stops once the hysterotomy is logged', g);
    await q.click('#rosc-btn');
    check((await text(q, '#pathway-rosc')).includes('damage control surgery'), 'post-ROSC screen adds the pathway line');
    check(q.errs.length === 0, 'no page errors (trauma + pregnancy)', q.errs.join(' | '));
  }
  {
    // Likely reversible cause offers a pathway; nothing starts by itself
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.check('input[data-cause="Toxins"][data-kind="likely"]');
    check(await q.isHidden('#app-dialog') && (await text(q, '#path-offer')).includes('Local anaesthetic toxicity'), 'likely cause "Toxins" offers the toxin pathways in a strip, with no dialog');
    check(await S(q, () => Object.keys(state.specialCircs).length) === 0, 'offered pathway is not started automatically');
    await q.check('input[data-cause="Toxins"][data-kind="treated"]');
    check(await q.locator('#path-offer').count() === 0, 'ticking the same cause treated closes the pathway question');
    await q.uncheck('input[data-cause="Toxins"][data-kind="treated"]'); await q.uncheck('input[data-cause="Toxins"][data-kind="likely"]');
    await q.check('input[data-cause="Toxins"][data-kind="likely"]');
    await q.click('#path-offer button:has-text("Toxins")');
    check(await S(q, () => !!state.specialCircs.toxins), 'chosen offer starts the pathway');
    const tox = await text(q, '[data-circ="toxins"]');
    check(tox.includes('TOXBASE') && !/\d+ ?(mg|mcg|units|mmol)\b/.test(tox), 'toxins pathway: no antidote doses', tox);
  }
  {
    // Paediatric mode never shows the adult-only pathways or adult doses; switching mode drops their effect
    const q = await fresh();
    await q.click('#start-circs-btn'); await q.click('[data-circ="last"]'); await q.click('[data-circ="cardiac-surgery"]');
    await q.click('#guidance-tab'); await q.click('button[data-mode="PAEDS"]');
    await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    await q.click('#special-circs-tab');
    const ids = await q.locator('#special-circs-content [data-circ]').evaluateAll(els => els.map(e => e.dataset.circ));
    check(ids.length === 10 && ids.includes('hypokalaemia') && !['last', 'mh', 'cardiac-surgery', 'cath-lab', 'dialysis', 'lvad', 'hyperthermia', 'coronary'].some(i => ids.includes(i)), 'PLS chooser: adult-only pathways are not offered; hypokalaemia has PLS wording', ids.join());
    check(await q.isHidden('#circ-count'), 'PLS: adult-only pathways chosen earlier are not counted');
    await q.click('#guidance-tab'); await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn');
    check(await q.isHidden('#stack-note'), 'PLS: no stacked shocks');
    await q.click('#deliver-shock-btn');
    const g = await text(q, '#guidance-content');
    check(await S(q, () => state.currentStep) === 'PERFORMING_CPR' && !g.includes('1 mcg/kg or less') && !g.includes('lipid') && await q.locator('#pathway-banner').count() === 0, 'PLS: adult pathway rules and prompts do not apply', g);
  }
  {
    // A record saved by the previous version (two hypothermia cards) reopens on the new pathway
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('resus-assist-session-v2')); s.specialCircs = { 'hypothermia-severe': true, 'old-card': true }; delete s.pathSteps; delete s.hypo; localStorage.setItem('resus-assist-session-v2', JSON.stringify(s)); });
    const r = await fresh({ keepStorageFrom: q.context() });
    await r.waitForTimeout(200);
    if (await r.isVisible('#app-dialog')) await r.click('#app-dialog-buttons button >> nth=0');
    check(await S(r, () => state.isArrestActive && state.specialCircs.hypothermia === true && state.hypo && state.hypo.band === 'severe' && !('old-card' in state.specialCircs) && !('hypothermia-severe' in state.specialCircs)), 'record saved by the previous version: hypothermia < 30 carried over to the new pathway', JSON.stringify(await S(r, () => [state.specialCircs, state.hypo])));
    check((await text(r, '#guidance-content')).includes('withhold adrenaline'), 'restored record keeps withholding adrenaline');
    check(r.errs.length === 0, 'no page errors (restore of an older record)', r.errs.join(' | '));
  }
  {
    // Every adult pathway can be started and every action ticked without an error
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    const all = await S(q, () => specialCircumstances.map(s => s.id));
    for (const id of all) {
      await S(q, new Function(`toggleSpecialCirc(${JSON.stringify(id)})`));
      const steps = await q.evaluate(id => circSteps(circById(id)).map(s => s.id), id);
      for (const sid of steps) await q.evaluate(([c, s]) => tickStep(c, s), [id, sid]);
      const done = await q.evaluate(id => circSteps(circById(id)).filter(s => stepDone(id, s.id)).length, id);
      check(done === steps.length, `pathway ${id}: every action ticks and logs`, `${done}/${steps.length}`);
      await S(q, new Function(`toggleSpecialCirc(${JSON.stringify(id)})`));
    }
    check(await S(q, () => activeCircs().length) === 0 && q.errs.length === 0, 'all pathways switch off cleanly with no page errors', q.errs.join(' | '));
    await q.click('#log-tab');
    check(q.errs.length === 0, 'event log renders all pathway entries');
  }
  // Laptop and phone layout with pathways running
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    const q = await fresh({ width: w, height: h });
    const fits = async () => S(q, () => document.documentElement.scrollHeight <= innerHeight + 1 &&
      ['left-column', 'main-panel', 'right-column', 'content-area'].every(id => { const e = document.getElementById(id); return !e || e.scrollHeight <= e.clientHeight + 2; }));
    check(await fits(), `${w}×${h}: start screen with the pathway button fits`);
    await q.click('#start-circs-btn'); await q.click('[data-circ="trauma"]'); await q.click('#guidance-tab');
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    check(await fits(), `${w}×${h}: trauma pathway running, no page scroll and side columns fit`);
    check(await q.locator('#rosc-btn').isVisible() && await S(q, () => { const b = document.getElementById('rosc-btn').getBoundingClientRect(); return b.bottom <= innerHeight; }), `${w}×${h}: ROSC button stays on screen with a pathway running`);
  }
  {
    const q = await fresh({ width: 390, height: 844 });
    const sb = await q.locator('#start-arrest-btn').boundingBox();
    check(sb && sb.y + sb.height < 844 && await q.isVisible('#start-circs-btn'), 'mobile: start button and pathway button on the first screen', JSON.stringify(sb));
    await q.click('#start-circs-btn'); await q.click('[data-circ="trauma"]'); await q.click('#guidance-tab');
    await q.click('#start-arrest-btn');
    check(!(await S(q, () => document.documentElement.scrollWidth > window.innerWidth)), 'mobile: no horizontal overflow with the trauma banner');
    const rb = await q.locator('#rhythm-vf-btn').boundingBox();
    check(rb && rb.y + rb.height < 844, 'mobile: rhythm buttons stay on the first screen with a pathway running', JSON.stringify(rb));
  }

  // --- Escaping of free text
  await p.fill('#custom-intervention-input', '<b>K+</b> 7.1');
  await p.click('#add-intervention-btn');
  check((await p.locator('#log-content').innerHTML()).includes('&lt;b&gt;K+'), 'notes are HTML-escaped');

  // --- Countdown to the rhythm / pulse check: spoken countdown, beeps and full-screen flash
  p = await fresh();
  await p.evaluate(() => { window.__said = []; voice.say = t => window.__said.push(t); });
  await p.click('#start-arrest-btn'); await p.click('#rhythm-pea-btn');
  const flash = () => p.evaluate(() => document.getElementById('check-flash').className);
  await p.clock.runFor(100000);
  check(!(await flash()).match(/warn|count|now/) && await p.isHidden('#check-banner'), 'no countdown alert early in the cycle');
  await p.clock.runFor(5300); // 14 s left
  check((await flash()).includes('warn') && (await text(p, '#check-banner-title')).includes('RHYTHM / PULSE CHECK IN'), 'amber warning 15 s before the check', await flash());
  await p.clock.runFor(5000); // 9 s left
  check((await flash()).includes('count'), 'red flashing in the last 10 s');
  // Freeze the page clock so a slow machine can't let the 0.6 s tap guard run out in real time before the tap below
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 50);
  await p.clock.runFor(10000);
  check((await flash()).includes('now') && (await text(p, '#check-banner-title')).includes('CHECK RHYTHM NOW'), 'flash + "check rhythm now" when the cycle ends');
  let said = await p.evaluate(() => window.__said);
  check(said.filter(t => t === 'Adrenaline due.').length === 1, 'adrenaline falling due is spoken once', JSON.stringify(said));
  said = said.filter(t => t !== 'Adrenaline due.');
  check(said[0].startsWith('Rhythm and pulse check in 15 seconds') && ['10', '5', '4', '3', '2', '1'].every(n => said.includes(n)) && said.at(-1).includes('Check rhythm now'), 'spoken countdown 15, 10, 5-1 then "check rhythm now"', JSON.stringify(said));
  await p.click('#rhythm-vf-btn');
  check(await S(p, () => state.currentStep) === 'ASSESS_RHYTHM', 'a tap in the first 0.6 s after the screen changes by itself is ignored');
  await p.clock.runFor(700); await p.clock.resume(); await p.click('#rhythm-vf-btn');
  check(!(await flash()).match(/warn|count|now/) && await p.isHidden('#check-banner'), 'alert clears once the rhythm is chosen');
  await p.click('#deliver-shock-btn'); await p.clock.runFor(110000); await p.click('#rosc-btn');
  check(!(await flash()).match(/warn|count|now/) && await p.isHidden('#check-banner'), 'alert clears on ROSC mid-countdown');
  // sound off: still flashes, but silent; choice is remembered
  await p.click('#rearrest-btn');
  await p.click('#sound-btn');
  check((await text(p, '#sound-btn')).includes('Off'), 'countdown sound can be turned off');
  await p.evaluate(() => { window.__said = []; });
  await p.click('#rhythm-asys-btn'); await p.clock.runFor(115000);
  check((await flash()).includes('count') && (await p.evaluate(() => window.__said.length)) === 0, 'sound off: flash only, nothing spoken');
  check(await p.evaluate(() => localStorage.getItem('resus-assist-sound')) === 'off', 'sound choice remembered');
  check(p.errs.length === 0, 'no page errors (countdown)', p.errs.join(' | '));
  // NLS: 5 s countdown to the heart-rate check
  p = await fresh();
  await p.evaluate(() => { localStorage.removeItem('resus-assist-sound'); });
  p = await fresh();
  await p.evaluate(() => { window.__said = []; voice.say = t => window.__said.push(t); });
  await p.click('button[data-mode="NEO"]'); await p.click('#start-arrest-btn'); await p.click('#neo-inflation-btn'); await p.click('#neo-hr-lt60-btn');
  await p.clock.runFor(24000);
  check(!(await flash()).match(/warn|count/), 'NLS: no alert 6 s before the check');
  await p.clock.runFor(2000);
  check((await flash()).includes('count') && (await text(p, '#check-banner-title')).includes('HEART RATE CHECK IN'), 'NLS: flashing 5 s before the heart-rate check');
  said = await p.evaluate(() => window.__said);
  check(said[0] === 'Heart rate check in 5 seconds.', 'NLS: spoken heart-rate check warning', JSON.stringify(said));

  // --- Laptop / PC screens: everything on one screen, no page scrolling
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    p = await fresh({ width: w, height: h });
    const fits = async () => S(p, () => document.documentElement.scrollHeight <= innerHeight + 1 &&
      ['left-column', 'main-panel', 'right-column', 'content-area'].every(id => { const e = document.getElementById(id); return !e || e.scrollHeight <= e.clientHeight + 2; }));
    await p.click('#start-arrest-btn');
    check(await fits(), `${w}×${h}: rhythm check fits without scrolling`);
    for (let i = 0; i < 3; i++) { await p.click('#rhythm-vf-btn'); await p.click('#deliver-shock-btn'); if (i < 2) await p.clock.runFor(121000); }
    await p.click('button[data-intervention="airway_ett"]');
    check(await fits(), `${w}×${h}: CPR with clinical actions fits without scrolling`);
    await p.clock.runFor(121000); await p.click('#rhythm-asys-btn'); await p.click('#rosc-btn');
    check(await fits(), `${w}×${h}: post-ROSC fits without scrolling`);
    p = await fresh({ width: w, height: h });
    await p.click('button[data-mode="PAEDS"]'); await p.fill('#input-age', '5'); await p.click('button[data-action="calc-age"]');
    check(await fits(), `${w}×${h}: paediatric start screen fits`);
    await p.click('#start-arrest-btn'); await p.click('#rhythm-asys-btn');
    check(await fits(), `${w}×${h}: paediatric CPR fits`, await S(p, () => `page +${document.documentElement.scrollHeight - innerHeight}; ` + ['left-column', 'main-panel', 'right-column', 'content-area'].map(id => { const e = document.getElementById(id); return e ? `${id} +${e.scrollHeight - e.clientHeight}` : ''; }).join(', ') + `; fonts ${getComputedStyle(document.body).fontFamily}`));
  }

  // --- December 2026 plan items 1 to 10: undo, Given buttons, old record question, age at Start, lidocaine, touch targets
  {
    // Undo a wrong rhythm choice, then a wrong shock
    let q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    check(await q.isVisible('#undo-btn') && (await text(q, '#undo-btn')).includes('PEA'), 'Undo offered after a rhythm choice', await text(q, '#undo-btn').catch(() => ''));
    await q.waitForTimeout(600); await q.click('#undo-btn');
    check(await S(q, () => [state.currentStep, state.cycleCount, state.isCprInProgress].join()) === 'ASSESS_RHYTHM,0,false', 'Undo goes back to the rhythm check', await S(q, () => [state.currentStep, state.cycleCount, state.isCprInProgress].join()));
    check(await S(q, () => state.log.filter(e => e.voided).length) === 2 && (await log(q)).some(m => m.startsWith('Correction: rhythm PEA')), 'Undo marks the entries as entered in error and logs a correction');
    check(await q.isHidden('#undo-btn'), 'Undo is single step');
    await q.waitForTimeout(600); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.click('button[data-drug="adrenaline"]');
    await q.waitForTimeout(600); await q.click('#undo-btn');
    check(await S(q, () => [state.currentStep, state.shocksDelivered, state.counts.shocks, state.counts.adrenaline].join()) === 'SHOCKABLE,0,0,1', 'Undo of a shock puts the shock count back and keeps a drug given since', await S(q, () => [state.currentStep, state.shocksDelivered, state.counts.shocks, state.counts.adrenaline].join()));
    await q.waitForTimeout(600); await q.click('#deliver-shock-btn');
    check(await S(q, () => state.counts.shocks) === 1 && await S(q, () => initialRhythm()) === 'VF', 'after Undo the record counts one shock and the first rhythm is VF', await S(q, () => initialRhythm()));
    await q.clock.runFor(121000);
    check(await q.isHidden('#undo-btn'), 'Undo is withdrawn at the next rhythm check');
    check(q.errs.length === 0, 'no page errors (undo)', q.errs.join(' | '));

    // "Given" inside the prompt, and lidocaine as the alternative
    q = await fresh();
    await q.click('#start-arrest-btn');
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn'); if (i < 2) await q.clock.runFor(121000); }
    let g = await text(q, '#guidance-content');
    check(g.includes('Give adrenaline') && g.includes('alternative: lidocaine 100 mg'), 'after the 3rd shock the prompt is amiodarone, with lidocaine 100 mg as a small-text alternative', g);
    await q.click('button[data-action="give"][data-drug="adrenaline"]');
    check(await S(q, () => state.counts.adrenaline) === 1 && (await log(q)).includes('Adrenaline 1 mg given'), 'Given in the adrenaline prompt logs the same dose as the drug button');
    check(!(await text(q, '#guidance-content')).includes('Give adrenaline'), 'adrenaline prompt clears after Given');
    await q.click('button[data-drug="lidocaine"]');
    check((await log(q)).some(m => m.includes('Lidocaine 100 mg')) && !(await text(q, '#guidance-content')).includes('Give amiodarone'), 'lidocaine 100 mg satisfies the anti-arrhythmic prompt');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    check((await text(q, '#guidance-content')).includes('Give lidocaine 50 mg'), 'after the 5th shock a lidocaine 50 mg dose is prompted when lidocaine was used first', await text(q, '#guidance-content'));
    await q.click('button[data-action="give"][data-drug="lidocaine"]');
    check(await S(q, () => state.counts.lidocaine) === 2 && await q.locator('button[data-drug="lidocaine"]').count() === 0, 'no third lidocaine dose is offered');
    await q.click('#end-arrest-btn'); await dialogChoose(q, 'Cancel').catch(() => {});
    check(q.errs.length === 0, 'no page errors (lidocaine)', q.errs.join(' | '));
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    check(await q.locator('button[data-drug="lidocaine"]').count() === 0, 'lidocaine is not offered in a non-shockable rhythm');

    // Paediatric: age typed without Calculate is used at Start; lidocaine 1 mg/kg; energy wording
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]'); await q.fill('#input-age', '5');
    await q.click('#start-arrest-btn');
    check(await S(q, () => [state.patientAge, state.patientWeight, state.weightSource].join()) === '5,18,estimated from age', 'age typed without Calculate is used when Start is pressed', await S(q, () => [state.patientAge, state.patientWeight, state.weightSource].join()));
    await q.click('#rhythm-vf-btn');
    check((await q.locator('button[data-drug="lidocaine"]').innerText()).includes('18 mg'), 'paediatric lidocaine is 1 mg/kg');
    check(await S(q, () => [paedsDoses(20).energyText, paedsDoses(40).energyText, paedsDoses(60).energyText].join(' | ')) === '80 J (4 J/kg) | 160 J (4 J/kg; no higher than the adult dose for this defibrillator, 120–200 J) | Adult dose, 120–200 J depending on the defibrillator (4 J/kg would be 240 J, above the adult dose)', 'paediatric energy wording from 30 kg', await S(q, () => [paedsDoses(20).energyText, paedsDoses(40).energyText, paedsDoses(60).energyText].join(' | ')));
    check(await S(q, () => paedsInfoLines().join(' ')).then(t => t.includes('(age/2 + 12, not RCUK)') && t.includes('ETT (RCUK chart): cuffed 4.5–5.0, uncuffed 5.0–5.5 mm; ~14.5 cm at lips')), 'tube sizes from the RCUK chart; the depth formula is labelled as not from RCUK');
    // January 2027: the depth is age/2 + 12 (it ran to 25.5 cm at 18 years), and the crystalloid limit in bleeding has a 1 litre cap
    check(await S(q, () => [1, 12, 14, 18].map(a => paedsDoses(30, a).tube.depth).join()) === '12.5,18.0,19.0,21.0' && await S(q, () => paedsDoses(5, 0.5).tube.depth) === null, 'tube depth is age/2 + 12 cm from 1 year (18 cm at 12, 21 cm at 18), none under 1 year', await S(q, () => [1, 12, 14, 18].map(a => paedsDoses(30, a).tube.depth).join()));
    check(await S(q, () => [paedsDoses(38, 12).tube.cuffed, paedsDoses(50, 14).tube.cuffed].join()) === '7.0–7.5,7.0–8.0', 'adult tube sizes from 12 years (RCUK chart)');
    check(await S(q, () => { const keep = state.wetflag; const out = []; [null, { weight: 18 }, { weight: 50 }, { weight: 70 }].forEach(w => { state.wetflag = w; out.push(kgDose(20, 'ml', 1000)); }); state.wetflag = keep; return out.join(' | '); }) === '20 ml/kg, max 1000 ml | 360 ml (20 ml/kg, max 1000 ml) | 1000 ml (20 ml/kg, max 1000 ml) | 1000 ml (20 ml/kg, max 1000 ml)', 'crystalloid in bleeding: 20 ml/kg, never more than 1 litre', await S(q, () => kgDose(20, 'ml', 1000)));
    q = await fresh();
    await q.click('button[data-mode="NEO"]');
    check(await S(q, () => neoInfoLines().join(' ')).then(t => t.includes('350 mcg = 3.5 ml of 1:10,000 (100 mcg/kg)')), 'newborn tracheal adrenaline 100 mcg/kg is shown', await S(q, () => neoInfoLines().join(' | ')));

    // An old unfinished record asks first; a recent one reopens by itself
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await S(q, () => { const s = JSON.parse(localStorage.getItem('resus-assist-session-v2')); s.savedAt = Date.now() - 45 * 60 * 1000; localStorage.setItem('resus-assist-session-v2', JSON.stringify(s)); window.onbeforeunload = null; });
    let q2 = await fresh({ keepStorageFrom: q.context() });
    check(await q2.isVisible('#app-dialog') && await S(q2, () => state.isArrestActive) === false && (await text(q2, '#app-dialog')).includes('45 min'), 'a record 45 minutes old is not reopened without asking', await text(q2, '#app-dialog').catch(() => ''));
    await dialogChoose(q2, 'New patient (start screen)');
    check(await q2.isVisible('#start-arrest-btn') && await q2.isVisible('button[data-action="resume-saved"]'), 'New patient leaves the start screen, with the old record still available to open');
    q2 = await fresh({ keepStorageFrom: q.context() });
    await dialogChoose(q2, 'Same patient – continue this record');
    check(await S(q2, () => state.isArrestActive && state.currentStep) === 'PERFORMING_CPR' && (await log(q2)).includes('Record reopened'), 'Same patient continues the record');
    check(q2.errs.length === 0, 'no page errors (old record)', q2.errs.join(' | '));

    // Touch targets on a phone
    q = await fresh({ width: 360, height: 640 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.click('button[data-drug="adrenaline"]');
    const small = await S(q, () => ['#reset-app-btn', '#sound-btn', '#metronome-btn', '#cycle-reset-btn', '#undo-btn', '#causes-checklist label']
      .flatMap(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).map(e => [sel, Math.round(e.getBoundingClientRect().height)])).filter(([, h]) => h < 44).map(x => x.join(':')));
    check(small.length === 0, 'phone: header buttons, cycle reset, Undo and reversible-cause boxes are at least 44 px tall', small.join(' '));
    const order = await S(q, () => document.getElementById('left-panel-combined').getBoundingClientRect().top < document.getElementById('patient-info-display').getBoundingClientRect().top || !document.getElementById('patient-info-display').offsetParent);
    check(order, 'phone: drug buttons come before the quick-reference panel');
  }

  // --- 4 am review quick wins: one ROSC button, plainer words, Undo away from End Arrest, dimmed drugs
  {
    const q = await fresh();
    check((await text(q, '#start-arrest-btn')).trim() === 'Start adult arrest' && (await text(q, '#pre-arrested-btn')).includes('Already in arrest'), 'start screen uses the plainer button words');
    await q.click('#start-arrest-btn');
    check(await q.isHidden('#rosc-btn') && await q.isVisible('#assess-rosc-btn'), 'rhythm check shows one ROSC button, in the guidance');
    await q.click('#log-tab');
    check(await q.isVisible('#rosc-btn'), 'ROSC stays reachable when the guidance tab is not showing');
    await q.click('#guidance-tab'); await q.click('#rhythm-vf-btn');
    check((await text(q, '#deliver-shock-btn')).includes('Shock 1 given') && await q.locator('#pad-note').count() === 1, 'shock button says what the tap records; pad placement shown before the first shock');
    await q.click('#deliver-shock-btn');
    check(await q.isVisible('#rosc-btn') && (await text(q, '#manual-check-btn')).includes('Check rhythm now'), 'during CPR the controls show ROSC and "Check rhythm now"');
    const gap = await S(q, () => { const u = document.getElementById('undo-btn').getBoundingClientRect(), e = document.getElementById('end-arrest-btn').getBoundingClientRect(); return [document.getElementById('timer-container').contains(document.getElementById('undo-btn')), Math.round(Math.abs(e.top - u.bottom))]; });
    check(gap[0] && gap[1] > 100, 'Undo sits in the timer card, well away from End Arrest', gap.join());
    check(await S(q, () => document.querySelector('button[data-drug="amiodarone"]').className.includes('drug-dim')) === false, 'amiodarone is not dimmed in a shockable rhythm');
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn');
    check(await q.locator('#pad-note').count() === 0, 'pad placement text is not repeated after the first shock');
    await q.click('button[data-action="shock-back"]'); await q.waitForTimeout(600); await q.click('#rhythm-asys-btn');
    check(await S(q, () => [...document.querySelectorAll('#interventions-buttons-grid button[data-drug]')].map(b => b.dataset.drug + (b.className.includes('drug-dim') ? ':dim' : '')).join()) === 'adrenaline,amiodarone:dim,fluids', 'amiodarone is dimmed in a non-shockable rhythm, adrenaline is not', await S(q, () => [...document.querySelectorAll('#interventions-buttons-grid button[data-drug]')].map(b => b.dataset.drug + (b.className.includes('drug-dim') ? ':dim' : '')).join()));
    await q.waitForTimeout(600); await q.click('#rosc-btn');
    check(await S(q, () => [...document.querySelectorAll('#interventions-buttons-grid button[data-drug]')].filter(b => b.className.includes('drug-dim')).map(b => b.dataset.drug).join()) === 'adrenaline,amiodarone', 'after ROSC the arrest drugs are dimmed but still there');
    check(q.errs.length === 0, 'no page errors (quick wins)', q.errs.join(' | '));
  }

  // --- "This cycle" reminders and the "Coming next" line (wording agreed 18 Dec 2026)
  {
    const q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    let g = await text(q, '#guidance-content');
    check(g.includes('Get IV or IO access') && g.includes('Airway: supraglottic airway or tracheal tube, with waveform capnography') && !g.includes('Coming next'), 'first cycle: access and airway reminders, nothing coming next yet', g);
    await q.click('button[data-intervention="access"]'); await q.click('button[data-intervention="airway_sga"]');
    g = await text(q, '#guidance-content');
    check(!g.includes('Get IV or IO access') && !g.includes('Airway: supraglottic'), 'reminders go once access and an airway are logged', g);
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    g = await text(q, '#guidance-content');
    check(g.includes('Coming next: After the next shock (3rd): adrenaline 1 mg and amiodarone 300 mg'), 'after the 2nd shock: coming next names the 3rd-shock drugs', g);
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.click('#interventions-buttons-grid button[data-drug="adrenaline"]'); await q.waitForTimeout(600); await q.click('#interventions-buttons-grid button[data-drug="amiodarone"]');
    g = await text(q, '#guidance-content');
    check(g.includes('Coming next: Adrenaline due again in about 3 min'), 'after adrenaline: coming next counts down to the next dose', g);
    await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    g = await text(q, '#guidance-content');
    check(g.includes('Coming next: After the next shock (5th): amiodarone 150 mg'), 'after the 4th shock: coming next names the second amiodarone dose', g);
    check(await S(q, () => document.querySelectorAll('#considerations li.this-cycle, #considerations li.coming-next').length) <= 3, 'never more than three extra lines');
    check(q.errs.length === 0, 'no page errors (coming next)', q.errs.join(' | '));
    const c = await fresh();
    await c.click('button[data-mode="PAEDS"]'); await c.fill('#input-weight', '20'); await c.locator('#input-weight').blur();
    await c.click('#start-arrest-btn'); await c.click('#rhythm-vf-btn'); await c.click('#deliver-shock-btn');
    await c.clock.runFor(121000); await c.click('#rhythm-vf-btn'); await c.click('#deliver-shock-btn');
    check((await text(c, '#guidance-content')).includes('After the next shock (3rd): adrenaline 200 mcg') && (await text(c, '#guidance-content')).includes('amiodarone 100 mg'), 'child: coming next uses the calculated doses', await text(c, '#guidance-content'));
  }

  // --- Phone arrest layout: fixed bar, one ROSC button, one countdown, cause chips, Re-arrest on top after ROSC
  {
    const H = 915;
    let q = await fresh({ width: 412, height: H });
    check(await q.isHidden('#phone-bar') && await q.isVisible('#practice-btn') && await q.isHidden('#reset-app-btn'), 'phone start screen: no bar, title row showing with Practice (New Patient appears once a record is open)');
    await q.click('#start-arrest-btn');
    check(await q.isVisible('#bar-rosc') && await q.isHidden('#assess-rosc-btn') && await q.isHidden('#rosc-btn') && await q.isHidden('#reset-app-btn'), 'phone rhythm check: one ROSC button (in the bar) and the title row folded away');
    await q.click('#rhythm-pea-btn');
    const lay = await S(q, () => { const r = id => document.getElementById(id).getBoundingClientRect(); return { bar: Math.round(r('phone-bar').bottom), big: !!document.getElementById('cpr-cycle-timer-large').offsetParent, small: document.getElementById('cpr-cycle-timer-small').offsetParent !== null, settingsIn: document.getElementById('controls-panel').contains(document.getElementById('settings-row')), table: !!document.getElementById('reversible-causes-container').offsetParent, actions: Math.round(r('considerations').top) }; });
    check(lay.bar === H && !lay.big && lay.small && lay.settingsIn && !lay.table, 'phone CPR: bar fixed at the bottom, one countdown, settings moved below the controls, cause table replaced', JSON.stringify(lay));
    check(lay.actions < 400, 'phone CPR: clinical actions start in the top half of the screen', String(lay.actions));
    check(await S(q, () => document.getElementById('bar-amiodarone').className.includes('drug-dim')), 'bar: amiodarone dimmed in a non-shockable rhythm');
    await q.waitForTimeout(600); await q.click('#bar-adrenaline');
    check(await S(q, () => state.counts.adrenaline) === 1 && (await log(q)).includes('Adrenaline 1 mg given') && (await text(q, '#bar-adrenaline')).includes('1'), 'bar: Adrenaline logs the same dose as the drug button and shows the count');
    await q.click('[data-chip-cause="Hypoxia"]');
    check(await q.isHidden('#app-dialog') && await S(q, () => !!state.reversiblesTreated.Hypoxia && !state.reversiblesLikely.Hypoxia) && (await log(q)).includes('Cause treated: Hypoxia') && (await text(q, '[data-chip-cause="Hypoxia"]')).includes('treated'), 'cause chip: one tap records treated');
    await q.waitForTimeout(600); await q.click('[data-chip-cause="Hypoxia"]');
    check(await S(q, () => !state.reversiblesTreated.Hypoxia) && (await log(q)).includes('Cause un-ticked (treated): Hypoxia') && !(await text(q, '[data-chip-cause="Hypoxia"]')).includes('treated'), 'cause chip: second tap undoes treated');
    await q.waitForTimeout(600); await q.click('#bar-more'); await q.waitForTimeout(700);
    check(await S(q, () => { const r = document.querySelector('button[data-intervention="airway_ett"]').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight - 84; }), 'bar: More brings the airway and drug buttons into view');
    await q.click('#bar-rosc');
    const post = await S(q, () => ({ outcome: state.outcome, bar: getComputedStyle(document.getElementById('phone-bar')).display !== 'none', re: Math.round(document.getElementById('bar-rearrest').getBoundingClientRect().top), end: Math.round(document.getElementById('bar-end').getBoundingClientRect().left - document.getElementById('bar-rearrest').getBoundingClientRect().right), drugs: !!document.getElementById('bar-adrenaline').offsetWidth, inPage: !!document.getElementById('rearrest-btn').offsetWidth, header: !!document.getElementById('reset-app-btn').offsetParent, open: document.querySelectorAll('details.rosc-sec[open]').length, secs: document.querySelectorAll('details.rosc-sec').length }));
    check(post.outcome === 'ROSC' && post.bar && !post.drugs && post.header, 'after ROSC the bar changes to Re-arrest and End, and the title row returns', JSON.stringify(post));
    check(post.re > H - 110 && !post.inPage && post.end >= 60, 'after ROSC on a phone, Re-arrest is in the bottom bar, with End well away from it', JSON.stringify(post));
    await q.waitForTimeout(600); await q.click('#bar-rearrest');
    check(await S(q, () => state.outcome) === 'ONGOING' && await q.isVisible('#bar-rosc'), 'bar Re-arrest restarts the arrest and brings the drug bar back');
    await q.waitForTimeout(600); await q.click('#rhythm-pea-btn'); await q.waitForTimeout(600); await q.click('#bar-rosc');
    check(post.secs === 5 && post.open === 0, 'after ROSC on a phone, the five care sections are closed headings');
    await q.click('details.rosc-sec summary');
    check(await S(q, () => document.querySelectorAll('details.rosc-sec[open]').length) === 1, 'a post-ROSC heading opens on a tap');
    check(q.errs.length === 0, 'no page errors (phone layout)', q.errs.join(' | '));

    q = await fresh({ width: 412, height: H });
    await q.click('button[data-mode="PAEDS"]'); await q.fill('#input-age', '5'); await q.click('button[data-action="calc-age"]');
    const sb = await q.locator('#start-arrest-btn').boundingBox();
    check(sb && sb.y + sb.height <= H && (await text(q, '#wetflag-results')).includes('18 kg – doses ready'), 'child start screen on a phone: Start stays on screen after Calculate', JSON.stringify(sb));
    await q.click('#start-arrest-btn');
    q = await fresh({ width: 412, height: H });
    await q.click('button[data-mode="PAEDS"]'); await q.click('#start-arrest-btn'); await q.click('#rhythm-asys-btn');
    check((await text(q, '#bar-adrenaline')).includes('enter weight'), 'child with no weight: the bar asks for the weight, no dose shown');
    q = await fresh({ width: 412, height: H });
    await q.click('button[data-mode="NEO"]'); await q.click('#start-arrest-btn');
    check(await q.isHidden('#bar-amiodarone') && (await text(q, '#bar-rosc')).includes('Stable') && await q.isVisible('#bar-adrenaline'), 'newborn bar: adrenaline and Stable, no amiodarone');
    check(q.errs.length === 0, 'no page errors (newborn bar)', q.errs.join(' | '));

    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    check(await q.isHidden('#phone-bar') && await q.isVisible('#rosc-btn') && await q.isVisible('#cpr-cycle-timer-large') && await S(q, () => document.getElementById('settings-row').parentElement.id !== 'controls-panel'), 'laptop layout is unchanged: no bar, controls ROSC, large countdown');
    await q.waitForTimeout(600); await q.click('#rosc-btn');
    check(await S(q, () => document.querySelectorAll('details.rosc-sec[open]').length) === 5, 'laptop: post-ROSC care sections are open');
  }

  // --- Review 21 Dec 2026: pinned timer, tablet layout, notes from the log, one-tap notes, fuller record
  {
    let q = await fresh({ width: 412, height: 915 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.waitForTimeout(600); await q.click('#deliver-shock-btn');
    await q.evaluate(() => window.scrollTo(0, 700));
    check(await S(q, () => Math.round(document.getElementById('timer-container').getBoundingClientRect().top)) === 0, 'phone: the timer stays pinned to the top when the page is scrolled');
    const tiny = await S(q, () => [...document.querySelectorAll('#left-panel-combined button, #left-panel-combined input, #controls-panel button')].filter(e => e.offsetParent !== null && !e.classList.contains('decrement-btn')).map(e => e.getBoundingClientRect()).filter(b => b.height < 43.5 || b.width < 43.5).length);
    check(tiny === 0, 'phone: every control in the drugs, notes and controls cards is at least 44 px', String(tiny));
    await q.click('#log-tab');
    check(await q.isVisible('#log-note-input') && await q.isVisible('#log-tools [data-quick-note]'), 'phone: the Event Log tab has a note box and one-tap notes');
    await q.fill('#log-note-input', 'K+ 6.9 on gas'); await q.click('#log-note-add');
    await q.waitForTimeout(600);
    await q.click('#log-tools [data-quick-note="Blood gas taken"]');
    await q.click('#log-tools [data-quick-note="Blood gas taken"]');
    let ql = await log(q);
    check(ql.filter(m => m === 'Note: Blood gas taken').length === 1 && ql.includes('Note: K+ 6.9 on gas'), 'notes from the log tab are logged once each', JSON.stringify(ql.slice(-4)));
    check((await q.locator('#log-list > div').first().innerText()).includes('Blood gas taken'), 'phone: the newest log line is first');
    await q.waitForTimeout(600);
    await q.click('#log-list [data-void-note] >> nth=0'); await dialogChoose(q, 'Mark as error');
    check(await S(q, () => state.log.some(e => e.message === 'Note: Blood gas taken' && e.voided) && state.log[state.log.length - 1].type === 'correction'), 'a note logged by mistake is marked entered in error, with a correction line');
    await q.waitForTimeout(600);
    await q.click('button[data-drug="adrenaline"]');
    const rec = await S(q, () => buildRecordText());
    check(rec.includes('RHYTHM CHECKS\nVF (T+') && rec.includes('NOTES LOGGED DURING THE EVENT') && /First shock/.test(rec) && /First adrenaline/.test(rec), 'record: rhythm checks, logged notes, first shock and first adrenaline', rec.slice(0, 700));
    await q.click('#view-summary-btn');
    check(await q.isVisible('#summary-rhythms') && (await text(q, '#summary-notes')).includes('K+ 6.9 on gas') && (await text(q, '#summary-content')).includes('First shock'), 'summary shows rhythm checks, logged notes and first shock');
    check(q.errs.length === 0, 'no page errors (notes and record)', q.errs.join(' | '));

    q = await fresh({ width: 915, height: 412 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.evaluate(() => window.scrollTo(0, 500));
    check(await S(q, () => { const t = document.getElementById('timer-container').getBoundingClientRect(), m = document.getElementById('main-panel').getBoundingClientRect(); return t.top >= 0 && t.bottom <= innerHeight && t.right <= m.left; }), 'phone on its side: the timer stays pinned in a left column beside the guidance');

    q = await fresh({ width: 1024, height: 690 });
    await q.click('#start-circs-btn'); await q.click('[data-circ="trauma"]'); await q.click('#guidance-tab');
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    const cut = await S(q, () => {
      const inside = (el, box) => { const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.right <= b.right + 1 && a.left >= b.left - 1; };
      const t = document.getElementById('timer-container'), c = document.getElementById('reversible-causes-container');
      return [document.getElementById('cpr-cycle-timer-small'), document.getElementById('protocol-badge')].filter(e => !inside(e, t)).length
        + [...c.querySelectorAll('input')].filter(e => !inside(e, c)).length
        + [...document.querySelectorAll('[data-banner="trauma"] button[data-step]')].filter(b => b.scrollWidth > b.clientWidth + 1).length;
    });
    check(cut === 0, 'tablet on its side (1024 px): timer, reversible cause boxes and trauma buttons are not cut off', String(cut));
    check(await S(q, () => document.documentElement.scrollHeight <= window.innerHeight), 'tablet on its side: no page scrolling');
    await q.click('#log-tab');
    check(await q.isHidden('#log-tools') && await q.isVisible('#quick-notes [data-quick-note]'), 'laptop and tablet: one-tap notes sit beside the note box, not in the log');
    const lidoBadge = await (async () => { const r = await fresh(); await r.click('#start-arrest-btn'); await r.click('#rhythm-vf-btn'); await r.waitForTimeout(600); await r.click('#deliver-shock-btn'); await r.click('button[data-drug="lidocaine"]'); return S(r, () => getComputedStyle(document.querySelector('button[data-drug="lidocaine"] .decrement-btn')).color); })();
    check(lidoBadge !== 'rgb(255, 255, 255)', 'the lidocaine undo mark is visible (it was white on white)', lidoBadge);
  }

  // --- Share button and back-timing of a late entry
  {
    let q = await fresh();
    await q.evaluate(() => { window.__shared = null; navigator.share = async d => { window.__shared = d; }; });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.clock.runFor(200000);
    await q.click('#rhythm-pea-btn');
    await q.click('button[data-drug="adrenaline"]');
    const t0 = await S(q, () => state.log.find(e => e.key === 'adrenaline').t);
    await q.click('#log-tab');
    await q.waitForTimeout(600);
    await q.click('#log-list [data-earlier] >> nth=0'); await q.waitForTimeout(600);
    check((await q.locator('#app-dialog-buttons button').allInnerTexts()).join('|') === '1 min|2 min|Cancel', 'back-timing offers only the amounts that fit before the start', (await q.locator('#app-dialog-buttons button').allInnerTexts()).join('|'));
    await dialogChoose(q, '1 min'); await q.waitForTimeout(600);
    await q.click('#log-list [data-earlier] >> nth=0'); await q.waitForTimeout(600);
    await dialogChoose(q, '1 min'); await q.waitForTimeout(600);
    const adr = await S(q, () => { const e = state.log.find(x => x.key === 'adrenaline'); return { t: e.t, loggedAt: e.loggedAt, fixes: state.log.filter(x => x.type === 'correction' && x.message.startsWith('Time corrected')).length, msg: state.log.find(x => x.message.startsWith('Time corrected')).message }; });
    check(adr.t === t0 - 120000 && adr.loggedAt === t0 && adr.fixes === 1, 'a late entry can be moved back more than once; the logged time is kept and there is one correction line', JSON.stringify(adr));
    check(await S(q, () => { const l = [...document.querySelectorAll('#log-list > div')].map(d => d.textContent); const a = l.findIndex(x => x.includes('Adrenaline 1 mg given')), r = l.findIndex(x => x.includes('CPR cycle 2 started')); return a >= 0 && r >= 0 && a < r; }), 'the log is shown in order of event time, so a back-timed dose moves up');
    check((await text(q, '#timer-subline')).includes('last 02:0'), 'the adrenaline clock counts from the corrected time', await text(q, '#timer-subline'));
    check(await q.locator('#log-list [data-earlier]').count() === 1, 'only drug, shock, airway, access, note and ROSC lines can be back-timed');
    const rec = await S(q, () => buildRecordText());
    check(rec.includes('(time corrected; logged '), 'the record marks a corrected time');
    await q.click('#view-summary-btn');
    check(await q.isVisible('#share-record-btn'), 'Share shows where the device can share');
    await q.click('#share-record-btn');
    check(await S(q, () => !!window.__shared && window.__shared.text.startsWith('RESUSCITATION RECORD')), 'Share passes the full record text');
    q = await fresh();
    await q.evaluate(() => { try { delete Navigator.prototype.share; } catch (e) {} navigator.share = undefined; });
    await q.click('#start-arrest-btn'); await q.click('#view-summary-btn');
    check(await q.isHidden('#share-record-btn'), 'no Share button where the device cannot share');
    await q.evaluate(() => { window.__sent = null; window.ResusAndroid = { share: t => { window.__sent = t; } }; });
    await q.click('#summary-modal button:has-text("Close")'); await q.click('#view-summary-btn');
    await q.click('#share-record-btn');
    check(await S(q, () => typeof window.__sent === 'string' && window.__sent.includes('RESUSCITATION RECORD')), 'Android app: Share goes through the app');
    check(q.errs.length === 0, 'no page errors (share and back-timing)', q.errs.join(' | '));
  }

  // --- Committee safety fixes (December 2026)
  {
    // ROSC pressed by mistake can be taken back for 30 s, and the cycle carries on where it was
    let q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.clock.runFor(30000);
    const before = await S(q, () => ({ step: state.currentStep, ends: state.cycleEndsAt, cycles: state.cprCycles }));
    await q.click('#rosc-btn');
    check(await S(q, () => state.currentStep) === 'POST_ROSC' || await S(q, () => !!state.roscTime), 'ROSC recorded');
    check((await text(q, '#undo-btn')).includes('Undo ROSC') && await q.isVisible('#undo-btn'), 'Undo ROSC offered after ROSC');
    await q.clock.runFor(5000);
    await q.click('#undo-btn');
    const after = await S(q, () => ({ step: state.currentStep, ends: state.cycleEndsAt, cycles: state.cprCycles }));
    check(after.step === before.step && after.ends === before.ends && after.cycles === before.cycles, 'Undo ROSC puts the arrest back with the same cycle timer', JSON.stringify([before, after]));
    check(await S(q, () => state.log.some(e => e.voided && /ROSC/.test(e.message))), 'the mistaken ROSC line is kept in the log, marked as an error');
    await q.clock.runFor(1000);
    await q.click('#rosc-btn'); await q.clock.runFor(31000);
    check(await q.isHidden('#undo-btn') || !(await text(q, '#undo-btn')).includes('Undo ROSC'), 'Undo ROSC goes after 30 seconds');
    check(q.errs.length === 0, 'no page errors (undo ROSC)', q.errs.join(' | '));

    // A finished record is never overwritten without being kept
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.click('#interventions-buttons-grid button[data-drug="adrenaline"]'); await q.clock.runFor(1000);
    const firstStart = await S(q, () => state.startTime);
    await q.click('#reset-app-btn'); await dialogChoose(q, 'Close record');
    check(await S(q, () => loadArchive().length) === 1, 'New Patient keeps the closed record on the device');
    check(await S(q, () => state.mode) === 'ADULT' && await S(q, () => sound.on), 'New Patient starts as Adult with sound on');
    check(await q.isVisible('#earlier-records'), 'start screen lists earlier records');
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.clock.runFor(1000);
    const ctx2 = q.context(); const q2 = await fresh({ keepStorageFrom: ctx2 });
    check(await S(q2, () => !!pendingRestore || !!state.startTime), 'second record is still there after a reload');
    await q2.click('#reset-app-btn'); await dialogChoose(q2, 'Close record');
    check(await S(q2, () => loadArchive().length) === 2, 'both closed records are kept');
    await q2.click('#earlier-records summary');
    await q2.locator(`[data-action="open-archived"][data-start="${firstStart}"]`).click();
    const opened = await S(q2, () => state.startTime);
    check(opened === firstStart, 'an earlier record can be opened again', JSON.stringify([opened, firstStart]));
    check(await S(q2, () => loadArchive().length) === 1 && await S(q2, () => state.counts.adrenaline) === 1, 'the opened record has its doses and leaves the other one stored');
    check(q2.errs.length === 0, 'no page errors (earlier records)', q2.errs.join(' | '));

    // An unanswered rhythm check keeps asking, and counts how overdue it is
    q = await fresh();
    await q.evaluate(() => { window.__said = []; const o = voice.say.bind(voice); voice.say = (t, u) => { window.__said.push(t); return o(t, u); }; });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.clock.runFor(121000);
    check(await S(q, () => state.currentStep) === 'ASSESS_RHYTHM' && await S(q, () => !!state.checkDueAt), 'cycle end records when the check fell due');
    await q.clock.runFor(45000);
    const od = await text(q, '#timer-container');
    check(/overdue/i.test(od) && /\+0:4\d|\+00:4\d/.test(od), 'timer shows the rhythm check as overdue with a count-up', od.replace(/\s+/g, ' ').slice(0, 160));
    check(await S(q, () => window.__said.filter(t => /overdue/i.test(t)).length) >= 1, 'overdue rhythm check is spoken again');
    await q.click('#rhythm-pea-btn');
    check(await S(q, () => state.checkDueAt) === null && !/overdue/i.test(await text(q, '#timer-container')), 'overdue state clears when the rhythm is chosen');
    check(q.errs.length === 0, 'no page errors (overdue check)', q.errs.join(' | '));

    // Phone: the left edge of a drug button records a dose (no hidden "remove" zone), and Undo is offered instead
    q = await fresh({ width: 412, height: 915 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.click('#bar-adrenaline'); await q.clock.runFor(700);
    check(await S(q, () => state.counts.adrenaline) === 1, 'phone: adrenaline logged from the bar');
    check(await q.isVisible('#toast-action') && (await text(q, '#toast-action')).includes('Undo'), 'a toast with Undo follows a logged dose');
    await q.click('#toast-action');
    check(await S(q, () => state.counts.adrenaline) === 0 && await S(q, () => state.log.some(e => e.voided && /Adrenaline/.test(e.message))), 'Undo on the toast voids the dose');
    await q.clock.runFor(700);
    await q.click('#bar-more').catch(() => {});
    const ab = await q.locator('#interventions-buttons-grid button[data-drug="adrenaline"]').boundingBox();
    if (ab) {
      const adr = () => q.locator('#interventions-buttons-grid button[data-drug="adrenaline"]');
      await q.clock.runFor(700); await adr().click({ position: { x: 8, y: 20 } }); await q.clock.runFor(700);
      await adr().click({ position: { x: 8, y: 20 } });
      check(await S(q, () => state.counts.adrenaline) === 2, 'phone: two taps on the left edge of the adrenaline button log two doses, none removed', String(await S(q, () => state.counts.adrenaline)));
    }
    check(q.errs.length === 0, 'no page errors (undo toast)', q.errs.join(' | '));

    // "error" on a log line voids a dose and the warning that came with it
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.click('#deliver-shock-btn');
    await q.click('#interventions-buttons-grid button[data-drug="amiodarone"]');
    check(/before the 3rd shock/.test(await text(q, '#toast-text')), 'early amiodarone says it was logged before the 3rd shock', await text(q, '#toast-text'));
    const warned = await S(q, () => state.log.filter(e => e.warnFor).length);
    await q.click('#log-tab'); await q.locator('[data-void-entry]:visible').first().click();
    check(await S(q, () => state.counts.amiodarone) === 0, 'log "error" link removes the dose from the count');
    check(warned === 0 || await S(q, () => state.log.filter(e => e.warnFor).every(e => e.voided)), 'the warning attached to a voided dose is voided too');
    check(q.errs.length === 0, 'no page errors (void entry)', q.errs.join(' | '));

    // A tap that lands just as the screen changes by itself is ignored; the same tap a moment later counts
    q = await fresh({ width: 412, height: 915 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.clock.runFor(120500);
    const n0 = await S(q, () => state.log.length);
    await q.mouse.click(206, 300);
    check(await S(q, () => state.log.length) === n0 && await S(q, () => state.currentStep) === 'ASSESS_RHYTHM', 'tap in the first 0.6 s after the cycle ends does nothing');
    check(await S(q, () => window.scrollY) === 0, 'cycle end scrolls the phone to the top');

    // Suggested pathway is a strip in the page, not a dialog over the screen
    q = await fresh({ width: 412, height: 915 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.locator('#cause-chips button').first().click();
    check(await q.isHidden('#app-dialog') && await q.locator('#path-offer').count() === 0, 'phone: tapping a cause chip opens no dialog and no pathway question');
    // A pathway question already showing for a cause (ticked likely on a wider screen) closes when that cause is marked treated
    await S(q, () => { state.reversiblesLikely.Hypovolaemia = true; offerPathwaysFor('Hypovolaemia'); });
    check(await q.locator('#path-offer').count() === 1, 'phone: likely Hypovolaemia shows the pathway question');
    await q.click('[data-chip-cause="Hypovolaemia"]');
    check(await q.locator('#path-offer').count() === 0 && await S(q, () => !!state.reversiblesTreated.Hypovolaemia), 'phone: one tap on the chip marks it treated and closes the pathway question');
    await S(q, () => { state.reversiblesLikely.Toxins = true; offerPathwaysFor('Toxins'); });
    await q.click('#path-offer [data-action="offer-dismiss"]');
    check(await q.locator('#path-offer').count() === 0, '"No pathway" removes the strip');
    check(q.errs.length === 0, 'no page errors (pathway strip)', q.errs.join(' | '));

    // Child with no weight: "Given" in the prompt still logs the dose
    q = await fresh();
    await q.click('button[data-mode="PAEDS"]');
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    await q.locator('[data-action="give"]').first().click();
    check(await S(q, () => state.counts.adrenaline) === 1, 'child, no weight: Given logs adrenaline');
    check(q.errs.length === 0, 'no page errors (child no weight)', q.errs.join(' | '));

    // Typing a weight then tapping Start straight away starts the arrest on that one tap
    q = await fresh({ width: 412, height: 915 });
    await q.click('button[data-mode="PAEDS"]');
    await q.locator('#input-weight').pressSequentially('20');
    await q.click('#start-arrest-btn');
    check(await S(q, () => !!state.startTime) && await S(q, () => Number(state.patientWeight)) === 20, 'child: Start works on the first tap after typing a weight', JSON.stringify(await S(q, () => [state.startTime, state.patientWeight])));

    // Newborn, chest not moving: the button to carry on is on screen without scrolling
    q = await fresh({ width: 412, height: 915 });
    await q.click('button[data-mode="NEO"]'); await q.click('#start-arrest-btn');
    await q.clock.runFor(700); await q.click('#neo-inflation-btn'); await q.clock.runFor(700);
    const cnm = q.locator('#neo-chest-btn');
    if (await cnm.count()) {
      await cnm.click(); await q.clock.runFor(700);
      const rb = await q.locator('button:has-text("Inflation breaths repeated")').first().boundingBox();
      const sy = await S(q, () => window.scrollY);
      check(rb && rb.y + rb.height <= 915 - 70 && rb.y >= 0, 'newborn chest not moving: "Inflation breaths repeated" is on screen', JSON.stringify([rb, sy]));
    } else check(false, 'newborn: Chest not moving button found');
    check(q.errs.length === 0, 'no page errors (newborn chest)', q.errs.join(' | '));

    // Sound off shows beside the timer; a failed screen lock is said out loud on the page
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn');
    check(await q.isHidden('#mute-chip'), 'no "Sound off" chip while sound is on');
    await q.click('#sound-btn');
    check(await q.isVisible('#mute-chip'), '"Sound off" chip shows beside the timer when muted');
    await q.click('#mute-chip');
    check(await S(q, () => sound.on) && await q.isHidden('#mute-chip'), 'tapping the chip turns sound back on');
    await q.evaluate(() => { wakeFailed = true; updateWakeWarning(); });
    check(await q.isVisible('#wake-warning'), 'warning shows when the screen cannot be kept awake');
    check(q.errs.length === 0, 'no page errors (sound chip)', q.errs.join(' | '));
  }

  // --- Committee phone fixes (December 2026)
  {
    const th = q => S(q, () => Math.round(document.getElementById('timer-container').getBoundingClientRect().height));
    let q = await fresh({ width: 412, height: 915 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.clock.runFor(700);
    await q.click('#deliver-shock-btn'); await q.clock.runFor(700);
    const h1 = await th(q);
    await q.click('#bar-adrenaline'); await q.clock.runFor(7000);
    const h2 = await th(q);
    await q.click('#bar-more'); await q.clock.runFor(500);
    const sh = await S(q, () => { const r = document.querySelector('button[data-intervention="airway_ett"]').getBoundingClientRect(), bar = document.getElementById('phone-bar').getBoundingClientRect(); return { open: document.body.classList.contains('sheet-open'), y: scrollY, ok: r.top > 0 && r.bottom < bar.top }; });
    check(sh.open && sh.y === 0 && sh.ok, 'phone: More opens a sheet over the guidance without scrolling the page', JSON.stringify(sh));
    check(await q.isVisible('#sheet-check-btn'), 'sheet has "Check rhythm now"');
    await q.clock.runFor(100000);
    check((await text(q, '#timer-alert')).includes('NEXT COMPRESSOR READY') && await q.isHidden('#check-banner'), 'phone: countdown message is in the timer card, no banner over the tabs');
    const h3 = await th(q);
    await q.clock.runFor(15000);
    check(await S(q, () => !document.body.classList.contains('sheet-open') && state.currentStep === 'ASSESS_RHYTHM'), 'the sheet closes itself at the rhythm check');
    await q.clock.runFor(200000);
    const h4 = await th(q);
    check(h1 === h2 && h2 === h3 && h3 === h4, 'phone: the timer card keeps one height (Undo, adrenaline line, countdown, adrenaline due)', JSON.stringify([h1, h2, h3, h4]));
    await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    await q.click('#bar-more'); await q.clock.runFor(700); await q.click('#sheet-check-btn');
    check(await S(q, () => state.currentStep) === 'ASSESS_RHYTHM' && await S(q, () => !document.body.classList.contains('sheet-open')), 'sheet: Check rhythm now goes to the rhythm check');
    await q.clock.runFor(700); await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    const gb = await q.locator('[data-action="give"]').first().boundingBox();
    check(gb && gb.height >= 48 && /adrenaline/.test(await q.locator('[data-action="give"]').first().innerText()), 'phone: "Given" in a prompt is 48 px high and names the drug', JSON.stringify(gb));
    await q.click('#log-tab'); await q.focus('#log-note-input');
    check(await S(q, () => getComputedStyle(document.getElementById('phone-bar')).display) === 'none', 'phone: the bar hides while a note is typed');
    await q.evaluate(() => document.activeElement.blur());
    check(await S(q, () => getComputedStyle(document.getElementById('phone-bar')).display) !== 'none', 'and comes back afterwards');
    check(q.errs.length === 0, 'no page errors (phone fixes)', q.errs.join(' | '));

    q = await fresh({ width: 360, height: 640 });
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.clock.runFor(700);
    const sb = await S(q, () => { const r = document.getElementById('deliver-shock-btn').getBoundingClientRect(), bar = document.getElementById('phone-bar').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(bar.top)]; });
    check(sb[0] > 0 && sb[1] < sb[2], 'small phone (360×640): the shock button is fully on screen above the bar', JSON.stringify(sb));
    check(await S(q, () => [...document.querySelectorAll('#phone-bar button')].every(b => b.scrollWidth <= b.clientWidth + 1)), 'small phone: bar labels fit their buttons');
  }

  // --- Committee scribe and record fixes (December 2026)
  {
    let q = await fresh({ width: 1366, height: 768 });
    await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    const t0 = await S(q, () => state.startTime);
    check(await q.isVisible('#cpr-ago'), 'first rhythm check offers "CPR started N min ago"');
    check(await S(q, () => document.documentElement.scrollHeight <= innerHeight), '1366×768: the first rhythm check still fits with that row');
    await q.click('[data-action="cpr-ago"][data-mins="3"]'); await q.clock.runFor(700);
    check(await S(q, () => state.startTime) === t0 - 180000 && await S(q, () => state.recordStartedAt) === t0 && (await text(q, '#total-elapsed-time')).startsWith('03:0'), 'choosing 3 min ago moves the arrest clock back 3 minutes and keeps the time the record began');
    await q.click('[data-action="cpr-ago"][data-mins="5"]'); await q.clock.runFor(700);
    check(await S(q, () => state.startTime) === t0 - 300000, 'the choice can be changed (5 min ago counts from the record start, not from the last choice)');
    await q.click('#rhythm-vf-btn'); await q.clock.runFor(700); await q.click('#deliver-shock-btn'); await q.clock.runFor(700);
    let rec = await S(q, () => buildRecordText());
    check(rec.includes('CPR started (time entered, not observed)') && rec.includes('Record started') && rec.includes('T+ = time since CPR started (entered time)'), 'record: entered CPR start, record start and what T+ means', rec.slice(0, 500));
    // dialogs and the keyboard
    await q.click('#log-tab'); await q.clock.runFor(700);
    await q.locator('#log-list [data-earlier]').first().click(); await q.clock.runFor(700);
    check(await S(q, () => document.getElementById('app-container').inert && document.getElementById('app-dialog').contains(document.activeElement)), 'an open dialog takes the focus and makes the page behind it inert');
    const n0 = await S(q, () => state.log.length);
    await q.keyboard.press('Enter'); await q.keyboard.press('Tab');
    check(await S(q, () => state.log.length) === n0 && await S(q, () => document.getElementById('app-dialog').contains(document.activeElement)), 'Enter on a newly opened dialog does nothing, and Tab stays inside it');
    await q.keyboard.press('Escape');
    check(await q.isHidden('#app-dialog') && await S(q, () => !document.getElementById('app-container').inert), 'Escape cancels the dialog and frees the page');
    await q.clock.runFor(700);
    await q.locator('#log-list [data-earlier]').first().click(); await q.clock.runFor(700); await dialogChoose(q, '5 min'); await q.clock.runFor(700);
    check(await S(q, () => { const e = state.log.find(x => x.type === 'shock'); return e.loggedAt - e.t; }) === 300000, 'a shock can be back-timed, by 5 minutes in one go');
    await q.click('#view-summary-btn'); await q.keyboard.press('Tab'); await q.keyboard.press('Tab'); await q.keyboard.press('Tab');
    check(await S(q, () => document.getElementById('summary-modal').contains(document.activeElement)), 'Tab stays inside the open record');
    check(await S(q, () => getComputedStyle(document.querySelector('.summary-log')).maxHeight) === 'none', 'laptop: the full log in the record has no second scroll box');
    check(await S(q, () => { const el = [...document.querySelectorAll('.print-only')].find(x => /Scribe/.test(x.textContent)); return !!el && getComputedStyle(el).display === 'none' && /Scribe \/ recorded by/.test(el.textContent) && /Team leader: name and signature/.test(el.textContent); }), 'the printed record has a "to complete by hand" form (hidden on screen)');
    await q.keyboard.press('Escape');
    check(await q.isHidden('#summary-modal'), 'Escape closes the record');
    // one-tap note chip does not repeat on Enter
    await q.click('#guidance-tab'); await q.clock.runFor(700);
    const notes0 = await S(q, () => state.log.filter(e => e.type === 'note').length);
    await q.locator('#quick-notes [data-quick-note]').first().click(); await q.clock.runFor(2000);
    await q.keyboard.press('Enter'); await q.keyboard.press('Space');
    check(await S(q, () => state.log.filter(e => e.type === 'note').length) === notes0 + 1, 'a one-tap note is logged once; Enter or Space afterwards does not repeat it');
    // a typed note survives a reload
    await q.fill('#custom-intervention-input', 'K 6.9 on gas'); await q.clock.runFor(700);
    const q2 = await fresh({ keepStorageFrom: q.context() });
    check(await q2.inputValue('#custom-intervention-input') === 'K 6.9 on gas', 'a note typed but not yet added survives a reload');
    check(q.errs.length === 0 && q2.errs.length === 0, 'no page errors (record fixes)', q.errs.concat(q2.errs).join(' | '));

    // ROSC logged late can be moved back; time in arrest follows
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.clock.runFor(100000);
    await q.click('#rosc-btn'); await q.clock.runFor(40000);
    const r0 = await S(q, () => state.roscTimes[0]);
    await q.click('#log-tab'); await q.clock.runFor(700);
    await q.locator('#log-list > div:has-text("ROSC achieved") [data-earlier]').click(); await q.clock.runFor(700); await dialogChoose(q, '1 min'); await q.clock.runFor(700);
    check(await S(q, () => state.roscTimes[0]) === r0 - 60000 && (await text(q, '#total-elapsed-time')).startsWith('00:4'), 'ROSC logged late: moving it back 1 min shortens the time in arrest to match', `${await text(q, '#total-elapsed-time')} r0=${r0} now=${JSON.stringify(await S(q, () => state.roscTimes))}`);

    // handover: CPR started N minutes ago
    q = await fresh();
    await q.click('#pre-arrested-btn'); await q.fill('#pre-cpr-ago', '12'); await q.click('#continue-from-pre-arrest-btn'); await q.clock.runFor(700);
    check((await text(q, '#total-elapsed-time')).startsWith('12:0') && await S(q, () => state.startEntered), 'handover: "CPR started 12 minutes ago" sets the arrest clock');

    // newborn: a wrong heart-rate choice can be undone
    q = await fresh();
    await q.click('button[data-mode="NEO"]'); await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#neo-inflation-btn'); await q.clock.runFor(700);
    await q.click('#neo-hr-lt60-btn'); await q.clock.runFor(700);
    check(await q.isVisible('#undo-btn') && (await text(q, '#undo-btn')).includes('HR < 60'), 'newborn: Undo is offered after a heart-rate choice');
    await q.click('#undo-btn'); await q.clock.runFor(700);
    check(await S(q, () => state.currentStep) === 'ASSESS_RHYTHM' && await S(q, () => state.log.some(e => e.voided && e.rhythm === 'HR < 60')), 'newborn: Undo goes back to the heart-rate choice and marks the line as an error');
    check(q.errs.length === 0, 'no page errors (newborn undo)', q.errs.join(' | '));

    // an earlier rhythm line can be marked as an error in the record once Undo has gone
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.clock.runFor(121000); await q.click('#rhythm-vf-btn'); await q.clock.runFor(700);
    await q.click('#log-tab'); await q.clock.runFor(700);
    check(await q.locator('#log-list > div:has-text("Rhythm: PEA") [data-void-entry]').count() === 1 && await q.locator('#log-list > div:has-text("Rhythm: VF") [data-void-entry]').count() === 0, 'log: an earlier rhythm line has "error"; the current one is corrected with Undo');
    await q.locator('#log-list > div:has-text("Rhythm: PEA") [data-void-entry]').click();
    check(await S(q, () => rhythmChecks().join(' ')).then(s => !s.includes('PEA') && s.includes('VF')), 'the voided rhythm leaves the record\'s rhythm list');

    // touch tablet in the three-column layout: finger-sized targets
    const tctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
    const tp = await tctx.newPage(); tp.setDefaultTimeout(5000); await tp.clock.install(); await tp.goto(url);
    await tp.click('#start-arrest-btn'); await tp.clock.runFor(700); await tp.click('#rhythm-pea-btn'); await tp.clock.runFor(700);
    const small = await tp.evaluate(() => [...document.querySelectorAll('#app-container button')].filter(el => el.offsetWidth && el.getBoundingClientRect().height < 40).map(el => (el.id || el.textContent.trim().slice(0, 20)) + ':' + Math.round(el.getBoundingClientRect().height)));
    check(small.length === 0, 'touch tablet (1024 px): no button under 40 px high during CPR', small.join(', '));
    await tctx.close();
  }

  // --- Committee visibility and accessibility fixes (December 2026)
  {
    const lum = c => { const v = c.match(/\d+/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const WHITE = 'rgb(255, 255, 255)';
    let q = await fresh({ width: 1366, height: 768 });
    check(await S(q, () => [...document.querySelectorAll('.mode-btn')].every(b => getComputedStyle(b).opacity === '1') && document.querySelectorAll('.mode-btn[aria-pressed="true"]').length === 1), 'start screen: the three mode buttons are all full strength, and one is marked as chosen');
    const modeC = await S(q, () => [...document.querySelectorAll('.mode-btn')].map(b => getComputedStyle(b).backgroundColor));
    check(modeC.every(c => ratio(c, WHITE) >= 4.5), 'mode buttons: white text at 4.5:1 or better on all three', modeC.map(c => ratio(c, WHITE).toFixed(2)).join(', '));
    await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    const hC = await S(q, () => getComputedStyle(document.querySelector('#guidance-content h2')).color);
    check(ratio(hC, WHITE) >= 7, '"Assess Rhythm" heading is dark text (was yellow on white)', ratio(hC, WHITE).toFixed(2));
    check(await S(q, () => document.getElementById('guidance-tab').getAttribute('aria-selected') === 'true' && document.getElementById('log-tab').getAttribute('role') === 'tab' && document.getElementById('main-tabs').getAttribute('role') === 'tablist'), 'tabs are announced as tabs, with the selected one marked');
    await q.evaluate(() => { window.__beeps = []; const o = audio.beep.bind(audio); audio.beep = (f, ...r) => { if (f !== 1000) window.__beeps.push(f); return o(f, ...r); }; });
    await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    await q.waitForTimeout(400); // the button's colour change is animated
    check(await S(q, () => { const c = document.getElementById('end-arrest-btn').classList; return c.contains('bg-white') && c.contains('border-red-600') && !c.contains('bg-red-600'); }), 'End Arrest is a white button with a red border, unlike the green ROSC button');
    const tC = await S(q, () => getComputedStyle(document.getElementById('cpr-cycle-timer-large')).color);
    check(ratio(tC, WHITE) >= 4.5, 'laptop: the big countdown is 4.5:1 or better on white (was 2.28:1)', ratio(tC, WHITE).toFixed(2));
    const pS = await S(q, () => { const el = [...document.querySelectorAll('#guidance-content li')].find(l => /Give adrenaline/.test(l.textContent)); return el ? parseFloat(getComputedStyle(el).fontSize) : 0; });
    check(pS >= 28, 'laptop: "Give adrenaline" is at least 28 px', String(pS));
    check(await S(q, () => document.documentElement.scrollHeight <= innerHeight), '1366×768: CPR screen still fits with the larger prompt');
    await q.clock.runFor(110000);
    check(await S(q, () => document.getElementById('check-banner').getAttribute('aria-hidden') === 'true' && /soon/.test(document.getElementById('sr-announce').textContent)), 'screen reader: the countdown is announced once ("soon"), not every second');
    await q.clock.runFor(9500);
    const beeps = (await S(q, () => window.__beeps)).filter(f => f === 1480 || f === 1760 || f === 990 || f === 1320);
    check(await S(q, () => voice.ok) ? beeps.length === 4 && beeps.every(f => f === 1480) : beeps.length >= 9 && beeps.every(f => f >= 1400), 'countdown: no beep on top of a spoken second, and beeps are pitched clear of the metronome', JSON.stringify(beeps));
    await q.clock.runFor(1500);
    check(await S(q, () => document.getElementById('sr-announce').textContent) === 'Check rhythm now', 'screen reader: "Check rhythm now" is announced');
    check(q.errs.length === 0, 'no page errors (visibility)', q.errs.join(' | '));

    // pathway open on a laptop: the countdown in the timer card grows to 64 px
    q = await fresh({ width: 1366, height: 768 });
    await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    await q.evaluate(() => { state.specialCircs.anaphylaxis = true; });
    await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    const ts = await S(q, () => ({ open: activeCircs().length, size: parseFloat(getComputedStyle(document.getElementById('cpr-cycle-timer-small')).fontSize), fit: document.documentElement.scrollHeight <= innerHeight, r: document.getElementById('cpr-cycle-timer-small').getBoundingClientRect().right, c: document.getElementById('timer-container').getBoundingClientRect().right }));
    check(ts.open === 1 && ts.size >= 64 && ts.fit && ts.r <= ts.c, 'laptop with a pathway open: the timer card countdown is 64 px, inside its card, and the page still fits', JSON.stringify(ts));

    // big screen: everything scales up
    q = await fresh({ width: 1920, height: 1080 });
    await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    const big = await S(q, () => ({ root: parseFloat(getComputedStyle(document.documentElement).fontSize), fit: document.documentElement.scrollHeight <= innerHeight, prompt: parseFloat(getComputedStyle([...document.querySelectorAll('#guidance-content li')].find(l => /Give adrenaline/.test(l.textContent))).fontSize) }));
    check(big.root === 20 && big.fit && big.prompt >= 35, '1920×1080: text scales up (adrenaline prompt 35 px) and the page still fits', JSON.stringify(big));

    // reduce motion: steady frame
    const rctx = await browser.newContext({ viewport: { width: 412, height: 915 }, reducedMotion: 'reduce' });
    const rp = await rctx.newPage(); rp.setDefaultTimeout(5000); await rp.clock.install(); await rp.goto(url);
    await rp.click('#start-arrest-btn'); await rp.clock.runFor(700); await rp.click('#rhythm-pea-btn'); await rp.clock.runFor(115000);
    check(await rp.evaluate(() => { const f = document.getElementById('check-flash'); return f.className.includes('count') && getComputedStyle(f).animationName === 'none'; }), '"reduce motion": the countdown frame is steady, not flashing');
    await rctx.close();

    // keyboard focus ring
    q = await fresh();
    await q.keyboard.press('Tab');
    check(await S(q, () => parseFloat(getComputedStyle(document.activeElement).outlineWidth)) >= 3, 'keyboard focus shows a 3 px ring');
  }

  // --- Committee first-use, child and newborn fixes (December 2026)
  {
    // practice mode: nothing is stored, the record says so, and a real record stored earlier is untouched
    let q = await fresh();
    await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    const realStart = await S(q, () => state.startTime);
    await q.click('#reset-app-btn'); await q.clock.runFor(700); await dialogChoose(q, 'Close record'); await q.clock.runFor(700);
    const stored0 = await S(q, () => localStorage.getItem('resus-assist-session-v2'));
    await q.click('#practice-btn'); await q.clock.runFor(700);
    check(await S(q, () => practice) && await q.isVisible('#practice-line'), 'Practice turns on from the start screen and shows a line that cannot be missed');
    await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#rhythm-vf-btn'); await q.clock.runFor(700); await q.click('#deliver-shock-btn'); await q.clock.runFor(3000);
    check(await S(q, () => localStorage.getItem('resus-assist-session-v2')) === stored0 && await S(q, () => loadArchive().length) === 1, 'practice: nothing is written to the device');
    check((await S(q, () => buildRecordText())).startsWith('*** PRACTICE – NOT A PATIENT RECORD ***'), 'practice: the record is marked as practice');
    await q.click('#practice-btn'); await q.clock.runFor(700);
    check(await S(q, () => !practice && !state.startTime && loadArchive().length === 1 && loadArchive()[0].startTime) === realStart, 'ending practice saves nothing and leaves the earlier real record in place');
    check(q.errs.length === 0, 'no page errors (practice)', q.errs.join(' | '));

    // child: rescue breaths line on the first check only; one-line reference on a phone; age can be added during the arrest
    q = await fresh({ width: 412, height: 915 });
    await q.click('button[data-mode="PAEDS"]'); await q.clock.runFor(700);
    await q.fill('#input-age', '30'); await q.click('[data-action="calc-age"]'); await q.clock.runFor(700);
    check((await q.locator('.field-error').allInnerTexts()).join('').includes('between 0 and 18'), 'a value that cannot be used is written under the box, not only in a passing message');
    await q.fill('#input-age', ''); await q.fill('#input-weight', '18'); await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    check((await text(q, '#rescue-breaths')).includes('5 initial rescue breaths'), 'child: the first rhythm check reminds about 5 initial rescue breaths');
    await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    check((await text(q, '#wetflag-strip')).includes('18 kg') && (await text(q, '#wetflag-strip')).includes('72 J'), 'child on a phone: weight and shock energy on one line under the clocks', await text(q, '#wetflag-strip'));
    await q.click('#wetflag-strip'); await q.clock.runFor(700);
    check((await text(q, '#app-dialog-body')).includes('Adrenaline: 180 mcg'), 'tapping the line opens the full list of doses');
    await dialogChoose(q, 'Close'); await q.clock.runFor(121000);
    check(await q.locator('#rescue-breaths').count() === 0, 'the rescue breaths line is not repeated at later checks');
    await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    await q.click('#weight-change-open'); await q.clock.runFor(700);
    await q.fill('#weight-change-age', '5'); await q.locator('#weight-change-set').click(); await q.clock.runFor(700);
    check(await S(q, () => state.patientAge === 5 && state.patientWeight === 18 && !!state.wetflag.tube), 'child: age can be added during the arrest (tube size appears; the entered weight stays)', JSON.stringify(await S(q, () => [state.patientAge, state.patientWeight, state.wetflag.tube])));
    check(q.errs.length === 0, 'no page errors (child fixes)', q.errs.join(' | '));

    // newborn wording, fourth choice on a phone, dose on the bar button
    q = await fresh({ width: 412, height: 915 });
    await q.click('button[data-mode="NEO"]'); await q.clock.runFor(700); await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#neo-inflation-btn'); await q.clock.runFor(700);
    check((await text(q, '#total-label')).toLowerCase() === 'time since start' && (await text(q, '#end-arrest-label')) === 'End resuscitation', 'newborn: "Time since start" and "End resuscitation", not arrest wording');
    check(await q.isHidden('#special-circs-tab'), 'newborn: no Special circumstances tab');
    check(await q.isVisible('#assess-rosc-btn'), 'newborn on a phone: the fourth choice (stable) is on the reassess screen too');
    await q.click('#neo-hr-lt60-btn'); await q.clock.runFor(700);
    check(/70\s?mcg/.test(await text(q, '#bar-adrenaline')) && (await text(q, '#bar-adrenaline')).includes('0.70 ml'), 'newborn bar: adrenaline shows the dose and the volume', await text(q, '#bar-adrenaline'));
    check((await S(q, () => buildRecordText())).includes('Duration of resuscitation'), 'newborn record: "Duration of resuscitation"');
    check(q.errs.length === 0, 'no page errors (newborn fixes)', q.errs.join(' | '));

    q = await fresh();
    check((await text(q, '#metronome-btn')).includes('Metronome: Off'), 'metronome button says whether it is on or off');
  }

  // --- 1.13 (recheck, 25 Dec 2026)
  {
    // A finished record offered on the start screen is archived, not deleted, by New Patient
    let q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.click('button[data-drug="adrenaline"]');
    await S(q, () => { state.outcome = 'STOPPED'; state.isArrestActive = false; state.isCprInProgress = false; state.cycleEndsAt = null; state.endTime = Date.now(); state.currentStep = 'ENDED'; updateUI(); });
    check((await text(q, '#guidance-content')).includes('kept on this device for 12 hours'), 'ended screen says the record is kept 12 hours, not cleared');
    const q2 = await fresh({ keepStorageFrom: q.context() });
    check(await S(q2, () => !!pendingRestore), 'finished record offered after a reload');
    await q2.click('#reset-app-btn');
    check(await S(q2, () => loadArchive().length === 1 && loadArchive()[0].counts.adrenaline === 1), 'New Patient on the start screen keeps the offered record under Earlier records');
    check(await q2.isVisible('#earlier-records'), 'and Earlier records is shown at once');

    // Local anaesthetic toxicity chosen after lidocaine was given: never a second lidocaine prompt
    q = await fresh();
    await q.click('#start-arrest-btn');
    await S(q, () => { state.counts.lidocaine = 1; state.shocksDelivered = state.counts.shocks = 5; state.currentRhythm = 'SHOCKABLE'; });
    check((await S(q, () => buildConsiderations())).includes('Give lidocaine 50 mg'), 'after lidocaine and 5 shocks: second dose prompted');
    await S(q, () => toggleSpecialCirc('last'));
    const c = await S(q, () => buildConsiderations());
    check(!c.includes('Give lidocaine') && c.includes('do not give a further dose of lidocaine'), 'local anaesthetic toxicity: no second lidocaine prompt', c);

    // Lipid emulsion: no further bolus prompt once a bolus would pass 12 ml/kg
    const lip = await S(q, () => { const n = Date.now(); state.pathSteps.last = { bolus: [n - 25 * 60000], infusion: [n - 25 * 60000], double: [n - 20 * 60000] }; const a = buildConsiderations(n); state.pathSteps.last = { bolus: [n - 6 * 60000], infusion: [n - 6 * 60000] }; return [a, buildConsiderations(n)]; });
    check(!lip[0].includes('give a further bolus') && lip[1].includes('give a further bolus'), 'lipid bolus prompted at 5 min, but not when it would exceed 12 ml/kg');

    // Recorded energy is not carried through stacked shocks
    q = await fresh();
    await S(q, () => toggleSpecialCirc('cath-lab'));
    await q.click('#start-arrest-btn'); await q.click('#rhythm-vf-btn'); await q.click('[data-energy="200"]'); await q.click('#deliver-shock-btn');
    await q.waitForTimeout(600); await q.click('#stack-shock-btn');
    const sh = await S(q, () => state.log.filter(e => e.type === 'shock').map(e => e.message));
    check(sh[0].includes('200 J') && !sh[1].includes('200 J'), 'stacked shocks: an energy is recorded only for the shock it was chosen for', sh.join(' | '));

    // Small phone: the page starts at the top, and every rhythm label fits its button
    for (const mode of ['ADULT', 'PAEDS']) {
      q = await fresh({ width: 360, height: 640 });
      await q.click(`[data-mode="${mode}"]`);
      if (mode === 'PAEDS') await q.fill('#input-age', '0');
      await q.click('#start-arrest-btn');
      const r = await S(q, () => ({ y: window.scrollY, bar: document.getElementById('phone-bar').getBoundingClientRect().top, timer: document.getElementById('timer-container').getBoundingClientRect().bottom,
        b: [...document.querySelectorAll('[data-rhythm]')].map(b => { const x = b.getBoundingClientRect(); return { t: b.textContent, top: x.top, bottom: x.bottom, over: b.scrollWidth > b.clientWidth }; }) }));
      check(r.y === 0 && r.b.every(b => b.top >= r.timer && b.bottom <= r.bar && !b.over), `360x640 ${mode}: all rhythm buttons on screen at once after Start, no label cut off`, JSON.stringify(r));
      if (mode === 'PAEDS') check((await text(q, '#wetflag-strip')).includes('3.0 uncuffed') && !(await text(q, '#wetflag-strip')).includes('null'), 'under 1 month: the dose strip shows the uncuffed tube', await text(q, '#wetflag-strip'));
      await q.waitForTimeout(600); await q.click('#rhythm-pea-btn');
      check(await S(q, () => { const u = document.getElementById('undo-btn'), l = document.getElementById('undo-label').getBoundingClientRect(), b = u.getBoundingClientRect(); return u.scrollWidth <= u.clientWidth + 1 && l.width > 15 && l.bottom <= b.bottom + 1; }), `360x640 ${mode}: the Undo label can be read`);
    }

    // A refused weight never leaves the earlier one in use
    q = await fresh({ width: 390, height: 844 });
    await q.click('[data-mode="PAEDS"]'); await q.fill('#input-weight', '20'); await q.locator('#input-weight').blur();
    check(await S(q, () => state.wetflag.weight) === 20, 'weight accepted');
    await q.fill('#input-weight', '200'); await q.click('#start-arrest-btn');
    check(await S(q, () => state.isArrestActive && !state.wetflag && !state.patientWeight), 'weight changed to an impossible one: no doses from the earlier weight', JSON.stringify(await S(q, () => [state.patientWeight, state.wetflag])));
    q = await fresh({ width: 390, height: 844 });
    await q.click('[data-mode="NEO"]'); await q.fill('#input-neo-weight', '1.2'); await q.locator('#input-neo-weight').blur();
    await q.fill('#input-neo-weight', '12'); await q.click('#start-arrest-btn');
    check(await S(q, () => neoAssumed()), 'newborn weight changed to an impossible one: falls back to the labelled assumed weight');

    // A "too soon" warning is withdrawn when the earlier dose turns out to be an error
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.click('#rhythm-pea-btn'); await q.click('button[data-drug="adrenaline"]');
    await q.clock.runFor(30000); await q.click('button[data-drug="adrenaline"]');
    await S(q, () => voidEntry(state.log.find(e => e.key === 'adrenaline').seq));
    check((await log(q)).some(m => /after previous dose.*no longer applies/.test(m)), 'adrenaline "too soon" line corrected when the earlier dose is marked as an error');
    check(q.errs.length === 0, 'no page errors (1.13)', q.errs.join(' | '));
  }

  // --- 1.12 (second committee review, 25 Dec 2026)
  {
    // version shown and matches the Android build
    let q = await fresh();
    const gradle = (await import('node:fs')).readFileSync(path.join(root, 'android', 'gradle.properties'), 'utf8');
    const appVersion = await S(q, () => APP_VERSION);
    check(gradle.includes(`resusVersionName=${appVersion}`), 'APP_VERSION matches resusVersionName in android/gradle.properties', appVersion);
    check((await text(q, '#footer-version')).includes(appVersion), 'the version is shown in the footer');
    // logo is bundled, not fetched from GitHub
    check(await S(q, () => { const i = document.querySelector('header img'); return !!i && i.complete && i.naturalWidth > 0 && !/^https?:/.test(i.getAttribute('src')); }), 'the EM Evidence logo is bundled with the page and shows offline');
    // About dialog
    await q.click('[data-action="about"]'); await q.clock.runFor(700);
    const about = await text(q, '#app-dialog');
    check(/educational aid/i.test(about) && /privacy/i.test(about) && about.includes(appVersion), 'About shows the purpose, privacy and version', about.slice(0, 300));
    await q.keyboard.press('Escape');
    check(await q.isHidden('#app-dialog'), 'Escape closes About');
    // comma as a decimal point in the child weight
    await q.click('button[data-mode="PAEDS"]'); await q.clock.runFor(700);
    await q.fill('#input-weight', '2,5'); await q.locator('#input-weight').blur();
    check(await S(q, () => state.patientWeight) === 2.5, 'a comma is read as a decimal point (2,5 kg = 2.5 kg)', String(await S(q, () => state.patientWeight)));
    check(q.errs.length === 0, 'no page errors (1.12 version, About, comma)', q.errs.join(' | '));

    // identifier check on a typed note
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    check(await S(q, () => [looksLikeIdentifier('943 476 5919'), looksLikeIdentifier('DOB 12/03/1961'), looksLikeIdentifier('Mrs Smith family here'), looksLikeIdentifier('K 6.9 on gas'), looksLikeIdentifier('1234567890')].join()) === 'true,true,true,false,false', 'identifier check: NHS number (mod 11), date of birth and title + name are caught; clinical text and a non-NHS 10-digit number are not');
    await q.fill('#custom-intervention-input', 'Mr Jones arrived'); await q.click('#add-intervention-btn'); await q.clock.runFor(700);
    check(await q.isVisible('#app-dialog') && !(await log(q)).some(m => m.includes('Mr Jones')), 'a note that looks like an identifier asks before it is logged');
    await dialogChoose(q, 'Change the note'); await q.clock.runFor(700);
    check(!(await log(q)).some(m => m.includes('Mr Jones')) && await q.inputValue('#custom-intervention-input') === 'Mr Jones arrived', '"Change the note" keeps the text in the box and logs nothing');

    // hypothermia below 30 °C: after 3 shocks the main action is "continue CPR, shock withheld"
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    await S(q, () => { state.specialCircs.hypothermia = true; state.hypo = { band: 'severe', temp: 28, t: Date.now() }; updateUI(); });
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.clock.runFor(700); await q.click('#deliver-shock-btn'); await q.clock.runFor(121000); }
    await q.click('#rhythm-vf-btn'); await q.clock.runFor(700);
    check(await q.isVisible('#shock-withheld-btn'), 'hypothermia < 30 °C after 3 shocks: "continue CPR (shock withheld)" is offered');
    await q.click('#shock-withheld-btn'); await q.clock.runFor(700);
    check(await S(q, () => state.shocksDelivered) === 3 && await S(q, () => state.isCprInProgress) && (await log(q)).some(m => m.startsWith('Shock withheld: hypothermia')), 'shock withheld: CPR continues, no 4th shock counted, and it is logged');
    check(q.errs.length === 0, 'no page errors (identifier, hypothermia)', q.errs.join(' | '));

    // LAST: lidocaine is not offered
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.clock.runFor(700);
    await S(q, () => { state.specialCircs.last = true; updateUI(); });
    for (let i = 0; i < 3; i++) { await q.click('#rhythm-vf-btn'); await q.clock.runFor(700); await q.click('#deliver-shock-btn'); if (i < 2) await q.clock.runFor(121000); }
    check(await q.locator('button[data-drug="lidocaine"]:visible').count() === 0 && (await text(q, '#guidance-content')).includes('do not use lidocaine') && !(await text(q, '#guidance-content')).includes('alternative: lidocaine'), 'LAST: lidocaine is not offered as the anti-arrhythmic', await text(q, '#guidance-content'));

    // closed records are removed from storage after 12 hours
    q = await fresh();
    await q.click('#start-arrest-btn'); await q.clock.runFor(700); await q.click('#rhythm-pea-btn'); await q.clock.runFor(700);
    await S(q, () => { state.counts.adrenaline = 1; save(); });
    await q.click('#reset-app-btn'); await q.clock.runFor(700);
    if (await q.isVisible('#app-dialog')) { await q.locator('#app-dialog-buttons button').first().click(); await q.clock.runFor(700); }
    check(await S(q, () => !!localStorage.getItem('resus-assist-archive-v1')), 'New Patient keeps the closed record on the device');
    await q.clock.fastForward(12 * 3600 * 1000 + 60000);
    await S(q, () => loadArchive());
    check(await S(q, () => !localStorage.getItem('resus-assist-archive-v1')), 'after 12 hours the closed record is removed from storage, not just hidden');
    check(q.errs.length === 0, 'no page errors (LAST, archive)', q.errs.join(' | '));
  }

  // --- Mobile: rhythm buttons visible without scrolling
  p = await fresh({ width: 390, height: 844 });
  await p.click('#start-arrest-btn');
  const box = await p.locator('#rhythm-vf-btn').boundingBox();
  check(box && box.y + box.height < 844, 'mobile: rhythm buttons on first screen', JSON.stringify(box));
  const overflow = await S(p, () => document.documentElement.scrollWidth > window.innerWidth);
  check(!overflow, 'mobile: no horizontal overflow');
  await p.screenshot({ path: path.join(root, 'tools', `.mobile-${file}.png`) }).catch(() => {});
  check(p.errs.length === 0, 'no page errors (mobile)', p.errs.join(' | '));
}

await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
