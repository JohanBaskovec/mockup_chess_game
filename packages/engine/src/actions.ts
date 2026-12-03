import { otherPlayer, samePos } from "./geometry";
import {
  actionPointsForTurn,
  buildIndex,
  canAttack,
  canMove,
  canTakeClass,
  canTakeItem,
  canUseAbility,
  canUseItem,
  currentDrafter,
  enemyLeaderStart,
  getAttackOptions,
  getClass,
  getItem,
  getMoveTargets,
  getUnit,
  picksLeft,
  remainingClassCards,
  remainingItemCards,
} from "./queries";
import {
  type Action,
  type GameEvent,
  type GameState,
  IllegalActionError,
  type PlayerId,
  type Unit,
  type UnitActivity,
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
    case "assignItem":
      assignItem(next, action);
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
    case "useAbility":
      useAbility(next, action, events);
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
export function cloneState(s: GameState): GameState {
  const activity: Record<string, UnitActivity> = {};
  for (const [id, a] of Object.entries(s.turn.activity)) activity[id] = { ...a };
  const [h0, h1] = s.draft.hands;
  return {
    ...s,
    units: s.units.map((u) => ({ ...u, pos: { ...u.pos } })),
    obstacles: s.obstacles.map((o) => ({ ...o })),
    groundItems: [...s.groundItems],
    draft: {
      pool: { classes: { ...s.draft.pool.classes }, items: { ...s.draft.pool.items } },
      hands: [
        { classes: [...h0.classes], items: [...h0.items] },
        { classes: [...h1.classes], items: [...h1.items] },
      ],
      picksMade: s.draft.picksMade,
    },
    customizationReady: [...s.customizationReady],
    turn: { ...s.turn, activity },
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
  if (picksLeft(s, a.player, a.kind) <= 0) fail(`No ${a.kind} card left to pick`);
  const pool = a.kind === "class" ? s.draft.pool.classes : s.draft.pool.items;
  if ((pool[a.id] ?? 0) <= 0) fail(`No "${a.id}" card left in the pool`);
  pool[a.id] = (pool[a.id] ?? 0) - 1;
  const hand = s.draft.hands[a.player];
  (a.kind === "class" ? hand.classes : hand.items).push(a.id);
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
    (remainingClassCards(s, a.player)[classId] ?? 0) <= 0
  ) {
    fail(`No "${classId}" card left to assign`);
  }
  unit.classId = classId;
  unit.hp = getClass(s, classId).maxHp;
  s.customizationReady[a.player] = false;
}

function assignItem(s: GameState, a: Extract<Action, { type: "assignItem" }>) {
  if (s.phase !== "customization") fail("Not in the customization phase");
  const unit = ownUnit(s, a.player, a.unitId);
  if (!canTakeItem(s, unit)) fail("This unit cannot take an item card");
  if (
    a.itemId !== null &&
    a.itemId !== unit.itemId &&
    (remainingItemCards(s, a.player)[a.itemId] ?? 0) <= 0
  ) {
    fail(`No "${a.itemId}" card left to assign`);
  }
  unit.itemId = a.itemId;
  s.customizationReady[a.player] = false;
}

function confirmCustomization(s: GameState, player: PlayerId, events: GameEvent[]) {
  if (s.phase !== "customization") fail("Not in the customization phase");
  s.customizationReady[player] = true;
  if (s.customizationReady[0] && s.customizationReady[1]) setPhase(s, "play", events);
}

// --- Play ----------------------------------------------------------------------------------

/** Checks it is `player`'s turn and returns their unit. */
function actingUnit(s: GameState, player: PlayerId, unitId: string): Unit {
  if (s.phase !== "play") fail("Not in the play phase");
  if (s.turn.player !== player) fail("Not your turn");
  return ownUnit(s, player, unitId);
}

/** Records what a unit did and spends action points. */
function spend(s: GameState, unit: Unit, cost: number, change: Partial<UnitActivity>) {
  const current = s.turn.activity[unit.id] ?? { moves: 0, attacked: false, usedAbility: false };
  s.turn.activity[unit.id] = { ...current, ...change };
  s.turn.actionPoints -= cost;
}

function move(s: GameState, a: Extract<Action, { type: "move" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  if (!canMove(s, unit)) fail("This unit cannot move any more this turn");
  if (!getMoveTargets(s, unit).some((p) => samePos(p, a.to))) fail("Illegal move");

  const from = unit.pos;
  unit.pos = { ...a.to };
  events.push({ type: "moved", unitId: unit.id, from, to: unit.pos });
  pickUp(s, unit, events);
  spend(s, unit, 1, { moves: (s.turn.activity[unit.id]?.moves ?? 0) + 1 });

  if (unit.isLeader && samePos(unit.pos, enemyLeaderStart(s, unit.owner))) {
    endGame(s, unit.owner, "leaderReachedEnemyStart", events);
    return;
  }
  afterAction(s, events);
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
  if (!canAttack(s, unit)) fail("This unit cannot attack any more this turn");
  const option = getAttackOptions(s, unit).find((o) => samePos(o.target, a.target));
  if (!option) fail("Illegal attack target");
  spend(s, unit, 1, { attacked: true });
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
  afterAction(s, events);
}

function useItem(s: GameState, a: Extract<Action, { type: "useItem" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  if (!canUseItem(s, unit) || !unit.itemId) fail("No usable item");
  const item = getItem(s, unit.itemId);
  if (item.kind !== "consumable") fail("No usable item");
  unit.itemId = null;
  spend(s, unit, 1, {});
  heal(s, unit, item.heal, events);
  afterAction(s, events);
}

function useAbility(s: GameState, a: Extract<Action, { type: "useAbility" }>, events: GameEvent[]) {
  const unit = actingUnit(s, a.player, a.unitId);
  const ability = getClass(s, unit.classId).ability;
  if (ability.kind !== "active" || !canUseAbility(s, unit)) fail("Cannot use this ability now");
  unit.abilityActive = true;
  spend(s, unit, ability.apCost, { usedAbility: true });
  events.push({ type: "abilityUsed", unitId: unit.id });
  afterAction(s, events);
}

function endTurnAction(s: GameState, player: PlayerId, events: GameEvent[]) {
  if (s.phase !== "play") fail("Not in the play phase");
  if (s.turn.player !== player) fail("Not your turn");
  endTurn(s, events);
}

/** Ends the turn when no point is left, or when nothing is possible and `autoEndTurn` is on. */
function afterAction(s: GameState, events: GameEvent[]) {
  if (s.phase !== "play") return;
  if (s.turn.actionPoints <= 0) return endTurn(s, events);
  if (s.ruleset.rules.autoEndTurn && !hasAnyPlay(s, s.turn.player)) endTurn(s, events);
}

/** True when the player can still do something this turn (move, attack, item or ability). */
export function hasAnyPlay(s: GameState, player: PlayerId): boolean {
  if (s.phase !== "play" || s.turn.player !== player) return false;
  const index = buildIndex(s);
  return s.units.some(
    (u) =>
      u.owner === player &&
      ((canMove(s, u) && getMoveTargets(s, u, index).length > 0) ||
        (canAttack(s, u) && getAttackOptions(s, u, index).length > 0) ||
        canUseItem(s, u) ||
        canUseAbility(s, u)),
  );
}

function endTurn(s: GameState, events: GameEvent[]) {
  events.push({ type: "turnEnded", player: s.turn.player });
  const player = otherPlayer(s.turn.player);
  const number = s.turn.number + 1;
  s.turn = { player, number, actionPoints: actionPointsForTurn(s, number), activity: {} };
  // Active abilities last until the start of their owner's next turn.
  for (const u of s.units) if (u.owner === player) u.abilityActive = false;
  const { maxTurns } = s.ruleset.rules;
  if (maxTurns !== null && s.turn.number > maxTurns) endGame(s, null, "turnLimit", events);
}

function endGame(s: GameState, winner: PlayerId | null, reason: WinReason, events: GameEvent[]) {
  s.winner = winner;
  s.winReason = reason;
  setPhase(s, "ended", events);
  events.push({ type: "gameEnded", winner, reason });
}
