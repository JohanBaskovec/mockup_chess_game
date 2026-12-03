import {
  type Action,
  applyAction,
  type GameState,
  IllegalActionError,
  type PlayerId,
  replay,
} from "@game/engine";
import { PROTOCOL_VERSION, type Seat, type ServerMessage } from "@game/protocol";

/** What a game room stores: enough to rebuild the game exactly. */
export interface RoomData {
  code: string;
  seed: number;
  actions: Action[];
  /** Secret token of the player in each seat (null = seat still free). */
  tokens: [string | null, string | null];
}

/** A message to send, to one seat (`to`), or to every connection (`to: "all"`). */
export interface Outgoing {
  to: Seat | "all";
  message: ServerMessage;
}

const CUSTOMIZATION_ACTIONS = new Set<Action["type"]>([
  "assignClass",
  "assignItem",
  "confirmCustomization",
]);

/**
 * The rules of a game room, independent of Cloudflare: who sits where, which actions are
 * accepted (by the engine), and what each connection is told. The Durable Object only stores
 * `data` and moves messages around.
 */
export class Room {
  state: GameState;

  constructor(readonly data: RoomData) {
    this.state = replay(data.seed, data.actions);
  }

  static create(code: string, seed: number): Room {
    return new Room({ code, seed, actions: [], tokens: [null, null] });
  }

  /** The seat of `token`, taking a free seat for a new player. Spectator (null) when full. */
  join(token: string): Seat {
    const known = this.data.tokens.indexOf(token);
    if (known === 0 || known === 1) return known;
    const free = this.data.tokens.indexOf(null);
    if (free === 0 || free === 1) {
      this.data.tokens[free] = token;
      return free;
    }
    return null;
  }

  /**
   * Actions a seat may see. While both players place their cards, the placements of the
   * opponent stay hidden (each player customizes without seeing the other).
   */
  visibleActions(seat: Seat): Action[] {
    if (this.state.phase !== "customization") return this.data.actions;
    return this.data.actions.filter((a) => !CUSTOMIZATION_ACTIONS.has(a.type) || a.player === seat);
  }

  welcome(seat: Seat, connected: [boolean, boolean]): ServerMessage {
    return {
      type: "welcome",
      version: PROTOCOL_VERSION,
      code: this.data.code,
      seat,
      seed: this.data.seed,
      actions: this.visibleActions(seat),
      connected,
      customizationReady: [...this.state.customizationReady],
    };
  }

  /** Plays an action sent by `seat`. Returns the messages to send. */
  handleAction(seat: Seat, action: Action): Outgoing[] {
    if (seat === null || action.player !== seat) {
      return this.reject(seat, "Tu ne peux jouer que pour ton camp.");
    }
    let next: GameState;
    try {
      next = applyAction(this.state, action);
    } catch (e) {
      if (e instanceof IllegalActionError) return this.reject(seat, e.message);
      throw e;
    }
    const before = this.state;
    this.state = next;
    this.data.actions.push(action);

    if (before.phase === "customization" && next.phase !== "customization") {
      // Both players are ready: everyone gets the full game, placements included.
      return [{ to: "all", message: this.sync() }];
    }
    if (CUSTOMIZATION_ACTIONS.has(action.type)) {
      return [
        { to: seat, message: { type: "action", action } },
        {
          to: "all",
          message: { type: "ready", customizationReady: [...next.customizationReady] },
        },
      ];
    }
    return [{ to: "all", message: { type: "action", action } }];
  }

  private sync(actions = this.data.actions): ServerMessage {
    return { type: "sync", seed: this.data.seed, actions };
  }

  private reject(seat: Seat, message: string): Outgoing[] {
    // The client applied the action optimistically: send it the real game back.
    return [
      { to: seat, message: { type: "error", message } },
      { to: seat, message: this.sync(this.visibleActions(seat)) },
    ];
  }
}

export function isPlayer(seat: Seat): seat is PlayerId {
  return seat === 0 || seat === 1;
}
