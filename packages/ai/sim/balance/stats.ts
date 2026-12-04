import type { Content } from "@game/content";
import type { GameConfig, GameRecord } from "./game";

/** Statistics over many recorded games, and their rendering as a Markdown report (in French). */

export interface Rate {
  rate: number;
  /** 95 % confidence interval (Wilson). */
  low: number;
  high: number;
  n: number;
}

export interface CardValue {
  kind: "class" | "weapon";
  id: string;
  name: string;
  /** Average copies fielded per side. */
  perSide: number;
  /**
   * Change in win probability for one more copy than the opponent, compared with the average
   * card of its kind (linear regression over all games, the other cards being held equal).
   */
  value: number;
  /** Half-width of the 95 % confidence interval of `value`. */
  margin: number;
  /** Win rate of sides that fielded at least one copy, and of those that fielded none. */
  withRate: number;
  withoutRate: number;
}

export interface ClassStats {
  id: string;
  name: string;
  units: number;
  survival: number;
  kills: number;
  damageDealt: number;
  damageTaken: number;
  abilityUses: number;
  active: boolean;
}

export interface WeaponStats {
  id: string;
  name: string;
  /** Units starting the game with it, per game. */
  startPerGame: number;
  attacksPerGame: number;
  damagePerAttack: number;
  killsPerAttack: number;
  killsPerGame: number;
  obstacleDamagePerGame: number;
}

export interface ArmorStats {
  id: string;
  name: string;
  pickupsPerGame: number;
  /** Survival of non-leader units that wore it at some point, and of those that wore no armor. */
  survivalWith: number;
  survivalWithout: number;
  unitsWith: number;
}

export interface PickStats {
  card: string;
  name: string;
  /** Share of all picks. */
  share: number;
  /** Average pick number (1 = first pick of the draft). */
  averagePosition: number;
  firstPicks: number;
}

export interface Report {
  config: GameConfig;
  games: number;
  seconds: number;
  seat: { p1: number; p2: number; draws: number; p1Rate: Rate };
  reasons: Record<string, number>;
  turns: { average: number; median: number; p10: number; p90: number; max: number };
  cards: CardValue[];
  classes: ClassStats[];
  weapons: WeaponStats[];
  armors: ArmorStats[];
  pickupsPerGame: Record<string, number>;
  itemNames: Record<string, string>;
  picks: PickStats[];
  obstaclesDestroyedPerGame: number;
  healingPerGame: number;
  aiMsPerTurn: number;
}

/** Wilson score interval for `wins` out of `n`. */
export function wilson(wins: number, n: number): Rate {
  if (n === 0) return { rate: 0, low: 0, high: 0, n };
  const z = 1.96;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { rate: p, low: center - half, high: center + half, n };
}

/** Inverse of a symmetric positive matrix (Gauss-Jordan), or null when singular. */
function invert(m: number[][]): number[][] | null {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r]?.[col] ?? 0) > Math.abs(a[pivot]?.[col] ?? 0)) pivot = r;
    }
    const p = a[pivot];
    const c = a[col];
    if (!p || !c || Math.abs(p[col] ?? 0) < 1e-12) return null;
    a[pivot] = c;
    a[col] = p;
    const div = p[col] ?? 1;
    for (let j = 0; j < 2 * n; j++) p[j] = (p[j] ?? 0) / div;
    for (let r = 0; r < n; r++) {
      const row = a[r];
      if (r === col || !row) continue;
      const f = row[col] ?? 0;
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) row[j] = (row[j] ?? 0) - f * (p[j] ?? 0);
    }
  }
  return a.map((row) => row.slice(n));
}

/** Games needed beyond the number of estimated values before card values are reported. */
const MIN_RESIDUAL_GAMES = 50;

interface Fit {
  coef: number[];
  cov: number[][];
}

