import { currentDrafter, type PlayerId } from "@game/engine";
import * as Phaser from "phaser";
import { CARD_W, createClassCard, createClassChip } from "../cards";
import { burst, tween } from "../fx";
import { session } from "../session";
import { COLORS, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoDraft } from "./auto";

const CARD_Y = 300;
const HAND_Y = [536, 604] as const;

export class DraftScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private fx!: Phaser.GameObjects.Container;
  private busy = false;

  constructor() {
    super("draft");
  }

  create() {
    this.root = this.add.container(0, 0);
    this.fx = this.add.container(0, 0);
    this.busy = false;
    this.renderDraft();
  }

  private cardX(index: number, total: number): number {
    const gap = 22;
    const width = total * CARD_W + (total - 1) * gap;
    return (GAME_WIDTH - width) / 2 + CARD_W / 2 + index * (CARD_W + gap);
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
    const total = state.ruleset.draft.cardsPerPlayer * 2;

    add(
      addText(this, GAME_WIDTH / 2, 34, "Draft des classes", 32, COLORS.text, true).setOrigin(0.5),
    );
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        76,
        `${playerName(drafter)} choisit une carte  ·  choix ${state.draft.picksMade + 1}/${total}`,
        22,
        COLORS.playerText[drafter],
        true,
      ).setOrigin(0.5),
    );

    const classIds = Object.keys(state.draft.pool);
    classIds.forEach((classId, i) => {
      const left = state.draft.pool[classId] ?? 0;
      const x = this.cardX(i, classIds.length);
      const card = add(
        createClassCard(this, state.content, classId, x, CARD_Y, {
          count: left,
          borderColor: left > 0 ? COLORS.player[drafter] : undefined,
          dimmed: left === 0,
        }),
      );
      if (left === 0) return;
      card.setInteractive({ useHandCursor: true });
      card.on("pointerover", () =>
        this.tweens.add({ targets: card, y: CARD_Y - 8, duration: 120 }),
      );
      card.on("pointerout", () =>
        this.tweens.add({ targets: card, y: CARD_Y, scale: 1, duration: 120 }),
      );
      card.on("pointerdown", () => card.setScale(0.97));
      card.on("pointerup", () => void this.pick(drafter, classId, card));
    });

    for (const p of [0, 1] as const) {
      const counts: Record<string, number> = {};
      for (const c of state.draft.hands[p]) counts[c] = (counts[c] ?? 0) + 1;
      add(
        addText(
          this,
          40,
          HAND_Y[p],
          `${playerName(p)}\n${state.draft.hands[p].length}/${state.ruleset.draft.cardsPerPlayer}`,
          17,
          COLORS.playerText[p],
          true,
        ).setOrigin(0, 0.5),
      );
      Object.entries(counts).forEach(([classId, n], i) => {
        add(
          createClassChip(
            this,
            classId,
            `${state.content.classes[classId]?.name ?? classId} ×${n}`,
            260 + i * 182,
            HAND_Y[p],
          ),
        );
      });
    }

    add(
      addButton(
        this,
        GAME_WIDTH - 130,
        680,
        "Finir au hasard",
        () => {
          if (this.busy) return;
          autoDraft(s);
          this.renderDraft();
        },
        { width: 220, height: 48, fontSize: 18, color: 0x0f766e },
      ),
    );
  }

  /** The picked card flies to the player's hand, then the draft continues. */
  private async pick(player: PlayerId, classId: string, card: Phaser.GameObjects.Container) {
    if (this.busy) return;
    this.busy = true;
    const s = session();
    const hand = s.state.draft.hands[player];
    const distinct = new Set(hand);
    const index = distinct.has(classId) ? [...distinct].indexOf(classId) : distinct.size;
    s.apply({ type: "draftPick", player, classId });

    // A copy of the card flies away; the original stays (the pool still has copies).
    const ghost = createClassCard(this, s.state.content, classId, card.x, card.y, {
      borderColor: COLORS.player[player],
    });
    this.fx.add(ghost);
    burst(this, this.fx, card.x, card.y, {
      tint: [COLORS.player[player], 0xffffff],
      count: 18,
      speed: 220,
      scale: 0.4,
    });
    await tween(this, {
      targets: ghost,
      x: 260 + index * 182,
      y: HAND_Y[player],
      scale: 0.22,
      alpha: 0.6,
      duration: 380,
      ease: "Cubic.easeIn",
    });
    ghost.destroy();
    this.busy = false;
    this.renderDraft();
  }
}
