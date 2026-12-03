import {
  applyAction,
  createGame,
  type GameState,
  type PlayerId,
  playerToAct,
  type WinReason,
} from "@game/engine";
import { it } from "vitest";
import { type AiLevel, chooseActions } from "../src";

/**
 * AI vs AI games to measure balance (first-player advantage, game length, win reasons) and the
 * AI's thinking time. Settings come from environment variables:
 * SIM_GAMES (default 10), SIM_LEVEL0 / SIM_LEVEL1 (default normal), SIM_MAX_TURNS (default 120).
 */
const games = Number(process.env.SIM_GAMES ?? 10);
const levels: [AiLevel, AiLevel] = [
  (process.env.SIM_LEVEL0 as AiLevel) ?? "normal",
  (process.env.SIM_LEVEL1 as AiLevel) ?? "normal",
];
const maxTurns = Number(process.env.SIM_MAX_TURNS ?? 120);

it(`self-play: ${games} games, ${levels[0]} (P1) vs ${levels[1]} (P2)`, () => {
  const wins = [0, 0];
  let draws = 0;
  const reasons: Partial<Record<WinReason, number>> = {};
  const turns: number[] = [];
  const thinking: number[] = [];
  for (let g = 0; g < games; g++) {
    const base = createGame(1000 + g);
    let s: GameState = {
      ...base,
      ruleset: { ...base.ruleset, rules: { ...base.ruleset.rules, maxTurns } },
    };
    while (s.phase !== "ended") {
      const player: PlayerId = playerToAct(s) ?? (s.customizationReady[0] ? 1 : 0);
      const start = performance.now();
      const actions = chooseActions(s, player, { level: levels[player], seed: g });
      if (s.phase === "play") thinking.push(performance.now() - start);
      for (const action of actions) s = applyAction(s, action);
    }
    if (s.winner === null) draws++;
    else wins[s.winner] = (wins[s.winner] ?? 0) + 1;
    if (s.winReason) reasons[s.winReason] = (reasons[s.winReason] ?? 0) + 1;
    turns.push(s.turn.number);
  }
  const avg = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  thinking.sort((a, b) => a - b);
  console.log(
    [
      `Games: ${games}  (P1 ${levels[0]} vs P2 ${levels[1]}, limit ${maxTurns} turns)`,
      `Wins: P1 ${wins[0]}  P2 ${wins[1]}  draws ${draws}`,
      `Reasons: ${JSON.stringify(reasons)}`,
      `Turns per game: avg ${avg(turns).toFixed(1)}, min ${Math.min(...turns)}, max ${Math.max(...turns)}`,
      `AI time per turn: avg ${avg(thinking).toFixed(0)} ms, p95 ${thinking[Math.floor(thinking.length * 0.95)]?.toFixed(0)} ms, max ${thinking[thinking.length - 1]?.toFixed(0)} ms`,
    ].join("\n"),
  );
});
