import {
  type Action,
  type AttackOption,
  actionPointsForTurn,
  activityOf,
  attackBonusOf,
  type BoardIndex,
  buildIndex,
  canAttack,
  canMove,
  canUseAbility,
  canUseItem,
  defenseOf,
  type GameEvent,
  type GameState,
  getAttackOptions,
  getMoveTargets,
  getUnit,
  IllegalActionError,
  maxRangeOf,
  movesAllowed,
  type Pos,
  samePos,
  type Unit,
  weaponOf,
} from "@game/engine";
import * as Phaser from "phaser";
import { classColor, tex } from "../art/textures";
import { sfx } from "../audio";
import { BoardView } from "../BoardView";
import { describeItem, describeMovement } from "../describe";
import { wait } from "../fx";
import { session } from "../session";
import { COLORS, GAME_HEIGHT, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { showBanner } from "./banner";
import { BOARD_BOTTOM, BOARD_CELL, BOARD_X, BOARD_Y, SIDE_W, SIDE_X } from "./layout";

const WIN_REASONS: Record<string, string> = {
  leaderKilled: "le leader adverse est mort",
  leaderReachedEnemyStart: "le leader a atteint la case de départ adverse",
  resignation: "abandon",
  turnLimit: "limite de tours atteinte",
};

/** True when the unit can still do something useful this turn. */
function canAct(state: GameState, unit: Unit, index: BoardIndex): boolean {
  return (
    (canMove(state, unit) && getMoveTargets(state, unit, index).length > 0) ||
    (canAttack(state, unit) && getAttackOptions(state, unit, index).length > 0) ||
    canUseItem(state, unit) ||
    canUseAbility(state, unit)
  );
}

const BOX_Y = 168;
const BOX_H = 360;
const BUTTONS_Y = 566;
const FOOTER_Y = BOARD_BOTTOM - 28;

export class GameScene extends Phaser.Scene {
  private board!: BoardView;
  private ui!: Phaser.GameObjects.Container;
  private selectedId: string | null = null;
  /** An obstacle tapped for information. */
  private inspectedObstacleId: string | null = null;
  private message = "";
  private endSoundPlayed = false;
  /** True while effects play: input is ignored. */
  private busy = false;
  /** True during the AI's turn (thinking and playing). */
  private remoteTurn = false;

  constructor() {
    super("game");
  }

  create() {
    const s = session();
    const state = s.state;
    this.board = new BoardView(
      this,
      BOARD_X,
      BOARD_Y,
      BOARD_CELL,
      state.width,
      state.height,
      s.seat === 1,
    );
    this.board.onCellClick((pos) => this.onCell(pos));
    this.ui = this.add.container(0, 0);
    const unsubscribe = s.onUpdate((kind) => {
      if (kind === "sync") this.selectedId = null;
      if (!this.busy) this.refresh();
    });
    this.events.once("shutdown", unsubscribe);
    this.selectedId = null;
    this.inspectedObstacleId = null;
    this.message = "";
    this.busy = false;
    this.remoteTurn = false;
    this.endSoundPlayed = false;
    this.refresh();
    showBanner(this, `${playerName(state.turn.player)} commence`, COLORS.player[state.turn.player]);
    this.playTurnSound();
  }

  private focusUnit(): Unit | undefined {
    return this.selectedId ? getUnit(session().state, this.selectedId) : undefined;
  }

  /** Move targets and attacks of the selected unit, when it may use them now. */
  private options(): { moves: Pos[]; attacks: AttackOption[] } {
    const state = session().state;
    const unit = this.focusUnit();
    if (!unit) return { moves: [], attacks: [] };
    const index = buildIndex(state);
    return {
      moves: canMove(state, unit) ? getMoveTargets(state, unit, index) : [],
      attacks: canAttack(state, unit) ? getAttackOptions(state, unit, index) : [],
    };
  }

  private onCell(pos: Pos) {
    if (this.busy || this.remoteTurn) return;
    const state = session().state;
    if (state.phase !== "play" || session().isRemote(state.turn.player)) return;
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
    this.selectedId = clicked?.id ?? null;
    this.inspectedObstacleId = clicked
      ? null
      : (state.obstacles.find((o) => samePos(o.pos, pos))?.id ?? null);
    if (this.selectedId || this.inspectedObstacleId) sfx.play("select");
    this.message = "";
    this.refresh();
  }

  /** Applies an action and plays its effects. Returns false when it was illegal. */
  private async apply(action: Action): Promise<boolean> {
    const s = session();
    const before = s.state;
    let events: GameEvent[];
    try {
      events = s.apply(action);
    } catch (e) {
      if (!(e instanceof IllegalActionError)) throw e;
      this.message = `Action impossible : ${e.message}`;
      sfx.play("error");
      this.refresh();
      return false;
    }
    this.busy = true;
    this.message = "";
    // Hide highlights while effects play.
    this.board.render(before, { selectedUnitId: null });
    await this.board.animate(events, before);
    this.busy = false;
    const state = s.state;
    const turnEnded = events.some((e) => e.type === "turnEnded");
    // Keep the unit selected while it can still act, so it can attack after moving.
    const kept = this.selectedId ? getUnit(state, this.selectedId) : undefined;
    if (turnEnded || !kept || !canAct(state, kept, buildIndex(state))) this.selectedId = null;
    this.refresh();
    if (turnEnded && state.phase === "play") {
      showBanner(
        this,
        `Tour de ${playerName(state.turn.player)}`,
        COLORS.player[state.turn.player],
      );
      this.playTurnSound();
    }
    return true;
  }

  /** A chime when the player on this screen gets the turn, a softer note otherwise. */
  private playTurnSound() {
    const s = session();
    const local = !s.isRemote(s.state.turn.player);
    sfx.play(local ? "yourTurn" : "otherTurn", { delay: 0.25 });
  }

  /** Starts the remote player's turn (AI or online opponent) when it is theirs. */
  private maybeRunRemote() {
    const s = session();
    if (
      this.remoteTurn ||
      this.busy ||
      s.state.phase !== "play" ||
      !s.isRemote(s.state.turn.player)
    ) {
      return;
    }
    void this.runRemote();
  }

  /** Plays the actions of the remote player (AI or online opponent) with their effects. */
  private async runRemote() {
    const s = session();
    this.remoteTurn = true;
    this.selectedId = null;
    this.refresh();
    const player = s.state.turn.player;
    let played = 0;
    const actions = await s.remoteActions();
    for (const action of actions) {
      if (!this.scene.isActive() || s.state.phase !== "play" || s.state.turn.player !== player) {
        break;
      }
      // Show which unit acts before it does.
      if ("unitId" in action) {
        this.selectedId = action.unitId;
        this.refresh();
        await wait(this, 280);
      }
      if (!(await this.apply(action))) break;
      played++;
    }
    // Safety net: never leave the game stuck on the AI's turn.
    if (!s.online && s.state.phase === "play" && s.state.turn.player === player && played === 0) {
      await this.apply({ type: "endTurn", player });
    }
    this.remoteTurn = false;
    this.selectedId = null;
    // Online, the opponent's actions arrive one by one: refresh() waits for the next ones.
    if (this.scene.isActive()) this.refresh();
  }

  private put<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.ui.add(o);
    return o;
  }

  private refresh() {
    const state = session().state;
    const { moves, attacks } = this.options();
    const focus = this.focusUnit();
    const index = buildIndex(state);
    const player = state.turn.player;
    this.board.render(state, {
      selectedUnitId: focus?.id ?? null,
      moveTargets: moves,
      attackOptions: attacks,
      activeUnitIds:
        state.phase === "play"
          ? new Set(
              state.units
                .filter((u) => u.owner !== player || canAct(state, u, index))
                .map((u) => u.id),
            )
          : undefined,
    });

    this.ui.removeAll(true);
    const x0 = SIDE_X;
    if (state.phase === "play") {
      this.put(this.add.circle(x0 + 9, BOARD_Y + 14, 8, COLORS.player[player]));
      this.put(
        addText(
          this,
          x0 + 26,
          BOARD_Y + 14,
          `Tour ${state.turn.number} — ${playerName(player)}`,
          22,
          COLORS.playerText[player],
          true,
        ).setOrigin(0, 0.5),
      );
      this.drawActionPoints(state, x0, BOARD_Y + 52);
      const hint = session().isRemote(player)
        ? `${playerName(player)} joue…`
        : focus
          ? focus.owner === player
            ? "Touche une case bleue pour te déplacer, un cadre rouge pour attaquer."
            : "Unité adverse."
          : "Touche une de tes unités. Tu peux en jouer plusieurs tant qu'il te reste des points d'action.";
      this.put(addText(this, x0, BOARD_Y + 82, hint, 14, COLORS.muted).setWordWrapWidth(SIDE_W));
    }
    const status = session().status() ?? this.message;
    if (status) {
      this.put(addText(this, x0, BOARD_Y + 120, status, 14, "#fde68a").setWordWrapWidth(SIDE_W));
    }

    this.drawInfoBox(focus);
    this.drawButtons(focus);
    if (state.phase === "ended") this.showGameOver();
    this.maybeRunRemote();
  }

  private drawActionPoints(state: GameState, x: number, y: number) {
    const total = Math.max(actionPointsForTurn(state, state.turn.number), state.turn.actionPoints);
    this.put(addText(this, x, y, "Points d'action", 16, COLORS.text, true).setOrigin(0, 0.5));
    for (let i = 0; i < total; i++) {
      const filled = i < state.turn.actionPoints;
      this.put(
        this.add
          .image(x + 150 + i * 30, y, tex.icon(filled ? "bolt" : "boltEmpty"))
          .setDisplaySize(26, 26),
      );
    }
  }

  private drawInfoBox(focus: Unit | undefined) {
    const state = session().state;
    const x0 = SIDE_X;
    const g = this.put(this.add.graphics());
    g.fillStyle(COLORS.panel, 1);
    g.fillRoundedRect(x0, BOX_Y, SIDE_W, BOX_H, 12);
    g.lineStyle(2, COLORS.panelBorder, 1);
    g.strokeRoundedRect(x0, BOX_Y, SIDE_W, BOX_H, 12);

    const obstacle = this.inspectedObstacleId
      ? state.obstacles.find((o) => o.id === this.inspectedObstacleId)
      : undefined;
    if (focus) {
      this.drawUnitInfo(state, focus);
    } else if (obstacle) {
      const type = state.content.obstacles[obstacle.typeId];
      this.put(
        this.add.image(x0 + 54, BOX_Y + 54, tex.obstacle(obstacle.typeId)).setDisplaySize(64, 64),
      );
      this.put(
        addText(this, x0 + 104, BOX_Y + 24, type?.name ?? obstacle.typeId, 20, COLORS.text, true),
      );
      this.put(
        addText(
          this,
          x0 + 104,
          BOX_Y + 56,
          `${obstacle.hp}/${type?.maxHp ?? "?"} PV · bloque les tirs · peut être détruit`,
          14,
          COLORS.muted,
        ),
      );
    } else {
      this.put(
        addText(
          this,
          x0 + SIDE_W / 2,
          BOX_Y + BOX_H / 2,
          "Touche une unité ou un obstacle\npour voir ses infos.",
          17,
          COLORS.muted,
        )
          .setOrigin(0.5)
          .setAlign("center"),
      );
    }
  }

  private drawUnitInfo(state: GameState, focus: Unit) {
    const x0 = SIDE_X + 16;
    const unitClass = state.content.classes[focus.classId];
    const maxHp = unitClass?.maxHp ?? focus.hp;
    const accent = classColor(focus.classId);
    let y = BOX_Y + 18;

    // Portrait, name, HP.
    this.put(this.add.circle(x0 + 36, y + 36, 36, accent, 0.35).setStrokeStyle(2, accent));
    this.put(
      this.add
        .image(x0 + 36, y + 36, tex.unit(focus.classId, focus.owner, focus.isLeader))
        .setDisplaySize(64, 64),
    );
    this.put(
      addText(
        this,
        x0 + 86,
        y,
        `${unitClass?.name ?? focus.classId}${focus.isLeader ? " — Leader" : ""}`,
        20,
        COLORS.playerText[focus.owner],
        true,
      ),
    );
    const barY = y + 40;
    this.put(this.add.image(x0 + 96, barY, tex.icon("heart")).setDisplaySize(20, 20));
    this.put(this.add.rectangle(x0 + 112, barY, 160, 12, 0x000000, 0.6).setOrigin(0, 0.5));
    const ratio = Math.max(0, focus.hp / maxHp);
    this.put(
      this.add
        .rectangle(
          x0 + 113,
          barY,
          158 * ratio,
          10,
          ratio > 0.5 ? 0x4ade80 : ratio > 0.25 ? 0xfacc15 : 0xf87171,
        )
        .setOrigin(0, 0.5),
    );
    this.put(
      addText(this, x0 + 282, barY, `${focus.hp}/${maxHp}`, 15, COLORS.text, true).setOrigin(
        0,
        0.5,
      ),
    );
    this.put(this.add.image(x0 + 96, y + 64, tex.icon("boot")).setDisplaySize(18, 18));
    this.put(
      addText(
        this,
        x0 + 112,
        y + 64,
        unitClass ? describeMovement(unitClass) : "?",
        13,
        COLORS.muted,
      ).setOrigin(0, 0.5),
    );

    // What the unit did this turn.
    y += 92;
    if (state.phase === "play" && focus.owner === state.turn.player) {
      const a = activityOf(state, focus);
      const parts = [`déplacements ${a.moves}/${movesAllowed(state, focus)}`];
      parts.push(a.attacked ? "a attaqué" : "peut attaquer");
      if (a.usedAbility) parts.push("capacité utilisée");
      this.put(addText(this, x0, y, `Ce tour : ${parts.join(" · ")}`, 13, "#cbd5e1"));
      y += 22;
    }

    // Ability.
    if (unitClass) {
      const ability = unitClass.ability;
      this.put(this.add.image(x0 + 9, y + 9, tex.icon("star")).setDisplaySize(18, 18));
      const cost = ability.kind === "active" ? ` · capacité active (${ability.apCost} PA)` : "";
      this.put(addText(this, x0 + 26, y, `${ability.name}${cost}`, 15, "#fde68a", true));
      const desc = addText(this, x0 + 26, y + 21, ability.description, 13, COLORS.muted);
      this.put(desc.setWordWrapWidth(SIDE_W - 60));
      y += 26 + desc.height;
      if (focus.abilityActive) {
        this.put(this.add.image(x0 + 35, y + 8, tex.icon("fortified")).setDisplaySize(18, 18));
        this.put(
          addText(this, x0 + 50, y, "Actif jusqu'au prochain tour de son camp", 13, "#7dd3fc"),
        );
        y += 22;
      }
    }

    // Equipment: weapon, armor, then the utility item when the unit carries one.
    y += 8;
    const weapon = weaponOf(state, focus);
    const armor = focus.items.armor ? state.content.items[focus.items.armor] : undefined;
    const utility = focus.items.utility ? state.content.items[focus.items.utility] : undefined;
    const row = (icon: string, filled: boolean, title: string, color: string) => {
      this.put(
        this.add
          .circle(x0 + 20, y + 20, 19, COLORS.itemBg, filled ? 1 : 0.35)
          .setStrokeStyle(2, COLORS.itemBorder, filled ? 1 : 0.3),
      );
      this.put(
        this.add
          .image(x0 + 20, y + 20, icon)
          .setDisplaySize(28, 28)
          .setAlpha(filled ? 1 : 0.45),
      );
      this.put(addText(this, x0 + 50, y + 1, title, 15, color, true));
    };

    const armed = focus.items.weapon !== null;
    row(
      tex.item(weapon.id),
      armed,
      armed ? weapon.name : `Sans arme (${weapon.name.toLowerCase()})`,
      armed ? "#fde047" : COLORS.muted,
    );
    const at = weapon.attack;
    const max = maxRangeOf(state, focus);
    const range = at.minRange === max ? `${max}` : `${at.minRange}–${max}`;
    const bonus = attackBonusOf(state, focus);
    const wy = y + 30;
    this.put(this.add.image(x0 + 58, wy, tex.icon("range")).setDisplaySize(16, 16));
    this.put(addText(this, x0 + 70, wy, range, 13, COLORS.text, true).setOrigin(0, 0.5));
    this.put(this.add.image(x0 + 122, wy, tex.icon("damage")).setDisplaySize(18, 18));
    const extras = [
      at.targeting === "straight" ? "ligne droite" : "",
      at.spread > 0 ? `dispersion ${at.spread}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    this.put(
      addText(
        this,
        x0 + 134,
        wy,
        `${at.damage.map((d) => d.amount).join("/")}${bonus > 0 ? ` (+${bonus})` : ""}`,
        13,
        bonus > 0 ? "#86efac" : COLORS.text,
        true,
      ).setOrigin(0, 0.5),
    );
    if (extras) {
      this.put(addText(this, x0 + 200, wy, extras, 13, COLORS.muted).setOrigin(0, 0.5));
    }
    y += 46;

    row(
      tex.item(armor?.id ?? "vest"),
      armor !== undefined,
      armor ? armor.name : "Sans armure",
      armor ? "#fde047" : COLORS.muted,
    );
    const defense = defenseOf(state, focus);
    const armorText = armor ? describeItem(armor) : "aucune réduction de dégâts";
    const abilityDefense = defense - (armor?.kind === "armor" ? armor.defense : 0);
    this.put(
      addText(
        this,
        x0 + 50,
        y + 22,
        abilityDefense > 0 ? `${armorText} · défense totale ${defense}` : armorText,
        13,
        COLORS.text,
      ),
    );
    y += 46;

    if (utility) {
      row(tex.item(utility.id), true, utility.name, "#fde047");
      this.put(
        addText(
          this,
          x0 + 50,
          y + 22,
          `${describeItem(utility)} · 1 PA pour l'utiliser`,
          13,
          COLORS.text,
        ),
      );
    }
  }

  private drawButtons(focus: Unit | undefined) {
    const state = session().state;
    if (state.phase !== "play" || session().isRemote(state.turn.player)) return;
    const player = state.turn.player;
    const x0 = SIDE_X;
    const half = SIDE_W / 2 - 6;
    if (focus && canUseAbility(state, focus)) {
      const ability = state.content.classes[focus.classId]?.ability;
      this.put(
        addButton(
          this,
          x0 + half / 2,
          BUTTONS_Y,
          `${ability?.name ?? "Capacité"} (${ability?.kind === "active" ? ability.apCost : 1} PA)`,
          () => !this.busy && void this.apply({ type: "useAbility", player, unitId: focus.id }),
          { width: half, height: 50, fontSize: 16, color: 0x0369a1 },
        ),
      );
    }
    if (focus && canUseItem(state, focus)) {
      this.put(
        addButton(
          this,
          x0 + SIDE_W - half / 2,
          BUTTONS_Y,
          "Utiliser l'objet (1 PA)",
          () => !this.busy && void this.apply({ type: "useItem", player, unitId: focus.id }),
          { width: half, height: 50, fontSize: 16, color: 0x7c3aed },
        ),
      );
    }
    this.put(
      addButton(
        this,
        x0 + (SIDE_W - 110) / 2,
        FOOTER_Y,
        "Fin du tour",
        () => !this.busy && void this.apply({ type: "endTurn", player }),
        { width: SIDE_W - 122, height: 56, fontSize: 21 },
      ),
    );
    this.put(
      addButton(
        this,
        x0 + SIDE_W - 52,
        FOOTER_Y,
        "Abandon",
        () => !this.busy && void this.apply({ type: "resign", player }),
        { width: 104, height: 56, fontSize: 15, color: 0x7f1d1d },
      ),
    );
  }

  private showGameOver() {
    const state = session().state;
    if (!this.endSoundPlayed) {
      this.endSoundPlayed = true;
      // Defeat when the winner plays elsewhere (AI or online opponent); victory otherwise.
      const lost = state.winner === null || session().isRemote(state.winner);
      sfx.play(lost ? "defeat" : "victory", { delay: 0.3 });
    }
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
      addButton(this, GAME_WIDTH / 2, 440, "Retour au menu", () => this.leave(), {
        width: 300,
      }),
    );
  }

  private leave() {
    session().close();
    history.replaceState(null, "", "/");
    this.scene.start("menu");
  }
}
