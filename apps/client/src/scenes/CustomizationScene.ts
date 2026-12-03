import {
  canTakeClass,
  IllegalActionError,
  type PlayerId,
  type Pos,
  remainingCards,
} from "@game/engine";
import * as Phaser from "phaser";
import { BoardView } from "../BoardView";
import { createClassChip } from "../cards";
import { session } from "../session";
import { COLORS, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoAssign } from "./auto";
import { showBanner } from "./banner";
import { BOARD_CELL, BOARD_X, BOARD_Y } from "./layout";

const CHIP_W = 164;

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
    this.selectedClass = this.firstAvailable();
    this.refresh();
    showBanner(
      this,
      `${playerName(this.player())} : place tes cartes`,
      COLORS.player[this.player()],
    );
  }

  private player(): PlayerId {
    return session().state.customizationReady[0] ? 1 : 0;
  }

  private firstAvailable(): string | null {
    const s = session();
    const remaining = remainingCards(s.state, this.player());
    return Object.entries(remaining).find(([, n]) => n > 0)?.[0] ?? null;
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
      return;
    }
    const finalClass = s.state.units.find((u) => u.id === unit.id)?.classId ?? "";
    if (this.selectedClass && (remainingCards(s.state, player)[this.selectedClass] ?? 0) <= 0) {
      this.selectedClass = this.firstAvailable();
    }
    this.refresh();
    this.board.playAssign(
      unit.id,
      finalClass,
      s.state.content.classes[finalClass]?.name ?? finalClass,
    );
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
        `${playerName(player)} : choisis une carte, puis touche une de tes troupes`,
        23,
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
        15,
        COLORS.muted,
      ).setOrigin(0.5),
    );

    const remaining = remainingCards(state, player);
    const chips: { classId: string | null; label: string; enabled: boolean }[] = Object.entries(
      remaining,
    ).map(([classId, n]) => ({
      classId,
      label: `${state.content.classes[classId]?.name ?? classId} ×${n}`,
      enabled: n > 0,
    }));
    chips.push({ classId: null, label: "Soldat", enabled: true });
    chips.forEach((chip, i) => {
      const iconClass = chip.classId ?? state.ruleset.rules.defaultClassId;
      const node = add(
        createClassChip(this, iconClass, chip.label, 30 + CHIP_W / 2 + i * (CHIP_W + 8), 650, {
          width: CHIP_W,
          enabled: chip.enabled,
          selected: chip.classId === this.selectedClass,
          selectedColor: COLORS.player[player],
        }),
      );
      if (!chip.enabled) return;
      node.setInteractive({ useHandCursor: true });
      node.on("pointerup", () => {
        this.selectedClass = chip.classId;
        this.refresh();
      });
    });

    add(
      addButton(this, 1200, 622, "Au hasard", () => this.randomize(), {
        width: 130,
        height: 44,
        fontSize: 18,
        color: 0x0f766e,
      }),
    );
    add(
      addButton(this, 1200, 678, "Valider", () => this.confirm(), {
        width: 130,
        height: 44,
        fontSize: 20,
        color: 0x16a34a,
      }),
    );
  }

  private randomize() {
    const s = session();
    const player = this.player();
    const before = new Map(s.state.units.map((u) => [u.id, u.classId]));
    autoAssign(s, player);
    this.selectedClass = this.firstAvailable();
    this.refresh();
    const changed = s.state.units.filter((u) => before.get(u.id) !== u.classId);
    changed.forEach((u, i) => {
      this.time.delayedCall(i * 70, () =>
        this.board.playAssign(
          u.id,
          u.classId,
          s.state.content.classes[u.classId]?.name ?? u.classId,
        ),
      );
    });
  }

  private confirm() {
    const s = session();
    s.apply({ type: "confirmCustomization", player: this.player() });
    if (s.state.phase === "play") {
      this.scene.start("game");
      return;
    }
    this.selectedClass = this.firstAvailable();
    this.refresh();
    showBanner(
      this,
      `${playerName(this.player())} : place tes cartes`,
      COLORS.player[this.player()],
    );
  }
}
