// Regression tests for the faults in docs/perplexity-review-astra.md (01-16) and docs/perplexity-security-neon.md
// (F-01 to F-08). Each check is labelled with the finding it covers. Run by `npm test` after tools/test.mjs,
// or on its own: node tools/test-review-fixes.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...f) => fs.readFileSync(path.join(root, ...f), 'utf8');
let failures = 0, passes = 0;
const check = (cond, name, detail = '') => {
  if (cond) passes++;
  else { failures++; console.log(`  ✗ ${name}${detail !== '' ? ' — ' + detail : ''}`); }
};
// One finding per case: a case that stops early is a failure of that finding only
const run = async (id, fn) => { try { await fn(); } catch (e) { check(false, `${id} stopped early`, String(e.message).split('\n')[0]); } };

const SESSION = 'resus-assist-session-v2', ARCHIVE = 'resus-assist-archive-v1';
const browser = await playwright.chromium.launch();

for (const file of ['index.html', 'als-standalone.html']) {
  console.log(`\n${file} (review fixes)`);
  const url = 'file://' + path.join(root, file);
  const contexts = [];
  const fresh = async ({ width = 1280, height = 900, ctx = null, init = null, touch = false } = {}) => {
    if (!ctx) { ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch }); contexts.push(ctx); }
    await ctx.route(/^https?:/, r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    if (init) await p.addInitScript(init);
    await p.clock.install();
    await p.goto(url);
    await p.waitForTimeout(100);
    return p;
  };
  const S = (p, fn, arg) => p.evaluate(fn, arg);
  const log = p => S(p, () => state.log.map(e => e.message));
  const text = (p, sel) => p.locator(sel).innerText();
  // Buttons are pressed through the page, not by position: these cases test behaviour, not layout
  const press = async (p, sel) => { await p.locator(sel).first().evaluate(el => el.click()); await p.clock.runFor(700); };
  const choose = (p, label) => press(p, `#app-dialog-buttons button:has-text("${label}")`);
  const pea = async (opts) => { const p = await fresh(opts); await press(p, '#start-arrest-btn'); await press(p, '#rhythm-pea-btn'); return p; };
  const recordSpeech = p => S(p, () => { window.__said = []; voice.say = t => { window.__said.push(t); }; });
  const blockWrites = (p, keys) => S(p, ks => { const real = Storage.prototype.setItem; window.__unblock = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (k, v) { if (ks.includes(k)) throw new Error('QuotaExceededError'); return real.call(this, k, v); }; }, keys);
  const stored = (p, key) => S(p, k => JSON.parse(localStorage.getItem(k)), key);
  const closeContexts = async () => { while (contexts.length) await contexts.pop().close(); };

  await run('01', async () => {
    const p = await fresh();
    await press(p, 'button[data-mode="NEO"]'); await press(p, '#start-arrest-btn'); await press(p, '#neo-inflation-btn');
    await press(p, '#neo-hr-ge60-btn'); await p.clock.runFor(31000);
    await press(p, '#neo-hr-lt60-btn'); await press(p, '#undo-btn'); await press(p, '#neo-hr-lt60-btn');
    check(await S(p, () => state.neoCprCycles) === 1 && !/ADRENALINE DUE/.test(await text(p, '#timer-container')), '01 newborn: undoing a compression choice does not bring the adrenaline prompt forward', await S(p, () => state.neoCprCycles));
    await p.clock.runFor(31000); await press(p, '#neo-hr-ge60-btn'); await press(p, '#undo-btn');
    check(await S(p, () => state.neoCprCycles) === 1, '01 newborn: undoing ventilation puts the completed compression cycle back');
    await press(p, '#neo-hr-lt60-btn');
    check(/ADRENALINE DUE/.test(await text(p, '#timer-container')), '01 newborn: the prompt still comes after a full compression cycle');
  });

  await run('02', async () => {
    const p = await pea();
    await recordSpeech(p);
    await press(p, 'button[data-drug="adrenaline"]'); await press(p, '#rosc-btn'); await p.clock.runFor(245000); await press(p, '#rearrest-btn');
    const line = await text(p, '#timer-subline'), said = await S(p, () => window.__said);
    check(/CONSIDER ADRENALINE/.test(line) && !/DUE/.test(line), '02 re-arrest, dose before ROSC: the timer says consider, as the guidance does', line);
    check(said.includes('Consider adrenaline.') && !said.includes('Adrenaline due.'), '02 re-arrest, dose before ROSC: speech says consider', JSON.stringify(said));
    await press(p, '#rhythm-pea-btn');
    check(/Consider adrenaline/.test(await text(p, '#guidance-content')) && /CONSIDER/.test(await text(p, '#timer-subline')), '02 re-arrest: timer and guidance agree after the rhythm is chosen');
    await press(p, 'button[data-drug="adrenaline"]'); await p.clock.runFor(125000); await press(p, '#rhythm-pea-btn'); await p.clock.runFor(61000);
    check(/ADRENALINE DUE/.test(await text(p, '#timer-subline')), '02 a dose given after the re-arrest falls due as before', await text(p, '#timer-subline'));
  });

  await run('03', async () => {
    const p = await fresh();
    await press(p, '#pre-arrested-btn'); await p.fill('#pre-adrenaline', '2'); await press(p, '#continue-from-pre-arrest-btn'); await press(p, '#rhythm-pea-btn');
    const minus = p.locator('button[data-drug="adrenaline"] .decrement-btn');
    check(await minus.count() === 0, '03 no minus button for doses given before arrival only');
    if (await minus.count()) await press(p, 'button[data-drug="adrenaline"] .decrement-btn');
    check(await S(p, () => state.counts.adrenaline) === 2, '03 doses given before arrival cannot be subtracted', await S(p, () => state.counts.adrenaline));
    await press(p, 'button[data-drug="adrenaline"]'); await press(p, 'button[data-drug="adrenaline"] .decrement-btn');
    check(await S(p, () => state.counts.adrenaline === 2 && state.log.filter(e => e.key === 'adrenaline' && e.voided).length === 1) && await minus.count() === 0, '03 a dose logged here can still be marked as an error, and only that one');
  });

  await run('04', async () => {
    const a = await pea(); const b = await fresh({ ctx: a.context() });
    await a.waitForTimeout(200);
    check(await S(a, () => typeof otherTab !== 'undefined' && otherTab) && /another tab/.test(await text(a, '#app-dialog')), '04 a second tab with the same record: the first tab stops and says so');
    if (await a.isVisible('#app-dialog')) await choose(a, 'Continue this record here');
    await press(a, 'button[data-drug="adrenaline"]'); await b.waitForTimeout(200);
    await S(b, () => { addLog('Note: from tab B', { type: 'note' }); });
    check((await stored(a, SESSION)).counts.adrenaline === 1, '04 an out-of-date tab does not write over a dose recorded in the other tab', (await stored(a, SESSION)).counts.adrenaline);
    if (await b.isVisible('#app-dialog')) await choose(b, 'Continue this record here');
    check(await S(b, () => state.counts.adrenaline) === 1, '04 continuing in the other tab loads the latest record first');
    check(a.errs.concat(b.errs).length === 0, '04 no page errors', a.errs.concat(b.errs).join(' | '));
  });

  await run('04 different record', async () => {
    const a = await pea(); const b = await fresh({ ctx: a.context() });
    const first = await S(a, () => state.startTime);
    await S(b, () => { resetApp(); }); await b.clock.runFor(5000); await press(b, '#start-arrest-btn'); await a.waitForTimeout(200);
    const second = await S(b, () => state.startTime);
    await S(a, () => { addLog('Note: from the old record', { type: 'note' }); });
    check((await stored(b, SESSION)).startTime === second, '04 a tab with an older record does not write over a new patient started in another tab');
    if (await a.isVisible('#app-dialog')) await choose(a, 'Continue this record here');
    const now = [(await stored(a, SESSION)).startTime, ...((await stored(a, ARCHIVE)) || []).map(x => x.startTime)];
    check(now.includes(first) && now.includes(second), '04 continuing the older record keeps the newer one under Earlier records', JSON.stringify(now));
  });

  await run('05 open', async () => {
    const p = await pea(); await press(p, 'button[data-drug="adrenaline"]');
    await S(p, () => { resetApp(); }); await p.clock.runFor(700);
    check((await stored(p, ARCHIVE)).length === 1, '05 set-up: the record is under Earlier records');
    await blockWrites(p, [SESSION]); await press(p, '[data-action="open-archived"]');
    const q = await fresh({ ctx: p.context() });
    check(((await stored(q, ARCHIVE)) || []).length === 1, '05 opening an earlier record when it cannot be stored keeps the archived copy');
  });

  await run('05 open with a record already stored', async () => {
    const p = await pea(); await S(p, () => { resetApp(); }); await p.clock.runFor(5000);
    await press(p, '#start-arrest-btn'); await press(p, '#end-arrest-btn'); await choose(p, 'Resuscitation stopped');
    const q = await fresh({ ctx: p.context() }); await p.close();
    const current = (await stored(q, SESSION)).startTime;
    await blockWrites(q, [ARCHIVE]); await press(q, '[data-action="open-archived"]');
    const all = [await stored(q, SESSION), ...((await stored(q, ARCHIVE)) || [])].filter(Boolean).map(s => s.startTime);
    check(all.includes(current) && new Set(all).size === 2, '05 the stored record is not lost when it cannot be moved to Earlier records', JSON.stringify(all));
    await S(q, () => window.__unblock());
    if (await S(q, () => !state.startTime)) await press(q, '[data-action="open-archived"]');
    check((await stored(q, SESSION)).startTime !== current && (await stored(q, ARCHIVE)).map(s => s.startTime).join() === String(current), '05 with room to store both, the two records change places');
  });

  await run('05 start and New Patient', async () => {
    const p = await pea(); await press(p, '#end-arrest-btn'); await choose(p, 'Resuscitation stopped');
    const q = await fresh({ ctx: p.context() }); await p.close();
    const old = (await stored(q, SESSION)).startTime;
    await blockWrites(q, [ARCHIVE]); await q.clock.runFor(5000); await press(q, '#start-arrest-btn');
    check((await stored(q, SESSION)).startTime === old && await S(q, () => state.isArrestActive), '05 starting an arrest never writes over a record that could not be moved');
    check(await q.isVisible('#save-warning').catch(() => false), '05 and the new record is shown as not saved');
    await blockWrites(q, [ARCHIVE, SESSION]);
    await press(q, '#reset-app-btn'); await choose(q, 'Close record');
    check(await S(q, () => !!state.startTime) && /could not be kept/.test(await text(q, '#app-dialog')), '05 New Patient does not clear a record whose only copy is on the screen');
    await choose(q, 'Close without keeping it');
    check(await S(q, () => !state.startTime) && (await stored(q, SESSION)).startTime === old, '05 closing it anyway is possible, and the earlier stored record is still there');
  });

  await run('06', async () => {
    const p = await pea({ init: () => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; } });
    check(await p.isVisible('#save-warning').catch(() => false) && /Not saved on this device/.test(await text(p, '#save-warning')), '06 storage blocked from the start: a lasting notice says the record is not saved');
    await press(p, '#reset-app-btn');
    check(!/12 hours/.test(await text(p, '#app-dialog-body')), '06 New Patient does not promise 12 hours when nothing is saved', await text(p, '#app-dialog-body'));
    const ok = await pea();
    check(await ok.isHidden('#save-warning'), '06 no notice when the record is saved');
  });

  await run('07', async () => {
    const p = await fresh({ width: 360, height: 640, touch: true });
    await press(p, 'button[data-mode="PAEDS"]'); await p.fill('#input-weight', '20'); await p.locator('#input-weight').blur();
    await press(p, '#start-arrest-btn'); await press(p, '#rhythm-pea-btn'); await press(p, '#wetflag-strip');
    check(await p.isVisible('#app-dialog'), '07 set-up: the dose list is open');
    await p.clock.runFor(121000);
    check(await S(p, () => state.currentStep === 'ASSESS_RHYTHM' && !document.getElementById('app-container').inert) && await p.isHidden('#app-dialog'), '07 an information dialog closes when the rhythm check falls due');
    await press(p, '#rhythm-pea-btn'); await S(p, () => { handleEndArrest(); }); await p.clock.runFor(121000);
    check(await p.isVisible('#app-dialog-buttons') && await p.isVisible('#app-dialog-check').catch(() => false), '07 a decision stays open, with a button back to the check');
    await press(p, '#app-dialog-check');
    check(await p.isHidden('#app-dialog') && await S(p, () => state.isArrestActive && state.currentStep === 'ASSESS_RHYTHM'), '07 going back to the check confirms nothing');
    await S(p, () => { handleEndArrest(); }); await p.clock.runFor(100);
    check(await p.isHidden('#app-dialog-check'), '07 the button is not shown in the next dialog');
  });

  await run('08', async () => {
    const p = await fresh(); await press(p, '#start-arrest-btn'); await press(p, '#rhythm-vf-btn'); await press(p, 'button[data-energy="200"]');
    await press(p, 'button[data-action="shock-back"]'); await press(p, '#rhythm-pea-btn'); await p.clock.runFor(121000);
    await press(p, '#rhythm-vf-btn'); await press(p, '#deliver-shock-btn');
    check((await log(p)).includes('Shock 1 delivered'), '08 the energy of a shock that was not given is not recorded against the next one', JSON.stringify((await log(p)).filter(m => m.startsWith('Shock'))));
    await p.clock.runFor(121000); await press(p, '#rhythm-vf-btn'); await press(p, 'button[data-energy="200"]'); await press(p, '#deliver-shock-btn');
    check((await log(p)).includes('Shock 2 delivered (200 J)'), '08 an energy chosen for the shock in hand is still recorded');
  });

  await run('09', async () => {
    const p = await pea(); await press(p, 'button[data-drug="adrenaline"]'); await p.clock.runFor(241000); await S(p, () => giveDrug('adrenaline', 'Adrenaline 1 mg'));
    const warns = () => S(p, () => state.log.filter(e => !e.voided && /^⚠ Adrenaline given/.test(e.message)).map(e => e.message));
    check((await warns()).length === 0, '09 set-up: no warning at four minutes');
    const seq = await S(p, () => state.log.filter(e => e.key === 'adrenaline').pop().seq);
    await S(p, s => backTime(s, 2), seq);
    let w = await warns();
    check(w.length === 1 && /given 02:0\d after previous dose \(recommended interval 3–5 min\)$/.test(w[0]), '09 moving a dose earlier adds the missing interval warning', JSON.stringify(w));
    await S(p, s => backTime(s, 1), seq); w = await warns();
    check(w.length === 1 && /given 01:0\d after/.test(w[0]), '09 moving it again updates the interval in the same line', JSON.stringify(w));
    await S(p, () => voidEntry(state.log.find(e => e.key === 'adrenaline').seq)); w = await warns();
    check(w.length === 1 && /no longer applies/.test(w[0]), '09 the warning is withdrawn when the first dose is marked as an error', JSON.stringify(w));
  });

  await run('10', async () => {
    const p = await fresh({ width: 360, height: 640, touch: true });
    await press(p, 'button[data-mode="PAEDS"]'); await p.fill('#input-weight', '20'); await p.locator('#input-weight').blur();
    await press(p, '#pre-arrested-btn'); await p.fill('#pre-shocks', '3'); await press(p, '#continue-from-pre-arrest-btn'); await press(p, '#rhythm-vf-btn');
    check(/20 kg · shock 80 J/.test(await text(p, '#wetflag-strip')), '10 the strip is unchanged before the 5th shock');
    await press(p, '#deliver-shock-btn'); await p.clock.runFor(121000); await press(p, '#rhythm-vf-btn');
    check(/1st shock 80 J/.test(await text(p, '#wetflag-strip')) && /from the 5th shock/.test(await text(p, '#guidance-content')), '10 from the 5th shock the strip labels the starting energy as the 1st shock', await text(p, '#wetflag-strip'));
  });

  await run('11', async () => {
    for (const [width, height] of [[320, 568], [360, 640], [568, 320]]) {
      const p = await pea({ width, height, touch: true });
      await S(p, () => { showAbout(); }); await p.clock.runFor(100);
      const b = await p.locator('#app-dialog-buttons button').boundingBox();
      check(b && b.y >= 0 && b.y + b.height <= height, `11 About at ${width} × ${height}: Close is on the screen`, JSON.stringify(b));
      check(await S(p, () => { const el = document.getElementById('app-dialog-body'); return el.scrollHeight <= el.clientHeight || getComputedStyle(el).overflowY === 'auto'; }), `11 About at ${width} × ${height}: the text scrolls`);
    }
    const p = await pea({ width: 568, height: 320, touch: true });
    await S(p, () => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); copyFullRecord(null); }); await p.clock.runFor(100);
    const b = await p.locator('#app-dialog-buttons button').boundingBox();
    check(b && b.y + b.height <= 320, '11 manual copy on a phone on its side: Done is on the screen', JSON.stringify(b));
    check(await S(p, () => window.resusBack()) === true && await p.isHidden('#app-dialog'), '11 Android Back closes the manual copy box');
    await S(p, () => { handleEndArrest(); }); await S(p, () => window.resusBack()); await p.clock.runFor(100);
    check(await S(p, () => state.isArrestActive) && await p.isHidden('#app-dialog'), '11 Android Back still cancels a decision');
  });

  await run('12', async () => {
    const p = await pea();
    await S(p, () => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); copyFullRecord(null); }); await p.clock.runFor(100);
    check(await S(p, () => state.exported) === false, '12 a copy that did not work is not counted as a copy');
    await choose(p, 'Done');
    await press(p, '#end-arrest-btn'); await choose(p, 'Resuscitation stopped'); await press(p, '#reset-app-btn');
    check(/Check first that the copy, print or share you started was completed/.test(await text(p, '#app-dialog-body')), '12 New Patient gives a neutral reminder when completion is not known', await text(p, '#app-dialog-body'));
    const q = await pea();
    await S(q, () => { window.print = () => {}; printRecord(); });
    check(await S(q, () => state.exported === false && state.exportTried === true), '12 opening the print window does not prove that a copy exists');
    await S(q, () => { window.ResusAndroid = { share: () => {} }; return shareRecord(); });
    check(await S(q, () => state.exported) === false, '12 handing the record to the Android share sheet is not counted as shared');
    await S(q, () => { document.execCommand = () => true; Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); copyFullRecord(null); }); await q.clock.runFor(100);
    check(await S(q, () => state.exported) === true, '12 a copy that worked is counted');
  });

  await run('15', async () => {
    const p = await pea();
    await recordSpeech(p);
    await S(p, () => { window.__beeps = 0; window.__ready = false; audio.beep = () => { window.__beeps++; }; voice.ok = true; window.ResusAndroid = { speechReady: () => window.__ready }; cuesDone = new Set(['warn']); countdownCue(5); });
    check(await S(p, () => window.__beeps) === 1, '15 Android: a countdown number beeps while the speech engine is still starting', await S(p, () => window.__beeps));
    await S(p, () => { window.__ready = true; countdownCue(4); });
    check(await S(p, () => window.__beeps) === 1, '15 Android: a spoken number has no beep on top once the engine is ready', await S(p, () => window.__beeps));
  });

  await run('16', async () => {
    const p = await pea(); await p.fill('#custom-intervention-input', 'K 6.9 on gas'); await p.clock.runFor(700);
    const q = await fresh({ ctx: p.context() });
    check(await q.inputValue('#log-note-input') === 'K 6.9 on gas', '16 set-up: the draft is restored in both boxes');
    await press(q, '#log-note-add'); await press(q, '#add-intervention-btn');
    check((await log(q)).filter(m => m === 'Note: K 6.9 on gas').length === 1, '16 a restored note is logged once from the two note boxes', (await log(q)).filter(m => m.startsWith('Note')).length);
    await q.locator('#custom-intervention-input').evaluate(el => { el.value = 'Edited'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    check(await q.inputValue('#log-note-input') === 'Edited', '16 the two boxes hold the same draft');
  });

  await run('F-01', async () => {
    const bad = '"><img class="planted" src=x onerror="window.__xss=1">';
    const plant = async (p, change) => { await S(p, ([k, b, c]) => { const s = JSON.parse(localStorage.getItem(k)); new Function('s', 'bad', c)(s, b); localStorage.setItem(k, JSON.stringify(s)); }, [SESSION, bad, change]); return fresh({ ctx: p.context() }); };
    const planted = p => S(p, () => { openSummaryModal(); return document.querySelectorAll('.planted').length + (window.__xss ? 1 : 0); });
    let p = await pea(); await press(p, 'button[data-drug="adrenaline"]'); await S(p, () => { state.log.forEach(e => { e.t -= 120000; }); state.startTime -= 600000; addLog('Note: x', { type: 'note' }); });
    let q = await plant(p, 's.log.forEach(e => { e.seq = bad; })');
    check(await planted(q) === 0 && await S(q, () => state.log.every(e => Number.isFinite(e.seq))), 'F-01 markup in a log entry number is not written into the page');
    p = await pea(); await press(p, 'button[data-drug="adrenaline"]');
    q = await plant(p, 's.pre = { cycles: bad, shocks: bad, adrenaline: bad, amiodarone: bad }; s.counts.adrenaline = 3');
    check(await planted(q) === 0 && await S(q, () => Object.values(state.pre).every(v => v === 0)), 'F-01 markup in the pre-arrival counts is not written into the page');
    p = await fresh(); await press(p, '#start-arrest-btn');
    q = await plant(p, "s.currentStep = 'STACKED'; s.stack = { n: bad }");
    check(await planted(q) === 0 && await S(q, () => state.stack.n) === 1, 'F-01 markup in the stacked-shock count is not written into the page');
    p = await fresh(); await press(p, '#pre-arrested-btn'); await p.fill('#pre-adrenaline', '2'); await press(p, '#continue-from-pre-arrest-btn'); await press(p, '#rhythm-pea-btn');
    q = await fresh({ ctx: p.context() });
    check(await S(q, () => state.pre.adrenaline === 2 && state.counts.adrenaline === 2 && state.log.length > 3), 'F-01 a sound record is restored unchanged');
  });

  await run('F-02', async () => {
    const p = await pea(); await p.clock.runFor(100000); await S(p, () => { addLog('Note: Mrs Example here', { type: 'note' }); });
    const seq = await S(p, () => state.seq);
    await S(p, s => backTime(s, 1), seq);
    await press(p, `[data-void-note="${seq}"]`); await choose(p, 'Remove the text');
    const raw = await S(p, k => localStorage.getItem(k) + buildRecordText(), SESSION);
    check(!raw.includes('Mrs Example') && /Time corrected: .{0,3}Note: \[text removed/.test(await S(p, () => buildRecordText())), 'F-02 removing a note also removes it from the time-correction line');
    await p.fill('#custom-intervention-input', 'Mr Sample arrived'); await press(p, '#add-intervention-btn'); await choose(p, 'Change the note');
    check(!(await S(p, k => localStorage.getItem(k), SESSION)).includes('Sample') && await p.inputValue('#custom-intervention-input') === 'Mr Sample arrived', 'F-02 a draft that looks like an identifier stays in the box but is not stored');
    await p.fill('#handover-notes', 'born 12 Mar 1961'); await p.clock.runFor(10000);
    check(await p.isVisible('#handover-id-warning').catch(() => false), 'F-02 the handover notes warning stays while the text is there');
    await p.fill('#handover-notes', 'K 6.9 on gas');
    check(await p.isHidden('#handover-id-warning'), 'F-02 the warning goes when the text is changed');
    check(await S(p, () => ['1961-03-12', '12 March 1961', '3rd Sept 2019', 'K 6.9 on gas', 'may repeat in 10 min', 'BP 120-80'].map(looksLikeIdentifier).join()) === 'true,true,true,false,false,false', 'F-02 written and year-first dates are recognised; clinical text is not');
  });

  await run('F-04', async () => {
    const p = await fresh(); await S(p, () => { showAbout(); });
    check(/removed when the app is next opened after that/.test(await text(p, '#app-dialog-body')), 'F-04 About says when an expired record is actually removed');
  });

  await run('F-07', async () => {
    const p = await fresh(); await S(p, () => { showAbout(); });
    check(await S(p, () => document.querySelector('meta[name="referrer"]')?.content === 'no-referrer' && [...document.querySelectorAll('a[target="_blank"]')].every(a => a.relList.contains('noreferrer'))), 'F-07 outside links send no referrer');
  });
  await closeContexts();
}
await browser.close();

// --- Service worker (sw.js) run with in-memory caches and a stand-in network
console.log('\nsw.js, _headers and Android source (review fixes)');
const BASE = 'https://app.test/';
const worker = (net) => {
  const stores = new Map(), handlers = {}, calls = { skip: 0 };
  const key = r => new URL(typeof r === 'string' ? r : r.url, BASE).href;
  const strip = u => u.split('?')[0];
  const cacheOf = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    const c = {
      put: async (r, res) => { m.set(key(r), res); },
      match: async (r, o = {}) => { const k = key(r); const hit = m.get(k) || (o.ignoreSearch ? [...m].find(([x]) => strip(x) === strip(k))?.[1] : undefined); return hit && hit.clone(); },
      add: r => c.addAll([r]),
      addAll: async (rs) => { const got = await Promise.all(rs.map(async r => { const res = await net(key(r)); if (!res.ok) throw new TypeError('bad response'); return [key(r), res]; })); got.forEach(([k, v]) => m.set(k, v)); }
    };
    return c;
  };
  const caches = { open: async n => cacheOf(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n), match: async (r, o) => { for (const n of stores.keys()) { const hit = await cacheOf(n).match(r, o); if (hit) return hit; } } };
  class Req { constructor(u, o = {}) { this.url = new URL(u, BASE).href; this.method = 'GET'; Object.assign(this, o); } }
  const self = { addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: async () => { calls.skip++; }, clients: { claim: async () => {} }, location: new URL(BASE + 'sw.js') };
  const context = vm.createContext({ self, caches, fetch: r => net(key(r)), Request: Req, Response, URL, Promise, setTimeout, clearTimeout });
  vm.runInContext(read('sw.js') + '\n;self.__cache = CACHE;', context);
  const wait = async (type, ev = {}) => { const ps = []; let answer; handlers[type]({ ...ev, waitUntil: p => ps.push(p), respondWith: p => { answer = p; } }); if (answer) return answer; await Promise.all(ps); };
  return { stores, caches, calls, wait, cache: self.__cache, get: (u, mode = 'navigate') => wait('fetch', { request: Object.assign(new Req(u), { mode, destination: '' }) }) };
};
const okNet = async u => new Response('page ' + u, { status: 200 });

await run('13', async () => {
  let w = worker(async u => { if (/\/(index\.html)?$/.test(u)) throw new TypeError('network'); return okNet(u); });
  await (await w.caches.open('als-app-v5')).put(BASE, new Response('old copy'));
  let failed = false; try { await w.wait('install'); } catch { failed = true; }
  check(failed && w.calls.skip === 0, '13 a version without the page itself is not installed');
  check(!!(await (await w.caches.open('als-app-v5')).match(BASE)), '13 the offline copy already there is kept');
  w = worker(async u => { if (/icons\/|manifest/.test(u)) throw new TypeError('network'); return okNet(u); });
  let good = true; try { await w.wait('install'); } catch { good = false; }
  check(good && w.calls.skip === 1, '13 a missing icon does not stop the app installing');
  await w.caches.open('als-app-v5'); await w.caches.open('another-app-v1'); await w.wait('activate');
  check((await w.caches.keys()).sort().join() === ['another-app-v1', w.cache].sort().join(), '13 clean-up removes only old caches of this app', (await w.caches.keys()).join());
});

await run('14', async () => {
  let status = 200;
  const w = worker(async u => status === 200 ? okNet(u) : new Response('server error', { status }));
  await w.wait('install'); status = 503;
  check((await w.get('./')).status === 200, '14 a server error gives the stored page, not the error');
  check((await w.get('./?source=pwa')).status === 200, '14 also with a query in the address');
  check((await w.get('vendor/tailwind.css', 'no-cors')).status === 200, '14 and the stored copy of an essential file');
  check((await w.get('not-stored.json', 'cors')).status === 503, '14 the error is passed on when there is no stored copy');
  status = 404;
  check((await w.get('./')).status === 404, '14 other answers from the server are left alone');
});

await run('source checks', async () => {
  const csp = read('_headers').split('\n').find(l => /^\s*Content-Security-Policy:/.test(l)) || '';
  check(/frame-ancestors 'self' https:\/\/emevidence\.org https:\/\/www\.emevidence\.org(;|$)/.test(csp), 'F-03 only this site and emevidence.org may frame the app', csp);
  const meta = (read('als-standalone.html').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  check(/default-src 'none'/.test(meta) && /connect-src 'none'/.test(meta), 'F-05 the single file carries a policy that allows no network requests', meta);
  const kt = read('android', 'app', 'src', 'main', 'java', 'org', 'emevidence', 'resusassist', 'MainActivity.kt');
  check(/if \(url\.scheme != "https"\) return true/.test(kt) && /startsWith\("\/assets\/site\/"\)/.test(kt), 'F-08 Android opens only https links, and only the bundled pages inside the app');
  check(/@JavascriptInterface\s+fun speechReady\(\): Boolean = ttsReady && !ttsFailed/.test(kt), '15 Android reports whether the speech engine has started');
});

console.log(`\nReview fixes: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
