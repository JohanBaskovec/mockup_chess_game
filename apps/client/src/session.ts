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

export type SessionUpdate = "sync" | "status";

/**
 * A game seen by the client. Every change goes through the engine, so the client never
 * re-implements a rule. "Remote" players are the AI or the online opponent: the scenes ask
 * the session for their actions and play them with their effects.
 */
export interface Session {
  state: GameState;
  readonly online: boolean;
  /** The player using this screen when it is fixed (online), else null (hot-seat, AI). */
  readonly seat: PlayerId | null;
  apply(action: Action): GameEvent[];
  /** True when `player` is not played on this screen (AI, online opponent). */
  isRemote(player: PlayerId | null): boolean;
  /**
   * The next actions of the remote player to act. May resolve with [] when the game was
   * replaced in the meantime (see `onUpdate`): callers then look at the state again.
   */
  remoteActions(): Promise<Action[]>;
  /** Called when the state is replaced ("sync") or connection info changes ("status"). */
  onUpdate(listener: (kind: SessionUpdate) => void): () => void;
  /** A short status line (connection problems...), or null. */
  status(): string | null;
  close(): void;
}

/** A game on this device: two players on the same screen, or one player against the AI. */
export class LocalSession implements Session {
  state: GameState;
  readonly online = false;
  readonly seat = null;
  readonly actions: Action[] = [];

  constructor(
    readonly seed: number,
    readonly ai: AiSeat | null = null,
  ) {
    this.state = createGame(seed);
  }

  apply(action: Action): GameEvent[] {
    const { state, events } = applyActionWithEvents(this.state, action);
    this.state = state;
    this.actions.push(action);
    return events;
  }

  isRemote(player: PlayerId | null): boolean {
    return player !== null && this.ai?.player === player;
  }

  /** Asks the AI what it plays now (runs in a Web Worker). */
  remoteActions(): Promise<Action[]> {
    if (!this.ai) return Promise.resolve([]);
    return think(this.state, this.ai.player, { level: this.ai.level, seed: this.seed });
  }

  onUpdate(): () => void {
    return () => {};
  }

  status(): string | null {
    return null;
  }

  close() {}
}

let current: Session | null = null;

export function startSession(
  ai: AiSeat | null = null,
  seed = Math.floor(Math.random() * 2 ** 31),
): LocalSession {
  const s = new LocalSession(seed, ai);
  setSession(s);
  setPlayerNames(
    ai ? (ai.player === 1 ? ["Bleu (toi)", "Rouge (IA)"] : ["Bleu (IA)", "Rouge (toi)"]) : null,
  );
  return s;
}

export function setSession(s: Session) {
  current?.close();
  current = s;
}

export function session(): Session {
  if (!current) throw new Error("No game in progress");
  return current;
}
