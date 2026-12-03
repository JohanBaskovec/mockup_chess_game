import {
  type Action,
  applyActionWithEvents,
  createGame,
  type GameEvent,
  type GameState,
} from "@game/engine";

/**
 * Holds the local game (hot-seat for now). Every change goes through the engine, so the
 * client never re-implements a rule. Later, an online session will send actions to the server.
 */
export class LocalSession {
  state: GameState;
  readonly actions: Action[] = [];

  constructor(seed: number) {
    this.state = createGame(seed);
  }

  apply(action: Action): GameEvent[] {
    const { state, events } = applyActionWithEvents(this.state, action);
    this.state = state;
    this.actions.push(action);
    return events;
  }
}

let current: LocalSession | null = null;

export function startSession(seed = Math.floor(Math.random() * 2 ** 31)): LocalSession {
  current = new LocalSession(seed);
  return current;
}

export function session(): LocalSession {
  if (!current) throw new Error("No game in progress");
  return current;
}
