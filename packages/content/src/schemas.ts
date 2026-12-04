import { z } from "zod";

/** A 2D offset `[dx, dy]` in the player's frame: positive `dy` points towards the opponent. */
export const VecSchema = z.tuple([z.number().int(), z.number().int()]);

const IdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/, "ids are lowercase kebab-case");
const ShortNameSchema = z.string().min(1).max(3);

/** Named direction sets, or an explicit list of unit vectors (player frame). */
export const DirectionsSchema = z.union([
  z.enum(["orthogonal", "diagonal", "all"]),
  z.array(VecSchema).min(1),
]);

export const MovementRuleSchema = z.discriminatedUnion("kind", [
  /** Moves in a straight line, up to `maxDistance` cells, stopped by units and obstacles. */
  z.object({
    kind: z.literal("slide"),
    directions: DirectionsSchema,
    maxDistance: z.number().int().min(1),
  }),
  /** Lands on one of `offsets`, ignoring anything in between (like a chess knight). */
  z.object({
    kind: z.literal("jump"),
    offsets: z.array(VecSchema).min(1),
  }),
]);

/**
 * A modifier granted by an ability. Passive abilities apply their effects all the time;
 * active abilities apply them from their use until the start of the owner's next turn.
 */
export const EffectSchema = z.discriminatedUnion("kind", [
  /** Reduces damage taken, like armor (stacks with it). */
  z.object({ kind: z.literal("defense"), amount: z.number().int().min(1) }),
  /** Increases the maximum range of carried weapons (not of the unarmed attack). */
  z.object({ kind: z.literal("range"), amount: z.number().int().min(1) }),
  /** Additional moves allowed per turn. */
  z.object({ kind: z.literal("extraMoves"), amount: z.number().int().min(1) }),
  /** Additional damage dealt to obstacles. */
  z.object({ kind: z.literal("obstacleDamage"), amount: z.number().int().min(1) }),
  /** Additional damage when the unit has moved earlier in the same turn. */
  z.object({ kind: z.literal("damageAfterMove"), amount: z.number().int().min(1) }),
  /** Allied units within `radius` (not the unit itself) deal `amount` more damage. */
  z.object({
    kind: z.literal("allyDamageAura"),
    radius: z.number().int().min(1),
    amount: z.number().int().min(1),
  }),
]);

const AbilityBase = { name: z.string().min(1), description: z.string() };

export const AbilitySchema = z.discriminatedUnion("kind", [
  z.object({ ...AbilityBase, kind: z.literal("passive"), effects: z.array(EffectSchema).min(1) }),
  /**
   * Used with a `useAbility` action, for `apCost` action points. The unit cannot act any more
   * this turn; the effects last until the start of its owner's next turn.
   */
  z.object({
    ...AbilityBase,
    kind: z.literal("active"),
    apCost: z.number().int().min(1),
    effects: z.array(EffectSchema).min(1),
  }),
]);

export const UnitClassSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  shortName: ShortNameSchema,
  description: z.string(),
  maxHp: z.number().int().min(1),
  movement: z.array(MovementRuleSchema).min(1),
  ability: AbilitySchema,
});

/** Damage dealt up to (and including) `maxDistance`. Steps are sorted by `maxDistance`. */
export const DamageStepSchema = z.object({
  maxDistance: z.number().int().min(1),
  amount: z.number().int().min(0),
});

export const AttackSchema = z
  .object({
    /** `straight`: target must be on one of the 8 lines (like a chess queen). `free`: any cell in range. */
    targeting: z.enum(["straight", "free"]),
    /** Distances are Chebyshev distances (king moves, diagonals count as 1). */
    minRange: z.number().int().min(1),
    maxRange: z.number().int().min(1),
    damage: z.array(DamageStepSchema).min(1),
    /** Extra cells hit on each side of the target, perpendicular to the shot. 0 = single target. */
    spread: z.number().int().min(0),
  })
  .superRefine((attack, ctx) => {
    if (attack.maxRange < attack.minRange) {
      ctx.addIssue({ code: "custom", message: "maxRange must be >= minRange" });
    }
    for (let i = 1; i < attack.damage.length; i++) {
      const prev = attack.damage[i - 1];
      const cur = attack.damage[i];
      if (prev && cur && cur.maxDistance <= prev.maxDistance) {
        ctx.addIssue({ code: "custom", message: "damage steps must have increasing maxDistance" });
      }
    }
    const last = attack.damage[attack.damage.length - 1];
    if (last && last.maxDistance < attack.maxRange) {
      ctx.addIssue({ code: "custom", message: "damage steps must cover maxRange" });
    }
  });

