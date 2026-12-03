import { currentDrafter, getLegalActions, type PlayerId } from "@game/engine";
import type { LocalSession } from "../session";

const random = <T>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** Finishes the draft with random picks (for quick testing). */
export function autoDraft(session: LocalSession) {
  for (;;) {
    const player = currentDrafter(session.state);
    if (player === null) return;
    const pick = random(
      getLegalActions(session.state, player).filter((a) => a.type === "draftPick"),
    );
    if (!pick) throw new Error("No draft pick available");
    session.apply(pick);
  }
}

/** Gives every remaining class card of `player` to a random troop, and item cards to random units. */
export function autoAssign(session: LocalSession, player: PlayerId) {
  const unitOf = (id: string) => session.state.units.find((u) => u.id === id);
  for (;;) {
    const options = getLegalActions(session.state, player).filter(
      (a) =>
        (a.type === "assignClass" &&
          a.classId !== null &&
          unitOf(a.unitId)?.classId === session.state.ruleset.rules.defaultClassId) ||
        (a.type === "assignItem" && a.itemId !== null && unitOf(a.unitId)?.itemId === null),
    );
    const choice = random(options);
    if (!choice) return;
    session.apply(choice);
  }
}
