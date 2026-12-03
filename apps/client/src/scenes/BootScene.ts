import { defaultContent } from "@game/content";
import * as Phaser from "phaser";
import { registerTextures } from "../art/textures";
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from "../theme";
import { addText } from "../ui";

/** Generates the textures (sprites, icons, effects) then opens the menu. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create() {
    addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, "Chargement…", 24, COLORS.muted).setOrigin(0.5);
    registerTextures(this, defaultContent)
      .then(() => this.scene.start("menu"))
      .catch((e: unknown) => {
        console.error(e);
        addText(
          this,
          GAME_WIDTH / 2,
          GAME_HEIGHT / 2 + 40,
          "Erreur de chargement des images",
          18,
          "#f87171",
        ).setOrigin(0.5);
      });
  }
}
