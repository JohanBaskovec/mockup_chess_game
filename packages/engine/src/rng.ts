/**
 * Seeded pseudo-random generator (mulberry32). The generator state is a plain
 * 32-bit integer so it can live in the (serializable) game state.
 */
export function nextRandom(rng: number): [value: number, rng: number] {
  const next = (rng + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Returns an integer in [0, maxExclusive). */
export function nextInt(rng: number, maxExclusive: number): [value: number, rng: number] {
  const [value, next] = nextRandom(rng);
  return [Math.floor(value * maxExclusive), next];
}

/** Normalizes any number into a valid generator state. */
export function seedToRng(seed: number): number {
  return seed | 0;
}
