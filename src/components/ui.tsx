import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={'rounded-2xl border-2 border-black/10 bg-white p-4 ' + className}>{children}</section>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-brand">{children}</h2>;
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{label}</div>
        {hint && <div className="text-xs text-black/55">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const fieldCls =
  'w-14 rounded-lg border-2 border-black/20 bg-white px-1 py-2 text-center text-lg font-bold tabular-nums focus:border-brand focus:outline-none';

export function DurationInput({ value, onChange, min = 0, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
  const m = Math.floor(value / 60);
  const s = value % 60;
  const set = (mm: number, ss: number) => onChange(Math.min(6 * 3600, Math.max(min, mm * 60 + ss)));
  const num = (v: string) => Math.max(0, parseInt(v, 10) || 0);
  return (
    <div className="flex items-center gap-1">
      <input
        aria-label={label + ' minutes'}
        className={fieldCls}
        type="number"
        inputMode="numeric"
        min={0}
        value={m}
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(num(e.target.value), s)}
      />
      <span className="mr-1 text-xs font-semibold text-black/60">m</span>
      <input
        aria-label={label + ' seconds'}
        className={fieldCls}
        type="number"
        inputMode="numeric"
        min={0}
        max={59}
        value={s}
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(m, Math.min(59, num(e.target.value)))}
      />
      <span className="text-xs font-semibold text-black/60">s</span>
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, max = 200, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const btn = 'h-11 w-11 rounded-lg border-2 border-black text-2xl font-bold leading-none active:bg-black active:text-white';
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label={'decrease ' + label} className={btn} onClick={() => onChange(clamp(value - 1))}>
        −
      </button>
      <input
        aria-label={label}
        className={fieldCls + ' w-16'}
        type="number"
        inputMode="numeric"
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(clamp(parseInt(e.target.value, 10) || min))}
      />
      <button type="button" aria-label={'increase ' + label} className={btn} onClick={() => onChange(clamp(value + 1))}>
        +
      </button>
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={'relative h-8 w-14 rounded-full border-2 transition-colors ' + (on ? 'border-brand bg-brand' : 'border-black/30 bg-white')}
    >
      <span className={'absolute top-0.5 h-6 w-6 rounded-full transition-all ' + (on ? 'left-6 bg-white' : 'left-0.5 bg-black/40')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border-2 border-black p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={'rounded-lg px-2 py-2 text-sm font-bold ' + (o.value === value ? 'bg-brand text-white' : 'text-black')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="36" r="24" fill="#fff" stroke="#D82228" strokeWidth="6" />
      <rect x="26" y="4" width="12" height="7" rx="2" fill="#D82228" />
      <path d="M32 36 L44 24" stroke="#000" strokeWidth="5" strokeLinecap="round" />
      <circle cx="32" cy="36" r="4" fill="#000" />
    </svg>
  );
}
