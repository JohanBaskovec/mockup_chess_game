import { describe, expect, it } from "vitest";
import {
  applyAction,
  type CardKind,
  createGame,
  currentDrafter,
  type GameState,
  getLegalActions,
  picksLeft,
  remainingClassCards,
  remainingItemCards,
} from "../src";
import { unit } from "./helpers";

function pick(state: GameState, kind: CardKind, id: string): GameState {
  const player = currentDrafter(state);
  if (player === null) throw new Error("draft over");
  return applyAction(state, { type: "draftPick", player, kind, id });
}

const CHOICES = {
  0: { class: ["scout", "heavy"], item: ["shotgun", "sniper"] },
  1: { class: ["ranger", "paratrooper"], item: ["rifle", "smg"] },
} as const;

/**
 * Plays the full draft, classes first: player 0 takes scouts, heavies, shotguns and snipers;
 * player 1 rangers, paratroopers, rifles and SMGs.
 */
function fullDraft(): GameState {
  let s = createGame(7);
  while (s.phase === "draft") {
    const player = currentDrafter(s) ?? 0;
    const kind: CardKind = picksLeft(s, player, "class") > 0 ? "class" : "item";
    const pool = kind === "class" ? s.draft.pool.classes : s.draft.pool.items;
    const id = CHOICES[player][kind].find((c) => (pool[c] ?? 0) > 0) ?? "";
    s = pick(s, kind, id);
  }
  return s;
}

describe("draft", () => {
  it("follows a snake order", () => {
    let s = createGame(1);
    const order: number[] = [];
    for (let i = 0; i < 6; i++) {
      order.push(currentDrafter(s) ?? -1);
      s = pick(s, "class", i < 3 ? "scout" : "heavy");
    }
    expect(order).toEqual([0, 1, 1, 0, 0, 1]);
  });

  it("supports a simple alternate order", () => {
    const base = createGame(1);
    let s: GameState = {
      ...base,
      ruleset: { ...base.ruleset, draft: { ...base.ruleset.draft, pickOrder: "alternate" } },
    };
    const order: number[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(currentDrafter(s) ?? -1);
      s = pick(s, "class", i < 2 ? "heavy" : "scout");
    }
    expect(order).toEqual([0, 1, 0, 1]);
  });

  it("rejects out-of-turn picks and empty cards", () => {
    const s = createGame(1);
    expect(() =>
      applyAction(s, { type: "draftPick", player: 1, kind: "class", id: "scout" }),
    ).toThrow(/Not your pick/);
    let t = s;
    for (let i = 0; i < 3; i++) t = pick(t, "class", "scout");
    expect(t.draft.pool.classes.scout).toBe(0);
    expect(() => pick(t, "class", "scout")).toThrow(/No "scout" card/);
    expect(() => pick(t, "item", "scout")).toThrow(/No "scout" card/);
    expect(
      getLegalActions(t, currentDrafter(t) ?? 0).some(
        (a) => a.type === "draftPick" && a.id === "scout",
      ),
    ).toBe(false);
  });

  it("lets players pick weapons, within the quota of each kind", () => {
    let s = createGame(1);
    s = pick(s, "item", "sniper");
    expect(s.draft.hands[0].items).toEqual(["sniper"]);
    expect(s.draft.pool.items.sniper).toBe(1);
    // Player 0 takes their 4 item cards (picks 1, 4, 5, 8), then may only pick classes.
    s = pick(s, "class", "scout");
    s = pick(s, "class", "scout");
    s = pick(s, "item", "rifle");
    s = pick(s, "item", "rifle");
    s = pick(s, "class", "heavy");
    s = pick(s, "class", "heavy");
    s = pick(s, "item", "smg");
    expect(currentDrafter(s)).toBe(0);
    expect(picksLeft(s, 0, "item")).toBe(0);
    expect(() => pick(s, "item", "shotgun")).toThrow(/No item card left/);
    const legal = getLegalActions(s, 0).filter((a) => a.type === "draftPick");
    expect(legal.length).toBeGreaterThan(0);
    expect(legal.every((a) => a.type === "draftPick" && a.kind === "class")).toBe(true);
  });

  it("does not mutate the previous state", () => {
    const s = createGame(1);
    pick(s, "class", "scout");
    expect(s.draft.picksMade).toBe(0);
    expect(s.draft.hands[0]).toEqual({ classes: [], items: [] });
    expect(s.draft.pool.classes.scout).toBe(3);
  });

  it("moves to customization once every card is picked", () => {
    const s = fullDraft();
    expect(s.phase).toBe("customization");
    for (const hand of s.draft.hands) {
      expect(hand.classes).toHaveLength(6);
      expect(hand.items).toHaveLength(4);
    }
  });
});

