import type { Directions, Vec } from "@game/content";
import type { PlayerId, Pos } from "./types";

const ORTHOGONAL: Vec[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL: Vec[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function expandDirections(directions: Directions): Vec[] {
  if (directions === "orthogonal") return ORTHOGONAL;
  if (directions === "diagonal") return DIAGONAL;
  if (directions === "all") return [...ORTHOGONAL, ...DIAGONAL];
  return directions;
}

/**
 * Converts an offset from a player's frame (positive dy = towards the opponent) to board
 * coordinates. Player 0 starts on row 0 and moves towards +y; player 1 is rotated by 180°.
 */
export function toBoardOffset([dx, dy]: Vec, player: PlayerId): Vec {
  return player === 0 ? [dx, dy] : [-dx, -dy];
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Chebyshev distance: diagonals count as one step, like a chess king. */
export function distance(a: Pos, b: Pos): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** True when `b` is on one of the 8 straight lines from `a` (row, column or diagonal). */
export function isStraightLine(a: Pos, b: Pos): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return dx === 0 || dy === 0 || dx === dy;
}

/**
 * Cells strictly between `from` and `to` on a Bresenham line. On straight lines this is
 * exactly the row, column or diagonal between the two cells.
 */
export function cellsBetween(from: Pos, to: Pos): Pos[] {
  const cells: Pos[] = [];
  const dx = Math.abs(to.x - from.x);
  const dy = -Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1;
  const sy = from.y < to.y ? 1 : -1;
  let err = dx + dy;
  let x = from.x;
  let y = from.y;
  for (;;) {
    if (x === to.x && y === to.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
    if (x === to.x && y === to.y) break;
    cells.push({ x, y });
  }
  return cells;
}

/**
 * Unit vector perpendicular to the shot from `from` to `to`, used for spread.
 * Diagonal shots spread along the other diagonal; other shots spread across their main axis.
 */
export function perpendicular(from: Pos, to: Pos): Vec {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) === Math.abs(dy)) return [Math.sign(dx), -Math.sign(dy)];
  return Math.abs(dx) > Math.abs(dy) ? [0, 1] : [1, 0];
}

export function homeRow(player: PlayerId, height: number): number {
  return player === 0 ? 0 : height - 1;
}

export function leaderStart(player: PlayerId, width: number, height: number): Pos {
  return { x: (width - 1) / 2, y: homeRow(player, height) };
}

export function otherPlayer(player: PlayerId): PlayerId {
  return player === 0 ? 1 : 0;
}
