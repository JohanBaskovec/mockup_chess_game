import type * as Phaser from "phaser";
import { sfx } from "./audio";
import { COLORS, FONT } from "./theme";

export interface ButtonOptions {
  width?: number;
  height?: number;
  color?: number;
  fontSize?: number;
  enabled?: boolean;
}

/** A rounded, touch-friendly button. */
export function addButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  options: ButtonOptions = {},
): Phaser.GameObjects.Container {
  const { width = 220, height = 56, fontSize = 22, enabled = true } = options;
  const color = enabled ? (options.color ?? COLORS.button) : COLORS.buttonDisabled;
  const bg = scene.add.rectangle(0, 0, width, height, color).setStrokeStyle(2, 0xffffff, 0.15);
  const text = scene.add
    .text(0, 0, label, {
      fontFamily: FONT,
      fontSize: `${fontSize}px`,
      color: "#ffffff",
      fontStyle: "bold",
    })
    .setOrigin(0.5)
    .setResolution(2);
  const container = scene.add.container(x, y, [bg, text]);
  container.setSize(width, height);
  if (enabled) {
    container.setInteractive({ useHandCursor: true });
    container.on("pointerdown", () => bg.setAlpha(0.7));
    container.on("pointerout", () => bg.setAlpha(1));
    container.on("pointerup", () => {
      bg.setAlpha(1);
      sfx.play("click");
      onClick();
    });
  } else {
    text.setAlpha(0.6);
  }
  return container;
}

export function addText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  size = 20,
  color = COLORS.text,
  bold = false,
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color,
      fontStyle: bold ? "bold" : "normal",
    })
    .setResolution(2);
}
