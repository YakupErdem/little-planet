/**
 * Song grammars. Every call writes a fresh phrase as a table of syllables for the `lp-fauna` worklet; no two are equal.
 * Frequencies and timings follow published sonograms of the eastern North American farmland species named below.
 */
import type { Rng } from '../core/rng.ts';

/** t, dur, f0, fMid, f1, midPos, vibHz, vibDepth, amp, h2, carrierRatio, fmIndex, breath, attack, release, amHz */
export const STRIDE = 16;
const MAX_SYL = 96;

export class Phrase {
  readonly buf = new Float32Array(STRIDE * MAX_SYL);
  n = 0; t = 0;
  reset() { this.n = 0; this.t = 0; return this; }
  /** Append a syllable at the cursor and advance past it. Returns its table offset for further tweaking. */
  syl(dur: number, f0: number, fm: number, f1: number, amp: number, pk = 0.5, at = 0.012, re = 0.03): number {
    const o = Math.min(this.n, MAX_SYL - 1) * STRIDE, b = this.buf;
    b[o] = this.t; b[o + 1] = dur; b[o + 2] = f0; b[o + 3] = fm; b[o + 4] = f1; b[o + 5] = pk; b[o + 6] = 0; b[o + 7] = 0;
    b[o + 8] = amp; b[o + 9] = 0.03; b[o + 10] = 1; b[o + 11] = 0; b[o + 12] = 0; b[o + 13] = Math.min(at, dur * 0.45); b[o + 14] = Math.min(re, dur * 0.5); b[o + 15] = 0;
    this.n = Math.min(this.n + 1, MAX_SYL); this.t += dur; return o;
  }
  vib(o: number, hz: number, depth: number) { this.buf[o + 6] = hz; this.buf[o + 7] = depth; }
  stack(o: number, ratio: number, index: number, breath: number) { this.buf[o + 10] = ratio; this.buf[o + 11] = index; this.buf[o + 12] = breath; }
  data(): Float32Array { return this.buf.slice(0, this.n * STRIDE); }
}

export type Species = 'robin' | 'cardinal' | 'chickadee' | 'songSparrow' | 'dove' | 'meadowlark' | 'houseSparrow' | 'crow' | 'owl';
type Perch = 'canopy' | 'house' | 'meadow' | 'far';
export interface SpeciesDef {
  perch: Perch; level: number;
  /** songs per bout, seconds between songs in a bout, mean rest between bouts */
  bout: [number, number]; gap: [number, number]; rest: number;
  /** chance that a neighbour answers */
  answer: number; night?: boolean; dawn: number;
  sing(p: Phrase, r: Rng, pitch: number, mood: number): void;
}

const j = (r: Rng, v: number, k = 0.04) => v * (1 + r.gauss() * k);

