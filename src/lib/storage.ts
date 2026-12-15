import { defaultConfig, sanitize, uid } from './plan';
import type { Preset, Rotation, SoundSettings, TimerConfig } from './types';

const K = {
  config: 'ldt.config.v1',
  presets: 'ldt.presets.v1',
  sound: 'ldt.sound.v1',
  rotation: 'ldt.rotation.v1',
};

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

export const loadConfig = (): TimerConfig => {
  const c = load<TimerConfig>(K.config);
  return c ? sanitize({ ...defaultConfig(), ...c }) : defaultConfig();
};
export const saveConfig = (c: TimerConfig) => save(K.config, c);

export const loadPresets = (): Preset[] => {
  const p = load<Preset[]>(K.presets);
  if (!Array.isArray(p)) return [];
  return p.filter((x) => x && x.config && x.name).map((x) => ({ id: x.id || uid(), name: x.name, config: sanitize(x.config) }));
};
export const savePresets = (p: Preset[]) => save(K.presets, p);

export const loadSound = (): SoundSettings => {
  const s = load<Partial<SoundSettings>>(K.sound) ?? {};
  return {
    muted: !!s.muted,
    volume: typeof s.volume === 'number' ? Math.min(1, Math.max(0, s.volume)) : 0.8,
    voice: !!s.voice,
  };
};
export const saveSound = (s: SoundSettings) => save(K.sound, s);

export const loadRotation = (): Rotation => {
  const r = load<Rotation>(K.rotation);
  return r === 'ccw' || r === 'none' || r === 'cw' ? r : 'cw';
};
export const saveRotation = (r: Rotation) => save(K.rotation, r);
