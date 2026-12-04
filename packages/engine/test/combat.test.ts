import { describe, expect, it } from "vitest";
import { applyAction, applyActionWithEvents, getAttackOptions, getLegalActions } from "../src";
import { sandbox, sortPos, unit } from "./helpers";

const attack = (unitId: string, x: number, y: number, player: 0 | 1 = 0) =>
  ({ type: "attack", player, unitId, target: { x, y } }) as const;

describe("attacks", () => {
  it("lets an unarmed unit hit an adjacent enemy for 1", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "b", owner: 1, pos: { x: 4, y: 4 } },
        { id: "far", owner: 1, pos: { x: 6, y: 3 } },
      ],
    });
    expect(sortPos(getAttackOptions(s, unit(s, "a")).map((o) => o.target))).toEqual(["4,4"]);
    s = applyAction(s, attack("a", 4, 4));
    expect(unit(s, "b").hp).toBe(5);
    expect(s.turn.actionPoints).toBe(2);
    expect(() => applyAction(s, attack("a", 4, 4))).toThrow(/cannot attack/);
  });

  it("never targets allies", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "ally", owner: 0, pos: { x: 4, y: 3 } },
      ],
    });
    expect(getAttackOptions(s, unit(s, "a"))).toEqual([]);
  });

  it("blocks shots with obstacles and, by default, units", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 1, y: 3 }, itemId: "sniper" },
        { id: "behindWall", owner: 1, pos: { x: 6, y: 3 } },
        { id: "front", owner: 1, pos: { x: 1, y: 5 } },
        { id: "behindUnit", owner: 1, pos: { x: 1, y: 6 } },
      ],
      obstacles: [{ typeId: "wall", pos: { x: 4, y: 3 } }],
    });
    const targets = sortPos(getAttackOptions(s, unit(s, "a")).map((o) => o.target));
    expect(targets).toContain("4,3"); // the wall itself
    expect(targets).toContain("1,5");
    expect(targets).not.toContain("6,3");
    expect(targets).not.toContain("1,6");

    const open = {
      ...s,
      ruleset: { ...s.ruleset, rules: { ...s.ruleset.rules, unitsBlockLineOfSight: false } },
    };
    expect(sortPos(getAttackOptions(open, unit(open, "a")).map((o) => o.target))).toContain("1,6");
  });

  it("restricts the sniper to straight lines and a minimum range", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "sniper" },
        { id: "adjacent", owner: 1, pos: { x: 3, y: 2 } },
        { id: "diagonal", owner: 1, pos: { x: 5, y: 5 } },
        { id: "offLine", owner: 1, pos: { x: 6, y: 3 } },
      ],
    });
    const targets = sortPos(getAttackOptions(s, unit(s, "a")).map((o) => o.target));
    expect(targets).toEqual(["5,5"]);
  });

  it("applies damage by distance (shotgun)", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "shotgun" },
        { id: "d1", owner: 1, pos: { x: 3, y: 1 } },
        { id: "d2", owner: 1, pos: { x: 0, y: 4 } },
        { id: "d3", owner: 1, pos: { x: 5, y: 3 } },
        { id: "d4", owner: 1, pos: { x: 6, y: 2 } },
      ],
    });
    const damageTo = (id: string) =>
      getAttackOptions(s, unit(s, "a"))
        .flatMap((o) => o.hits)
        .find((h) => h.id === id && h.pos.x === unit(s, id).pos.x)?.damage;
    // Damage of each distance step, as defined in the data.
    const shotgun = s.content.items.shotgun;
    if (shotgun?.kind !== "weapon") throw new Error("shotgun missing");
    const [near, mid, far] = shotgun.attack.damage.map((d) => d.amount);
    expect(new Set([near, mid, far]).size).toBe(3);
    expect(damageTo("d1")).toBe(near);
    expect(damageTo("d2")).toBe(mid);
    expect(damageTo("d3")).toBe(far);
    expect(damageTo("d4")).toBeUndefined();
  });

  it("spreads across the shot direction, hitting enemies and obstacles but not allies", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 5, y: 2 }, itemId: "shotgun" },
        { id: "target", owner: 1, pos: { x: 5, y: 3 } },
        { id: "side", owner: 1, pos: { x: 4, y: 3 } },
        { id: "ally", owner: 0, pos: { x: 6, y: 3 } },
        { id: "behind", owner: 1, pos: { x: 5, y: 4 } },
      ],
    });
    s = applyAction(s, attack("a", 5, 3));
    expect(unit(s, "target").hp).toBe(1);
    expect(unit(s, "side").hp).toBe(1);
    expect(unit(s, "ally").hp).toBe(6);
    expect(unit(s, "behind").hp).toBe(6);

    const crate = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 5, y: 2 }, itemId: "shotgun" }],
      obstacles: [
        { typeId: "wall", pos: { x: 5, y: 3 } },
        { typeId: "crate", pos: { x: 6, y: 3 } },
      ],
    });
    const after = applyAction(crate, attack("a", 5, 3));
    expect(after.obstacles.map((o) => [o.typeId, o.hp])).toEqual([["wall", 7]]);
  });

  it("spreads along the other diagonal for diagonal shots", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 }, itemId: "shotgun" },
        { id: "t", owner: 1, pos: { x: 4, y: 4 } },
        { id: "s1", owner: 1, pos: { x: 5, y: 3 } },
        { id: "s2", owner: 1, pos: { x: 3, y: 5 } },
      ],
    });
    const option = getAttackOptions(s, unit(s, "a")).find(
      (o) => o.target.x === 4 && o.target.y === 4,
    );
    expect(option?.hits.map((h) => h.id).sort()).toEqual(["s1", "s2", "t"]);
  });

  it("hits allies with spread when friendly fire is on", () => {
    let s = sandbox({
      rules: { friendlyFire: true },
      units: [
        { id: "a", owner: 0, pos: { x: 5, y: 2 }, itemId: "shotgun" },
        { id: "target", owner: 1, pos: { x: 5, y: 3 } },
        { id: "ally", owner: 0, pos: { x: 6, y: 3 } },
      ],
    });
    s = applyAction(s, attack("a", 5, 3));
    expect(unit(s, "ally").hp).toBe(1);
  });

  it("reduces damage with armor, down to the minimum", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "rifle" },
        { id: "vest", owner: 1, pos: { x: 2, y: 4 }, itemId: "vest" },
        { id: "heavy", owner: 1, pos: { x: 4, y: 2 }, itemId: "heavy-armor" },
        { id: "fists", owner: 0, pos: { x: 9, y: 4 } },
        { id: "armored", owner: 1, pos: { x: 9, y: 5 }, itemId: "heavy-armor" },
      ],
    });
    const hit = (attacker: string, id: string) =>
      getAttackOptions(s, unit(s, attacker))
        .flatMap((o) => o.hits)
        .find((h) => h.id === id)?.damage;
    expect(hit("a", "vest")).toBe(2);
    expect(hit("a", "heavy")).toBe(1);
    expect(hit("fists", "armored")).toBe(1);
  });

  it("kills units, dropping their items where they died, and destroys obstacles", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "sniper" },
        { id: "b", owner: 1, pos: { x: 2, y: 5 }, hp: 1, items: { weapon: "smg", armor: "vest" } },
      ],
      items: [{ itemId: "vest", pos: { x: 2, y: 5 } }],
    });
    const { state, events } = applyActionWithEvents(s, attack("a", 2, 5));
    expect(state.units.find((u) => u.id === "b")).toBeUndefined();
    expect(state.groundItems.map((g) => g.itemId)).toEqual(["vest", "smg", "vest"]);
    expect(events).toContainEqual({
      type: "unitKilled",
      unitId: "b",
      droppedItemIds: ["smg", "vest"],
    });

    const wall = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 2, y: 2 }, itemId: "sniper" }],
      obstacles: [{ typeId: "wall", pos: { x: 2, y: 5 }, hp: 2 }],
    });
    expect(applyAction(wall, attack("a", 2, 5)).obstacles).toEqual([]);
  });

  it("allows moving then attacking with the same unit, but not moving after attacking", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "other", owner: 0, pos: { x: 6, y: 4 } },
        { id: "b", owner: 1, pos: { x: 5, y: 4 }, hp: 10 },
      ],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    const legal = getLegalActions(s, 0);
    expect(legal.filter((a) => a.type === "move" && a.unitId === "a")).toEqual([]);
    expect(legal).toContainEqual(attack("a", 5, 4));
    s = applyAction(s, attack("other", 5, 4));
    expect(getLegalActions(s, 0).filter((a) => a.type === "move" && a.unitId === "other")).toEqual(
      [],
    );
    s = applyAction(s, attack("a", 5, 4));
    expect(unit(s, "b").hp).toBe(8);
    expect(s.turn.player).toBe(1);
  });

  it("ends the turn automatically when autoEndTurn is on and nothing is left to do", () => {
    const base = {
      rules: { autoEndTurn: true },
      actionPoints: 2,
      units: [
        { id: "a", owner: 0 as const, pos: { x: 3, y: 3 }, classId: "heavy" },
        { id: "b", owner: 1 as const, pos: { x: 5, y: 4 } },
      ],
      addLeaders: false,
    };
    const lonely = applyAction(sandbox(base), {
      type: "move",
      player: 0,
      unitId: "a",
      to: { x: 2, y: 3 },
    });
    expect(lonely.turn.player).toBe(1);
    const engaged = applyAction(sandbox(base), {
      type: "move",
      player: 0,
      unitId: "a",
      to: { x: 4, y: 3 },
    });
    expect(engaged.turn.player).toBe(0);
  });
});
