import { defaultContent } from "@game/content";
import { describe, expect, it } from "vitest";
import type { GameConfig, GameRecord, UnitRecord } from "../sim/balance/game";
import { aggregate, renderMarkdown, wilson } from "../sim/balance/stats";

const CONFIG: GameConfig = { levels: ["normal", "normal"], draft: "random", maxTurns: 120 };
const CLASSES = ["scout", "heavy", "ranger"];
const WEAPONS = ["rifle", "smg", "sniper"];

function unit(owner: 0 | 1, classId: string, startWeapon: string | null): UnitRecord {
  return {
    owner,
    classId,
    isLeader: false,
    startWeapon,
    startArmor: null,
    armors: [],
    alive: true,
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    attacks: 0,
    abilityUses: 0,
  };
}

/** Synthetic games where only the number of scouts decides the winner (no games are played). */
function syntheticGames(n: number): GameRecord[] {
  let seed = 12345;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const side = (owner: 0 | 1) => {
    const classes = Array.from({ length: 3 }, () => CLASSES[Math.floor(random() * 3)] ?? "scout");
    const weapons = Array.from({ length: 2 }, () => WEAPONS[Math.floor(random() * 3)] ?? "rifle");
    return {
      hand: { classes, items: weapons },
      units: classes.map((c, i) => unit(owner, c, weapons[i] ?? null)),
    };
  };
  return Array.from({ length: n }, (_, g) => {
    const a = side(0);
    const b = side(1);
    const scouts = (s: typeof a) => s.hand.classes.filter((c) => c === "scout").length;
    const edge = scouts(a) - scouts(b);
    const winner = edge > 0 ? 0 : edge < 0 ? 1 : random() < 0.5 ? 0 : 1;
    return {
      seed: g,
      winner,
      reason: "leaderKilled",
      turns: 20,
      hands: [a.hand, b.hand],
      picks: [],
      units: [...a.units, ...b.units],
      weapons: {},
      pickups: {},
      obstaclesDestroyed: 0,
      healing: 0,
      thinkMs: 0,
      aiTurns: 0,
    } satisfies GameRecord;
  });
}

describe("balance statistics", () => {
  it("gives a Wilson interval around the observed rate", () => {
    const r = wilson(60, 100);
    expect(r.rate).toBe(0.6);
    expect(r.low).toBeGreaterThan(0.49);
    expect(r.low).toBeLessThan(0.51);
    expect(r.high).toBeGreaterThan(0.69);
    expect(r.high).toBeLessThan(0.7);
  });

  it("finds the card that wins games, and no effect for the others", () => {
    const report = aggregate(syntheticGames(1500), CONFIG, defaultContent, 1);
    const value = (id: string) => report.cards.find((c) => c.id === id);
    const scout = value("scout");
    expect(scout?.value).toBeGreaterThan(0.15);
    expect((scout?.value ?? 0) - (scout?.margin ?? 0)).toBeGreaterThan(0);
    for (const id of WEAPONS) {
      const w = value(id);
      expect(Math.abs(w?.value ?? 1)).toBeLessThan((w?.margin ?? 0) + 0.02);
    }
    // Values of a group are relative to its average.
    const classSum = CLASSES.reduce((sum, id) => sum + (value(id)?.value ?? 0), 0);
    expect(Math.abs(classSum)).toBeLessThan(1e-9);
    expect(renderMarkdown(report)).toContain("Éclaireur");
  });

  it("does not report card values without enough games", () => {
    const report = aggregate(syntheticGames(20), CONFIG, defaultContent, 1);
    expect(report.cards.every((c) => Number.isNaN(c.value))).toBe(true);
    expect(renderMarkdown(report)).toContain("pas assez de parties");
  });
});
