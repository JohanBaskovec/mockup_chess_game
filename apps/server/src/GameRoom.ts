import { DurableObject } from "cloudflare:workers";
import {
  PROTOCOL_VERSION,
  parseClientMessage,
  type Seat,
  type ServerMessage,
} from "@game/protocol";
import type { Env } from "./index";
import { isPlayer, type Outgoing, Room, type RoomData } from "./room";

/** Rooms with no activity for this long are deleted. */
const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface Attachment {
  seat: Seat;
}

/**
 * One game. Players connect with a WebSocket (hibernation API: an idle game costs nothing).
 * Every action goes through the engine (`Room.handleAction`): the server is the authority.
 */
export class GameRoom extends DurableObject<Env> {
  private room: Room | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get<RoomData>("room");
      if (!data) return;
      try {
        this.room = new Room(data);
      } catch (e) {
        // Saved with rules or actions this version no longer accepts: the game is gone.
        console.warn(`Dropping room ${data.code}: ${String(e)}`);
        await ctx.storage.deleteAll();
      }
    });
  }

  /** Initializes a new room. Returns false if this code is already taken. */
  async create(code: string, seed: number): Promise<boolean> {
    if (this.room) return false;
    this.room = Room.create(code, seed);
    await this.save();
    return true;
  }

  async exists(): Promise<boolean> {
    return this.room !== null;
  }

  override async fetch(request: Request): Promise<Response> {
    if (!this.room) return new Response("Partie introuvable", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket attendu", { status: 426 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    // No seat until the client says hello with its token.
    server.serializeAttachment({ seat: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const room = this.room;
    if (!room || typeof raw !== "string") return;
    const message = parseClientMessage(raw);
    if (!message) {
      send(ws, { type: "error", message: "Message invalide" });
      return;
    }
    if (message.type === "hello") {
      if (message.version !== PROTOCOL_VERSION) {
        send(ws, { type: "error", message: "Version du jeu différente : recharge la page." });
        ws.close(4000, "version");
        return;
      }
      const seat = room.join(message.token);
      ws.serializeAttachment({ seat } satisfies Attachment);
      await this.save();
      send(ws, room.welcome(seat, this.connected()));
      this.broadcast({ type: "presence", connected: this.connected() });
      return;
    }
    const { seat } = ws.deserializeAttachment() as Attachment;
    const out = room.handleAction(seat, message.action);
    if (room.data.actions.length > 0) await this.save();
    this.dispatch(out);
  }

  override async webSocketClose(ws: WebSocket) {
    this.broadcast({ type: "presence", connected: this.connected(ws) });
  }

  override async webSocketError(ws: WebSocket) {
    this.broadcast({ type: "presence", connected: this.connected(ws) });
  }

  override async alarm() {
    // Inactive for too long: free the storage.
    for (const ws of this.ctx.getWebSockets()) ws.close(4001, "expired");
    await this.ctx.storage.deleteAll();
    this.room = null;
  }

  private async save() {
    if (!this.room) return;
    await this.ctx.storage.put("room", this.room.data);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  /** Which seats have an open connection (ignoring `closing`). */
  private connected(closing?: WebSocket): [boolean, boolean] {
    const result: [boolean, boolean] = [false, false];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing || ws.readyState !== WebSocket.OPEN) continue;
      const { seat } = ws.deserializeAttachment() as Attachment;
      if (isPlayer(seat)) result[seat] = true;
    }
    return result;
  }

  private broadcast(message: ServerMessage) {
    for (const ws of this.ctx.getWebSockets()) send(ws, message);
  }

  private dispatch(out: Outgoing[]) {
    const sockets = this.ctx.getWebSockets();
    for (const { to, message } of out) {
      for (const ws of sockets) {
        if (to === "all" || (ws.deserializeAttachment() as Attachment).seat === to) {
          send(ws, message);
        }
      }
    }
  }
}

function send(ws: WebSocket, message: ServerMessage) {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The socket is closing: the client will resync when it reconnects.
  }
}
