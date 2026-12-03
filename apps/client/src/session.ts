import type { AiLevel } from "@game/ai";
import {
  type Action,
  applyActionWithEvents,
  createGame,
  type GameEvent,
  type GameState,
  type PlayerId,
} from "@game/engine";
import { think } from "./ai/client";
import { setPlayerNames } from "./theme";

/** The computer opponent of a game against the AI. */
export interface AiSeat {
  player: PlayerId;
  level: AiLevel;
}

/**
 * Holds the local game (hot-seat for now). Every change goes through the engine, so the
 * client never re-implements a rule. Later, an online session will send actions to the server.
 */
export class LocalSession {
  state: GameState;
  readonly actions: Action[] = [];

  constructor(
    readonly seed: number,
    readonly ai: AiSeat | null = null,
  ) {
    this.state = createGame(seed);
  }

  /** True when `player` is played by the computer. */
  isAi(player: PlayerId | null): boolean {
    return player !== null && this.ai?.player === player;
  }

  /** Asks the AI what it plays now (runs in a Web Worker). */
  thinkAi(): Promise<Action[]> {
    if (!this.ai) return Promise.resolve([]);
    return think(this.state, this.ai.player, { level: this.ai.level, seed: this.seed });
  }

  apply(action: Action): GameEvent[] {
    const { state, events } = applyActionWithEvents(this.state, action);
    this.state = state;
    this.actions.push(action);
    return events;
  }
}

let current: LocalSession | null = null;

export function startSession(
  ai: AiSeat | null = null,
  seed = Math.floor(Math.random() * 2 ** 31),
): LocalSession {
  current = new LocalSession(seed, ai);
  setPlayerNames(
    ai ? (ai.player === 1 ? ["Bleu (toi)", "Rouge (IA)"] : ["Bleu (IA)", "Rouge (toi)"]) : null,
  );
  return current;
}

export function session(): LocalSession {
  if (!current) throw new Error("No game in progress");
  return current;
}
