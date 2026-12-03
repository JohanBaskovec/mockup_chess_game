import * as Phaser from "phaser";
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
