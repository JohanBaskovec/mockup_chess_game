import {
  type Effect,
  type Item,
  itemSlot,
  SLOTS,
  type Slot,
  type UnitClass,
  type Weapon,
} from "@game/content";
import {
  cellsBetween,
  distance,
  expandDirections,
  isStraightLine,
  leaderStart,
  otherPlayer,
  perpendicular,
  toBoardOffset,
} from "./geometry";
import type {
  AttackOption,
  CardKind,
  GameState,
  GroundItem,
  Hit,
  Obstacle,
  PlayerId,
  Pos,
  Unit,
  UnitActivity,
} from "./types";

/** Lookup tables of what occupies each cell. Build once per query batch. */
export interface BoardIndex {
  width: number;
  height: number;
  units: (Unit | undefined)[];
  obstacles: (Obstacle | undefined)[];
}

export function buildIndex(state: GameState): BoardIndex {
  const size = state.width * state.height;
  const units: (Unit | undefined)[] = new Array(size);
  const obstacles: (Obstacle | undefined)[] = new Array(size);
  for (const u of state.units) units[u.pos.y * state.width + u.pos.x] = u;
  for (const o of state.obstacles) obstacles[o.pos.y * state.width + o.pos.x] = o;
  return { width: state.width, height: state.height, units, obstacles };
}

export function inBounds(index: BoardIndex, p: Pos): boolean {
  return p.x >= 0 && p.y >= 0 && p.x < index.width && p.y < index.height;
}

export function unitAt(index: BoardIndex, p: Pos): Unit | undefined {
  return inBounds(index, p) ? index.units[p.y * index.width + p.x] : undefined;
}

export function obstacleAt(index: BoardIndex, p: Pos): Obstacle | undefined {
  return inBounds(index, p) ? index.obstacles[p.y * index.width + p.x] : undefined;
}

/** In bounds, with no unit and no obstacle. Items do not block. */
export function isFree(index: BoardIndex, p: Pos): boolean {
  return inBounds(index, p) && !unitAt(index, p) && !obstacleAt(index, p);
}

/** Items on a cell, bottom first (the last one is on top). */
export function itemsAt(state: GameState, p: Pos): GroundItem[] {
  return state.groundItems.filter((g) => g.pos.x === p.x && g.pos.y === p.y);
}

export function getUnit(state: GameState, unitId: string): Unit | undefined {
  return state.units.find((u) => u.id === unitId);
}

export function getLeader(state: GameState, player: PlayerId): Unit | undefined {
  return state.units.find((u) => u.owner === player && u.isLeader);
}

export function getClass(state: GameState, classId: string): UnitClass {
  const c = state.content.classes[classId];
  if (!c) throw new Error(`Unknown class "${classId}"`);
  return c;
}

export function getItem(state: GameState, itemId: string): Item {
  const item = state.content.items[itemId];
  if (!item) throw new Error(`Unknown item "${itemId}"`);
  return item;
}

/** The slot an item goes in. */
export function slotOfItem(state: GameState, itemId: string): Slot {
  return itemSlot(getItem(state, itemId));
}

/** Ids of the items a unit carries, in slot order (weapon, armor, utility). */
export function carriedItems(unit: Unit): string[] {
  const ids: string[] = [];
  for (const slot of SLOTS) {
    const id = unit.items[slot];
    if (id) ids.push(id);
  }
  return ids;
}

/** The weapon a unit attacks with: the one in its weapon slot, or the unarmed attack. */
export function weaponOf(state: GameState, unit: Unit): Weapon {
  if (unit.items.weapon) {
    const item = getItem(state, unit.items.weapon);
    if (item.kind === "weapon") return item;
  }
  const unarmed = getItem(state, state.ruleset.rules.unarmedWeaponId);
  if (unarmed.kind !== "weapon") throw new Error("unarmedWeaponId is not a weapon");
  return unarmed;
}

