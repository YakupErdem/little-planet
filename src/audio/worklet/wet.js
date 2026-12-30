/*
 * Weather and the man on foot. Outputs: 0 rain all round (stereo), 1 rain and spray on the machine, 2 rain on the roof,
 * 3 rain in and drops from the nearest crown, 4 thunder (stereo), 5 boots, cloth and breath (stereo).
 * Rain is heard as single drops as long as they can be told apart; the hiss underneath is only what is left over.
 */
class Bubbles { // a drop into water traps a bubble that rings and rises in pitch
  constructor(n) { this.n = n; this.v = Array.from({ length: n }, () => ({ a: 0, k: 0, p: 0, w: 0, r: 0, l: 0 })); this.i = 0; }
  add(f, a, t, pan) { const v = this.v[this.i = (this.i + 1) % this.n]; v.a = a; v.k = decay(t); v.p = 0; v.w = TAU * f / SR; v.r = 1 + 0.22 / (t * SR); v.l = pan; }
  run(L, Q) { for (const v of this.v) { if (v.a < 1e-5) continue; const gl = 1 - v.l, gr = v.l; let { a, p, w } = v; for (let n = 0; n < L.length; n++) { p += w; w *= v.r; a *= v.k; const y = Math.sin(p) * a; L[n] += y * gl; if (Q) Q[n] += y * gr; } v.a = a; v.p = p % TAU; v.w = w; } }
}
registerProcessor('lp-wet', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return krate('rain', 'puddle', 'leaf', 'drip', 'gust', 'spray', 'exert', 'flow', 'onM', 'onH', 'onT'); }
  constructor(o) {
    super(); const R = this.R = new Rand(o.processorOptions.seed + 41);
    const bank = (fs, q) => fs.map((f) => new Svf(f, q));
    this.bed = [0, 1].map(() => ({ hiss: new Svf(5200, 0.45), body: new Svf(900, 0.4), tick: bank([1500, 2700, 4300, 6800], 1.5), e: new Float64Array(4) })); this.dA = new Drift(R, 3); this.dB = new Drift(R, 0.9);
    this.bub = new Bubbles(14); this.dripBub = new Bubbles(6);
    this.hood = new Modes([286, 431, 702, 1046, 1537, 2210, 3390], [0.055, 0.045, 0.036, 0.026, 0.018, 0.011, 0.007], [0.7, 0.9, 1, 0.8, 0.6, 0.45, 0.3]); this.tin = new Svf(3100, 0.7); this.tinE = 0; this.sp = new Svf(2300, 0.5); this.sp2 = new Svf(700, 0.7); this.dS = new Drift(R, 0.08);
    this.roof = new Modes([148, 263, 410, 655, 1010], [0.03, 0.024, 0.016, 0.011, 0.008], [1, 0.9, 0.7, 0.5, 0.3]); this.rf = new Svf(1250, 0.5);
    this.tr = bank([1300, 2300, 3700, 5600], 1.4); this.te = new Float64Array(4); this.th = new Svf(3400, 0.5);
    this.claps = []; this.tl = [new Svf(120, 0.6), new Svf(120, 0.6)]; this.th2 = [new Svf(1400, 0.5), new Svf(1700, 0.5)]; this.br = [0, 0]; this.fcT = 120; this.now = 0;
    this.steps = Array.from({ length: 5 }, () => ({ t: 1e9, sw: new Svf(3000, 0.7), sq: new Svf(900, 2.2), gr: new Svf(3000, 2.5), w: new Svf(2200, 0.45), ge: 0, cr: 1, ph: 0 })); this.si = 0;
    this.cl = [new Svf(1500, 0.7), new Svf(1750, 0.7)]; this.cloth = { a: 0, t: 1e9, d: 1, p: 0.5 }; this.clothG = 1;
    this.plate = new Modes([187, 334, 612, 905, 1480, 2350], [0.12, 0.1, 0.07, 0.05, 0.03, 0.016], [1, 0.9, 0.7, 0.5, 0.35, 0.2]); this.spring = { t: 1e9, d: 0.3, f: 300, ph: 0, a: 0 }; this.s1 = new Svf(620, 5); this.s2 = new Svf(1480, 6); this.pat = new Modes([240, 560, 1130], [0.02, 0.012, 0.006], [1, 0.6, 0.35]);
    this.b1 = new Svf(1100, 1.1); this.b2 = new Svf(2500, 1.2); this.bg = 0;
    this.port.onmessage = (e) => this.event(e.data);
  }
  event(m) {
    const R = this.R;
    if (m.t === 'thunder') {
      // the channel is kilometres long: its nearest part arrives first, the rest follows for seconds, each stretch from its own distance
      const t0 = this.now + m.delay, near = Math.exp(-m.dist / 500), n = 7 + ((R.u() * 7) | 0), len = 2.2 + Math.min(6, m.dist / 420); let t = t0;
      if (near > 0.12) this.claps.push({ t: t0, a: 1.5 * near * m.power, r: 0.002, d: 0.09, hi: near, p: m.pan }, { t: t0 + 0.05, a: 1.2 * near * m.power, r: 0.004, d: 0.3, hi: near * 0.6, p: m.pan });
      for (let i = 0; i < n; i++) { const u = i / n; this.claps.push({ t: t + R.u() * 0.12, a: m.power * (0.55 + 0.75 * R.u()) * (1 - 0.72 * u) * (i ? 1 : 1.25), r: 0.03 + 0.12 * (1 - near) + 0.12 * u * R.u(), d: 0.28 + 0.75 * R.u() + 0.7 * u, hi: near * 0.3 * (1 - u), p: clamp(m.pan + R.n() * 0.3, 0.12, 0.88) }); t += len / n * (0.35 + 1.3 * R.u()); }
      this.fcT = 75 + 520 * Math.exp(-m.dist / 700);
    } else if (m.t === 'step') {
      const s = this.steps[this.si = (this.si + 1) % 5]; Object.assign(s, m); s.t = 0; s.f = R.range(0.88, 1.14); s.len = R.range(0.9, 1.15) * (m.run ? 0.72 : 1); s.toe = (m.run ? 0.055 : 0.13) * R.range(0.85, 1.2); s.toeA = R.range(0.4, 0.75); s.ge = 0; s.ph = 0; s.th = R.range(62, 84) * (1 + 0.3 * m.hard); s.pan = m.side ? 0.6 : 0.4; s.bubT = 0; s.drops = m.water > 0.004 ? 3 + ((R.u() * 5) | 0) : m.wet > 0.6 ? 1 : 0;
      this.rub(0.35 + 0.5 * m.s, 0.16, s.pan);
    } else if (m.t === 'cloth') this.rub(m.a, m.d, 0.5);
    else if (m.t === 'plate') { this.plate.strike(0.5 * m.a, R, 0.6); this.rub(0.5, 0.25, 0.5); }
    else if (m.t === 'spring') { const s = this.spring; s.t = 0; s.d = m.d; s.f = R.range(210, 300); s.a = m.a; this.pat.strike(0.4 * m.a, R, 0.4); }
    else if (m.t === 'pat') this.pat.strike(m.a, R, 0.5);
  }
  rub(a, d, p) { const c = this.cloth, left = c.t < c.d ? c.a * (1 - c.t / c.d) : 0; c.a = Math.max(a, left); c.t = 0; c.d = d * this.R.range(0.8, 1.3); c.p = p; const f = this.R.range(1100, 1900); this.cl[0].set(f, 0.7); this.cl[1].set(f * 1.16, 0.7); }

  process(_, out, P) {
    const R = this.R, dt = BLOCK_DT, N = 128, rain = clamp(P.rain[0], 0, 1), pud = P.puddle[0], leaf = P.leaf[0], drip = P.drip[0], gust = P.gust[0]; this.now += dt;
    const [L, Q] = out[0]; if (!Q) return true;
    // ---- all round ----
    if (rain > 0.002) {
      const sway = Math.max(0.35, 1 + 0.16 * this.dA.next() + 0.10 * this.dB.next()) * (0.8 + 0.35 * gust), h = 0.042 * rain ** 1.4 * sway, bd = 0.036 * rain ** 1.7 * sway, rate = (14 + 900 * rain * rain + 160 * rain) / SR, amp = (0.075 + 0.045 * rain) * sway, ks = [decay(0.0035), decay(0.0022), decay(0.0014), decay(0.0008)];
      for (let c = 0; c < 2; c++) { const b = this.bed[c], o = out[0][c], e = b.e; for (let n = 0; n < N; n++) { const w = R.n(); b.hiss.tick(w); b.body.tick(w); let y = b.hiss.bp * h + b.body.bp * bd; if (R.u() < rate) { const i = (R.u() ** 1.3 * 4) | 0; e[i] += amp * R.e() ** 1.3 * 0.55; } for (let i = 0; i < 4; i++) if (e[i] > 1e-5) { const F = b.tick[i]; F.tick(w * e[i]); e[i] *= ks[i]; y += F.bp; } o[n] = y; } }
      if (R.u() < dt * (2 + 46 * rain) * pud) this.bub.add(R.range(700, 2900), 0.03 * (0.3 + R.e() * 0.6), R.range(0.008, 0.026), R.u());
    } else { L.fill(0); Q.fill(0); }
    this.bub.run(L, Q);
    // ---- the machine ----
    const M = out[1][0];
    if (P.onM[0] > 0.5) {
      const hits = (4 + 95 * rain) * (rain > 0.004 ? 1 : 0) / SR, spray = P.spray[0] * Math.max(0.2, 1 + 0.35 * this.dS.next()), kt = decay(0.0012);
      for (let n = 0; n < N; n++) { const w = R.n(); if (R.u() < hits) { const a = R.e() ** 1.3 * 0.012; this.hood.strike(a, R, 0.9); this.tinE += a * 2.6; } this.tin.tick(w * this.tinE); this.tinE *= kt; let y = this.hood.tick() + this.tin.bp; if (spray > 0.004) { this.sp.tick(w); this.sp2.tick(w); y += (this.sp.bp * 0.13 + this.sp2.bp * 0.1) * spray; } M[n] = y; }
    } else M.fill(0);
    // ---- roof: old shingles, a dull patter ----
    const H = out[2][0];
    if (P.onH[0] > 0.5 && rain > 0.004) { const hits = (6 + 170 * rain) / SR, hs = 0.05 * rain ** 1.4; for (let n = 0; n < N; n++) { if (R.u() < hits) this.roof.strike(R.e() * 0.022, R, 0.8); this.rf.tick(R.n()); H[n] = this.roof.tick() + this.rf.bp * hs; } } else H.fill(0);
    // ---- crown: leaves under the drops, and long afterwards the leaves letting go ----
    const T = out[3][0];
    if (P.onT[0] > 0.5) {
      const f = rain * leaf, rate = (f > 0.002 ? 10 + 650 * f : 0) / SR + drip * (1 - rain) * (5 + 14 * gust) / SR, hs = 0.045 * f ** 1.3, big = drip * (1 - 0.6 * rain), k = [decay(0.004), decay(0.0026), decay(0.0015), decay(0.0009)];
      for (let n = 0; n < N; n++) { const w = R.n(); this.th.tick(w); let y = this.th.bp * hs; if (R.u() < rate) this.te[(R.u() * 4) | 0] += 0.09 * R.e(); for (let i = 0; i < 4; i++) if (this.te[i] > 1e-5) { this.tr[i].tick(w * this.te[i]); this.te[i] *= k[i]; y += this.tr[i].bp; } T[n] = y; }
      if (R.u() < dt * big * (0.8 + 3 * gust)) this.dripBub.add(R.range(420, 1300), 0.05 * (0.4 + R.u()), R.range(0.012, 0.03), 0); this.dripBub.run(T, null);
    } else T.fill(0);
    // ---- thunder ----
    const A = out[4][0], B = out[4][1]; A.fill(0); B.fill(0);
    if (this.claps.length) {
      let el = 0, er = 0, hl = 0, hr = 0; const tt = this.now; for (const c of this.claps) { const a = tt - c.t; if (a <= 0) continue; const e = c.a * (1 - Math.exp(-a / c.r)) * Math.exp(-a / c.d); el += e * (1 - c.p) * 2; er += e * c.p * 2; hl += e * c.hi * (1 - c.p) * 2; hr += e * c.hi * c.p * 2; }
      this.claps = this.claps.filter((c) => tt - c.t < c.r * 4 + c.d * 9); const fc = this.fcT; for (let c = 0; c < 2; c++) { this.tl[c].set(clamp(fc * (0.8 + 0.5 * Math.min(1, c ? er : el)), 40, 900), 0.6); }
      const g0 = this.gl ?? 0, g1 = this.gr ?? 0, k0 = this.gh ?? 0, k1 = this.gi ?? 0;
      for (let n = 0; n < N; n++) { const u = n / N, w = R.n(), v = R.n(); this.br[0] += (w - this.br[0]) * 0.05; this.br[1] += (v * 0.7 + w * 0.3 - this.br[1]) * 0.05; this.tl[0].tick(this.br[0]); this.tl[1].tick(this.br[1]); this.th2[0].tick(w); this.th2[1].tick(v); A[n] = this.tl[0].lp * 2.5 * (g0 + (el - g0) * u) + this.th2[0].bp * 0.55 * (k0 + (hl - k0) * u); B[n] = this.tl[1].lp * 2.5 * (g1 + (er - g1) * u) + this.th2[1].bp * 0.55 * (k1 + (hr - k1) * u); }
      this.gl = el; this.gr = er; this.gh = hl; this.gi = hr;
    }
    // ---- boots, cloth, breath ----
    const X = out[5][0], Y = out[5][1]; X.fill(0); Y.fill(0);
    for (const s of this.steps) {
      if (s.t > 0.55) continue; const gl = (1 - s.pan) * 1.6, gr = s.pan * 1.6, dry = 1 - s.wet, tan = (1 - s.gravel) * (1 - s.soil * 0.8), wat = Math.min(1, s.water / 0.03), a = s.s;
      s.sw.set((1700 + 1500 * dry) * s.f, 0.7); s.w.set((1500 + 900 * s.f) * (1 - 0.35 * Math.min(1, s.t * 5)), 0.45);
      const thA = a * (0.075 + 0.045 * s.soil + 0.05 * s.gravel) * (1 - 0.4 * wat), swA = a * (0.13 + 0.16 * s.wet) * tan * (1 - wat * 0.7), sqA = a * 1.5 * s.wet * (0.35 + 0.65 * Math.max(s.soil, tan * 0.5)) * (1 - 0.4 * wat), waA = a * 0.62 * wat, grR = s.gravel * 900 / SR, crR = (160 + 500 * dry) / SR, kg = decay(0.0016), kc = decay(0.0009);
      for (let n = 0; n < N; n++) {
        const t = s.t + n / SR, w = R.n(), tt = t - s.toe, press = (t < 0.02 ? t / 0.02 : Math.exp(-(t - 0.02) / (0.055 * s.len))) + (tt > 0 ? s.toeA * (1 - Math.exp(-tt / 0.018)) * Math.exp(-tt / (0.06 * s.len)) : 0); let y = 0;
        s.ph += TAU * s.th * (1 + 0.9 * Math.exp(-t / 0.012)) / SR; y += Math.sin(s.ph) * thA * Math.exp(-t / 0.032) * Math.min(1, t / 0.0025);
        if (swA > 1e-4) { if (R.u() < crR * press) s.cr += 0.62 * Math.min(2.5, R.e()) * (0.25 + dry); s.cr += (0.35 - s.cr) * (1 - kc) * 0.25; s.sw.tick(w); y += s.sw.bp * swA * press * s.cr; }
        if (sqA > 1e-3) { const q = tt > -0.03 ? Math.exp(-Math.abs(tt + 0.005) / 0.034) : 0; if ((n & 31) === 0) s.sq.set((620 + 900 * Math.min(1, Math.max(0, tt + 0.04) * 9)) * s.f, 2.6); s.sq.tick(w * (0.5 + 0.5 * Math.sin(t * 190 + 4 * Math.sin(t * 61)))); y += s.sq.bp * sqA * (q + 0.35 * press); }
        if (grR > 0) { if (R.u() < grR * press) { s.ge += 0.4 * R.e(); s.gr.set(R.range(1500, 5200), 2.4); } s.gr.tick(w * s.ge); s.ge *= kg; y += s.gr.bp * a * 0.9; }
        if (waA > 1e-3) { s.w.tick(w); y += s.w.bp * waA * Math.min(1, t / 0.006) * (Math.exp(-t / 0.05) + 0.35 * Math.exp(-t / 0.17)); }
        X[n] += y * gl; Y[n] += y * gr;
      }
      s.t += dt; if (s.drops > 0 && s.t > 0.05 && R.u() < dt * 28) { s.drops--; this.bub.add(R.range(420, 1700), 0.10 * a * (0.3 + 0.7 * Math.max(wat, 0.15)), R.range(0.012, 0.035), clamp(s.pan + R.n() * 0.15, 0, 1)); }
    }
    const c = this.cloth; if (c.t < c.d) { const a0 = c.a * 0.017; for (let n = 0; n < N; n++) { const u = (c.t + n / SR) / c.d; if (u >= 1) break; const e = a0 * Math.sin(Math.PI * Math.sqrt(u)), w = R.n(); this.clothG += ((R.u() < 0.02 ? 2.2 * R.u() : 1) - this.clothG) * 0.01; this.cl[0].tick(w); this.cl[1].tick(R.n()); X[n] += this.cl[0].bp * e * this.clothG * (1.4 - c.p * 0.8); Y[n] += this.cl[1].bp * e * this.clothG * (0.6 + c.p * 0.8); } c.t += dt; }
    const sp = this.spring; if (this.plate.live > 0 || this.pat.live > 0 || sp.t < sp.d) {
      for (let n = 0; n < N; n++) { let y = this.plate.tick() * 0.8 + this.pat.tick() * 0.6; if (sp.t < sp.d) { const u = sp.t / sp.d; sp.ph += sp.f * (1 - 0.35 * u) / SR; let k = 0; if (sp.ph >= 1) { sp.ph -= 1 + R.n() * 0.12; k = 1; } const q = k * sp.a * Math.sin(Math.PI * u) * 1.2; this.s1.tick(q * 3); this.s2.tick(q * 2); y += (this.s1.bp + this.s2.bp * 0.5) * 0.35; sp.t += 1 / SR; } X[n] += y; Y[n] += y * 0.92; }
    }
    const fl = P.flow[0], ex = P.exert[0], bt = Math.abs(fl) * (0.0022 + 0.034 * ex * ex); this.b1.set(fl > 0 ? 1350 + 500 * ex : 760 + 260 * ex, 1.0); this.b2.set(fl > 0 ? 3000 : 1900, 1.1);
    if (bt > 1e-4 || this.bg > 1e-4) for (let n = 0; n < N; n++) { this.bg += (bt - this.bg) * 0.001; const w = R.n(); this.b1.tick(w); this.b2.tick(w); const y = (this.b1.bp + this.b2.bp * 0.4) * this.bg; X[n] += y; Y[n] += y; }
    return true;
  }
});
