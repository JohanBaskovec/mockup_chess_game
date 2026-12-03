import * as Phaser from "phaser";
import { CustomizationScene } from "./scenes/CustomizationScene";
import { DraftScene } from "./scenes/DraftScene";
import { GameScene } from "./scenes/GameScene";
import { MenuScene } from "./scenes/MenuScene";
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from "./theme";

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: COLORS.background,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
  },
  input: { activePointers: 2 },
  scene: [MenuScene, DraftScene, CustomizationScene, GameScene],
});
