/* The rifle and the range. Everything is struck, rubbed or blown: short bursts of filtered noise plus banks of ringing modes, varied on every event. */
class Burst {
  constructor(r) { this.r = r; this.f = new Svf(1000, 1); this.on = false; }
  /** wait, rise and fall in seconds; f0 -> f1 Hz; mode 0 band, 1 low, 2 high; grain 0..1 breaks it into friction */
  start(wait, rise, fall, f0, f1, q, amp, pan, mode, grain) { this.wait = Math.floor(wait * SR); this.rise = Math.max(1, rise * SR); this.k = decay(fall); this.f0 = f0; this.f1 = f1; this.q = q; this.amp = amp; this.pan = pan; this.mode = mode; this.grain = grain; this.t = 0; this.env = 1; this.g = 1; this.len = rise + fall * 2.2; this.on = true; this.f.a = this.f.b = 0; this.f.set(f0, q); }
  add(L, R) {
    const r = this.r, f = this.f, l = Math.cos(this.pan * 1.571) * 1.3, rr = Math.sin(this.pan * 1.571) * 1.3;
    for (let n = 0; n < L.length; n++) {
      if (this.wait > 0) { this.wait--; continue; }
      if ((this.t & 31) === 0) { const u = Math.min(1, this.t / SR / this.len); f.set(this.f0 * Math.pow(this.f1 / this.f0, u), this.q); if (this.grain) this.g += (1 - this.grain + this.grain * Math.max(0, r.g()) * 1.4 - this.g) * 0.35; }
      const a = this.t < this.rise ? this.t / this.rise : (this.env *= this.k); this.t++; f.tick(r.n()); const x = (this.mode === 0 ? f.bp : this.mode === 1 ? f.lp : f.hp) * a * a * this.amp * this.g; L[n] += x * l; if (R) R[n] += x * rr; if (this.t > this.rise && this.env < 0.004) { this.on = false; return; }
    }
  }
}
class Ring { // a bank of modes, struck after a wait
  constructor() { this.on = false; this.wait = 0; this.m = null; this.amp = 0; this.pan = 0.5; }
  start(m, wait, amp, pan) { this.m = m; this.wait = Math.floor(wait * SR); this.amp = amp; this.pan = pan; this.on = true; this.hit = false; }
  add(L, R, r) { const l = Math.cos(this.pan * 1.571) * 1.3, rr = Math.sin(this.pan * 1.571) * 1.3; for (let n = 0; n < L.length; n++) { if (this.wait > 0) { this.wait--; continue; } if (!this.hit) { this.hit = true; this.m.strike(this.amp, r, 0.35); } const x = this.m.tick(); L[n] += x * l; if (R) R[n] += x * rr; } if (this.hit && this.m.live <= 0) this.on = false; }
}
class Kit {
  constructor(r, bursts, rings) { this.r = r; this.b = Array.from({ length: bursts }, () => new Burst(r)); this.g = Array.from({ length: rings }, () => new Ring()); }
  noise(...a) { const v = this.b.find((x) => !x.on) || this.b[this.r.s >>> 1 & 3]; v.start(...a); }
  ring(freqs, decays, gains, wait, amp, pan = 0.5) { const j = 1 + 0.03 * this.r.g(), v = this.g.find((x) => !x.on) || this.g[0]; v.start(new Modes(freqs.map((f) => Math.min(f * j * (1 + 0.008 * this.r.g()), SR * 0.42)), decays, gains), wait, amp, pan); }
  run(L, R) { for (const v of this.b) if (v.on) v.add(L, R); for (const v of this.g) if (v.on) v.add(L, R, this.r); }
}
const STEEL = [[1180, 2260, 3710, 5230, 7400], [0.035, 0.028, 0.022, 0.014, 0.009], [1, 0.8, 0.7, 0.4, 0.25]], WOODY = [[310, 640, 1150, 1980], [0.028, 0.02, 0.012, 0.007], [1, 0.7, 0.45, 0.25]], BRASS = [[3420, 5210, 7880, 10400], [0.16, 0.12, 0.07, 0.04], [0.8, 1, 0.6, 0.3]];

