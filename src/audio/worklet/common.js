/* Shared DSP helpers. Concatenated in front of the processors and loaded as one Blob module (see ../graph.ts). */
const SR = sampleRate, TAU = Math.PI * 2, BLOCK_DT = 128 / SR;

/** White noise / random numbers. LCG with a 24 h period at 48 kHz, so it never audibly repeats. */
class Rand {
  constructor(seed) { this.s = (seed * 2654435761) | 0 || 1; for (let i = 0; i < 8; i++) this.n(); }
  /** -1..1 */
  n() { this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0; return this.s * 4.656612873e-10; }
  /** 0..1 */
  u() { return this.n() * 0.5 + 0.5; }
  range(a, b) { return a + (b - a) * this.u(); }
  /** ~N(0,1) */
  g() { return (this.n() + this.n() + this.n() + this.n()) * 0.866; }
  /** exponential, mean 1 */
  e() { return -Math.log(1 - this.u() * 0.99999); }
}

/** Topology-preserving state variable filter. Read .lp .bp (unity peak gain) .hp after tick. */
class Svf {
  constructor(f, q) { this.a = 0; this.b = 0; this.lp = 0; this.bp = 0; this.hp = 0; this.set(f, q); }
  set(f, q) {
    const g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR); this.k = 1 / q; this.g = g;
    this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  tick(x) {
    const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a + 1e-18; this.b = 2 * v2 - this.b;
    this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.bp - v2;
  }
}

/** Bank of decaying modes. strike() injects energy straight into the state: an impact, not a filtered click. */
class Modes {
  constructor(freqs, decays, gains) {
    const n = this.count = freqs.length;
    this.m = new Float64Array(n * 4); this.g = new Float64Array(n); // m: coefficient, radius^2, y1, y2 per mode; g: strike gain
    for (let i = 0; i < n; i++) {
      const w = TAU * freqs[i] / SR, r = Math.exp(-1 / (decays[i] * SR));
      this.m[i * 4] = 2 * r * Math.cos(w); this.m[i * 4 + 1] = r * r; this.g[i] = gains[i] * Math.sin(w);
    }
    this.live = 0; // samples left before the bank is considered silent
    this.hold = Math.ceil(Math.max(...decays) * SR * 14);
  }
  hit(i, a) { this.m[i * 4 + 2] += a * this.g[i]; this.live = this.hold; }
  /** Random spread: every hit lands on a different spot of the panel, so it excites the modes differently. */
  strike(a, rnd, spread) { for (let i = 0; i < this.count; i++) this.hit(i, a * (1 - spread + spread * rnd.n() * 1.6)); }
  tick() {
    if (this.live <= 0) return 0;
    this.live--; const m = this.m; let o = 0;
    for (let i = 0; i < m.length; i += 4) { const y1 = m[i + 2], y = m[i] * y1 - m[i + 1] * m[i + 3]; m[i + 3] = y1; m[i + 2] = y; o += y; }
    return o;
  }
}

/** Slow mean-reverting random walk (about N(0,1)), advanced once per block. */
class Drift {
  constructor(rnd, tau) { this.rnd = rnd; this.k = Math.exp(-BLOCK_DT / tau); this.a = Math.sqrt(1 - this.k * this.k); this.v = rnd.g(); this.w = this.v; this.k2 = 1 - Math.exp(-BLOCK_DT / (tau * 0.35)); }
  next() { this.v = this.v * this.k + this.a * this.rnd.g(); this.w += (this.v - this.w) * this.k2; return this.w * 1.2; }
}

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Cheap odd soft clipper, exact unity slope at 0, saturates at +-1. */
const soft = (x) => x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x);
const krate = (...names) => names.map((name) => ({ name, defaultValue: 0, minValue: -1e6, maxValue: 1e6, automationRate: 'k-rate' }));
const onePole = (hz) => 1 - Math.exp(-TAU * hz / SR);
const decay = (sec) => Math.exp(-1 / (sec * SR));

/** Look-ahead limiter with a soft knee, DC block and NaN guard. Ceiling 0.9. */
registerProcessor('lp-master', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = 128; this.dl = new Float32Array(this.N); this.dr = new Float32Array(this.N); this.i = 0;
    this.env = 0; this.gain = 1; this.xl = 0; this.xr = 0; this.yl = 0; this.yr = 0; this.bad = false;
    this.rel = decay(0.16); this.att = 1 - Math.exp(-1 / (0.0006 * SR)); this.dc = 1 - TAU * 14 / SR;
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0], L = out[0], R = out[1];
    if (!inp || !inp.length) return true;
    const A = inp[0], B = inp[1] || A;
    for (let n = 0; n < L.length; n++) {
      let a = A[n], b = B[n];
      if (!(a > -100 && a < 100 && b > -100 && b < 100)) { a = b = 0; this.xl = this.xr = this.yl = this.yr = 0; if (!this.bad) { this.bad = true; this.port.postMessage('nan'); } }
      const hl = a - this.xl + this.dc * this.yl, hr = b - this.xr + this.dc * this.yr;
      this.xl = a; this.xr = b; this.yl = hl; this.yr = hr;
      const pk = Math.max(Math.abs(hl), Math.abs(hr));
      this.env = pk > this.env ? pk : this.env * this.rel + pk * (1 - this.rel);
      // unity below 0.45, then an asymptotic curve towards 0.88
      const e = this.env, t = e > 0.45 ? (0.45 + 0.43 * (1 - Math.exp(-(e - 0.45) / 0.43))) / e : 1;
      this.gain += (t - this.gain) * (t < this.gain ? this.att : 0.002);
      const j = this.i; const ol = this.dl[j] * this.gain, or = this.dr[j] * this.gain;
      this.dl[j] = hl; this.dr[j] = hr; this.i = (j + 1) % this.N;
      L[n] = clamp(ol, -0.95, 0.95); R[n] = clamp(or, -0.95, 0.95);
    }
    return true;
  }
});
