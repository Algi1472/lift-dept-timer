import { describe, expect, it } from 'vitest';
import { viewModel } from './display';
import { buildPlan, defaultConfig } from './plan';
import type { TimerConfig } from './types';

const cfg = (over: Partial<TimerConfig>): TimerConfig => ({ ...defaultConfig(), ...over });

describe('viewModel', () => {
  it('Tabata shows prep, work, rest and finished states with round counts', () => {
    const p = buildPlan(cfg({ mode: 'tabata' }));
    expect(viewModel(p, 'idle', 0)).toMatchObject({ phase: 'idle', clock: '00:20', roundLine: 'ROUND 1 / 8' });
    expect(viewModel(p, 'running', 2500)).toMatchObject({ phase: 'prep', label: 'GET READY', clock: '00:08' });
    expect(viewModel(p, 'running', 10000)).toMatchObject({ phase: 'work', label: 'WORK', clock: '00:20', roundLine: 'ROUND 1 / 8' });
    expect(viewModel(p, 'running', 32000)).toMatchObject({ phase: 'rest', label: 'REST', clock: '00:08', detailLine: 'NEXT: ROUND 2' });
    expect(viewModel(p, 'running', 40000)).toMatchObject({ phase: 'work', roundLine: 'ROUND 2 / 8' });
    expect(viewModel(p, 'finished', p.totalMs!)).toMatchObject({ phase: 'done', label: 'FINISHED', clock: '00:00' });
  });

  it('AMRAP counts down and has the round counter', () => {
    const p = buildPlan(cfg({ mode: 'amrap' }));
    const v = viewModel(p, 'running', 10000 + 90000);
    expect(v).toMatchObject({ phase: 'work', clock: '18:30', counter: true, interval: false });
  });

  it('For Time counts up, shows the cap, and a manual finish keeps the elapsed time', () => {
    const p = buildPlan(cfg({ mode: 'fortime', forTime: { cap: 600 } }));
    expect(viewModel(p, 'running', 10000 + 61500)).toMatchObject({ clock: '01:01', totalLine: 'CAP 10:00' });
    expect(viewModel(p, 'finished', 10000 + 245000)).toMatchObject({ phase: 'done', label: 'FINISHED', clock: '04:05' });
    expect(viewModel(p, 'finished', p.totalMs!)).toMatchObject({ label: 'TIME CAP', clock: '10:00' });
  });

  it('EMOM and Custom show interval info', () => {
    const e = buildPlan(cfg({ mode: 'emom', prep: 0, emom: { interval: 60, rounds: 3 } }));
    expect(viewModel(e, 'running', 61000)).toMatchObject({ roundLine: 'ROUND 2 / 3', clock: '00:59', totalLine: 'TOTAL LEFT 01:59' });
    const c = buildPlan(cfg({ mode: 'custom', prep: 0, custom: { blocks: [{ id: 'a', name: 'Row', work: 30, rest: 10 }], sets: 2, setRest: 20 } }));
    expect(viewModel(c, 'running', 1000)).toMatchObject({ roundLine: 'INTERVAL 1 / 2', detailLine: 'SET 1 / 2 · ROW' });
    expect(viewModel(c, 'running', 31000)).toMatchObject({ phase: 'setrest', label: 'SET REST', detailLine: 'NEXT: ROW' });
  });
});
