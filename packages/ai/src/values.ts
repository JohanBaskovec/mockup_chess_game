import type { Ability, Item, UnitClass, Weapon } from "@game/content";
import { getMovementPattern } from "@game/engine";

/**
 * Rough strength of a weapon: best damage, scaled by reach. Straight-line weapons are a bit
 * weaker (fewer angles), spread a bit stronger. Only used to rank choices, not as a rule.
 */
export function weaponPower(weapon: Weapon, rangeBonus = 0): number {
  const a = weapon.attack;
  const best = Math.max(...a.damage.map((d) => d.amount));
  const reach = Math.log2(1 + a.maxRange + rangeBonus);
  const lines = a.targeting === "straight" ? 0.8 : 1;
  return best * reach * lines * (1 + a.spread * 0.3);
}

export function itemValue(item: Item | undefined): number {
  if (!item) return 0;
  switch (item.kind) {
    case "weapon":
      return weaponPower(item);
    case "armor":
      return item.defense * 4;
    case "consumable":
      return item.heal;
  }
}

function abilityValue(ability: Ability): number {
  let value = 0;
  for (const e of ability.effects) {
    switch (e.kind) {
      case "defense":
        value += 4 * e.amount;
        break;
      case "range":
        value += 3 * e.amount;
        break;
      case "extraMoves":
        value += 5 * e.amount;
        break;
      case "obstacleDamage":
        value += 1 * e.amount;
        break;
      case "damageAfterMove":
        value += 2.5 * e.amount;
        break;
      case "allyDamageAura":
        value += 3 * e.amount * e.radius;
        break;
    }
  }
  return ability.kind === "active" ? value * 0.5 : value;
}

/** Number of cells a class reaches in one move on an empty board (radius 3). */
export function mobility(unitClass: UnitClass): number {
  return getMovementPattern(unitClass, 3).length;
}

export function classValue(unitClass: UnitClass): number {
  return unitClass.maxHp * 1.5 + mobility(unitClass) * 0.6 + abilityValue(unitClass.ability);
}
