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

/** Gives every remaining class card of `player` to a random troop. */
export function autoAssign(session: LocalSession, player: PlayerId) {
  for (;;) {
    const options = getLegalActions(session.state, player).filter(
      (a) =>
        a.type === "assignClass" &&
        a.classId !== null &&
        session.state.units.find((u) => u.id === a.unitId)?.classId ===
          session.state.ruleset.rules.defaultClassId,
    );
    const choice = random(options);
    if (!choice) return;
    session.apply(choice);
  }
}