/** Ordinary least squares with an intercept in column 0 of `x`. */
function ols(x: number[][], y: number[]): Fit | null {
  const k = x[0]?.length ?? 0;
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  x.forEach((row, i) => {
    for (let a = 0; a < k; a++) {
      xty[a] = (xty[a] ?? 0) + (row[a] ?? 0) * (y[i] ?? 0);
      const ra = xtx[a];
      if (!ra) continue;
      for (let b = 0; b < k; b++) ra[b] = (ra[b] ?? 0) + (row[a] ?? 0) * (row[b] ?? 0);
    }
  });
  const inv = invert(xtx);
  if (!inv) return null;
  const coef = inv.map((row) => row.reduce((sum, v, j) => sum + v * (xty[j] ?? 0), 0));
  let rss = 0;
  x.forEach((row, i) => {
    const fitted = row.reduce((sum, v, j) => sum + v * (coef[j] ?? 0), 0);
    rss += ((y[i] ?? 0) - fitted) ** 2;
  });
  // Too few games for the number of cards: no meaningful uncertainty.
  if (x.length - k < MIN_RESIDUAL_GAMES) return null;
  const sigma2 = rss / (x.length - k);
  return { coef, cov: inv.map((row) => row.map((v) => v * sigma2)) };
}

/**
 * Value of each card of a group whose counts always add up to the same total on both sides
 * (6 classes, 4 weapons): only differences between cards can be measured, so values are given
 * relative to the group's average (they sum to 0). Regressing on all but the last card gives
 * c_j = b_j − b_last; then b_last = −Σc / K and b_j = c_j + b_last.
 */
function groupValues(fit: Fit, columns: number[]): { value: number; margin: number }[] {
  const k = columns.length + 1;
  // b = T c, with T = I − 1/K for the first K−1 cards, and −1/K for the last one.
  const t: number[][] = [];
  for (let i = 0; i < k; i++) {
    t.push(columns.map((_, j) => (i < k - 1 && i === j ? 1 : 0) - 1 / k));
  }
  return t.map((row) => {
    const value = row.reduce((sum, v, j) => sum + v * (fit.coef[columns[j] ?? 0] ?? 0), 0);
    let variance = 0;
    row.forEach((va, a) => {
      row.forEach((vb, b) => {
        variance += va * vb * (fit.cov[columns[a] ?? 0]?.[columns[b] ?? 0] ?? 0);
      });
    });
    return { value, margin: 1.96 * Math.sqrt(Math.max(0, variance)) };
  });
}

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

