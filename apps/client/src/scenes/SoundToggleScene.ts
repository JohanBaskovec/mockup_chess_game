import * as Phaser from "phaser";
import { tex } from "../art/textures";
import { sfx } from "../audio";
import { GAME_WIDTH } from "../theme";

const SIZE = 44;
const MARGIN = 8;

/** A sound on/off button in the top-right corner, drawn above every screen. */
export class SoundToggleScene extends Phaser.Scene {
  constructor() {
    super("sound-toggle");
  }

  create() {
    const x = GAME_WIDTH - MARGIN - SIZE / 2;
    const y = MARGIN + SIZE / 2;
    const bg = this.add.circle(x, y, SIZE / 2, 0x0f172a, 0.75).setStrokeStyle(2, 0xffffff, 0.2);
    const icon = this.add.image(x, y, tex.icon("sound")).setDisplaySize(SIZE * 0.6, SIZE * 0.6);
    const draw = (muted: boolean) =>
      icon
        .setTexture(tex.icon(muted ? "soundOff" : "sound"))
        .setDisplaySize(SIZE * 0.6, SIZE * 0.6);
    draw(sfx.muted);
    bg.setInteractive({ useHandCursor: true });
    bg.on("pointerup", () => {
      sfx.unlock();
      sfx.setMuted(!sfx.muted);
      sfx.play("click");
    });
    const unsubscribe = sfx.onMutedChange(draw);
    this.events.once("shutdown", unsubscribe);
  }
}
