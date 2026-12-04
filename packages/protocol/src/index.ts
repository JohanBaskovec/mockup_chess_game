import { SLOTS } from "@game/content";
import type { Action } from "@game/engine";
import { z } from "zod";

/**
 * Messages between the client and the game server (a Durable Object per game), sent as JSON
 * over a WebSocket. Bump the version when a message changes in an incompatible way.
 */
export const PROTOCOL_VERSION = 2;

const PlayerSchema = z.union([z.literal(0), z.literal(1)]);
const PosSchema = z.object({ x: z.number().int(), y: z.number().int() });
const IdSchema = z.string().min(1).max(64);

/** Shape of an engine action. Legality is checked by the engine, not here. */
export const ActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("draftPick"),
    player: PlayerSchema,
    kind: z.enum(["class", "item"]),
    id: IdSchema,
  }),
  z.object({
    type: z.literal("assignClass"),
    player: PlayerSchema,
    unitId: IdSchema,
    classId: IdSchema.nullable(),
  }),
  z.object({
    type: z.literal("assignItem"),
    player: PlayerSchema,
    unitId: IdSchema,
    slot: z.enum(SLOTS),
    itemId: IdSchema.nullable(),
  }),
  z.object({ type: z.literal("confirmCustomization"), player: PlayerSchema }),
  z.object({ type: z.literal("move"), player: PlayerSchema, unitId: IdSchema, to: PosSchema }),
  z.object({
    type: z.literal("attack"),
    player: PlayerSchema,
    unitId: IdSchema,
    target: PosSchema,
  }),
  z.object({ type: z.literal("useItem"), player: PlayerSchema, unitId: IdSchema }),
  z.object({ type: z.literal("useAbility"), player: PlayerSchema, unitId: IdSchema }),
  z.object({ type: z.literal("endTurn"), player: PlayerSchema }),
  z.object({ type: z.literal("resign"), player: PlayerSchema }),
]);

// Compile-time check that the schema matches the engine's Action type exactly.
type Equals<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const actionSchemaMatchesEngine: Equals<z.infer<typeof ActionSchema>, Action> = true;
void actionSchemaMatchesEngine;

export const ClientMessageSchema = z.discriminatedUnion("type", [
  /** First message after connecting. `token` identifies the player across reconnections. */
  z.object({
    type: z.literal("hello"),
    version: z.number().int(),
    token: z.string().min(8).max(128),
  }),
  z.object({ type: z.literal("action"), action: ActionSchema }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

/** Seat of a connection: a player, or null for a spectator. */
export type Seat = 0 | 1 | null;

export type ServerMessage =
  /**
   * Answer to `hello`: the game so far, as the seed and the actions this seat may see. During the
   * customization, the opponent's placements stay hidden until both players have confirmed.
   */
  | {
      type: "welcome";
      version: number;
      code: string;
      seat: Seat;
      seed: number;
      actions: Action[];
      connected: [boolean, boolean];
      customizationReady: [boolean, boolean];
    }
  /** An action accepted by the server (also sent back to its author). */
  | { type: "action"; action: Action }
  /** Replaces the whole game (start of the play phase, or after a rejected action). */
  | { type: "sync"; seed: number; actions: Action[] }
  | { type: "presence"; connected: [boolean, boolean] }
  /** Who has confirmed their customization (the placements themselves stay hidden). */
  | { type: "ready"; customizationReady: [boolean, boolean] }
  | { type: "error"; message: string };

/** Parses a client message, or returns null when it is not valid. */
export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const result = ClientMessageSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Characters of game codes: no 0/O, 1/I/L, easy to read aloud. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export function isGameCode(value: string): boolean {
  return value.length === CODE_LENGTH && [...value].every((c) => CODE_ALPHABET.includes(c));
}
