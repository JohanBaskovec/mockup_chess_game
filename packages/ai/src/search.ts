import {
  type Action,
  applyAction,
  type GameState,
  getLegalActions,
  otherPlayer,
  type PlayerId,
} from "@game/engine";
import { evaluate } from "./evaluate";

/** A sequence of actions played during one turn, and the position it leads to. */
export interface TurnLine {
  actions: Action[];
  state: GameState;
  score: number;
}

export interface SearchSettings {
  /** Positions kept at each step of the turn (beam search). */
  width: number;
  /** Best own lines checked against the opponent's reply. 0 = no look-ahead. */
  replyCandidates: number;
  /** Beam width used to guess the opponent's reply. */
  replyWidth: number;
  /** Random noise added to scores (weaker, less predictable play). */
  noise: number;
}

/** Identifies a position, to drop lines that reach the same one in a different order. */
function positionKey(s: GameState): string {
  let key = `${s.phase}${s.turn.player}${s.turn.actionPoints}|`;
  for (const u of s.units)
    key += `${u.id}${u.pos.x},${u.pos.y},${u.hp},${u.items.weapon},${u.items.armor},${u.items.utility},${u.abilityActive}|`;
  for (const o of s.obstacles) key += `${o.id}${o.hp}|`;
  return key + s.groundItems.length;
}

/**
 * Beam search over the actions `player` can chain during the current turn (action points).
 * Returns every line explored, best first. The empty line (end the turn now) is included.
 */
export function searchTurn(
  state: GameState,
  player: PlayerId,
  width: number,
  score: (s: GameState) => number,
): TurnLine[] {
  let frontier: TurnLine[] = [{ actions: [], state, score: score(state) }];
  const all: TurnLine[] = [...frontier];
  const seen = new Set<string>([positionKey(state)]);
  while (frontier.length > 0) {
    const children: TurnLine[] = [];
    for (const line of frontier) {
      const s = line.state;
      if (s.phase !== "play" || s.turn.player !== player) continue;
      for (const action of getLegalActions(s, player)) {
        if (action.type === "resign" || action.type === "endTurn") continue;
        const next = applyAction(s, action);
        const key = positionKey(next);
        if (seen.has(key)) continue;
        seen.add(key);
        children.push({ actions: [...line.actions, action], state: next, score: score(next) });
      }
    }
    children.sort((a, b) => b.score - a.score);
    frontier = children.slice(0, width);
    all.push(...frontier);
  }
  return all.sort((a, b) => b.score - a.score);
}

/** Ends the turn of `player` if it is still running. */
function finishTurn(state: GameState, player: PlayerId): GameState {
  if (state.phase === "play" && state.turn.player === player) {
    return applyAction(state, { type: "endTurn", player });
  }
  return state;
}

/**
 * Chooses the actions of `player`'s whole turn: the best lines of the turn are compared by the
 * position after the opponent's best guessed reply (a turn-level minimax). Always ends with
 * `endTurn` when the turn is not over by itself.
 */
export function planTurn(
  state: GameState,
  player: PlayerId,
  settings: SearchSettings,
  random: () => number,
): Action[] {
  const opponent = otherPlayer(player);
  const noisy = (value: number) => value + (random() - 0.5) * 2 * settings.noise;
  const own = searchTurn(state, player, settings.width, (s) =>
    noisy(evaluate(s, player, opponent)),
  );
  let best = own[0];
  if (settings.replyCandidates > 0) {
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const line of own.slice(0, settings.replyCandidates)) {
      const after = finishTurn(line.state, player);
      let value: number;
      if (after.phase !== "play") {
        value = evaluate(after, player, opponent);
      } else {
        const replies = searchTurn(after, opponent, settings.replyWidth, (s) =>
          evaluate(s, opponent, player),
        );
        const reply = replies[0];
        value = reply ? evaluate(finishTurn(reply.state, opponent), player, player) : line.score;
      }
      value = noisy(value);
      if (value > bestScore) {
        bestScore = value;
        best = line;
      }
    }
  }
  if (!best) return [{ type: "endTurn", player }];
  const actions = [...best.actions];
  if (best.state.phase === "play" && best.state.turn.player === player) {
    actions.push({ type: "endTurn", player });
  }
  return actions;
}
