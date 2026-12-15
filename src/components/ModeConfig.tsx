import type { CustomBlock, TimerConfig } from '../lib/types';
import { uid } from '../lib/plan';
import { DurationInput, Row, Stepper, Toggle } from './ui';

interface Props {
  config: TimerConfig;
  onChange: (c: TimerConfig) => void;
}

export function ModeConfig({ config, onChange }: Props) {
  const set = <K extends keyof TimerConfig>(k: K, v: TimerConfig[K]) => onChange({ ...config, [k]: v });

  switch (config.mode) {
    case 'fortime':
      return (
        <div>
          <Row label="Time cap" hint="Stops the clock when it is reached">
            <Toggle label="Time cap" on={config.forTime.cap > 0} onChange={(on) => set('forTime', { cap: on ? 15 * 60 : 0 })} />
          </Row>
          {config.forTime.cap > 0 && (
            <Row label="Cap">
              <DurationInput label="Cap" min={1} value={config.forTime.cap} onChange={(v) => set('forTime', { cap: v })} />
            </Row>
          )}
          <p className="pt-1 text-xs text-black/55">Counts up. Tap DONE when you finish, or tap rounds as you go to log splits.</p>
        </div>
      );
    case 'amrap':
      return (
        <div>
          <Row label="Duration" hint="Counts down">
            <DurationInput label="Duration" min={1} value={config.amrap.duration} onChange={(v) => set('amrap', { duration: v })} />
          </Row>
          <p className="pt-1 text-xs text-black/55">As many rounds as possible. Tap + ROUND each time you complete one.</p>
        </div>
      );
    case 'emom':
      return (
        <div>
          <Row label="Every" hint="Interval length">
            <DurationInput label="Every" min={5} value={config.emom.interval} onChange={(v) => set('emom', { ...config.emom, interval: v })} />
          </Row>
          <Row label="Rounds">
            <Stepper label="Rounds" value={config.emom.rounds} onChange={(v) => set('emom', { ...config.emom, rounds: v })} />
          </Row>
        </div>
      );
    case 'tabata':
      return (
        <div>
          <Row label="Work">
            <DurationInput label="Work" min={1} value={config.tabata.work} onChange={(v) => set('tabata', { ...config.tabata, work: v })} />
          </Row>
          <Row label="Rest">
            <DurationInput label="Rest" value={config.tabata.rest} onChange={(v) => set('tabata', { ...config.tabata, rest: v })} />
          </Row>
          <Row label="Rounds">
            <Stepper label="Rounds" value={config.tabata.rounds} onChange={(v) => set('tabata', { ...config.tabata, rounds: v })} />
          </Row>
        </div>
      );
    case 'custom':
      return <CustomEditor config={config} onChange={onChange} />;
  }
}

function CustomEditor({ config, onChange }: Props) {
  const c = config.custom;
  const setCustom = (next: Partial<typeof c>) => onChange({ ...config, custom: { ...c, ...next } });
  const setBlock = (id: string, patch: Partial<CustomBlock>) =>
    setCustom({ blocks: c.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= c.blocks.length) return;
    const blocks = [...c.blocks];
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    setCustom({ blocks });
  };
  const small = 'h-9 w-9 rounded-lg border-2 border-black/30 text-base font-bold disabled:opacity-30';

  return (
    <div data-testid="custom-editor">
      <div className="space-y-3">
        {c.blocks.map((b, i) => (
          <div key={b.id} className="rounded-xl border-2 border-black p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{i + 1}</span>
              <input
                aria-label={'Block ' + (i + 1) + ' name'}
                value={b.name}
                maxLength={40}
                onChange={(e) => setBlock(b.id, { name: e.target.value })}
                className="min-w-0 flex-1 rounded-lg border-2 border-black/20 px-2 py-1.5 font-semibold focus:border-brand focus:outline-none"
              />
              <button type="button" aria-label="Move block up" className={small} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" aria-label="Move block down" className={small} disabled={i === c.blocks.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button
                type="button"
                aria-label="Delete block"
                className={small + ' text-brand'}
                disabled={c.blocks.length <= 1}
                onClick={() => setCustom({ blocks: c.blocks.filter((x) => x.id !== b.id) })}
              >
                ✕
              </button>
            </div>
            <Row label="Work">
              <DurationInput label={'Block ' + (i + 1) + ' work'} min={1} value={b.work} onChange={(v) => setBlock(b.id, { work: v })} />
            </Row>
            <Row label="Rest after">
              <DurationInput label={'Block ' + (i + 1) + ' rest'} value={b.rest} onChange={(v) => setBlock(b.id, { rest: v })} />
            </Row>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() =>
          setCustom({ blocks: [...c.blocks, { id: uid(), name: 'Block ' + (c.blocks.length + 1), work: 30, rest: 10 }] })
        }
        className="mt-3 w-full rounded-xl border-2 border-dashed border-brand py-3 font-bold text-brand active:bg-brand active:text-white"
      >
        + Add block
      </button>
      <div className="mt-3 border-t-2 border-black/10 pt-2">
        <Row label="Sets" hint="Repeat the whole list">
          <Stepper label="Sets" value={c.sets} max={100} onChange={(v) => setCustom({ sets: v })} />
        </Row>
        <Row label="Rest between sets">
          <DurationInput label="Set rest" value={c.setRest} onChange={(v) => setCustom({ setRest: v })} />
        </Row>
        <p className="pt-1 text-xs text-black/55">The last block of a set uses the set rest instead of its own rest. No rest after the final block.</p>
      </div>
    </div>
  );
}
