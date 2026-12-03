import type { Item, MovementRule, UnitClass } from "@game/content";

const DIRECTION_NAMES: Record<string, string> = {
  orthogonal: "en ligne droite",
  diagonal: "en diagonale",
  all: "dans toutes les directions",
};

function describeRule(rule: MovementRule): string {
  if (rule.kind === "jump") return `saut (${rule.offsets.length} cases possibles)`;
  const dirs =
    typeof rule.directions === "string"
      ? DIRECTION_NAMES[rule.directions]
      : rule.directions.length === 1 &&
          rule.directions[0]?.[0] === 0 &&
          rule.directions[0]?.[1] === 1
        ? "vers l'avant"
        : "directions spéciales";
  return `${rule.maxDistance} case${rule.maxDistance > 1 ? "s" : ""} ${dirs}`;
}

export function describeMovement(unitClass: UnitClass): string {
  return unitClass.movement.map(describeRule).join(" ou ");
}

export function describeItem(item: Item): string {
  switch (item.kind) {
    case "weapon": {
      const a = item.attack;
      const range = a.minRange === a.maxRange ? `${a.maxRange}` : `${a.minRange}–${a.maxRange}`;
      const dmg = a.damage.map((d) => d.amount).join("/");
      const parts = [`portée ${range}`, `dégâts ${dmg}`];
      if (a.targeting === "straight") parts.push("ligne droite");
      if (a.spread > 0) parts.push(`dispersion ${a.spread}`);
      return parts.join(" · ");
    }
    case "armor":
      return `défense +${item.defense}`;
    case "consumable":
      return `soin +${item.heal}`;
  }
}
