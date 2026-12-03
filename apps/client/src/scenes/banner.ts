import type * as Phaser from "phaser";
import { sfx } from "../audio";
import { FONT, GAME_HEIGHT, GAME_WIDTH } from "../theme";

/** A band that slides across the screen with a short message (turn changes...). */
export function showBanner(scene: Phaser.Scene, message: string, color: number) {
  sfx.play("whoosh", { volume: 0.7 });
  const y = GAME_HEIGHT / 2 - 20;
  const band = scene.add
    .rectangle(0, 0, GAME_WIDTH, 84, color, 0.92)
    .setStrokeStyle(3, 0xffffff, 0.4);
  const label = scene.add
    .text(0, 0, message, {
      fontFamily: FONT,
      fontSize: "34px",
      color: "#ffffff",
      fontStyle: "bold",
      stroke: "#0f172a",
      strokeThickness: 6,
    })
    .setOrigin(0.5)
    .setResolution(2);
  const container = scene.add.container(-GAME_WIDTH, y, [band, label]).setDepth(1000);
  scene.tweens.chain({
    targets: container,
    tweens: [
      { x: GAME_WIDTH / 2, duration: 280, ease: "Cubic.easeOut" },
      { x: GAME_WIDTH / 2, duration: 650 },
      { x: GAME_WIDTH * 1.6, alpha: 0, duration: 260, ease: "Cubic.easeIn" },
    ],
    onComplete: () => container.destroy(),
  });
}
