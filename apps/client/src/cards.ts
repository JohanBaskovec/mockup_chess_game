import type { Content } from "@game/content";
import { getMovementPattern } from "@game/engine";
import type * as Phaser from "phaser";
import { classColor, tex } from "./art/textures";
import { describeMovement } from "./describe";
import { COLORS, FONT } from "./theme";

export const CARD_W = 220;
export const CARD_H = 320;

export interface CardOptions {
  /** Copies left; shown as a chip in the header. */
  count?: number | null;
  /** Border colour (e.g. the colour of the player who picks). */
  borderColor?: number;
  dimmed?: boolean;
}

function darken(color: number, factor: number): number {
  const r = Math.floor(((color >> 16) & 0xff) * factor);
  const g = Math.floor(((color >> 8) & 0xff) * factor);
  const b = Math.floor((color & 0xff) * factor);
  return (r << 16) | (g << 8) | b;
}

function text(
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  size: number,
  color: string,
  bold = false,
) {
  return scene.add
    .text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color,
      fontStyle: bold ? "bold" : "normal",
    })
    .setResolution(2);
}

/** A full class card: header, emblem, HP, movement diagram and description. */
export function createClassCard(
  scene: Phaser.Scene,
  content: Content,
  classId: string,
  x: number,
  y: number,
  options: CardOptions = {},
): Phaser.GameObjects.Container {
  const unitClass = content.classes[classId];
  const accent = classColor(classId);
  const W = CARD_W;
  const H = CARD_H;
  const top = -H / 2;
  const parts: Phaser.GameObjects.GameObject[] = [];

  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.45);
  g.fillRoundedRect(-W / 2 + 4, top + 7, W, H, 14);
  g.fillStyle(0x172033, 1);
  g.fillRoundedRect(-W / 2, top, W, H, 14);
  g.fillStyle(accent, 1);
  g.fillRoundedRect(-W / 2, top, W, 66, { tl: 14, tr: 14, bl: 0, br: 0 });
  g.fillStyle(0xffffff, 0.12);
  g.fillRoundedRect(-W / 2, top, W, 30, { tl: 14, tr: 14, bl: 0, br: 0 });
  g.lineStyle(3, options.borderColor ?? darken(accent, 1.2), 1);
  g.strokeRoundedRect(-W / 2, top, W, H, 14);
  parts.push(g);

  parts.push(
    text(scene, 0, top + 26, unitClass?.name ?? classId, 22, "#ffffff", true).setOrigin(0.5),
  );

  // Emblem medallion overlapping the header.
  parts.push(
    scene.add.circle(0, top + 70, 30, darken(accent, 0.6)).setStrokeStyle(3, 0xffffff, 0.9),
  );
  parts.push(scene.add.image(0, top + 70, tex.emblem(classId)).setDisplaySize(38, 38));

  if (options.count !== undefined && options.count !== null) {
    parts.push(scene.add.circle(W / 2 - 24, top + 70, 17, 0x0f172a).setStrokeStyle(2, accent, 1));
    parts.push(
      text(scene, W / 2 - 24, top + 70, `×${options.count}`, 15, "#ffffff", true).setOrigin(0.5),
    );
  }

  // HP.
  parts.push(scene.add.image(-W / 2 + 30, top + 70, tex.icon("heart")).setDisplaySize(26, 26));
  parts.push(
    text(
      scene,
      -W / 2 + 30,
      top + 92,
      `${unitClass?.maxHp ?? "?"} PV`,
      14,
      "#86efac",
      true,
    ).setOrigin(0.5),
  );

  // Movement diagram: 7 × 7 grid seen from the player, forward = up.
  if (unitClass) {
    const radius = 3;
    const cs = 13;
    const size = (radius * 2 + 1) * cs;
    const gx = -size / 2;
    const gy = top + 114;
    const reach = new Set(getMovementPattern(unitClass, radius).map(([dx, dy]) => `${dx},${dy}`));
    const d = scene.add.graphics();
    for (let row = 0; row <= radius * 2; row++) {
      for (let col = 0; col <= radius * 2; col++) {
        const dx = col - radius;
        const dy = radius - row;
        const isCenter = dx === 0 && dy === 0;
        const reachable = reach.has(`${dx},${dy}`);
        d.fillStyle(reachable ? accent : (row + col) % 2 === 0 ? 0x263247 : 0x2d3a50, 1);
        d.fillRect(gx + col * cs, gy + row * cs, cs - 1, cs - 1);
        if (isCenter) {
          d.fillStyle(0xffffff, 1);
          d.fillCircle(gx + col * cs + cs / 2 - 0.5, gy + row * cs + cs / 2 - 0.5, cs / 2 - 1.5);
        }
      }
    }
    parts.push(d);
    parts.push(text(scene, gx + size + 6, gy - 2, "▲ avant", 10, COLORS.muted));
    parts.push(
      text(scene, 0, gy + size + 8, describeMovement(unitClass), 13, "#cbd5e1")
        .setOrigin(0.5, 0)
        .setAlign("center")
        .setWordWrapWidth(W - 26),
    );
    parts.push(
      text(scene, 0, gy + size + 48, unitClass.description, 12, COLORS.muted)
        .setOrigin(0.5, 0)
        .setAlign("center")
        .setWordWrapWidth(W - 26),
    );
  }

  const card = scene.add.container(x, y, parts);
  card.setSize(W, H);
  if (options.dimmed) card.setAlpha(0.4);
  return card;
}

export interface ChipOptions {
  selected?: boolean;
  selectedColor?: number;
  enabled?: boolean;
  width?: number;
}

/** A compact class token: emblem + label. Used for hands and the customization picker. */
export function createClassChip(
  scene: Phaser.Scene,
  classId: string,
  label: string,
  x: number,
  y: number,
  options: ChipOptions = {},
): Phaser.GameObjects.Container {
  const { selected = false, enabled = true, width = 170 } = options;
  const accent = classColor(classId);
  const h = 52;
  const g = scene.add.graphics();
  g.fillStyle(selected ? darken(accent, 0.75) : 0x172033, 1);
  g.fillRoundedRect(-width / 2, -h / 2, width, h, 12);
  g.lineStyle(selected ? 4 : 2, selected ? (options.selectedColor ?? 0xffffff) : accent, 1);
  g.strokeRoundedRect(-width / 2, -h / 2, width, h, 12);
  const medallion = scene.add
    .circle(-width / 2 + 26, 0, 18, darken(accent, 0.6))
    .setStrokeStyle(2, accent, 1);
  const icon = scene.add.image(-width / 2 + 26, 0, tex.emblem(classId)).setDisplaySize(22, 22);
  const t = text(scene, -width / 2 + 52, 0, label, 15, "#ffffff", true).setOrigin(0, 0.5);
  const chip = scene.add.container(x, y, [g, medallion, icon, t]);
  chip.setSize(width, h);
  if (!enabled) chip.setAlpha(0.4);
  return chip;
}
