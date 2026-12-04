import {
  type Action,
  applyActionWithEvents,
  canTakeClass,
  canTakeItem,
  createGame,
  currentDrafter,
  type GameState,
  type Hand,
  type PlayerId,
  playerToAct,
  remainingClassCards,
  remainingItemCards,
  slotOfItem,
  type WinReason,
  weaponOf,
} from "@game/engine";
import { type AiLevel, chooseActions } from "../../src";
import { seededRandom } from "../../src/random";

/**
 * One AI vs AI game, recorded for balance statistics. Pure: the same seed and settings always
 * give the same game (only `thinkMs` changes).
 */

/** `ai`: the AI drafts and customizes. `random`: random cards and placements, so that the value of
 * a card can be measured independently of the AI's own preferences. */
export type DraftMode = "ai" | "random";

export interface GameConfig {
  /** AI level of each player during the game. */
  levels: [AiLevel, AiLevel];
  draft: DraftMode;
  /** Draw after this turn. */
  maxTurns: number;
}

export interface UnitRecord {
  owner: PlayerId;
  classId: string;
  isLeader: boolean;
  /** Items given during customization. */
  startWeapon: string | null;
  startArmor: string | null;
  /** Armors carried at some point of the game (given or picked up). */
  armors: string[];
  alive: boolean;
  kills: number;
  /** Damage actually removed (not counting overkill). */
  damageDealt: number;
  damageTaken: number;
  attacks: number;
  abilityUses: number;
}

export interface WeaponUse {
  attacks: number;
  damage: number;
  kills: number;
  obstacleDamage: number;
}

export interface GameRecord {
  seed: number;
  winner: PlayerId | null;
  reason: WinReason | null;
  turns: number;
  /** Cards drafted by each player, in pick order. */
  hands: [Hand, Hand];
  /** `kind:id` of every pick, in order (both players). */
  picks: { player: PlayerId; card: string }[];
  units: UnitRecord[];
  weapons: Record<string, WeaponUse>;
  pickups: Record<string, number>;
  obstaclesDestroyed: number;
  healing: number;
  /** AI thinking time during the play phase. */
  thinkMs: number;
  aiTurns: number;
}

/** Random draft pick, weighted by the copies left in the pool. */
function randomPick(state: GameState, player: PlayerId, random: () => number): Action {
  const cards: { kind: "class" | "item"; id: string; weight: number }[] = [];
  const { hands, pool } = state.draft;
  const { classCardsPerPlayer, itemCardsPerPlayer } = state.ruleset.draft;
  if (hands[player].classes.length < classCardsPerPlayer) {
    for (const [id, n] of Object.entries(pool.classes))
      if (n > 0) cards.push({ kind: "class", id, weight: n });
  }
  if (hands[player].items.length < itemCardsPerPlayer) {
    for (const [id, n] of Object.entries(pool.items))
      if (n > 0) cards.push({ kind: "item", id, weight: n });
  }
  const total = cards.reduce((sum, c) => sum + c.weight, 0);
  let r = random() * total;
  for (const c of cards) {
    r -= c.weight;
    if (r <= 0) return { type: "draftPick", player, kind: c.kind, id: c.id };
  }
  const last = cards[cards.length - 1];
  if (!last) throw new Error("No card to pick");
  return { type: "draftPick", player, kind: last.kind, id: last.id };
}

/** Every drafted card given to a random unit that can take it, then confirmation. */
function randomCustomization(state: GameState, player: PlayerId, random: () => number): Action[] {
  const actions: Action[] = [];
  const pickUnit = <T>(list: T[]): T | undefined => list[Math.floor(random() * list.length)];
  const mine = state.units.filter((u) => u.owner === player);
  const taken = new Set<string>();
  for (const [classId, n] of Object.entries(remainingClassCards(state, player))) {
    for (let i = 0; i < n; i++) {
      const unit = pickUnit(mine.filter((u) => canTakeClass(state, u) && !taken.has(u.id)));
      if (!unit) break;
      taken.add(unit.id);
      actions.push({ type: "assignClass", player, unitId: unit.id, classId });
    }
  }
  const filled = new Set<string>();
  for (const [itemId, n] of Object.entries(remainingItemCards(state, player))) {
    const slot = slotOfItem(state, itemId);
    for (let i = 0; i < n; i++) {
      const free = mine.filter(
        (u) => canTakeItem(state, u) && u.items[slot] === null && !filled.has(`${u.id}:${slot}`),
      );
      const unit = pickUnit(free);
      if (!unit) break;
      filled.add(`${unit.id}:${slot}`);
      actions.push({ type: "assignItem", player, unitId: unit.id, slot, itemId });
    }
  }
  actions.push({ type: "confirmCustomization", player });
  return actions;
}

function emptyUse(): WeaponUse {
  return { attacks: 0, damage: 0, kills: 0, obstacleDamage: 0 };
}

