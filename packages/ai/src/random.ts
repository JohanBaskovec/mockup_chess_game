import { nextRandom, seedToRng } from "@game/engine";

/** A seeded random function, so that the AI's choices can be reproduced. */
export function seededRandom(seed: number): () => number {
  let rng = seedToRng(seed);
  return () => {
    const [value, next] = nextRandom(rng);
    rng = next;
    return value;
  };
}
