/** Keyframed curve through [time, value] pairs: monotone cubic, so it eases in and out of holds and never overshoots a planted foot. */
export class Track {
  private t: number[] = []; private v: number[] = []; private m: number[] = [];
  constructor(...keys: [number, number][]) {
    for (const [t, v] of keys) { this.t.push(t); this.v.push(v); } const n = keys.length, d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((this.v[i + 1]! - this.v[i]!) / (this.t[i + 1]! - this.t[i]!));
    for (let i = 0; i < n; i++) { if (i === 0 || i === n - 1) { this.m.push(0); continue; } const a = d[i - 1]!, b = d[i]!; if (a * b <= 0) { this.m.push(0); continue; } const h0 = this.t[i]! - this.t[i - 1]!, h1 = this.t[i + 1]! - this.t[i]!, w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; this.m.push((w1 + w2) / (w1 / a + w2 / b)); }
  }
  at(t: number): number {
    const T = this.t, n = T.length; if (t <= T[0]!) return this.v[0]!; if (t >= T[n - 1]!) return this.v[n - 1]!; let i = 0; while (t > T[i + 1]!) i++;
    const h = T[i + 1]! - T[i]!, s = (t - T[i]!) / h, s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * this.v[i]! + (s3 - 2 * s2 + s) * h * this.m[i]! + (3 * s2 - 2 * s3) * this.v[i + 1]! + (s3 - s2) * h * this.m[i + 1]!;
  }
}
