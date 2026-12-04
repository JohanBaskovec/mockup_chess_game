import { itemSlot, SLOTS, type Slot } from "@game/content";
import {
  type CardKind,
  canTakeClass,
  canTakeItem,
  IllegalActionError,
  type PlayerId,
  type Pos,
  remainingClassCards,
  remainingItemCards,
  samePos,
} from "@game/engine";
import * as Phaser from "phaser";
import { classColor } from "../art/textures";
import { sfx } from "../audio";
import { BoardView } from "../BoardView";
import { createClassChip, createItemChip, ITEM_COLOR } from "../cards";
import { OnlineSession } from "../online";
import { session } from "../session";
import { COLORS, playerName } from "../theme";
import { addButton, addText } from "../ui";
import { autoAssign } from "./auto";
import { showBanner } from "./banner";
import { BOARD_BOTTOM, BOARD_CELL, BOARD_X, BOARD_Y, SIDE_W, SIDE_X } from "./layout";

const CHIP_W = (SIDE_W - 12) / 2;
const CHIP_H = 46;

/** The card selected in the hand. `id: null` = the default class / empty the item `slot`. */
interface Selection {
  kind: CardKind;
  id: string | null;
  slot?: Slot;
}

const SLOT_SECTIONS: { slot: Slot; title: string; remove: string }[] = [
  { slot: "weapon", title: "Armes", remove: "Retirer l'arme" },
  { slot: "armor", title: "Armures", remove: "Retirer l'armure" },
  { slot: "utility", title: "Objets utilisables", remove: "Retirer l'objet" },
];

/** Hot-seat customization: each player in turn gives their drafted cards to their units. */
export class CustomizationScene extends Phaser.Scene {
  private board!: BoardView;
  private ui!: Phaser.GameObjects.Container;
  private selected: Selection = { kind: "class", id: null };

  constructor() {
    super("customization");
  }

  create() {
    const s = session();
    const state = s.state;
    this.board = new BoardView(
      this,
      BOARD_X,
      BOARD_Y,
      BOARD_CELL,
      state.width,
      state.height,
      s.seat === 1,
    );
    this.board.onCellClick((pos) => this.onCell(pos));
    this.ui = this.add.container(0, 0);
    const unsubscribe = s.onUpdate(() => {
      if (s.state.phase === "play") this.scene.start("game");
      else if (!s.isRemote(this.player())) this.refresh();
    });
    this.events.once("shutdown", unsubscribe);
    this.selected = this.firstAvailable();
    this.refresh();
    this.next();
  }

  /** Announces the player who customizes now, or lets the AI do it. */
  private next() {
    if (session().isRemote(this.player())) void this.runRemote();
    else this.announce();
  }

  private async runRemote() {
    const s = session();
    this.ui.removeAll(true);
    this.ui.add(
      addText(
        this,
        SIDE_X,
        BOARD_Y,
        `${playerName(this.player())} prépare son escouade…`,
        22,
        COLORS.playerText[this.player()],
        true,
      ),
    );
    for (const action of await s.remoteActions()) s.apply(action);
    if (!this.scene.isActive()) return;
    if (s.state.phase === "play") {
      this.scene.start("game");
      return;
    }
    this.selected = this.firstAvailable();
    this.refresh();
    this.next();
  }

  private announce() {
    showBanner(
      this,
      `${playerName(this.player())} : place tes cartes`,
      COLORS.player[this.player()],
    );
  }

  /** The player customizing on this screen: our seat online, else each player in turn. */
  private player(): PlayerId {
    const s = session();
    return s.seat ?? (s.state.customizationReady[0] ? 1 : 0);
  }

  private firstAvailable(): Selection {
    const state = session().state;
    const player = this.player();
    const cls = Object.entries(remainingClassCards(state, player)).find(([, n]) => n > 0);
    if (cls) return { kind: "class", id: cls[0] };
    const item = Object.entries(remainingItemCards(state, player)).find(([, n]) => n > 0);
    const content = item ? state.content.items[item[0]] : undefined;
    if (item && content) return { kind: "item", id: item[0], slot: itemSlot(content) };
    return { kind: "class", id: null };
  }

