import {
  actionPointsForTurn,
  buildIndex,
  carriedItems,
  enemyLeaderStart,
  type GameState,
  getAttackOptions,
  getMoveTargets,
  otherPlayer,
  type PlayerId,
  samePos,
  type Unit,
} from "@game/engine";
import { classValue, itemValue } from "./values";

/** Score of a won game. Scores in (-WIN, WIN) are heuristic. */
export const WIN = 1_000_000;
/** A win the next player to move can force on their turn (almost a win). */
const FORCED = WIN / 10;

const HP_VALUE = 4;
const LEADER_BASE = 150;
const LEADER_HP_VALUE = 20;
const TROOP_PROGRESS = 0.6;
const LEADER_PROGRESS = 1.5;
/** Share of the next mover's possible gains counted now (they may not all happen). */
const THREAT_WEIGHT = 0.6;

/** What a unit is worth: HP, class and carried items. */
export function unitWorth(state: GameState, unit: Unit): number {
  if (unit.isLeader) return LEADER_BASE + unit.hp * LEADER_HP_VALUE;
  const unitClass = state.content.classes[unit.classId];
  let items = 0;
  for (const id of carriedItems(unit)) items += itemValue(state.content.items[id]);
  return 12 + unit.hp * HP_VALUE + (unitClass ? classValue(unitClass) * 0.5 : 0) + items * 1.2;
}

/**
 * Static evaluation of `state` from `me`'s point of view, assuming `nextMover` plays next with a
 * full turn. Material, progress towards the enemy, and the attacks the next mover can make
 * right away (including a kill on the enemy leader or a leader reaching the winning cell).
 */
export function evaluate(state: GameState, me: PlayerId, nextMover: PlayerId): number {
  if (state.phase === "ended") {
    if (state.winner === null) return 0;
    return state.winner === me ? WIN : -WIN;
  }
  const index = buildIndex(state);
  let score = 0;
  for (const u of state.units) {
    const sign = u.owner === me ? 1 : -1;
    score += sign * unitWorth(state, u);
    const progress = u.owner === 0 ? u.pos.y : state.height - 1 - u.pos.y;
    score += sign * (u.isLeader ? LEADER_PROGRESS : TROOP_PROGRESS) * progress;
  }

  // Immediate threats of the next mover.
  const moverSign = nextMover === me ? 1 : -1;
  const victimSide = otherPlayer(nextMover);
  const bestOnVictim = new Map<string, number>();
  const leaderHits: number[] = [];
  for (const u of state.units) {
    if (u.owner !== nextMover) continue;
    let onLeader = 0;
    for (const option of getAttackOptions(state, u, index)) {
      for (const hit of option.hits) {
        if (hit.kind !== "unit") continue;
        const victim = index.units[hit.pos.y * state.width + hit.pos.x];
        if (!victim || victim.owner !== victimSide) continue;
        if (victim.isLeader) onLeader = Math.max(onLeader, hit.damage);
        bestOnVictim.set(victim.id, Math.max(bestOnVictim.get(victim.id) ?? 0, hit.damage));
      }
    }
    if (onLeader > 0) leaderHits.push(onLeader);
  }
  const attacks = actionPointsForTurn(state, state.turn.number + 1);
  const victimLeader = state.units.find((u) => u.owner === victimSide && u.isLeader);
  if (victimLeader) {
    leaderHits.sort((a, b) => b - a);
    const total = leaderHits.slice(0, attacks).reduce((sum, d) => sum + d, 0);
    if (total >= victimLeader.hp) return moverSign * FORCED;
  }
  const moverLeader = state.units.find((u) => u.owner === nextMover && u.isLeader);
  if (moverLeader) {
    const goal = enemyLeaderStart(state, nextMover);
    if (getMoveTargets(state, moverLeader, index).some((p) => samePos(p, goal))) {
      return moverSign * FORCED;
    }
  }
  const gains: number[] = [];
  for (const [id, damage] of bestOnVictim) {
    const victim = state.units.find((u) => u.id === id);
    if (!victim) continue;
    gains.push(
      damage >= victim.hp
        ? unitWorth(state, victim)
        : damage * (victim.isLeader ? LEADER_HP_VALUE : HP_VALUE),
    );
  }
  gains.sort((a, b) => b - a);
  score += moverSign * THREAT_WEIGHT * gains.slice(0, attacks).reduce((sum, g) => sum + g, 0);
  return score;
}
