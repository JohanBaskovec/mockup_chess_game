import { defaultContent } from "@game/content";
import { describe, expect, it } from "vitest";
import { getMovementPattern } from "../src";

const pattern = (classId: string, radius = 3) => {
  const c = defaultContent.classes[classId];
  if (!c) throw new Error(classId);
  return getMovementPattern(c, radius)
    .map(([x, y]) => `${x},${y}`)
    .sort();
};

describe("getMovementPattern", () => {
  it("lists the 8 neighbours of a one-step mover", () => {
    expect(pattern("trooper")).toHaveLength(8);
  });

  it("clips slides to the radius", () => {
    expect(pattern("scout", 3)).toHaveLength(24);
    expect(pattern("scout", 2)).toHaveLength(16);
  });

  it("includes jumps and forward-only slides in the player's frame", () => {
    expect(pattern("paratrooper")).toContain("1,2");
    expect(pattern("paratrooper")).not.toContain("1,1");
    const assault = pattern("assault");
    expect(assault).toContain("0,3");
    expect(assault).not.toContain("0,-2");
  });
});
