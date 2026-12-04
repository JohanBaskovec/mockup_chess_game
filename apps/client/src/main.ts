import * as Phaser from "phaser";
import { installAudioUnlock, sfx } from "./audio";
import { BootScene } from "./scenes/BootScene";
import { CornerButtonsScene } from "./scenes/CornerButtonsScene";
import { CustomizationScene } from "./scenes/CustomizationScene";
import { DraftScene } from "./scenes/DraftScene";
import { GameScene } from "./scenes/GameScene";
import { LobbyScene } from "./scenes/LobbyScene";
import { MenuScene } from "./scenes/MenuScene";
import { session } from "./session";
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from "./theme";

const game = new Phaser.Game({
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
  // Sound effects use their own Web Audio player (src/audio), not Phaser's.
  audio: { noAudio: true },
  // CornerButtonsScene comes last so that it is drawn above every screen.
  scene: [
    BootScene,
    MenuScene,
    LobbyScene,
    DraftScene,
    CustomizationScene,
    GameScene,
    CornerButtonsScene,
  ],
});

installAudioUnlock();

// Development only: lets automated checks drive the game from the browser console.
if (import.meta.env.DEV) {
  Object.assign(window, { __debug: { game, session, sfx } });
}