describe("customization", () => {
  it("assigns drafted cards and updates HP", () => {
    let s = fullDraft();
    const handClass = s.draft.hands[0].classes[0] ?? "";
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: handClass });
    expect(unit(s, "p0-0").classId).toBe(handClass);
    expect(unit(s, "p0-0").hp).toBe(s.content.classes[handClass]?.maxHp);
    expect(remainingClassCards(s, 0)[handClass]).toBe(
      s.draft.hands[0].classes.filter((c) => c === handClass).length - 1,
    );
  });

  it("refuses classes that were not drafted or are used up, and the leader", () => {
    let s = fullDraft();
    const notDrafted = ["scout", "heavy", "ranger", "paratrooper", "assault"].find(
      (c) => !s.draft.hands[0].classes.includes(c),
    );
    expect(notDrafted).toBeDefined();
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: notDrafted ?? "" }),
    ).toThrow();
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p0-5", classId: "scout" }),
    ).toThrow(/cannot take/);
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p1-0", classId: "scout" }),
    ).toThrow(/Not your unit/);

    const cls = s.draft.hands[0].classes[0] ?? "";
    const copies = s.draft.hands[0].classes.filter((c) => c === cls).length;
    for (let x = 0; x < copies; x++) {
      s = applyAction(s, { type: "assignClass", player: 0, unitId: `p0-${x}`, classId: cls });
    }
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p0-9", classId: cls }),
    ).toThrow(/left to assign/);
    // Putting a troop back to the default class frees the card.
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: null });
    expect(unit(s, "p0-0").classId).toBe("trooper");
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-9", classId: cls });
    expect(unit(s, "p0-9").classId).toBe(cls);
  });

  it("gives drafted weapons to units, including the leader", () => {
    let s = fullDraft();
    expect(s.draft.hands[0].items).toEqual(["shotgun", "shotgun", "shotgun", "sniper"]);
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-5",
      slot: "weapon",
      itemId: "sniper",
    });
    expect(unit(s, "p0-5").items.weapon).toBe("sniper");
    expect(remainingItemCards(s, 0)).toEqual({ shotgun: 3, sniper: 0 });
    expect(() =>
      applyAction(s, {
        type: "assignItem",
        player: 0,
        unitId: "p0-1",
        slot: "weapon",
        itemId: "sniper",
      }),
    ).toThrow(/left to assign/);
    expect(() =>
      applyAction(s, {
        type: "assignItem",
        player: 0,
        unitId: "p0-1",
        slot: "weapon",
        itemId: "rifle",
      }),
    ).toThrow(/left to assign/);
    // Moving the card to another unit: remove it first, then give it.
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-5",
      slot: "weapon",
      itemId: null,
    });
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "weapon",
      itemId: "sniper",
    });
    expect(unit(s, "p0-5").items.weapon).toBeNull();
    expect(unit(s, "p0-1").items.weapon).toBe("sniper");
    // Swapping a unit's card for another one returns the first card to the hand.
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "weapon",
      itemId: "shotgun",
    });
    expect(remainingItemCards(s, 0)).toEqual({ shotgun: 2, sniper: 1 });
  });

  it("puts each item card in its own slot: a unit can start with a weapon and an armor", () => {
    const base = fullDraft();
    const [h0, h1] = base.draft.hands;
    let s: GameState = {
      ...base,
      draft: { ...base.draft, hands: [{ ...h0, items: [...h0.items, "vest"] }, h1] },
    };
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "weapon",
      itemId: "sniper",
    });
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "armor",
      itemId: "vest",
    });
    expect(unit(s, "p0-1").items).toEqual({ weapon: "sniper", armor: "vest", utility: null });
    expect(remainingItemCards(s, 0)).toEqual({ shotgun: 3, sniper: 0, vest: 0 });
    expect(() =>
      applyAction(s, {
        type: "assignItem",
        player: 0,
        unitId: "p0-2",
        slot: "armor",
        itemId: "shotgun",
      }),
    ).toThrow(/does not go in the armor slot/);
    expect(getLegalActions(s, 0)).toContainEqual({
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "armor",
      itemId: null,
    });
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-1",
      slot: "armor",
      itemId: null,
    });
    expect(unit(s, "p0-1").items).toEqual({ weapon: "sniper", armor: null, utility: null });
    expect(remainingItemCards(s, 0).vest).toBe(1);
  });

  it("can forbid giving items to the leader", () => {
    const base = fullDraft();
    const s: GameState = {
      ...base,
      ruleset: {
        ...base.ruleset,
        rules: { ...base.ruleset.rules, leaderCanTakeItem: false },
      },
    };
    expect(() =>
      applyAction(s, {
        type: "assignItem",
        player: 0,
        unitId: "p0-5",
        slot: "weapon",
        itemId: "sniper",
      }),
    ).toThrow(/cannot take/);
    expect(getLegalActions(s, 0).some((a) => a.type === "assignItem" && a.unitId === "p0-5")).toBe(
      false,
    );
  });

  it("starts the game once both players confirm; changing an assignment cancels confirmation", () => {
    let s = fullDraft();
    s = applyAction(s, { type: "confirmCustomization", player: 0 });
    const cls = s.draft.hands[0].classes[0] ?? "";
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: cls });
    expect(s.customizationReady[0]).toBe(false);
    s = applyAction(s, { type: "confirmCustomization", player: 0 });
    s = applyAction(s, {
      type: "assignItem",
      player: 0,
      unitId: "p0-0",
      slot: "weapon",
      itemId: "shotgun",
    });
    expect(s.customizationReady[0]).toBe(false);
    s = applyAction(s, { type: "confirmCustomization", player: 1 });
    expect(s.phase).toBe("customization");
    s = applyAction(s, { type: "confirmCustomization", player: 0 });
    expect(s.phase).toBe("play");
    expect(s.turn).toEqual({ player: 0, number: 1, actionPoints: 2, activity: {} });
  });
});
