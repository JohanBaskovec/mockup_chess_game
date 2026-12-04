/**
 * Placeholder art drawn as SVG (original shapes, no external assets). Every drawing uses a
 * 100 × 100 viewBox; `wrap` sets the raster size. Real art can later replace these textures by
 * loading images under the same texture keys (see textures.ts).
 */

export function wrap(body: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${body}</svg>`;
}

// --- Class emblems (white glyphs, drawn on helmets and cards) -------------------------------

const EMBLEMS: Record<string, (c: string) => string> = {
  trooper: (c) =>
    `<polyline points="24,64 50,38 76,64" fill="none" stroke="${c}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`,
  leader: (c) =>
    `<polygon points="50,10 61,38 90,38 67,56 76,86 50,68 24,86 33,56 10,38 39,38" fill="${c}"/>`,
  scout: (c) => `<polygon points="58,6 20,56 46,56 38,94 80,40 54,40 64,6" fill="${c}"/>`,
  heavy: (c) =>
    `<path d="M50 8 L86 21 V47 C86 71 69 85 50 93 C31 85 14 71 14 47 V21 Z" fill="${c}"/>`,
  paratrooper: (c) =>
    `<path d="M10 46 C10 12 90 12 90 46 Z" fill="${c}"/>` +
    `<g stroke="${c}" stroke-width="5" stroke-linecap="round"><line x1="12" y1="46" x2="50" y2="78"/><line x1="36" y1="46" x2="50" y2="78"/><line x1="64" y1="46" x2="50" y2="78"/><line x1="88" y1="46" x2="50" y2="78"/></g>` +
    `<circle cx="50" cy="84" r="9" fill="${c}"/>`,
  ranger: (c) =>
    `<circle cx="50" cy="50" r="27" fill="none" stroke="${c}" stroke-width="10"/>` +
    `<g stroke="${c}" stroke-width="10" stroke-linecap="round"><line x1="12" y1="12" x2="28" y2="28"/><line x1="88" y1="12" x2="72" y2="28"/><line x1="12" y1="88" x2="28" y2="72"/><line x1="88" y1="88" x2="72" y2="72"/></g>` +
    `<circle cx="50" cy="50" r="7" fill="${c}"/>`,
  assault: (c) =>
    `<g fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"><polyline points="22,54 50,28 78,54"/><polyline points="22,80 50,54 78,80"/></g>`,
};

function emblemBody(classId: string, color: string): string {
  const draw = EMBLEMS[classId];
  return draw ? draw(color) : `<circle cx="50" cy="50" r="26" fill="${color}"/>`;
}

export function emblem(classId: string, color = "#ffffff"): string {
  return emblemBody(classId, color);
}

// --- Units (top-down soldier, facing up) ------------------------------------------------------

export interface TeamColors {
  light: string;
  mid: string;
  dark: string;
}

export function unit(classId: string, team: TeamColors, isLeader: boolean): string {
  const ring = isLeader ? "#facc15" : team.light;
  const helmet = isLeader ? "#a16207" : team.dark;
  return (
    `<ellipse cx="51" cy="55" rx="40" ry="38" fill="#000" opacity="0.3"/>` +
    `<circle cx="50" cy="50" r="43" fill="${team.dark}" stroke="${ring}" stroke-width="${isLeader ? 7 : 5}"/>` +
    // Shoulders, seen from above.
    `<ellipse cx="50" cy="52" rx="35" ry="21" fill="${team.mid}" stroke="#00000066" stroke-width="2.5"/>` +
    // Helmet with the class emblem.
    `<circle cx="50" cy="50" r="27" fill="${helmet}" stroke="#000000aa" stroke-width="3"/>` +
    `<path d="M30 42 A22 22 0 0 1 60 26" fill="none" stroke="#ffffff40" stroke-width="4" stroke-linecap="round"/>` +
    `<g transform="translate(31 31) scale(0.38)">${emblemBody(classId, "#ffffff")}</g>`
  );
}

// --- Items ----------------------------------------------------------------------------------

const METAL = "#4b5563";
const DARK = "#111827";
const WOOD = "#92602e";

