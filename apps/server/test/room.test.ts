import { chooseActions } from "@game/ai";
import { type Action, currentDrafter } from "@game/engine";
import { describe, expect, it } from "vitest";
import { Room } from "../src/room";

function newRoom() {
  return Room.create("ABC234", 42);
}

/** Plays the whole draft through the room, with the AI's picks. */
function draft(room: Room) {
  while (room.state.phase === "draft") {
    const player = currentDrafter(room.state) ?? 0;
    const [pick] = chooseActions(room.state, player);
    if (!pick) throw new Error("no pick");
    room.handleAction(player, pick);
  }
}

describe("Room", () => {
  it("seats the first two tokens, keeps them across reconnections, then adds spectators", () => {
    const room = newRoom();
    expect(room.join("token-a")).toBe(0);
    expect(room.join("token-b")).toBe(1);
    expect(room.join("token-a")).toBe(0);
    expect(room.join("token-c")).toBeNull();
    expect(room.data.tokens).toEqual(["token-a", "token-b"]);
  });

  it("broadcasts accepted actions and rejects others with a resync", () => {
    const room = newRoom();
    const pick: Action = { type: "draftPick", player: 0, kind: "class", id: "scout" };
    expect(room.handleAction(0, pick)).toEqual([
      { to: "all", message: { type: "action", action: pick } },
    ]);
    expect(room.data.actions).toEqual([pick]);

    // Out of turn: the engine refuses it.
    const outOfTurn: Action = { type: "draftPick", player: 0, kind: "class", id: "scout" };
    const refused = room.handleAction(0, outOfTurn);
    expect(refused[0]).toMatchObject({ to: 0, message: { type: "error" } });
    expect(refused[1]).toMatchObject({ to: 0, message: { type: "sync", seed: 42 } });
    expect(room.data.actions).toHaveLength(1);

    // Playing for the other seat, or as a spectator.
    const forOther: Action = { type: "draftPick", player: 1, kind: "class", id: "scout" };
    expect(room.handleAction(0, forOther)[0]).toMatchObject({ message: { type: "error" } });
    expect(room.handleAction(null, forOther)[0]).toMatchObject({ message: { type: "error" } });
    expect(room.data.actions).toHaveLength(1);
  });

  it("hides the opponent's placements until both players are ready", () => {
    const room = newRoom();
    draft(room);
    expect(room.state.phase).toBe("customization");

    const assign: Action = { type: "assignClass", player: 0, unitId: "p0-0", classId: null };
    const out = room.handleAction(0, assign);
    expect(out).toEqual([
      { to: 0, message: { type: "action", action: assign } },
      { to: "all", message: { type: "ready", customizationReady: [false, false] } },
    ]);
    expect(room.visibleActions(0)).toContainEqual(assign);
    expect(room.visibleActions(1)).not.toContainEqual(assign);
    expect(room.visibleActions(null)).not.toContainEqual(assign);

    room.handleAction(0, { type: "confirmCustomization", player: 0 });
    const welcome = room.welcome(1, [true, true]);
    expect(welcome).toMatchObject({ seat: 1, customizationReady: [true, false] });

    const start = room.handleAction(1, { type: "confirmCustomization", player: 1 });
    expect(room.state.phase).toBe("play");
    expect(start).toEqual([
      { to: "all", message: { type: "sync", seed: 42, actions: room.data.actions } },
    ]);
    expect(room.visibleActions(1)).toContainEqual(assign);
  });

  it("rebuilds the same game from its stored data", () => {
    const room = newRoom();
    draft(room);
    const copy = new Room(structuredClone(room.data));
    expect(copy.state).toEqual(room.state);
  });
});
