/**
 * Tiny offline synthesizer: every sound effect of the game is computed from oscillators and
 * filtered noise into a plain sample buffer (no audio files to load or license).
 */

export type Wave = "sine" | "triangle" | "square" | "saw";
export type Filter = "lp" | "hp" | "bp";

/** A mono sample buffer being written. */
export class Track {
  readonly data: Float32Array;
  private seed = 0x9e3779b9;

  constructor(
    readonly sampleRate: number,
    seconds: number,
  ) {
    this.data = new Float32Array(Math.ceil(sampleRate * seconds));
  }

  /** Deterministic white noise in [-1, 1]. */
  random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  }
}

export interface Envelope {
  /** Start, in seconds. */
  at?: number;
  /** Length, in seconds. */
  dur: number;
  vol: number;
  /** Linear fade-in, in seconds. */
  attack?: number;
  /** Time constant of the exponential decay, in seconds (Infinity: none). */
  decay?: number;
}

function envelope(t: number, e: Envelope): number {
  const attack = e.attack ?? 0.002;
  const decay = e.decay ?? Number.POSITIVE_INFINITY;
  const a = t < attack ? t / attack : 1;
  const d = Number.isFinite(decay) ? Math.exp(-Math.max(0, t - attack) / decay) : 1;
  const release = Math.min(1, (e.dur - t) / 0.006); // no click at the end
  return e.vol * a * d * Math.max(0, release);
}

/** Value of `from` moving exponentially to `to` (or constant) over `progress` 0..1. */
function sweep(value: number | [number, number], progress: number): number {
  if (typeof value === "number") return value;
  return value[0] * (value[1] / value[0]) ** progress;
}

function waveAt(wave: Wave, phase: number): number {
  switch (wave) {
    case "sine":
      return Math.sin(phase);
    case "triangle":
      return (2 / Math.PI) * Math.asin(Math.sin(phase));
    case "square":
      return Math.sin(phase) >= 0 ? 0.55 : -0.55;
    case "saw":
      return ((phase / (2 * Math.PI)) % 1) * 1.1 - 0.55;
  }
}

export interface ToneOptions extends Envelope {
  /** Frequency in Hz, or an exponential sweep [from, to]. */
  freq: number | [number, number];
  wave?: Wave;
  /** Vibrato: [rate in Hz, depth as a ratio of the frequency]. */
  vibrato?: [number, number];
}

export function tone(track: Track, o: ToneOptions) {
  const sr = track.sampleRate;
  const start = Math.floor((o.at ?? 0) * sr);
  const n = Math.min(Math.floor(o.dur * sr), track.data.length - start);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let f = sweep(o.freq, t / o.dur);
    if (o.vibrato) f *= 1 + o.vibrato[1] * Math.sin(2 * Math.PI * o.vibrato[0] * t);
    phase += (2 * Math.PI * f) / sr;
    track.data[start + i] =
      (track.data[start + i] ?? 0) + waveAt(o.wave ?? "sine", phase) * envelope(t, o);
  }
}

export interface NoiseOptions extends Envelope {
  filter?: Filter;
  /** Cutoff (or center) frequency in Hz, or an exponential sweep [from, to]. */
  cutoff?: number | [number, number];
  /** Filter damping: lower rings more (2 = soft, 0.3 = narrow). */
  damping?: number;
}

/** Filtered white noise (state-variable filter). */
export function noise(track: Track, o: NoiseOptions) {
  const sr = track.sampleRate;
  const start = Math.floor((o.at ?? 0) * sr);
  const n = Math.min(Math.floor(o.dur * sr), track.data.length - start);
  const damping = o.damping ?? 1.2;
  let low = 0;
  let band = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const x = track.random();
    let y = x;
    if (o.filter) {
      const fc = Math.min(sweep(o.cutoff ?? 1000, t / o.dur), sr / 7);
      const f = 2 * Math.sin((Math.PI * fc) / sr);
      low += f * band;
      const high = x - low - damping * band;
      band += f * high;
      y = o.filter === "lp" ? low : o.filter === "hp" ? high : band;
    }
    track.data[start + i] = (track.data[start + i] ?? 0) + y * envelope(t, o);
  }
}

/** Adds decaying copies of the sound (a cheap room or a distant echo). */
export function echo(track: Track, delay: number, gain: number) {
  const d = Math.floor(delay * track.sampleRate);
  const data = track.data;
  for (let i = d; i < data.length; i++) data[i] = (data[i] ?? 0) + (data[i - d] ?? 0) * gain;
}

/** Soft clipping, so that loud layers never exceed [-1, 1]. */
export function finish(track: Track, gain = 1): Float32Array {
  const data = track.data;
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh((data[i] ?? 0) * gain);
  return data;
}