export function playGame(seed: number, config: GameConfig): GameRecord {
  const base = createGame(seed);
  let s: GameState = {
    ...base,
    ruleset: { ...base.ruleset, rules: { ...base.ruleset.rules, maxTurns: config.maxTurns } },
  };
  const random = seededRandom(seed ^ 0x5bd1e995);
  const record: GameRecord = {
    seed,
    winner: null,
    reason: null,
    turns: 0,
    hands: [
      { classes: [], items: [] },
      { classes: [], items: [] },
    ],
    picks: [],
    units: [],
    weapons: {},
    pickups: {},
    obstaclesDestroyed: 0,
    healing: 0,
    thinkMs: 0,
    aiTurns: 0,
  };
  const units = new Map<string, UnitRecord>();
  const isOver = () => s.phase === "ended";

  const startPlay = () => {
    for (const u of s.units) {
      const r: UnitRecord = {
        owner: u.owner,
        classId: u.classId,
        isLeader: u.isLeader,
        startWeapon: u.items.weapon,
        startArmor: u.items.armor,
        armors: u.items.armor ? [u.items.armor] : [],
        alive: true,
        kills: 0,
        damageDealt: 0,
        damageTaken: 0,
        attacks: 0,
        abilityUses: 0,
      };
      units.set(u.id, r);
      record.units.push(r);
    }
  };

  const apply = (action: Action) => {
    const before = s;
    const result = applyActionWithEvents(s, action);
    s = result.state;
    if (action.type === "draftPick") {
      record.picks.push({ player: action.player, card: `${action.kind}:${action.id}` });
    }
    for (const e of result.events) {
      switch (e.type) {
        case "attacked": {
          const attacker = before.units.find((u) => u.id === e.unitId);
          if (!attacker) break;
          const weapon = weaponOf(before, attacker).id;
          const use = record.weapons[weapon] ?? emptyUse();
          record.weapons[weapon] = use;
          use.attacks++;
          const a = units.get(attacker.id);
          if (a) a.attacks++;
          for (const hit of e.hits) {
            if (hit.kind === "obstacle") {
              use.obstacleDamage += hit.damage;
              continue;
            }
            const victim = before.units.find((u) => u.id === hit.id);
            const dealt = Math.min(hit.damage, victim?.hp ?? hit.damage);
            use.damage += dealt;
            if (a) a.damageDealt += dealt;
            const v = units.get(hit.id);
            if (v) v.damageTaken += dealt;
            if (victim && hit.damage >= victim.hp) {
              use.kills++;
              if (a) a.kills++;
            }
          }
          break;
        }
        case "unitKilled": {
          const v = units.get(e.unitId);
          if (v) v.alive = false;
          break;
        }
        case "pickedUp": {
          record.pickups[e.itemId] = (record.pickups[e.itemId] ?? 0) + 1;
          const item = s.content.items[e.itemId];
          const u = units.get(e.unitId);
          if (item?.kind === "armor" && u && !u.armors.includes(item.id)) u.armors.push(item.id);
          break;
        }
        case "healed":
          record.healing += e.amount;
          break;
        case "abilityUsed": {
          const u = units.get(e.unitId);
          if (u) u.abilityUses++;
          break;
        }
        case "obstacleDestroyed":
          record.obstaclesDestroyed++;
          break;
        case "phaseChanged":
          if (e.phase === "play") startPlay();
          break;
        default:
          break;
      }
    }
  };

  while (s.phase !== "ended") {
    const player: PlayerId = playerToAct(s) ?? (s.customizationReady[0] ? 1 : 0);
    const aiSeed = seed * 2 + player;
    if (s.phase === "draft" && config.draft === "random") {
      apply(randomPick(s, currentDrafter(s) ?? player, random));
      continue;
    }
    if (s.phase === "customization" && config.draft === "random") {
      for (const action of randomCustomization(s, player, random)) apply(action);
      continue;
    }
    const start = performance.now();
    const actions = chooseActions(s, player, { level: config.levels[player], seed: aiSeed });
    if (s.phase === "play") {
      record.thinkMs += performance.now() - start;
      record.aiTurns++;
    }
    const turn = s.turn.number;
    for (const action of actions) {
      if (isOver()) break;
      apply(action);
    }
    // Safety net: never let a game stall on a turn the AI did not end.
    if (s.phase === "play" && s.turn.number === turn && s.turn.player === player) {
      apply({ type: "endTurn", player });
    }
  }

  record.winner = s.winner;
  record.reason = s.winReason;
  record.turns = s.turn.number;
  record.hands = [
    { classes: [...s.draft.hands[0].classes], items: [...s.draft.hands[0].items] },
    { classes: [...s.draft.hands[1].classes], items: [...s.draft.hands[1].items] },
  ];
  return record;
}