const ItemBase = {
  id: IdSchema,
  name: z.string().min(1),
  shortName: ShortNameSchema,
  description: z.string(),
};

export const ItemSchema = z.discriminatedUnion("kind", [
  z.object({ ...ItemBase, kind: z.literal("weapon"), attack: AttackSchema }),
  z.object({ ...ItemBase, kind: z.literal("armor"), defense: z.number().int().min(1) }),
  z.object({
    ...ItemBase,
    kind: z.literal("consumable"),
    heal: z.number().int().min(1),
    /** true: used as soon as it is picked up, never carried. false: carried, used with a `useItem` action. */
    consumeOnPickup: z.boolean(),
  }),
]);

export const ObstacleTypeSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  shortName: ShortNameSchema,
  maxHp: z.number().int().min(1),
});

const CountSchema = z.number().int().min(0);

export const RulesetSchema = z.object({
  board: z.object({
    /** Odd: one leader in the middle, the same number of troops on each side. */
    width: z
      .number()
      .int()
      .min(3)
      .refine((w) => w % 2 === 1, "width must be odd"),
    height: z.number().int().min(4),
    /** Generated with a 180° rotational symmetry (fair for both players). */
    symmetric: z.boolean(),
    /** Rows next to each starting row kept free of obstacles. */
    obstacleFreeRows: z.number().int().min(0),
    obstacles: z.array(z.object({ typeId: z.string(), count: CountSchema })),
    items: z.array(z.object({ itemId: z.string(), count: CountSchema })),
  }),
  draft: z.object({
    /** Class cards each player must pick. */
    classCardsPerPlayer: z.number().int().min(0),
    /** Item cards (weapons, armors) each player must pick. */
    itemCardsPerPlayer: z.number().int().min(0),
    /** `snake`: P1, P2, P2, P1, P1, P2… `alternate`: P1, P2, P1, P2… */
    pickOrder: z.enum(["snake", "alternate"]),
    /** Number of copies of each card in the shared pool. */
    pool: z.object({
      classes: z.record(z.string(), CountSchema),
      items: z.record(z.string(), CountSchema),
    }),
  }),
  rules: z.object({
    defaultClassId: z.string(),
    leaderClassId: z.string(),
    /** Weapon used by units that carry no weapon. */
    unarmedWeaponId: z.string(),
    leaderCanTakeClass: z.boolean(),
    /** Whether the leader can be given a drafted item card. */
    leaderCanTakeItem: z.boolean(),
    /**
     * Items picked up when a unit stops on a cell holding several: `onePerSlot` takes the most
     * recently dropped item of each slot (weapon, armor, utility); `topItem` only the last dropped.
     */
    pickUp: z.enum(["onePerSlot", "topItem"]),
    /** Action points per turn. Moving, attacking and using an item cost 1. */
    actionPointsPerTurn: z.number().int().min(1),
    /** Action points of the very first turn of the game (compensates the first-move advantage). */
    firstTurnActionPoints: z.number().int().min(1),
    friendlyFire: z.boolean(),
    unitsBlockLineOfSight: z.boolean(),
    /** Minimum damage after armor, when the raw damage is above 0. */
    minDamage: z.number().int().min(0),
    /** End the turn automatically when no action is possible with the action points left. */
    autoEndTurn: z.boolean(),
    /** Draw when this turn number is exceeded. null = no limit. */
    maxTurns: z.number().int().min(1).nullable(),
  }),
});

export type Vec = z.infer<typeof VecSchema>;
export type Directions = z.infer<typeof DirectionsSchema>;
export type MovementRule = z.infer<typeof MovementRuleSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type Ability = z.infer<typeof AbilitySchema>;
export type UnitClass = z.infer<typeof UnitClassSchema>;
export type DamageStep = z.infer<typeof DamageStepSchema>;
export type Attack = z.infer<typeof AttackSchema>;
export type Item = z.infer<typeof ItemSchema>;

/** Equipment slots of a unit: each holds at most one item of its kind. */
export const SLOTS = ["weapon", "armor", "utility"] as const;
export type Slot = (typeof SLOTS)[number];

/** The slot an item goes in: weapons and armors in theirs, consumables in the utility slot. */
export function itemSlot(item: Item): Slot {
  return item.kind === "consumable" ? "utility" : item.kind;
}
export type Weapon = Extract<Item, { kind: "weapon" }>;
export type Armor = Extract<Item, { kind: "armor" }>;
export type Consumable = Extract<Item, { kind: "consumable" }>;
export type ObstacleType = z.infer<typeof ObstacleTypeSchema>;
export type Ruleset = z.infer<typeof RulesetSchema>;
