import { itemSlot, SLOTS, type Slot } from "@game/content";
import type { AttackOption, GameEvent, GameState, PlayerId, Pos } from "@game/engine";
import { leaderStart, weaponOf } from "@game/engine";
import type * as Phaser from "phaser";
import { tex } from "./art/textures";
import { obstacleSounds, sfx, weaponSound } from "./audio";
import { burst, flash, floatText, ring, shake, tween, wait } from "./fx";
import { COLORS, FONT } from "./theme";

export interface BoardHighlights {
  selectedUnitId?: string | null;
  moveTargets?: Pos[];
  attackOptions?: AttackOption[];
  /** Units drawn at full opacity; others are dimmed. Undefined = all at full opacity. */
  activeUnitIds?: Set<string>;
}

interface UnitView {
  root: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  hpFill: Phaser.GameObjects.Rectangle;
  /** One badge per equipment slot, shown when the slot holds an item. */
  badges: Record<Slot, Badge>;
  /** Shown while the unit's active ability is in effect. */
  fortified: Phaser.GameObjects.Image;
  selection: Phaser.GameObjects.Arc;
  textureKey: string;
  hp: number;
}

interface Badge {
  root: Phaser.GameObjects.Container;
  icon: Phaser.GameObjects.Image;
  itemId: string | null;
}

/** Where each slot's badge sits on a unit, as a fraction of the cell, and its size. */
const BADGE_LAYOUT: Record<Slot, { x: number; y: number; r: number }> = {
  weapon: { x: 0.3, y: -0.3, r: 0.18 },
  armor: { x: -0.32, y: 0.16, r: 0.15 },
  utility: { x: 0.32, y: 0.16, r: 0.15 },
};

interface ObstacleView {
  root: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  hpFill: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
  hp: number;
}

interface ItemView {
  root: Phaser.GameObjects.Container;
  count: Phaser.GameObjects.Text;
  itemId: string;
  pos: Pos;
}

const HP_COLORS = { high: 0x4ade80, mid: 0xfacc15, low: 0xf87171 };

function hpColor(ratio: number): number {
  return ratio > 0.5 ? HP_COLORS.high : ratio > 0.25 ? HP_COLORS.mid : HP_COLORS.low;
}

/**
 * Draws the board, obstacles, items and units, and plays effects for game events.
 * Player 0 is at the bottom of the screen. Sprites persist between renders so changes can be
 * animated; `render` always ends in the exact state given (the state is the source of truth).
 */
