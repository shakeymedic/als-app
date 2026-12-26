// From the repository root: node test/e2e-explore/run.cjs [journey ...]
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');
const cases = require('./journeys.cjs');
const root = path.resolve(__dirname, '../..');
const out = path.join(__dirname, 'evidence');
fs.mkdirSync(out, { recursive: true });
process.env.TMPDIR = __dirname;
const { chromium } = require('playwright');
const types = { html: 'text/html', js: 'application/javascript', css: 'text/css',
  png: 'image/png', webmanifest: 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = req.url.split('?')[0].slice(1) || 'index.html';
  if (file === 'entry') return res.end('<a href="/">Open local app</a>');
  if (!/^(index\.html|sw(-register)?\.js|manifest\.webmanifest|vendor\/[\w.-]+\.(css|js)|icons\/[\w.-]+\.png)$/.test(file)
      || !fs.existsSync(path.join(root, file))) return res.writeHead(404).end();
  res.setHeader('Content-Type', types[file.split('.').pop()]);
  fs.createReadStream(path.join(root, file)).pipe(res);
});
const clean = s => String(s).replace(/\S*@\S*|[\w-]{32,}|https?:\/\/\S+/g, '[redacted]');
const sizes = [{ width: 390, height: 844 }, { width: 1280, height: 800 }];
async function run(browser, origin, name, viewport, round) {
  const phone = viewport.width === 390;
  const key = name + '-' + viewport.width + '-' + round;
  const result = { journey: name, viewport, round, observations: {}, errors: [], failed: [], dialogs: [], shots: [] };
  const ctx = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone,
    locale: 'en-GB', timezoneId: 'Europe/London', permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(4000);
  let offline = false;
  const localPath = u => new URL(u).origin === origin ? clean(new URL(u).pathname) : '[external]';
  await ctx.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort('blockedbyclient'));
  ctx.on('requestfailed', req => result.failed.push({ offline, path: localPath(req.url()),
    reason: clean(req.failure()?.errorText), worker: !!req.serviceWorker() }));
  ctx.on('response', r => { if (r.status() >= 400) result.failed.push({ offline,
    path: localPath(r.url()), status: r.status() }); });
  ctx.on('console', m => { if (m.type() === 'error') result.errors.push({ offline, message: clean(m.text()) }); });
  ctx.on('weberror', e => result.errors.push({ offline, exception: clean(e.error().message) }));
  ctx.on('dialog', async d => { result.dialogs.push(d.type()); await d.accept(); });
  const p = await ctx.newPage();
  const loc = sel => typeof sel === 'string' ? p.locator(sel).first() : sel;
  const see = async sel => loc(sel).waitFor({ state: 'visible' });
  const read = async sel => (await loc(sel).innerText()).trim();
  const fill = (sel, value) => loc(sel).fill(value);
  let last = 0;
  const hit = async sel => {
    // Allow the app's 500 ms accidental double-tap protection to expire.
    if (Date.now() - last < 530) await pause(530 - (Date.now() - last));
    const el = loc(sel);
    if (phone) await el.tap(); else await el.click();
    last = Date.now();
  };
  const shot = async (label, page = p, focus = null) => {
    if (focus) await loc(focus).evaluate(el => el.scrollIntoView({ block: 'center' }));
    const file = label + '-' + viewport.width + '-' + round + '.png';
    await page.screenshot({ path: path.join(out, file), animations: 'disabled',
      mask: [page.locator('a[href^="mailto:"]')] });
    result.shots.push(file);
  };
  const obs = (k, v) => { result.observations[k] = v; };
  const printShot = async label => {
    const pdf = await p.pdf({ format: 'A4' });
    const file = label + '-' + viewport.width + '-' + round + '.png';
    const png = execFileSync('pdftoppm', ['-png', '-singlefile', '-r', '110', '-'], { input: pdf });
    fs.writeFileSync(path.join(out, file), png);
    result.shots.push(file);
    return pdf;
  };
  try {
    if (name === 'navigation') {
      await p.goto(origin + '/entry');
      await hit('a');
    } else await p.goto(origin);
    await see('#start-arrest-btn');
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await cases[name]({ p, ctx, phone, origin, loc, read, see, fill, hit, shot, printShot, obs, assert,
      goOffline: async value => { offline = value; await ctx.setOffline(value); },
      dialog: text => hit(p.locator('#app-dialog-buttons button').filter({ hasText: text }).first()),
      close: () => hit('#summary-modal [aria-label="Close"]') });
    result.complete = true;
  } catch (err) {
    result.complete = false;
    result.error = clean(err.stack).slice(0, 650);
    await shot('debug-' + name).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    console.log(key, result.complete ? 'completed' : result.error,
      'errors:', result.errors.length, 'failed requests:', result.failed.length);
  }
  return result;
}
(async () => {
  const selected = process.argv.slice(2);
  const names = selected.length ? selected : Object.keys(cases);
  names.forEach(n => assert(Object.hasOwn(cases, n)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    console.log('Chromium', browser.version());
    const results = [];
    for (let round = 1; round <= Number(process.env.ROUNDS || 2); round++) {
      for (let i = 0; i < names.length; i += 2) {
        results.push(...await Promise.all(names.slice(i, i + 2).flatMap(name =>
          sizes.map(size => run(browser, origin, name, size, round)))));
      }
    }
    fs.writeFileSync(path.join(out, selected.length ? 'subset.json' : 'runs.json'),
      JSON.stringify({ chromium: browser.version(), results }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(e => { console.error(clean(e.message)); process.exitCode = 1; }).finally(() => server.close());
