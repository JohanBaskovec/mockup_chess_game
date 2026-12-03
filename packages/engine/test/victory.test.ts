import { describe, expect, it } from "vitest";
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  getLegalActions,
  nextInt,
  playerToAct,
  replay,
} from "../src";
import { sandbox } from "./helpers";

describe("victory", () => {
  it("is won by killing the enemy leader", () => {
    const s = sandbox({
      units: [
        { id: "a", owner: 0, pos: { x: 8, y: 2 }, itemId: "sniper" },
        { id: "boss", owner: 1, pos: { x: 8, y: 7 }, isLeader: true, hp: 2 },
      ],
    });
    const after = applyAction(s, {
      type: "attack",
      player: 0,
      unitId: "a",
      target: { x: 8, y: 7 },
    });
    expect(after.phase).toBe("ended");
    expect(after.winner).toBe(0);
    expect(after.winReason).toBe("leaderKilled");
    expect(() => applyAction(after, { type: "resign", player: 1 })).toThrow(/over/);
  });

  it("is won by bringing your leader to the enemy leader's starting cell", () => {
    const s = sandbox({
      units: [
        { id: "boss0", owner: 0, pos: { x: 8, y: 6 }, isLeader: true },
        { id: "boss1", owner: 1, pos: { x: 2, y: 4 }, isLeader: true },
      ],
    });
    const after = applyAction(s, { type: "move", player: 0, unitId: "boss0", to: { x: 8, y: 7 } });
    expect(after.winner).toBe(0);
    expect(after.winReason).toBe("leaderReachedEnemyStart");
  });

  it("does not count other units reaching that cell", () => {
    const s = sandbox({
      units: [
        { id: "t", owner: 0, pos: { x: 8, y: 6 } },
        { id: "boss1", owner: 1, pos: { x: 2, y: 4 }, isLeader: true },
      ],
    });
    expect(applyAction(s, { type: "move", player: 0, unitId: "t", to: { x: 8, y: 7 } }).phase).toBe(
      "play",
    );
  });

  it("loses your own leader to friendly fire", () => {
    const s = sandbox({
      rules: { friendlyFire: true },
      units: [
        { id: "a", owner: 0, pos: { x: 8, y: 2 }, itemId: "shotgun" },
        { id: "boss0", owner: 0, pos: { x: 9, y: 3 }, isLeader: true, hp: 1 },
        { id: "t", owner: 1, pos: { x: 8, y: 3 } },
      ],
    });
    const after = applyAction(s, {
      type: "attack",
      player: 0,
      unitId: "a",
      target: { x: 8, y: 3 },
    });
    expect(after.winner).toBe(1);
  });

  it("supports resignation and an optional turn limit", () => {
    const s = sandbox();
    expect(applyAction(s, { type: "resign", player: 0 }).winner).toBe(1);

    let limited = sandbox({ rules: { maxTurns: 1 } });
    limited = applyAction(limited, {
      type: "move",
      player: 0,
      unitId: "leader0",
      to: { x: 8, y: 1 },
    });
    limited = applyAction(limited, { type: "endTurn", player: 0 });
    expect(limited.phase).toBe("ended");
    expect(limited.winner).toBeNull();
    expect(limited.winReason).toBe("turnLimit");
  });
});

/** Plays random legal actions from a fresh game. */
function randomGame(seed: number, maxActions: number): { state: GameState; actions: Action[] } {
  let state = createGame(seed);
  let rng = seed;
  const actions: Action[] = [];
  for (let i = 0; i < maxActions && state.phase !== "ended"; i++) {
    const player = playerToAct(state) ?? (state.customizationReady[0] ? 1 : 0);
    // Avoid resigning, and confirm customization quickly.
    let legal = getLegalActions(state, player).filter((a) => a.type !== "resign");
    if (state.phase === "customization" && i % 3 === 0) {
      legal = legal.filter((a) => a.type === "confirmCustomization");
    }
    const [index, next] = nextInt(rng, legal.length);
    rng = next;
    const action = legal[index];
    if (!action) throw new Error(`no legal action in phase ${state.phase}`);
    state = applyAction(state, action);
    actions.push(action);
  }
  return { state, actions };
}

describe("full games", () => {
  it("only produces legal actions that apply cleanly, and replays identically", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { state, actions } = randomGame(seed, 600);
      expect(state.phase === "play" || state.phase === "ended").toBe(true);
      expect(replay(seed, actions)).toEqual(state);
      for (const u of state.units) expect(u.hp).toBeGreaterThan(0);
    }
  });
});
