import {
  type Action,
  applyAction,
  canTakeClass,
  canTakeItem,
  type GameState,
  getClass,
  getLegalActions,
  type PlayerId,
  remainingClassCards,
  remainingItemCards,
  slotOfItem,
} from "@game/engine";
import { classValue, itemValue, mobility, weaponPower } from "./values";

/** Picks the card with the best value, preferring variety (each copy already held counts less). */
export function chooseDraftPick(
  state: GameState,
  player: PlayerId,
  random: () => number,
  noise: number,
): Action {
  const hand = state.draft.hands[player];
  let best: Action | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const action of getLegalActions(state, player)) {
    if (action.type !== "draftPick") continue;
    const held = (action.kind === "class" ? hand.classes : hand.items).filter(
      (id) => id === action.id,
    ).length;
    const base =
      action.kind === "class"
        ? classValue(getClass(state, action.id))
        : itemValue(state.content.items[action.id]) * 1.3;
    const score = base * 0.85 ** held + (random() - 0.5) * 2 * noise;
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }
  if (!best) throw new Error("No draft pick available");
  return best;
}

/**
 * Gives every drafted card to a unit, then confirms. Mobile classes go to the wings and sturdy
 * ones near the leader; each weapon goes to the unit that makes the best use of it.
 */
export function planCustomization(
  state: GameState,
  player: PlayerId,
  random: () => number,
): Action[] {
  const actions: Action[] = [];
  let s = state;
  const apply = (action: Action) => {
    s = applyAction(s, action);
    actions.push(action);
  };
  const { defaultClassId } = s.ruleset.rules;
  const center = (s.width - 1) / 2;
  const defaultMobility = mobility(getClass(s, defaultClassId));

  const classCards = Object.entries(remainingClassCards(s, player))
    .flatMap(([id, n]) => Array.from({ length: Math.max(0, n) }, () => id))
    .sort((a, b) => classValue(getClass(s, b)) - classValue(getClass(s, a)));
  for (const classId of classCards) {
    const wing = mobility(getClass(s, classId)) > defaultMobility;
    const free = s.units.filter(
      (u) => u.owner === player && u.classId === defaultClassId && canTakeClass(s, u),
    );
    let target: (typeof free)[number] | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const u of free) {
      const fromCenter = Math.abs(u.pos.x - center);
      const score = (wing ? fromCenter : -fromCenter) + random() * 2;
      if (score > bestScore) {
        bestScore = score;
        target = u;
      }
    }
    if (target) apply({ type: "assignClass", player, unitId: target.id, classId });
  }

  const itemCards = Object.entries(remainingItemCards(s, player))
    .flatMap(([id, n]) => Array.from({ length: Math.max(0, n) }, () => id))
    .sort((a, b) => itemValue(s.content.items[b]) - itemValue(s.content.items[a]));
  for (const itemId of itemCards) {
    const item = s.content.items[itemId];
    const slot = slotOfItem(s, itemId);
    let target: string | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const u of s.units) {
      if (u.owner !== player || u.items[slot] !== null || !canTakeItem(s, u)) continue;
      const unitClass = getClass(s, u.classId);
      let score = itemValue(item);
      if (item?.kind === "weapon") {
        let rangeBonus = 0;
        let afterMove = 0;
        for (const e of unitClass.ability.effects) {
          if (e.kind === "range") rangeBonus += e.amount;
          if (e.kind === "damageAfterMove") afterMove += e.amount;
        }
        const closeRange = item.attack.maxRange <= 3 ? afterMove : 0;
        score = weaponPower(item, rangeBonus) + closeRange * 2 + unitClass.maxHp * 0.3;
      }
      if (u.isLeader) score *= 0.8;
      score += random() * 0.5;
      if (score > bestScore) {
        bestScore = score;
        target = u.id;
      }
    }
    if (target) apply({ type: "assignItem", player, unitId: target, slot, itemId });
  }

  if (!s.customizationReady[player]) apply({ type: "confirmCustomization", player });
  return actions;
}
