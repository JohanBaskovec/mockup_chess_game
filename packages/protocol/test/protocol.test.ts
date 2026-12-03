import { describe, expect, it } from "vitest";
import { isGameCode, parseClientMessage } from "../src";

describe("protocol", () => {
  it("parses valid client messages", () => {
    expect(
      parseClientMessage(JSON.stringify({ type: "hello", version: 1, token: "abcdefgh12" })),
    ).toEqual({ type: "hello", version: 1, token: "abcdefgh12" });
    const move = { type: "move", player: 1, unitId: "p1-3", to: { x: 2, y: 9 } };
    expect(parseClientMessage(JSON.stringify({ type: "action", action: move }))).toEqual({
      type: "action",
      action: move,
    });
  });

  it("rejects malformed messages", () => {
    expect(parseClientMessage("not json")).toBeNull();
    expect(
      parseClientMessage(JSON.stringify({ type: "action", action: { type: "fly" } })),
    ).toBeNull();
    expect(
      parseClientMessage(
        JSON.stringify({ type: "action", action: { type: "endTurn", player: 2 } }),
      ),
    ).toBeNull();
    expect(
      parseClientMessage(JSON.stringify({ type: "hello", version: 1, token: "x" })),
    ).toBeNull();
  });

  it("recognizes game codes", () => {
    expect(isGameCode("ABC234")).toBe(true);
    expect(isGameCode("ABC23")).toBe(false);
    expect(isGameCode("ABCO23")).toBe(false);
  });
});
