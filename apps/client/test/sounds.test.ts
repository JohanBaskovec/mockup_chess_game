import { defaultContent } from "@game/content";
import { describe, expect, it } from "vitest";
import { obstacleSounds, weaponSound } from "../src/audio";
import { RECIPES, renderSound, type SoundKey } from "../src/audio/sounds";

const SAMPLE_RATE = 44100;

describe("synthesized sounds", () => {
  for (const key of Object.keys(RECIPES) as SoundKey[]) {
    it(`${key}: audible, never clipping, silent at the end`, () => {
      const samples = renderSound(key, SAMPLE_RATE);
      let peak = 0;
      for (const v of samples) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(samples[samples.length - 1] ?? 0)).toBeLessThan(0.02);
    });
  }

  it("is the same every time", () => {
    expect(renderSound("rifle", SAMPLE_RATE)).toEqual(renderSound("rifle", SAMPLE_RATE));
  });
});

describe("sound choice", () => {
  it("gives every weapon of the content a sound, and guesses one for new weapons", () => {
    for (const item of Object.values(defaultContent.items)) {
      if (item.kind === "weapon")
        expect(RECIPES).toHaveProperty(weaponSound(defaultContent, item.id));
    }
    const shotgun = defaultContent.items.shotgun;
    if (!shotgun) throw new Error("shotgun missing");
    const content = {
      ...defaultContent,
      items: { ...defaultContent.items, blunderbuss: { ...shotgun, id: "blunderbuss" } },
    };
    expect(weaponSound(content, "blunderbuss")).toBe("shotgun");
    expect(weaponSound(content, "unknown")).toBe("rifle");
  });

  it("falls back to concrete for unknown obstacles", () => {
    expect(obstacleSounds("crate")).toEqual({ hit: "hitWood", destroyed: "breakWood" });
    expect(obstacleSounds("bunker")).toEqual({ hit: "hitConcrete", destroyed: "breakConcrete" });
  });
});