export class BoardView {
  private readonly obstacleLayer: Phaser.GameObjects.Container;
  private readonly itemLayer: Phaser.GameObjects.Container;
  private readonly moveLayer: Phaser.GameObjects.Container;
  private readonly unitLayer: Phaser.GameObjects.Container;
  private readonly attackLayer: Phaser.GameObjects.Container;
  readonly fxLayer: Phaser.GameObjects.Container;
  private readonly units = new Map<string, UnitView>();
  private readonly obstacles = new Map<string, ObstacleView>();
  private readonly items = new Map<string, ItemView>();
  private clickHandler: ((pos: Pos) => void) | null = null;
  private rendered = false;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly x: number,
    readonly y: number,
    readonly cell: number,
    readonly cols: number,
    readonly rows: number,
    /** Rotates the board by 180° (player 1 at the bottom, for the red player online). */
    readonly flipped = false,
  ) {
    this.drawGrid();
    this.obstacleLayer = scene.add.container(0, 0);
    this.itemLayer = scene.add.container(0, 0);
    this.moveLayer = scene.add.container(0, 0);
    this.unitLayer = scene.add.container(0, 0);
    this.attackLayer = scene.add.container(0, 0);
    this.fxLayer = scene.add.container(0, 0);
    const zone = scene.add
      .zone(x, y, cols * cell, rows * cell)
      .setOrigin(0)
      .setInteractive();
    zone.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      const pos = this.cellAt(pointer.worldX, pointer.worldY);
      if (pos && this.clickHandler) this.clickHandler(pos);
    });
  }

  onCellClick(handler: (pos: Pos) => void) {
    this.clickHandler = handler;
  }

  /** Centre of a cell, in screen coordinates. */
  toScreen(p: Pos): { x: number; y: number } {
    const col = this.flipped ? this.cols - 1 - p.x : p.x;
    const row = this.flipped ? p.y : this.rows - 1 - p.y;
    return {
      x: this.x + col * this.cell + this.cell / 2,
      y: this.y + row * this.cell + this.cell / 2,
    };
  }

  cellAt(sx: number, sy: number): Pos | null {
    const col = Math.floor((sx - this.x) / this.cell);
    const row = Math.floor((sy - this.y) / this.cell);
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return null;
    return this.flipped ? { x: this.cols - 1 - col, y: row } : { x: col, y: this.rows - 1 - row };
  }

  private drawGrid() {
    const g = this.scene.add.graphics();
    const c = this.cell;
    g.fillStyle(0x020617, 1);
    g.fillRoundedRect(this.x - 8, this.y - 8, this.cols * c + 16, this.rows * c + 16, 10);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const home = y === 0 ? 0 : y === this.rows - 1 ? 1 : null;
        const base = (x + y) % 2 === 0 ? COLORS.cellDark : COLORS.cellLight;
        const s = this.toScreen({ x, y });
        g.fillStyle(home === null ? base : COLORS.homeRow[home], 1);
        g.fillRect(s.x - c / 2, s.y - c / 2, c, c);
        // Subtle bevel.
        g.fillStyle(0xffffff, 0.04);
        g.fillRect(s.x - c / 2, s.y - c / 2, c, 2);
        g.fillStyle(0x000000, 0.12);
        g.fillRect(s.x - c / 2, s.y + c / 2 - 2, c, 2);
      }
    }
    // Leader starting cells: reaching the enemy one wins the game.
    for (const owner of [0, 1] as const) {
      const s = this.toScreen(leaderStart(owner, this.cols, this.rows));
      g.lineStyle(3, COLORS.leaderRing, 0.6);
      g.strokeRect(s.x - c / 2 + 3, s.y - c / 2 + 3, c - 6, c - 6);
    }
    g.lineStyle(2, COLORS.panelBorder, 1);
    g.strokeRect(this.x, this.y, this.cols * c, this.rows * c);
  }

  // --- Rendering ---------------------------------------------------------------------------

  render(state: GameState, h: BoardHighlights = {}) {
    this.syncObstacles(state);
    this.syncItems(state);
    this.syncUnits(state, h);
    this.drawHighlights(h);
    this.rendered = true;
  }

  private syncObstacles(state: GameState) {
    const c = this.cell;
    const alive = new Set(state.obstacles.map((o) => o.id));
    for (const [id, view] of this.obstacles) {
      if (!alive.has(id)) {
        view.root.destroy();
        this.obstacles.delete(id);
      }
    }
    for (const o of state.obstacles) {
      const maxHp = state.content.obstacles[o.typeId]?.maxHp ?? o.hp;
      let view = this.obstacles.get(o.id);
      if (!view) {
        const s = this.toScreen(o.pos);
        const sprite = this.scene.add
          .image(0, 0, tex.obstacle(o.typeId))
          .setDisplaySize(c * 0.94, c * 0.94);
        const barW = c * 0.56;
        const hpBg = this.scene.add.rectangle(-c * 0.06, c * 0.36, barW, 6, 0x000000, 0.7);
        const hpFill = this.scene.add
          .rectangle(-c * 0.06 - barW / 2, c * 0.36, barW, 4, hpColor(1))
          .setOrigin(0, 0.5);
        const hpText = this.scene.add
          .text(c * 0.3, c * 0.36, `${o.hp}`, {
            fontFamily: FONT,
            fontSize: "12px",
            color: "#fef3c7",
            fontStyle: "bold",
            stroke: "#000",
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setResolution(2);
        const root = this.scene.add.container(s.x, s.y, [sprite, hpBg, hpFill, hpText]);
        this.obstacleLayer.add(root);
        view = { root, sprite, hpFill, hpText, hp: o.hp };
        this.obstacles.set(o.id, view);
      }
      this.updateBar(view.hpFill, view.hp, o.hp, maxHp, c * 0.56);
      view.hp = o.hp;
      view.hpText.setText(`${o.hp}`);
    }
  }

  private syncItems(state: GameState) {
    const c = this.cell;
    // Only the top item of each cell is shown, with the stack size.
    const top = new Map<string, { id: string; itemId: string; pos: Pos; count: number }>();
    for (const g of state.groundItems) {
      const key = `${g.pos.x},${g.pos.y}`;
      const count = (top.get(key)?.count ?? 0) + 1;
      top.set(key, { id: g.id, itemId: g.itemId, pos: g.pos, count });
    }
    const shown = new Set([...top.values()].map((t) => t.id));
    for (const [id, view] of this.items) {
      if (!shown.has(id)) {
        view.root.destroy();
        this.items.delete(id);
      }
    }
    for (const t of top.values()) {
      let view = this.items.get(t.id);
      if (!view) {
        const s = this.toScreen(t.pos);
        const ox = -c * 0.25;
        const oy = c * 0.24;
        const bg = this.scene.add
          .circle(ox, oy, c * 0.22, COLORS.itemBg, 1)
          .setStrokeStyle(2, COLORS.itemBorder, 1);
        const icon = this.scene.add
          .image(ox, oy, tex.item(t.itemId))
          .setDisplaySize(c * 0.4, c * 0.4);
        const count = this.scene.add
          .text(ox + c * 0.2, oy - c * 0.16, "", {
            fontFamily: FONT,
            fontSize: "12px",
            color: "#fde047",
            fontStyle: "bold",
            stroke: "#000",
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setResolution(2);
        const root = this.scene.add.container(s.x, s.y, [bg, icon, count]);
        this.itemLayer.add(root);
        view = { root, count, itemId: t.itemId, pos: t.pos };
        this.items.set(t.id, view);
        if (this.rendered) {
          // Dropped items pop in.
          root.setScale(0);
          this.scene.tweens.add({ targets: root, scale: 1, duration: 300, ease: "Back.easeOut" });
        }
      }
      view.count.setText(t.count > 1 ? `×${t.count}` : "");
    }
  }

  private syncUnits(state: GameState, h: BoardHighlights) {
    const c = this.cell;
    const alive = new Set(state.units.map((u) => u.id));
    for (const [id, view] of this.units) {
      if (!alive.has(id)) {
        view.root.destroy();
        this.units.delete(id);
      }
    }
    for (const u of state.units) {
      const maxHp = state.content.classes[u.classId]?.maxHp ?? u.hp;
      const textureKey = tex.unit(u.classId, u.owner, u.isLeader);
      const s = this.toScreen(u.pos);
      let view = this.units.get(u.id);
      if (!view) {
        const selection = this.scene.add
          .circle(0, 0, c * 0.47)
          .setStrokeStyle(3, COLORS.selected, 1)
          .setVisible(false);
        const sprite = this.scene.add.image(0, 0, textureKey).setDisplaySize(c * 0.9, c * 0.9);
        const barW = c * 0.62;
        const hpBg = this.scene.add.rectangle(0, c * 0.42, barW + 2, 7, 0x000000, 0.75);
        const hpFill = this.scene.add
          .rectangle(-barW / 2, c * 0.42, barW, 5, hpColor(u.hp / maxHp))
          .setOrigin(0, 0.5);
        const badges = {} as Record<Slot, Badge>;
        for (const slot of SLOTS) {
          const { x, y, r } = BADGE_LAYOUT[slot];
          const bg = this.scene.add
            .circle(0, 0, c * r, COLORS.itemBg, 1)
            .setStrokeStyle(2, COLORS.itemBorder, 1);
          const icon = this.scene.add
            .image(0, 0, "__DEFAULT")
            .setDisplaySize(c * r * 1.55, c * r * 1.55);
          const badgeRoot = this.scene.add.container(c * x, c * y, [bg, icon]).setVisible(false);
          badges[slot] = { root: badgeRoot, icon, itemId: null };
        }
        const fortified = this.scene.add
          .image(-c * 0.3, -c * 0.3, tex.icon("fortified"))
          .setDisplaySize(c * 0.3, c * 0.3)
          .setVisible(false);
        const root = this.scene.add.container(s.x, s.y, [
          selection,
          sprite,
          hpBg,
          hpFill,
          ...SLOTS.map((slot) => badges[slot].root),
          fortified,
        ]);
        this.unitLayer.add(root);
        view = {
          root,
          sprite,
          hpFill,
          badges,
          fortified,
          selection,
          textureKey,
          hp: u.hp,
        };
        this.units.set(u.id, view);
      }
      view.root.setPosition(s.x, s.y);
      if (view.textureKey !== textureKey) {
        view.sprite.setTexture(textureKey).setDisplaySize(c * 0.9, c * 0.9);
        view.textureKey = textureKey;
      }
      for (const slot of SLOTS) {
        const badge = view.badges[slot];
        const itemId = u.items[slot];
        if (badge.itemId === itemId) continue;
        badge.itemId = itemId;
        badge.root.setVisible(itemId !== null);
        const size = c * BADGE_LAYOUT[slot].r * 1.55;
        if (itemId) badge.icon.setTexture(tex.item(itemId)).setDisplaySize(size, size);
      }
      view.fortified.setVisible(u.abilityActive);
      this.updateBar(view.hpFill, view.hp, u.hp, maxHp, c * 0.62);
      view.hp = u.hp;
      const selected = h.selectedUnitId === u.id;
      if (selected !== view.selection.visible) {
        view.selection.setVisible(selected);
        this.scene.tweens.killTweensOf(view.selection);
        if (selected) {
          view.selection.setAlpha(1);
          this.scene.tweens.add({
            targets: view.selection,
            alpha: 0.35,
            duration: 600,
            yoyo: true,
            repeat: -1,
          });
        }
      }
      view.root.setAlpha(h.activeUnitIds && !h.activeUnitIds.has(u.id) ? 0.5 : 1);
    }
  }

  private updateBar(
    bar: Phaser.GameObjects.Rectangle,
    oldHp: number,
    hp: number,
    maxHp: number,
    width: number,
  ) {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    bar.setFillStyle(hpColor(ratio));
    if (this.rendered && oldHp !== hp) {
      this.scene.tweens.add({
        targets: bar,
        width: width * ratio,
        duration: 350,
        ease: "Cubic.easeOut",
      });
    } else {
      bar.width = width * ratio;
    }
  }

  private drawHighlights(h: BoardHighlights) {
    const c = this.cell;
    this.moveLayer.removeAll(true);
    this.attackLayer.removeAll(true);
    for (const p of h.moveTargets ?? []) {
      const s = this.toScreen(p);
      const dot = this.scene.add
        .circle(s.x, s.y, c * 0.13, COLORS.move, 0.85)
        .setStrokeStyle(2, 0xffffff, 0.5);
      this.moveLayer.add(dot);
    }
    for (const option of h.attackOptions ?? []) {
      for (const hit of option.hits) {
        if (hit.pos.x === option.target.x && hit.pos.y === option.target.y) continue;
        const s = this.toScreen(hit.pos);
        this.attackLayer.add(
          this.scene.add.rectangle(s.x, s.y, c - 12, c - 12).setStrokeStyle(2, COLORS.splash, 0.7),
        );
      }
      const s = this.toScreen(option.target);
      const frame = this.scene.add
        .rectangle(s.x, s.y, c - 4, c - 4)
        .setStrokeStyle(4, COLORS.attack, 1);
      this.attackLayer.add(frame);
      this.scene.tweens.add({ targets: frame, alpha: 0.45, duration: 500, yoyo: true, repeat: -1 });
    }
  }

  // --- Effects -----------------------------------------------------------------------------

  /** Plays the effects of `events` (from the state currently drawn). Call `render` afterwards. */
  async animate(events: GameEvent[], before: GameState) {
    for (const e of events) {
      switch (e.type) {
        case "moved":
          await this.animateMove(e.unitId, e.to);
          break;
        case "pickedUp":
          await this.animatePickup(e.unitId, e.itemId, before);
          break;
        case "healed":
          if (e.amount > 0) this.animateHeal(e.unitId, e.amount);
          break;
        case "attacked":
          await this.animateAttack(e.unitId, e.hits, before);
          break;
        case "unitKilled":
          await this.animateDeath(e.unitId, before);
          break;
        case "obstacleDestroyed":
          await this.animateObstacleDestroyed(e.obstacleId, before);
          break;
        case "abilityUsed":
          await this.animateAbility(e.unitId, before);
          break;
        default:
          break;
      }
    }
  }

  private async animateMove(unitId: string, to: Pos) {
    const view = this.units.get(unitId);
    if (!view) return;
    const s = this.toScreen(to);
    sfx.play("step", { vary: 0.08, volume: 0.8 });
    await tween(this.scene, {
      targets: view.root,
      x: s.x,
      y: s.y,
      duration: 220,
      ease: "Quad.easeOut",
    });
    burst(this.scene, this.fxLayer, s.x, s.y + this.cell * 0.3, {
      texture: "smoke",
      count: 5,
      speed: 40,
      scale: 0.35,
      lifespan: 350,
    });
  }

  private async animatePickup(unitId: string, itemId: string, before: GameState) {
    const view = this.units.get(unitId);
    if (!view) return;
    const name = before.content.items[itemId]?.name ?? itemId;
    sfx.play("pickup");
    const ground = [...this.items.entries()].find(
      ([, v]) =>
        v.itemId === itemId &&
        this.toScreen(v.pos).x === view.root.x &&
        this.toScreen(v.pos).y === view.root.y,
    );
    if (ground) {
      const [id, itemView] = ground;
      this.items.delete(id);
      itemView.root.setDepth(10);
      await tween(this.scene, {
        targets: itemView.root,
        x: view.root.x + this.cell * 0.5,
        y: view.root.y - this.cell * 0.05,
        scale: 0.7,
        alpha: 0.2,
        duration: 260,
        ease: "Back.easeIn",
      });
      itemView.root.destroy();
    }
    ring(this.scene, this.fxLayer, view.root.x, view.root.y, COLORS.item, 26);
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      tint: COLORS.item,
      count: 10,
      speed: 120,
      scale: 0.3,
    });
    void floatText(
      this.scene,
      this.fxLayer,
      view.root.x,
      view.root.y - this.cell * 0.4,
      `+ ${name}`,
      "#fde047",
      18,
    );
    const item = before.content.items[itemId];
    this.scene.tweens.add({
      targets: view.badges[item ? itemSlot(item) : "weapon"].root,
      scale: { from: 1.8, to: 1 },
      duration: 350,
      ease: "Back.easeOut",
    });
    await wait(this.scene, 200);
  }

  private async animateAbility(unitId: string, before: GameState) {
    const view = this.units.get(unitId);
    const unit = before.units.find((u) => u.id === unitId);
    if (!view || !unit) return;
    const ability = before.content.classes[unit.classId]?.ability;
    sfx.play("ability");
    const shield = this.scene.add
      .image(view.root.x, view.root.y, tex.icon("fortified"))
      .setDisplaySize(this.cell * 0.9, this.cell * 0.9)
      .setAlpha(0.9);
    this.fxLayer.add(shield);
    ring(this.scene, this.fxLayer, view.root.x, view.root.y, 0x38bdf8, 30, 500);
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      tint: [0x38bdf8, 0xffffff],
      count: 14,
      speed: 120,
      scale: 0.35,
    });
    void floatText(
      this.scene,
      this.fxLayer,
      view.root.x,
      view.root.y - this.cell * 0.45,
      ability?.name ?? "",
      "#7dd3fc",
      16,
    );
    await tween(this.scene, {
      targets: shield,
      scale: shield.scale * 0.33,
      x: view.root.x - this.cell * 0.3,
      y: view.root.y - this.cell * 0.3,
      duration: 450,
      delay: 150,
      ease: "Cubic.easeIn",
    });
    shield.destroy();
  }

  private animateHeal(unitId: string, amount: number) {
    const view = this.units.get(unitId);
    if (!view) return;
    sfx.play("heal");
    ring(this.scene, this.fxLayer, view.root.x, view.root.y, 0x4ade80, 28);
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      tint: 0x4ade80,
      count: 12,
      speed: 90,
      scale: 0.35,
      gravityY: -120,
    });
    void floatText(
      this.scene,
      this.fxLayer,
      view.root.x + 14,
      view.root.y - this.cell * 0.2,
      `+${amount}`,
      "#4ade80",
      24,
    );
  }

  private async animateAttack(
    unitId: string,
    hits: { kind: "unit" | "obstacle"; id: string; pos: Pos; damage: number }[],
    before: GameState,
  ) {
    const attacker = this.units.get(unitId);
    if (!attacker) return;
    const unit = before.units.find((u) => u.id === unitId);
    if (unit) sfx.play(weaponSound(before.content, weaponOf(before, unit).id), { vary: 0.05 });
    const from = { x: attacker.root.x, y: attacker.root.y };
    const first = hits[0];
    if (first) {
      // Recoil towards the target.
      const t = this.toScreen(first.pos);
      const len = Math.hypot(t.x - from.x, t.y - from.y) || 1;
      void tween(this.scene, {
        targets: attacker.root,
        x: from.x + ((t.x - from.x) / len) * 8,
        y: from.y + ((t.y - from.y) / len) * 8,
        duration: 70,
        yoyo: true,
        ease: "Quad.easeOut",
      });
    }
    burst(this.scene, this.fxLayer, from.x, from.y, {
      tint: [0xfde047, 0xfb923c],
      count: 8,
      speed: 110,
      scale: 0.35,
      lifespan: 220,
    });
    const tracers = this.scene.add.graphics();
    this.fxLayer.add(tracers);
    for (const hit of hits) {
      const t = this.toScreen(hit.pos);
      tracers.lineStyle(5, 0xfb923c, 0.5);
      tracers.lineBetween(from.x, from.y, t.x, t.y);
      tracers.lineStyle(2, 0xfef9c3, 1);
      tracers.lineBetween(from.x, from.y, t.x, t.y);
    }
    this.scene.tweens.add({
      targets: tracers,
      alpha: 0,
      duration: 260,
      onComplete: () => tracers.destroy(),
    });
    await wait(this.scene, 90);

    await Promise.all(
      hits.map(async (hit) => {
        const s = this.toScreen(hit.pos);
        const target = hit.kind === "unit" ? this.units.get(hit.id) : this.obstacles.get(hit.id);
        burst(this.scene, this.fxLayer, s.x, s.y, {
          tint: [0xfde047, 0xf97316, 0xffffff],
          count: 14,
          speed: 170,
          scale: 0.4,
        });
        void floatText(
          this.scene,
          this.fxLayer,
          s.x,
          s.y - this.cell * 0.3,
          `-${hit.damage}`,
          "#f87171",
          26,
        );
        if (hit.kind === "unit") {
          sfx.play("hit", { vary: 0.08 });
        } else {
          const typeId = before.obstacles.find((o) => o.id === hit.id)?.typeId ?? "";
          sfx.play(obstacleSounds(typeId).hit, { vary: 0.08 });
        }
        if (!target) return;
        flash(this.scene, target.sprite, hit.kind === "unit" ? 0xff3b3b : 0xffffff);
        await shake(this.scene, target.root, hit.kind === "unit" ? 6 : 3);
      }),
    );
    await wait(this.scene, 120);
  }

  private async animateDeath(unitId: string, before: GameState) {
    const view = this.units.get(unitId);
    if (!view) return;
    this.units.delete(unitId);
    const owner: PlayerId = before.units.find((u) => u.id === unitId)?.owner ?? 0;
    sfx.play("death");
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      texture: "smoke",
      count: 10,
      speed: 70,
      scale: 0.8,
      lifespan: 700,
    });
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      texture: "debris",
      tint: COLORS.player[owner],
      count: 10,
      speed: 160,
      scale: 0.18,
      lifespan: 600,
      gravityY: 300,
    });
    await tween(this.scene, {
      targets: view.root,
      alpha: 0,
      scale: 0.4,
      angle: 35,
      duration: 380,
      ease: "Cubic.easeIn",
    });
    view.root.destroy();
  }

  private async animateObstacleDestroyed(obstacleId: string, before: GameState) {
    const view = this.obstacles.get(obstacleId);
    if (!view) return;
    this.obstacles.delete(obstacleId);
    const typeId = before.obstacles.find((o) => o.id === obstacleId)?.typeId ?? "";
    sfx.play(obstacleSounds(typeId).destroyed);
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      texture: "debris",
      tint: COLORS.obstacle[typeId] ?? 0x94a3b8,
      count: 16,
      speed: 200,
      scale: 0.22,
      lifespan: 650,
      gravityY: 350,
    });
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      texture: "smoke",
      count: 8,
      speed: 60,
      scale: 0.9,
      lifespan: 800,
    });
    await tween(this.scene, {
      targets: view.root,
      alpha: 0,
      scale: 0.6,
      duration: 300,
      ease: "Cubic.easeIn",
    });
    view.root.destroy();
  }

  /** Effect played when a card is given to a unit (customization). */
  playAssign(unitId: string, color: number, label: string) {
    const view = this.units.get(unitId);
    if (!view) return;
    sfx.play("assign", { vary: 0.06 });
    const base = (this.cell * 0.9) / view.sprite.width;
    this.scene.tweens.killTweensOf(view.sprite);
    view.sprite.setScale(base * 1.5);
    this.scene.tweens.add({
      targets: view.sprite,
      scale: base,
      duration: 420,
      ease: "Back.easeOut",
    });
    ring(this.scene, this.fxLayer, view.root.x, view.root.y, color, 30, 500);
    burst(this.scene, this.fxLayer, view.root.x, view.root.y, {
      tint: [color, 0xffffff],
      count: 16,
      speed: 150,
      scale: 0.35,
    });
    void floatText(
      this.scene,
      this.fxLayer,
      view.root.x,
      view.root.y - this.cell * 0.45,
      label,
      "#ffffff",
      16,
    );
  }

  /** Screen position of a unit sprite, if it is on the board. */
  unitScreenPos(unitId: string): { x: number; y: number } | null {
    const view = this.units.get(unitId);
    return view ? { x: view.root.x, y: view.root.y } : null;
  }
}
