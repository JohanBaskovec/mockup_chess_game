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
import { classColor, tex } from "../art/textures";
import { BoardView } from "../BoardView";
import { describeItem, describeMovement } from "../describe";
import { session } from "../session";
import { COLORS, GAME_HEIGHT, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { showBanner } from "./banner";
import { BOARD_CELL, BOARD_X, BOARD_Y } from "./layout";

const WIN_REASONS: Record<string, string> = {
  leaderKilled: "le leader adverse est mort",
  leaderReachedEnemyStart: "le leader a atteint la case de départ adverse",
  resignation: "abandon",
  turnLimit: "limite de tours atteinte",
};

const PANEL_Y = 612;

export class GameScene extends Phaser.Scene {
  private board!: BoardView;
  private ui!: Phaser.GameObjects.Container;
  private selectedId: string | null = null;
  /** An obstacle tapped for information. */
  private inspectedObstacleId: string | null = null;
  private message = "";
  /** True while effects play: input is ignored. */
  private busy = false;

  constructor() {
    super("game");
  }

  create() {
    const state = session().state;
    this.board = new BoardView(this, BOARD_X, BOARD_Y, BOARD_CELL, state.width, state.height);
    this.board.onCellClick((pos) => this.onCell(pos));
    this.ui = this.add.container(0, 0);
    this.selectedId = null;
    this.inspectedObstacleId = null;
    this.message = "";
    this.busy = false;
    this.refresh();
    showBanner(this, `${playerName(state.turn.player)} commence`, COLORS.player[state.turn.player]);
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
    if (this.busy) return;
    const state = session().state;
    if (state.phase !== "play") return;
    const player = state.turn.player;
    const unit = this.focusUnit();
    const { moves, attacks } = this.options();

    if (unit && moves.some((m) => samePos(m, pos))) {
      void this.apply({ type: "move", player, unitId: unit.id, to: pos });
      return;
    }
    if (unit && attacks.some((a) => samePos(a.target, pos))) {
      void this.apply({ type: "attack", player, unitId: unit.id, target: pos });
      return;
    }
    const clicked = state.units.find((u) => samePos(u.pos, pos));
    this.inspectedObstacleId = null;
    if (
      state.turn.activeUnitId &&
      clicked?.owner === player &&
      clicked.id !== state.turn.activeUnitId
    ) {
      this.message = "Une seule unité par tour : attaque ou termine le tour.";
    } else if (!state.turn.activeUnitId) {
      this.selectedId = clicked?.id ?? null;
      this.message = "";
      if (!clicked)
        this.inspectedObstacleId = state.obstacles.find((o) => samePos(o.pos, pos))?.id ?? null;
    }
    this.refresh();
  }

  private async apply(action: Action) {
    const s = session();
    const before = s.state;
    let events: GameEvent[];
    try {
      events = s.apply(action);
    } catch (e) {
      if (!(e instanceof IllegalActionError)) throw e;
      this.message = `Action impossible : ${e.message}`;
      this.refresh();
      return;
    }
    this.busy = true;
    this.message = "";
    // Hide highlights while effects play.
    this.board.render(before, { selectedUnitId: null });
    await this.board.animate(events, before);
    this.busy = false;
    const state = s.state;
    this.selectedId = state.turn.activeUnitId;
    this.refresh();
    if (events.some((e) => e.type === "turnEnded") && state.phase === "play") {
      showBanner(
        this,
        `Tour de ${playerName(state.turn.player)}`,
        COLORS.player[state.turn.player],
      );
    }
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
      add(this.add.circle(GAME_WIDTH / 2 - 150, 18, 8, COLORS.player[player]));
      add(
        addText(
          this,
          GAME_WIDTH / 2,
          18,
          `Tour ${state.turn.number} — ${playerName(player)}`,
          24,
          COLORS.playerText[player],
          true,
        ).setOrigin(0.5),
      );
      add(addText(this, GAME_WIDTH / 2, 46, hint, 15, COLORS.muted).setOrigin(0.5));
    }
    if (this.message)
      add(addText(this, GAME_WIDTH / 2, 70, this.message, 15, "#fde68a").setOrigin(0.5));

    this.drawPanel(focus);
    if (state.phase === "ended") this.showGameOver();
  }

  private drawPanel(focus: Unit | undefined) {
    const state = session().state;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    const g = add(this.add.graphics());
    g.fillStyle(COLORS.panel, 1);
    g.fillRect(0, PANEL_Y, GAME_WIDTH, GAME_HEIGHT - PANEL_Y);
    g.fillStyle(0xffffff, 0.06);
    g.fillRect(0, PANEL_Y, GAME_WIDTH, 2);

    const obstacle = this.inspectedObstacleId
      ? state.obstacles.find((o) => o.id === this.inspectedObstacleId)
      : undefined;
    if (focus) {
      const unitClass = state.content.classes[focus.classId];
      const maxHp = unitClass?.maxHp ?? focus.hp;
      // Portrait.
      add(
        this.add
          .circle(58, PANEL_Y + 54, 40, classColor(focus.classId), 0.35)
          .setStrokeStyle(2, classColor(focus.classId)),
      );
      add(
        this.add
          .image(58, PANEL_Y + 54, tex.unit(focus.classId, focus.owner, focus.isLeader))
          .setDisplaySize(70, 70),
      );
      add(
        addText(
          this,
          112,
          PANEL_Y + 14,
          `${unitClass?.name ?? focus.classId}${focus.isLeader ? " — Leader" : ""}`,
          20,
          COLORS.playerText[focus.owner],
          true,
        ),
      );
      // HP bar with heart.
      add(this.add.image(124, PANEL_Y + 56, tex.icon("heart")).setDisplaySize(22, 22));
      add(this.add.rectangle(142, PANEL_Y + 56, 160, 12, 0x000000, 0.6).setOrigin(0, 0.5));
      const ratio = Math.max(0, focus.hp / maxHp);
      add(
        this.add
          .rectangle(
            143,
            PANEL_Y + 56,
            158 * ratio,
            10,
            ratio > 0.5 ? 0x4ade80 : ratio > 0.25 ? 0xfacc15 : 0xf87171,
          )
          .setOrigin(0, 0.5),
      );
      add(
        addText(this, 310, PANEL_Y + 56, `${focus.hp}/${maxHp}`, 16, COLORS.text, true).setOrigin(
          0,
          0.5,
        ),
      );
      add(this.add.image(124, PANEL_Y + 88, tex.icon("boot")).setDisplaySize(20, 20));
      add(
        addText(
          this,
          142,
          PANEL_Y + 88,
          unitClass ? describeMovement(unitClass) : "?",
          14,
          COLORS.muted,
        ).setOrigin(0, 0.5),
      );

      // Item and weapon.
      const weapon = weaponOf(state, focus);
      const item = focus.itemId ? state.content.items[focus.itemId] : undefined;
      const ix = 470;
      add(
        this.add
          .circle(ix, PANEL_Y + 54, 34, COLORS.itemBg, item ? 1 : 0.35)
          .setStrokeStyle(2, COLORS.itemBorder, item ? 1 : 0.3),
      );
      add(
        this.add
          .image(ix, PANEL_Y + 54, tex.item(item?.id ?? weapon.id))
          .setDisplaySize(50, 50)
          .setAlpha(item ? 1 : 0.5),
      );
      add(
        addText(
          this,
          ix + 46,
          PANEL_Y + 16,
          item ? item.name : "Aucun objet",
          18,
          item ? "#fde047" : COLORS.muted,
          true,
        ),
      );
      if (item) add(addText(this, ix + 46, PANEL_Y + 42, describeItem(item), 14, COLORS.text));
      const a = weapon.attack;
      const range = a.minRange === a.maxRange ? `${a.maxRange}` : `${a.minRange}–${a.maxRange}`;
      const wy = PANEL_Y + 78;
      add(
        addText(this, ix + 46, wy, `Attaque : ${weapon.name}`, 14, COLORS.muted).setOrigin(0, 0.5),
      );
      add(this.add.image(ix + 230, wy, tex.icon("range")).setDisplaySize(18, 18));
      add(addText(this, ix + 244, wy, range, 14, COLORS.text, true).setOrigin(0, 0.5));
      add(this.add.image(ix + 290, wy, tex.icon("damage")).setDisplaySize(20, 20));
      add(
        addText(
          this,
          ix + 304,
          wy,
          a.damage.map((d) => d.amount).join("/"),
          14,
          COLORS.text,
          true,
        ).setOrigin(0, 0.5),
      );
    } else if (obstacle) {
      const type = state.content.obstacles[obstacle.typeId];
      add(this.add.image(58, PANEL_Y + 54, tex.obstacle(obstacle.typeId)).setDisplaySize(64, 64));
      add(addText(this, 112, PANEL_Y + 22, type?.name ?? obstacle.typeId, 20, COLORS.text, true));
      add(
        addText(
          this,
          112,
          PANEL_Y + 54,
          `${obstacle.hp}/${type?.maxHp ?? "?"} PV · bloque les tirs · peut être détruit`,
          15,
          COLORS.muted,
        ),
      );
    } else {
      add(
        addText(
          this,
          24,
          PANEL_Y + 54,
          "Touche une unité ou un obstacle pour voir ses infos.",
          17,
          COLORS.muted,
        ).setOrigin(0, 0.5),
      );
    }

    if (state.phase !== "play") return;
    const player = state.turn.player;
    const active = state.turn.activeUnitId ? getUnit(state, state.turn.activeUnitId) : undefined;
    if (active && canUseItem(state, active)) {
      add(
        addButton(
          this,
          930,
          PANEL_Y + 54,
          "Utiliser l'objet",
          () => !this.busy && void this.apply({ type: "useItem", player, unitId: active.id }),
          {
            width: 180,
            height: 52,
            fontSize: 17,
            color: 0x7c3aed,
          },
        ),
      );
    }
    add(
      addButton(
        this,
        1100,
        PANEL_Y + 54,
        "Fin du tour",
        () => !this.busy && void this.apply({ type: "endTurn", player }),
        {
          width: 160,
          height: 52,
          fontSize: 20,
          enabled: state.turn.activeUnitId !== null,
        },
      ),
    );
    add(
      addButton(
        this,
        1229,
        PANEL_Y + 54,
        "Abandon",
        () => !this.busy && void this.apply({ type: "resign", player }),
        {
          width: 86,
          height: 52,
          fontSize: 14,
          color: 0x7f1d1d,
        },
      ),
    );
  }

  private showGameOver() {
    const state = session().state;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    const overlay = add(
      this.add
        .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.65)
        .setOrigin(0)
        .setInteractive(),
    );
    overlay.setAlpha(0);
    this.tweens.add({ targets: overlay, alpha: 1, duration: 400 });
    const title = state.winner === null ? "Match nul" : `Victoire : ${playerName(state.winner)} !`;
    const color = state.winner === null ? COLORS.text : COLORS.playerText[state.winner];
    if (state.winner !== null) {
      const crown = add(
        this.add
          .image(GAME_WIDTH / 2, 190, tex.emblem("leader"))
          .setDisplaySize(90, 90)
          .setTint(0xfacc15),
      );
      this.tweens.add({
        targets: crown,
        scale: { from: 0, to: crown.scale },
        angle: { from: -30, to: 0 },
        duration: 600,
        ease: "Back.easeOut",
      });
    }
    const t = add(addText(this, GAME_WIDTH / 2, 280, title, 52, color, true).setOrigin(0.5));
    this.tweens.add({
      targets: t,
      scale: { from: 0.5, to: 1 },
      duration: 500,
      ease: "Back.easeOut",
    });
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
