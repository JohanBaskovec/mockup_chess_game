import { echo, finish, noise, Track, tone } from "./synth";

/** Note frequencies (Hz). */
const C4 = 261.63;
const EB4 = 311.13;
const G4 = 392;
const A4 = 440;
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;

type Recipe = { seconds: number; build: (t: Track) => void; gain?: number };

/** A gunshot: a sharp noise crack, a low thump and a tail. */
function shot(
  t: Track,
  at: number,
  { crack = 0.035, thump = 140, tail = 0.18, vol = 1, bright = 6000 } = {},
) {
  noise(t, {
    at,
    dur: crack * 6,
    vol: vol * 0.9,
    decay: crack,
    filter: "lp",
    cutoff: [bright, 1500],
  });
  noise(t, { at, dur: 0.012, vol: vol * 0.6, decay: 0.004, filter: "hp", cutoff: 3000 });
  tone(t, { at, dur: 0.25, vol: vol * 0.8, freq: [thump, thump * 0.35], decay: 0.06 });
  noise(t, {
    at,
    dur: tail * 4,
    vol: vol * 0.18,
    attack: 0.01,
    decay: tail,
    filter: "lp",
    cutoff: 900,
  });
}

/** A short mechanical click (reload, pump, card snap). */
function click(t: Track, at: number, vol = 0.5, cutoff = 2500) {
  noise(t, { at, dur: 0.025, vol, decay: 0.005, filter: "bp", cutoff, damping: 0.5 });
}

function notes(
  t: Track,
  list: [number, number, number][],
  wave: "triangle" | "square" | "sine",
  vol: number,
) {
  for (const [freq, at, dur] of list) {
    tone(t, { at, dur, freq, wave, vol, attack: 0.008, decay: dur * 0.7 });
  }
}

