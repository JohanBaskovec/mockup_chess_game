import { describe, expect, it } from "vitest";
import {
  applyAction,
  createGame,
  currentDrafter,
  type GameState,
  getLegalActions,
  remainingCards,
} from "../src";
import { unit } from "./helpers";

function pick(state: GameState, classId: string): GameState {
  const player = currentDrafter(state);
  if (player === null) throw new Error("draft over");
  return applyAction(state, { type: "draftPick", player, classId });
}

/** Plays the full draft: player 0 takes scouts then heavies, player 1 rangers then paratroopers. */
function fullDraft(): GameState {
  let s = createGame(7);
  while (s.phase === "draft") {
    const choices = currentDrafter(s) === 0 ? ["scout", "heavy"] : ["ranger", "paratrooper"];
    const classId = choices.find((c) => (s.draft.pool[c] ?? 0) > 0) ?? "";
    s = pick(s, classId);
  }
  return s;
}

describe("draft", () => {
  it("follows a snake order", () => {
    let s = createGame(1);
    const order: number[] = [];
    for (let i = 0; i < 6; i++) {
      order.push(currentDrafter(s) ?? -1);
      s = pick(s, i < 3 ? "scout" : "heavy");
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
      s = pick(s, "heavy");
    }
    expect(order).toEqual([0, 1, 0, 1]);
  });

  it("rejects out-of-turn picks and empty cards", () => {
    const s = createGame(1);
    expect(() => applyAction(s, { type: "draftPick", player: 1, classId: "scout" })).toThrow(
      /Not your pick/,
    );
    let t = s;
    for (let i = 0; i < 5; i++) t = pick(t, "scout");
    expect(t.draft.pool.scout).toBe(0);
    expect(() => pick(t, "scout")).toThrow(/No "scout" card/);
    expect(
      getLegalActions(t, currentDrafter(t) ?? 0).some(
        (a) => a.type === "draftPick" && a.classId === "scout",
      ),
    ).toBe(false);
  });

  it("does not mutate the previous state", () => {
    const s = createGame(1);
    pick(s, "scout");
    expect(s.draft.picksMade).toBe(0);
    expect(s.draft.hands[0]).toEqual([]);
  });

  it("moves to customization after 10 cards each", () => {
    const s = fullDraft();
    expect(s.phase).toBe("customization");
    expect(s.draft.hands[0]).toHaveLength(10);
    expect(s.draft.hands[1]).toHaveLength(10);
  });
});

describe("customization", () => {
  it("assigns drafted cards and updates HP", () => {
    let s = fullDraft();
    const handClass = s.draft.hands[0][0] ?? "";
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: handClass });
    expect(unit(s, "p0-0").classId).toBe(handClass);
    expect(unit(s, "p0-0").hp).toBe(s.content.classes[handClass]?.maxHp);
    expect(remainingCards(s, 0)[handClass]).toBe(
      s.draft.hands[0].filter((c) => c === handClass).length - 1,
    );
  });

  it("refuses classes that were not drafted or are used up, and the leader", () => {
    let s = fullDraft();
    const notDrafted = ["scout", "heavy", "ranger", "paratrooper", "assault"].find(
      (c) => !s.draft.hands[0].includes(c),
    );
    expect(notDrafted).toBeDefined();
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: notDrafted ?? "" }),
    ).toThrow();
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p0-8", classId: "scout" }),
    ).toThrow(/cannot take/);
    expect(() =>
      applyAction(s, { type: "assignClass", player: 0, unitId: "p1-0", classId: "scout" }),
    ).toThrow(/Not your unit/);

    const cls = s.draft.hands[0][0] ?? "";
    const copies = s.draft.hands[0].filter((c) => c === cls).length;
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

  it("starts the game once both players confirm; changing an assignment cancels confirmation", () => {
    let s = fullDraft();
    s = applyAction(s, { type: "confirmCustomization", player: 0 });
    const cls = s.draft.hands[0][0] ?? "";
    s = applyAction(s, { type: "assignClass", player: 0, unitId: "p0-0", classId: cls });
    expect(s.customizationReady[0]).toBe(false);
    s = applyAction(s, { type: "confirmCustomization", player: 1 });
    expect(s.phase).toBe("customization");
    s = applyAction(s, { type: "confirmCustomization", player: 0 });
    expect(s.phase).toBe("play");
    expect(s.turn).toEqual({ player: 0, number: 1, activeUnitId: null });
  });
});
