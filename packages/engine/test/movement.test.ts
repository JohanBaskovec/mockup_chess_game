import { describe, expect, it } from "vitest";
import {
  applyAction,
  applyActionWithEvents,
  createGame,
  type GameState,
  getLegalActions,
  getMoveTargets,
} from "../src";
import { emptyRuleset, sandbox, sortPos, unit } from "./helpers";

describe("movement", () => {
  it("moves a trooper one cell in every direction", () => {
    const s = sandbox({ units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 } }] });
    expect(getMoveTargets(s, unit(s, "a"))).toHaveLength(8);
  });

  it("is blocked by board edges, units and obstacles", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 0, y: 3 } },
        { id: "b", owner: 1, pos: { x: 1, y: 3 } },
      ],
      obstacles: [{ typeId: "crate", pos: { x: 0, y: 4 } }],
    });
    expect(sortPos(getMoveTargets(s, unit(s, "a")))).toEqual(["0,2", "1,2", "1,4"]);
  });

  it("stops slides at the first blocked cell", () => {
    const s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 2, y: 3 }, classId: "scout" }],
      obstacles: [{ typeId: "wall", pos: { x: 4, y: 3 } }],
    });
    const targets = sortPos(getMoveTargets(s, unit(s, "a")));
    expect(targets).toContain("3,3");
    expect(targets).not.toContain("4,3");
    expect(targets).not.toContain("5,3");
    expect(targets).toContain("5,6"); // diagonal, 3 cells
  });

  it("lets jumps ignore what is in between", () => {
    const s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 4, y: 3 }, classId: "paratrooper" }],
      obstacles: [
        { typeId: "wall", pos: { x: 4, y: 4 } },
        { typeId: "wall", pos: { x: 5, y: 4 } },
        { typeId: "wall", pos: { x: 4, y: 5 } },
      ],
    });
    expect(sortPos(getMoveTargets(s, unit(s, "a")))).toContain("5,5");
    expect(getMoveTargets(s, unit(s, "a"))).toHaveLength(8);
  });

  it("expresses directions from the player's point of view", () => {
    const s = sandbox({
      units: [
        { id: "mine", owner: 0, pos: { x: 3, y: 4 }, classId: "assault" },
        { id: "theirs", owner: 1, pos: { x: 10, y: 3 }, classId: "assault" },
      ],
    });
    const mine = sortPos(getMoveTargets(s, unit(s, "mine")));
    expect(mine).toContain("3,7"); // forward = towards row 7 for player 0
    expect(mine).not.toContain("3,2");
    const theirs = sortPos(getMoveTargets(s, unit(s, "theirs")));
    expect(theirs).toContain("10,0"); // forward = towards row 0 for player 1
    expect(theirs).not.toContain("10,5");
  });

  it("rejects illegal moves and moves out of turn", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "b", owner: 1, pos: { x: 10, y: 4 } },
      ],
    });
    expect(() =>
      applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 5, y: 3 } }),
    ).toThrow(/Illegal move/);
    expect(() =>
      applyAction(s, { type: "move", player: 1, unitId: "b", to: { x: 10, y: 3 } }),
    ).toThrow(/Not your turn/);
    expect(() =>
      applyAction(s, { type: "move", player: 0, unitId: "b", to: { x: 10, y: 3 } }),
    ).toThrow(/Not your unit/);
  });

  it("cannot move a unit twice in a turn (unless an ability allows it)", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "fast", owner: 0, pos: { x: 12, y: 3 }, classId: "scout" },
      ],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(s.turn.activity.a).toEqual({ moves: 1, attacked: false, usedAbility: false });
    expect(() =>
      applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 5, y: 3 } }),
    ).toThrow(/cannot move/);
    s = applyAction(s, { type: "move", player: 0, unitId: "fast", to: { x: 12, y: 5 } });
    expect(s.turn.player).toBe(0);
    s = applyAction(s, { type: "move", player: 0, unitId: "fast", to: { x: 12, y: 6 } });
    expect(s.turn.player).toBe(1);
  });

  it("spends one action point per move and ends the turn at zero", () => {
    let s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 } },
        { id: "b", owner: 0, pos: { x: 6, y: 3 } },
        { id: "c", owner: 0, pos: { x: 9, y: 3 } },
        { id: "d", owner: 0, pos: { x: 12, y: 3 } },
      ],
    });
    expect(s.turn.actionPoints).toBe(3);
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 3, y: 4 } });
    s = applyAction(s, { type: "move", player: 0, unitId: "b", to: { x: 6, y: 4 } });
    expect(s.turn).toMatchObject({ player: 0, actionPoints: 1 });
    s = applyAction(s, { type: "move", player: 0, unitId: "c", to: { x: 9, y: 4 } });
    expect(s.turn).toEqual({ player: 1, number: 2, actionPoints: 3, activity: {} });
  });

  it("gives fewer action points on the very first turn", () => {
    let s = createGame(1, { ruleset: emptyRuleset() });
    expect(s.turn.actionPoints).toBe(2);
    s = { ...s, phase: "play" };
    s = applyAction(s, { type: "endTurn", player: 0 });
    expect(s.turn.actionPoints).toBe(3);
  });

  it("can always end the turn early", () => {
    const s = sandbox({ units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 } }] });
    const after = applyAction(s, { type: "endTurn", player: 0 });
    expect(after.turn.player).toBe(1);
    expect(getLegalActions(s, 0)).toContainEqual({ type: "endTurn", player: 0 });
    expect(() => applyAction(after, { type: "endTurn", player: 0 })).toThrow(/Not your turn/);
  });
});

