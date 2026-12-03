import type { Action, GameState, PlayerId } from "@game/engine";
import { seededRandom } from "./random";
import { planTurn, type SearchSettings } from "./search";
import { chooseDraftPick, planCustomization } from "./setup";

export { evaluate, unitWorth, WIN } from "./evaluate";
export { seededRandom } from "./random";
export { planTurn, type SearchSettings, searchTurn, type TurnLine } from "./search";
export { chooseDraftPick, planCustomization } from "./setup";
export { classValue, itemValue, weaponPower } from "./values";

export type AiLevel = "easy" | "normal" | "hard";

export const AI_LEVELS: Record<AiLevel, SearchSettings & { draftNoise: number }> = {
  easy: { width: 3, replyCandidates: 0, replyWidth: 0, noise: 30, draftNoise: 6 },
  normal: { width: 8, replyCandidates: 6, replyWidth: 3, noise: 2, draftNoise: 2 },
  hard: { width: 14, replyCandidates: 10, replyWidth: 5, noise: 0, draftNoise: 0.5 },
};

export interface AiOptions {
  level?: AiLevel;
  /** Seed of the AI's own random choices (tie-breaks, noise). */
  seed?: number;
}

/**
 * The actions the AI plays now for `player`, in order: one draft pick, the whole customization,
 * or a whole turn (ending with `endTurn` when needed). Empty when it has nothing to do.
 * Pure: the same state and options give the same answer.
 */
export function chooseActions(
  state: GameState,
  player: PlayerId,
  options: AiOptions = {},
): Action[] {
  const level = AI_LEVELS[options.level ?? "normal"];
  const random = seededRandom(
    (options.seed ?? 0) ^ (state.rng + state.turn.number * 7919 + state.draft.picksMade * 31),
  );
  switch (state.phase) {
    case "draft":
      return [chooseDraftPick(state, player, random, level.draftNoise)];
    case "customization":
      return state.customizationReady[player] ? [] : planCustomization(state, player, random);
    case "play":
      return state.turn.player === player ? planTurn(state, player, level, random) : [];
    case "ended":
      return [];
  }
}
