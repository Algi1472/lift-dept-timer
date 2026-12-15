import { describe, expect, it } from 'vitest';
import { CueScheduler, LOOKAHEAD_HIDDEN_MS, LOOKAHEAD_VISIBLE_MS, buildCues, type CueSink } from './cues';
import { buildPlan, defaultConfig } from './plan';
import type { Cue, CueType, TimerConfig } from './types';

const cfg = (over: Partial<TimerConfig>): TimerConfig => ({ ...defaultConfig(), ...over });
const at = (cues: Cue[], type: CueType) => cues.filter((c) => c.type === type).map((c) => c.t);

describe('buildCues', () => {
  it('Tabata: countdown 3-2-1, horn, round/rest changes, last-3s beeps, buzzer', () => {
    const plan = buildPlan(cfg({ mode: 'tabata' }));
    const cues = buildCues(plan);
    expect(at(cues, 'countdown')).toEqual([7000, 8000, 9000]);
    expect(cues.filter((c) => c.type === 'countdown').map((c) => c.n)).toEqual([3, 2, 1]);
    expect(at(cues, 'start')).toEqual([10000]);
    // work->rest at 30s, 60s, ... (7 rests)
    expect(at(cues, 'rest')).toEqual([30000, 60000, 90000, 120000, 150000, 180000, 210000]);
    // rest->work (new round) at 40s, 70s, ...
    expect(at(cues, 'round')).toEqual([40000, 70000, 100000, 130000, 160000, 190000, 220000]);
    // last three seconds of every one of the 15 intervals (+ none for prep)
    const ticks = at(cues, 'tick');
    expect(ticks).toHaveLength(15 * 3);
    expect(ticks.slice(0, 3)).toEqual([27000, 28000, 29000]); // end of first work at 30s
    expect(ticks.slice(3, 6)).toEqual([37000, 38000, 39000]); // end of first rest at 40s
    expect(at(cues, 'finish')).toEqual([240000]);
    expect(at(cues, 'halfway')).toEqual([]);
  });

  it('AMRAP 20: halfway, one-minute, ten-seconds and buzzer at the right moments', () => {
    const cues = buildCues(buildPlan(cfg({ mode: 'amrap', amrap: { duration: 1200 } })));
    expect(at(cues, 'start')).toEqual([10000]);
    expect(at(cues, 'halfway')).toEqual([10000 + 600000]);
    expect(at(cues, 'oneMinute')).toEqual([10000 + 1140000]);
    expect(at(cues, 'tenSeconds')).toEqual([10000 + 1190000]);
    expect(at(cues, 'tick')).toEqual([1207000, 1208000, 1209000]);
    expect(at(cues, 'finish')).toEqual([1210000]);
  });

  it('short AMRAPs skip alerts that would collide or make no sense', () => {
    const two = buildCues(buildPlan(cfg({ mode: 'amrap', prep: 0, amrap: { duration: 120 } })));
    expect(at(two, 'halfway')).toEqual([60000]);
    expect(at(two, 'oneMinute')).toEqual([]); // would be the same instant as halfway
    const one = buildCues(buildPlan(cfg({ mode: 'amrap', prep: 0, amrap: { duration: 60 } })));
    expect(at(one, 'halfway')).toEqual([]);
    expect(at(one, 'oneMinute')).toEqual([]);
  });

  it('EMOM: a round chime at every interval, last-3s beeps in each, no rest cues', () => {
    const cues = buildCues(buildPlan(cfg({ mode: 'emom', prep: 3, emom: { interval: 60, rounds: 4 } })));
    expect(at(cues, 'countdown')).toEqual([0, 1000, 2000]);
    expect(at(cues, 'start')).toEqual([3000]);
    expect(at(cues, 'round')).toEqual([63000, 123000, 183000]);
    expect(at(cues, 'rest')).toEqual([]);
    expect(at(cues, 'tick')).toHaveLength(12);
    expect(at(cues, 'finish')).toEqual([243000]);
  });

  it('Custom: set rest has its own cue', () => {
    const cues = buildCues(
      buildPlan(
        cfg({
          mode: 'custom',
          prep: 0,
          custom: { blocks: [{ id: 'a', name: 'A', work: 30, rest: 10 }, { id: 'b', name: 'B', work: 30, rest: 10 }], sets: 2, setRest: 45 },
        }),
      ),
    );
    // A30 r10 B30 | setrest45 | A30 r10 B30
    expect(at(cues, 'rest')).toEqual([30000, 145000]);
    expect(at(cues, 'setrest')).toEqual([70000]);
    expect(at(cues, 'round')).toEqual([40000, 115000, 155000]);
    expect(at(cues, 'finish')).toEqual([185000]);
  });

  it('segments of 4s or less get no last-3s beeps (they would just be noise)', () => {
    const cues = buildCues(buildPlan(cfg({ mode: 'tabata', prep: 0, tabata: { work: 4, rest: 4, rounds: 2 } })));
    expect(at(cues, 'tick')).toEqual([]);
  });

  it('For Time: minute chimes when uncapped, cap alerts when capped', () => {
    const open = buildCues(buildPlan(cfg({ mode: 'fortime', forTime: { cap: 0 } })));
    expect(at(open, 'minute').slice(0, 3)).toEqual([70000, 130000, 190000]);
    expect(at(open, 'finish')).toEqual([]);
    const capped = buildCues(buildPlan(cfg({ mode: 'fortime', prep: 0, forTime: { cap: 600 } })));
    expect(at(capped, 'halfway')).toEqual([300000]);
    expect(at(capped, 'oneMinute')).toEqual([540000]);
    expect(at(capped, 'finish')).toEqual([600000]);
  });

  it('is sorted by time', () => {
    for (const mode of ['fortime', 'amrap', 'emom', 'tabata', 'custom'] as const) {
      const cues = buildCues(buildPlan(cfg({ mode })));
      for (let i = 1; i < cues.length; i++) expect(cues[i].t).toBeGreaterThanOrEqual(cues[i - 1].t);
    }
  });
});

