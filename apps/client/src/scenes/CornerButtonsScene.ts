import * as Phaser from "phaser";
import { tex } from "../art/textures";
import { sfx } from "../audio";
import { GAME_WIDTH } from "../theme";

const SIZE = 44;
const MARGIN = 8;
const GAP = 8;

type IconName = Parameters<typeof tex.icon>[0];

/**
 * Buttons in the top-right corner, drawn above every screen: sound on/off and, where the browser
 * allows it, full screen.
 */
export class CornerButtonsScene extends Phaser.Scene {
  constructor() {
    super("corner-buttons");
  }

  create() {
    const y = MARGIN + SIZE / 2;
    let x = GAME_WIDTH - MARGIN - SIZE / 2;

    const sound = this.addRoundButton(x, y, sfx.muted ? "soundOff" : "sound", () => {
      sfx.unlock();
      sfx.setMuted(!sfx.muted);
      sfx.play("click");
    });
    const unsubscribe = sfx.onMutedChange((muted) => sound(muted ? "soundOff" : "sound"));
    this.events.once("shutdown", unsubscribe);

    // iPhone Safari has no Fullscreen API: there, the game is installed on the home screen instead
    // (see public/manifest.webmanifest).
    if (!this.scale.fullscreen.available) return;
    x -= SIZE + GAP;
    const fullscreenIcon = (): IconName =>
      this.scale.isFullscreen ? "fullscreenExit" : "fullscreen";
    const fullscreen = this.addRoundButton(x, y, fullscreenIcon(), () => {
      sfx.unlock();
      sfx.play("click");
      if (this.scale.isFullscreen) {
        this.scale.stopFullscreen();
      } else {
        this.scale.startFullscreen();
        lockLandscape();
      }
    });
    const refresh = () => fullscreen(fullscreenIcon());
    this.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
    this.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
    this.events.once("shutdown", () => {
      this.scale.off(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
      this.scale.off(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
    });
  }

  /** A round icon button; returns a function that changes its icon. */
  private addRoundButton(x: number, y: number, icon: IconName, onClick: () => void) {
    const bg = this.add.circle(x, y, SIZE / 2, 0x0f172a, 0.75).setStrokeStyle(2, 0xffffff, 0.2);
    const image = this.add.image(x, y, tex.icon(icon));
    const setIcon = (name: IconName) =>
      image.setTexture(tex.icon(name)).setDisplaySize(SIZE * 0.6, SIZE * 0.6);
    setIcon(icon);
    bg.setInteractive({ useHandCursor: true });
    bg.on("pointerup", onClick);
    return setIcon;
  }
}

/** In full screen, phones can stay in landscape (Android browsers allow it; others refuse). */
function lockLandscape() {
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: string) => Promise<void>;
  };
  orientation.lock?.("landscape").catch(() => {});
}
