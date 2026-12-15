import type { Cue, CueType, SoundSettings } from './types';
import type { CueSink } from './cues';

type Wave = OscillatorType;

interface ToneOpts {
  t: number;
  freq: number;
  dur: number;
  type?: Wave;
  gain?: number;
  attack?: number;
  freqEnd?: number;
  detune?: number;
  filter?: number;
  /** let the tone ring out (exponential decay) instead of holding flat */
  decay?: boolean;
}

function tone(ctx: AudioContext, dest: AudioNode, o: ToneOpts) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, o.t + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  const peak = o.gain ?? 0.5;
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, o.t);
  g.gain.linearRampToValueAtTime(peak, o.t + attack);
  if (o.decay) {
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  } else {
    g.gain.setValueAtTime(peak, o.t + Math.max(attack, o.dur - 0.04));
    g.gain.linearRampToValueAtTime(0.0001, o.t + o.dur);
  }
  let node: AudioNode = osc;
  if (o.filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.filter;
    osc.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(dest);
  osc.start(o.t);
  osc.stop(o.t + o.dur + 0.05);
}

/** Our own synthesized sound set. Nothing here is sampled or copied from another app. */
export function synth(ctx: AudioContext, dest: AudioNode, type: CueType, when: number, n?: number) {
  const t = when;
  switch (type) {
    case 'countdown': // 3-2-1 beeps; the last one is a touch higher
      tone(ctx, dest, { t, freq: n === 1 ? 1175 : 880, dur: 0.2, type: 'sine', gain: 0.7 });
      break;
    case 'start': // start horn: detuned saw stack, ~1 s
      tone(ctx, dest, { t, freq: 233, dur: 1.0, type: 'sawtooth', gain: 0.35, filter: 2200, attack: 0.02 });
      tone(ctx, dest, { t, freq: 311, dur: 1.0, type: 'sawtooth', gain: 0.3, filter: 2200, attack: 0.02, detune: 8 });
      tone(ctx, dest, { t, freq: 117, dur: 1.0, type: 'square', gain: 0.2, filter: 1200, attack: 0.02 });
      break;
    case 'round': // new interval / work starts: bright rising three-note chime
      tone(ctx, dest, { t, freq: 660, dur: 0.13, type: 'triangle', gain: 0.6 });
      tone(ctx, dest, { t: t + 0.11, freq: 880, dur: 0.13, type: 'triangle', gain: 0.6 });
      tone(ctx, dest, { t: t + 0.22, freq: 1175, dur: 0.3, type: 'triangle', gain: 0.6, decay: true });
      break;
    case 'rest': // work -> rest: lower falling two-note
      tone(ctx, dest, { t, freq: 523, dur: 0.2, type: 'triangle', gain: 0.65 });
      tone(ctx, dest, { t: t + 0.18, freq: 349, dur: 0.55, type: 'triangle', gain: 0.65, decay: true });
      break;
    case 'setrest': // set break: falling four-note
      [784, 659, 523, 392].forEach((f, i) =>
        tone(ctx, dest, { t: t + i * 0.16, freq: f, dur: i === 3 ? 0.6 : 0.16, type: 'triangle', gain: 0.6, decay: i === 3 }),
      );
      break;
    case 'tick': // last-3-seconds beep
      tone(ctx, dest, { t, freq: 740, dur: 0.1, type: 'square', gain: 0.22, filter: 3000 });
      break;
    case 'halfway': // two soft bell strikes
      [0, 0.4].forEach((d) => {
        tone(ctx, dest, { t: t + d, freq: 988, dur: 1.1, type: 'sine', gain: 0.5, decay: true });
        tone(ctx, dest, { t: t + d, freq: 1976, dur: 0.7, type: 'sine', gain: 0.2, decay: true });
      });
      break;
    case 'oneMinute': // three quick pings then a long one
      [0, 0.14, 0.28].forEach((d) => tone(ctx, dest, { t: t + d, freq: 1047, dur: 0.1, type: 'sine', gain: 0.55 }));
      tone(ctx, dest, { t: t + 0.46, freq: 1397, dur: 0.45, type: 'sine', gain: 0.55, decay: true });
      break;
    case 'tenSeconds':
      [0, 0.16].forEach((d) => tone(ctx, dest, { t: t + d, freq: 1319, dur: 0.1, type: 'sine', gain: 0.5 }));
      break;
    case 'minute': // soft chime for open-ended For Time
      tone(ctx, dest, { t, freq: 784, dur: 0.5, type: 'sine', gain: 0.4, decay: true });
      break;
    case 'finish': // buzzer: two short blasts and a long one
      [
        [0, 0.45],
        [0.6, 0.45],
        [1.2, 1.4],
      ].forEach(([d, len]) => {
        tone(ctx, dest, { t: t + d, freq: 150, dur: len, type: 'sawtooth', gain: 0.45, filter: 1400, attack: 0.01 });
        tone(ctx, dest, { t: t + d, freq: 155, dur: len, type: 'square', gain: 0.3, filter: 1000, attack: 0.01 });
        tone(ctx, dest, { t: t + d, freq: 450, dur: len, type: 'sawtooth', gain: 0.12, filter: 2000, attack: 0.01 });
      });
      break;
    case 'tap': // round-counter click
      tone(ctx, dest, { t, freq: 1500, dur: 0.05, type: 'sine', gain: 0.4 });
      tone(ctx, dest, { t: t + 0.04, freq: 1900, dur: 0.07, type: 'sine', gain: 0.3, decay: true });
      break;
    case 'ready':
      break;
  }
}

