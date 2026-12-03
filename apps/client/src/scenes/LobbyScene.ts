import * as Phaser from "phaser";
import { sfx } from "../audio";
import { OnlineSession } from "../online";
import { session, setSession } from "../session";
import { COLORS, GAME_HEIGHT, GAME_WIDTH, playerName } from "../theme";
import { addButton, addText } from "../ui";

/** Connects to an online game, shows the code and link to share, and waits for the opponent. */
export class LobbyScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private code = "";
  private copied = false;

  constructor() {
    super("lobby");
  }

  init(data: { code: string }) {
    this.code = data.code;
    this.copied = false;
  }

  create() {
    this.ui = this.add.container(0, 0);
    // Keep the code in the address bar: reloading the page reconnects to the game.
    history.replaceState(null, "", `/?game=${this.code}`);
    this.show(["Connexion à la partie…"]);
    OnlineSession.connect(this.code)
      .then((s) => {
        if (!this.scene.isActive()) return s.close();
        setSession(s);
        const unsubscribe = s.onUpdate(() => this.onSessionUpdate());
        this.events.once("shutdown", unsubscribe);
        this.onSessionUpdate();
      })
      .catch(() => {
        this.show(
          ["Impossible de rejoindre cette partie.", "Vérifie le code ou crée une nouvelle partie."],
          true,
        );
      });
  }

  /** Goes to the scene of the current phase once both players are here. */
  private onSessionUpdate() {
    const s = session();
    if (!(s instanceof OnlineSession)) return;
    const started = s.state.phase !== "draft" || s.state.draft.picksMade > 0;
    if ((s.connected[0] && s.connected[1]) || started || s.seat === null) {
      sfx.play("join");
      const scene =
        s.state.phase === "draft"
          ? "draft"
          : s.state.phase === "customization"
            ? "customization"
            : "game";
      this.scene.start(scene);
      return;
    }
    this.show([
      `Tu joues ${playerName(s.seat ?? 0).replace(" (toi)", "")}.`,
      "En attente de l'adversaire…",
    ]);
  }

  private show(lines: string[], failed = false) {
    this.ui.removeAll(true);
    const cx = GAME_WIDTH / 2;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    add(addText(this, cx, 90, "Partie en ligne", 40, COLORS.text, true).setOrigin(0.5));
    if (!failed) {
      add(addText(this, cx, 170, "Code de la partie", 20, COLORS.muted).setOrigin(0.5));
      add(addText(this, cx, 230, this.code, 64, "#fde68a", true).setOrigin(0.5));
      const link = `${location.origin}/?game=${this.code}`;
      add(addText(this, cx, 300, link, 18, COLORS.text).setOrigin(0.5));
      add(
        addButton(
          this,
          cx,
          360,
          this.copied ? "Lien copié ✓" : "Copier le lien",
          () => {
            void navigator.clipboard?.writeText(link).then(() => {
              this.copied = true;
              this.show(lines);
            });
          },
          { width: 260, height: 52, fontSize: 19, color: 0x0f766e },
        ),
      );
      add(
        addText(
          this,
          cx,
          410,
          "Envoie ce lien (ou le code) à ton adversaire.",
          16,
          COLORS.muted,
        ).setOrigin(0.5),
      );
    }
    add(
      addText(this, cx, 480, lines.join("\n"), 22, failed ? "#fca5a5" : COLORS.text, true)
        .setOrigin(0.5)
        .setAlign("center"),
    );
    add(
      addButton(
        this,
        cx,
        GAME_HEIGHT - 80,
        "Retour au menu",
        () => {
          try {
            session().close();
          } catch {
            // No session yet.
          }
          history.replaceState(null, "", "/");
          this.scene.start("menu");
        },
        { width: 260, height: 52, fontSize: 19, color: 0x475569 },
      ),
    );
  }
}
