import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clockWidthEm, viewModel } from '../lib/display';
import { MODE_LABEL } from '../lib/plan';
import type { Plan, Rotation, SoundSettings, TimerConfig } from '../lib/types';
import type { TimerApi } from '../lib/useTimer';
import { Logo } from './ui';

interface Props {
  plan: Plan;
  config: TimerConfig;
  timer: TimerApi;
  tv: boolean;
  rotation: Rotation;
  sound: SoundSettings;
  onSound: (s: SoundSettings) => void;
  onReset: () => void;
  onToggleTv: () => void;
  onRotation: (r: Rotation) => void;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** true for 4 seconds after any pointer / key activity */
function useRecentActivity(enabled: boolean, ms = 4000) {
  const [active, setActive] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    let id = 0;
    const poke = () => {
      setActive(true);
      window.clearTimeout(id);
      id = window.setTimeout(() => setActive(false), ms);
    };
    poke();
    window.addEventListener('mousemove', poke);
    window.addEventListener('keydown', poke);
    window.addEventListener('pointerdown', poke);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('mousemove', poke);
      window.removeEventListener('keydown', poke);
      window.removeEventListener('pointerdown', poke);
    };
  }, [enabled, ms]);
  return active;
}

export function RunView({ plan, config, timer, tv, rotation, sound, onSound, onReset, onToggleTv, onRotation }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(rootRef);
  const portrait = h > w * 1.2;
  const vm = viewModel(plan, timer.status, timer.elapsed);
  const activity = useRecentActivity(tv);
  const showTvBar = tv && (activity || timer.status === 'idle' || timer.status === 'paused' || timer.status === 'finished');

  const dark = vm.phase === 'rest' || vm.phase === 'setrest' || (vm.phase === 'work' && vm.interval);
  const redBg = vm.phase === 'work' && vm.interval;
  const bg = redBg ? 'bg-brand text-white' : dark ? 'bg-black text-white' : 'bg-white text-black';
  const ring = vm.phase === 'setrest' || (vm.phase === 'work' && !vm.interval) || vm.phase === 'done' || vm.phase === 'idle' || vm.phase === 'prep';
  const accent = redBg ? 'text-white' : 'text-brand';

  const stacked = tv && portrait && vm.clock.length === 5;
  const em = clockWidthEm(vm.clock);
  const digitsStyle: React.CSSProperties = stacked
    ? { fontSize: 'min(64cqw, 31cqh)' }
    : { fontSize: 'min(' + (tv ? 94 : 90) / em + 'cqw, ' + (tv ? 46 : 34) + 'cqh)' };
  const [mm, ss] = vm.clock.split(':');

  const btnBase = 'rounded-2xl border-4 px-4 font-extrabold uppercase tracking-wide active:scale-[0.98]';
  const primary = dark ? 'border-white bg-white text-black' : 'border-brand bg-brand text-white';
  const secondary = dark ? 'border-white text-white' : 'border-black text-black';

  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const idle = timer.status === 'idle';
  const finished = timer.status === 'finished';

  const tvBar = tv ? (
        <div
          data-testid="tv-bar"
          className={'px-[3cqmin] pb-[2.5cqmin] transition-opacity duration-500 ' + (showTvBar ? 'opacity-100' : 'opacity-0')}
          style={{ fontSize: portrait ? '2.4cqmin' : '2.2cqh' }}
        >
          <div className="flex flex-wrap items-center justify-center gap-[1.2cqmin] font-bold">
            {(
              [
                ['cw', '↻ Rotate right'],
                ['ccw', '↺ Rotate left'],
                ['none', 'No rotation'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                data-testid={'rot-' + v}
                aria-pressed={rotation === v}
                onClick={() => onRotation(v)}
                className={'rounded-[1cqmin] border-[0.4cqmin] px-[1.6cqmin] py-[0.8cqmin] ' + (rotation === v ? 'border-brand bg-brand text-white' : dark ? 'border-white/60 text-white' : 'border-black/40 text-black')}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              data-testid="tv-toggle-run"
              onClick={timer.toggle}
              className={'rounded-[1cqmin] border-[0.4cqmin] px-[1.6cqmin] py-[0.8cqmin] ' + (dark ? 'border-white text-white' : 'border-black text-black')}
            >
              {idle || finished ? 'Start' : running ? 'Pause' : 'Resume'}
            </button>
            <button type="button" data-testid="tv-reset" onClick={onReset} className={'rounded-[1cqmin] border-[0.4cqmin] px-[1.6cqmin] py-[0.8cqmin] ' + (dark ? 'border-white text-white' : 'border-black text-black')}>
              Reset
            </button>
            <button type="button" data-testid="tv-exit" onClick={onToggleTv} className="rounded-[1cqmin] border-[0.4cqmin] border-brand px-[1.6cqmin] py-[0.8cqmin] text-brand">
              Exit TV
            </button>
          </div>
          <div className={'mt-[1.2cqmin] text-center font-semibold tracking-wide ' + (dark ? 'text-white/70' : 'text-black/55')}>
            SPACE start/pause · R reset · ↑ → add round · ↓ ← undo · O rotation · M mute · Esc exit
          </div>
        </div>
  ) : null;

  const tvWide = tv && !portrait;
  const lastSplit = timer.splits.length ? timer.splits[timer.splits.length - 1] : null;
  const fmtSplit = (s: number) => Math.floor(s / 60000) + ':' + String(Math.floor((s % 60000) / 1000)).padStart(2, '0');

  if (tvWide) {
    const sub = dark ? 'text-white/75' : 'text-black/60';
    return (
      <div
        ref={rootRef}
        data-testid="run-view"
        data-phase={vm.phase}
        data-tv="true"
        data-layout="wide"
        className={'cq relative flex h-full w-full flex-col overflow-hidden select-none ' + bg}
        style={ring ? { boxShadow: 'inset 0 0 0 1cqmin #D82228' } : undefined}
      >
        {/* top band: brand + mode | state + round | total */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[2cqw] px-[3.5cqw] pt-[2.6cqh]">
          <div className="flex items-center gap-[1.2cqw]">
            <Logo size={Math.max(32, Math.round(h * 0.075))} />
            <div className="leading-tight">
              <div className="font-extrabold uppercase tracking-[0.16em]" style={{ fontSize: '3cqh' }}>The Lift Dept.</div>
              <div className={'font-bold uppercase tracking-widest ' + sub} style={{ fontSize: '2.6cqh' }}>{MODE_LABEL[plan.mode]}</div>
            </div>
          </div>
          <div className="flex items-baseline justify-center gap-[2.5cqw] whitespace-nowrap">
            <div data-testid="phase-label" className={'font-extrabold uppercase tracking-[0.1em] ' + accent} style={{ fontSize: '8.5cqh', lineHeight: 1 }}>
              {vm.label}
            </div>
            {vm.roundLine && (
              <div data-testid="round-line" className="font-extrabold tracking-wide" style={{ fontSize: '5.6cqh', lineHeight: 1 }}>
                {vm.roundLine}
              </div>
            )}
          </div>
          <div className="text-right">
            {vm.totalLine && (
              <div data-testid="total-line" className={'font-bold tracking-wider ' + sub} style={{ fontSize: '3.6cqh' }}>
                {vm.totalLine}
              </div>
            )}
          </div>
        </div>

        {/* digits: MM:SS on one line, ~88% of the width */}
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <div data-testid="clock" className="digits" style={{ fontSize: 'min(' + 88 / em + 'cqw, 56cqh)' }}>
            {vm.clock}
          </div>
        </div>

        {/* bottom band: rounds + next-up */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[2cqw] px-[3.5cqw]" style={{ minHeight: '10cqh' }}>
          <div>
            {vm.counter && (
              <div data-testid="round-count" className="font-extrabold" style={{ fontSize: '7cqh', lineHeight: 1 }}>
                <span className="text-brand">ROUNDS</span> {timer.taps}
              </div>
            )}
          </div>
          <div data-testid="detail-line" className={'font-extrabold tracking-wide ' + accent} style={{ fontSize: '5cqh', lineHeight: 1 }}>
            {vm.detailLine}
          </div>
          <div className={'text-right font-bold ' + sub} style={{ fontSize: '3.4cqh' }}>
            {vm.counter && lastSplit !== null && <>LAST ROUND {fmtSplit(lastSplit)}</>}
          </div>
        </div>
        {tvBar}
        <span className="sr-only" data-testid="config-mode">{config.mode}</span>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-testid="run-view"
      data-phase={vm.phase}
      data-tv={tv ? 'true' : 'false'}
      className={'cq relative flex h-full w-full flex-col overflow-hidden select-none ' + bg}
      style={ring ? { boxShadow: 'inset 0 0 0 1.4cqmin #D82228' } : undefined}
    >
      {/* header */}
      <div className="flex items-center justify-between px-[4cqmin] pt-[3cqmin]" style={{ paddingTop: tv ? undefined : 'max(3cqmin, env(safe-area-inset-top))' }}>
        <div className="flex items-center gap-[2cqmin]">
          <Logo size={tv ? 64 : 28} />
          <div className="leading-tight">
            <div className="font-extrabold uppercase tracking-[0.16em]" style={{ fontSize: tv ? '2.4cqmin' : '3.2cqmin' }}>
              The Lift Dept.
            </div>
            <div className={'font-semibold uppercase tracking-widest ' + (dark ? 'text-white/70' : 'text-black/55')} style={{ fontSize: tv ? '2cqmin' : '2.8cqmin' }}>
              {MODE_LABEL[plan.mode]}
            </div>
          </div>
        </div>
        {!tv && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={sound.muted ? 'Unmute' : 'Mute'}
              onClick={() => onSound({ ...sound, muted: !sound.muted })}
              className={'h-11 min-w-11 rounded-xl border-2 px-2 text-sm font-bold ' + secondary}
            >
              {sound.muted ? 'MUTED' : 'SOUND'}
            </button>
            <button type="button" aria-label="TV mode" onClick={onToggleTv} className={'h-11 min-w-11 rounded-xl border-2 px-3 text-sm font-bold ' + secondary}>
              TV
            </button>
          </div>
        )}
      </div>

      {/* main */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-[3cqmin] text-center">
        <div
          data-testid="phase-label"
          className={'font-extrabold uppercase tracking-[0.12em] ' + accent}
          style={{ fontSize: tv ? (portrait ? '7.5cqmin' : '8cqmin') : '7cqmin', lineHeight: 1.1 }}
        >
          {vm.label}
        </div>

        {stacked ? (
          <div data-testid="clock" className="digits my-[1cqmin]" style={digitsStyle} aria-label={vm.clock}>
            <div>{mm}</div>
            <div className="mx-auto my-[1.2cqmin] h-[1.2cqmin] w-[40cqw] bg-brand" />
            <div>{ss}</div>
          </div>
        ) : (
          <div data-testid="clock" className="digits my-[1cqmin]" style={digitsStyle}>
            {vm.clock}
          </div>
        )}

        {vm.roundLine && (
          <div data-testid="round-line" className="font-extrabold tracking-wide" style={{ fontSize: tv ? '6.4cqmin' : '6cqmin', lineHeight: 1.15 }}>
            {vm.roundLine}
          </div>
        )}
        {vm.detailLine && (
          <div data-testid="detail-line" className={'font-bold tracking-wide ' + accent} style={{ fontSize: tv ? '5.2cqmin' : '4.6cqmin', lineHeight: 1.2 }}>
            {vm.detailLine}
          </div>
        )}
        {vm.totalLine && (
          <div data-testid="total-line" className={'mt-[1cqmin] font-semibold tracking-wider ' + (dark ? 'text-white/75' : 'text-black/60')} style={{ fontSize: tv ? '4.2cqmin' : '3.6cqmin' }}>
            {vm.totalLine}
          </div>
        )}

        {vm.counter && (
          <div className="mt-[3cqmin] flex flex-col items-center">
            {tv ? (
              <div data-testid="round-count" className="font-extrabold" style={{ fontSize: portrait ? '9cqmin' : '8cqmin' }}>
                <span className="text-brand">ROUNDS</span> {timer.taps}
              </div>
            ) : (
              <div className="flex w-full max-w-md items-stretch gap-2">
                <button
                  type="button"
                  aria-label="Remove a round"
                  onClick={timer.untap}
                  disabled={timer.taps === 0}
                  className={'w-16 ' + btnBase + ' ' + secondary + ' text-3xl disabled:opacity-30'}
                >
                  −
                </button>
                <button
                  type="button"
                  data-testid="round-tap"
                  onClick={timer.tap}
                  disabled={!running}
                  className={'flex-1 py-[2.4cqmin] ' + btnBase + ' ' + primary + ' disabled:opacity-40'}
                >
                  <div className="text-xs tracking-[0.2em] opacity-80">+ ROUND</div>
                  <div data-testid="round-count" className="text-5xl leading-none">
                    {timer.taps}
                  </div>
                </button>
              </div>
            )}
            {!tv && timer.splits.length > 0 && (
              <div data-testid="splits" className={'mt-2 max-w-md truncate text-xs font-semibold ' + (dark ? 'text-white/70' : 'text-black/55')}>
                {timer.splits
                  .slice(-4)
                  .map((s, i, arr) => 'R' + (timer.splits.length - arr.length + i + 1) + ' ' + Math.floor(s / 60000) + ':' + String(Math.floor((s % 60000) / 1000)).padStart(2, '0'))
                  .join('  ·  ')}
              </div>
            )}
          </div>
        )}
        {tv && vm.counter && timer.splits.length > 0 && (
          <div className="mt-[1cqmin] font-semibold text-black/55" style={{ fontSize: '3cqmin' }}>
            LAST ROUND{' '}
            {(() => {
              const s = timer.splits[timer.splits.length - 1];
              return Math.floor(s / 60000) + ':' + String(Math.floor((s % 60000) / 1000)).padStart(2, '0');
            })()}
          </div>
        )}
      </div>

      {/* controls */}
      {!tv && (
        <div className="grid grid-cols-[1fr_2fr] gap-3 px-[4cqmin] pt-3" style={{ paddingBottom: 'max(4cqmin, env(safe-area-inset-bottom))' }}>
          <button type="button" data-testid="reset" onClick={onReset} className={btnBase + ' py-4 text-lg ' + secondary}>
            {finished ? 'Back' : 'Reset'}
          </button>
          {idle && (
            <button type="button" data-testid="start" onClick={timer.start} className={btnBase + ' py-4 text-lg ' + primary}>
              Start
            </button>
          )}
          {running && (
            <div className={plan.mode === 'fortime' ? 'grid grid-cols-2 gap-3' : ''}>
              <button type="button" data-testid="pause" onClick={timer.pause} className={btnBase + ' w-full py-4 text-lg ' + primary}>
                Pause
              </button>
              {plan.mode === 'fortime' && (
                <button type="button" data-testid="done" onClick={timer.done} className={btnBase + ' w-full py-4 text-lg ' + secondary}>
                  Done
                </button>
              )}
            </div>
          )}
          {paused && (
            <button type="button" data-testid="resume" onClick={timer.resume} className={btnBase + ' py-4 text-lg ' + primary}>
              Resume
            </button>
          )}
          {finished && (
            <button type="button" data-testid="restart" onClick={timer.start} className={btnBase + ' py-4 text-lg ' + primary}>
              Run again
            </button>
          )}
        </div>
      )}

      {tvBar}
      <span className="sr-only" data-testid="config-mode">{config.mode}</span>
    </div>
  );
}
