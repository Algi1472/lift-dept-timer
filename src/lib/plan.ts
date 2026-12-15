import type { Mode, Plan, Segment, SegKind, TimerConfig, CustomBlock } from './types';

export const MODE_LABEL: Record<Mode, string> = {
  fortime: 'For Time',
  amrap: 'AMRAP',
  emom: 'EMOM',
  tabata: 'Tabata',
  custom: 'Custom',
};

export const MODES: Mode[] = ['fortime', 'amrap', 'emom', 'tabata', 'custom'];

let idCounter = 0;
export function uid(): string {
  idCounter += 1;
  return Date.now().toString(36) + idCounter.toString(36) + Math.random().toString(36).slice(2, 6);
}

export function defaultConfig(): TimerConfig {
  return {
    mode: 'amrap',
    prep: 10,
    forTime: { cap: 0 },
    amrap: { duration: 20 * 60 },
    emom: { interval: 60, rounds: 10 },
    tabata: { work: 20, rest: 10, rounds: 8 },
    custom: {
      blocks: [
        { id: uid(), name: 'Block 1', work: 40, rest: 20 },
        { id: uid(), name: 'Block 2', work: 40, rest: 20 },
      ],
      sets: 3,
      setRest: 60,
    },
  };
}

const int = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(max, Math.max(min, n));
};

/** Clamp every value to something the engine can run. */
export function sanitize(c: TimerConfig): TimerConfig {
  const d = defaultConfig();
  const blocks: CustomBlock[] = (c.custom?.blocks?.length ? c.custom.blocks : d.custom.blocks)
    .slice(0, 30)
    .map((b, i) => ({
      id: b.id || uid(),
      name: (b.name ?? '').toString().slice(0, 40) || 'Block ' + (i + 1),
      work: int(b.work, 1, 3600, 30),
      rest: int(b.rest, 0, 3600, 0),
    }));
  return {
    mode: MODES.includes(c.mode) ? c.mode : 'amrap',
    prep: int(c.prep, 0, 60, 10),
    forTime: { cap: int(c.forTime?.cap, 0, 6 * 3600, 0) },
    amrap: { duration: int(c.amrap?.duration, 1, 6 * 3600, 1200) },
    emom: { interval: int(c.emom?.interval, 5, 3600, 60), rounds: int(c.emom?.rounds, 1, 200, 10) },
    tabata: {
      work: int(c.tabata?.work, 1, 3600, 20),
      rest: int(c.tabata?.rest, 0, 3600, 10),
      rounds: int(c.tabata?.rounds, 1, 200, 8),
    },
    custom: {
      blocks,
      sets: int(c.custom?.sets, 1, 100, 1),
      setRest: int(c.custom?.setRest, 0, 3600, 0),
    },
  };
}

interface SegInput {
  kind: SegKind;
  dur: number | null;
  round: number;
  rounds: number;
  set: number;
  sets: number;
  label: string;
  speech: string;
}

