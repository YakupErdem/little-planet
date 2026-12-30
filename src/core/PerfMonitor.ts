/** Frame statistics and the dynamic-resolution controller. GPU time needs ?perf: span from the first to the last pass of a frame. */
import * as THREE from 'three/webgpu';
import type { Quality } from './quality.ts';
export class PerfMonitor {
  cpu = 0; gpu = 0; fps = 60; frameMs = 16.7; draws = 0; tris = 0; private t0 = 0; private hist = new Float32Array(90); private n = 0; private cool = 0; private pending = false; private timer: THREE.GPUTimer | null = null; private timing = false; private readonly wanted = new URLSearchParams(location.search).has('perf');
  begin(r: THREE.WebGPURenderer) {
    this.t0 = performance.now();
    if (this.wanted && !this.pending) { this.timer ??= new THREE.GPUTimer(r); this.timer.begin(); this.timing = true; }
  }
  end(r: THREE.WebGPURenderer, dt: number) {
    this.cpu += (performance.now() - this.t0 - this.cpu) * 0.08; const ms = dt * 1000; this.frameMs += (ms - this.frameMs) * 0.06; this.fps = 1000 / this.frameMs; this.hist[this.n++ % 90] = ms; this.draws = r.info.render.drawCalls; this.tris = r.info.render.triangles;
    if (this.timing) {
      this.timing = false; this.pending = true;
      void this.timer!.end().then((v) => { const g = v?.delta ?? 0; if (g > 0) this.gpu += (g - this.gpu) * (this.gpu ? 0.1 : 1); }).catch(() => {}).finally(() => { this.pending = false; });
    }
  }
  /** Median frame time decides; returns a new scale at most every 1.2 s. */
  suggestScale(cur: number, q: Quality): number | null {
    if (++this.cool < 72 || this.n < 90) return null; this.cool = 0;
    const med = Float32Array.from(this.hist).sort()[45]!; let s = cur;
    if (med > 18.2) s = Math.max(q.minScale, cur - (med > 25 ? 0.08 : 0.04)); else if (med < 15.2 && cur < q.scale) s = Math.min(q.scale, cur + 0.03);
    return Math.abs(s - cur) > 0.005 ? s : null;
  }
}
