import type { Content } from "@game/content";
import type { PlayerId } from "@game/engine";
import type * as Phaser from "phaser";
import { emblem, FX, ICONS, item, obstacle, type TeamColors, unit, wrap } from "./svg";

export const TEAM_COLORS: readonly [TeamColors, TeamColors] = [
  { light: "#93c5fd", mid: "#3b82f6", dark: "#1e3a8a" },
  { light: "#fca5a5", mid: "#ef4444", dark: "#7f1d1d" },
];

/** Texture keys. Replace a texture by loading an image under the same key. */
export const tex = {
  unit: (classId: string, owner: PlayerId, isLeader: boolean) =>
    `unit-${isLeader ? "leader" : classId}-${owner}`,
  emblem: (classId: string) => `emblem-${classId}`,
  item: (itemId: string) => `item-${itemId}`,
  obstacle: (typeId: string) => `obstacle-${typeId}`,
  icon: (name: keyof typeof ICONS) => `icon-${name}`,
  fx: (name: keyof typeof FX) => `fx-${name}`,
};

/** Rasterizes an SVG string into a canvas texture. */
function addSvg(scene: Phaser.Scene, key: string, svg: string, size: number): Promise<void> {
  if (scene.textures.exists(key)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d")?.drawImage(img, 0, 0, size, size);
      scene.textures.addCanvas(key, canvas);
      resolve();
    };
    img.onerror = () => reject(new Error(`Could not render texture ${key}`));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(wrap(svg, size))}`;
  });
}

/** Creates every texture the game needs from the content (one per class, item, obstacle). */
export async function registerTextures(scene: Phaser.Scene, content: Content): Promise<void> {
  const jobs = new Map<string, Promise<void>>();
  const add = (key: string, svg: string, size: number) => {
    if (!jobs.has(key)) jobs.set(key, addSvg(scene, key, svg, size));
  };

  for (const classId of new Set([...Object.keys(content.classes), "leader"])) {
    add(tex.emblem(classId), emblem(classId), 128);
    if (classId === "leader") continue;
    for (const owner of [0, 1] as const) {
      add(tex.unit(classId, owner, false), unit(classId, TEAM_COLORS[owner], false), 128);
    }
  }
  for (const owner of [0, 1] as const) {
    add(tex.unit("leader", owner, true), unit("leader", TEAM_COLORS[owner], true), 128);
  }
  for (const itemId of Object.keys(content.items)) add(tex.item(itemId), item(itemId), 128);
  for (const typeId of Object.keys(content.obstacles))
    add(tex.obstacle(typeId), obstacle(typeId), 128);
  for (const [name, svg] of Object.entries(ICONS)) add(`icon-${name}`, svg, 96);
  for (const [name, svg] of Object.entries(FX)) add(`fx-${name}`, svg, 64);
  await Promise.all(jobs.values());
}

/** Card accent colour of each class (falls back to a neutral grey). */
export const CLASS_COLORS: Record<string, number> = {
  trooper: 0x64748b,
  leader: 0xca8a04,
  scout: 0x0d9488,
  heavy: 0x57534e,
  paratrooper: 0x7c3aed,
  ranger: 0x16a34a,
  assault: 0xea580c,
};

export function classColor(classId: string): number {
  return CLASS_COLORS[classId] ?? 0x475569;
}
