import type { UnitClass, Vec } from "@game/content";
import { expandDirections } from "./geometry";

/**
 * Offsets a class can reach on an empty board, in the player's frame (positive dy = towards the
 * opponent), within `radius` cells. Used to draw movement diagrams.
 */
export function getMovementPattern(unitClass: UnitClass, radius: number): Vec[] {
  const seen = new Set<string>();
  const out: Vec[] = [];
  const add = (dx: number, dy: number) => {
    if (Math.max(Math.abs(dx), Math.abs(dy)) > radius || (dx === 0 && dy === 0)) return;
    const key = `${dx},${dy}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push([dx, dy]);
  };
  for (const rule of unitClass.movement) {
    if (rule.kind === "slide") {
      for (const [dx, dy] of expandDirections(rule.directions)) {
        for (let step = 1; step <= Math.min(rule.maxDistance, radius); step++)
          add(dx * step, dy * step);
      }
    } else {
      for (const [dx, dy] of rule.offsets) add(dx, dy);
    }
  }
  return out;
}
