/** Entry point bundled by `scripts/balance.mjs` (Node), which runs games in worker threads. */
export { defaultContent } from "@game/content";
export { type DraftMode, type GameConfig, type GameRecord, playGame } from "./game";
export { aggregate, type Report, renderMarkdown } from "./stats";