/** Effects currently granted by the unit's ability (passive, or active and in use). */
export function effectsOf(state: GameState, unit: Unit): Effect[] {
  const ability = getClass(state, unit.classId).ability;
  if (ability.kind === "passive" || unit.abilityActive) return ability.effects;
  return [];
}

/** Sum of the `amount` of the unit's current effects of a kind. */
export function effectAmount(
  state: GameState,
  unit: Unit,
  kind: Exclude<Effect["kind"], "allyDamageAura">,
): number {
  let total = 0;
  for (const e of effectsOf(state, unit)) if (e.kind === kind) total += e.amount;
  return total;
}

/** Armor plus defense granted by abilities. */
export function defenseOf(state: GameState, unit: Unit): number {
  let defense = effectAmount(state, unit, "defense");
  if (unit.items.armor) {
    const item = getItem(state, unit.items.armor);
    if (item.kind === "armor") defense += item.defense;
  }
  return defense;
}

/** Maximum attack range, including ability bonuses (which do not apply to the unarmed attack). */
export function maxRangeOf(state: GameState, unit: Unit): number {
  const weapon = weaponOf(state, unit);
  const bonus =
    weapon.id === state.ruleset.rules.unarmedWeaponId ? 0 : effectAmount(state, unit, "range");
  return weapon.attack.maxRange + bonus;
}

/** Extra damage the unit deals with its next attack, from abilities (its own and allies'). */
export function attackBonusOf(state: GameState, unit: Unit): number {
  let bonus = 0;
  if (activityOf(state, unit).moves > 0) bonus += effectAmount(state, unit, "damageAfterMove");
  for (const ally of state.units) {
    if (ally.owner !== unit.owner || ally.id === unit.id) continue;
    for (const e of effectsOf(state, ally)) {
      if (e.kind === "allyDamageAura" && distance(ally.pos, unit.pos) <= e.radius) {
        bonus += e.amount;
      }
    }
  }
  return bonus;
}

// --- Turn and action points ----------------------------------------------------------------

const IDLE: UnitActivity = { moves: 0, attacked: false, usedAbility: false };

/** What the unit has done during the current turn (nothing if it is not its owner's turn). */
export function activityOf(state: GameState, unit: Unit): UnitActivity {
  if (state.turn.player !== unit.owner) return IDLE;
  return state.turn.activity[unit.id] ?? IDLE;
}

/** Moves allowed per turn for this unit. */
export function movesAllowed(state: GameState, unit: Unit): number {
  return 1 + effectAmount(state, unit, "extraMoves");
}

/** Action points at the start of a turn. */
export function actionPointsForTurn(state: GameState, turnNumber: number): number {
  const { rules } = state.ruleset;
  return turnNumber === 1 ? rules.firstTurnActionPoints : rules.actionPointsPerTurn;
}

/** True when it is the unit's owner's turn, in the play phase, with at least `cost` points. */
function canSpend(state: GameState, unit: Unit, cost: number): boolean {
  return (
    state.phase === "play" && state.turn.player === unit.owner && state.turn.actionPoints >= cost
  );
}

/**
 * Whether the unit may move now (ignoring where to). A unit moves up to `movesAllowed` times
 * per turn, and not after attacking or using its ability.
 */
export function canMove(state: GameState, unit: Unit): boolean {
  const a = activityOf(state, unit);
  return (
    canSpend(state, unit, 1) && !a.attacked && !a.usedAbility && a.moves < movesAllowed(state, unit)
  );
}

/** Whether the unit may attack now (ignoring targets): once per turn, not after its ability. */
export function canAttack(state: GameState, unit: Unit): boolean {
  const a = activityOf(state, unit);
  return canSpend(state, unit, 1) && !a.attacked && !a.usedAbility;
}

/** Whether the unit may use its active ability now. */
export function canUseAbility(state: GameState, unit: Unit): boolean {
  const ability = getClass(state, unit.classId).ability;
  if (ability.kind !== "active") return false;
  const a = activityOf(state, unit);
  return canSpend(state, unit, ability.apCost) && !a.attacked && !a.usedAbility;
}

