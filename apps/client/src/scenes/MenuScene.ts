import * as Phaser from "phaser";
import { tex } from "../art/textures";
import { startSession } from "../session";
import { COLORS, GAME_WIDTH } from "../theme";
import { addButton, addText } from "../ui";
import { autoDraft } from "./auto";

export class MenuScene extends Phaser.Scene {
  constructor() {
    super("menu");
  }

  create() {
    const cx = GAME_WIDTH / 2;
    // Two squads facing each other.
    const classes = ["scout", "heavy", "paratrooper", "leader", "ranger", "assault", "trooper"];
    classes.forEach((classId, i) => {
      const x = cx + (i - 3) * 78;
      const leader = classId === "leader";
      const red = this.add.image(x, 70, tex.unit(classId, 1, leader)).setDisplaySize(64, 64);
      const blue = this.add.image(x, 650, tex.unit(classId, 0, leader)).setDisplaySize(64, 64);
      for (const [img, from] of [
        [red, -80],
        [blue, 800],
      ] as const) {
        const y = img.y;
        img.y = from;
        this.tweens.add({ targets: img, y, duration: 500, delay: i * 60, ease: "Back.easeOut" });
      }
    });
    for (const [itemId, x, angle] of [
      ["sniper", cx - 330, -20],
      ["shotgun", cx + 330, 20],
    ] as const) {
      this.add
        .image(x, 175, tex.item(itemId))
        .setDisplaySize(120, 120)
        .setAngle(angle)
        .setAlpha(0.9);
    }
    addText(this, cx, 170, "TACTICAL CHESS", 64, COLORS.text, true).setOrigin(0.5);
    addText(this, cx, 240, "Prototype — règles et valeurs provisoires", 22, COLORS.muted).setOrigin(
      0.5,
    );

    addButton(
      this,
      cx,
      360,
      "Partie locale (2 joueurs)",
      () => {
        startSession();
        this.scene.start("draft");
      },
      { width: 420, height: 68 },
    );
    addButton(
      this,
      cx,
      450,
      "Partie rapide (draft auto)",
      () => {
        const s = startSession();
        autoDraft(s);
        this.scene.start("customization");
      },
      { width: 420, height: 68, color: 0x0f766e },
    );
    addText(this, cx, 560, "En ligne et contre l'IA : bientôt", 20, COLORS.muted).setOrigin(0.5);
  }
}
