import type { AiLevel } from "@game/ai";
import { isGameCode } from "@game/protocol";
import * as Phaser from "phaser";
import { tex } from "../art/textures";
import { createOnlineGame } from "../online";
import { startSession } from "../session";
import { COLORS, GAME_WIDTH } from "../theme";
import { addButton, addText } from "../ui";

const LEVELS: [AiLevel, string][] = [
  ["easy", "Facile"],
  ["normal", "Normal"],
  ["hard", "Difficile"],
];

/** Last AI level chosen (kept while the page is open). */
let aiLevel: AiLevel = "normal";

export class MenuScene extends Phaser.Scene {
  private levelRow!: Phaser.GameObjects.Container;
  private status!: Phaser.GameObjects.Text;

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
      320,
      "Partie locale (2 joueurs)",
      () => {
        startSession();
        this.scene.start("draft");
      },
      { width: 420, height: 64 },
    );
    addButton(
      this,
      cx,
      404,
      "Contre l'IA",
      () => {
        startSession({ player: 1, level: aiLevel });
        this.scene.start("draft");
      },
      { width: 420, height: 64, color: 0x9333ea },
    );
    this.levelRow = this.add.container(0, 0);
    this.drawLevels();
    addButton(this, cx - 107, 546, "Créer en ligne", () => void this.createOnline(), {
      width: 206,
      height: 56,
      fontSize: 19,
      color: 0x0f766e,
    });
    addButton(this, cx + 107, 546, "Rejoindre", () => this.joinOnline(), {
      width: 206,
      height: 56,
      fontSize: 19,
      color: 0x0f766e,
    });
    this.status = addText(this, cx, 594, "", 16, "#fca5a5").setOrigin(0.5);
  }

  private async createOnline() {
    this.status.setColor(COLORS.muted).setText("Création de la partie…");
    try {
      const code = await createOnlineGame();
      this.scene.start("lobby", { code });
    } catch {
      this.status
        .setColor("#fca5a5")
        .setText("Serveur injoignable (en local : lancer pnpm dev:worker).");
    }
  }

  private joinOnline() {
    const raw = window.prompt("Code de la partie (6 caractères) :");
    if (raw === null) return;
    const code = raw.trim().toUpperCase();
    if (!isGameCode(code)) {
      this.status.setColor("#fca5a5").setText(`Code invalide : « ${raw.trim()} »`);
      return;
    }
    this.scene.start("lobby", { code });
  }

  /** Difficulty selector for the AI. */
  private drawLevels() {
    this.levelRow.removeAll(true);
    const cx = GAME_WIDTH / 2;
    LEVELS.forEach(([level, label], i) => {
      const selected = level === aiLevel;
      this.levelRow.add(
        addButton(
          this,
          cx + (i - 1) * 140,
          470,
          label,
          () => {
            aiLevel = level;
            this.drawLevels();
          },
          {
            width: 130,
            height: 40,
            fontSize: 16,
            color: selected ? 0x7e22ce : 0x334155,
          },
        ),
      );
    });
  }
}
