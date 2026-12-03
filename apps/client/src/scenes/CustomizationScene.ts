import {
  canTakeClass,
  IllegalActionError,
  type PlayerId,
  type Pos,
  remainingCards,
} from "@game/engine";
import * as Phaser from "phaser";
import { BoardView } from "../BoardView";
import { session } from "../session";
import { COLORS, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoAssign } from "./auto";
import { BOARD_CELL, BOARD_X, BOARD_Y } from "./layout";

/** Hot-seat customization: each player in turn gives their drafted cards to troops. */
export class CustomizationScene extends Phaser.Scene {
  private board!: BoardView;
  private ui!: Phaser.GameObjects.Container;
  /** The class card currently selected in the hand; null = default class. */
  private selectedClass: string | null = null;

  constructor() {
    super("customization");
  }

  create() {
    const state = session().state;
    this.board = new BoardView(this, BOARD_X, BOARD_Y, BOARD_CELL, state.width, state.height);
    this.board.onCellClick((pos) => this.onCell(pos));
    this.ui = this.add.container(0, 0);
    this.selectedClass = null;
    this.refresh();
  }

  private player(): PlayerId {
    return session().state.customizationReady[0] ? 1 : 0;
  }

  private onCell(pos: Pos) {
    const s = session();
    const player = this.player();
    const unit = s.state.units.find((u) => u.pos.x === pos.x && u.pos.y === pos.y);
    if (!unit || unit.owner !== player || !canTakeClass(s.state, unit)) return;
    const classId = unit.classId === this.selectedClass ? null : this.selectedClass;
    try {
      s.apply({ type: "assignClass", player, unitId: unit.id, classId });
    } catch (e) {
      if (!(e instanceof IllegalActionError)) throw e;
    }
    if (this.selectedClass && (remainingCards(s.state, player)[this.selectedClass] ?? 0) <= 0) {
      this.selectedClass = null;
    }
    this.refresh();
  }

  private refresh() {
    const s = session();
    const state = s.state;
    if (state.phase === "play") {
      this.scene.start("game");
      return;
    }
    const player = this.player();
    this.board.render(state, {
      activeUnitIds: new Set(
        state.units.filter((u) => u.owner === player && canTakeClass(state, u)).map((u) => u.id),
      ),
    });

    this.ui.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        24,
        `${playerName(player)} : choisis une carte puis touche une de tes troupes`,
        24,
        COLORS.playerText[player],
        true,
      ).setOrigin(0.5),
    );
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        58,
        "Les troupes sans carte restent des Soldats. Toucher une troupe qui a déjà la carte choisie la remet en Soldat.",
        16,
        COLORS.muted,
      ).setOrigin(0.5),
    );

    // Hand: one chip per class card still available, plus the default class.
    const remaining = remainingCards(state, player);
    const chips: { classId: string | null; label: string }[] = Object.entries(remaining).map(
      ([classId, n]) => ({
        classId,
        label: `${state.content.classes[classId]?.name ?? classId} ×${n}`,
      }),
    );
    chips.push({ classId: null, label: "Soldat (défaut)" });
    let x = 30;
    for (const chip of chips) {
      const n = chip.classId ? (remaining[chip.classId] ?? 0) : 1;
      const width = 24 + chip.label.length * 9;
      const selected = chip.classId === this.selectedClass;
      add(
        addButton(
          this,
          x + width / 2,
          640,
          chip.label,
          () => {
            this.selectedClass = chip.classId;
            this.refresh();
          },
          {
            width,
            height: 48,
            fontSize: 16,
            enabled: n > 0,
            color: selected ? COLORS.player[player] : COLORS.panelBorder,
          },
        ),
      );
      x += width + 10;
    }

    add(
      addButton(
        this,
        1200,
        622,
        "Au hasard",
        () => {
          autoAssign(s, player);
          this.refresh();
        },
        { width: 130, height: 44, fontSize: 18, color: 0x0f766e },
      ),
    );
    add(
      addButton(
        this,
        1200,
        678,
        "Valider",
        () => {
          s.apply({ type: "confirmCustomization", player });
          this.selectedClass = null;
          this.refresh();
        },
        { width: 130, height: 44, fontSize: 20, color: 0x16a34a },
      ),
    );
  }
}
