import type { AiOptions } from "@game/ai";
import type { Action, GameState, PlayerId } from "@game/engine";
import type { AiRequest, AiResponse } from "./ai.worker";

/** Minimum time the AI appears to think, so its moves are easy to follow. */
const MIN_THINK_MS = 450;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (actions: Action[]) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./ai.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<AiResponse>) => {
      pending.get(event.data.id)?.(event.data.actions);
      pending.delete(event.data.id);
    };
  }
  return worker;
}

/** Asks the AI (in a Web Worker) what `player` plays now. */
export function think(state: GameState, player: PlayerId, options: AiOptions): Promise<Action[]> {
  const id = nextId++;
  const request: AiRequest = { id, state, player, options };
  const started = performance.now();
  return new Promise((resolve) => {
    pending.set(id, (actions) => {
      const left = MIN_THINK_MS - (performance.now() - started);
      setTimeout(() => resolve(actions), Math.max(0, left));
    });
    getWorker().postMessage(request);
  });
}
