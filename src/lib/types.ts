export type Mode = 'fortime' | 'amrap' | 'emom' | 'tabata' | 'custom';

export interface CustomBlock {
  id: string;
  name: string;
  /** seconds */
  work: number;
  /** seconds */
  rest: number;
}

export interface TimerConfig {
  mode: Mode;
  /** get-ready countdown in seconds (0 = none) */
  prep: number;
  /** cap in seconds, 0 = no cap */
  forTime: { cap: number };
  amrap: { duration: number };
  emom: { interval: number; rounds: number };
  tabata: { work: number; rest: number; rounds: number };
  custom: { blocks: CustomBlock[]; sets: number; setRest: number };
}

export type SegKind = 'prep' | 'work' | 'rest' | 'setrest';

export interface Segment {
  kind: SegKind;
  /** ms from the very start (prep included) */
  start: number;
  /** ms, or null when open-ended (For Time without a cap) */
  dur: number | null;
  /** 1-based interval number (work segments); rest segments carry the round they follow */
  round: number;
  rounds: number;
  set: number;
  sets: number;
  label: string;
  /** what the voice says on entering the segment */
  speech: string;
}

export interface Plan {
  mode: Mode;
  segments: Segment[];
  prepMs: number;
  /** total ms including prep, null when open-ended */
  totalMs: number | null;
  /** ms of the workout excluding prep, null when open-ended */
  workMs: number | null;
}

export type CueType =
  | 'ready'
  | 'countdown'
  | 'start'
  | 'round'
  | 'rest'
  | 'setrest'
  | 'tick'
  | 'halfway'
  | 'oneMinute'
  | 'tenSeconds'
  | 'minute'
  | 'finish'
  | 'tap';

export interface Cue {
  /** ms from the very start (prep included) */
  t: number;
  type: CueType;
  n?: number;
  text?: string;
}

export interface Preset {
  id: string;
  name: string;
  config: TimerConfig;
}

export type Rotation = 'cw' | 'ccw' | 'none';

export interface SoundSettings {
  muted: boolean;
  /** 0..1 */
  volume: number;
  voice: boolean;
}
