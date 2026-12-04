import {
  applyAction,
  createGame,
  currentDrafter,
  type GameState,
  getAttackOptions,
  getLegalActions,
  type PlayerId,
  playerToAct,
} from "@game/engine";
import { describe, expect, it } from "vitest";
import { sandbox } from "../../engine/test/helpers";
import { type AiLevel, chooseActions } from "../src";

/** Applies the AI's actions, checking each one is legal when played. */
function play(state: GameState, player: PlayerId, level: AiLevel = "normal"): GameState {
  let s = state;
  for (const action of chooseActions(s, player, { level, seed: 1 })) {
    expect(getLegalActions(s, player)).toContainEqual(action);
    s = applyAction(s, action);
  }
  return s;
}

describe("AI setup phases", () => {
  it("drafts, then customizes and confirms with legal actions", () => {
    let s = createGame(3);
    while (s.phase === "draft") {
      const player = currentDrafter(s) ?? 0;
      const actions = chooseActions(s, player);
      expect(actions).toHaveLength(1);
      s = play(s, player);
    }
    expect(s.phase).toBe("customization");
    expect(s.draft.hands[0].items).toHaveLength(4);
    s = play(s, 0);
    expect(s.customizationReady[0]).toBe(true);
    // Every drafted card was given to a unit.
    const mine = s.units.filter((u) => u.owner === 0);
    expect(mine.filter((u) => u.items.weapon !== null)).toHaveLength(4);
    expect(mine.filter((u) => u.classId !== "trooper" && !u.isLeader)).toHaveLength(6);
    expect(chooseActions(s, 0)).toEqual([]);
    s = play(s, 1);
    expect(s.phase).toBe("play");
  });
});

describe("AI turns", () => {
  it("kills the enemy leader when it can", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 8, y: 2 }, itemId: "sniper" },
        { id: "boss", owner: 1, pos: { x: 8, y: 7 }, isLeader: true, hp: 2 },
      ],
    });
    for (const level of ["easy", "normal", "hard"] as const) {
      const after = play(s, 0, level);
      expect(after.winner).toBe(0);
    }
  });

  it("walks its leader onto the winning cell", () => {
    const s = sandbox({
      units: [
        { id: "boss0", owner: 0, pos: { x: 7, y: 6 }, isLeader: true },
        { id: "boss1", owner: 1, pos: { x: 2, y: 3 }, isLeader: true },
      ],
    });
    expect(play(s, 0).winner).toBe(0);
  });

  it("saves its leader from a lethal threat", () => {
    // The enemy sniper would kill the leader next turn: the AI must move it or block the line.
    const s = sandbox({
      units: [
        { id: "boss0", owner: 0, pos: { x: 8, y: 0 }, isLeader: true, hp: 5 },
        { id: "sn", owner: 1, pos: { x: 8, y: 6 }, itemId: "sniper" },
        { id: "boss1", owner: 1, pos: { x: 15, y: 7 }, isLeader: true },
      ],
      addLeaders: false,
    });
    const after = play(s, 0);
    expect(after.turn.player).toBe(1);
    const sniper = after.units.find((u) => u.id === "sn");
    const leader = after.units.find((u) => u.id === "boss0");
    if (!sniper || !leader) throw new Error("missing unit");
    const threat = getAttackOptions(after, sniper).some((o) =>
      o.hits.some((h) => h.id === "boss0"),
    );
    expect(threat).toBe(false);
  });

  it("takes a free kill rather than doing nothing", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 3, y: 3 }, itemId: "shotgun" },
        { id: "victim", owner: 1, pos: { x: 3, y: 4 }, hp: 3, itemId: "rifle" },
      ],
    });
    const after = play(s, 0);
    expect(after.units.some((u) => u.id === "victim")).toBe(false);
  });
});

describe("AI vs AI", () => {
  it("plays full games with legal actions only", () => {
    for (const seed of [11, 12]) {
      let s = createGame(seed);
      s = { ...s, ruleset: { ...s.ruleset, rules: { ...s.ruleset.rules, maxTurns: 30 } } };
      let guard = 0;
      while (s.phase !== "ended" && guard++ < 500) {
        const player: PlayerId = playerToAct(s) ?? (s.customizationReady[0] ? 1 : 0);
        const actions = chooseActions(s, player, { level: "easy", seed });
        expect(actions.length).toBeGreaterThan(0);
        s = play(s, player, "easy");
      }
      expect(s.phase).toBe("ended");
    }
  });
});
