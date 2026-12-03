import { defaultRuleset } from "@game/content";
import { GAME_HEIGHT, GAME_WIDTH } from "../theme";

const MARGIN = 24;
/** Square area on the left of the screen that holds the board. */
const BOARD_AREA = GAME_HEIGHT - MARGIN * 2;
const { width, height } = defaultRuleset.board;

/** Board placement shared by the scenes that show it: on the left, as large as possible. */
export const BOARD_CELL = Math.floor(Math.min(BOARD_AREA / width, BOARD_AREA / height));
export const BOARD_X = MARGIN + (BOARD_AREA - width * BOARD_CELL) / 2;
export const BOARD_Y = MARGIN + (BOARD_AREA - height * BOARD_CELL) / 2;

/** Side panel on the right of the board. */
export const SIDE_X = MARGIN * 2 + BOARD_AREA;
export const SIDE_W = GAME_WIDTH - SIDE_X - MARGIN;
/** Bottom edge of the board, to align controls with it. */
export const BOARD_BOTTOM = BOARD_Y + height * BOARD_CELL;