  private remaining(sel: Selection): number {
    if (sel.id === null) return Number.POSITIVE_INFINITY;
    const state = session().state;
    const counts =
      sel.kind === "class"
        ? remainingClassCards(state, this.player())
        : remainingItemCards(state, this.player());
    return counts[sel.id] ?? 0;
  }

  private onCell(pos: Pos) {
    const s = session();
    const player = this.player();
    if (s.isRemote(player)) return;
    const unit = s.state.units.find((u) => samePos(u.pos, pos));
    if (!unit || unit.owner !== player) return;
    const sel = this.selected;
    let color: number;
    let label: string;
    try {
      if (sel.kind === "class") {
        if (!canTakeClass(s.state, unit)) return;
        // Touching a unit that already has the selected class puts it back to the default.
        const classId = unit.classId === sel.id ? null : sel.id;
        s.apply({ type: "assignClass", player, unitId: unit.id, classId });
        const finalClass = s.state.units.find((u) => u.id === unit.id)?.classId ?? "";
        color = classColor(finalClass);
        label = s.state.content.classes[finalClass]?.name ?? finalClass;
      } else {
        if (!canTakeItem(s.state, unit)) return;
        const item = sel.id ? s.state.content.items[sel.id] : undefined;
        const slot = item ? itemSlot(item) : (sel.slot ?? "weapon");
        const itemId = unit.items[slot] === sel.id ? null : sel.id;
        s.apply({ type: "assignItem", player, unitId: unit.id, slot, itemId });
        color = ITEM_COLOR;
        label = itemId ? (s.state.content.items[itemId]?.name ?? itemId) : "Sans objet";
      }
    } catch (e) {
      if (!(e instanceof IllegalActionError)) throw e;
      return;
    }
    if (this.remaining(this.selected) <= 0) this.selected = this.firstAvailable();
    this.refresh();
    this.board.playAssign(unit.id, color, label);
  }

  private refresh() {
    const s = session();
    const state = s.state;
    if (state.phase === "play") {
      this.scene.start("game");
      return;
    }
    const player = this.player();
    const sel = this.selected;
    this.board.render(state, {
      activeUnitIds: new Set(
        state.units
          .filter(
            (u) =>
              u.owner === player &&
              (sel.kind === "class" ? canTakeClass(state, u) : canTakeItem(state, u)),
          )
          .map((u) => u.id),
      ),
    });

    this.ui.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.ui.add(o);
      return o;
    };
    const x0 = SIDE_X;
    add(
      addText(
        this,
        x0,
        BOARD_Y,
        `${playerName(player)} : personnalise ton escouade`,
        // Small enough to leave room for the corner buttons (CornerButtonsScene).
        20,
        COLORS.playerText[player],
        true,
      ),
    );
    add(
      addText(
        this,
        x0,
        BOARD_Y + 34,
        "Choisis une carte, puis touche une de tes unités. Toucher une unité qui a déjà cette carte la lui retire.",
        14,
        COLORS.muted,
      ).setWordWrapWidth(SIDE_W),
    );

    let y = BOARD_Y + 96;
    const section = (title: string) => {
      add(addText(this, x0, y, title, 17, COLORS.text, true));
      y += 26 + CHIP_H / 2;
    };
    const grid = (
      chips: { sel: Selection; label: string; enabled: boolean; icon: string }[],
      create: typeof createClassChip,
    ) => {
      chips.forEach((chip, i) => {
        const cx = x0 + CHIP_W / 2 + (i % 2) * (CHIP_W + 12);
        const cy = y + Math.floor(i / 2) * (CHIP_H + 8);
        const node = add(
          create(this, chip.icon, chip.label, cx, cy, {
            width: CHIP_W,
            height: CHIP_H,
            enabled: chip.enabled,
            selected:
              chip.sel.kind === sel.kind && chip.sel.id === sel.id && chip.sel.slot === sel.slot,
            selectedColor: COLORS.player[player],
          }),
        );
        if (!chip.enabled) return;
        node.setInteractive({ useHandCursor: true });
        node.on("pointerup", () => {
          sfx.play("select");
          this.selected = chip.sel;
          this.refresh();
        });
      });
      y += Math.ceil(chips.length / 2) * (CHIP_H + 8) - CHIP_H / 2 + 18;
    };