const ITEMS: Record<string, string> = {
  fists:
    `<rect x="26" y="30" width="50" height="38" rx="13" fill="#e0b48a" stroke="#6b4423" stroke-width="4"/>` +
    `<g stroke="#6b4423" stroke-width="3.5" stroke-linecap="round"><line x1="39" y1="32" x2="39" y2="48"/><line x1="51" y1="32" x2="51" y2="48"/><line x1="63" y1="32" x2="63" y2="48"/></g>` +
    `<rect x="20" y="52" width="34" height="16" rx="8" fill="#e0b48a" stroke="#6b4423" stroke-width="4"/>` +
    `<rect x="34" y="68" width="34" height="14" rx="4" fill="#475569" stroke="#1e293b" stroke-width="3"/>`,
  shotgun:
    `<rect x="6" y="38" width="66" height="8" rx="2" fill="${METAL}" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="6" y="46" width="52" height="5" rx="2" fill="${METAL}" stroke="${DARK}" stroke-width="2"/>` +
    `<rect x="30" y="47" width="24" height="10" rx="3" fill="${WOOD}" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="58" y="36" width="18" height="18" rx="3" fill="#374151" stroke="${DARK}" stroke-width="2.5"/>` +
    `<polygon points="74,38 96,46 96,62 74,55" fill="${WOOD}" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>`,
  sniper:
    `<rect x="2" y="47" width="62" height="5" rx="2" fill="${METAL}" stroke="${DARK}" stroke-width="2"/>` +
    `<rect x="36" y="31" width="30" height="9" rx="4" fill="#1f2937" stroke="${DARK}" stroke-width="2"/>` +
    `<circle cx="37" cy="35.5" r="5" fill="#38bdf8" stroke="${DARK}" stroke-width="2"/>` +
    `<line x1="50" y1="40" x2="50" y2="45" stroke="${DARK}" stroke-width="3"/>` +
    `<rect x="56" y="43" width="20" height="12" rx="2" fill="#374151" stroke="${DARK}" stroke-width="2.5"/>` +
    `<polygon points="74,44 97,48 97,62 82,60 76,55" fill="#4d5d3a" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<g stroke="${DARK}" stroke-width="2.5" stroke-linecap="round"><line x1="20" y1="52" x2="14" y2="70"/><line x1="20" y1="52" x2="26" y2="70"/></g>`,
  smg:
    `<rect x="10" y="41" width="20" height="7" rx="2" fill="${METAL}" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="28" y="36" width="42" height="16" rx="4" fill="#374151" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="44" y="51" width="10" height="28" rx="2" fill="#1f2937" stroke="${DARK}" stroke-width="2.5" transform="rotate(8 49 51)"/>` +
    `<polygon points="60,51 70,51 68,68 59,68" fill="#1f2937" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<polyline points="70,40 90,40 90,56" fill="none" stroke="${DARK}" stroke-width="4" stroke-linejoin="round"/>`,
  rifle:
    `<rect x="4" y="42" width="24" height="6" rx="2" fill="${METAL}" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="26" y="37" width="46" height="14" rx="3" fill="#4d5d3a" stroke="${DARK}" stroke-width="2.5"/>` +
    `<rect x="40" y="30" width="20" height="7" rx="2" fill="#1f2937" stroke="${DARK}" stroke-width="2"/>` +
    `<path d="M44 51 Q42 66 50 78 L58 75 Q52 64 54 51 Z" fill="#1f2937" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<polygon points="62,51 70,51 68,66 61,66" fill="#1f2937" stroke="${DARK}" stroke-width="2.5"/>` +
    `<polygon points="70,39 95,43 95,58 74,54" fill="#4d5d3a" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>`,
  vest:
    `<path d="M30 14 L42 14 Q50 26 58 14 L70 14 L82 30 L80 86 Q50 94 20 86 L18 30 Z" fill="#4d5d3a" stroke="#1f2a14" stroke-width="4" stroke-linejoin="round"/>` +
    `<rect x="28" y="48" width="18" height="14" rx="3" fill="#3f4b30" stroke="#1f2a14" stroke-width="3"/>` +
    `<rect x="54" y="48" width="18" height="14" rx="3" fill="#3f4b30" stroke="#1f2a14" stroke-width="3"/>` +
    `<rect x="28" y="66" width="44" height="10" rx="3" fill="#3f4b30" stroke="#1f2a14" stroke-width="3"/>`,
  "heavy-armor":
    `<path d="M26 18 L74 18 L80 36 L76 88 Q50 96 24 88 L20 36 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>` +
    `<ellipse cx="18" cy="30" rx="12" ry="10" fill="#64748b" stroke="#1e293b" stroke-width="4"/>` +
    `<ellipse cx="82" cy="30" rx="12" ry="10" fill="#64748b" stroke="#1e293b" stroke-width="4"/>` +
    `<g stroke="#1e293b" stroke-width="3"><line x1="26" y1="44" x2="74" y2="44"/><line x1="25" y1="60" x2="75" y2="60"/><line x1="25" y1="76" x2="75" y2="76"/><line x1="50" y1="20" x2="50" y2="90"/></g>`,
  medkit:
    `<rect x="36" y="12" width="28" height="14" rx="5" fill="none" stroke="#14532d" stroke-width="6"/>` +
    `<rect x="12" y="24" width="76" height="62" rx="10" fill="#16a34a" stroke="#14532d" stroke-width="4"/>` +
    `<path d="M42 36 H58 V48 H70 V64 H58 V76 H42 V64 H30 V48 H42 Z" fill="#ffffff"/>`,
};

