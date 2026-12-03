import { defaultRuleset } from "@game/content";
import { GAME_WIDTH } from "../theme";

/** Board placement shared by the scenes that show it. */
export const BOARD_CELL = Math.min(64, Math.floor(1200 / defaultRuleset.board.width));
export const BOARD_X = (GAME_WIDTH - defaultRuleset.board.width * BOARD_CELL) / 2;
export const BOARD_Y = 88;
