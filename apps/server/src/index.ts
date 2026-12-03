import { CODE_ALPHABET, CODE_LENGTH, isGameCode } from "@game/protocol";
import type { GameRoom } from "./GameRoom";

export { GameRoom } from "./GameRoom";

export interface Env {
  ASSETS: Fetcher;
  ENVIRONMENT: string;
  GAME_ROOM: DurableObjectNamespace<GameRoom>;
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

function room(env: Env, code: string) {
  return env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
}

/**
 * Serves the game. Static files (the Phaser client) are served by Cloudflare before reaching
 * this code; only /api/* requests run here.
 *
 * - `POST /api/games`: creates an online game, returns `{ code }`.
 * - `GET /api/games/:code`: 200 if the game exists, 404 otherwise.
 * - `GET /api/games/:code/ws`: WebSocket to the game (see `@game/protocol`).
 */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/api/health") {
      return Response.json({ ok: true, environment: env.ENVIRONMENT });
    }
    if (path === "/api/games" && request.method === "POST") {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = randomCode();
        if (await room(env, code).create(code, seed | 0)) return Response.json({ code });
      }
      return Response.json({ error: "Impossible de créer la partie" }, { status: 503 });
    }
    const match = /^\/api\/games\/([A-Z0-9]+)(\/ws)?$/.exec(path);
    if (match?.[1] && isGameCode(match[1])) {
      const stub = room(env, match[1]);
      if (match[2]) return stub.fetch(request);
      return (await stub.exists())
        ? Response.json({ code: match[1] })
        : Response.json({ error: "Partie introuvable" }, { status: 404 });
    }
    if (path.startsWith("/api/")) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