/** Turn a config into a flat, contiguous timeline of segments. */
export function buildPlan(raw: TimerConfig): Plan {
  const c = sanitize(raw);
  const list: SegInput[] = [];
  const seg = (s: Omit<SegInput, 'set' | 'sets'> & Partial<Pick<SegInput, 'set' | 'sets'>>) =>
    list.push({ set: 1, sets: 1, ...s });

  switch (c.mode) {
    case 'fortime':
      seg({ kind: 'work', dur: c.forTime.cap > 0 ? c.forTime.cap * 1000 : null, round: 1, rounds: 1, label: 'For Time', speech: 'Go' });
      break;
    case 'amrap':
      seg({ kind: 'work', dur: c.amrap.duration * 1000, round: 1, rounds: 1, label: 'AMRAP', speech: 'Go' });
      break;
    case 'emom':
      for (let r = 1; r <= c.emom.rounds; r++) {
        seg({ kind: 'work', dur: c.emom.interval * 1000, round: r, rounds: c.emom.rounds, label: 'Round ' + r, speech: r === 1 ? 'Go' : 'Round ' + r });
      }
      break;
    case 'tabata':
      for (let r = 1; r <= c.tabata.rounds; r++) {
        seg({ kind: 'work', dur: c.tabata.work * 1000, round: r, rounds: c.tabata.rounds, label: 'Work', speech: r === 1 ? 'Go' : 'Round ' + r });
        if (r < c.tabata.rounds && c.tabata.rest > 0) {
          seg({ kind: 'rest', dur: c.tabata.rest * 1000, round: r, rounds: c.tabata.rounds, label: 'Rest', speech: 'Rest' });
        }
      }
      break;
    case 'custom': {
      const { blocks, sets, setRest } = c.custom;
      const total = blocks.length * sets;
      let n = 0;
      for (let s = 1; s <= sets; s++) {
        blocks.forEach((b, bi) => {
          n += 1;
          const lastBlock = bi === blocks.length - 1;
          const lastOverall = lastBlock && s === sets;
          seg({ kind: 'work', dur: b.work * 1000, round: n, rounds: total, set: s, sets, label: b.name, speech: n === 1 ? 'Go' : b.name });
          if (lastOverall) return;
          if (lastBlock) {
            if (setRest > 0) seg({ kind: 'setrest', dur: setRest * 1000, round: n, rounds: total, set: s, sets, label: 'Set rest', speech: 'Rest' });
          } else if (b.rest > 0) {
            seg({ kind: 'rest', dur: b.rest * 1000, round: n, rounds: total, set: s, sets, label: 'Rest', speech: 'Rest' });
          }
        });
      }
      break;
    }
  }

  const prepMs = c.prep * 1000;
  const segments: Segment[] = [];
  let t = 0;
  if (prepMs > 0) {
    segments.push({ kind: 'prep', start: 0, dur: prepMs, round: 0, rounds: 0, set: 1, sets: 1, label: 'Get ready', speech: 'Get ready' });
    t = prepMs;
  }
  for (const s of list) {
    segments.push({ ...s, start: t });
    if (s.dur === null) t = Infinity;
    else t += s.dur;
  }
  const open = list.some((s) => s.dur === null);
  return {
    mode: c.mode,
    segments,
    prepMs,
    totalMs: open ? null : t,
    workMs: open ? null : t - prepMs,
  };
}

export interface Location {
  index: number;
  seg: Segment;
  /** ms into the segment */
  segElapsed: number;
  /** ms left in the segment (null when open-ended) */
  segRemaining: number | null;
  /** ms of workout elapsed, prep excluded (never negative) */
  workElapsed: number;
  /** ms of workout left, null if open-ended */
  workRemaining: number | null;
  finished: boolean;
}

/** Where are we in the plan at `elapsed` ms? Pure function of the timestamp difference. */
export function locate(plan: Plan, elapsedRaw: number): Location {
  const elapsed = Math.max(0, elapsedRaw);
  const segs = plan.segments;
  const last = segs.length - 1;
  if (plan.totalMs !== null && elapsed >= plan.totalMs) {
    const seg = segs[last];
    return {
      index: last,
      seg,
      segElapsed: seg.dur ?? 0,
      segRemaining: 0,
      workElapsed: plan.workMs ?? 0,
      workRemaining: 0,
      finished: true,
    };
  }
  let index = last;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.dur === null || elapsed < s.start + s.dur) {
      index = i;
      break;
    }
  }
  const seg = segs[index];
  const segElapsed = elapsed - seg.start;
  return {
    index,
    seg,
    segElapsed,
    segRemaining: seg.dur === null ? null : seg.start + seg.dur - elapsed,
    workElapsed: Math.max(0, elapsed - plan.prepMs),
    workRemaining: plan.totalMs === null ? null : plan.totalMs - elapsed,
    finished: false,
  };
}

/** Count-down clocks round up (0.2s left shows 1), count-up clocks round down. */
export function formatClock(ms: number, dir: 'up' | 'down'): string {
  const total = Math.max(0, dir === 'down' ? Math.ceil(ms / 1000 - 1e-9) : Math.floor(ms / 1000 + 1e-9));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
}

export function formatDuration(sec: number): string {
  if (sec <= 0) return '0s';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return s + 's';
  return s === 0 ? m + 'm' : m + 'm ' + s + 's';
}

export function describe(raw: TimerConfig): string {
  const c = sanitize(raw);
  switch (c.mode) {
    case 'fortime':
      return c.forTime.cap ? 'For Time · cap ' + formatDuration(c.forTime.cap) : 'For Time · no cap';
    case 'amrap':
      return 'AMRAP ' + formatDuration(c.amrap.duration);
    case 'emom':
      return 'EMOM every ' + formatDuration(c.emom.interval) + ' × ' + c.emom.rounds;
    case 'tabata':
      return 'Tabata ' + c.tabata.work + '/' + c.tabata.rest + ' × ' + c.tabata.rounds;
    case 'custom':
      return 'Custom ' + c.custom.blocks.length + ' blocks × ' + c.custom.sets + ' sets';
  }
}
