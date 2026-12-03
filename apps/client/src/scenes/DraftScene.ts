import { currentDrafter, type PlayerId } from "@game/engine";
import * as Phaser from "phaser";
import { describeMovement } from "../describe";
import { session } from "../session";
import { COLORS, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoDraft } from "./auto";

const CARD_W = 220;
const CARD_H = 300;

export class DraftScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;

  constructor() {
    super("draft");
  }

  create() {
    this.root = this.add.container(0, 0);
    this.renderDraft();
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
      addText(this, GAME_WIDTH / 2, 40, "Draft des classes", 34, COLORS.text, true).setOrigin(0.5),
    );
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        88,
        `${playerName(drafter)} choisit une carte  (choix ${state.draft.picksMade + 1}/${total})`,
        24,
        COLORS.playerText[drafter],
        true,
      ).setOrigin(0.5),
    );

    const classIds = Object.keys(state.draft.pool);
    const gap = 20;
    const startX =
      (GAME_WIDTH - (classIds.length * CARD_W + (classIds.length - 1) * gap)) / 2 + CARD_W / 2;
    classIds.forEach((classId, i) => {
      const unitClass = state.content.classes[classId];
      if (!unitClass) return;
      const left = state.draft.pool[classId] ?? 0;
      const x = startX + i * (CARD_W + gap);
      const y = 290;
      const card = add(
        this.add
          .rectangle(x, y, CARD_W, CARD_H, COLORS.panel)
          .setStrokeStyle(3, left > 0 ? COLORS.player[drafter] : COLORS.panelBorder),
      );
      const alpha = left > 0 ? 1 : 0.4;
      add(
        addText(this, x, y - 120, unitClass.name, 26, COLORS.text, true)
          .setOrigin(0.5)
          .setAlpha(alpha),
      );
      add(
        addText(this, x, y - 84, `${unitClass.maxHp} PV`, 22, "#4ade80", true)
          .setOrigin(0.5)
          .setAlpha(alpha),
      );
      add(
        addText(this, x, y - 50, describeMovement(unitClass), 16, COLORS.muted)
          .setOrigin(0.5, 0)
          .setAlign("center")
          .setWordWrapWidth(CARD_W - 24)
          .setAlpha(alpha),
      );
      add(
        addText(this, x, y + 30, unitClass.description, 15, COLORS.text)
          .setOrigin(0.5, 0)
          .setAlign("center")
          .setWordWrapWidth(CARD_W - 24)
          .setAlpha(alpha),
      );
      add(
        addText(
          this,
          x,
          y + 125,
          `${left} restante${left > 1 ? "s" : ""}`,
          18,
          COLORS.muted,
        ).setOrigin(0.5),
      );
      if (left > 0) {
        card.setInteractive({ useHandCursor: true });
        card.on("pointerup", () => {
          s.apply({ type: "draftPick", player: drafter, classId });
          this.renderDraft();
        });
      }
    });

    for (const p of [0, 1] as const) {
      const counts: Record<string, number> = {};
      for (const c of state.draft.hands[p]) counts[c] = (counts[c] ?? 0) + 1;
      const list = Object.entries(counts)
        .map(([c, n]) => `${state.content.classes[c]?.name ?? c} ×${n}`)
        .join(", ");
      add(
        addText(
          this,
          60,
          480 + p * 40,
          `${playerName(p)} (${state.draft.hands[p].length}/${state.ruleset.draft.cardsPerPlayer}) : ${list || "—"}`,
          20,
          COLORS.playerText[p],
        ),
      );
    }

    add(
      addButton(
        this,
        GAME_WIDTH / 2,
        640,
        "Finir le draft au hasard",
        () => {
          autoDraft(s);
          this.renderDraft();
        },
        { width: 340, color: 0x0f766e },
      ),
    );
  }
}
