/*
 * Moving air and what it moves. Outputs: 0 wind bed (stereo), 1..3 tree crowns, 4 washing line, 5 porch (chimes, swing).
 * `on0..on4` are audibility flags for outputs 1..5: a crown on the far side of the planet costs nothing.
 */
registerProcessor('lp-air', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return krate('gust', 'ear', 'night', 'on0', 'on1', 'on2', 'on3', 'on4', 'type0', 'type1', 'type2'); }
  constructor(o) {
    super();
    const R = this.R = new Rand(o.processorOptions.seed + 7);
    const mk = (f, q) => [new Svf(f, q), new Svf(f * 1.04, q)];
    this.low = mk(150, 0.55); this.mid = mk(420, 1.0); this.moan = mk(610, 4.5); this.air = mk(1500, 0.5); this.gr = mk(4200, 0.6); this.ear = mk(210, 0.7);
    this.dr = []; for (let i = 0; i < 12; i++) this.dr.push(new Drift(R, [4, 4, 1.6, 1.6, 6, 7, 0.35, 0.35, 0.06, 0.06, 2.6, 3.1][i]));
    // the gust front needs time to reach each tree
    this.hist = new Float32Array(1024); this.hi = 0; this.g = 0;
    this.trees = [0, 1, 2].map((i) => ({ env: 0, lag: [150, 420, 700][i], d1: new Drift(R, 0.45), d2: new Drift(R, 0.11), d3: new Drift(R, 2.2), a: new Svf(2600, 0.55), b: new Svf(5200, 0.7), c: new Svf(620, 0.9),
      m: [new Svf(1900, 1.6), new Svf(3100, 1.8), new Svf(4700, 1.6), new Svf(7200, 1.4)], e: new Float64Array(4), type: -1 }));
    // cloth
    this.flapT = 1.5; this.flaps = 0; this.snap = 0; this.snapD = 0.999; this.snapHi = 0; this.cl = new Svf(520, 0.8); this.ch = new Svf(1900, 0.7); this.fl = new Drift(R, 0.05); this.lineT = 6; this.lineE = 0; this.linePh = 0; this.lineF = new Svf(2100, 6); this.lineHz = 60;
    // chimes: five tubes, free-free bar modes
    const tubes = [659.3, 740, 880, 987.8, 1174.7], fr = [], de = [], ga = [];
    for (const f of tubes) { fr.push(f, f * 1.0021, f * 2.756, f * 5.404); de.push(1.15, 0.95, 0.42, 0.13); ga.push(0.6, 0.45, 0.5, 0.22); }
    this.chime = new Modes(fr, de, ga); this.chT = 2; this.lastTube = 2; this.knock = new Modes([410, 1220], [0.012, 0.006], [0.6, 0.4]);
    // porch swing: a pendulum whose chains stick and slip at the turning points
    this.swA = 0; this.swPh = 0; this.crT = -1; this.crDur = 0.3; this.crF = 300; this.crPh = 0; this.c1 = new Svf(690, 5); this.c2 = new Svf(1530, 6); this.c3 = new Svf(2650, 5); this.crA = 0; this.crDir = 0; this.swF = 0.42;
  }
  tree(k, out, type, dt) {
    const T = this.trees[k], R = this.R;
    if (T.type !== type) {
      T.type = type; // 0 broadleaf, 1 birch: small dry leaves, 2 pine: needles only sigh, 3 bare branches
      T.a.set([2300, 3300, 1500, 900][type], 0.55); T.b.set([4600, 6200, 3200, 2400][type], 0.7);
      const s = [1, 1.35, 1, 0.5][type]; [1700, 2900, 4400, 6900].forEach((f, i) => T.m[i].set(f * s, 1.3 + 0.3 * i));
    }
    const g0 = this.hist[(this.hi - T.lag + 1024) & 1023];
    const tgt = Math.pow(clamp(g0, 0, 1.3), 1.5) * Math.max(0.1, 1 + 0.45 * T.d1.next() + 0.35 * T.d3.next()); T.env += (tgt - T.env) * (tgt > T.env ? 0.02 : 0.006);
    const env = T.env + 0.012, fl = Math.max(0.15, 1 + 0.45 * T.d2.next()), leaf = [1, 1.25, 0, 0.05][type], needle = [0.12, 0.05, 1, 0.5][type];
    if (needle > 0.1) T.c.set(430 + 620 * Math.min(1, env), 0.9);
    const hiss = 0.085 * leaf * env * fl, hi2 = 0.055 * leaf * env * env, sigh = 0.15 * needle * env, rate = leaf * (3 + 1500 * env * fl) / SR, tapA = 0.030 + 0.055 * Math.min(1, env), k1 = decay(0.0011), k2 = decay(0.0004);
    for (let n = 0; n < out.length; n++) {
      const w = R.n(); T.a.tick(w); T.b.tick(w); let y = T.a.bp * hiss + T.b.bp * hi2;
      if (needle > 0.1) { T.c.tick(w); y += T.c.bp * sigh + T.a.bp * sigh * 0.12; }
      if (R.u() < rate) { const i = (R.u() * 4) | 0; T.e[i] += tapA * Math.exp(R.g() * 0.4); } // two leaves touch
      for (let i = 0; i < 4; i++) { if (T.e[i] < 1e-5) continue; const F = T.m[i]; F.tick(w * T.e[i]); T.e[i] *= i < 2 ? k1 : k2; y += F.bp; }
      out[n] = y;
    }
  }
  process(_, outputs, P) {
    const R = this.R, L = outputs[0][0], Q = outputs[0][1], dt = BLOCK_DT, D = this.dr;
    if (!Q) return true;
    const gust = clamp(P.gust[0], 0, 1.4), ear = P.ear[0], night = P.night[0]; this.g += (gust - this.g) * 0.015; this.hist[this.hi = (this.hi + 1) & 1023] = this.g;
    const g = clamp(this.g * (1 + 0.16 * D[2].next()) + 0.03 * D[4].next(), 0, 1.6), g2 = g * g;
    for (let c = 0; c < 2; c++) {
      this.mid[c].set(330 + 330 * g + 60 * D[c].next(), 0.9); this.moan[c].set(480 + 420 * g + 90 * D[4 + c].next(), 4.5); this.air[c].set(1100 + 900 * g, 0.5); this.ear[c].set(130 + 45 * Math.abs(ear) + 40 * g, 0.7);
    }
    const lowA = 0.035 + 0.16 * g2, midA = 0.016 + 0.080 * g2, moanA = 0.016 * g2 * Math.max(0, D[10].next()), airA = 0.005 + 0.016 * g2, grA = (0.0016 + 0.0085 * g2) * (1 - 0.35 * night);
    const e2 = Math.min(1, ear * ear / 9), fl = Math.max(0.1, 1 + 0.6 * D[8].next()), fr = Math.max(0.1, 1 + 0.6 * D[9].next()), earL = (0.26 * e2 + 0.05 * g2) * fl, earR = (0.26 * e2 + 0.05 * g2) * fr;
    const bL = Math.max(0.3, 1 + 0.25 * D[6].next()), bR = Math.max(0.3, 1 + 0.25 * D[7].next());
    for (let n = 0; n < L.length; n++) {
      const c = R.n() * 0.5, a = R.n() + c, b = R.n() + c;
      this.low[0].tick(a); this.low[1].tick(b); this.mid[0].tick(a); this.mid[1].tick(b); this.air[0].tick(a); this.air[1].tick(b); this.gr[0].tick(b); this.gr[1].tick(a); this.ear[0].tick(a); this.ear[1].tick(b);
      this.moan[0].tick(a); this.moan[1].tick(b);
      L[n] = this.low[0].lp * lowA - (this.mid[0].bp * midA + this.air[0].bp * airA) * bL + this.moan[0].bp * moanA + this.gr[0].bp * grA * bR + this.ear[0].lp * earL;
      Q[n] = this.low[1].lp * lowA - (this.mid[1].bp * midA + this.air[1].bp * airA) * bR + this.moan[1].bp * moanA + this.gr[1].bp * grA * bL + this.ear[1].lp * earR;
    }
    if (P.on0[0] > 0) this.tree(0, outputs[1][0], P.type0[0] | 0, dt);
    if (P.on1[0] > 0) this.tree(1, outputs[2][0], P.type1[0] | 0, dt);
    if (P.on2[0] > 0) this.tree(2, outputs[3][0], P.type2[0] | 0, dt);
    if (P.on3[0] > 0) this.cloth(outputs[4][0], dt);
    if (P.on4[0] > 0) this.porch(outputs[5][0], dt);
    return true;
  }
  cloth(out, dt) {
    const R = this.R, g = this.hist[(this.hi - 260 + 1024) & 1023];
    // sheets billow silently, then the hem snaps two to seven times as the gust lets go
    this.flapT -= dt;
    if (this.flapT <= 0) {
      if (this.flaps > 0) { this.flaps--; const a = Math.exp(R.g() * 0.45) * Math.min(1, 0.25 + g); this.snap = a; this.snapHi = R.u() < 0.45 ? a * R.range(0.4, 1) : a * 0.12; this.snapD = decay(R.range(0.014, 0.045)); this.cl.set(R.range(300, 720), 0.8); this.flapT = this.flaps ? R.range(0.075, 0.21) * (1.3 - 0.4 * g) : R.e() * 2.6 / (0.15 + g * 1.4); }
      else { this.flaps = 2 + (R.u() * 6 * Math.min(1, g + 0.2) | 0); this.flapT = 0.01; }
    }
    this.lineT -= dt; if (this.lineT <= 0) { this.lineT = 3 + R.e() * 9; if (g > 0.25) { this.lineE = R.range(0.3, 0.8); this.lineHz = R.range(38, 75); } }
    const fl = Math.max(0, 0.6 + this.fl.next()) * 0.05 * g * g, kd = this.snapD, kh = decay(0.004), kl = decay(0.12);
    for (let n = 0; n < out.length; n++) {
      const w = R.n(); this.snap *= kd; this.snapHi *= kh; this.cl.tick(w * (this.snap + fl)); this.ch.tick(w * (this.snapHi + fl * 0.35));
      let imp = 0; this.lineE *= kl; if (this.lineE > 0.001) { this.linePh += this.lineHz / SR; if (this.linePh > 1) { this.linePh -= R.range(0.8, 1.25); imp = this.lineE; } } this.lineF.tick(imp);
      out[n] = this.cl.bp * 0.5 + this.cl.lp * 0.25 + this.ch.bp * 0.28 + this.lineF.bp * 0.5;
    }
  }
  porch(out, dt) {
    const R = this.R, g = this.hist[(this.hi - 330 + 1024) & 1023];
    this.chT -= dt * (0.04 + 1.5 * g * g);
    if (this.chT <= 0) { // the clapper wanders between neighbouring tubes
      this.chT = R.u() < 0.55 ? R.range(0.10, 0.42) : R.e() * 2.2; const t = this.lastTube = clamp(this.lastTube + ((R.u() * 5 | 0) - 2), 0, 4) | 0;
      const a = 0.035 * Math.exp(R.g() * 0.6) * (0.4 + 0.6 * g), C = this.chime, up = R.range(0.3, 1.2);
      for (let i = 0; i < 4; i++) { const j = t * 4 + i; C.hit(j, a * (i > 1 ? up : 1)); }
      this.knock.strike(a * 0.5, R, 0.5);
    }
    this.swA += ((g > 0.35 ? g : 0) - this.swA) * dt * (g > 0.35 ? 0.35 : 0.09); const p0 = Math.floor(this.swPh * 2); this.swPh += this.swF * dt; // turning point twice per swing
    if (Math.floor(this.swPh * 2) !== p0) { this.swF = 0.41 + 0.02 * R.n(); this.crDir ^= 1; if (this.swA > 0.12 && R.u() < 0.8) { this.crT = 0; this.crDur = R.range(0.16, 0.42); this.crF = this.crDir ? R.range(105, 135) : R.range(78, 100); this.crA = this.swA * R.range(0.4, 1); } }
    if (this.swPh > 1e4) this.swPh -= 1e4;
    for (let n = 0; n < out.length; n++) {
      let y = this.chime.tick() + this.knock.tick();
      if (this.crT >= 0) { const u = this.crT / this.crDur; this.crT += 1 / SR; if (u >= 1) this.crT = -1; else { const env = Math.sin(Math.PI * u); let imp = 0; this.crPh += this.crF * (1 + 0.5 * u + 0.1 * R.n()) / SR; if (this.crPh >= 1) { this.crPh -= 1; imp = R.range(0.4, 1.4) * env * this.crA; } this.c1.tick(imp); this.c2.tick(imp); this.c3.tick(imp); y += (this.c1.bp * 0.5 + this.c2.bp * 0.7 + this.c3.bp * 0.35) * 0.55; } }
      out[n] = y;
    }
  }
});