registerProcessor('lp-rifle', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return krate('rail'); }
  constructor(o) {
    super(); const r = this.r = new Rand((o.processorOptions?.seed ?? 1) + 991); this.hand = new Kit(r, 14, 8); this.air = new Kit(r, 22, 3); this.v = Array.from({ length: 4 }, () => new Kit(r, 10, 14)); this.th = 0; this.thA = 0; this.thF = 0; this.thK = decay(0.075); this.rl = new Svf(420, 2.2); this.r2 = new Svf(1650, 5); this.ph = 0; this.ra = 0;
    this.port.onmessage = (e) => { const m = e.data; if (m.t === 'cue') this.cue(m.n, m.a ?? 1); else if (m.t === 'shot') this.shot(m); else if (m.t === 'hit') this.hitAt(this.v[m.slot], m.k, m.a, m.s); };
  }
  shot({ near = 0, wet = 0, aimed = 0 }) {
    const r = this.r, A = this.air, j = () => 1 + 0.07 * r.g(); this.thA = 0.95 * j(); this.thF = 132 * j(); this.th = 0;
    A.noise(0, 0.0002, 0.0045, 5200 * j(), 2600, 0.6, 1.5, 0.5, 2, 0); A.noise(0.0008, 0.0006, 0.034, 3400 * j(), 420, 0.55, 1.9, 0.5, 1, 0); A.noise(0.004, 0.004, 0.11, 950 * j(), 170, 0.5, 1.15, 0.5, 1, 0.1); A.noise(0.012, 0.03, 0.42, 620, 120, 0.5, 0.36 * (1 - 0.35 * wet), 0.5, 1, 0.35);
    this.hand.ring([740 * j(), 1690, 2930, 4480], [0.06, 0.045, 0.03, 0.02], [1, 0.7, 0.5, 0.3], 0.002, 0.09, 0.55); this.hand.noise(0.05, 0.02, 0.09, 1500, 900, 0.8, 0.05, 0.6, 0, 0.4); void aimed;
    // the meadow answers: the house wall and the trees first, then the far side of the hill, each time a little different
    const n = 3 + Math.round(near * 4); for (let i = 0; i < n; i++) { const t = 0.07 + r.u() * 0.2, k = (0.1 + 0.34 * near) * Math.exp(-t * 3.2); A.noise(t, 0.003 + r.u() * 0.006, 0.028 + 0.03 * r.u(), 2300 * Math.exp(-t * 3) * j(), 420, 0.6, k, 0.12 + 0.76 * r.u(), 1, 0.1); }
    for (let i = 0; i < 5; i++) { const t = 0.3 + i * 0.21 + 0.09 * r.g(); A.noise(Math.max(0.2, t), 0.035 + 0.02 * i, 0.16 + 0.07 * i, 680 - 80 * i, 130, 0.55, 0.23 * Math.exp(-i * 0.55) * (1 - 0.5 * wet), 0.2 + 0.6 * r.u(), 1, 0.25); }
  }
  cue(n, a) {
    const H = this.hand, r = this.r, j = (k = 0.08) => 1 + k * r.g(), steel = (w, g, f = 1, p = 0.55) => H.ring(STEEL[0].map((x) => x * f), STEEL[1], STEEL[2], w, g * a * j(0.15), p), wood = (w, g, f = 1, p = 0.5) => H.ring(WOODY[0].map((x) => x * f), WOODY[1], WOODY[2], w, g * a * j(0.15), p), skin = (w, g) => H.noise(w, 0.003, 0.022, 420 * j(), 160, 0.7, g * a, 0.45, 1, 0), cloth = (w, d, g) => { H.noise(w, d * 0.35, d * 0.4, 1500 * j(), 950, 0.7, g * a * 0.55, 0.42, 0, 0.55); H.noise(w + d * 0.12, d * 0.3, d * 0.3, 4300 * j(), 3000, 0.8, g * a * 0.3, 0.56, 0, 0.65); }, slide = (w, d, g, f = 2600) => H.noise(w, d * 0.45, d * 0.28, f * j(), f * 1.35, 1.6, g * a, 0.56, 0, 0.4);
    if (n === 'cloth') cloth(0, 0.34 * j(0.2), 0.11); else if (n === 'slide') { H.noise(0, 0.11, 0.12, 1250 * j(), 900, 1.1, 0.075 * a, 0.42, 0, 0.6); wood(0.02, 0.015); } else if (n === 'grip') { skin(0, 0.2); wood(0.004, 0.045); cloth(0, 0.18, 0.04); }
    else if (n === 'thumb') { H.noise(0, 0.3, 0.26, 3000 * j(), 2300, 0.9, 0.04 * a, 0.48, 0, 0.7); H.noise(0.02, 0.3, 0.2, 700, 520, 1, 0.035 * a, 0.5, 0, 0.5); } else if (n === 'tap') { wood(0, 0.1, 1.5); H.noise(0, 0.0005, 0.004, 3800, 2500, 0.8, 0.05 * a, 0.5, 0, 0); }
    else if (n === 'trace') { for (let i = 0; i < 9; i++) { const t = i * 0.055 + 0.02 * r.u(); H.noise(t, 0.002, 0.006, 5200 * j(), 4200, 2, 0.03 * a * r.u(), 0.4 + i * 0.02, 0, 0); } steel(0.1, 0.006, 1.6); } else if (n === 'wipe') { H.noise(0, 0.16, 0.13, 1900 * j(), 2600, 2.6, 0.05 * a, 0.5, 0, 0.35); H.noise(0.3, 0.14, 0.12, 2700 * j(), 1800, 2.6, 0.04 * a, 0.5, 0, 0.35); }
    else if (n === 'shake') { cloth(0, 0.14, 0.09); for (let i = 0; i < 7; i++) H.noise(0.05 + 0.03 * i * j(), 0.0006, 0.007, 3000 + 3000 * r.u(), 2000, 3, 0.035 * a, r.u(), 0, 0); } else if (n === 'draw') { cloth(0, 0.5, 0.16); H.noise(0.05, 0.1, 0.12, 900, 640, 1.2, 0.07 * a, 0.6, 0, 0.6); steel(0.16, 0.022, 1.35, 0.68); steel(0.31, 0.014, 1.6, 0.6); }
    else if (n === 'catch') { skin(0, 0.34); wood(0.003, 0.1, 0.9); steel(0.012, 0.018, 1.2); cloth(0, 0.16, 0.06); } else if (n === 'dry') { steel(0, 0.14, 1.5); H.noise(0, 0.0004, 0.004, 4200, 3000, 0.9, 0.13 * a, 0.55, 0, 0); }
    else if (n === 'boltUp') { steel(0, 0.1, 1.1); H.noise(0, 0.0006, 0.007, 2600, 1800, 0.9, 0.12 * a, 0.56, 0, 0); slide(0.005, 0.07, 0.035); } else if (n === 'boltBack') { slide(0, 0.1, 0.1, 2300); steel(0.085, 0.14, 0.92); wood(0.087, 0.06, 0.9); H.noise(0.086, 0.0005, 0.009, 1900, 900, 0.7, 0.2 * a, 0.56, 1, 0); }
    else if (n === 'boltFwd') { slide(0, 0.09, 0.09, 2700); steel(0.08, 0.11, 1.05); H.noise(0.081, 0.0005, 0.007, 2400, 1300, 0.8, 0.13 * a, 0.56, 1, 0); } else if (n === 'boltDown') { steel(0, 0.17, 0.82); wood(0.002, 0.13, 0.8); H.noise(0, 0.0006, 0.013, 1500, 500, 0.7, 0.3 * a, 0.56, 1, 0); }
    else if (n === 'magClick') { steel(0, 0.1, 1.65); H.noise(0, 0.0004, 0.004, 5000, 3500, 1, 0.09 * a, 0.52, 0, 0); } else if (n === 'magOut') { slide(0, 0.13, 0.07, 1700); steel(0.12, 0.035, 1.2); wood(0.02, 0.03, 1.2); } else if (n === 'magIn') { slide(0, 0.1, 0.06, 1900); steel(0.02, 0.05, 1.3); wood(0.03, 0.05, 1.1); } else if (n === 'magSet') { steel(0, 0.15, 1.02); wood(0.001, 0.14, 0.85); skin(0, 0.26); H.noise(0, 0.0005, 0.009, 1800, 700, 0.7, 0.18 * a, 0.52, 1, 0); }
    else if (n === 'case') { H.ring(BRASS[0], BRASS[1].map((d) => d * 0.35), BRASS[2], 0, 0.03 * a, 0.68); H.noise(0, 0.001, 0.02, 1400, 600, 0.8, 0.04 * a, 0.68, 1, 0); }
  }
  /** a: strength 0..1, s: size in metres where it matters */
  hitAt(K, k, a, s) {
    const r = this.r, j = (x = 0.08) => 1 + x * r.g(), W = (w, g, f) => K.ring(WOODY[0].map((x) => x * f), WOODY[1].map((d) => d * 1.6), WOODY[2], w, g * a, 0.5), click = (w, g, f, d = 0.004) => K.noise(w, 0.0004, d, f * j(), f * 0.5, 0.7, g * a, 0.5, 1, 0), hiss = (w, u, d, f, g) => K.noise(w, u, d, f * j(), f * 0.6, 0.7, g * a, 0.5, 0, 0.35);
    if (k === 'ring') { const f = 78 / Math.max(0.06, s) * j(0.03); K.ring([f, f * 1.012, f * 1.73, f * 2.33, f * 3.11, f * 3.91, f * 5.2, f * 6.84], [1.5, 1.3, 0.9, 0.7, 0.42, 0.3, 0.16, 0.08], [0.55, 0.4, 0.8, 0.75, 0.6, 0.5, 0.45, 0.35], 0, 0.5 * a); click(0, 1, 5200); for (let i = 0; i < 6; i++) K.ring([2900 + 900 * r.u(), 5300], [0.02, 0.012], [1, 0.5], 0.05 + 0.13 * i * j(0.3), 0.05 * a * Math.exp(-i * 0.5)); } // the chain settles
    else if (k === 'thud') { W(0, 0.7, 0.85 * j()); click(0, 0.9, 2400, 0.012); hiss(0.004, 0.004, 0.05, 1500, 0.2); } else if (k === 'splinter') { W(0, 0.5, 1.1 * j()); click(0, 0.9, 3000, 0.01); for (let i = 0; i < 5; i++) hiss(0.02 + 0.05 * r.u(), 0.001, 0.008, 2500 + 2500 * r.u(), 0.18); }
    else if (k === 'paper') { K.noise(0, 0.0003, 0.007, 3800 * j(), 2200, 0.8, 0.8 * a, 0.5, 0, 0); hiss(0.003, 0.003, 0.04, 2600, 0.16); W(0.001, 0.22, 1.3); }
    else if (k === 'glass') { K.noise(0, 0.0004, 0.03, 5200, 3000, 0.6, 0.75 * a, 0.5, 2, 0.4); for (let i = 0; i < 12; i++) { const f = 2100 + 5600 * r.u() * r.u(); K.ring([f, f * 1.47 * j(0.05), f * 2.36], [0.09 + 0.12 * r.u(), 0.06, 0.03], [1, 0.7, 0.4], 0.004 + 0.32 * r.u() * r.u(), 0.13 * a * (0.4 + r.u())); } }
    else if (k === 'clay') { K.noise(0, 0.0004, 0.028, 2600, 900, 0.6, 0.9 * a, 0.5, 1, 0.4); for (let i = 0; i < 9; i++) { const f = 900 + 2600 * r.u(); K.ring([f, f * 1.62, f * 2.7], [0.03 + 0.03 * r.u(), 0.02, 0.01], [1, 0.7, 0.4], 0.003 + 0.22 * r.u() * r.u(), 0.2 * a * (0.4 + r.u())); } }
    else if (k === 'bitsGlass' || k === 'bitsClay') { const g = k === 'bitsGlass'; for (let i = 0; i < 2; i++) { const f = (g ? 3400 : 1500) * (0.8 + 0.8 * r.u()); K.ring([f, f * 1.53], [g ? 0.09 : 0.025, g ? 0.05 : 0.015], [1, 0.6], 0.03 * i * r.u(), 0.12 * a); } hiss(0, 0.001, 0.012, 1800, 0.06); }
    else if (k === 'bitsWood') W(0, 0.2, 1.7 * j(0.2)); else if (k === 'rise') { hiss(0, 0.05, 0.05, 900, 0.16); W(0.1, 0.4, 1.2 * j()); K.ring([210, 398, 770], [0.16, 0.12, 0.08], [1, 0.6, 0.4], 0.015, 0.12 * a); } else if (k === 'fall') { W(0, 0.6, 0.9 * j()); W(0.09, 0.2, 1.05); click(0, 0.4, 1500, 0.014); }
    else if (k === 'count') { K.ring([870, 1730, 2650], [0.05, 0.03, 0.015], [1, 0.5, 0.25], 0, 0.5 * a); click(0, 0.12, 3000); } else if (k === 'go' || k === 'end') { for (let i = 0; i < (k === 'end' ? (a > 0.8 ? 3 : 2) : 1); i++) { const f = 1046 * j(0.004); K.ring([f, f * 2.01, f * 2.76, f * 5.4, f * 8.93], [1.4, 0.9, 0.5, 0.2, 0.07], [0.6, 0.5, 0.65, 0.4, 0.25], i * 0.19, 0.3 * Math.min(1, a + 0.2)); } }
    else if (k === 'soil') { K.noise(0, 0.001, 0.045, 700 * j(), 180, 0.6, 1.1 * a, 0.5, 1, 0.1); for (let i = 0; i < 6; i++) hiss(0.07 + 0.35 * r.u(), 0.0008, 0.007, 1300 + 2200 * r.u(), 0.1); } else if (k === 'stone') { K.ring([1900 * j(), 3300, 5100], [0.02, 0.014, 0.01], [1, 0.8, 0.5], 0, 0.5 * a); click(0, 1, 4200, 0.008); K.noise(0.01, 0.01, 0.13, 3300, 1500, 7, 0.32 * a, 0.5, 0, 0.1); }
    else if (k === 'hay') { K.noise(0, 0.002, 0.05, 900, 380, 0.6, 0.6 * a, 0.5, 1, 0.3); hiss(0.01, 0.01, 0.09, 3200, 0.2); } else if (k === 'water') { K.noise(0, 0.001, 0.05, 900, 2400, 1.4, 0.7 * a, 0.5, 0, 0.1); for (let i = 0; i < 7; i++) K.ring([700 + 1500 * r.u()], [0.03], [1], 0.06 + 0.3 * r.u(), 0.09 * a); }
  }
  process(_i, out, P) {
    const h = out[0], s = out[1]; if (!h || !s) return true; this.hand.run(h[0], h[1]); this.air.run(s[0], s[1]);
    if (this.thA > 1e-4) for (let n = 0; n < s[0].length; n++) { this.thF += (44 - this.thF) * (1 / (0.03 * SR)); this.th += TAU * this.thF / SR; this.thA *= this.thK; const x = soft(Math.sin(this.th) * this.thA * 1.7) * 0.95; s[0][n] += x; s[1][n] += x; }
    for (let i = 0; i < 4; i++) if (out[2 + i]) this.v[i].run(out[2 + i][0], null);
    const o = out[6]?.[0], rail = P.rail[0]; if (o && (rail > 0.01 || this.ra > 0.002)) { this.ra += (rail - this.ra) * 0.03; for (let n = 0; n < o.length; n++) { this.ph += this.ra * 10.5 / SR; const w = 0.62 + 0.38 * Math.sin(this.ph), x = this.r.n(); this.rl.tick(x); this.r2.tick(x * (Math.sin(this.ph * 4) > 0.86 ? 1 : 0.12)); o[n] = (this.rl.bp * 0.6 * w + this.r2.bp * 0.24) * this.ra; } }
    return true;
  }
});
