import { applyAction, hasAnyPlay } from "./actions";
import {
  buildIndex,
  canTakeClass,
  canUseItem,
  currentDrafter,
  getAttackOptions,
  getMoveTargets,
  getUnit,
  remainingCards,
} from "./queries";
import { type CreateGameOptions, createGame } from "./setup";
import type { Action, GameState, PlayerId } from "./types";

/** Every legal action for `player` in the current state. */
export function getLegalActions(state: GameState, player: PlayerId): Action[] {
  const actions: Action[] = [];
  switch (state.phase) {
    case "ended":
      return actions;
    case "draft": {
      if (currentDrafter(state) === player) {
        for (const [classId, count] of Object.entries(state.draft.pool)) {
          if (count > 0) actions.push({ type: "draftPick", player, classId });
        }
      }
      break;
    }
    case "customization": {
      const remaining = remainingCards(state, player);
      for (const unit of state.units) {
        if (unit.owner !== player || !canTakeClass(state, unit)) continue;
        for (const [classId, count] of Object.entries(remaining)) {
          if (count > 0 && classId !== unit.classId) {
            actions.push({ type: "assignClass", player, unitId: unit.id, classId });
          }
        }
        if (unit.classId !== state.ruleset.rules.defaultClassId) {
          actions.push({ type: "assignClass", player, unitId: unit.id, classId: null });
        }
      }
      if (!state.customizationReady[player]) actions.push({ type: "confirmCustomization", player });
      break;
    }
    case "play": {
      if (state.turn.player !== player) break;
      const index = buildIndex(state);
      const activeId = state.turn.activeUnitId;
      const units = activeId
        ? [getUnit(state, activeId)].filter((u) => u !== undefined)
        : state.units.filter((u) => u.owner === player);
      for (const unit of units) {
        if (!activeId) {
          for (const to of getMoveTargets(state, unit, index)) {
            actions.push({ type: "move", player, unitId: unit.id, to });
          }
        }
        for (const option of getAttackOptions(state, unit, index)) {
          actions.push({ type: "attack", player, unitId: unit.id, target: option.target });
        }
        if (canUseItem(state, unit)) actions.push({ type: "useItem", player, unitId: unit.id });
      }
      if (activeId || !hasAnyPlay(state, player)) actions.push({ type: "endTurn", player });
      break;
    }
  }
  if (state.phase !== "play" || state.turn.player === player) {
    actions.push({ type: "resign", player });
  }
  return actions;
}

/** Rebuilds a game from its seed and the list of actions played. */
export function replay(
  seed: number,
  actions: Action[],
  options: CreateGameOptions = {},
): GameState {
  let state = createGame(seed, options);
  for (const action of actions) state = applyAction(state, action);
  return state;
}
