import { defaultContent, defaultRuleset, parseContent, parseRuleset } from "@game/content";
import { describe, expect, it } from "vitest";
import { createGame, leaderStart } from "../src";

describe("content", () => {
  it("ships valid default data", () => {
    expect(Object.keys(defaultContent.classes)).toContain(defaultRuleset.rules.defaultClassId);
    expect(defaultRuleset.board.width).toBe(11);
    expect(defaultRuleset.board.height).toBe(11);
    expect(defaultRuleset.draft.classCardsPerPlayer).toBe(6);
    expect(defaultRuleset.draft.itemCardsPerPlayer).toBe(4);
    for (const c of Object.values(defaultContent.classes)) expect(c.ability.name).toBeTruthy();
  });

  it("rejects a weapon whose damage does not cover its range", () => {
    expect(() =>
      parseContent({
        classes: [],
        obstacles: [],
        items: [
          {
            kind: "weapon",
            id: "bad",
            name: "Bad",
            shortName: "B",
            description: "",
            attack: {
              targeting: "free",
              minRange: 1,
              maxRange: 5,
              damage: [{ maxDistance: 2, amount: 1 }],
              spread: 0,
            },
          },
        ],
      }),
    ).toThrow(/cover maxRange/);
  });

  it("rejects an even board width and unknown ids", () => {
    const even = { ...defaultRuleset, board: { ...defaultRuleset.board, width: 16 } };
    expect(() => parseRuleset(even, defaultContent)).toThrow(/odd/);
    const unknown = {
      ...defaultRuleset,
      draft: { ...defaultRuleset.draft, pool: { classes: { ghost: 30 }, items: { medkit: 30 } } },
    };
    expect(() => parseRuleset(unknown, defaultContent)).toThrow(/unknown class "ghost"/);
    expect(() => parseRuleset(unknown, defaultContent)).toThrow(/consumable "medkit"/);
    const tooMany = {
      ...defaultRuleset,
      draft: { ...defaultRuleset.draft, classCardsPerPlayer: 11 },
    };
    expect(() => parseRuleset(tooMany, defaultContent)).toThrow(/exceeds units/);
  });
});

describe("createGame", () => {
  const game = createGame(42);
  const { width, height } = game;

  it("puts one leader in the middle and 5 troops on each side, on each home row", () => {
    for (const owner of [0, 1] as const) {
      const units = game.units.filter((u) => u.owner === owner);
      expect(units).toHaveLength(11);
      const row = owner === 0 ? 0 : height - 1;
      expect(units.every((u) => u.pos.y === row)).toBe(true);
      const leaders = units.filter((u) => u.isLeader);
      expect(leaders).toHaveLength(1);
      expect(leaders[0]?.pos).toEqual(leaderStart(owner, width, height));
      expect(leaders[0]?.pos.x).toBe(5);
      expect(units.filter((u) => !u.isLeader).every((u) => u.classId === "trooper")).toBe(true);
    }
  });

  it("starts with the draft", () => {
    expect(game.phase).toBe("draft");
    expect(game.draft.pool).toEqual(defaultRuleset.draft.pool);
    expect(game.turn).toEqual({ player: 0, number: 1, actionPoints: 2, activity: {} });
  });

  it("places the configured number of obstacles and items", () => {
    const obstacleCount = defaultRuleset.board.obstacles.reduce((n, o) => n + o.count, 0);
    const itemCount = defaultRuleset.board.items.reduce((n, o) => n + o.count, 0);
    expect(game.obstacles).toHaveLength(obstacleCount);
    expect(game.groundItems).toHaveLength(itemCount);
  });

  it("keeps home rows (and the rows in front for obstacles) clear, never stacks at setup", () => {
    for (const o of game.obstacles) {
      expect(o.pos.y).toBeGreaterThanOrEqual(2);
      expect(o.pos.y).toBeLessThanOrEqual(height - 3);
    }
    const cells = new Set<string>();
    for (const thing of [...game.obstacles, ...game.groundItems]) {
      expect(thing.pos.y).toBeGreaterThanOrEqual(1);
      expect(thing.pos.y).toBeLessThanOrEqual(height - 2);
      const key = `${thing.pos.x},${thing.pos.y}`;
      expect(cells.has(key)).toBe(false);
      cells.add(key);
    }
  });

  it("is symmetric by 180° rotation", () => {
    const mirror = (p: { x: number; y: number }) => `${width - 1 - p.x},${height - 1 - p.y}`;
    const obstacles = new Map(game.obstacles.map((o) => [`${o.pos.x},${o.pos.y}`, o.typeId]));
    for (const o of game.obstacles) expect(obstacles.get(mirror(o.pos))).toBe(o.typeId);
    const items = new Map(game.groundItems.map((g) => [`${g.pos.x},${g.pos.y}`, g.itemId]));
    for (const g of game.groundItems) expect(items.get(mirror(g.pos))).toBe(g.itemId);
  });

  it("is deterministic for a seed and varies between seeds", () => {
    const again = createGame(42);
    expect(again.obstacles).toEqual(game.obstacles);
    expect(again.groundItems).toEqual(game.groundItems);
    expect(createGame(43).groundItems).not.toEqual(game.groundItems);
  });
});
