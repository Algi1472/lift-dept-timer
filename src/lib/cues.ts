import type { Cue, CueType, Plan } from './types';

const ORDER: Record<CueType, number> = {
  ready: 0, countdown: 1, tick: 2, minute: 3, halfway: 4, oneMinute: 5, tenSeconds: 6,
  finish: 7, start: 8, round: 9, rest: 9, setrest: 9, tap: 10,
};

/** Every audible moment of a workout, as timestamps from the start (prep included). */
export function buildCues(plan: Plan): Cue[] {
  const out: Cue[] = [];
  const add = (c: Cue) => out.push(c);
  const prep = plan.prepMs;

  if (prep > 0) {
    add({ t: 0, type: 'ready', text: prep >= 5000 ? 'Get ready' : undefined });
    for (const k of [3, 2, 1]) {
      if (prep >= k * 1000) add({ t: prep - k * 1000, type: 'countdown', n: k, text: String(k) });
    }
  }

  const work = plan.segments.filter((s) => s.kind !== 'prep');
  work.forEach((s, i) => {
    if (i === 0) {
      add({ t: s.start, type: 'start', text: 'Go' });
    } else if (s.kind === 'work') {
      add({ t: s.start, type: 'round', n: s.round, text: s.speech });
    } else if (s.kind === 'rest') {
      add({ t: s.start, type: 'rest', text: s.speech });
    } else if (s.kind === 'setrest') {
      add({ t: s.start, type: 'setrest', text: s.speech });
    }
    if (s.dur !== null && s.dur >= 5000) {
      for (const k of [3, 2, 1]) add({ t: s.start + s.dur - k * 1000, type: 'tick', n: k });
    }
  });

  // Whole-workout alerts: AMRAP, and For Time with a cap.
  if (plan.mode === 'amrap' || (plan.mode === 'fortime' && plan.workMs !== null)) {
    const s = work[0];
    const D = s.dur as number;
    if (D >= 120000) add({ t: s.start + D / 2, type: 'halfway', text: 'Halfway' });
    if (D >= 90000 && D !== 120000) add({ t: s.start + D - 60000, type: 'oneMinute', text: 'One minute left' });
    if (D >= 30000) add({ t: s.start + D - 10000, type: 'tenSeconds', text: 'Ten seconds' });
  }
  // For Time without a cap: a soft chime every minute (up to 3 hours).
  if (plan.mode === 'fortime' && plan.workMs === null) {
    const s = work[0];
    for (let m = 1; m <= 180; m++) add({ t: s.start + m * 60000, type: 'minute', n: m, text: m + (m === 1 ? ' minute' : ' minutes') });
  }
  if (plan.totalMs !== null) add({ t: plan.totalMs, type: 'finish', text: 'Time' });

  return out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.t - b.c.t || ORDER[a.c.type] - ORDER[b.c.type] || a.i - b.i)
    .map((x) => x.c);
}

export interface CueSink {
  /** Play `cue` `delaySec` seconds from now. */
  play(cue: Cue, delaySec: number): void;
  /** Silence everything that was scheduled but has not played yet. */
  cancel(): void;
}

export const LOOKAHEAD_VISIBLE_MS = 1500;
/** When the tab is hidden browsers throttle timers (to once a minute at worst), so schedule further ahead. */
export const LOOKAHEAD_HIDDEN_MS = 120000;
/** A cue this far in the past (e.g. after the phone slept) is dropped rather than played late. */
export const STALE_MS = 700;

/**
 * Walks the cue list in step with the clock. Cues are handed to the sink ahead of time
 * together with their exact delay, so the audio hardware clock decides when they sound,
 * not the (jittery, throttled) JS timer that happened to wake us.
 */
export class CueScheduler {
  private idx = 0;
  constructor(private cues: Cue[], private sink: CueSink) {}

  /** Position at `elapsed` ms: the next cue to schedule is the first one at or after it. */
  seek(elapsed: number) {
    this.idx = 0;
    while (this.idx < this.cues.length && this.cues[this.idx].t < elapsed) this.idx++;
  }

  tick(elapsed: number, lookaheadMs = LOOKAHEAD_VISIBLE_MS) {
    while (this.idx < this.cues.length && this.cues[this.idx].t <= elapsed + lookaheadMs) {
      const cue = this.cues[this.idx++];
      const delayMs = cue.t - elapsed;
      if (delayMs < -STALE_MS && cue.type !== 'finish') continue;
      this.sink.play(cue, Math.max(0, delayMs) / 1000);
    }
  }

  cancel() {
    this.sink.cancel();
  }

  get position() {
    return this.idx;
  }
}