export const RECIPES = {
  // --- Interface ---
  click: {
    seconds: 0.08,
    build: (t) =>
      tone(t, { dur: 0.07, vol: 0.35, freq: [900, 600], wave: "triangle", decay: 0.025 }),
  },
  select: {
    seconds: 0.1,
    build: (t) => {
      tone(t, { dur: 0.05, vol: 0.25, freq: 1200, decay: 0.02 });
      tone(t, { at: 0.04, dur: 0.06, vol: 0.2, freq: 1600, decay: 0.02 });
    },
  },
  error: {
    seconds: 0.3,
    build: (t) => {
      tone(t, { dur: 0.1, vol: 0.25, freq: 160, wave: "square", decay: 0.08 });
      tone(t, { at: 0.13, dur: 0.12, vol: 0.25, freq: 120, wave: "square", decay: 0.08 });
    },
  },
  whoosh: {
    seconds: 0.4,
    build: (t) =>
      noise(t, {
        dur: 0.38,
        vol: 0.5,
        attack: 0.15,
        decay: 0.12,
        filter: "bp",
        cutoff: [400, 2500],
        damping: 0.8,
      }),
  },
  card: {
    seconds: 0.3,
    build: (t) => {
      noise(t, {
        dur: 0.18,
        vol: 0.4,
        attack: 0.05,
        decay: 0.06,
        filter: "bp",
        cutoff: [800, 4000],
        damping: 0.9,
      });
      tone(t, { at: 0.16, dur: 0.1, vol: 0.3, freq: [700, 1100], wave: "triangle", decay: 0.04 });
    },
  },
  assign: {
    seconds: 0.25,
    build: (t) => {
      click(t, 0, 0.6, 3000);
      tone(t, { at: 0.01, dur: 0.18, vol: 0.25, freq: [660, 1320], wave: "triangle", decay: 0.06 });
    },
  },
  confirm: {
    seconds: 0.4,
    build: (t) =>
      notes(
        t,
        [
          [E5, 0, 0.12],
          [C6, 0.1, 0.25],
        ],
        "triangle",
        0.3,
      ),
  },
  join: {
    seconds: 0.5,
    build: (t) =>
      notes(
        t,
        [
          [G5, 0, 0.12],
          [C6, 0.11, 0.3],
        ],
        "sine",
        0.35,
      ),
  },
  yourTurn: {
    seconds: 0.6,
    build: (t) => {
      notes(
        t,
        [
          [C5, 0, 0.16],
          [G5, 0.13, 0.4],
        ],
        "triangle",
        0.32,
      );
      notes(
        t,
        [
          [C5 / 2, 0, 0.16],
          [G5 / 2, 0.13, 0.4],
        ],
        "square",
        0.06,
      );
    },
  },
  otherTurn: {
    seconds: 0.4,
    build: (t) => notes(t, [[G4, 0, 0.3]], "triangle", 0.22),
  },
  victory: {
    seconds: 1.6,
    build: (t) => {
      const seq: [number, number, number][] = [
        [C5, 0, 0.14],
        [E5, 0.14, 0.14],
        [G5, 0.28, 0.14],
        [C6, 0.42, 1.1],
      ];
      notes(t, seq, "triangle", 0.35);
      notes(
        t,
        seq.map(([f, a, d]) => [f / 2, a, d]),
        "square",
        0.08,
      );
      notes(
        t,
        [
          [E5, 0.42, 1.1],
          [G5, 0.42, 1.1],
        ],
        "sine",
        0.12,
      );
    },
  },
  defeat: {
    seconds: 1.6,
    build: (t) => {
      const seq: [number, number, number][] = [
        [G4, 0, 0.3],
        [EB4, 0.3, 0.3],
        [C4, 0.6, 0.9],
      ];
      notes(t, seq, "triangle", 0.35);
      notes(
        t,
        seq.map(([f, a, d]) => [f / 2, a, d]),
        "sine",
        0.2,
      );
    },
  },

  // --- Units ---
  step: {
    seconds: 0.3,
    build: (t) => {
      for (const at of [0, 0.12]) {
        noise(t, { at, dur: 0.08, vol: 0.5, decay: 0.02, filter: "lp", cutoff: 900 });
        tone(t, { at, dur: 0.06, vol: 0.3, freq: [110, 60], decay: 0.02 });
      }
    },
  },
  pickup: {
    seconds: 0.4,
    build: (t) => {
      click(t, 0, 0.5, 3500);
      click(t, 0.05, 0.4, 2000);
      notes(
        t,
        [
          [A4 * 1.5, 0.06, 0.08],
          [A4 * 2, 0.13, 0.08],
          [A4 * 3, 0.2, 0.18],
        ],
        "triangle",
        0.25,
      );
    },
  },
  heal: {
    seconds: 0.9,
    build: (t) => {
      notes(
        t,
        [
          [C5, 0, 0.6],
          [E5, 0.1, 0.6],
          [G5, 0.2, 0.6],
        ],
        "sine",
        0.22,
      );
      noise(t, {
        at: 0.1,
        dur: 0.6,
        vol: 0.06,
        attack: 0.2,
        decay: 0.2,
        filter: "hp",
        cutoff: 6000,
      });
    },
  },
  ability: {
    seconds: 0.7,
    build: (t) => {
      tone(t, { dur: 0.4, vol: 0.25, freq: [250, 1000], wave: "triangle", attack: 0.05 });
      tone(t, { dur: 0.4, vol: 0.06, freq: [125, 500], wave: "saw", attack: 0.05 });
      notes(
        t,
        [
          [C6, 0.38, 0.3],
          [G5 * 2, 0.42, 0.25],
        ],
        "sine",
        0.18,
      );
    },
  },
  hit: {
    seconds: 0.3,
    build: (t) => {
      tone(t, { dur: 0.15, vol: 0.7, freq: [180, 60], decay: 0.04 });
      noise(t, { dur: 0.12, vol: 0.5, decay: 0.025, filter: "bp", cutoff: 1200, damping: 0.8 });
    },
  },
  death: {
    seconds: 1,
    build: (t) => {
      tone(t, { dur: 0.25, vol: 0.7, freq: [120, 40], decay: 0.08 });
      tone(t, { at: 0.05, dur: 0.6, vol: 0.2, freq: [440, 110], wave: "triangle", decay: 0.25 });
      noise(t, {
        at: 0.05,
        dur: 0.8,
        vol: 0.2,
        attack: 0.05,
        decay: 0.25,
        filter: "lp",
        cutoff: [2000, 300],
      });
    },
  },

  // --- Weapons ---
  rifle: { seconds: 0.9, build: (t) => shot(t, 0), gain: 1.2 },
  sniper: {
    seconds: 1.6,
    build: (t) => {
      shot(t, 0, { crack: 0.05, thump: 95, tail: 0.4, vol: 1.2, bright: 9000 });
      echo(t, 0.22, 0.3);
      click(t, 0.75, 0.35, 1800);
      click(t, 0.9, 0.35, 2600);
    },
  },
  shotgun: {
    seconds: 1,
    build: (t) => {
      shot(t, 0, { crack: 0.09, thump: 80, tail: 0.25, vol: 1.2, bright: 3000 });
      click(t, 0.5, 0.45, 1500);
      click(t, 0.6, 0.5, 2400);
    },
  },
  smg: {
    seconds: 0.8,
    build: (t) => {
      for (let i = 0; i < 5; i++)
        shot(t, i * 0.075, { crack: 0.018, thump: 180, tail: 0.08, vol: 0.7, bright: 7000 });
    },
  },
  fists: {
    seconds: 0.35,
    build: (t) => {
      noise(t, {
        dur: 0.12,
        vol: 0.25,
        attack: 0.08,
        decay: 0.03,
        filter: "bp",
        cutoff: [600, 2000],
      });
      tone(t, { at: 0.1, dur: 0.15, vol: 0.8, freq: [160, 55], decay: 0.04 });
      noise(t, { at: 0.1, dur: 0.06, vol: 0.4, decay: 0.012, filter: "lp", cutoff: 1500 });
    },
  },

  // --- Obstacles ---
  hitWood: {
    seconds: 0.3,
    build: (t) => {
      tone(t, { dur: 0.12, vol: 0.4, freq: 230, wave: "triangle", decay: 0.03 });
      noise(t, { dur: 0.1, vol: 0.5, decay: 0.02, filter: "bp", cutoff: 900, damping: 0.4 });
    },
  },
  hitSand: {
    seconds: 0.3,
    build: (t) =>
      noise(t, {
        dur: 0.25,
        vol: 1,
        attack: 0.005,
        decay: 0.06,
        filter: "lp",
        cutoff: [1500, 400],
      }),
  },
  hitConcrete: {
    seconds: 0.35,
    build: (t) => {
      noise(t, { dur: 0.08, vol: 0.6, decay: 0.015, filter: "hp", cutoff: 2500 });
      tone(t, { dur: 0.25, vol: 0.12, freq: 2200, decay: 0.05 });
      tone(t, { dur: 0.1, vol: 0.4, freq: [140, 70], decay: 0.03 });
    },
  },
  breakWood: {
    seconds: 0.8,
    build: (t) => {
      for (const [at, f] of [
        [0, 900],
        [0.06, 1300],
        [0.1, 700],
        [0.18, 1100],
        [0.27, 800],
      ] as const) {
        noise(t, { at, dur: 0.08, vol: 0.55, decay: 0.02, filter: "bp", cutoff: f, damping: 0.4 });
      }
      tone(t, { dur: 0.3, vol: 0.5, freq: [120, 50], decay: 0.08 });
    },
  },
  breakSand: {
    seconds: 1,
    build: (t) => {
      tone(t, { dur: 0.2, vol: 0.5, freq: [100, 45], decay: 0.06 });
      noise(t, {
        dur: 0.9,
        vol: 0.45,
        attack: 0.03,
        decay: 0.25,
        filter: "lp",
        cutoff: [2000, 500],
      });
    },
  },
  breakConcrete: {
    seconds: 1.3,
    build: (t) => {
      tone(t, { dur: 0.4, vol: 0.7, freq: [90, 35], decay: 0.12 });
      noise(t, {
        dur: 1.2,
        vol: 0.55,
        attack: 0.01,
        decay: 0.35,
        filter: "lp",
        cutoff: [1800, 250],
      });
      for (const at of [0.08, 0.2, 0.33, 0.5]) {
        noise(t, { at, dur: 0.06, vol: 0.3, decay: 0.015, filter: "hp", cutoff: 2000 });
      }
    },
  },
} satisfies Record<string, Recipe>;

export type SoundKey = keyof typeof RECIPES;

/** Renders one sound into samples. */
export function renderSound(key: SoundKey, sampleRate: number): Float32Array {
  const recipe: Recipe = RECIPES[key];
  const track = new Track(sampleRate, recipe.seconds);
  recipe.build(track);
  return finish(track, recipe.gain ?? 1);
}