// ---- scheduling simulation -------------------------------------------------------------------

interface Hit { cue: Cue; absMs: number; scheduledAtMs: number }
class FakeSink implements CueSink {
  hits: Hit[] = [];
  cancels = 0;
  constructor(private clock: () => number) {}
  play(cue: Cue, delaySec: number) {
    this.hits.push({ cue, absMs: this.clock() + delaySec * 1000, scheduledAtMs: this.clock() });
  }
  cancel() {
    this.cancels++;
  }
}

/** Run a workout against a fake wall clock; ticks happen every `tickMs` (jittery timers in a background tab = big tickMs). */
function simulate(plan: ReturnType<typeof buildPlan>, tickMs: number, lookahead: number) {
  let wall = 1_000_000; // arbitrary epoch
  const sink = new FakeSink(() => wall);
  const sched = new CueScheduler(buildCues(plan), sink);
  const startWall = wall;
  sched.seek(0);
  const end = plan.totalMs!;
  while (wall - startWall <= end + 3000) {
    sched.tick(wall - startWall, lookahead);
    wall += tickMs;
  }
  return { sink, startWall, cues: buildCues(plan) };
}

describe('CueScheduler', () => {
  const plan = buildPlan(cfg({ mode: 'tabata' }));

  for (const [name, tickMs, lookahead] of [
    ['foreground 50ms timer', 50, LOOKAHEAD_VISIBLE_MS],
    ['sluggish 250ms timer', 250, LOOKAHEAD_VISIBLE_MS],
    ['throttled background 1s timer', 1000, LOOKAHEAD_HIDDEN_MS],
    ['intensively throttled 60s timer', 60000, LOOKAHEAD_HIDDEN_MS],
  ] as const) {
    it('every cue sounds exactly once at its exact time: ' + name, () => {
      const { sink, startWall, cues } = simulate(plan, tickMs, lookahead);
      expect(sink.hits).toHaveLength(cues.length);
      sink.hits.forEach((h, i) => {
        expect(h.cue).toEqual(cues[i]);
        expect(h.absMs - startWall).toBe(cues[i].t); // sounds at the cue's own timestamp
        expect(h.scheduledAtMs).toBeLessThanOrEqual(h.absMs); // handed over in advance, never late
      });
    });
  }

  it('pause cancels pending audio and resume re-plans from the paused position without repeats', () => {
    let wall = 0;
    const sink = new FakeSink(() => wall);
    const cues = buildCues(plan);
    const sched = new CueScheduler(cues, sink);
    sched.seek(0);
    // run 8.5s (countdown 3 scheduled at 7s, 2 at 8s... and look-ahead has 9s queued)
    for (; wall <= 8500; wall += 50) sched.tick(wall);
    const before = sink.hits.length;
    expect(before).toBeGreaterThan(0);
    sched.cancel();
    expect(sink.cancels).toBe(1);
    const pausedAt = 8500;
    // 30 seconds of real time pass while paused
    wall += 30000;
    const resumeWall = wall;
    sched.seek(pausedAt);
    for (; wall <= resumeWall + 232000; wall += 50) sched.tick(pausedAt + (wall - resumeWall));
    // Cues that were queued but cancelled (t >= pausedAt) must be re-queued exactly once, at the right new time.
    const after = sink.hits.slice(before);
    const expected = cues.filter((c) => c.t >= pausedAt);
    expect(after.map((h) => h.cue)).toEqual(expected);
    after.forEach((h) => expect(h.absMs - resumeWall).toBe(h.cue.t - pausedAt));
  });

  it('drops stale cues after a long freeze but still sounds the finish buzzer', () => {
    const sink = new FakeSink(() => 0);
    const cues = buildCues(plan);
    const sched = new CueScheduler(cues, sink);
    sched.seek(0);
    sched.tick(plan.totalMs! + 1000); // phone slept through the whole workout
    expect(sink.hits.map((h) => h.cue.type)).toEqual(['finish']);
    expect(sink.hits[0].absMs).toBe(0); // plays immediately
  });
});
