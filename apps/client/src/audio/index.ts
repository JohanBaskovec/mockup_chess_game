import type { Content } from "@game/content";
import { renderSound, type SoundKey } from "./sounds";

export type { SoundKey } from "./sounds";

const MUTED_KEY = "tactical-chess:muted";
const MASTER_VOLUME = 0.6;

export interface PlayOptions {
  volume?: number;
  /** Random pitch variation (0.05 = ±5 %), so that repeated sounds are not identical. */
  vary?: number;
  /** Delay before playing, in seconds. */
  delay?: number;
}

/**
 * Sound effects, played with the Web Audio API. Sounds are synthesized once, the first time audio
 * is unlocked (browsers only allow audio after a touch or a click).
 */
class SoundPlayer {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private recent = new Map<SoundKey, number[]>();
  private listeners = new Set<(muted: boolean) => void>();
  muted = readMuted();

  /** Creates or resumes the audio context; call it from a user gesture. */
  unlock() {
    if (typeof AudioContext === "undefined") return;
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") void this.context.resume();
  }

  play(key: SoundKey, options: PlayOptions = {}) {
    const ctx = this.context;
    if (!ctx || !this.master || this.muted || ctx.state !== "running") return;
    // At most three copies of a sound starting together (a shotgun hitting several targets).
    const now = performance.now();
    const recent = (this.recent.get(key) ?? []).filter((t) => now - t < 40);
    if (recent.length >= 3) return;
    recent.push(now);
    this.recent.set(key, recent);

    const source = ctx.createBufferSource();
    source.buffer = this.buffer(key, ctx);
    const vary = options.vary ?? 0;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * vary;
    const gain = ctx.createGain();
    gain.gain.value = options.volume ?? 1;
    source.connect(gain).connect(this.master);
    source.start(ctx.currentTime + (options.delay ?? 0));
  }

  private buffer(key: SoundKey, ctx: AudioContext): AudioBuffer {
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const samples = renderSound(key, ctx.sampleRate);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(key, buffer);
    }
    return buffer;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
    } catch {
      // Private browsing: the choice lasts until the page is closed.
    }
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.context.currentTime, 0.02);
    }
    for (const listener of this.listeners) listener(muted);
  }

  onMutedChange(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export const sfx = new SoundPlayer();

/** Unlocks audio on the first touch, click or key press (and again if the browser suspends it). */
export function installAudioUnlock() {
  const unlock = () => sfx.unlock();
  for (const type of ["pointerdown", "pointerup", "touchend", "keydown"]) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
}

const WEAPON_SOUNDS: Record<string, SoundKey> = {
  fists: "fists",
  rifle: "rifle",
  sniper: "sniper",
  shotgun: "shotgun",
  smg: "smg",
};

/** Sound of a weapon: by id, else guessed from how it shoots (new weapons need no code). */
export function weaponSound(content: Content, weaponId: string): SoundKey {
  const known = WEAPON_SOUNDS[weaponId];
  if (known) return known;
  const item = content.items[weaponId];
  if (item?.kind !== "weapon") return "rifle";
  const { attack } = item;
  if (attack.maxRange <= 1) return "fists";
  if (attack.spread > 0) return "shotgun";
  if (attack.minRange >= 2 && attack.maxRange >= 8) return "sniper";
  return attack.targeting === "free" ? "smg" : "rifle";
}

const MATERIALS: Record<string, "Wood" | "Sand" | "Concrete"> = {
  crate: "Wood",
  sandbags: "Sand",
  wall: "Concrete",
};

/** Impact and destruction sounds of an obstacle type (unknown types sound like concrete). */
export function obstacleSounds(typeId: string): { hit: SoundKey; destroyed: SoundKey } {
  const material = MATERIALS[typeId] ?? "Concrete";
  return { hit: `hit${material}`, destroyed: `break${material}` };
}
