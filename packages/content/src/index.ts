import { z } from "zod";
import classesJson from "../data/classes.json";
import itemsJson from "../data/items.json";
import obstaclesJson from "../data/obstacles.json";
import rulesetJson from "../data/ruleset.json";
import {
  type Item,
  ItemSchema,
  type ObstacleType,
  ObstacleTypeSchema,
  type Ruleset,
  RulesetSchema,
  type UnitClass,
  UnitClassSchema,
} from "./schemas";

export * from "./schemas";

/** All static game data, indexed by id. */
export interface Content {
  classes: Readonly<Record<string, UnitClass>>;
  items: Readonly<Record<string, Item>>;
  obstacles: Readonly<Record<string, ObstacleType>>;
}

export interface RawContent {
  classes: unknown;
  items: unknown;
  obstacles: unknown;
}

function indexById<T extends { id: string }>(list: T[], kind: string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const entry of list) {
    if (out[entry.id]) throw new Error(`Duplicate ${kind} id "${entry.id}"`);
    out[entry.id] = entry;
  }
  return out;
}

/** Parses and validates raw JSON content. Throws on invalid data. */
export function parseContent(raw: RawContent): Content {
  return {
    classes: indexById(z.array(UnitClassSchema).parse(raw.classes), "class"),
    items: indexById(z.array(ItemSchema).parse(raw.items), "item"),
    obstacles: indexById(z.array(ObstacleTypeSchema).parse(raw.obstacles), "obstacle"),
  };
}

/**
 * Parses a ruleset and checks that every id it references exists in `content`.
 * Throws on invalid data.
 */
export function parseRuleset(raw: unknown, content: Content): Ruleset {
  const ruleset = RulesetSchema.parse(raw);
  const errors: string[] = [];
  const { rules, draft, board } = ruleset;

  if (!content.classes[rules.defaultClassId])
    errors.push(`unknown defaultClassId "${rules.defaultClassId}"`);
  if (!content.classes[rules.leaderClassId])
    errors.push(`unknown leaderClassId "${rules.leaderClassId}"`);
  if (content.items[rules.unarmedWeaponId]?.kind !== "weapon") {
    errors.push(`unarmedWeaponId "${rules.unarmedWeaponId}" is not a weapon`);
  }
  const classSlots = board.width - (rules.leaderCanTakeClass ? 0 : 1);
  const itemSlots = board.width - (rules.leaderCanTakeItem ? 0 : 1);
  let classPool = 0;
  for (const [classId, count] of Object.entries(draft.pool.classes)) {
    if (!content.classes[classId]) errors.push(`unknown class "${classId}" in draft pool`);
    if (classId === rules.defaultClassId || classId === rules.leaderClassId) {
      errors.push(`class "${classId}" cannot be in the draft pool`);
    }
    classPool += count;
  }
  let itemPool = 0;
  for (const [itemId, count] of Object.entries(draft.pool.items)) {
    const item = content.items[itemId];
    if (!item) errors.push(`unknown item "${itemId}" in draft pool`);
    else if (item.kind === "consumable") errors.push(`consumable "${itemId}" cannot be drafted`);
    if (itemId === rules.unarmedWeaponId) errors.push(`"${itemId}" cannot be drafted`);
    itemPool += count;
  }
  if (classPool < draft.classCardsPerPlayer * 2) {
    errors.push(
      `draft pool has ${classPool} class cards, needs at least ${draft.classCardsPerPlayer * 2}`,
    );
  }
  if (itemPool < draft.itemCardsPerPlayer * 2) {
    errors.push(
      `draft pool has ${itemPool} item cards, needs at least ${draft.itemCardsPerPlayer * 2}`,
    );
  }
  if (draft.classCardsPerPlayer > classSlots) {
    errors.push(
      `classCardsPerPlayer (${draft.classCardsPerPlayer}) exceeds units that can take one (${classSlots})`,
    );
  }
  if (draft.itemCardsPerPlayer > itemSlots) {
    errors.push(
      `itemCardsPerPlayer (${draft.itemCardsPerPlayer}) exceeds units that can take one (${itemSlots})`,
    );
  }
  if (rules.firstTurnActionPoints > rules.actionPointsPerTurn) {
    errors.push("firstTurnActionPoints cannot exceed actionPointsPerTurn");
  }
  for (const { typeId } of board.obstacles) {
    if (!content.obstacles[typeId]) errors.push(`unknown obstacle type "${typeId}"`);
  }
  for (const { itemId } of board.items) {
    if (!content.items[itemId]) errors.push(`unknown item "${itemId}"`);
  }
  if (errors.length > 0) throw new Error(`Invalid ruleset:\n- ${errors.join("\n- ")}`);
  return ruleset;
}

/** The game data shipped in `data/`. */
export const defaultContent: Content = parseContent({
  classes: classesJson,
  items: itemsJson,
  obstacles: obstaclesJson,
});

/** The default ruleset shipped in `data/ruleset.json`. */
export const defaultRuleset: Ruleset = parseRuleset(rulesetJson, defaultContent);