export function aggregate(
  records: GameRecord[],
  config: GameConfig,
  content: Content,
  seconds: number,
): Report {
  const games = records.length;
  const per = (n: number) => n / Math.max(1, games);
  const score = (r: GameRecord, side: 0 | 1) =>
    r.winner === null ? 0.5 : r.winner === side ? 1 : 0;

  // Seat advantage and game length.
  let p1 = 0;
  let p2 = 0;
  let draws = 0;
  const reasons: Record<string, number> = {};
  for (const r of records) {
    if (r.winner === 0) p1++;
    else if (r.winner === 1) p2++;
    else draws++;
    const reason = r.reason ?? "none";
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }
  const turns = records.map((r) => r.turns).sort((a, b) => a - b);

  // Cards fielded by each side (from the units at the start of the game).
  const classIds = [
    ...new Set(records.flatMap((r) => r.units.filter((u) => !u.isLeader).map((u) => u.classId))),
  ].sort();
  const draftedClasses = classIds.filter((id) =>
    records.some((r) => r.hands.some((h) => h.classes.includes(id))),
  );
  const weaponIds = [
    ...new Set(records.flatMap((r) => r.units.map((u) => u.startWeapon).filter((w) => w !== null))),
  ].sort() as string[];
  const counts = (r: GameRecord, side: 0 | 1) => {
    const mine = r.units.filter((u) => u.owner === side);
    return {
      classes: draftedClasses.map((id) => mine.filter((u) => u.classId === id).length),
      weapons: weaponIds.map((id) => mine.filter((u) => u.startWeapon === id).length),
    };
  };

  // Regression: P1's result on (P1 copies − P2 copies) of every card but the last of each group.
  const x: number[][] = [];
  const y: number[] = [];
  for (const r of records) {
    const a = counts(r, 0);
    const b = counts(r, 1);
    const diff = (u: number[], v: number[]) => u.map((n, i) => n - (v[i] ?? 0));
    const dc = diff(a.classes, b.classes);
    const dw = diff(a.weapons, b.weapons);
    x.push([1, ...dc.slice(0, -1), ...dw.slice(0, -1)]);
    y.push(score(r, 0));
  }
  const nc = draftedClasses.length;
  const nw = weaponIds.length;
  const fit = nc > 1 && nw > 1 ? ols(x, y) : null;
  const classValues = fit
    ? groupValues(
        fit,
        Array.from({ length: nc - 1 }, (_, i) => 1 + i),
      )
    : [];
  const weaponValues = fit
    ? groupValues(
        fit,
        Array.from({ length: nw - 1 }, (_, i) => nc + i),
      )
    : [];

  const withWithout = (has: (r: GameRecord, side: 0 | 1) => boolean) => {
    let withScore = 0;
    let withN = 0;
    let withoutScore = 0;
    let withoutN = 0;
    for (const r of records) {
      for (const side of [0, 1] as const) {
        if (has(r, side)) {
          withScore += score(r, side);
          withN++;
        } else {
          withoutScore += score(r, side);
          withoutN++;
        }
      }
    }
    return {
      withRate: withScore / Math.max(1, withN),
      withoutRate: withoutScore / Math.max(1, withoutN),
    };
  };

  const copiesPerSide = (count: (r: GameRecord, side: 0 | 1) => number) =>
    per(records.reduce((n, r) => n + count(r, 0) + count(r, 1), 0)) / 2;

  const cards: CardValue[] = [
    ...draftedClasses.map((id, i) => ({
      kind: "class" as const,
      id,
      name: content.classes[id]?.name ?? id,
      perSide: copiesPerSide((r, side) => counts(r, side).classes[i] ?? 0),
      value: classValues[i]?.value ?? Number.NaN,
      margin: classValues[i]?.margin ?? Number.NaN,
      ...withWithout((r, side) => r.units.some((u) => u.owner === side && u.classId === id)),
    })),
    ...weaponIds.map((id, i) => ({
      kind: "weapon" as const,
      id,
      name: content.items[id]?.name ?? id,
      perSide: copiesPerSide((r, side) => counts(r, side).weapons[i] ?? 0),
      value: weaponValues[i]?.value ?? Number.NaN,
      margin: weaponValues[i]?.margin ?? Number.NaN,
      ...withWithout((r, side) => r.units.some((u) => u.owner === side && u.startWeapon === id)),
    })),
  ];

  // Per class: how units of that class fare.
  const allClassIds = [...new Set(records.flatMap((r) => r.units.map((u) => u.classId)))].sort();
  const classes: ClassStats[] = allClassIds.map((id) => {
    const list = records.flatMap((r) => r.units.filter((u) => u.classId === id));
    const n = Math.max(1, list.length);
    const sum = (f: (u: (typeof list)[number]) => number) => list.reduce((s, u) => s + f(u), 0) / n;
    return {
      id,
      name: content.classes[id]?.name ?? id,
      units: list.length,
      survival: sum((u) => (u.alive ? 1 : 0)),
      kills: sum((u) => u.kills),
      damageDealt: sum((u) => u.damageDealt),
      damageTaken: sum((u) => u.damageTaken),
      abilityUses: sum((u) => u.abilityUses),
      active: content.classes[id]?.ability.kind === "active",
    };
  });

  // Per weapon.
  const allWeapons = [...new Set(records.flatMap((r) => Object.keys(r.weapons)))].sort();
  const weapons: WeaponStats[] = allWeapons.map((id) => {
    let attacks = 0;
    let damage = 0;
    let kills = 0;
    let obstacle = 0;
    let start = 0;
    for (const r of records) {
      const w = r.weapons[id];
      if (w) {
        attacks += w.attacks;
        damage += w.damage;
        kills += w.kills;
        obstacle += w.obstacleDamage;
      }
      start += r.units.filter((u) => u.startWeapon === id).length;
    }
    return {
      id,
      name: content.items[id]?.name ?? id,
      startPerGame: per(start),
      attacksPerGame: per(attacks),
      damagePerAttack: damage / Math.max(1, attacks),
      killsPerAttack: kills / Math.max(1, attacks),
      killsPerGame: per(kills),
      obstacleDamagePerGame: per(obstacle),
    };
  });

  // Armors.
  const troops = records.flatMap((r) => r.units.filter((u) => !u.isLeader));
  const unarmored = troops.filter((u) => u.armors.length === 0);
  const survival = (list: typeof troops) =>
    list.filter((u) => u.alive).length / Math.max(1, list.length);
  const armorIds = Object.values(content.items)
    .filter((i) => i.kind === "armor")
    .map((i) => i.id);
  const pickups: Record<string, number> = {};
  for (const r of records) {
    for (const [id, n] of Object.entries(r.pickups)) pickups[id] = (pickups[id] ?? 0) + n;
  }
  const armors: ArmorStats[] = armorIds.map((id) => {
    const wearers = troops.filter((u) => u.armors.includes(id));
    return {
      id,
      name: content.items[id]?.name ?? id,
      pickupsPerGame: per(pickups[id] ?? 0),
      survivalWith: survival(wearers),
      survivalWithout: survival(unarmored),
      unitsWith: wearers.length,
    };
  });

  // Draft picks (meaningful when the AI drafts).
  const pickCount: Record<string, { n: number; position: number; first: number }> = {};
  let totalPicks = 0;
  for (const r of records) {
    r.picks.forEach((p, i) => {
      const s = pickCount[p.card] ?? { n: 0, position: 0, first: 0 };
      pickCount[p.card] = s;
      s.n++;
      s.position += i + 1;
      if (i === 0) s.first++;
      totalPicks++;
    });
  }
  const picks: PickStats[] = Object.entries(pickCount)
    .map(([card, s]) => {
      const [kind, id] = card.split(":") as [string, string];
      const name = kind === "class" ? content.classes[id]?.name : content.items[id]?.name;
      return {
        card,
        name: name ?? id,
        share: s.n / Math.max(1, totalPicks),
        averagePosition: s.position / s.n,
        firstPicks: s.first,
      };
    })
    .sort((a, b) => a.averagePosition - b.averagePosition);

  const thinkMs = records.reduce((n, r) => n + r.thinkMs, 0);
  const aiTurns = records.reduce((n, r) => n + r.aiTurns, 0);
  const pickupsPerGame: Record<string, number> = {};
  for (const [id, n] of Object.entries(pickups)) pickupsPerGame[id] = per(n);

  return {
    config,
    games,
    seconds,
    seat: { p1, p2, draws, p1Rate: wilson(p1 + draws / 2, games) },
    reasons,
    turns: {
      average: per(turns.reduce((a, b) => a + b, 0)),
      median: quantile(turns, 0.5),
      p10: quantile(turns, 0.1),
      p90: quantile(turns, 0.9),
      max: turns[turns.length - 1] ?? 0,
    },
    cards,
    classes,
    weapons,
    armors,
    pickupsPerGame,
    itemNames: Object.fromEntries(Object.values(content.items).map((i) => [i.id, i.name])),
    picks,
    obstaclesDestroyedPerGame: per(records.reduce((n, r) => n + r.obstaclesDestroyed, 0)),
    healingPerGame: per(records.reduce((n, r) => n + r.healing, 0)),
    aiMsPerTurn: thinkMs / Math.max(1, aiTurns),
  };
}