describe("items", () => {
  it("picks up an item by moving onto it", () => {
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 } }],
      items: [{ itemId: "shotgun", pos: { x: 4, y: 3 } }],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(s, "a").items.weapon).toBe("shotgun");
    expect(s.groundItems).toHaveLength(0);
  });

  it("swaps the item of the same slot, leaving the old one on the cell", () => {
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, itemId: "smg" }],
      items: [{ itemId: "sniper", pos: { x: 4, y: 3 } }],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(s, "a").items.weapon).toBe("sniper");
    expect(s.groundItems.map((g) => [g.itemId, g.pos])).toEqual([["smg", { x: 4, y: 3 }]]);
  });

  it("only picks up on the destination cell, not on cells passed through", () => {
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, classId: "scout" }],
      items: [{ itemId: "shotgun", pos: { x: 4, y: 3 } }],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 5, y: 3 } });
    expect(unit(s, "a").items.weapon).toBeNull();
    expect(s.groundItems).toHaveLength(1);
  });

  it("uses a medkit immediately, capped at max HP, keeping the carried items", () => {
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, hp: 4, itemId: "rifle" }],
      items: [{ itemId: "medkit", pos: { x: 4, y: 3 } }],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(s, "a").hp).toBe(6);
    expect(unit(s, "a").items).toEqual({ weapon: "rifle", armor: null, utility: null });
    expect(s.groundItems).toHaveLength(0);
  });

  it("puts weapons and armors in their own slots", () => {
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, itemId: "smg" }],
      items: [
        { itemId: "vest", pos: { x: 4, y: 3 } },
        { itemId: "rifle", pos: { x: 4, y: 4 } },
      ],
    });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(s, "a").items).toEqual({ weapon: "smg", armor: "vest", utility: null });
    expect(s.groundItems.map((g) => g.itemId)).toEqual(["rifle"]);
    s = applyAction(s, { type: "endTurn", player: 0 });
    s = applyAction(s, { type: "endTurn", player: 1 });
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 4 } });
    expect(unit(s, "a").items).toEqual({ weapon: "rifle", armor: "vest", utility: null });
    expect(s.groundItems.map((g) => [g.itemId, g.pos])).toEqual([["smg", { x: 4, y: 4 }]]);
  });

  it("picks up one item per slot from a pile, the last dropped first", () => {
    const pile = [
      { itemId: "shotgun", pos: { x: 4, y: 3 } },
      { itemId: "vest", pos: { x: 4, y: 3 } },
      { itemId: "sniper", pos: { x: 4, y: 3 } },
      { itemId: "heavy-armor", pos: { x: 4, y: 3 } },
    ];
    let s = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, itemId: "smg" }],
      items: pile,
    });
    const { state, events } = applyActionWithEvents(s, {
      type: "move",
      player: 0,
      unitId: "a",
      to: { x: 4, y: 3 },
    });
    s = state;
    expect(unit(s, "a").items).toEqual({ weapon: "sniper", armor: "heavy-armor", utility: null });
    expect(s.groundItems.map((g) => g.itemId)).toEqual(["shotgun", "vest", "smg"]);
    expect(events.filter((e) => e.type === "pickedUp")).toEqual([
      { type: "pickedUp", unitId: "a", itemId: "heavy-armor", dropped: null },
      { type: "pickedUp", unitId: "a", itemId: "sniper", dropped: "smg" },
    ]);

    // With the `topItem` rule, only the last dropped item is taken.
    let top = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 } }],
      items: pile,
      rules: { pickUp: "topItem" },
    });
    top = applyAction(top, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(top, "a").items).toEqual({ weapon: null, armor: "heavy-armor", utility: null });
    expect(top.groundItems).toHaveLength(3);
  });

  it("can carry a consumable and use it later when configured", () => {
    const base = sandbox({
      units: [{ id: "a", owner: 0, pos: { x: 3, y: 3 }, hp: 2 }],
      items: [{ itemId: "medkit", pos: { x: 4, y: 3 } }],
    });
    const medkit = base.content.items.medkit;
    if (medkit?.kind !== "consumable") throw new Error("medkit missing");
    let s: GameState = {
      ...base,
      content: {
        ...base.content,
        items: { ...base.content.items, medkit: { ...medkit, consumeOnPickup: false } },
      },
    };
    s = applyAction(s, { type: "move", player: 0, unitId: "a", to: { x: 4, y: 3 } });
    expect(unit(s, "a")).toMatchObject({ hp: 2, items: { utility: "medkit" } });
    s = applyAction(s, { type: "useItem", player: 0, unitId: "a" });
    expect(unit(s, "a")).toMatchObject({ hp: 6, items: { utility: null } });
    expect(s.turn.actionPoints).toBe(1);
  });
});
