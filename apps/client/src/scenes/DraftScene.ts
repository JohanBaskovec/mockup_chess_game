import {
  type CardKind,
  currentDrafter,
  type Hand,
  type PlayerId,
  picksLeft,
  picksPerPlayer,
} from "@game/engine";
import * as Phaser from "phaser";
import { sfx } from "../audio";
import { CARD_W, createClassCard, createClassChip, createItemCard, createItemChip } from "../cards";
import { burst, tween } from "../fx";
import { session } from "../session";
import { COLORS, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoDraft } from "./auto";

const CARD_SCALE = 0.62;
const ROW_Y: Record<CardKind, number> = { class: 196, item: 420 };
const HAND_Y = [586, 648] as const;
const TOKEN_X = 330;
const TOKEN_W = 78;

interface Token {
  kind: CardKind;
  id: string;
  count: number;
}

/** Distinct cards of a hand, classes first, with their number of copies. */
function tokens(hand: Hand): Token[] {
  const out: Token[] = [];
  for (const [kind, ids] of [
    ["class", hand.classes],
    ["item", hand.items],
  ] as const) {
    for (const id of ids) {
      const t = out.find((x) => x.kind === kind && x.id === id);
      if (t) t.count += 1;
      else out.push({ kind, id, count: 1 });
    }
  }
  return out;
}

