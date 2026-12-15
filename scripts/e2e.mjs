// Headless-Chrome end-to-end checks + screenshots. Run: node scripts/e2e.mjs [baseUrl]
import { chromium } from 'playwright-core';

const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const initScript = () => {
  window.__osc = [];
  window.__speech = [];
  window.__wl = { req: 0, rel: 0 };
  const orig = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    const o = orig.call(this);
    const rec = { freq: 0, type: '', when: 0 };
    const sv = o.frequency.setValueAtTime.bind(o.frequency);
    o.frequency.setValueAtTime = (v, t) => {
      if (!rec.freq) rec.freq = v;
      return sv(v, t);
    };
    const st = o.start.bind(o);
    o.start = (w) => {
      rec.when = w;
      rec.type = o.type;
      window.__osc.push(rec);
      return st(w);
    };
    return o;
  };
  if (window.speechSynthesis) {
    window.speechSynthesis.speak = (u) => window.__speech.push(u.text);
  }
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: async () => { window.__wl.req++; return { release: async () => { window.__wl.rel++; } }; } },
  });
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

// ---------------------------------------------------------------- mobile 390px
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mctx.addInitScript(initScript);
const m = await mctx.newPage();
const errors = [];
m.on('pageerror', (e) => errors.push(String(e)));
m.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
await m.goto(BASE);
await m.waitForSelector('[data-testid=mode-amrap]');
await m.screenshot({ path: SHOTS + '01-mode-picker.png' });
await m.screenshot({ path: SHOTS + '01b-mode-picker-full-page.png', fullPage: true });
check('mobile: no horizontal overflow', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
check('mobile: five modes offered', (await m.locator('[data-testid^=mode-]').count()) === 5);
check('font is Inter', await m.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Inter')));

// --- AMRAP with the default 10s countdown
await m.click('[data-testid=mode-amrap]');
await m.click('[data-testid=start-main]');
await m.waitForSelector('[data-testid=run-view]');
check('AMRAP starts in prep', (await m.getAttribute('[data-testid=run-view]', 'data-phase')) === 'prep');
await sleep(12500);
check('AMRAP in work after countdown', (await m.getAttribute('[data-testid=run-view]', 'data-phase')) === 'work');
const clock1 = await m.textContent('[data-testid=clock]');
check('AMRAP clock counts down from 20:00 (~19:57)', /^19:5[5-9]$/.test(clock1.trim()), clock1);
await m.click('[data-testid=round-tap]');
await m.click('[data-testid=round-tap]');
await m.click('[data-testid=round-tap]');
check('round tap counter = 3', (await m.textContent('[data-testid=round-count]')).trim() === '3');
await m.click('button[aria-label="Remove a round"]');
check('undo round = 2', (await m.textContent('[data-testid=round-count]')).trim() === '2');
await m.click('[data-testid=round-tap]');
await m.screenshot({ path: SHOTS + '02-amrap-running.png' });
const wl = await m.evaluate(() => window.__wl);
check('wake lock requested while running', wl.req >= 1, JSON.stringify(wl));

// audio schedule vs. expected
const osc = await m.evaluate(() => window.__osc);
const horn = osc.filter((o) => o.freq === 233 && o.type === 'sawtooth');
const T0 = horn[0].when - 10;
const rel = (f, type) => osc.filter((o) => o.freq === f && (!type || o.type === type)).map((o) => +(o.when - T0).toFixed(3));
const near = (arr, t, tol = 0.03) => arr.some((x) => Math.abs(x - t) <= tol);
const c880 = rel(880, 'sine'), c1175 = rel(1175, 'sine');
check('countdown beeps at 7s, 8s (880Hz) and 9s (1175Hz)', near(c880, 7) && near(c880, 8) && near(c1175, 9), JSON.stringify({ c880, c1175 }));
check('start horn at 10s (3 layered oscillators)', near(rel(233), 10) && near(rel(311), 10) && near(rel(117), 10));
check('only one horn, no stray cues yet', horn.length === 1);
const st1 = await m.evaluate(() => window.__ldtEngine.state);
check('AudioContext running', st1 === 'running', st1);

// pause / resume / background freeze
await m.click('[data-testid=pause]');
const pausedClock = (await m.textContent('[data-testid=clock]')).trim();
await sleep(2500);
check('pause holds the clock', (await m.textContent('[data-testid=clock]')).trim() === pausedClock, pausedClock);
await m.click('[data-testid=resume]');
await sleep(1200);
check('resume continues counting down', (await m.textContent('[data-testid=clock]')).trim() !== pausedClock);

// Freeze the page like a backgrounded/slept tab: JS timers stop; the clock must still be right on return.
const tBefore = await m.evaluate(() => Date.now());
const clockBefore = (await m.textContent('[data-testid=clock]')).trim();
const cdp = await mctx.newCDPSession(m);
let frozeOk = true;
try {
  await cdp.send('Page.enable');
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await sleep(6000);
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
} catch (e) {
  frozeOk = false;
  console.log('freeze not supported: ' + e.message);
}
await sleep(700);
const tAfter = await m.evaluate(() => Date.now());
const clockAfter = (await m.textContent('[data-testid=clock]')).trim();
const toSec = (c) => { const [a, b] = c.split(':').map(Number); return a * 60 + b; };
const dropped = toSec(clockBefore) - toSec(clockAfter);
const realElapsed = (tAfter - tBefore) / 1000;
check('after a frozen/backgrounded tab the clock still matches wall time', frozeOk && Math.abs(dropped - realElapsed) <= 1.5, 'clock dropped ' + dropped + 's, wall ' + realElapsed.toFixed(1) + 's');

await m.click('[data-testid=reset]');
check('reset returns to setup', await m.isVisible('[data-testid=start-main]'));

// --- Tabata default 20/10 x8, wait into the first rest
await m.click('[data-testid=mode-tabata]');
await m.click('[data-testid=start-main]');
const tabataStart = Date.now();
await m.evaluate(() => (window.__osc.length = 0));
await sleep(Math.max(0, 10000 + 20000 + 2500 - (Date.now() - tabataStart)));
const ph = await m.getAttribute('[data-testid=run-view]', 'data-phase');
check('Tabata reaches REST after 10s + 20s', ph === 'rest', ph);
check('Tabata rest label', (await m.textContent('[data-testid=phase-label]')).trim() === 'REST');
check('Tabata round line', (await m.textContent('[data-testid=round-line]')).includes('ROUND 1 / 8'));
await m.screenshot({ path: SHOTS + '03-tabata-rest.png' });
const osc2 = await m.evaluate(() => window.__osc);
const h2 = osc2.find((o) => o.freq === 233);
const T1 = h2.when - 10;
const r2 = (f, type) => osc2.filter((o) => o.freq === f && (!type || o.type === type)).map((o) => +(o.when - T1).toFixed(3));
check('Tabata beeps at 27s, 28s, 29s (last 3s of work)', [27, 28, 29].every((t) => near(r2(740, 'square'), t)), JSON.stringify(r2(740, 'square')));
check('Tabata work->rest sound at 30s (523Hz + 349Hz)', near(r2(523, 'triangle'), 30) && near(r2(349, 'triangle'), 30.18, 0.04), JSON.stringify([r2(523, 'triangle'), r2(349, 'triangle')]));
await sleep(8000);
const osc3 = await m.evaluate(() => window.__osc);
const T2 = osc3.find((o) => o.freq === 233).when - 10;
const r3 = (f, type) => osc3.filter((o) => o.freq === f && (!type || o.type === type)).map((o) => +(o.when - T2).toFixed(3));
check('Tabata rest beeps 37-39s then new round chime at 40s (660/880/1175 triangle)', [37, 38, 39].every((t) => near(r3(740, 'square'), t)) && near(r3(660, 'triangle'), 40) && near(r3(880, 'triangle'), 40.11) && near(r3(1175, 'triangle'), 40.22), JSON.stringify(r3(660, 'triangle')));
check('Tabata back in work, ROUND 2 / 8', (await m.textContent('[data-testid=round-line]')).includes('ROUND 2 / 8'));
await m.click('[data-testid=reset]');

// --- mute: nothing is synthesized
await m.evaluate(() => (window.__osc.length = 0));
await m.fill('input[aria-label="Countdown seconds"]', '3');
await m.click('[role=switch][aria-label="Sound on"]');
await m.click('[data-testid=start-main]');
await sleep(5200);
check('muted: no oscillators started', (await m.evaluate(() => window.__osc.length)) === 0);
await m.click('[data-testid=reset]');
await m.click('[role=switch][aria-label="Sound on"]');

// --- spoken cues
await m.click('[role=switch][aria-label="Spoken cues"]');
await m.evaluate(() => { window.__speech.length = 0; });
await m.click('[data-testid=start-main]');
await sleep(4500);
const speech = await m.evaluate(() => window.__speech);
check('spoken 3-2-1-Go via speechSynthesis', ['3', '2', '1', 'Go'].every((w) => speech.includes(w)), JSON.stringify(speech));
await m.click('[data-testid=reset]');
await m.click('[role=switch][aria-label="Spoken cues"]');

// --- custom editor
await m.click('[data-testid=mode-custom]');
await m.click('text=+ Add block');
await m.fill('input[aria-label="Block 1 name"]', 'Row');
await m.fill('input[aria-label="Block 2 name"]', 'Burpees');
await m.fill('input[aria-label="Block 3 name"]', 'Rest & reset');
await m.evaluate(() => document.querySelector('[data-testid=custom-editor]').scrollIntoView({ block: 'start' }));
await sleep(200);
await m.screenshot({ path: SHOTS + '04-custom-editor.png' });
await m.evaluate(() => document.querySelector('[data-testid=custom-editor]').closest('section').scrollIntoView());
await m.screenshot({ path: SHOTS + '04b-custom-editor-full-page.png', fullPage: true });

// --- presets in localStorage
await m.fill('input[aria-label="Preset name"]', 'Friday Burner');
await m.click('[data-testid=save-preset]');
await m.reload();
await m.waitForSelector('[data-testid=preset-list]');
check('preset persisted across reload', (await m.textContent('[data-testid=preset-list]')).includes('Friday Burner'));
check('last config persisted (Custom mode still selected)', (await m.getAttribute('[data-testid=mode-custom]', 'aria-checked')) === 'true');
await m.click('[data-testid=mode-amrap]');
await m.click('[data-testid=preset-load]');
check('loading a preset restores its mode', (await m.getAttribute('[data-testid=mode-custom]', 'aria-checked')) === 'true');

// --- sound check button plays every cue type
await m.evaluate(() => (window.__osc.length = 0));
await m.click('[data-testid=sound-check]');
await sleep(600);
check('sound check schedules oscillators', (await m.evaluate(() => window.__osc.length)) > 5);

// manifest / sw
const manifest = await (await m.request.get(BASE + 'manifest.webmanifest')).json();
check('PWA manifest has name + icons', manifest.name.includes('Lift Dept') && manifest.icons.length >= 3 && manifest.display === 'standalone');
const swOk = await m.evaluate(async () => { const r = await navigator.serviceWorker?.getRegistration(); return !!r; });
check('service worker registered', swOk);
await mctx.close();

// ---------------------------------------------------------------- TV 1920x1080
const tctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await tctx.addInitScript(initScript);
await tctx.addInitScript(() => {
  if (!localStorage.getItem('ldt.config.v1')) {
    localStorage.setItem('ldt.config.v1', JSON.stringify({ mode: 'amrap', prep: 2, forTime: { cap: 0 }, amrap: { duration: 1200 }, emom: { interval: 60, rounds: 10 }, tabata: { work: 20, rest: 10, rounds: 8 }, custom: { blocks: [{ id: 'a', name: 'A', work: 40, rest: 20 }], sets: 2, setRest: 30 } }));
  }
});
const t = await tctx.newPage();
t.on('pageerror', (e) => errors.push(String(e)));
await t.goto(BASE);
await t.waitForSelector('[data-testid=open-tv]');
await t.click('[data-testid=open-tv]');
await t.waitForSelector('[data-testid=tv-frame]');
const geo = await t.evaluate(() => {
  const f = document.querySelector('[data-testid=tv-frame]');
  const r = f.getBoundingClientRect();
  const rv = document.querySelector('[data-testid=run-view]');
  return { rotation: f.dataset.rotation, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], inner: [rv.clientWidth, rv.clientHeight], transform: getComputedStyle(f).transform };
});
check('TV: frame covers the 1920x1080 window', geo.rect[2] === 1920 && geo.rect[3] === 1080 && geo.rect[0] === 0 && geo.rect[1] === 0, JSON.stringify(geo));
check('TV: content is laid out portrait (1080x1920) then rotated', geo.inner[0] === 1080 && geo.inner[1] === 1920, JSON.stringify(geo.inner));
check('TV: default rotation is clockwise 90deg', geo.rotation === 'cw' && geo.transform.startsWith('matrix(0, 1, -1, 0'), geo.transform);
await t.keyboard.press('Space');
await sleep(500);
check('TV key Space starts (prep)', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'prep');
await sleep(2300);
check('TV: now working', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'work');
await t.keyboard.press('ArrowUp');
await t.keyboard.press('ArrowRight');
await t.keyboard.press('ArrowUp');
await t.keyboard.press('ArrowDown');
await sleep(150);
check('TV arrows tap rounds (3 up, 1 down = 2)', (await t.textContent('[data-testid=round-count]')).includes('2'));
const digits = await t.evaluate(() => {
  const c = document.querySelector('[data-testid=clock]');
  return { fs: parseFloat(getComputedStyle(c).fontSize), stacked: c.children.length === 3, rect: (() => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })() };
});
check('TV: huge stacked digits (>= 500px font)', digits.fs >= 500 && digits.stacked, JSON.stringify(digits));
check('TV: digits box fits inside the window after rotation', digits.rect[0] <= 1920 && digits.rect[1] <= 1080);
await t.screenshot({ path: SHOTS + '05-tv-mode-rotated.png' });
await t.keyboard.press('Space');
await sleep(200);
const frozenA = (await t.textContent('[data-testid=clock]')).replace(/\s/g, '');
await sleep(1500);
check('TV key Space pauses', (await t.textContent('[data-testid=clock]')).replace(/\s/g, '') === frozenA);
await t.keyboard.press('Space');
await sleep(1300);
check('TV key Space resumes', (await t.textContent('[data-testid=clock]')).replace(/\s/g, '') !== frozenA);
await t.keyboard.press('o');
await sleep(150);
const ccw = await t.evaluate(() => { const f = document.querySelector('[data-testid=tv-frame]'); return { rot: f.dataset.rotation, tf: getComputedStyle(f).transform }; });
check('TV key O -> counter-clockwise', ccw.rot === 'ccw' && ccw.tf.startsWith('matrix(0, -1, 1, 0'), JSON.stringify(ccw));
await t.screenshot({ path: SHOTS + '05b-tv-mode-counter-clockwise.png' });
await t.keyboard.press('o');
await sleep(150);
const none = await t.evaluate(() => { const f = document.querySelector('[data-testid=tv-frame]'); const r = f.getBoundingClientRect(); return { rot: f.dataset.rotation, size: [r.width, r.height], tf: getComputedStyle(f).transform }; });
check('TV key O -> no rotation (full 1920x1080 landscape)', none.rot === 'none' && none.size[0] === 1920 && none.size[1] === 1080 && none.tf === 'none', JSON.stringify(none));
await t.screenshot({ path: SHOTS + '05c-tv-mode-no-rotation.png' });
await t.click('[data-testid=rot-cw]');
await t.keyboard.press('r');
await sleep(150);
check('TV key R resets to idle', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'idle' && (await t.getAttribute('[data-testid=tv-frame]', 'data-rotation')) === 'cw');
// Tabata work in TV (red fill) for a second look
await t.keyboard.press('Escape');
await sleep(150);
check('TV Esc leaves TV mode', await t.isVisible('[data-testid=start-main]'));
await t.reload();
await t.click('[data-testid=mode-tabata]');
await t.fill('input[aria-label="Countdown seconds"]', '1');
await t.click('[data-testid=open-tv]');
await t.keyboard.press('Space');
await sleep(2500);
await t.screenshot({ path: SHOTS + '05d-tv-tabata-work-rotated.png' });
await t.keyboard.press('Escape');
check('no console/page errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await tctx.close();
await browser.close();

const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
process.exit(failed.length ? 1 : 0);
