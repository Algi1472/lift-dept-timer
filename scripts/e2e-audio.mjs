// Proves the synthesized sound actually reaches the output: an AnalyserNode on the final (post-limiter) node is sampled
// every ~15 ms while real cues play. Run: node scripts/e2e-audio.mjs [baseUrl]
import { chromium } from 'playwright-core';

const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }); // note: NO autoplay-policy override: the real policy applies
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => {
  // an old muted / zero-volume save under the old key must not matter
  if (!sessionStorage.getItem('seeded')) {
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('ldt.sound.v1', JSON.stringify({ muted: true, volume: 0, voice: false }));
    localStorage.setItem('ldt.config.v1', JSON.stringify({ mode: 'tabata', prep: 3, forTime: { cap: 0 }, amrap: { duration: 1200 }, emom: { interval: 60, rounds: 10 }, tabata: { work: 20, rest: 10, rounds: 8 }, custom: { blocks: [{ id: 'a', name: 'A', work: 40, rest: 20 }], sets: 2, setRest: 30 } }));
  }
  window.__sample = (ms) =>
    new Promise((res) => {
      const out = [];
      const id = setInterval(() => {
        out.push([performance.now(), window.__ldtEngine.peak()]);
        if (out[out.length - 1][0] - out[0][0] >= ms) {
          clearInterval(id);
          res(out);
        }
      }, 15);
    });
  addEventListener('pointerdown', () => (window.__t0 = performance.now()), true);
});
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(BASE);
await p.waitForSelector('[data-testid=start-main]');
const maxIn = (s, from, to) => Math.max(0, ...s.filter(([t]) => t >= from && t <= to).map(([, v]) => v));

check('defaults: not muted, volume audible (old muted/0 save ignored)', await p.evaluate(() => window.__ldtEngine.settings.muted === false && window.__ldtEngine.settings.volume >= 0.5), await p.evaluate(() => JSON.stringify(window.__ldtEngine.settings)));
check('banner "Tap to enable sound" shown before any tap', (await p.getAttribute('[data-testid=sound-banner]', 'data-testid')) === 'sound-banner' && (await p.textContent('[data-testid=sound-banner]')).includes('Tap to enable sound'));
check('context not running yet (autoplay policy)', (await p.evaluate(() => window.__ldtEngine.state)) !== 'running', await p.evaluate(() => window.__ldtEngine.state));

// 1) tap the banner: audible beep + banner gone
// (headless Chrome has no audio device: its audio clock can take a second or two to start, so give the beep 4 s)
let sampling = p.evaluate(() => window.__sample(4000));
await p.tap('[data-testid=sound-banner]');
let s = await sampling;
check('tapping the banner starts the context', (await p.evaluate(() => window.__ldtEngine.state)) === 'running');
check('banner disappears once running', (await p.locator('[data-testid=sound-banner]').count()) === 0);
const bannerPeak = maxIn(s, 0, 1e15);
check('banner tap plays an audible beep (analyser peak > 0.1)', bannerPeak > 0.1, 'peak ' + bannerPeak.toFixed(3));

// 2) Sound check button beeps immediately
sampling = p.evaluate(() => window.__sample(700));
await p.tap('[data-testid=sound-check]');
const tClick = await p.evaluate(() => window.__t0);
s = await sampling;
const first = s.find(([t, v]) => t >= tClick && v > 0.05);
check('Sound check: audible within 250 ms of the tap', !!first && first[0] - tClick < 250, first ? (first[0] - tClick).toFixed(0) + 'ms, peak ' + maxIn(s, tClick, tClick + 700).toFixed(2) : 'silent');
await p.waitForTimeout(100);

// 3) A real workout: Tabata, 3 s countdown. Expect sound at 0 (ready blip + 3), 1 (2), 2 (1), 3 (horn).
await p.evaluate(() => window.__ldtEngine.cancel());
await sleep(14000); // let the sound check cue queue (nothing is cancelled by sound check itself) drain
sampling = p.evaluate(() => window.__sample(6500));
await p.tap('[data-testid=start-main]');
const t0 = await p.evaluate(() => window.__t0);
s = await sampling;
const win = (T, w = 450) => maxIn(s, t0 + T * 1000 - 60, t0 + T * 1000 + w);
const peaks = { ready_3: win(0), beep_2: win(1), beep_1: win(2), horn: win(3, 900) };
check('Start: instant confirmation sound at 0 s', peaks.ready_3 > 0.1, JSON.stringify(peaks));
check('countdown beep "2" at 1 s is audible', peaks.beep_2 > 0.1);
check('countdown beep "1" at 2 s is audible', peaks.beep_1 > 0.1);
check('start horn at 3 s is audible and loud', peaks.horn > 0.25, 'horn peak ' + peaks.horn.toFixed(2));
const quiet = maxIn(s, t0 + 1400, t0 + 1900); // between beeps: silence (proves we are measuring cues, not noise)
check('silence between cues (measurement is real)', quiet < 0.02, 'quiet ' + quiet.toFixed(4));
const st = await p.evaluate(() => window.__ldtEngine.state);
check('AudioContext running during the workout', st === 'running', st);

// 4) Context suspended / interrupted (tab hidden, phone call, lock screen) -> banner; unpause recovers
await p.tap('[data-testid=pause]');
await p.evaluate(() => window.__ldtEngine.ctx.suspend());
await sleep(200);
check('suspended context shows the banner', (await p.locator('[data-testid=sound-banner]').count()) === 1, await p.evaluate(() => window.__ldtEngine.state));
await p.tap('[data-testid=resume]');
await sleep(300);
check('Resume (unpause) re-resumes the context and clears the banner', (await p.evaluate(() => window.__ldtEngine.state)) === 'running' && (await p.locator('[data-testid=sound-banner]').count()) === 0);
await p.evaluate(() => window.__ldtEngine.ctx.suspend());
sampling = p.evaluate(() => window.__sample(8000));
await sleep(200);
await p.tap('[data-testid=reset]');
await p.tap('[data-testid=start-main]');
await sleep(300);
check('Start re-resumes a suspended context', (await p.evaluate(() => window.__ldtEngine.state)) === 'running');
s = await sampling;
check('...and the cues are audible afterwards (horn after restart)', maxIn(s, 0, 1e15) > 0.25);

// 5) mute still silences
await p.tap('[data-testid=reset]');
await p.click('[role=switch][aria-label="Sound on"]');
sampling = p.evaluate(() => window.__sample(1500));
await p.tap('[data-testid=sound-check]');
s = await sampling;
check('muted: silent', maxIn(s, 0, 1e15) < 0.005, 'peak ' + maxIn(s, 0, 1e15).toFixed(4));
check('muted: no banner nagging', (await p.locator('[data-testid=sound-banner]').count()) === 0);

check('no page errors', errors.length === 0, JSON.stringify(errors));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
process.exit(failed.length ? 1 : 0);