/** Cells the unit can move to, according to its class. */
export function getMoveTargets(state: GameState, unit: Unit, index = buildIndex(state)): Pos[] {
  const unitClass = getClass(state, unit.classId);
  const seen = new Set<number>();
  const targets: Pos[] = [];
  const add = (p: Pos) => {
    const k = p.y * state.width + p.x;
    if (!seen.has(k)) {
      seen.add(k);
      targets.push(p);
    }
  };
  for (const rule of unitClass.movement) {
    if (rule.kind === "slide") {
      for (const dir of expandDirections(rule.directions)) {
        const [dx, dy] = toBoardOffset(dir, unit.owner);
        for (let step = 1; step <= rule.maxDistance; step++) {
          const p = { x: unit.pos.x + dx * step, y: unit.pos.y + dy * step };
          if (!isFree(index, p)) break;
          add(p);
        }
      }
    } else {
      for (const offset of rule.offsets) {
        const [dx, dy] = toBoardOffset(offset, unit.owner);
        const p = { x: unit.pos.x + dx, y: unit.pos.y + dy };
        if (isFree(index, p)) add(p);
      }
    }
  }
  return targets;
}

/** Base damage at a distance. Beyond the last step (range bonuses), the last amount applies. */
export function damageAtDistance(weapon: Weapon, dist: number): number {
  const steps = weapon.attack.damage;
  for (const step of steps) {
    if (dist <= step.maxDistance) return step.amount;
  }
  return steps[steps.length - 1]?.amount ?? 0;
}

export function hasLineOfSight(
  state: GameState,
  from: Pos,
  to: Pos,
  index = buildIndex(state),
): boolean {
  const unitsBlock = state.ruleset.rules.unitsBlockLineOfSight;
  for (const c of cellsBetween(from, to)) {
    if (obstacleAt(index, c)) return false;
    if (unitsBlock && unitAt(index, c)) return false;
  }
  return true;
}

/** Damage a unit takes from a raw amount, after armor. */
export function damageToUnit(state: GameState, unit: Unit, raw: number): number {
  if (raw <= 0) return 0;
  return Math.max(state.ruleset.rules.minDamage, raw - defenseOf(state, unit));
}

/**
 * Everything the unit can attack from where it stands, with a preview of the hits.
 * A target is an enemy unit or an obstacle in range and in line of sight.
 */
export function getAttackOptions(
  state: GameState,
  unit: Unit,
  index = buildIndex(state),
): AttackOption[] {
  const weapon = weaponOf(state, unit);
  const { attack } = weapon;
  const maxRange = maxRangeOf(state, unit);
  const bonus = attackBonusOf(state, unit);
  const options: AttackOption[] = [];

  const candidates: Pos[] = [];
  for (const u of state.units) if (u.owner !== unit.owner) candidates.push(u.pos);
  for (const o of state.obstacles) candidates.push(o.pos);

  for (const target of candidates) {
    const dist = distance(unit.pos, target);
    if (dist < attack.minRange || dist > maxRange) continue;
    if (attack.targeting === "straight" && !isStraightLine(unit.pos, target)) continue;
    if (!hasLineOfSight(state, unit.pos, target, index)) continue;
    const base = damageAtDistance(weapon, dist);
    const raw = base > 0 ? base + bonus : 0;
    const hits = computeHits(state, unit, target, raw, index);
    if (hits.length > 0) options.push({ target, hits });
  }
  return options;
}

