const SR = sampleRate, TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, decay = (sec) => Math.exp(-1 / (sec * SR));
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
