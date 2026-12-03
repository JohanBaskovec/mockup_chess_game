import { otherPlayer, samePos } from "./geometry";
import {
  buildIndex,
  canTakeClass,
  canUseItem,
  currentDrafter,
  enemyLeaderStart,
  getAttackOptions,
  getClass,
  getItem,
  getMoveTargets,
  getUnit,
  remainingCards,
} from "./queries";
import {
  type Action,
  type GameEvent,
  type GameState,
  IllegalActionError,
  type PlayerId,
  type Unit,
  type WinReason,
} from "./types";

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

/** Applies an action and returns the new state. Throws `IllegalActionError` if it is not legal. */
export function applyAction(state: GameState, action: Action): GameState {
  return applyActionWithEvents(state, action).state;
}

/** Like `applyAction`, also returning what happened (for animations and logs). */
export function applyActionWithEvents(state: GameState, action: Action): ActionResult {
  if (state.phase === "ended") throw new IllegalActionError("The game is over");
  const next = cloneState(state);
  const events: GameEvent[] = [];
  switch (action.type) {
    case "draftPick":
      draftPick(next, action, events);
      break;
    case "assignClass":
      assignClass(next, action);
      break;
    case "confirmCustomization":
      confirmCustomization(next, action.player, events);
      break;
    case "move":
      move(next, action, events);
      break;
    case "attack":
      attack(next, action, events);
      break;
    case "useItem":
      useItem(next, action, events);
      break;
    case "endTurn":
      endTurnAction(next, action.player, events);
      break;
    case "resign":
      endGame(next, otherPlayer(action.player), "resignation", events);
      break;
    default: {
      const unknown: never = action;
      throw new IllegalActionError(`Unknown action ${JSON.stringify(unknown)}`);
    }
  }
  return { state: next, events };
}

