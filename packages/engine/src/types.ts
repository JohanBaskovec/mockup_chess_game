import type { Content, Ruleset } from "@game/content";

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
  /** The single item carried, or null. */
  itemId: string | null;
}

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

export interface DraftState {
  /** Remaining copies of each class card in the shared pool. */
  pool: Record<string, number>;
  /** Class cards picked by each player. */
  hands: [string[], string[]];
  /** Number of picks made so far. */
  picksMade: number;
}

export interface TurnState {
  player: PlayerId;
  /** Starts at 1, incremented each time a player ends their turn. */
  number: number;
  /** Set once a unit has moved this turn: only that unit may act until the turn ends. */
  activeUnitId: string | null;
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
  | { type: "draftPick"; player: PlayerId; classId: string }
  /** Gives a drafted class card to a troop. `classId: null` puts the troop back to the default class. */
  | { type: "assignClass"; player: PlayerId; unitId: string; classId: string | null }
  | { type: "confirmCustomization"; player: PlayerId }
  | { type: "move"; player: PlayerId; unitId: string; to: Pos }
  | { type: "attack"; player: PlayerId; unitId: string; target: Pos }
  | { type: "useItem"; player: PlayerId; unitId: string }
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
  | { type: "attacked"; unitId: string; target: Pos; hits: Hit[] }
  | { type: "unitKilled"; unitId: string; droppedItemId: string | null }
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
