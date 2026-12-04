import type { Content, Ruleset, Slot } from "@game/content";

export type PlayerId = 0 | 1;

/** Board coordinates: `x` is the column (0..width-1), `y` the row (0..height-1). */
export interface Pos {
  x: number;
  y: number;
}

export interface Unit {
  id: string;
  owner: PlayerId;
  classId: string;
  isLeader: boolean;
  pos: Pos;
  hp: number;
  /** Items carried, one per slot (null: empty). */
  items: Equipment;
  /** True from the use of its active ability until the start of its owner's next turn. */
  abilityActive: boolean;
}

/** Item id in each equipment slot. */
export type Equipment = Record<Slot, string | null>;

export interface Obstacle {
  id: string;
  typeId: string;
  pos: Pos;
  hp: number;
}

export interface GroundItem {
  id: string;
  itemId: string;
  pos: Pos;
}

export type Phase = "draft" | "customization" | "play" | "ended";

export type WinReason = "leaderKilled" | "leaderReachedEnemyStart" | "resignation" | "turnLimit";

export type CardKind = "class" | "item";

/** Cards of each kind, by id (a list may contain the same id several times). */
export interface Hand {
  classes: string[];
  items: string[];
}

export interface DraftState {
  /** Remaining copies of each card in the shared pool. */
  pool: { classes: Record<string, number>; items: Record<string, number> };
  /** Cards picked by each player. */
  hands: [Hand, Hand];
  /** Number of picks made so far. */
  picksMade: number;
}

/** What a unit has done during the current turn. */
export interface UnitActivity {
  moves: number;
  attacked: boolean;
  usedAbility: boolean;
}

export interface TurnState {
  player: PlayerId;
  /** Starts at 1, incremented each time a player ends their turn. */
  number: number;
  /** Action points left this turn. */
  actionPoints: number;
  /** Units that have acted this turn, by id. */
  activity: Record<string, UnitActivity>;
}

/**
 * The full state of a game. Treat it as immutable: `applyAction` returns a new state.
 * `content` and `ruleset` are static data shared between states.
 */
export interface GameState {
  content: Content;
  ruleset: Ruleset;
  seed: number;
  /** Current state of the seeded pseudo-random generator. */
  rng: number;
  width: number;
  height: number;
  phase: Phase;
  units: Unit[];
  obstacles: Obstacle[];
  /** Items on the ground. When several share a cell, the last one is on top. */
  groundItems: GroundItem[];
  draft: DraftState;
  customizationReady: [boolean, boolean];
  turn: TurnState;
  winner: PlayerId | null;
  winReason: WinReason | null;
  /** Counter used to generate ids for obstacles and ground items. */
  nextId: number;
}

export type Action =
  | { type: "draftPick"; player: PlayerId; kind: CardKind; id: string }
  /** Gives a drafted class card to a troop. `classId: null` puts the troop back to the default class. */
  | { type: "assignClass"; player: PlayerId; unitId: string; classId: string | null }
  /**
   * Puts a drafted item card in a slot of a unit, which starts the game carrying it. The item must
   * belong in that slot. `itemId: null` empties the slot.
   */
  | { type: "assignItem"; player: PlayerId; unitId: string; slot: Slot; itemId: string | null }
  | { type: "confirmCustomization"; player: PlayerId }
  | { type: "move"; player: PlayerId; unitId: string; to: Pos }
  | { type: "attack"; player: PlayerId; unitId: string; target: Pos }
  | { type: "useItem"; player: PlayerId; unitId: string }
  | { type: "useAbility"; player: PlayerId; unitId: string }
  | { type: "endTurn"; player: PlayerId }
  | { type: "resign"; player: PlayerId };

export type ActionType = Action["type"];

/** One unit or obstacle hit by an attack, with the damage it would take. */
export interface Hit {
  kind: "unit" | "obstacle";
  id: string;
  pos: Pos;
  damage: number;
}

export interface AttackOption {
  target: Pos;
  hits: Hit[];
}

/** Something that happened while applying an action, for animations and logs. */
export type GameEvent =
  | { type: "moved"; unitId: string; from: Pos; to: Pos }
  | { type: "pickedUp"; unitId: string; itemId: string; dropped: string | null }
  | { type: "healed"; unitId: string; amount: number }
  | { type: "abilityUsed"; unitId: string }
  | { type: "attacked"; unitId: string; target: Pos; hits: Hit[] }
  /** The unit's items fall on its cell, in slot order. */
  | { type: "unitKilled"; unitId: string; droppedItemIds: string[] }
  | { type: "obstacleDestroyed"; obstacleId: string }
  | { type: "turnEnded"; player: PlayerId }
  | { type: "phaseChanged"; phase: Phase }
  | { type: "gameEnded"; winner: PlayerId | null; reason: WinReason };

export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IllegalActionError";
  }
}
