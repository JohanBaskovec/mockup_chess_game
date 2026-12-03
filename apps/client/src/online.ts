import {
  type Action,
  applyActionWithEvents,
  type GameEvent,
  type GameState,
  type PlayerId,
  replay,
} from "@game/engine";
import {
  type ClientMessage,
  PROTOCOL_VERSION,
  type Seat,
  type ServerMessage,
} from "@game/protocol";
import type { Session, SessionUpdate } from "./session";
import { setPlayerNames } from "./theme";

const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000];

/** A random token stored per game, so that reloading the page gives back the same seat. */
function tokenFor(code: string): string {
  const key = `tactical-chess:token:${code}`;
  let token = localStorage.getItem(key);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(key, token);
  }
  return token;
}

/** Creates an online game and returns its code. */
export async function createOnlineGame(): Promise<string> {
  const res = await fetch("/api/games", { method: "POST" });
  if (!res.ok) throw new Error(`Création impossible (${res.status})`);
  const body = (await res.json()) as { code: string };
  return body.code;
}

export async function onlineGameExists(code: string): Promise<boolean> {
  const res = await fetch(`/api/games/${code}`);
  return res.ok;
}

/**
 * An online game: the server (a Durable Object) is the authority. Our own actions are applied
 * locally right away and sent; the opponent's arrive from the server and wait in a queue until
 * the scene plays them with their effects. The server can replace the whole game (`sync`).
 */
export class OnlineSession implements Session {
  readonly online = true;
  state!: GameState;
  seat: PlayerId | null = null;
  connected: [boolean, boolean] = [false, false];
  customizationReady: [boolean, boolean] = [false, false];
  lastError: string | null = null;
  private ws: WebSocket | null = null;
  private closed = false;
  private attempts = 0;
  private queue: Action[] = [];
  private waiter: ((actions: Action[]) => void) | null = null;
  private listeners = new Set<(kind: SessionUpdate) => void>();
  private welcomed: (() => void) | null = null;
  private failed: ((error: Error) => void) | null = null;

  private constructor(readonly code: string) {}

  /** Connects to a game; resolves once the server has sent the game. */
  static connect(code: string): Promise<OnlineSession> {
    const s = new OnlineSession(code);
    return new Promise((resolve, reject) => {
      s.welcomed = () => resolve(s);
      s.failed = reject;
      s.open();
    });
  }

  private open() {
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${protocol}://${location.host}/api/games/${this.code}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.send({ type: "hello", version: PROTOCOL_VERSION, token: tokenFor(this.code) });
    };
    ws.onmessage = (event) => this.receive(JSON.parse(String(event.data)) as ServerMessage);
    ws.onclose = () => {
      if (this.ws !== ws || this.closed) return;
      this.ws = null;
      if (this.failed) {
        this.failed(new Error("Connexion impossible"));
        this.failed = null;
        return;
      }
      const delay = RECONNECT_DELAYS_MS[Math.min(this.attempts, RECONNECT_DELAYS_MS.length - 1)];
      this.attempts++;
      this.emit("status");
      setTimeout(() => {
        if (!this.closed) this.open();
      }, delay);
    };
  }

  private send(message: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private receive(message: ServerMessage) {
    switch (message.type) {
      case "welcome": {
        this.attempts = 0;
        this.seat = message.seat;
        this.connected = message.connected;
        this.customizationReady = message.customizationReady;
        setPlayerNames(
          message.seat === 0
            ? ["Bleu (toi)", "Rouge (adversaire)"]
            : message.seat === 1
              ? ["Bleu (adversaire)", "Rouge (toi)"]
              : null,
        );
        this.replace(message.seed, message.actions);
        this.welcomed?.();
        this.welcomed = null;
        this.failed = null;
        break;
      }
      case "sync":
        this.replace(message.seed, message.actions);
        break;
      case "action": {
        const { action } = message;
        if (action.player === this.seat) return; // Our own action, already applied.
        const waitsForTurn =
          this.state.phase === "play" && action.type !== "resign"
            ? this.state.turn.player === action.player
            : this.state.phase === "draft";
        if (waitsForTurn) {
          this.queue.push(action);
          this.flush();
        } else {
          // Not something a scene waits for (e.g. a resignation): apply it now.
          this.apply(action);
          this.emit("sync");
        }
        break;
      }
      case "presence":
        this.connected = message.connected;
        this.emit("status");
        break;
      case "ready":
        this.customizationReady = message.customizationReady;
        this.emit("status");
        break;
      case "error":
        this.lastError = message.message;
        this.emit("status");
        break;
    }
  }

  /** Replaces the game with the server's version. */
  private replace(seed: number, actions: Action[]) {
    this.state = replay(seed, actions);
    this.queue = [];
    // Whoever waited for remote actions looks at the new state instead.
    this.waiter?.([]);
    this.waiter = null;
    this.emit("sync");
  }

  private flush() {
    if (!this.waiter || this.queue.length === 0) return;
    const actions = this.queue;
    this.queue = [];
    const waiter = this.waiter;
    this.waiter = null;
    waiter(actions);
  }

  private emit(kind: SessionUpdate) {
    for (const listener of [...this.listeners]) listener(kind);
  }

  apply(action: Action): GameEvent[] {
    const { state, events } = applyActionWithEvents(this.state, action);
    this.state = state;
    if (action.player === this.seat) this.send({ type: "action", action });
    return events;
  }

  isRemote(player: PlayerId | null): boolean {
    return player !== null && player !== this.seat;
  }

  remoteActions(): Promise<Action[]> {
    this.waiter?.([]);
    return new Promise((resolve) => {
      this.waiter = resolve;
      this.flush();
    });
  }

  onUpdate(listener: (kind: SessionUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Whether `seat` is a player whose connection is open. */
  isConnected(seat: Seat): boolean {
    return seat !== null && this.connected[seat];
  }

  status(): string | null {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return "Connexion perdue, reconnexion…";
    if (this.seat !== null && !this.connected[this.seat === 0 ? 1 : 0]) {
      return "Adversaire déconnecté : en attente de son retour…";
    }
    return null;
  }

  /** Link to share so that the opponent joins this game. */
  link(): string {
    return `${location.origin}/?game=${this.code}`;
  }

  close() {
    this.closed = true;
    this.waiter?.([]);
    this.waiter = null;
    this.ws?.close();
    this.ws = null;
  }
}
