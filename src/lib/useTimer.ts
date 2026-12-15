import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AudioEngine } from './audio';
import { CueScheduler, LOOKAHEAD_HIDDEN_MS, LOOKAHEAD_VISIBLE_MS, buildCues } from './cues';
import { locate } from './plan';
import type { Plan } from './types';

export type Status = 'idle' | 'running' | 'paused' | 'finished';

export interface TimerApi {
  status: Status;
  /** ms since start, prep included */
  elapsed: number;
  taps: number;
  splits: number[];
  start(): void;
  pause(): void;
  resume(): void;
  toggle(): void;
  reset(): void;
  /** stop the clock early (For Time: athlete finished) */
  done(): void;
  tap(): void;
  untap(): void;
}

const TICK_MS = 50;

/**
 * The clock is a timestamp difference: elapsed = accumulated + (Date.now() - startedAt).
 * Nothing counts ticks, so throttled or frozen background timers cannot make it drift.
 */
export function useTimer(plan: Plan, engine: AudioEngine): TimerApi {
  const cues = useMemo(() => buildCues(plan), [plan]);
  const [status, setStatus] = useState<Status>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [taps, setTaps] = useState(0);
  const [splits, setSplits] = useState<number[]>([]);

  const statusRef = useRef<Status>('idle');
  const accRef = useRef(0);
  const startedAtRef = useRef(0);
  const schedulerRef = useRef<CueScheduler | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;

  const setSt = (s: Status) => {
    statusRef.current = s;
    setStatus(s);
  };

  const now = () => accRef.current + (Date.now() - startedAtRef.current);

  // New plan (config edited while idle): rebuild the scheduler.
  useEffect(() => {
    schedulerRef.current?.cancel();
    schedulerRef.current = new CueScheduler(cues, engine);
    accRef.current = 0;
    setSt('idle');
    setElapsed(0);
    setTaps(0);
    setSplits([]);
  }, [cues, engine]);

  const step = useCallback(() => {
    if (statusRef.current !== 'running') return;
    const e = now();
    const p = planRef.current;
    const hidden = typeof document !== 'undefined' && document.hidden;
    schedulerRef.current?.tick(e, hidden ? LOOKAHEAD_HIDDEN_MS : LOOKAHEAD_VISIBLE_MS);
    if (p.totalMs !== null && e >= p.totalMs) {
      accRef.current = p.totalMs;
      setElapsed(p.totalMs);
      setSt('finished');
      engine.keepSessionAlive(false);
      return;
    }
    setElapsed(e);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  useEffect(() => {
    if (status !== 'running') return;
    const id = window.setInterval(step, TICK_MS);
    const onVis = () => step();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [status, step]);

  const start = useCallback(() => {
    engine.unlock();
    engine.keepSessionAlive(true);
    schedulerRef.current?.cancel();
    accRef.current = 0;
    startedAtRef.current = Date.now();
    schedulerRef.current?.seek(0);
    setTaps(0);
    setSplits([]);
    setElapsed(0);
    setSt('running');
    schedulerRef.current?.tick(0);
  }, [engine]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'running') return;
    accRef.current = now();
    schedulerRef.current?.cancel();
    engine.keepSessionAlive(false);
    setElapsed(accRef.current);
    setSt('paused');
  }, [engine]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    engine.unlock();
    engine.keepSessionAlive(true);
    startedAtRef.current = Date.now();
    schedulerRef.current?.seek(accRef.current);
    setSt('running');
    schedulerRef.current?.tick(accRef.current);
  }, [engine]);

  const reset = useCallback(() => {
    schedulerRef.current?.cancel();
    engine.keepSessionAlive(false);
    accRef.current = 0;
    setElapsed(0);
    setTaps(0);
    setSplits([]);
    setSt('idle');
  }, [engine]);

  const done = useCallback(() => {
    const s = statusRef.current;
    if (s !== 'running' && s !== 'paused') return;
    const e = s === 'running' ? now() : accRef.current;
    const l = locate(planRef.current, e);
    if (l.seg.kind === 'prep') return; // not started yet
    schedulerRef.current?.cancel();
    engine.keepSessionAlive(false);
    accRef.current = e;
    setElapsed(e);
    setSt('finished');
    engine.playNow('finish');
  }, [engine]);

  const toggle = useCallback(() => {
    const s = statusRef.current;
    if (s === 'idle' || s === 'finished') start();
    else if (s === 'running') pause();
    else resume();
  }, [start, pause, resume]);

  const tap = useCallback(() => {
    const s = statusRef.current;
    if (s !== 'running') return;
    const e = now();
    const l = locate(planRef.current, e);
    if (l.seg.kind === 'prep') return;
    setTaps((n) => n + 1);
    setSplits((a) => [...a, l.workElapsed]);
    engine.playNow('tap');
  }, [engine]);

  const untap = useCallback(() => {
    setTaps((n) => Math.max(0, n - 1));
    setSplits((a) => a.slice(0, -1));
  }, []);

  return { status, elapsed, taps, splits, start, pause, resume, toggle, reset, done, tap, untap };
}
