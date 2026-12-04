import { describe, expect, it } from "vitest";
import {
  applyAction,
  applyActionWithEvents,
  canUseAbility,
  defenseOf,
  getAttackOptions,
  getLegalActions,
} from "../src";
import { sandbox, sortPos, unit } from "./helpers";

const attack = (unitId: string, x: number, y: number, player: 0 | 1 = 0) =>
  ({ type: "attack", player, unitId, target: { x, y } }) as const;

const damageTo = (s: ReturnType<typeof sandbox>, attacker: string, id: string) =>
  getAttackOptions(s, unit(s, attacker))
    .flatMap((o) => o.hits)
    .find((h) => h.id === id)?.damage;

describe("active ability: Retranchement (trooper)", () => {
  it("costs an action point, adds defense and ends the unit's activation", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "b", owner: 1, pos: { x: 3, y: 4 } },
      ],
    });
    expect(getLegalActions(s, 0)).toContainEqual({ type: "useAbility", player: 0, unitId: "a" });
    const { state, events } = applyActionWithEvents(s, {
      type: "useAbility",
      player: 0,
      unitId: "a",
    });
    expect(events).toContainEqual({ type: "abilityUsed", unitId: "a" });
    expect(unit(state, "a").abilityActive).toBe(true);
    expect(defenseOf(state, unit(state, "a"))).toBe(2);
    expect(state.turn.actionPoints).toBe(2);
    expect(() => applyAction(state, attack("a", 3, 4))).toThrow(/cannot attack/);
    expect(() =>
      applyAction(state, { type: "move", player: 0, unitId: "a", to: { x: 2, y: 3 } }),
    ).toThrow(/cannot move/);
    expect(() => applyAction(state, { type: "useAbility", player: 0, unitId: "a" })).toThrow();
  });

  it("lasts through the opponent's turn and wears off at the start of the owner's next turn", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "b", owner: 1, pos: { x: 3, y: 5 }, itemId: "rifle" },
      ],
    });
    s = applyAction(s, { type: "useAbility", player: 0, unitId: "a" });
    s = applyAction(s, { type: "endTurn", player: 0 });
    expect(unit(s, "a").abilityActive).toBe(true);
    expect(damageTo(s, "b", "a")).toBe(1); // rifle 3 - 2, min 1
    s = applyAction(s, { type: "endTurn", player: 1 });
    expect(unit(s, "a").abilityActive).toBe(false);
    expect(defenseOf(s, unit(s, "a"))).toBe(0);
  });

  it("can be used after moving but not after attacking", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "c", owner: 0, pos: { x: 10, y: 3 } },
        { id: "b", owner: 1, pos: { x: 11, y: 3 }, hp: 10 },
      ],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 3, y: 4 } });
    expect(canUseAbility(s, unit(s, "a"))).toBe(true);
    s = applyAction(s, attack("c", 11, 3));
    expect(canUseAbility(s, unit(s, "c"))).toBe(false);
  });

  it("does not exist for classes with a passive ability", () => {
    const s = sandbox({ units: [{ id: "h", owner: 0, pos: { x: 3, y: 3 }, classId: "heavy" }] });
    expect(canUseAbility(s, unit(s, "h"))).toBe(false);
    expect(() => applyAction(s, { type: "useAbility", player: 0, unitId: "h" })).toThrow();
  });
});

describe("passive abilities", () => {
  it("Inspiration: allies next to the leader deal 1 more damage", () => {
    const s = sandbox({
      units: [
        { id: "boss", owner: 0, pos: { x: 4, y: 3 }, isLeader: true },
        { id: "near", owner: 0, pos: { x: 3, y: 3 } },
        { id: "far", owner: 0, pos: { x: 10, y: 3 } },
        { id: "t1", owner: 1, pos: { x: 3, y: 4 }, hp: 10 },
        { id: "t2", owner: 1, pos: { x: 10, y: 4 }, hp: 10 },
        { id: "t3", owner: 1, pos: { x: 5, y: 4 }, hp: 10 },
      ],
    });
    expect(damageTo(s, "near", "t1")).toBe(2);
    expect(damageTo(s, "far", "t2")).toBe(1);
    expect(damageTo(s, "boss", "t3")).toBe(1); // not the leader itself
  });

  it("Blindage: the heavy takes 1 less damage, on top of armor", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "rifle" },
        { id: "h", owner: 1, pos: { x: 2, y: 4 }, classId: "heavy" },
        { id: "hv", owner: 1, pos: { x: 4, y: 2 }, classId: "heavy", itemId: "vest" },
      ],
    });
    expect(damageTo(s, "a", "h")).toBe(2);
    expect(damageTo(s, "a", "hv")).toBe(1);
  });

  it("Assaut aérien: the paratrooper deals more damage after moving", () => {
    let s = sandbox({
      units: [
        { id: "p", owner: 0, pos: { x: 3, y: 3 }, classId: "paratrooper" },
        { id: "t", owner: 1, pos: { x: 5, y: 6 }, hp: 10 },
        { id: "t2", owner: 1, pos: { x: 3, y: 4 }, hp: 10 },
      ],
    });
    const bonus =
      s.content.classes.paratrooper?.ability.effects.find((e) => e.kind === "damageAfterMove")
        ?.amount ?? 0;
    expect(bonus).toBeGreaterThan(0);
    expect(damageTo(s, "p", "t2")).toBe(1);
    s = applyAction(s, { type: "move", player: 0, unitId: "p", to: { x: 4, y: 5 } });
    expect(damageTo(s, "p", "t")).toBe(1 + bonus);
    s = applyAction(s, attack("p", 5, 6));
    expect(unit(s, "t").hp).toBe(10 - 1 - bonus);
  });

  it("Tireur d'élite: the ranger shoots one cell further with a weapon, not with fists", () => {
    const s = sandbox({
      units: [
        { id: "r", owner: 0, pos: { x: 1, y: 0 }, classId: "ranger", itemId: "rifle" },
        { id: "far", owner: 1, pos: { x: 1, y: 7 } },
        { id: "r2", owner: 0, pos: { x: 12, y: 2 }, classId: "ranger" },
        { id: "two", owner: 1, pos: { x: 12, y: 4 } },
      ],
    });
    expect(sortPos(getAttackOptions(s, unit(s, "r")).map((o) => o.target))).toContain("1,7");
    expect(damageTo(s, "r", "far")).toBe(3);
    expect(getAttackOptions(s, unit(s, "r2"))).toEqual([]);
    const trooper = sandbox({
      units: [
        { id: "r", owner: 0, pos: { x: 1, y: 0 }, itemId: "rifle" },
        { id: "far", owner: 1, pos: { x: 1, y: 7 } },
      ],
    });
    expect(getAttackOptions(trooper, unit(trooper, "r"))).toEqual([]);
  });

  it("Brèche: the assault deals 3 more damage to obstacles only", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 }, classId: "assault" },
        { id: "t", owner: 1, pos: { x: 2, y: 4 } },
      ],
      obstacles: [{ typeId: "sandbags", pos: { x: 4, y: 3 } }],
    });
    expect(damageTo(s, "a", "obs0")).toBe(4);
    expect(damageTo(s, "a", "t")).toBe(1);
    s = applyAction(s, attack("a", 4, 3));
    expect(s.obstacles[0]?.hp).toBe(2);
  });
});
