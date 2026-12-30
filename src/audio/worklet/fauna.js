/*
 * Voices of animals. Outputs: 0..4 bird/owl voices (phrases arrive as syllable tables, see ../birds.ts),
 * 5 passing bee or fly, 6..8 single ground insects near the listener, 9 the distant insect choir (stereo).
 */
const F_STRIDE = 16, WALK = (r, v, a) => clamp(v + r.n() * a, -1, 1);
registerProcessor('lp-fauna', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return krate('day', 'night', 'bee', 'beeF', 'near0', 'near1', 'near2'); }
  constructor(o) {
    super();
    const R = this.R = new Rand(o.processorOptions.seed + 31);
    this.v = []; for (let i = 0; i < 5; i++) this.v.push({ d: null, n: 0, i: 0, t: 0, ph: 0, lf: 0, am: 0, jit: 0, sh: 0, br: new Svf(3000, 1.5) });
    this.port.onmessage = (e) => { const { slot, data } = e.data, v = this.v[slot]; v.d = data; v.n = data.length / F_STRIDE; v.i = 0; v.t = 0; v.lf = 0; v.am = 0; };
    this.bPh = 0; this.bJ = new Drift(R, 0.05); this.bK = new Drift(R, 0.4); this.bL = 0; this.b1 = new Svf(480, 1.2); this.b2 = new Svf(1500, 1);
    // ground insects: by day grasshopper rasps, at night field crickets; each individual keeps its own pitch and tempo
    const bug = (far) => ({ far, f: R.range(4350, 4950), rate: R.range(1.9, 3.1), pulses: R.u() < 0.5 ? 3 : 4, gap: R.range(0.027, 0.034), len: R.range(0.013, 0.018), ph: 0, t: R.range(0, 3), p: 0, env: 0, tgt: 0, a: 1, pan: R.u(), lvl: Math.exp(R.g() * 0.5), sing: R.range(2, 20), quiet: 0,
      hT: R.range(0, 5), hN: 0, hE: 0, hR: R.range(13, 22), hB: new Svf(R.range(6200, 8200), 1.8), hG: 0 });
    this.near = [bug(0), bug(0), bug(0)]; this.far = []; for (let i = 0; i < 7; i++) this.far.push(bug(1));
    // snowy tree crickets, a soft pulsing carpet at 2.6 kHz
    this.tr = []; for (let i = 0; i < 4; i++) this.tr.push({ f: R.range(2450, 2850), ph: 0, r: R.range(1.9, 2.35), p: R.u(), pan: R.u(), am: 0, d: new Drift(R, 5), amR: R.range(48, 58) });
    this.lpL = 0; this.lpR = 0; this.out2 = new Float32Array(128);
  }
  bird(v, out) {
    const R = this.R, d = v.d; let o = v.i * F_STRIDE; const end = v.n * F_STRIDE; v.jit = WALK(R, v.jit, 0.25); v.sh = v.sh * 0.9 + R.n() * 0.1;
    for (let n = 0; n < out.length; n++) {
      v.t += 1 / SR; let u = v.t - d[o];
      if (u < 0) continue;
      const dur = d[o + 1];
      if (u >= dur) { v.i++; o += F_STRIDE; v.lf = 0; if (o >= end) { v.d = null; return; } continue; }
      const x = u / dur, pk = d[o + 5], f0 = d[o + 2], fm = d[o + 3], f1 = d[o + 4];
      let f; if (x < pk) { const s = x / pk; f = f0 + (fm - f0) * s * (2 - s); } else { const s = (x - pk) / (1 - pk); f = fm + (f1 - fm) * s * s * (1.6 - 0.6 * s); }
      v.lf += d[o + 6] / SR; f *= 1 + d[o + 7] * Math.sin(TAU * v.lf) + 0.0035 * v.jit;
      const w = R.n(); v.ph += f / SR; if (v.ph > 1) v.ph -= 1; const p = TAU * v.ph;
      let y; const N = d[o + 10], I = d[o + 11];
      if (N > 1) y = Math.sin(N * p + I * Math.sin(p) + 0.6 * I * Math.sin(2 * p)); else y = Math.sin(p) + d[o + 9] * Math.sin(2 * p + 0.7);
      if (d[o + 12] > 0) { v.br.tick(w); y = y * (1 - 0.5 * d[o + 12] * (0.5 + 0.5 * w)) + d[o + 12] * v.br.bp; }
      const at = d[o + 13], re = d[o + 14], left = dur - u; let e = u < at ? 0.5 - 0.5 * Math.cos(Math.PI * u / at) : 1; if (left < re) e *= 0.5 - 0.5 * Math.cos(Math.PI * left / re);
      if (d[o + 15] > 0) { v.am += d[o + 15] / SR; e *= 0.55 + 0.45 * Math.sin(TAU * v.am); }
      out[n] = y * e * d[o + 8] * (1 + 1.6 * v.sh);
    }
  }
  /** Adds one insect; returns nothing. day/night are 0..1 weights. */
  insect(b, L, Rr, day, night) {
    const R = this.R, gl = b.far ? Math.cos(b.pan * 1.5708) : 1, gr = b.far ? Math.sin(b.pan * 1.5708) : 0;
    b.sing -= BLOCK_DT; if (b.sing < 0) { b.quiet ^= 1; b.sing = b.quiet ? 1 + R.e() * 5 : 5 + R.e() * 22; }
    if (night > 0.002) {
      const df = b.f / SR, kE = 1 / (0.0045 * SR);
      for (let n = 0; n < L.length; n++) {
        b.t -= 1 / SR;
        if (b.t <= 0) { // next wing stroke or the pause between two chirps
          if (b.tgt > 0) { b.tgt = 0; b.p++; b.t = b.p >= b.pulses ? (1 / b.rate) * (1 + 0.10 * R.g()) - b.pulses * b.gap : b.gap - b.len; if (b.p >= b.pulses) { b.p = 0; if (b.t < 0.1) b.t = 0.1; if (R.u() < 0.03) b.t += R.e() * 0.8; } }
          else { b.t = b.len; b.tgt = b.quiet ? 0 : (0.55 + 0.45 * b.p / b.pulses) * R.range(0.85, 1.05); if (b.quiet) b.t = 0.3; }
        }
        b.env += clamp(b.tgt - b.env, -kE * 0.7, kE); if (b.env < 1e-4) continue;
        b.ph += df * (1 - 0.018 * (1 - b.env)); if (b.ph > 1) b.ph -= 1; const q = Math.sin(TAU * b.ph), y = q * (1 + 0.16 * q) * b.env * b.lvl * night;
        L[n] += y * gl; if (Rr) Rr[n] += y * gr;
      }
    }
    if (day > 0.002) {
      for (let n = 0; n < L.length; n++) {
        b.hT -= 1 / SR;
        if (b.hT <= 0) { // leg strokes: a phrase of 6..30 rasps that swells, then a rest
          if (b.hN <= 0) { b.hN = 6 + (R.u() * 24 | 0); b.hG = 0.25; b.hT = 0.8 + R.e() * (b.far ? 3 : 4); }
          else { b.hN--; b.hG = Math.min(1, b.hG + 0.09); if (b.quiet) b.hG = 0.15; b.hE = b.quiet ? 0 : b.hG * R.range(0.6, 1); b.hT = (1 / b.hR) * (1 + 0.09 * R.g()); }
        }
        if (b.hE < 1e-4) continue;
        b.hE *= 0.99955; b.hB.tick(R.u() < 0.16 ? R.n() * 2.6 : 0); const y = b.hB.bp * b.hE * b.lvl * day * 2.2; L[n] += y * gl; if (Rr) Rr[n] += y * gr;
      }
    }
  }
  process(_, outputs, P) {
    const R = this.R;
    for (let i = 0; i < 5; i++) if (this.v[i].d) this.bird(this.v[i], outputs[i][0]);
    const day = P.day[0], night = P.night[0], bee = P.bee[0];
    if (bee > 0.001) {
      const out = outputs[5][0], f = P.beeF[0] * (1 + 0.035 * this.bJ.next() + 0.03 * this.bK.next()), a = bee * (1 + 0.12 * this.bJ.w);
      for (let n = 0; n < out.length; n++) { // asymmetric wing-stroke pulse, strong 2nd harmonic
        this.bPh += f / SR; if (this.bPh > 1) this.bPh -= 1; const p = TAU * this.bPh, w = R.n();
        const s = Math.sin(p) + 0.75 * Math.sin(2 * p + 0.9) + 0.42 * Math.sin(3 * p + 2) + 0.28 * Math.sin(4 * p + 0.4) + 0.16 * Math.sin(5 * p) + 0.10 * Math.sin(7 * p + 1) + w * (0.10 + 0.10 * Math.max(0, Math.sin(p)));
        this.bL += (soft(s * 0.8) - this.bL) * 0.35; out[n] = this.bL * a * 0.5;
      }
    }
    const nr = [P.near0[0], P.near1[0], P.near2[0]];
    for (let i = 0; i < 3; i++) if (nr[i] > 0.002) this.insect(this.near[i], outputs[6 + i][0], null, day * nr[i], night * nr[i]);
    const L = outputs[9][0], Q = outputs[9][1];
    if (day > 0.002 || night > 0.002) {
      for (let i = 0; i < 7; i++) this.insect(this.far[i], L, Q, i < 4 ? day * 0.5 : 0, night * 0.5);
      if (night > 0.002) for (const t of this.tr) { // trills: 2 per second, 50 Hz pulse train inside each
        const lv = Math.max(0, 0.5 + 0.35 * t.d.next()) * night * 0.42, gl = Math.cos(t.pan * 1.5708), gr = Math.sin(t.pan * 1.5708);
        for (let n = 0; n < L.length; n++) {
          t.p += t.r / SR; if (t.p > 1) { t.p -= 1; t.r = clamp(t.r + 0.03 * R.n(), 1.9, 2.35); }
          if (t.p > 0.46) continue; t.ph += t.f / SR; if (t.ph > 1) t.ph -= 1; t.am += t.amR / SR; const y = Math.sin(TAU * t.ph) * (0.55 + 0.45 * Math.sin(TAU * t.am)) * Math.sin(Math.PI * t.p / 0.46) * lv; L[n] += y * gl; Q[n] += y * gr;
        }
      }
      // ground cover and distance take the edge off the choir
      const k = 0.55; for (let n = 0; n < L.length; n++) { this.lpL += (L[n] - this.lpL) * k; this.lpR += (Q[n] - this.lpR) * k; L[n] = this.lpL; Q[n] = this.lpR; }
    }
    return true;
  }
});
