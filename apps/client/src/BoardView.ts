import type { AttackOption, GameState, Pos } from "@game/engine";
import { itemsAt } from "@game/engine";
import type * as Phaser from "phaser";
import { COLORS, FONT } from "./theme";

export interface BoardHighlights {
  selectedUnitId?: string | null;
  moveTargets?: Pos[];
  attackOptions?: AttackOption[];
  /** Units drawn at full opacity; others are dimmed. Undefined = all at full opacity. */
  activeUnitIds?: Set<string>;
}

/**
 * Draws the board, obstacles, items and units. Player 0 is at the bottom of the screen.
 * The view is rebuilt from the state on every `render`: the state is the single source of truth.
 */
export class BoardView {
  private readonly layer: Phaser.GameObjects.Container;
  private clickHandler: ((pos: Pos) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly x: number,
    readonly y: number,
    readonly cell: number,
    readonly cols: number,
    readonly rows: number,
  ) {
    this.drawGrid();
    this.layer = scene.add.container(0, 0);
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
    return {
      x: this.x + p.x * this.cell + this.cell / 2,
      y: this.y + (this.rows - 1 - p.y) * this.cell + this.cell / 2,
    };
  }

  cellAt(sx: number, sy: number): Pos | null {
    const col = Math.floor((sx - this.x) / this.cell);
    const row = Math.floor((sy - this.y) / this.cell);
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return null;
    return { x: col, y: this.rows - 1 - row };
  }

  private drawGrid() {
    const g = this.scene.add.graphics();
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const home = y === 0 ? 0 : y === this.rows - 1 ? 1 : null;
        const base = (x + y) % 2 === 0 ? COLORS.cellDark : COLORS.cellLight;
        g.fillStyle(home === null ? base : COLORS.homeRow[home], 1);
        const s = this.toScreen({ x, y });
        g.fillRect(s.x - this.cell / 2, s.y - this.cell / 2, this.cell, this.cell);
      }
    }
    g.lineStyle(2, COLORS.panelBorder, 1);
    g.strokeRect(this.x, this.y, this.cols * this.cell, this.rows * this.cell);
  }

  render(state: GameState, h: BoardHighlights = {}) {
    this.layer.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.layer.add(o);
      return o;
    };
    const c = this.cell;
    const text = (x: number, y: number, value: string, size: number, color = "#ffffff") =>
      add(
        this.scene.add
          .text(x, y, value, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: "bold" })
          .setOrigin(0.5)
          .setResolution(2),
      );

    // Enemy leader starting cells (victory squares).
    for (const owner of [0, 1] as const) {
      const s = this.toScreen({ x: (this.cols - 1) / 2, y: owner === 0 ? 0 : this.rows - 1 });
      add(
        this.scene.add.rectangle(s.x, s.y, c - 6, c - 6).setStrokeStyle(2, COLORS.leaderRing, 0.5),
      );
    }

    for (const o of state.obstacles) {
      const s = this.toScreen(o.pos);
      const type = state.content.obstacles[o.typeId];
      add(
        this.scene.add
          .rectangle(s.x, s.y, c * 0.86, c * 0.86, COLORS.obstacle[o.typeId] ?? 0x64748b)
          .setStrokeStyle(2, 0x000000, 0.4),
      );
      text(s.x, s.y - c * 0.12, type?.shortName ?? "?", c * 0.26);
      text(s.x, s.y + c * 0.2, `${o.hp}`, c * 0.2, "#fef3c7");
    }

    const seen = new Set<string>();
    for (const g of state.groundItems) {
      const key = `${g.pos.x},${g.pos.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const stack = itemsAt(state, g.pos);
      const top = stack[stack.length - 1];
      if (!top) continue;
      const item = state.content.items[top.itemId];
      const s = this.toScreen(g.pos);
      const ix = s.x - c * 0.26;
      const iy = s.y + c * 0.26;
      add(
        this.scene.add
          .rectangle(ix, iy, c * 0.42, c * 0.36, COLORS.item)
          .setStrokeStyle(1, 0x000000, 0.5),
      );
      text(ix, iy, item?.shortName ?? "?", c * 0.2, "#1f2937");
      if (stack.length > 1)
        text(ix + c * 0.22, iy - c * 0.18, `×${stack.length}`, c * 0.16, "#fde047");
    }

    for (const p of h.moveTargets ?? []) {
      const s = this.toScreen(p);
      add(this.scene.add.circle(s.x, s.y, c * 0.14, COLORS.move, 0.85));
    }

    for (const option of h.attackOptions ?? []) {
      for (const hit of option.hits) {
        if (hit.pos.x === option.target.x && hit.pos.y === option.target.y) continue;
        const s = this.toScreen(hit.pos);
        add(
          this.scene.add.rectangle(s.x, s.y, c - 10, c - 10).setStrokeStyle(2, COLORS.splash, 0.6),
        );
      }
      const s = this.toScreen(option.target);
      add(this.scene.add.rectangle(s.x, s.y, c - 4, c - 4).setStrokeStyle(4, COLORS.attack, 1));
    }

    for (const u of state.units) {
      const s = this.toScreen(u.pos);
      const unitClass = state.content.classes[u.classId];
      const dim = h.activeUnitIds !== undefined && !h.activeUnitIds.has(u.id);
      const alpha = dim ? 0.55 : 1;
      const r = c * 0.36;
      if (h.selectedUnitId === u.id) {
        add(this.scene.add.circle(s.x, s.y, r + 6, COLORS.selected, 0.9));
      }
      const body = add(this.scene.add.circle(s.x, s.y, r, COLORS.player[u.owner], alpha));
      if (u.isLeader) body.setStrokeStyle(4, COLORS.leaderRing, 1);
      else body.setStrokeStyle(2, 0x000000, 0.5);
      text(
        s.x,
        s.y - 2,
        u.isLeader ? "★" : (unitClass?.shortName ?? "?"),
        c * (u.isLeader ? 0.34 : 0.26),
      ).setAlpha(alpha);

      // HP bar.
      const maxHp = unitClass?.maxHp ?? u.hp;
      const bw = c * 0.7;
      const by = s.y + r + 4;
      add(this.scene.add.rectangle(s.x, by, bw, 5, 0x000000, 0.6));
      const ratio = Math.max(0, Math.min(1, u.hp / maxHp));
      const hpColor = ratio > 0.5 ? 0x4ade80 : ratio > 0.25 ? 0xfacc15 : 0xf87171;
      add(this.scene.add.rectangle(s.x - bw / 2, by, bw * ratio, 5, hpColor).setOrigin(0, 0.5));

      // Carried item badge.
      if (u.itemId) {
        const item = state.content.items[u.itemId];
        const bx = s.x + r * 0.8;
        const byy = s.y - r * 0.8;
        add(this.scene.add.circle(bx, byy, c * 0.16, COLORS.item).setStrokeStyle(1, 0x000000, 0.6));
        text(bx, byy, item?.shortName ?? "?", c * 0.15, "#1f2937");
      }
    }
  }
}
