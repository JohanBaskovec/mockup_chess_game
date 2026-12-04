import { SLOTS } from "@game/content";
import { applyAction } from "./actions";
import {
  buildIndex,
  canAttack,
  canMove,
  canTakeClass,
  canTakeItem,
  canUseAbility,
  canUseItem,
  currentDrafter,
  getAttackOptions,
  getMoveTargets,
  picksLeft,
  remainingClassCards,
  remainingItemCards,
  slotOfItem,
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
        if (picksLeft(state, player, "class") > 0) {
          for (const [id, count] of Object.entries(state.draft.pool.classes)) {
            if (count > 0) actions.push({ type: "draftPick", player, kind: "class", id });
          }
        }
        if (picksLeft(state, player, "item") > 0) {
          for (const [id, count] of Object.entries(state.draft.pool.items)) {
            if (count > 0) actions.push({ type: "draftPick", player, kind: "item", id });
          }
        }
      }
      break;
    }
    case "customization": {
      const classes = remainingClassCards(state, player);
      const items = remainingItemCards(state, player);
      for (const unit of state.units) {
        if (unit.owner !== player) continue;
        if (canTakeClass(state, unit)) {
          for (const [classId, count] of Object.entries(classes)) {
            if (count > 0 && classId !== unit.classId) {
              actions.push({ type: "assignClass", player, unitId: unit.id, classId });
            }
          }
          if (unit.classId !== state.ruleset.rules.defaultClassId) {
            actions.push({ type: "assignClass", player, unitId: unit.id, classId: null });
          }
        }
        if (canTakeItem(state, unit)) {
          for (const [itemId, count] of Object.entries(items)) {
            const slot = slotOfItem(state, itemId);
            if (count > 0 && itemId !== unit.items[slot]) {
              actions.push({ type: "assignItem", player, unitId: unit.id, slot, itemId });
            }
          }
          for (const slot of SLOTS) {
            if (unit.items[slot] !== null) {
              actions.push({ type: "assignItem", player, unitId: unit.id, slot, itemId: null });
            }
          }
        }
      }
      if (!state.customizationReady[player]) actions.push({ type: "confirmCustomization", player });
      break;
    }
    case "play": {
      if (state.turn.player !== player) break;
      const index = buildIndex(state);
      for (const unit of state.units) {
        if (unit.owner !== player) continue;
        if (canMove(state, unit)) {
          for (const to of getMoveTargets(state, unit, index)) {
            actions.push({ type: "move", player, unitId: unit.id, to });
          }
        }
        if (canAttack(state, unit)) {
          for (const option of getAttackOptions(state, unit, index)) {
            actions.push({ type: "attack", player, unitId: unit.id, target: option.target });
          }
        }
        if (canUseItem(state, unit)) actions.push({ type: "useItem", player, unitId: unit.id });
        if (canUseAbility(state, unit)) {
          actions.push({ type: "useAbility", player, unitId: unit.id });
        }
      }
      actions.push({ type: "endTurn", player });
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