export function item(itemId: string): string {
  return (
    ITEMS[itemId] ??
    `<rect x="16" y="16" width="68" height="68" rx="12" fill="#64748b" stroke="#1e293b" stroke-width="5"/><text x="50" y="66" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="bold">?</text>`
  );
}

// --- Obstacles (top-down) -------------------------------------------------------------------

const OBSTACLES: Record<string, string> = {
  crate:
    `<rect x="8" y="10" width="86" height="86" rx="4" fill="#000" opacity="0.3"/>` +
    `<rect x="6" y="6" width="86" height="86" rx="4" fill="#a0692f" stroke="#4a2c0f" stroke-width="4"/>` +
    `<rect x="16" y="16" width="66" height="66" fill="none" stroke="#6b4218" stroke-width="5"/>` +
    `<g stroke="#6b4218" stroke-width="7" stroke-linecap="round"><line x1="18" y1="18" x2="80" y2="80"/><line x1="80" y1="18" x2="18" y2="80"/></g>` +
    `<g fill="#3b2410"><circle cx="12" cy="12" r="2.5"/><circle cx="86" cy="12" r="2.5"/><circle cx="12" cy="86" r="2.5"/><circle cx="86" cy="86" r="2.5"/></g>`,
  sandbags: (() => {
    const bag = (x: number, y: number) =>
      `<rect x="${x}" y="${y}" width="30" height="20" rx="9" fill="#c9b07f" stroke="#6f5d3a" stroke-width="3"/><line x1="${x + 8}" y1="${y + 10}" x2="${x + 22}" y2="${y + 10}" stroke="#a48e5f" stroke-width="2"/>`;
    let out = `<rect x="8" y="14" width="88" height="80" rx="10" fill="#000" opacity="0.25"/>`;
    const rows = [
      [6, 36, 66],
      [21, 51],
      [6, 36, 66],
      [21, 51],
    ];
    rows.forEach((xs, r) => {
      for (const x of xs) out += bag(x, 10 + r * 20);
    });
    return out;
  })(),
  wall:
    `<rect x="8" y="10" width="88" height="86" rx="3" fill="#000" opacity="0.35"/>` +
    `<rect x="4" y="4" width="90" height="90" rx="3" fill="#9ca3af" stroke="#374151" stroke-width="4"/>` +
    `<g stroke="#6b7280" stroke-width="3"><line x1="4" y1="34" x2="94" y2="34"/><line x1="4" y1="64" x2="94" y2="64"/><line x1="36" y1="4" x2="36" y2="34"/><line x1="70" y1="4" x2="70" y2="34"/><line x1="20" y1="34" x2="20" y2="64"/><line x1="54" y1="34" x2="54" y2="64"/><line x1="36" y1="64" x2="36" y2="94"/><line x1="72" y1="64" x2="72" y2="94"/></g>` +
    `<polyline points="58,40 62,48 57,54 63,60" fill="none" stroke="#4b5563" stroke-width="2.5"/>` +
    `<rect x="4" y="4" width="90" height="8" fill="#ffffff" opacity="0.15"/>`,
};