    const { defaultClassId } = state.ruleset.rules;
    section("Classes");
    const classChips = Object.entries(remainingClassCards(state, player)).map(([id, n]) => ({
      sel: { kind: "class", id } as Selection,
      label: `${state.content.classes[id]?.name ?? id} ×${n}`,
      enabled: n > 0,
      icon: id,
    }));
    classChips.push({
      sel: { kind: "class", id: null },
      label: `${state.content.classes[defaultClassId]?.name ?? defaultClassId} (retirer)`,
      enabled: true,
      icon: defaultClassId,
    });
    grid(classChips, createClassChip);

    // One section per slot that has cards in the hand (weapons always, to allow removing them).
    const cards = Object.entries(remainingItemCards(state, player));
    for (const { slot, title, remove } of SLOT_SECTIONS) {
      const inSlot = cards.filter(([id]) => {
        const item = state.content.items[id];
        return item !== undefined && itemSlot(item) === slot;
      });
      if (inSlot.length === 0 && slot !== "weapon") continue;
      section(title);
      const chips = inSlot.map(([id, n]) => ({
        sel: { kind: "item", id, slot } as Selection,
        label: `${state.content.items[id]?.name ?? id} ×${n}`,
        enabled: n > 0,
        icon: id,
      }));
      chips.push({
        sel: { kind: "item", id: null, slot },
        label: remove,
        enabled: true,
        icon: slot === "weapon" ? state.ruleset.rules.unarmedWeaponId : (inSlot[0]?.[0] ?? "vest"),
      });
      grid(chips, createItemChip);
    }

    if (s instanceof OnlineSession) {
      const opponent = player === 0 ? 1 : 0;
      const lines = [
        state.customizationReady[player]
          ? "Tu es prêt : en attente de l'adversaire (tu peux encore changer)."
          : "Valide quand ton escouade est prête.",
        s.customizationReady[opponent]
          ? "Adversaire : prêt ✓"
          : "Adversaire : place ses cartes (ses choix restent cachés).",
      ];
      const status = s.status();
      if (status) lines.push(status);
      add(
        addText(this, x0, BOARD_BOTTOM - 120, lines.join("\n"), 14, "#fde68a").setWordWrapWidth(
          SIDE_W,
        ),
      );
    }

    const by = BOARD_BOTTOM - 26;
    add(
      addButton(this, x0 + SIDE_W * 0.25, by, "Au hasard", () => this.randomize(), {
        width: SIDE_W / 2 - 8,
        height: 50,
        fontSize: 18,
        color: 0x0f766e,
      }),
    );
    add(
      addButton(this, x0 + SIDE_W * 0.75, by, "Valider", () => this.confirm(), {
        width: SIDE_W / 2 - 8,
        height: 50,
        fontSize: 20,
        color: 0x16a34a,
      }),
    );
  }

  private randomize() {
    const s = session();
    const player = this.player();
    const before = new Map(s.state.units.map((u) => [u.id, { ...u }]));
    autoAssign(s, player);
    this.selected = this.firstAvailable();
    this.refresh();
    let i = 0;
    for (const u of s.state.units) {
      const old = before.get(u.id);
      if (!old) continue;
      const effects: [number, string][] = [];
      if (old.classId !== u.classId) {
        effects.push([classColor(u.classId), s.state.content.classes[u.classId]?.name ?? ""]);
      }
      for (const slot of SLOTS) {
        const itemId = u.items[slot];
        if (itemId && old.items[slot] !== itemId) {
          effects.push([ITEM_COLOR, s.state.content.items[itemId]?.name ?? ""]);
        }
      }
      for (const [color, label] of effects) {
        this.time.delayedCall(i++ * 70, () => this.board.playAssign(u.id, color, label));
      }
    }
  }

  private confirm() {
    const s = session();
    s.apply({ type: "confirmCustomization", player: this.player() });
    sfx.play("confirm");
    if (s.state.phase === "play") {
      this.scene.start("game");
      return;
    }
    this.selected = this.firstAvailable();
    this.refresh();
    // Online, the game starts when the server says both players are ready.
    if (!s.online) this.next();
  }
}
