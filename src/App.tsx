import { useCallback, useEffect, useMemo, useState } from 'react';
import { ModeConfig } from './components/ModeConfig';
import { RunView } from './components/RunView';
import { TvFrame } from './components/TvFrame';
import { SoundBanner } from './components/SoundBanner';
import { Card, Logo, Row, SectionTitle, Segmented, Toggle } from './components/ui';
import { AudioEngine } from './lib/audio';
import { MODES, MODE_LABEL, buildPlan, describe, formatClock, sanitize, uid } from './lib/plan';
import { loadConfig, loadPresets, loadRotation, loadSound, saveConfig, savePresets, saveRotation, saveSound } from './lib/storage';
import type { Mode, Preset, Rotation, SoundSettings, TimerConfig } from './lib/types';
import { useTimer } from './lib/useTimer';
import { useWakeLock } from './lib/useWakeLock';

const engine = new AudioEngine();
(window as unknown as { __ldtEngine?: AudioEngine }).__ldtEngine = engine;

const MODE_BLURB: Record<Mode, string> = {
  fortime: 'Count up, optional cap',
  amrap: 'As many rounds as possible',
  emom: 'Every minute on the minute',
  tabata: '20s work / 10s rest',
  custom: 'Build your own intervals',
};

const ROTATIONS: { value: Rotation; label: string }[] = [
  { value: 'none', label: 'Horizontal' },
  { value: 'cw', label: '↻ Rotate right' },
  { value: 'ccw', label: '↺ Rotate left' },
];

