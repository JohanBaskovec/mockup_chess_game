export interface Env {
  ASSETS: Fetcher;
  ENVIRONMENT: string;
}

/**
 * Serves the game. Static files (the Phaser client) are served by Cloudflare before reaching
 * this code; only /api/* requests run here. The multiplayer Durable Objects will live here too.
 */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, environment: env.ENVIRONMENT });
    }
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