export const SPECIES: Record<Species, SpeciesDef> = {
  /** American robin: "cheerily, cheer up, cheerio": rich 2-3 note whistled words, 2-3 kHz, unhurried. */
  robin: {
    perch: 'canopy', level: 0.8, bout: [1, 3], gap: [2.5, 6], rest: 26, answer: 0.45, dawn: 1,
    sing(p, r, k) {
      const words = r.int(4, 9);
      for (let w = 0; w < words; w++) {
        const base = k * r.range(1950, 2650), notes = r.int(2, 3); let f = base;
        for (let i = 0; i < notes; i++) {
          const up = r.next() < 0.5, d = r.range(0.09, 0.2), a = r.range(0.65, 1), f0 = j(r, f), f1 = f0 * (up ? r.range(1.08, 1.3) : r.range(0.74, 0.93));
          const o = p.syl(d, f0, (f0 + f1) * 0.5 * r.range(0.96, 1.16), f1, a, r.range(0.35, 0.65), 0.02, 0.04); p.buf[o + 9] = 0.06;
          if (r.next() < 0.3) p.vib(o, r.range(22, 38), r.range(0.02, 0.05));
          p.t += r.range(0.012, 0.045); f = base * r.range(0.88, 1.18);
        }
        if (r.next() < 0.22) { const o = p.syl(r.range(0.07, 0.13), k * 4300, k * 5200, k * 4600, 0.22); p.vib(o, r.range(45, 70), 0.06); } // whispered "hisselly"
        p.t += r.range(0.26, 0.55);
      }
    },
  },
  /** Northern cardinal: long pure down-slurs, then a quickening "birdy-birdy". */
  cardinal: {
    perch: 'canopy', level: 0.85, bout: [3, 7], gap: [5, 10], rest: 55, answer: 0.5, dawn: 0.8,
    sing(p, r, k) {
      const n = r.int(2, 4), hi = k * r.range(3700, 4400), lo = k * r.range(1750, 2100);
      for (let i = 0; i < n; i++) { p.syl(j(r, 0.42), j(r, hi, 0.01), hi * 0.72, j(r, lo, 0.015), 0.6 + 0.12 * i, 0.32, 0.05, 0.05); p.t += j(r, 0.075, 0.1); }
      const m = r.int(4, 11), up = r.next() < 0.5;
      for (let i = 0; i < m; i++) { const a = 1 - 0.035 * i; p.syl(j(r, 0.115, 0.03), k * (up ? 1700 : 2900), k * (up ? 2350 : 2250), k * (up ? 2950 : 1650), a, 0.5, 0.014, 0.022); p.t += j(r, 0.045, 0.08); }
    },
  },
  /** Black-capped chickadee: whistled "fee-bee" or the buzzy call. */
  chickadee: {
    perch: 'canopy', level: 0.6, bout: [2, 5], gap: [3.5, 7], rest: 34, answer: 0.5, dawn: 0.6,
    sing(p, r, k, mood) {
      if (mood < 0.55) {
        const f = k * 3900; p.syl(j(r, 0.38), f * 1.02, f, f * 0.985, 0.75, 0.2, 0.03, 0.05); p.t += j(r, 0.10);
        const g = f * 0.862; p.syl(j(r, 0.2), g, g, g * 0.997, 0.8, 0.3, 0.03, 0.03); p.t += 0.018; p.syl(j(r, 0.22), g, g, g * 0.99, 0.72, 0.3, 0.02, 0.07);
      } else {
        const c = r.int(1, 3); for (let i = 0; i < c; i++) { p.syl(0.045, k * 6900, k * 7600, k * 5200, 0.35, 0.3, 0.004, 0.012); p.t += 0.03; }
        p.syl(0.055, k * 5200, k * 4300, k * 3800, 0.45, 0.4, 0.004, 0.015); p.t += 0.035;
        const d = r.int(2, 6); for (let i = 0; i < d; i++) { const f = k * j(r, 425, 0.012), o = p.syl(j(r, 0.15, 0.05), f * 1.03, f, f * 0.93, 0.42, 0.25, 0.012, 0.03); p.stack(o, 8, 1.7, 0.18); p.t += j(r, 0.04); }
      }
    },
  },
  /** Song sparrow: two or three clear notes, a buzz, then a jumble with a trill. */
  songSparrow: {
    perch: 'meadow', level: 0.6, bout: [3, 8], gap: [5, 11], rest: 40, answer: 0.35, dawn: 0.9,
    sing(p, r, k) {
      const f = k * r.range(3300, 4100), n = r.int(2, 4);
      for (let i = 0; i < n; i++) { p.syl(j(r, 0.09), f * 1.08, f, f * 0.94, 0.8, 0.3); p.t += 0.15 - 0.02 * i; }
      let o = p.syl(r.range(0.26, 0.42), k * 4700, k * 4500, k * 4600, 0.55); p.vib(o, r.range(75, 105), 0.10); p.t += 0.05;
      const m = r.int(2, 5); for (let i = 0; i < m; i++) { const g = k * r.range(2500, 6200); p.syl(r.range(0.035, 0.09), g, g * r.range(0.8, 1.3), g * r.range(0.7, 1.3), r.range(0.4, 0.8), 0.5, 0.006, 0.012); p.t += r.range(0.015, 0.05); }
      const tr = r.int(5, 12), g = k * r.range(3000, 5200), sl = r.range(0.7, 1.25); for (let i = 0; i < tr; i++) { p.syl(0.042, g * 1.2, g, g * sl, 0.62 - 0.03 * i, 0.4, 0.006, 0.012); p.t += j(r, 0.024, 0.08); }
      if (r.next() < 0.5) { o = p.syl(0.14, k * 2900, k * 3200, k * 2500, 0.4); p.vib(o, 60, 0.05); }
    },
  },
  /** Mourning dove: hollow "ooAAH, coo, coo, coo" around 500 Hz. */
  dove: {
    perch: 'house', level: 0.36, bout: [2, 6], gap: [6, 13], rest: 60, answer: 0.3, dawn: 0.5,
    sing(p, r, k) {
      const f = k * 480; const c = (d: number, a: number, b: number, e: number, amp: number) => { const o = p.syl(j(r, d), f * a, f * b, f * e, amp, 0.45, 0.07, 0.12); p.buf[o + 9] = 0.05; p.buf[o + 12] = 0.05; };
      c(0.32, 0.88, 0.95, 1.0, 0.5); c(0.36, 1.05, 1.42, 1.02, 0.9); p.t += j(r, 0.24, 0.08);
      const n = r.int(2, 3); for (let i = 0; i < n; i++) { c(0.52, 0.97, 1.03, 0.94, 0.85 - 0.08 * i); p.t += j(r, 0.3, 0.07); }
    },
  },
  /** Eastern meadowlark: slurred, plaintive "spring of the year", sliding down from 5 to 2.8 kHz. */
  meadowlark: {
    perch: 'meadow', level: 0.7, bout: [2, 5], gap: [7, 14], rest: 60, answer: 0.3, dawn: 0.6,
    sing(p, r, k) {
      p.syl(j(r, 0.22), k * 3500, k * 4500, k * 4250, 0.7, 0.6, 0.03, 0.04); p.t += 0.04; p.syl(j(r, 0.34), k * 5000, k * 4300, k * 3500, 0.85, 0.35, 0.03, 0.05); p.t += 0.05;
      p.syl(j(r, 0.16), k * 3700, k * 4050, k * 3900, 0.7, 0.5, 0.02, 0.03); p.t += 0.035; p.syl(j(r, 0.5), k * 4100, k * 3400, k * r.range(2600, 2900), 0.8, 0.3, 0.03, 0.12);
    },
  },
  /** House sparrows under the eaves: loose, irregular "chirrup". */
  houseSparrow: {
    perch: 'house', level: 0.42, bout: [2, 5], gap: [1.2, 4], rest: 20, answer: 0.5, dawn: 0.35,
    sing(p, r, k) {
      const n = r.int(3, 10);
      for (let i = 0; i < n; i++) {
        const f = k * r.range(2900, 3800), o = p.syl(r.range(0.06, 0.12), f, f * r.range(1.25, 1.55), f * r.range(0.8, 1), r.range(0.5, 1), 0.35, 0.007, 0.025); p.buf[o + 9] = 0.22; p.vib(o, r.range(40, 80), r.range(0.02, 0.09));
        p.t += r.next() < 0.25 ? r.range(0.03, 0.08) : r.range(0.18, 0.62);
      }
    },
  },
  /** A crow a long way off: that is what makes the sky feel large. */
  crow: {
    perch: 'far', level: 0.5, bout: [1, 2], gap: [3, 8], rest: 95, answer: 0.35, dawn: 0.2,
    sing(p, r, k) {
      const n = r.int(2, 5); for (let i = 0; i < n; i++) { const f = k * j(r, 520, 0.03), o = p.syl(j(r, 0.27, 0.08), f * 0.9, f * 1.08, f * 0.82, 0.8, 0.35, 0.02, 0.07); p.stack(o, 3, 2.3, 0.4); p.t += j(r, 0.27, 0.12); }
    },
  },
  /** Great horned owl, "who's awake? me too": 300 Hz, almost a pure tone. */
  owl: {
    perch: 'canopy', level: 0.42, bout: [1, 3], gap: [11, 24], rest: 45, answer: 0.5, night: true, dawn: 0,
    sing(p, r, k) {
      const f = k * 305; const h = (d: number, a: number, amp: number) => { const o = p.syl(j(r, d), f * a * 0.96, f * a, f * a * 0.94, amp, 0.4, 0.045, 0.09); p.buf[o + 9] = 0.09; p.buf[o + 12] = 0.05; };
      h(0.24, 1, 0.6); p.t += 0.22; h(0.13, 1.03, 0.55); p.t += 0.07; h(0.46, 1.06, 0.95); p.t += j(r, 0.42); h(0.38, 1, 0.85); p.t += j(r, 0.4); h(0.42, 0.97, 0.75);
    },
  },
};
