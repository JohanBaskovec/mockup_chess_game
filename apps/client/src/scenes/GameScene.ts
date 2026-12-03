import {
  type Action,
  type AttackOption,
  buildIndex,
  canUseItem,
  type GameEvent,
  getAttackOptions,
  getMoveTargets,
  getUnit,
  IllegalActionError,
  type Pos,
  samePos,
  type Unit,
  weaponOf,
} from "@game/engine";
import * as Phaser from "phaser";
import { BoardView } from "../BoardView";
import { describeItem, describeMovement } from "../describe";
import { session } from "../session";
import { COLORS, GAME_HEIGHT, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { BOARD_CELL, BOARD_X, BOARD_Y } from "./layout";

const WIN_REASONS: Record<string, string> = {
  leaderKilled: "le leader adverse est mort",
  leaderReachedEnemyStart: "le leader a atteint la case de départ adverse",
  resignation: "abandon",
  turnLimit: "limite de tours atteinte",
};

export class GameScene extends Phaser.Scene {
  private board!: BoardView;
  private ui!: Phaser.GameObjects.Container;
  private selectedId: string | null = null;
  private message = "";

  constructor() {
    super("game");
  }

  create() {
    const state = session().state;
    this.board = new BoardView(this, BOARD_X, BOARD_Y, BOARD_CELL, state.width, state.height);
    this.board.onCellClick((pos) => this.onCell(pos));
    this.ui = this.add.container(0, 0);
    this.selectedId = null;
    this.message = "";
    this.refresh();
  }

  /** The unit whose options are shown: the one that already moved, else the selection. */
  private focusUnit(): Unit | undefined {
    const state = session().state;
    const id = state.turn.activeUnitId ?? this.selectedId;
    return id ? getUnit(state, id) : undefined;
  }

  /** Move targets and attacks of the focused unit, when it belongs to the player to act. */
  private options(): { moves: Pos[]; attacks: AttackOption[] } {
    const state = session().state;
    const unit = this.focusUnit();
    if (!unit || state.phase !== "play" || unit.owner !== state.turn.player)
      return { moves: [], attacks: [] };
    const index = buildIndex(state);
    return {
      moves: state.turn.activeUnitId ? [] : getMoveTargets(state, unit, index),
      attacks: getAttackOptions(state, unit, index),
    };
  }

  private onCell(pos: Pos) {
    const s = session();
    const state = s.state;
    if (state.phase !== "play") return;
    const player = state.turn.player;
    const unit = this.focusUnit();
    const { moves, attacks } = this.options();

    if (unit && moves.some((m) => samePos(m, pos))) {
      this.apply({ type: "move", player, unitId: unit.id, to: pos });
      return;
    }
    if (unit && attacks.some((a) => samePos(a.target, pos))) {
      this.apply({ type: "attack", player, unitId: unit.id, target: pos });
      return;
    }
    const clicked = state.units.find((u) => samePos(u.pos, pos));
    if (
      state.turn.activeUnitId &&
      clicked?.owner === player &&
      clicked.id !== state.turn.activeUnitId
    ) {
      this.message = "Une seule unité par tour : attaque ou termine le tour.";
    } else if (!state.turn.activeUnitId) {
      this.selectedId = clicked?.id ?? null;
      this.message = "";
    }
    this.refresh();
  }

  private apply(action: Action) {
    try {
      const events = session().apply(action);
      this.message = this.describeEvents(events);
      const state = session().state;
      this.selectedId = state.turn.activeUnitId;
    } catch (e) {
      if (!(e instanceof IllegalActionError)) throw e;
      this.message = `Action impossible : ${e.message}`;
    }
    this.refresh();
  }

  private describeEvents(events: GameEvent[]): string {
    const state = session().state;
    const name = (id: string) => {
      const owner = id.startsWith("p1") ? 1 : 0;
      return `${playerName(owner)} ${id.split("-")[1] ?? ""}`;
    };
    const parts: string[] = [];
    for (const e of events) {
      if (e.type === "pickedUp") {
        parts.push(`ramasse : ${state.content.items[e.itemId]?.name ?? e.itemId}`);
      } else if (e.type === "healed" && e.amount > 0) {
        parts.push(`soigné de ${e.amount} PV`);
      } else if (e.type === "attacked") {
        const total = e.hits.reduce((n, h) => n + h.damage, 0);
        parts.push(
          `${e.hits.length} cible${e.hits.length > 1 ? "s" : ""} touchée${e.hits.length > 1 ? "s" : ""} (${total} dégâts)`,
        );
      } else if (e.type === "unitKilled") {
        parts.push(`unité éliminée (${name(e.unitId)})`);
      } else if (e.type === "obstacleDestroyed") {
        parts.push("obstacle détruit");
      }
    }
    return parts.join(" · ");
  }

  private refresh() {
    const s = session();
    const state = s.state;
    const { moves, attacks } = this.options();
    const focus = this.focusUnit();
    this.board.render(state, {
      selectedUnitId: focus?.id ?? null,
      moveTargets: moves,
      attackOptions: attacks,
    });

    this.ui.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };

    const player = state.turn.player;
    if (state.phase === "play") {
      const hint = state.turn.activeUnitId
        ? "Attaque une cible (cadre rouge) ou termine le tour"
        : "Touche une de tes unités, puis une case (déplacement) ou une cible (attaque)";
      add(
        addText(
          this,
          GAME_WIDTH / 2,
          18,
          `Tour ${state.turn.number} — ${playerName(player)}`,
          26,
          COLORS.playerText[player],
          true,
        ).setOrigin(0.5),
      );
      add(addText(this, GAME_WIDTH / 2, 46, hint, 16, COLORS.muted).setOrigin(0.5));
    }

    // Bottom panel: focused unit details.
    add(this.add.rectangle(0, 612, GAME_WIDTH, 108, COLORS.panel).setOrigin(0));
    if (focus) {
      const unitClass = state.content.classes[focus.classId];
      const weapon = weaponOf(state, focus);
      const item = focus.itemId ? state.content.items[focus.itemId] : undefined;
      add(
        addText(
          this,
          24,
          622,
          `${unitClass?.name ?? focus.classId}${focus.isLeader ? " ★" : ""}  —  ${focus.hp}/${unitClass?.maxHp ?? "?"} PV`,
          20,
          COLORS.playerText[focus.owner],
          true,
        ),
      );
      add(
        addText(
          this,
          24,
          652,
          `Déplacement : ${unitClass ? describeMovement(unitClass) : "?"}`,
          16,
          COLORS.text,
        ),
      );
      add(
        addText(
          this,
          24,
          678,
          `Objet : ${item ? `${item.name} (${describeItem(item)})` : "aucun"}${item?.kind === "weapon" ? "" : `  ·  Attaque : ${weapon.name} (${describeItem(weapon)})`}`,
          16,
          COLORS.text,
        ),
      );
    } else {
      add(addText(this, 24, 640, "Aucune unité sélectionnée.", 18, COLORS.muted));
    }
    if (this.message)
      add(addText(this, GAME_WIDTH / 2, 72, this.message, 15, "#fde68a").setOrigin(0.5));

    if (state.phase === "play") {
      const active = state.turn.activeUnitId ? getUnit(state, state.turn.activeUnitId) : undefined;
      if (active && canUseItem(state, active)) {
        add(
          addButton(
            this,
            900,
            666,
            "Utiliser l'objet",
            () => this.apply({ type: "useItem", player, unitId: active.id }),
            { width: 190, height: 52, fontSize: 18, color: 0x7c3aed },
          ),
        );
      }
      add(
        addButton(this, 1090, 666, "Fin du tour", () => this.apply({ type: "endTurn", player }), {
          width: 170,
          height: 52,
          fontSize: 20,
          enabled: state.turn.activeUnitId !== null,
        }),
      );
      add(
        addButton(this, 1225, 666, "Abandon", () => this.apply({ type: "resign", player }), {
          width: 90,
          height: 52,
          fontSize: 15,
          color: 0x7f1d1d,
        }),
      );
    } else if (state.phase === "ended") {
      this.showGameOver();
    }
  }

  private showGameOver() {
    const state = session().state;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    add(
      this.add
        .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6)
        .setOrigin(0)
        .setInteractive(),
    );
    const title = state.winner === null ? "Match nul" : `Victoire : ${playerName(state.winner)} !`;
    const color = state.winner === null ? COLORS.text : COLORS.playerText[state.winner];
    add(addText(this, GAME_WIDTH / 2, 280, title, 52, color, true).setOrigin(0.5));
    add(
      addText(
        this,
        GAME_WIDTH / 2,
        345,
        WIN_REASONS[state.winReason ?? ""] ?? "",
        24,
        COLORS.text,
      ).setOrigin(0.5),
    );
    add(
      addButton(this, GAME_WIDTH / 2, 440, "Retour au menu", () => this.scene.start("menu"), {
        width: 300,
      }),
    );
  }
}