export function obstacle(typeId: string): string {
  return (
    OBSTACLES[typeId] ??
    `<rect x="6" y="6" width="88" height="88" rx="6" fill="#64748b" stroke="#1e293b" stroke-width="5"/>`
  );
}

// --- UI icons and effects -------------------------------------------------------------------

export const ICONS: Record<string, string> = {
  heart: `<path d="M50 88 C20 66 8 50 8 33 C8 19 19 9 32 9 C40 9 46 13 50 20 C54 13 60 9 68 9 C81 9 92 19 92 33 C92 50 80 66 50 88 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="5"/>`,
  range: `<circle cx="50" cy="50" r="34" fill="none" stroke="#e2e8f0" stroke-width="8"/><circle cx="50" cy="50" r="12" fill="#e2e8f0"/><g stroke="#e2e8f0" stroke-width="8" stroke-linecap="round"><line x1="50" y1="4" x2="50" y2="22"/><line x1="50" y1="78" x2="50" y2="96"/><line x1="4" y1="50" x2="22" y2="50"/><line x1="78" y1="50" x2="96" y2="50"/></g>`,
  damage: `<polygon points="50,4 60,34 92,22 70,48 96,66 62,66 58,96 44,70 16,90 28,60 4,44 36,38" fill="#fb923c" stroke="#7c2d12" stroke-width="4" stroke-linejoin="round"/>`,
  shield: emblemBody("heavy", "#93c5fd"),
  boot: `<path d="M30 8 H58 V52 L88 64 Q94 68 92 78 V88 H14 V70 L28 60 Z" fill="#cbd5e1" stroke="#334155" stroke-width="5" stroke-linejoin="round"/>`,
  star: `<polygon points="50,4 62,36 96,38 69,59 79,93 50,74 21,93 31,59 4,38 38,36" fill="#facc15" stroke="#854d0e" stroke-width="5" stroke-linejoin="round"/>`,
  bolt: `<polygon points="58,4 18,56 46,56 38,96 82,40 54,40 64,4" fill="#fde047" stroke="#854d0e" stroke-width="5" stroke-linejoin="round"/>`,
  boltEmpty: `<polygon points="58,4 18,56 46,56 38,96 82,40 54,40 64,4" fill="#334155" stroke="#64748b" stroke-width="5" stroke-linejoin="round"/>`,
  sound: `<path d="M12 36 H32 L56 14 V86 L32 64 H12 Z" fill="#e2e8f0" stroke="#334155" stroke-width="5" stroke-linejoin="round"/><path d="M68 34 Q78 50 68 66 M78 24 Q94 50 78 76" fill="none" stroke="#e2e8f0" stroke-width="7" stroke-linecap="round"/>`,
  soundOff: `<path d="M12 36 H32 L56 14 V86 L32 64 H12 Z" fill="#94a3b8" stroke="#334155" stroke-width="5" stroke-linejoin="round"/><path d="M68 36 L92 64 M92 36 L68 64" fill="none" stroke="#f87171" stroke-width="8" stroke-linecap="round"/>`,
  fullscreen: `<g fill="none" stroke="#e2e8f0" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><polyline points="14,38 14,14 38,14"/><polyline points="62,14 86,14 86,38"/><polyline points="86,62 86,86 62,86"/><polyline points="38,86 14,86 14,62"/></g>`,
  fullscreenExit: `<g fill="none" stroke="#e2e8f0" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><polyline points="14,38 38,38 38,14"/><polyline points="62,14 62,38 86,38"/><polyline points="86,62 62,62 62,86"/><polyline points="38,86 38,62 14,62"/></g>`,
  fortified: `<path d="M50 6 L88 20 V48 C88 72 70 88 50 96 C30 88 12 72 12 48 V20 Z" fill="#38bdf8" stroke="#0c4a6e" stroke-width="7"/><path d="M34 50 L46 62 L68 38" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
};

export const FX: Record<string, string> = {
  spark: `<defs><radialGradient id="g"><stop offset="0" stop-color="#ffffff"/><stop offset="0.4" stop-color="#ffffff" stop-opacity="0.8"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/>`,
  smoke: `<defs><radialGradient id="g"><stop offset="0" stop-color="#cbd5e1" stop-opacity="0.9"/><stop offset="1" stop-color="#64748b" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/>`,
  debris: `<rect x="20" y="25" width="60" height="50" rx="6" fill="#ffffff"/>`,
};
