import * as Phaser from "phaser";
import { tex } from "./art/textures";
import { FONT } from "./theme";

/** Runs a tween and resolves when it completes. */
export function tween(
  scene: Phaser.Scene,
  config: Phaser.Types.Tweens.TweenBuilderConfig,
): Promise<void> {
  return new Promise((resolve) => {
    scene.tweens.add({ ...config, onComplete: () => resolve() });
  });
}

export function wait(scene: Phaser.Scene, ms: number): Promise<void> {
  return new Promise((resolve) => scene.time.delayedCall(ms, resolve));
}

/** Text that rises and fades out (damage numbers, pickups...). */
export function floatText(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  value: string,
  color: string,
  size = 22,
): Promise<void> {
  const text = scene.add
    .text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color,
      fontStyle: "bold",
      stroke: "#0f172a",
      strokeThickness: 5,
    })
    .setOrigin(0.5)
    .setResolution(2)
    .setScale(0.6);
  layer.add(text);
  scene.tweens.add({ targets: text, scale: 1, duration: 140, ease: "Back.easeOut" });
  return tween(scene, {
    targets: text,
    y: y - 42,
    alpha: { from: 1, to: 0 },
    delay: 380,
    duration: 650,
    ease: "Quad.easeIn",
  }).then(() => text.destroy());
}

/** An expanding, fading circle. */
export function ring(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  color: number,
  radius = 30,
  duration = 450,
): Promise<void> {
  const circle = scene.add.circle(x, y, radius).setStrokeStyle(4, color, 1).setScale(0.4);
  layer.add(circle);
  return tween(scene, {
    targets: circle,
    scale: 1.6,
    alpha: { from: 1, to: 0 },
    duration,
    ease: "Cubic.easeOut",
  }).then(() => circle.destroy());
}

/** A one-shot particle burst. */
export function burst(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  options: {
    texture?: "spark" | "smoke" | "debris";
    tint?: number | number[];
    count?: number;
    speed?: number;
    scale?: number;
    lifespan?: number;
    gravityY?: number;
  } = {},
) {
  const {
    texture = "spark",
    tint = 0xffffff,
    count = 12,
    speed = 160,
    scale = 0.45,
    lifespan = 450,
    gravityY = 0,
  } = options;
  const emitter = scene.add.particles(x, y, tex.fx(texture), {
    speed: { min: speed * 0.4, max: speed },
    angle: { min: 0, max: 360 },
    lifespan,
    scale: { start: scale, end: 0 },
    alpha: { start: 1, end: 0 },
    rotate: texture === "debris" ? { min: 0, max: 360 } : 0,
    gravityY,
    tint,
    emitting: false,
  });
  layer.add(emitter);
  emitter.explode(count);
  scene.time.delayedCall(lifespan + 100, () => emitter.destroy());
}

/** Quick horizontal shake of a game object around its current position. */
export function shake(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  amount = 5,
): Promise<void> {
  const x = target.x;
  return tween(scene, {
    targets: target,
    x: { from: x - amount, to: x + amount },
    duration: 45,
    yoyo: true,
    repeat: 2,
    ease: "Sine.easeInOut",
  }).then(() => {
    target.x = x;
  });
}

/** Briefly fills an image with a colour (hit flash). */
export function flash(
  scene: Phaser.Scene,
  image: Phaser.GameObjects.Image,
  color = 0xffffff,
  ms = 110,
) {
  image.setTint(color).setTintMode(Phaser.TintModes.FILL);
  scene.time.delayedCall(ms, () => {
    if (image.active) image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  });
}
