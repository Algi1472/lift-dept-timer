import { MODE_LABEL, formatClock, locate } from './plan';
import type { Plan } from './types';
import type { Status } from './useTimer';

export type Phase = 'idle' | 'prep' | 'work' | 'rest' | 'setrest' | 'done';

export interface ViewModel {
  phase: Phase;
  /** big state word: WORK / REST / GET READY ... */
  label: string;
  clock: string;
  /** current round / interval line, e.g. "ROUND 3 / 8" */
  roundLine: string;
  /** second line: block name, "NEXT: ...", set */
  detailLine: string;
  /** third line: total time left or cap */
  totalLine: string;
  /** interval modes fill the screen red/black; AMRAP and For Time stay white */
  interval: boolean;
  /** show the manual round counter */
  counter: boolean;
}

export function viewModel(plan: Plan, status: Status, elapsed: number): ViewModel {
  const interval = plan.mode === 'emom' || plan.mode === 'tabata' || plan.mode === 'custom';
  const counter = plan.mode === 'fortime' || plan.mode === 'amrap';
  const firstWork = plan.segments.find((s) => s.kind !== 'prep')!;
  const base = { interval, counter, roundLine: '', detailLine: '', totalLine: '' };
  const capLine = plan.mode === 'fortime' && plan.workMs !== null ? 'CAP ' + formatClock(plan.workMs, 'down') : '';

  if (status === 'idle') {
    const clock = plan.mode === 'fortime' ? '00:00' : formatClock(firstWork.dur ?? 0, 'down');
    return {
      ...base,
      phase: 'idle',
      label: 'READY',
      clock,
      roundLine: interval ? 'ROUND 1 / ' + firstWork.rounds : '',
      detailLine: plan.prepMs > 0 ? Math.round(plan.prepMs / 1000) + 's COUNTDOWN' : '',
      totalLine: interval && plan.workMs !== null ? 'TOTAL ' + formatClock(plan.workMs, 'down') : capLine,
    };
  }

  const loc = locate(plan, elapsed);
  const seg = loc.seg;

  if (loc.finished || status === 'finished') {
    const capped = plan.totalMs !== null && elapsed >= plan.totalMs;
    const clock = plan.mode === 'fortime' ? formatClock(loc.workElapsed, 'up') : formatClock(0, 'down');
    return {
      ...base,
      phase: 'done',
      label: plan.mode === 'fortime' && capped ? 'TIME CAP' : 'FINISHED',
      clock,
      totalLine: capLine,
    };
  }

  if (seg.kind === 'prep') {
    return {
      ...base,
      phase: 'prep',
      label: 'GET READY',
      clock: formatClock(loc.segRemaining ?? 0, 'down'),
      totalLine: interval && plan.workMs !== null ? 'TOTAL ' + formatClock(plan.workMs, 'down') : capLine,
    };
  }

  const clock = plan.mode === 'fortime' ? formatClock(loc.workElapsed, 'up') : formatClock(loc.segRemaining ?? 0, 'down');
  const total = interval && loc.workRemaining !== null ? 'TOTAL LEFT ' + formatClock(loc.workRemaining, 'down') : capLine;
  const next = plan.segments[loc.index + 1];

  if (seg.kind === 'work') {
    let roundLine = '';
    let detailLine = '';
    if (plan.mode === 'emom' || plan.mode === 'tabata') roundLine = 'ROUND ' + seg.round + ' / ' + seg.rounds;
    if (plan.mode === 'custom') {
      roundLine = 'INTERVAL ' + seg.round + ' / ' + seg.rounds;
      detailLine = (seg.sets > 1 ? 'SET ' + seg.set + ' / ' + seg.sets + ' · ' : '') + seg.label.toUpperCase();
    }
    return {
      ...base,
      phase: 'work',
      label: interval ? 'WORK' : MODE_LABEL[plan.mode].toUpperCase(),
      clock,
      roundLine,
      detailLine,
      totalLine: total,
    };
  }

  // rest / set rest
  let detailLine = '';
  if (next && next.kind === 'work') {
    detailLine = plan.mode === 'custom' ? 'NEXT: ' + next.label.toUpperCase() : 'NEXT: ROUND ' + next.round;
  }
  return {
    ...base,
    phase: seg.kind,
    label: seg.kind === 'setrest' ? 'SET REST' : 'REST',
    clock,
    roundLine: plan.mode === 'custom' ? 'INTERVAL ' + seg.round + ' / ' + seg.rounds + ' DONE' : 'ROUND ' + seg.round + ' / ' + seg.rounds + ' DONE',
    detailLine,
    totalLine: total,
  };
}

/** approximate width of a clock string in em for tabular Inter ExtraBold */
export function clockWidthEm(text: string): number {
  let w = 0;
  for (const ch of text) w += ch === ':' ? 0.3 : 0.66;
  return w;
}