function computeHits(
  state: GameState,
  attacker: Unit,
  target: Pos,
  raw: number,
  index: BoardIndex,
): Hit[] {
  const { spread } = weaponOf(state, attacker).attack;
  const cells: Pos[] = [target];
  if (spread > 0) {
    const [px, py] = perpendicular(attacker.pos, target);
    for (let k = 1; k <= spread; k++) {
      cells.push({ x: target.x + px * k, y: target.y + py * k });
      cells.push({ x: target.x - px * k, y: target.y - py * k });
    }
  }
  const obstacleBonus = raw > 0 ? effectAmount(state, attacker, "obstacleDamage") : 0;
  const hits: Hit[] = [];
  for (const c of cells) {
    const u = unitAt(index, c);
    if (u) {
      if (u.owner === attacker.owner && !state.ruleset.rules.friendlyFire) continue;
      if (u.id === attacker.id) continue;
      hits.push({ kind: "unit", id: u.id, pos: c, damage: damageToUnit(state, u, raw) });
      continue;
    }
    const o = obstacleAt(index, c);
    if (o) hits.push({ kind: "obstacle", id: o.id, pos: c, damage: raw + obstacleBonus });
  }
  return hits;
}

/** True when the unit's utility slot holds a consumable it can use now (its owner's turn, 1 point). */
export function canUseItem(state: GameState, unit: Unit): boolean {
  if (!unit.items.utility || !canSpend(state, unit, 1)) return false;
  const item = getItem(state, unit.items.utility);
  return item.kind === "consumable" && unit.hp < getClass(state, unit.classId).maxHp;
}

/** The player who must pick next during the draft, or null when the draft is over. */
export function currentDrafter(state: GameState): PlayerId | null {
  if (state.phase !== "draft") return null;
  const k = state.draft.picksMade;
  if (k >= picksPerPlayer(state) * 2) return null;
  if (state.ruleset.draft.pickOrder === "alternate") return (k % 2) as PlayerId;
  const round = Math.floor(k / 2);
  const first = (k % 2) as PlayerId;
  return round % 2 === 0 ? first : otherPlayer(first);
}

/**
 * The player expected to act, or null when both may act (customization) or the game is over.
 */
export function playerToAct(state: GameState): PlayerId | null {
  switch (state.phase) {
    case "draft":
      return currentDrafter(state);
    case "customization":
    case "ended":
      return null;
    case "play":
      return state.turn.player;
  }
}

/** Total cards each player picks during the draft. */
export function picksPerPlayer(state: GameState): number {
  const { draft } = state.ruleset;
  return draft.classCardsPerPlayer + draft.itemCardsPerPlayer;
}

/** Cards of a kind the player may still pick. */
export function picksLeft(state: GameState, player: PlayerId, kind: CardKind): number {
  const { draft } = state.ruleset;
  const hand = state.draft.hands[player];
  return kind === "class"
    ? draft.classCardsPerPlayer - hand.classes.length
    : draft.itemCardsPerPlayer - hand.items.length;
}

function countIds(ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** Drafted class cards not yet given to a troop. */
export function remainingClassCards(state: GameState, player: PlayerId): Record<string, number> {
  const remaining = countIds(state.draft.hands[player].classes);
  for (const u of state.units) {
    const count = remaining[u.classId];
    if (u.owner === player && count !== undefined) remaining[u.classId] = count - 1;
  }
  return remaining;
}

/** Drafted item cards not yet given to a unit. */
export function remainingItemCards(state: GameState, player: PlayerId): Record<string, number> {
  const remaining = countIds(state.draft.hands[player].items);
  for (const u of state.units) {
    if (u.owner !== player) continue;
    for (const id of carriedItems(u)) {
      const count = remaining[id];
      if (count !== undefined) remaining[id] = count - 1;
    }
  }
  return remaining;
}

export function canTakeClass(state: GameState, unit: Unit): boolean {
  return !unit.isLeader || state.ruleset.rules.leaderCanTakeClass;
}

export function canTakeItem(state: GameState, unit: Unit): boolean {
  return !unit.isLeader || state.ruleset.rules.leaderCanTakeItem;
}

export function enemyLeaderStart(state: GameState, player: PlayerId): Pos {
  return leaderStart(otherPlayer(player), state.width, state.height);
}