export class DraftScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private fx!: Phaser.GameObjects.Container;
  private busy = false;
  /** Cards on screen, by `kind:id`, so that the AI's pick can be animated. */
  private cards = new Map<string, Phaser.GameObjects.Container>();

  constructor() {
    super("draft");
  }

  create() {
    this.root = this.add.container(0, 0);
    this.fx = this.add.container(0, 0);
    this.busy = false;
    const unsubscribe = session().onUpdate(() => {
      if (!this.busy) this.renderDraft();
    });
    this.events.once("shutdown", unsubscribe);
    this.renderDraft();
  }

  private cardX(index: number, total: number): number {
    const w = CARD_W * CARD_SCALE;
    const gap = 16;
    const width = total * w + (total - 1) * gap;
    return 90 + (GAME_WIDTH - 90 - width) / 2 + w / 2 + index * (w + gap);
  }

  private renderDraft() {
    const s = session();
    const state = s.state;
    if (state.phase !== "draft") {
      this.scene.start("customization");
      return;
    }
    this.root.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.root.add(o);
      return o;
    };
    const drafter = currentDrafter(state) as PlayerId;
    const remoteTurn = s.isRemote(drafter);
    this.cards.clear();
    const { draft } = state.ruleset;
    const total = picksPerPlayer(state) * 2;

    add(addText(this, GAME_WIDTH / 2, 26, "Draft", 30, COLORS.text, true).setOrigin(0.5));
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        62,
        `${playerName(drafter)} ${remoteTurn ? "réfléchit…" : "choisit une carte"}  ·  choix ${state.draft.picksMade + 1}/${total}`,
        21,
        COLORS.playerText[drafter],
        true,
      ).setOrigin(0.5),
    );

    const rows: { kind: CardKind; label: string; pool: Record<string, number> }[] = [
      { kind: "class", label: "Classes", pool: state.draft.pool.classes },
      { kind: "item", label: "Armes", pool: state.draft.pool.items },
    ];
    for (const row of rows) {
      const y = ROW_Y[row.kind];
      const open = picksLeft(state, drafter, row.kind) > 0;
      const quota = row.kind === "class" ? draft.classCardsPerPlayer : draft.itemCardsPerPlayer;
      add(addText(this, 70, y - 14, row.label, 22, COLORS.text, true).setOrigin(0.5));
      add(
        addText(
          this,
          70,
          y + 14,
          open ? `encore ${picksLeft(state, drafter, row.kind)}/${quota}` : "complet",
          14,
          open ? COLORS.muted : "#fca5a5",
        ).setOrigin(0.5),
      );
      const ids = Object.keys(row.pool);
      ids.forEach((id, i) => {
        const left = row.pool[id] ?? 0;
        const available = left > 0 && open;
        const x = this.cardX(i, ids.length);
        const create = row.kind === "class" ? createClassCard : createItemCard;
        const card = add(
          create(this, state.content, id, x, y, {
            count: left,
            borderColor: available ? COLORS.player[drafter] : undefined,
            dimmed: !available,
          }).setScale(CARD_SCALE),
        );
        this.cards.set(`${row.kind}:${id}`, card);
        if (!available || remoteTurn) return;
        card.setInteractive({ useHandCursor: true });
        card.on("pointerover", () => this.tweens.add({ targets: card, y: y - 6, duration: 120 }));
        card.on("pointerout", () =>
          this.tweens.add({ targets: card, y, scale: CARD_SCALE, duration: 120 }),
        );
        card.on("pointerdown", () => card.setScale(CARD_SCALE * 0.97));
        card.on("pointerup", () => void this.pick(drafter, row.kind, id, card));
      });
    }

    for (const p of [0, 1] as const) {
      const hand = state.draft.hands[p];
      add(
        addText(
          this,
          40,
          HAND_Y[p],
          `${playerName(p)}\nclasses ${hand.classes.length}/${draft.classCardsPerPlayer} · armes ${hand.items.length}/${draft.itemCardsPerPlayer}`,
          15,
          COLORS.playerText[p],
          true,
        ).setOrigin(0, 0.5),
      );
      tokens(hand).forEach((t, i) => {
        const create = t.kind === "class" ? createClassChip : createItemChip;
        add(
          create(this, t.id, `×${t.count}`, this.tokenX(i), HAND_Y[p], {
            width: TOKEN_W - 6,
            height: 46,
          }),
        );
      });
    }

    const status = s.status();
    if (status) add(addText(this, GAME_WIDTH / 2, 92, status, 15, "#fde68a").setOrigin(0.5));
    if (!s.online)
      add(
        addButton(
          this,
          GAME_WIDTH - 120,
          686,
          "Finir au hasard",
          () => {
            if (this.busy) return;
            autoDraft(s);
            this.renderDraft();
          },
          { width: 200, height: 44, fontSize: 17, color: 0x0f766e },
        ),
      );
    if (remoteTurn && !this.busy) void this.remotePick();
  }

  private async remotePick() {
    this.busy = true;
    const s = session();
    const [action] = await s.remoteActions();
    this.busy = false;
    if (!this.scene.isActive()) return;
    if (action?.type !== "draftPick") {
      // The game was replaced meanwhile (reconnection): look at it again.
      this.renderDraft();
      return;
    }
    const card = this.cards.get(`${action.kind}:${action.id}`);
    if (card) await this.pick(action.player, action.kind, action.id, card);
  }

  private tokenX(index: number): number {
    return TOKEN_X + index * TOKEN_W;
  }

  /** The picked card flies to the player's hand, then the draft continues. */
  private async pick(
    player: PlayerId,
    kind: CardKind,
    id: string,
    card: Phaser.GameObjects.Container,
  ) {
    if (this.busy) return;
    this.busy = true;
    const s = session();
    s.apply({ type: "draftPick", player, kind, id });
    sfx.play("card", { vary: 0.05 });
    const index = tokens(s.state.draft.hands[player]).findIndex(
      (t) => t.kind === kind && t.id === id,
    );

    // A copy of the card flies away; the original stays (the pool may still have copies).
    const create = kind === "class" ? createClassCard : createItemCard;
    const ghost = create(this, s.state.content, id, card.x, card.y, {
      borderColor: COLORS.player[player],
    }).setScale(CARD_SCALE);
    this.fx.add(ghost);
    burst(this, this.fx, card.x, card.y, {
      tint: [COLORS.player[player], 0xffffff],
      count: 18,
      speed: 220,
      scale: 0.4,
    });
    await tween(this, {
      targets: ghost,
      x: this.tokenX(index),
      y: HAND_Y[player],
      scale: 0.15,
      alpha: 0.6,
      duration: 380,
      ease: "Cubic.easeIn",
    });
    ghost.destroy();
    this.busy = false;
    this.renderDraft();
  }
}
