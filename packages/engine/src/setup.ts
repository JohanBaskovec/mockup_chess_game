import { type Content, defaultContent, defaultRuleset, type Ruleset } from "@game/content";
import { homeRow } from "./geometry";
import { nextInt, seedToRng } from "./rng";
import type { GameState, GroundItem, Obstacle, PlayerId, Pos, Unit } from "./types";

export interface CreateGameOptions {
  content?: Content;
  ruleset?: Ruleset;
}

/** Creates a new game in the draft phase. The board is generated from `seed`. */
export function createGame(seed: number, options: CreateGameOptions = {}): GameState {
  const content = options.content ?? defaultContent;
  const ruleset = options.ruleset ?? defaultRuleset;
  const { width, height } = ruleset.board;

  const units: Unit[] = [];
  for (const owner of [0, 1] as const) {
    units.push(...createUnits(owner, content, ruleset));
  }

  let rng = seedToRng(seed);
  let nextId = 1;
  const taken = new Set<number>();
  const key = (p: Pos) => p.y * width + p.x;
  const mirror = (p: Pos): Pos => ({ x: width - 1 - p.x, y: height - 1 - p.y });

  /** Picks `count` free cells (in mirrored pairs when symmetric) among rows [minRow, maxRow]. */
  const pickCells = (count: number, minRow: number, maxRow: number, label: string): Pos[] => {
    const symmetric = ruleset.board.symmetric;
    const draws = symmetric ? Math.ceil(count / 2) : count;
    const cells: Pos[] = [];
    for (let i = 0; i < draws; i++) {
      const candidates: Pos[] = [];
      for (let y = minRow; y <= maxRow; y++) {
        for (let x = 0; x < width; x++) {
          const p = { x, y };
          if (taken.has(key(p))) continue;
          if (symmetric) {
            const m = mirror(p);
            // Only consider one cell of each mirrored pair, and skip the board centre.
            if (key(p) >= key(m) || taken.has(key(m))) continue;
          }
          candidates.push(p);
        }
      }
      if (candidates.length === 0) throw new Error(`Not enough free cells to place ${label}`);
      const [index, nextRng] = nextInt(rng, candidates.length);
      rng = nextRng;
      const cell = candidates[index] as Pos;
      taken.add(key(cell));
      cells.push(cell);
      if (symmetric) {
        const m = mirror(cell);
        taken.add(key(m));
        cells.push(m);
      }
    }
    return cells;
  };

  const obstacles: Obstacle[] = [];
  const margin = 1 + ruleset.board.obstacleFreeRows;
  for (const { typeId, count } of ruleset.board.obstacles) {
    const type = content.obstacles[typeId];
    if (!type) throw new Error(`Unknown obstacle type "${typeId}"`);
    for (const pos of pickCells(count, margin, height - 1 - margin, typeId)) {
      obstacles.push({ id: `o${nextId++}`, typeId, pos, hp: type.maxHp });
    }
  }

  const groundItems: GroundItem[] = [];
  for (const { itemId, count } of ruleset.board.items) {
    for (const pos of pickCells(count, 1, height - 2, itemId)) {
      groundItems.push({ id: `i${nextId++}`, itemId, pos });
    }
  }

  return {
    content,
    ruleset,
    seed,
    rng,
    width,
    height,
    phase:
      ruleset.draft.classCardsPerPlayer + ruleset.draft.itemCardsPerPlayer > 0
        ? "draft"
        : "customization",
    units,
    obstacles,
    groundItems,
    draft: {
      pool: { classes: { ...ruleset.draft.pool.classes }, items: { ...ruleset.draft.pool.items } },
      hands: [
        { classes: [], items: [] },
        { classes: [], items: [] },
      ],
      picksMade: 0,
    },
    customizationReady: [false, false],
    turn: {
      player: 0,
      number: 1,
      actionPoints: ruleset.rules.firstTurnActionPoints,
      activity: {},
    },
    winner: null,
    winReason: null,
    nextId,
  };
}

/** One leader in the middle of the home row, troops of the default class on each side. */
function createUnits(owner: PlayerId, content: Content, ruleset: Ruleset): Unit[] {
  const { width, height } = ruleset.board;
  const center = (width - 1) / 2;
  const units: Unit[] = [];
  for (let x = 0; x < width; x++) {
    const isLeader = x === center;
    const classId = isLeader ? ruleset.rules.leaderClassId : ruleset.rules.defaultClassId;
    const unitClass = content.classes[classId];
    if (!unitClass) throw new Error(`Unknown class "${classId}"`);
    units.push({
      id: `p${owner}-${x}`,
      owner,
      classId,
      isLeader,
      pos: { x, y: homeRow(owner, height) },
      hp: unitClass.maxHp,
      items: { weapon: null, armor: null, utility: null },
      abilityActive: false,
    });
  }
  return units;
}
