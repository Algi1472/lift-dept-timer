// Headless-Chrome checks for TV mode (horizontal by default) at 1920x1080 and 1280x720. Run: node scripts/e2e-tv.mjs [baseUrl]
import { chromium } from 'playwright-core';

const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

for (const [W, H] of [[1920, 1080], [1280, 720]]) {
  const tag = W + 'x' + H;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => {
    // a returning user whose browser still holds the old default (clockwise) under the old key
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('ldt.rotation.v1', JSON.stringify('cw'));
      localStorage.setItem('ldt.config.v1', JSON.stringify({ mode: 'amrap', prep: 2, forTime: { cap: 0 }, amrap: { duration: 1200 }, emom: { interval: 60, rounds: 10 }, tabata: { work: 20, rest: 10, rounds: 8 }, custom: { blocks: [{ id: 'a', name: 'A', work: 40, rest: 20 }], sets: 2, setRest: 30 } }));
    }
  });
  const t = await ctx.newPage();
  t.on('pageerror', (e) => errors.push(String(e)));
  await t.goto(BASE);
  await t.waitForSelector('[data-testid=open-tv]');
  check(tag + ' setup screen: rotation selector defaults to Horizontal', (await t.locator('[role=radio][aria-checked=true]').allTextContents()).some((x) => x.includes('Horizontal')));
  await t.click('[data-testid=open-tv]');
  await t.waitForSelector('[data-testid=tv-frame]');
  const g = await t.evaluate(() => {
    const f = document.querySelector('[data-testid=tv-frame]');
    const r = f.getBoundingClientRect();
    const rv = document.querySelector('[data-testid=run-view]');
    return { rot: f.dataset.rotation, tf: getComputedStyle(f).transform, rect: [r.width, r.height], inner: [rv.clientWidth, rv.clientHeight], layout: rv.dataset.layout, stored: localStorage.getItem('ldt.rotation.v2') };
  });
  check(tag + ' TV opens horizontal (no rotation) even with legacy clockwise saved', g.rot === 'none' && g.tf === 'none' && g.layout === 'wide', JSON.stringify(g));
  check(tag + ' TV frame is the full landscape window', g.inner[0] === W && g.inner[1] === H);

  await t.keyboard.press('Space');
  await sleep(5200);
  check(tag + ' TV: working', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'work');
  await t.keyboard.press('ArrowUp');
  await t.keyboard.press('ArrowRight');
  await t.keyboard.press('ArrowUp');
  await t.keyboard.press('ArrowDown');
  await sleep(150);
  check(tag + ' TV arrows tap rounds', (await t.textContent('[data-testid=round-count]')).includes('2'));
  const m = await t.evaluate(() => {
    const c = document.querySelector('[data-testid=clock]');
    const r = c.getBoundingClientRect();
    const rv = document.querySelector('[data-testid=run-view]');
    const rr = rv.getBoundingClientRect();
    const over = [...rv.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > rr.right + 1 || b.left < rr.left - 1 || b.bottom > rr.bottom + 1 || b.top < rr.top - 1); }).length;
    const fs = (id) => parseFloat(getComputedStyle(document.querySelector('[data-testid=' + id + ']')).fontSize);
    return { text: c.textContent, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(c).fontSize), over, label: fs('phase-label'), count: fs('round-count'), scrollOk: rv.scrollWidth <= rv.clientWidth && rv.scrollHeight <= rv.clientHeight };
  });
  check(tag + ' clock is one line MM:SS', /^\d\d:\d\d$/.test(m.text) && m.h < m.w / 2, JSON.stringify(m));
  check(tag + ' digits fill 80-90% of the width (' + (m.w / W * 100).toFixed(1) + '%)', m.w / W >= 0.8 && m.w / W <= 0.9);
  check(tag + ' nothing overflows the screen', m.over === 0 && m.scrollOk);
  check(tag + ' state word readable from afar (>= 7% of height)', m.label >= H * 0.07, 'label ' + m.label.toFixed(0) + 'px, rounds ' + m.count.toFixed(0) + 'px');
  await t.screenshot({ path: SHOTS + (W === 1920 ? '06-tv-horizontal-amrap.png' : '06c-tv-horizontal-amrap-1280x720.png') });

  // keyboard still works
  await t.keyboard.press('Space');
  await sleep(200);
  const a = await t.textContent('[data-testid=clock]');
  await sleep(1300);
  check(tag + ' Space pauses', (await t.textContent('[data-testid=clock]')) === a);
  await t.keyboard.press('Space');
  await sleep(1300);
  check(tag + ' Space resumes', (await t.textContent('[data-testid=clock]')) !== a);

  // rotation remains an option
  await t.keyboard.press('o');
  await sleep(150);
  const cw = await t.evaluate(() => { const f = document.querySelector('[data-testid=tv-frame]'); const rv = document.querySelector('[data-testid=run-view]'); return { rot: f.dataset.rotation, tf: getComputedStyle(f).transform, inner: [rv.clientWidth, rv.clientHeight] }; });
  check(tag + ' O -> rotate right still works (portrait layout rotated)', cw.rot === 'cw' && cw.tf.startsWith('matrix(0, 1, -1, 0') && cw.inner[0] === H && cw.inner[1] === W, JSON.stringify(cw));
  if (W === 1920) await t.screenshot({ path: SHOTS + '05-tv-mode-rotated.png' });
  await t.keyboard.press('o');
  await sleep(150);
  check(tag + ' O -> rotate left', (await t.getAttribute('[data-testid=tv-frame]', 'data-rotation')) === 'ccw');
  await t.keyboard.press('o');
  await sleep(150);
  check(tag + ' O -> back to horizontal', (await t.getAttribute('[data-testid=tv-frame]', 'data-rotation')) === 'none');
  await t.click('[data-testid=rot-cw]');
  await sleep(100);
  check(tag + ' choice is remembered (v2 key)', (await t.evaluate(() => localStorage.getItem('ldt.rotation.v2'))) === '"cw"');
  await t.click('[data-testid=rot-none]');
  await t.keyboard.press('r');
  await sleep(150);
  check(tag + ' R resets to idle', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'idle');
  await t.screenshot({ path: SHOTS + '06d-tv-horizontal-idle-' + tag + '.png' });

  // Tabata work state
  await t.keyboard.press('Escape');
  await sleep(150);
  await t.click('[data-testid=mode-tabata]');
  await t.fill('input[aria-label="Countdown seconds"]', '1');
  await t.click('[data-testid=open-tv]');
  await t.keyboard.press('Space');
  await sleep(4200);
  const tp = await t.evaluate(() => ({ phase: document.querySelector('[data-testid=run-view]').dataset.phase, clock: document.querySelector('[data-testid=clock]').textContent, label: document.querySelector('[data-testid=phase-label]').textContent, round: document.querySelector('[data-testid=round-line]').textContent, w: document.querySelector('[data-testid=clock]').getBoundingClientRect().width }));
  check(tag + ' Tabata work shown horizontally', tp.phase === 'work' && tp.label === 'WORK' && tp.round.includes('ROUND 1 / 8') && tp.w / W >= 0.8, JSON.stringify(tp));
  await t.screenshot({ path: SHOTS + (W === 1920 ? '06b-tv-horizontal-tabata.png' : '06e-tv-horizontal-tabata-1280x720.png') });
  if (W === 1920) {
    await sleep(17500); // into the rest
    check(tag + ' Tabata rest horizontal', (await t.getAttribute('[data-testid=run-view]', 'data-phase')) === 'rest');
    await t.screenshot({ path: SHOTS + '06f-tv-horizontal-tabata-rest.png' });
  }
  await t.keyboard.press('Escape');
  await ctx.close();
}
check('no page errors', errors.length === 0, JSON.stringify(errors));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
process.exit(failed.length ? 1 : 0);
