import { defaultRuleset, itemSlot, type Ruleset } from "@game/content";
import {
  createGame,
  type Equipment,
  type GameState,
  type PlayerId,
  type Pos,
  type Unit,
} from "../src";

type Rules = Ruleset["rules"];

/**
 * A ruleset with an empty 17 × 8 board and no draft, so tests can place everything by hand.
 * Leaders start on (8, 0) and (8, 7).
 */
export function emptyRuleset(rules: Partial<Rules> = {}): Ruleset {
  return {
    ...defaultRuleset,
    board: { ...defaultRuleset.board, width: 17, height: 8, obstacles: [], items: [] },
    draft: { ...defaultRuleset.draft, classCardsPerPlayer: 0, itemCardsPerPlayer: 0 },
    rules: { ...defaultRuleset.rules, autoEndTurn: false, ...rules },
  };
}

export interface UnitSpec {
  id: string;
  owner: PlayerId;
  pos: Pos;
  classId?: string;
  hp?: number;
  /** Shorthand: one item, put in its slot. */
  itemId?: string | null;
  /** Items by slot (combined with `itemId`). */
  items?: Partial<Equipment>;
  isLeader?: boolean;
  abilityActive?: boolean;
}

export interface SandboxSpec {
  units?: UnitSpec[];
  obstacles?: { typeId: string; pos: Pos; hp?: number }[];
  items?: { itemId: string; pos: Pos }[];
  rules?: Partial<Rules>;
  /** Defaults to true: adds both leaders on their starting cells unless given in `units`. */
  addLeaders?: boolean;
  turnPlayer?: PlayerId;
  /** Action points of the current turn. Defaults to `actionPointsPerTurn`. */
  actionPoints?: number;
}

/** A game in the play phase containing exactly the given units, obstacles and items. */
export function sandbox(spec: SandboxSpec = {}): GameState {
  const ruleset = emptyRuleset(spec.rules);
  const base = createGame(1, { ruleset });
  const { content } = base;
  const center = (ruleset.board.width - 1) / 2;

  const specs = [...(spec.units ?? [])];
  if (spec.addLeaders !== false) {
    for (const owner of [0, 1] as const) {
      if (!specs.some((u) => u.owner === owner && u.isLeader)) {
        specs.push({
          id: `leader${owner}`,
          owner,
          isLeader: true,
          pos: { x: center, y: owner === 0 ? 0 : ruleset.board.height - 1 },
        });
      }
    }
  }

  const units: Unit[] = specs.map((u) => {
    const classId =
      u.classId ?? (u.isLeader ? ruleset.rules.leaderClassId : ruleset.rules.defaultClassId);
    const maxHp = content.classes[classId]?.maxHp ?? 1;
    const items: Equipment = { weapon: null, armor: null, utility: null, ...u.items };
    const item = u.itemId ? content.items[u.itemId] : undefined;
    if (item) items[itemSlot(item)] = item.id;
    return {
      id: u.id,
      owner: u.owner,
      classId,
      isLeader: u.isLeader ?? false,
      pos: u.pos,
      hp: u.hp ?? maxHp,
      items,
      abilityActive: u.abilityActive ?? false,
    };
  });

  return {
    ...base,
    phase: "play",
    units,
    obstacles: (spec.obstacles ?? []).map((o, i) => ({
      id: `obs${i}`,
      typeId: o.typeId,
      pos: o.pos,
      hp: o.hp ?? content.obstacles[o.typeId]?.maxHp ?? 1,
    })),
    groundItems: (spec.items ?? []).map((g, i) => ({
      id: `item${i}`,
      itemId: g.itemId,
      pos: g.pos,
    })),
    customizationReady: [true, true],
    turn: {
      player: spec.turnPlayer ?? 0,
      number: 1,
      actionPoints: spec.actionPoints ?? ruleset.rules.actionPointsPerTurn,
      activity: {},
    },
  };
}

export function unit(state: GameState, id: string): Unit {
  const u = state.units.find((x) => x.id === id);
  if (!u) throw new Error(`no unit ${id}`);
  return u;
}

export function sortPos(list: Pos[]): string[] {
  return list.map((p) => `${p.x},${p.y}`).sort();
}