/** French decimal comma. */
const fr = (v: string) => v.replace(".", ",");
const pct = (v: number, digits = 1) => `${fr((v * 100).toFixed(digits))} %`;
const num = (v: number, digits = 2) => fr(v.toFixed(digits));
const signedPts = (v: number) => `${v >= 0 ? "+" : ""}${fr((v * 100).toFixed(1))}`;

const REASONS: Record<string, string> = {
  leaderKilled: "leader éliminé",
  leaderReachedEnemyStart: "leader arrivé chez l'adversaire",
  resignation: "abandon",
  turnLimit: "limite de tours (nul)",
  none: "nul",
};

function table(head: string[], rows: string[][]): string {
  return [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

export function renderMarkdown(r: Report): string {
  const c = r.config;
  const seat = r.seat.p1Rate;
  const out: string[] = [];
  out.push(`# Équilibrage : ${r.games} parties IA contre IA`);
  out.push("");
  out.push(
    `IA ${c.levels[0]} (Bleu, joue en premier) contre ${c.levels[1]} (Rouge) · draft ${c.draft === "random" ? "au hasard (cartes et placements aléatoires)" : "fait par l'IA"} · limite ${c.maxTurns} tours · ${Math.round(r.seconds)} s de calcul.`,
  );
  out.push("");
  out.push("## Avantage du premier joueur");
  out.push("");
  out.push(
    `Bleu gagne **${pct(seat.rate)}** des parties (intervalle de confiance à 95 % : ${pct(seat.low)} – ${pct(seat.high)}). Victoires : Bleu ${r.seat.p1}, Rouge ${r.seat.p2}, nuls ${r.seat.draws} (comptés pour moitié).`,
  );
  const verdict =
    seat.low > 0.5
      ? "Avantage significatif pour **Bleu** (qui commence)."
      : seat.high < 0.5
        ? "Avantage significatif pour **Rouge** (qui joue en second)."
        : "Pas d'avantage significatif pour l'un des deux camps.";
  out.push("");
  out.push(verdict);
  out.push("");
  out.push(
    `Fins de partie : ${Object.entries(r.reasons)
      .map(([k, n]) => `${REASONS[k] ?? k} ${n}`)
      .join(
        ", ",
      )}. Durée : ${num(r.turns.average, 1)} tours en moyenne (médiane ${r.turns.median}, 10 % des parties sous ${r.turns.p10}, 10 % au-dessus de ${r.turns.p90}, maximum ${r.turns.max}).`,
  );
  out.push("");

  out.push("## Valeur des cartes");
  out.push("");
  out.push(
    "**Valeur** : variation des chances de victoire pour **une copie de plus que l'adversaire**, par rapport à une carte moyenne du même type (régression sur toutes les parties, les autres cartes étant égales). Elle se lit en points de pourcentage ; « ± » donne l'intervalle de confiance à 95 %. Une carte est significativement forte ou faible quand l'intervalle ne contient pas 0.",
  );
  out.push("");
  if (c.draft === "ai") {
    out.push(
      "⚠️ Draft fait par l'IA : les cartes ne sont pas réparties au hasard, la valeur mesurée mélange la force de la carte et les préférences de l'IA. Préférer `--draft random` pour juger les cartes.",
    );
    out.push("");
  }
  const cardRows = (kind: "class" | "weapon") =>
    r.cards
      .filter((card) => card.kind === kind)
      .sort((a, b) => b.value - a.value)
      .map((card) => {
        if (Number.isNaN(card.value)) {
          return [
            card.name,
            "pas assez de parties",
            num(card.perSide),
            pct(card.withRate),
            pct(card.withoutRate),
          ];
        }
        const sig = card.value - card.margin > 0 ? " ▲" : card.value + card.margin < 0 ? " ▼" : "";
        return [
          card.name,
          `${signedPts(card.value)} ± ${fr((card.margin * 100).toFixed(1))}${sig}`,
          num(card.perSide),
          pct(card.withRate),
          pct(card.withoutRate),
        ];
      });
  const cardHead = [
    "Carte",
    "Valeur (points)",
    "Copies par camp",
    "Victoires avec ≥ 1",
    "Victoires sans",
  ];
  out.push("### Classes");
  out.push("");
  out.push(table(cardHead, cardRows("class")));
  out.push("");
  out.push("### Armes");
  out.push("");
  out.push(table(cardHead, cardRows("weapon")));
  out.push("");
  out.push("▲ / ▼ : significativement au-dessus / en dessous de la moyenne de son type.");
  out.push("");

  out.push("## Unités par classe");
  out.push("");
  out.push(
    table(
      [
        "Classe",
        "Unités",
        "Survie",
        "Éliminations",
        "Dégâts infligés",
        "Dégâts subis",
        "Capacité utilisée",
      ],
      r.classes.map((cl) => [
        cl.name,
        String(cl.units),
        pct(cl.survival, 0),
        num(cl.kills),
        num(cl.damageDealt, 1),
        num(cl.damageTaken, 1),
        cl.active ? num(cl.abilityUses, 2) : "passive",
      ]),
    ),
  );
  out.push("");
  out.push("Moyennes par unité et par partie.");
  out.push("");

  out.push("## Armes en jeu");
  out.push("");
  out.push(
    table(
      [
        "Arme",
        "Porteurs au départ",
        "Attaques",
        "Dégâts par attaque",
        "Éliminations par attaque",
        "Éliminations",
        "Dégâts aux obstacles",
      ],
      r.weapons.map((w) => [
        w.name,
        num(w.startPerGame, 1),
        num(w.attacksPerGame, 1),
        num(w.damagePerAttack),
        pct(w.killsPerAttack, 0),
        num(w.killsPerGame, 1),
        num(w.obstacleDamagePerGame, 1),
      ]),
    ),
  );
  out.push("");
  out.push("Par partie (les deux camps ensemble), sauf les colonnes « par attaque ».");
  out.push("");

  out.push("## Armures et objets au sol");
  out.push("");
  out.push(
    table(
      [
        "Armure",
        "Ramassées par partie",
        "Unités l'ayant portée",
        "Survie avec",
        "Survie sans armure",
      ],
      r.armors.map((a) => [
        a.name,
        num(a.pickupsPerGame, 2),
        String(a.unitsWith),
        pct(a.survivalWith, 0),
        pct(a.survivalWithout, 0),
      ]),
    ),
  );
  out.push("");
  out.push(
    `Ramassages par partie : ${Object.entries(r.pickupsPerGame)
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => `${r.itemNames[id] ?? id} ${num(n, 2)}`)
      .join(
        ", ",
      )}. Soins : ${num(r.healingPerGame, 1)} PV par partie. Obstacles détruits : ${num(r.obstaclesDestroyedPerGame, 1)} par partie.`,
  );
  out.push("");
  out.push(
    "La survie « avec armure » compte les unités qui l'ont portée à un moment : elles ont souvent ramassé l'armure en avançant, ce qui biaise la comparaison.",
  );
  out.push("");

  if (c.draft === "ai") {
    out.push("## Choix de l'IA pendant le draft");
    out.push("");
    out.push(
      table(
        ["Carte", "Part des choix", "Rang moyen", "Premier choix"],
        r.picks.map((p) => [p.name, pct(p.share), num(p.averagePosition, 1), String(p.firstPicks)]),
      ),
    );
    out.push("");
  }

  out.push(`Temps de réflexion de l'IA : ${num(r.aiMsPerTurn, 0)} ms par tour en moyenne.`);
  out.push("");
  return out.join("\n");
}