/** Like `applyAction`, but returns an error message instead of throwing. */
export function tryApplyAction(
  state: GameState,
  action: Action,
): { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: string } {
  try {
    return { ok: true, ...applyActionWithEvents(state, action) };
  } catch (e) {
    if (e instanceof IllegalActionError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Copies the parts of the state that actions mutate. Static data stays shared. */
function cloneState(s: GameState): GameState {
  return {
    ...s,
    units: s.units.map((u) => ({ ...u, pos: { ...u.pos } })),
    obstacles: s.obstacles.map((o) => ({ ...o })),
    groundItems: [...s.groundItems],
    draft: {
      pool: { ...s.draft.pool },
      hands: [[...s.draft.hands[0]], [...s.draft.hands[1]]],
      picksMade: s.draft.picksMade,
    },
    customizationReady: [...s.customizationReady],
    turn: { ...s.turn },
  };
}

function fail(message: string): never {
  throw new IllegalActionError(message);
}

function setPhase(s: GameState, phase: GameState["phase"], events: GameEvent[]) {
  s.phase = phase;
  events.push({ type: "phaseChanged", phase });
}

// --- Draft ---------------------------------------------------------------------------------

function draftPick(s: GameState, a: Extract<Action, { type: "draftPick" }>, events: GameEvent[]) {
  if (s.phase !== "draft") fail("Not in the draft phase");
  if (currentDrafter(s) !== a.player) fail("Not your pick");
  if ((s.draft.pool[a.classId] ?? 0) <= 0) fail(`No "${a.classId}" card left in the pool`);
  s.draft.pool[a.classId] = (s.draft.pool[a.classId] ?? 0) - 1;
  s.draft.hands[a.player].push(a.classId);
  s.draft.picksMade += 1;
  if (currentDrafter(s) === null) setPhase(s, "customization", events);
}

// --- Customization -------------------------------------------------------------------------

function ownUnit(s: GameState, player: PlayerId, unitId: string): Unit {
  const unit = getUnit(s, unitId);
  if (!unit) fail(`Unknown unit "${unitId}"`);
  if (unit.owner !== player) fail("Not your unit");
  return unit;
}

function assignClass(s: GameState, a: Extract<Action, { type: "assignClass" }>) {
  if (s.phase !== "customization") fail("Not in the customization phase");
  const unit = ownUnit(s, a.player, a.unitId);
  if (!canTakeClass(s, unit)) fail("This unit cannot take a class card");
  const classId = a.classId ?? s.ruleset.rules.defaultClassId;
  if (
    a.classId !== null &&
    classId !== unit.classId &&
    (remainingCards(s, a.player)[classId] ?? 0) <= 0
  ) {
    fail(`No "${classId}" card left to assign`);
  }
  unit.classId = classId;
  unit.hp = getClass(s, classId).maxHp;
  s.customizationReady[a.player] = false;
}

function confirmCustomization(s: GameState, player: PlayerId, events: GameEvent[]) {
  if (s.phase !== "customization") fail("Not in the customization phase");
  s.customizationReady[player] = true;
  if (s.customizationReady[0] && s.customizationReady[1]) setPhase(s, "play", events);
}

// --- Play ----------------------------------------------------------------------------------

/** Checks it is `player`'s turn and that `unitId` may act now. */
function actingUnit(s: GameState, player: PlayerId, unitId: string): Unit {
  if (s.phase !== "play") fail("Not in the play phase");
  if (s.turn.player !== player) fail("Not your turn");
  const unit = ownUnit(s, player, unitId);
  if (s.turn.activeUnitId !== null && s.turn.activeUnitId !== unitId) {
    fail("Another unit already acted this turn");
  }
  return unit;
}

function move(s: GameState, a: Extract<Action, { type: "move" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  if (s.turn.activeUnitId !== null) fail("This unit already moved");
  if (!getMoveTargets(s, unit).some((p) => samePos(p, a.to))) fail("Illegal move");

  const from = unit.pos;
  unit.pos = { ...a.to };
  events.push({ type: "moved", unitId: unit.id, from, to: unit.pos });
  pickUp(s, unit, events);
  s.turn.activeUnitId = unit.id;

  if (unit.isLeader && samePos(unit.pos, enemyLeaderStart(s, unit.owner))) {
    endGame(s, unit.owner, "leaderReachedEnemyStart", events);
    return;
  }
  if (
    s.ruleset.rules.autoEndTurn &&
    getAttackOptions(s, unit).length === 0 &&
    !canUseItem(s, unit)
  ) {
    endTurn(s, events);
  }
}

/** Picks up the top item of the unit's cell. A carried item is swapped and left on the cell. */
function pickUp(s: GameState, unit: Unit, events: GameEvent[]) {
  let topIndex = -1;
  for (let i = s.groundItems.length - 1; i >= 0; i--) {
    const g = s.groundItems[i];
    if (g && samePos(g.pos, unit.pos)) {
      topIndex = i;
      break;
    }
  }
  if (topIndex < 0) return;
  const [ground] = s.groundItems.splice(topIndex, 1);
  if (!ground) return;
  const item = getItem(s, ground.itemId);

  if (item.kind === "consumable" && item.consumeOnPickup) {
    events.push({ type: "pickedUp", unitId: unit.id, itemId: item.id, dropped: null });
    heal(s, unit, item.heal, events);
    return;
  }
  const dropped = unit.itemId;
  if (dropped) s.groundItems.push({ id: `i${s.nextId++}`, itemId: dropped, pos: { ...unit.pos } });
  unit.itemId = item.id;
  events.push({ type: "pickedUp", unitId: unit.id, itemId: item.id, dropped });
}

function heal(s: GameState, unit: Unit, amount: number, events: GameEvent[]) {
  const maxHp = getClass(s, unit.classId).maxHp;
  const healed = Math.min(amount, maxHp - unit.hp);
  unit.hp += healed;
  events.push({ type: "healed", unitId: unit.id, amount: healed });
}

function attack(s: GameState, a: Extract<Action, { type: "attack" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  const option = getAttackOptions(s, unit).find((o) => samePos(o.target, a.target));
  if (!option) fail("Illegal attack target");
  events.push({ type: "attacked", unitId: unit.id, target: { ...a.target }, hits: option.hits });

  for (const hit of option.hits) {
    if (hit.kind === "unit") {
      const victim = getUnit(s, hit.id);
      if (!victim) continue;
      victim.hp -= hit.damage;
      if (victim.hp <= 0) {
        s.units = s.units.filter((u) => u.id !== victim.id);
        if (victim.itemId) {
          s.groundItems.push({
            id: `i${s.nextId++}`,
            itemId: victim.itemId,
            pos: { ...victim.pos },
          });
        }
        events.push({ type: "unitKilled", unitId: victim.id, droppedItemId: victim.itemId });
      }
    } else {
      const obstacle = s.obstacles.find((o) => o.id === hit.id);
      if (!obstacle) continue;
      obstacle.hp -= hit.damage;
      if (obstacle.hp <= 0) {
        s.obstacles = s.obstacles.filter((o) => o.id !== obstacle.id);
        events.push({ type: "obstacleDestroyed", obstacleId: obstacle.id });
      }
    }
  }

  const enemy = otherPlayer(unit.owner);
  const enemyLeaderAlive = s.units.some((u) => u.owner === enemy && u.isLeader);
  const ownLeaderAlive = s.units.some((u) => u.owner === unit.owner && u.isLeader);
  if (!enemyLeaderAlive) return endGame(s, unit.owner, "leaderKilled", events);
  // Only possible with friendly fire.
  if (!ownLeaderAlive) return endGame(s, enemy, "leaderKilled", events);
  endTurn(s, events);
}

function useItem(s: GameState, a: Extract<Action, { type: "useItem" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  if (!canUseItem(s, unit) || !unit.itemId) fail("No usable item");
  const item = getItem(s, unit.itemId);
  if (item.kind !== "consumable") fail("No usable item");
  unit.itemId = null;
  heal(s, unit, item.heal, events);
  endTurn(s, events);
}

function endTurnAction(s: GameState, player: PlayerId, events: GameEvent[]) {
  if (s.phase !== "play") fail("Not in the play phase");
  if (s.turn.player !== player) fail("Not your turn");
  if (s.turn.activeUnitId === null && hasAnyPlay(s, player)) {
    fail("You must play a unit before ending your turn");
  }
  endTurn(s, events);
}

/** True when the player can move, attack or use an item with at least one unit. */
export function hasAnyPlay(s: GameState, player: PlayerId): boolean {
  const index = buildIndex(s);
  return s.units.some(
    (u) =>
      u.owner === player &&
      (getMoveTargets(s, u, index).length > 0 ||
        getAttackOptions(s, u, index).length > 0 ||
        canUseItem(s, u)),
  );
}

function endTurn(s: GameState, events: GameEvent[]) {
  events.push({ type: "turnEnded", player: s.turn.player });
  s.turn = { player: otherPlayer(s.turn.player), number: s.turn.number + 1, activeUnitId: null };
  const { maxTurns } = s.ruleset.rules;
  if (maxTurns !== null && s.turn.number > maxTurns) endGame(s, null, "turnLimit", events);
}

function endGame(s: GameState, winner: PlayerId | null, reason: WinReason, events: GameEvent[]) {
  s.winner = winner;
  s.winReason = reason;
  setPhase(s, "ended", events);
  events.push({ type: "gameEnded", winner, reason });
}
