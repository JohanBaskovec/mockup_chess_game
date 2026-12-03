import type { PlayerId } from "@game/engine";

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

export const FONT = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

export const COLORS = {
  background: 0x0f172a,
  panel: 0x1e293b,
  panelBorder: 0x334155,
  cellLight: 0x3b4a5e,
  cellDark: 0x2c394b,
  homeRow: [0x1e3a5f, 0x5f1e2a] as const,
  player: [0x3b82f6, 0xef4444] as const,
  playerText: ["#93c5fd", "#fca5a5"] as const,
  leaderRing: 0xfacc15,
  obstacle: { crate: 0x92400e, sandbags: 0xa16207, wall: 0x64748b } as Record<string, number>,
  item: 0xfde047,
  itemBg: 0xfef3c7,
  itemBorder: 0xd97706,
  move: 0x22d3ee,
  attack: 0xf43f5e,
  splash: 0xfb923c,
  selected: 0xffffff,
  text: "#e2e8f0",
  muted: "#94a3b8",
  button: 0x2563eb,
  buttonDisabled: 0x475569,
};

export const PLAYER_NAMES = ["Joueur Bleu", "Joueur Rouge"] as const;

let names: readonly [string, string] = PLAYER_NAMES;

/** Overrides the player names for the current game (e.g. against the AI). null = defaults. */
export function setPlayerNames(value: readonly [string, string] | null) {
  names = value ?? PLAYER_NAMES;
}

export function playerName(p: PlayerId): string {
  return names[p];
}
