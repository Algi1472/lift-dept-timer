import { describe, expect, it } from 'vitest';
import { buildPlan, defaultConfig, formatClock, locate, sanitize } from './plan';
import type { TimerConfig } from './types';

const cfg = (over: Partial<TimerConfig>): TimerConfig => ({ ...defaultConfig(), ...over });
const kinds = (c: TimerConfig) => buildPlan(c).segments.map((s) => s.kind);

describe('buildPlan', () => {
  it('Tabata default is 20/10 x8 with no rest after the last round', () => {
    const c = defaultConfig();
    expect(c.tabata).toEqual({ work: 20, rest: 10, rounds: 8 });
    const p = buildPlan({ ...c, mode: 'tabata' });
    expect(p.segments.map((s) => s.kind)).toEqual(['prep', ...Array(7).fill(['work', 'rest']).flat(), 'work']);
    expect(p.workMs).toBe(8 * 20000 + 7 * 10000); // 3:50 of work
    expect(p.totalMs).toBe(10000 + 230000);
    expect(p.segments[1].round).toBe(1);
    expect(p.segments.at(-1)!.round).toBe(8);
  });

  it('segments are contiguous', () => {
    for (const mode of ['amrap', 'emom', 'tabata', 'custom'] as const) {
      const p = buildPlan(cfg({ mode }));
      p.segments.reduce((t, s) => {
        expect(s.start).toBe(t);
        return t + (s.dur ?? 0);
      }, 0);
    }
  });

  it('AMRAP counts down one block', () => {
    const p = buildPlan(cfg({ mode: 'amrap', amrap: { duration: 1200 } }));
    expect(p.segments).toHaveLength(2);
    expect(p.workMs).toBe(1200000);
    expect(p.totalMs).toBe(1210000);
  });

  it('EMOM: every N seconds for X rounds', () => {
    const p = buildPlan(cfg({ mode: 'emom', prep: 0, emom: { interval: 90, rounds: 5 } }));
    expect(p.segments).toHaveLength(5);
    expect(p.segments.every((s) => s.kind === 'work' && s.dur === 90000)).toBe(true);
    expect(p.totalMs).toBe(450000);
    expect(p.segments[4].round).toBe(5);
    expect(p.segments[4].rounds).toBe(5);
  });

  it('For Time: open-ended without cap, finite with cap', () => {
    const open = buildPlan(cfg({ mode: 'fortime', forTime: { cap: 0 } }));
    expect(open.totalMs).toBeNull();
    expect(open.segments.at(-1)!.dur).toBeNull();
    const capped = buildPlan(cfg({ mode: 'fortime', forTime: { cap: 900 } }));
    expect(capped.totalMs).toBe(910000);
  });

  it('Custom: blocks, block rest, sets and rest between sets', () => {
    const p = buildPlan(
      cfg({
        mode: 'custom',
        prep: 0,
        custom: {
          blocks: [
            { id: 'a', name: 'Row', work: 40, rest: 20 },
            { id: 'b', name: 'Bike', work: 30, rest: 15 },
          ],
          sets: 3,
          setRest: 60,
        },
      }),
    );
    // set: work rest work, then set rest (block 2's own rest is replaced by the set rest); none after the end
    expect(p.segments.map((s) => s.kind)).toEqual([
      'work', 'rest', 'work', 'setrest',
      'work', 'rest', 'work', 'setrest',
      'work', 'rest', 'work',
    ]);
    expect(p.totalMs).toBe(3 * (40 + 20 + 30) * 1000 + 2 * 60000);
    expect(p.segments.at(-1)!.round).toBe(6);
    expect(p.segments.at(-1)!.rounds).toBe(6);
    expect(p.segments.at(-1)!.set).toBe(3);
    expect(p.segments[0].label).toBe('Row');
  });

  it('a prep of 0 has no prep segment', () => {
    expect(kinds(cfg({ mode: 'amrap', prep: 0 }))).toEqual(['work']);
  });

  it('sanitize clamps nonsense', () => {
    const s = sanitize(cfg({ tabata: { work: 0, rest: -5, rounds: 0 }, prep: 999 }));
    expect(s.tabata).toEqual({ work: 1, rest: 0, rounds: 1 });
    expect(s.prep).toBe(60);
  });
});

describe('locate (timestamp based)', () => {
  const p = buildPlan(cfg({ mode: 'tabata' })); // prep 10, then 20/10
  it('finds prep, work, rest at exact boundaries', () => {
    expect(locate(p, 0).seg.kind).toBe('prep');
    expect(locate(p, 9999).seg.kind).toBe('prep');
    expect(locate(p, 10000).seg.kind).toBe('work'); // boundary belongs to the next segment
    expect(locate(p, 29999).seg.kind).toBe('work');
    expect(locate(p, 30000).seg.kind).toBe('rest');
    expect(locate(p, 30000).segElapsed).toBe(0);
    expect(locate(p, 39999).segRemaining).toBe(1);
    expect(locate(p, 40000).seg.round).toBe(2);
  });
  it('is a pure function of elapsed time: jumping ahead (tab was backgrounded) lands in the right place', () => {
    // 2 minutes after the start, no intermediate ticks
    const l = locate(p, 120000);
    // 110s into the workout = round 4 work (90..110 rounds: each round 30s) -> 110/30 = 3 full rounds + 20s => round 4 rest start
    expect(l.seg.round).toBe(4);
    expect(l.seg.kind).toBe('rest');
    expect(l.workElapsed).toBe(110000);
  });
  it('finishes exactly at the total', () => {
    expect(locate(p, p.totalMs! - 1).finished).toBe(false);
    expect(locate(p, p.totalMs!).finished).toBe(true);
    expect(locate(p, p.totalMs! + 5000).finished).toBe(true);
  });
  it('open-ended For Time never finishes', () => {
    const f = buildPlan(cfg({ mode: 'fortime', forTime: { cap: 0 } }));
    const l = locate(f, 10000 + 3 * 3600 * 1000);
    expect(l.finished).toBe(false);
    expect(l.segRemaining).toBeNull();
    expect(l.workElapsed).toBe(3 * 3600 * 1000);
  });
});

describe('formatClock', () => {
  it('counts down with ceil and up with floor', () => {
    expect(formatClock(20000, 'down')).toBe('00:20');
    expect(formatClock(19001, 'down')).toBe('00:20');
    expect(formatClock(19000, 'down')).toBe('00:19');
    expect(formatClock(1, 'down')).toBe('00:01');
    expect(formatClock(0, 'down')).toBe('00:00');
    expect(formatClock(59999, 'up')).toBe('00:59');
    expect(formatClock(60000, 'up')).toBe('01:00');
    expect(formatClock(3600000, 'up')).toBe('1:00:00');
    expect(formatClock(1200000, 'down')).toBe('20:00');
  });
});