export default function App() {
  const [config, setConfig] = useState<TimerConfig>(loadConfig);
  const [presets, setPresets] = useState<Preset[]>(loadPresets);
  const [sound, setSound] = useState<SoundSettings>(loadSound);
  const [rotation, setRotation] = useState<Rotation>(loadRotation);
  const [view, setView] = useState<'home' | 'run'>('home');
  const [tv, setTv] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [checking, setChecking] = useState(false);

  const plan = useMemo(() => buildPlan(config), [config]);
  const timer = useTimer(plan, engine);

  useEffect(() => saveConfig(config), [config]);
  useEffect(() => savePresets(presets), [presets]);
  useEffect(() => saveRotation(rotation), [rotation]);
  useEffect(() => {
    saveSound(sound);
    engine.setSettings(sound);
  }, [sound]);

  // Browsers only allow audio after a user gesture, and iOS Safari only counts touchend / click (not pointerdown).
  // Keep trying on every tap or key until the AudioContext is actually running (it can drop back to
  // 'suspended' / 'interrupted' later, e.g. after a call or a lock screen).
  useEffect(() => {
    const unlock = () => {
      if (engine.state !== 'running') engine.unlock();
    };
    const evs = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    evs.forEach((e) => window.addEventListener(e, unlock, true));
    const onVis = () => {
      if (document.visibilityState === 'visible') unlock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, unlock, true));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useWakeLock(timer.status === 'running');

  const enterTv = useCallback(() => {
    setTv(true);
    setView('run');
    try {
      void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
    } catch {
      /* fullscreen not available (iPhone Safari) */
    }
  }, []);

  const exitTv = useCallback(() => {
    setTv(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    if (timer.status === 'idle') setView('home');
  }, [timer.status]);

  const toggleTv = useCallback(() => (tv ? exitTv() : enterTv()), [tv, enterTv, exitTv]);

  // leaving fullscreen with the browser's own Esc also leaves TV mode
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && tv) exitTv();
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [tv, exitTv]);

  const startWorkout = () => {
    setView('run');
    timer.start();
  };

  const resetWorkout = useCallback(() => {
    timer.reset();
    if (!tv) setView('home');
  }, [timer, tv]);

  const cycleRotation = () => setRotation((r) => (r === 'cw' ? 'ccw' : r === 'ccw' ? 'none' : 'cw'));

  // keyboard: runs the timer from a laptop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      const inRun = view === 'run';
      const handled = () => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
      };
      if (k === ' ' || k === 'Spacebar') {
        if (!inRun) return;
        handled();
        timer.toggle();
      } else if (k === 'r' || k === 'R') {
        if (!inRun) return;
        handled();
        resetWorkout();
      } else if (k === 'ArrowUp' || k === 'ArrowRight') {
        if (!inRun) return;
        handled();
        timer.tap();
      } else if (k === 'ArrowDown' || k === 'ArrowLeft') {
        if (!inRun) return;
        handled();
        timer.untap();
      } else if (k === 'Enter') {
        if (!inRun || plan.mode !== 'fortime') return;
        handled();
        timer.done();
      } else if (k === 't' || k === 'T') {
        handled();
        toggleTv();
      } else if (k === 'o' || k === 'O') {
        handled();
        cycleRotation();
      } else if (k === 'm' || k === 'M') {
        handled();
        setSound((s) => ({ ...s, muted: !s.muted }));
      } else if (k === 'f' || k === 'F') {
        handled();
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.().catch(() => undefined);
      } else if (k === 'Escape' && tv) {
        handled();
        exitTv();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && view === 'run') e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [view, tv, timer, plan.mode, resetWorkout, toggleTv, exitTv]);

  const saveAsPreset = () => {
    const name = presetName.trim() || describe(config);
    setPresets((p) => [...p, { id: uid(), name, config: structuredClone(sanitize(config)) }]);
    setPresetName('');
  };

  const runSoundCheck = () => {
    setChecking(true);
    const secs = engine.soundCheck();
    window.setTimeout(() => setChecking(false), secs * 1000);
  };

  const totalLabel = plan.workMs === null ? 'open-ended' : formatClock(plan.workMs, 'down');

  const runView = (
    <RunView
      plan={plan}
      config={config}
      timer={timer}
      tv={tv}
      rotation={rotation}
      sound={sound}
      onSound={setSound}
      onReset={resetWorkout}
      onToggleTv={toggleTv}
      onRotation={setRotation}
    />
  );

  if (view === 'run') {
    return tv ? (
      <TvFrame rotation={rotation}>
        {runView}
        <SoundBanner engine={engine} muted={sound.muted} className="absolute left-0 top-0 z-50" />
      </TvFrame>
    ) : (
      <div className="fixed inset-0">
        {runView}
        <SoundBanner engine={engine} muted={sound.muted} className="absolute left-0 top-0 z-50" />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-full max-w-xl px-4 pb-16" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
      <SoundBanner engine={engine} muted={sound.muted} className="-mx-4 mb-4 w-[calc(100%+2rem)] rounded-none" />
      <header className="mb-5 flex items-center gap-3">
        <Logo size={44} />
        <div className="leading-tight">
          <div className="text-lg font-extrabold uppercase tracking-[0.14em]">The Lift Dept.</div>
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-brand">WOD Timer</div>
        </div>
      </header>

      <SectionTitle>Choose a timer</SectionTitle>
      <div className="mb-5 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Timer mode">
        {MODES.map((m, i) => {
          const on = config.mode === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={'mode-' + m}
              onClick={() => setConfig({ ...config, mode: m })}
              className={
                'rounded-2xl border-[3px] p-4 text-left transition-colors ' +
                (i === 4 ? 'col-span-2 ' : '') +
                (on ? 'border-brand bg-brand text-white' : 'border-brand bg-white text-black')
              }
            >
              <div className="text-xl font-extrabold uppercase tracking-wide">{MODE_LABEL[m]}</div>
              <div className={'text-xs font-medium ' + (on ? 'text-white/85' : 'text-black/60')}>{MODE_BLURB[m]}</div>
            </button>
          );
        })}
      </div>

      <Card className="mb-4">
        <SectionTitle>{MODE_LABEL[config.mode]} setup</SectionTitle>
        <ModeConfig config={config} onChange={setConfig} />
        <div className="mt-2 border-t-2 border-black/10 pt-2">
          <Row label="Countdown before start" hint="Seconds to get ready (0 = off)">
            <div className="flex items-center gap-2">
              <input
                aria-label="Countdown seconds"
                type="number"
                inputMode="numeric"
                min={0}
                max={60}
                value={config.prep}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setConfig({ ...config, prep: Math.min(60, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
                className="w-16 rounded-lg border-2 border-black/20 px-1 py-2 text-center text-lg font-bold focus:border-brand focus:outline-none"
              />
              <span className="text-xs font-semibold text-black/60">s</span>
            </div>
          </Row>
        </div>
      </Card>

      <button
        type="button"
        data-testid="start-main"
        onClick={startWorkout}
        className="mb-1 w-full rounded-2xl bg-brand py-5 text-2xl font-extrabold uppercase tracking-wider text-white active:bg-brand-dark"
      >
        Start · {totalLabel}
      </button>
      <p className="mb-6 text-center text-xs text-black/55">{describe(config)}</p>

      <Card className="mb-4">
        <SectionTitle>Presets</SectionTitle>
        <div className="flex gap-2">
          <input
            aria-label="Preset name"
            value={presetName}
            maxLength={40}
            placeholder={describe(config)}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && saveAsPreset()}
            className="min-w-0 flex-1 rounded-xl border-2 border-black/20 px-3 py-2.5 font-semibold focus:border-brand focus:outline-none"
          />
          <button type="button" data-testid="save-preset" onClick={saveAsPreset} className="rounded-xl border-2 border-brand px-4 font-bold text-brand active:bg-brand active:text-white">
            Save
          </button>
        </div>
        {presets.length === 0 ? (
          <p className="mt-3 text-sm text-black/55">No presets yet. Set a timer up, then save it here for next time.</p>
        ) : (
          <ul className="mt-3 divide-y-2 divide-black/10" data-testid="preset-list">
            {presets.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2">
                <button
                  type="button"
                  data-testid="preset-load"
                  onClick={() => setConfig(structuredClone(p.config))}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate font-bold">{p.name}</div>
                  <div className="truncate text-xs text-black/55">{describe(p.config)}</div>
                </button>
                <button
                  type="button"
                  aria-label={'Delete preset ' + p.name}
                  onClick={() => setPresets((all) => all.filter((x) => x.id !== p.id))}
                  className="h-10 w-10 rounded-lg border-2 border-black/20 font-bold text-brand"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mb-4">
        <SectionTitle>Sound</SectionTitle>
        <Row label="Sound on" hint="Beeps, horn, chimes and buzzer">
          <Toggle label="Sound on" on={!sound.muted} onChange={(on) => setSound({ ...sound, muted: !on })} />
        </Row>
        <div className="py-2">
          <label className="mb-1 flex justify-between text-sm font-semibold" htmlFor="vol">
            <span>Volume</span>
            <span className="tabular-nums text-black/60">{Math.round(sound.volume * 100)}%</span>
          </label>
          <input
            id="vol"
            type="range"
            min={0}
            max={100}
            value={Math.round(sound.volume * 100)}
            onChange={(e) => setSound({ ...sound, volume: Number(e.target.value) / 100, muted: false })}
            className="w-full"
          />
        </div>
        <Row label="Spoken cues" hint={'"3, 2, 1, go", "Rest", "Halfway"'}>
          <Toggle label="Spoken cues" on={sound.voice} onChange={(v) => setSound({ ...sound, voice: v })} />
        </Row>
        <button
          type="button"
          data-testid="sound-check"
          onClick={runSoundCheck}
          disabled={checking}
          className="mt-2 w-full rounded-xl border-2 border-black py-3 font-bold active:bg-black active:text-white disabled:opacity-50"
        >
          {checking ? 'Playing every sound…' : 'Sound check'}
        </button>
      </Card>

      <Card>
        <SectionTitle>TV mode</SectionTitle>
        <p className="mb-3 text-sm text-black/65">
          Full-screen timer for the gym screens, horizontal (16:9) by default so you can cast the laptop straight to the TV. Only turn rotation on for a TV that is mounted portrait.
        </p>
        <Segmented label="Rotation" value={rotation} options={ROTATIONS} onChange={setRotation} />
        <button
          type="button"
          data-testid="open-tv"
          onClick={enterTv}
          className="mt-3 w-full rounded-xl bg-black py-3.5 text-lg font-extrabold uppercase tracking-wider text-white active:bg-brand"
        >
          Open TV mode
        </button>
        <p className="mt-2 text-xs text-black/55">
          Keys: <b>Space</b> start/pause · <b>R</b> reset · <b>↑ →</b> add round · <b>↓ ←</b> undo · <b>Enter</b> done · <b>O</b> rotation · <b>T</b> TV · <b>F</b> fullscreen · <b>M</b> mute
        </p>
      </Card>
    </div>
  );
}