const SPOKEN: CueType[] = [
  'ready', 'countdown', 'start', 'round', 'rest', 'setrest', 'halfway', 'oneMinute', 'tenSeconds', 'minute', 'finish',
];

/** 0.5s of silence as a WAV data URI: playing it moves iOS to the "playback" audio session so the ringer switch does not mute us. */
function silentWavUri(): string {
  const sampleRate = 8000;
  const samples = sampleRate / 2;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128);
  let bin = '';
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return 'data:audio/wav;base64,' + btoa(bin);
}

export class AudioEngine implements CueSink {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private timers = new Set<number>();
  private keepAlive: HTMLAudioElement | null = null;
  private sessionOn = false;
  settings: SoundSettings = { muted: false, volume: 0.8, voice: false };
  /** every cue handed to the engine (kept for diagnostics / tests) */
  playedLog: { type: CueType; at: number }[] = [];

  setSettings(s: SoundSettings) {
    this.settings = s;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(s.muted ? 0 : s.volume, this.ctx.currentTime, 0.01);
    }
  }

  get state(): string {
    return this.ctx ? this.ctx.state : 'none';
  }

  /** Must be called from a user gesture (tap / click / key) at least once. Safe to call repeatedly. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.settings.muted ? 0 : this.settings.volume;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        this.newBus();
      }
      if (this.ctx.state !== 'running') void this.ctx.resume();
      // A one-sample silent buffer is the classic iOS Safari unlock.
      const b = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      /* audio is best-effort */
    }
    try {
      (navigator as unknown as { audioSession?: { type: string } }).audioSession &&
        ((navigator as unknown as { audioSession: { type: string } }).audioSession.type = 'playback');
    } catch {
      /* not supported */
    }
    try {
      if (!this.keepAlive) {
        const a = new Audio(silentWavUri());
        a.loop = true;
        a.setAttribute('playsinline', '');
        this.keepAlive = a;
      }
      void this.keepAlive
        .play()
        .then(() => {
          if (!this.sessionOn) this.keepAlive?.pause();
        })
        .catch(() => undefined);
    } catch {
      /* ignore */
    }
    try {
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    } catch {
      /* ignore */
    }
  }

  /** Hold the iOS playback session open while a workout runs; release when it ends. */
  keepSessionAlive(on: boolean) {
    this.sessionOn = on;
    if (!this.keepAlive) return;
    if (on) void this.keepAlive.play().catch(() => undefined);
    else this.keepAlive.pause();
  }

  private newBus() {
    if (!this.ctx || !this.master) return;
    this.bus = this.ctx.createGain();
    this.bus.connect(this.master);
  }

  play(cue: Cue, delaySec: number) {
    const ctx = this.ctx;
    if (ctx && this.bus && !this.settings.muted) {
      if (ctx.state === 'suspended') void ctx.resume();
      synth(ctx, this.bus, cue.type, ctx.currentTime + delaySec + 0.005, cue.n);
    }
    this.playedLog.push({ type: cue.type, at: (ctx ? ctx.currentTime : 0) + delaySec });
    if (this.playedLog.length > 2000) this.playedLog.shift();
    if (this.settings.voice && !this.settings.muted && cue.text && SPOKEN.includes(cue.type) && 'speechSynthesis' in window) {
      const speak = () => {
        try {
          const u = new SpeechSynthesisUtterance(cue.text);
          u.volume = this.settings.volume;
          u.rate = 1.1;
          window.speechSynthesis.speak(u);
        } catch {
          /* ignore */
        }
      };
      if (delaySec <= 0.02) speak();
      else {
        const id = window.setTimeout(() => {
          this.timers.delete(id);
          speak();
        }, delaySec * 1000);
        this.timers.add(id);
      }
    }
  }

  playNow(type: CueType, n?: number) {
    this.play({ t: 0, type, n }, 0);
  }

  cancel() {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    if (this.bus) {
      try {
        this.bus.disconnect();
      } catch {
        /* ignore */
      }
      this.newBus();
    }
  }

  /** Plays every cue once so the gym can check the speakers. Returns the length in seconds. */
  soundCheck(): number {
    this.unlock();
    const seq: { type: CueType; n?: number; text?: string }[] = [
      { type: 'countdown', n: 3, text: '3' },
      { type: 'countdown', n: 2, text: '2' },
      { type: 'countdown', n: 1, text: '1' },
      { type: 'start', text: 'Go' },
      { type: 'tick', n: 3 },
      { type: 'round', text: 'Round 2' },
      { type: 'rest', text: 'Rest' },
      { type: 'setrest', text: 'Set rest' },
      { type: 'halfway', text: 'Halfway' },
      { type: 'oneMinute', text: 'One minute left' },
      { type: 'finish', text: 'Time' },
    ];
    const gaps: Record<string, number> = { countdown: 1, start: 1.7, tick: 0.8, round: 1, rest: 1.1, setrest: 1.3, halfway: 1.8, oneMinute: 1.4, finish: 3 };
    let at = 0;
    for (const s of seq) {
      this.play({ t: 0, type: s.type, n: s.n, text: s.text }, at);
      at += gaps[s.type] ?? 1;
    }
    return at;
  }
}
