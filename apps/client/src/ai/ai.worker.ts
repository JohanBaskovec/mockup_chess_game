import { type AiOptions, chooseActions } from "@game/ai";
import type { Action, GameState, PlayerId } from "@game/engine";

export interface AiRequest {
  id: number;
  state: GameState;
  player: PlayerId;
  options: AiOptions;
}

export interface AiResponse {
  id: number;
  actions: Action[];
}

/** Runs the AI off the main thread so that animations stay smooth while it thinks. */
self.onmessage = (event: MessageEvent<AiRequest>) => {
  const { id, state, player, options } = event.data;
  const response: AiResponse = { id, actions: chooseActions(state, player, options) };
  self.postMessage(response);
};
