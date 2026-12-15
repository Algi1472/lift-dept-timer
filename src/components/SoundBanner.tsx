import { useSyncExternalStore } from 'react';
import type { AudioEngine } from '../lib/audio';

/** Shown whenever the browser has not (or no longer) let us make sound, with one tap to fix it. */
export function SoundBanner({ engine, muted, className = '' }: { engine: AudioEngine; muted: boolean; className?: string }) {
  const state = useSyncExternalStore(engine.subscribe, () => engine.state);
  if (state === 'running' || muted) return null;
  return (
    <button
      type="button"
      data-testid="sound-banner"
      onPointerDown={() => engine.armBeep()}
      onClick={() => {
        engine.armBeep();
        engine.unlock(); // plays a confirmation beep
      }}
      className={'flex w-full items-center justify-center gap-2 bg-brand px-4 py-3 text-center text-base font-extrabold uppercase tracking-wide text-white ' + className}
    >
      <span aria-hidden="true">🔇</span> Tap to enable sound
    </button>
  );
}
