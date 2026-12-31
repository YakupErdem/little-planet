/** Rain on small things: beads that cling and drops that run, in the space of the thing they sit on. */
import { TSL, type N } from './tsl.ts';
import { hash31 } from './shaderLib.ts';
import { openSky } from '../weather/wetness.ts';
const { Fn, If, abs, dot, floor, fract, length, max, mix, normalGeometry, positionWorld, select, smoothstep, step, vec2, vec3, vec4 } = TSL;
/** xy slope, z cover of the drops on a plane. Loose drops follow the flow with a tail; the small ones cling. */
const drops = (q: N, f: N, g: N, amount: N, sharp: N): N => {
  const cling = (size: number, seed: number, k: N) => { const u = q.div(size), c = floor(u), h = hash31(vec3(c, seed)), r = h.z.mul(0.22).add(0.12), d = fract(u).sub(h.xy.mul(0.5).add(0.25)).div(r), l = length(d), on = smoothstep(1, 0.82, l).mul(step(fract(h.x.mul(7.1).add(h.y.mul(3.7))), k)); return vec3(d.mul(on), on); };
  const slide = (size: number, seed: number, speed: number, k: N) => { const u = q.sub(f.mul(speed)).div(size), c = floor(u), h = hash31(vec3(c, seed)), r = h.z.mul(0.13).add(0.1), p = fract(u).sub(h.xy.mul(0.36).add(0.32)), gl = length(g).max(1e-3), e = g.div(gl), along = dot(p, e), across = dot(p, vec2(e.y.negate(), e.x)), tail = smoothstep(0.1, 0.6, gl).mul(2.2), d = vec2(across.div(r), along.div(r.mul(select(along.lessThan(0), tail.add(1), 1)))), l = length(d), on = smoothstep(1, 0.84, l).mul(step(fract(h.x.mul(5.3).add(h.y.mul(9.1))), k)), s = vec2(d.x.mul(e.y.negate()).add(d.y.mul(e.x)), d.x.mul(e.x).add(d.y.mul(e.y))); return vec3(s.mul(on), on); };
  const a = cling(2.6, 1.3, amount.mul(0.62)).toVar(), b = slide(7.5, 5.1, 1, amount.mul(0.62)).toVar(), c = slide(13, 9.7, 1.7, amount.mul(0.5)).toVar(); const near = (size: number, v: N) => v.mul(smoothstep(size * 0.3, size * 0.08, sharp)); a.assign(near(4.6, a)); b.assign(near(7.5, b)); c.assign(near(13, c)); return mix(mix(a, b, b.z), c, c.z);
};
/** Slope of the water in the space of the object (xyz) and its cover (w). mm: position in millimetres, px: footprint of a pixel, down/flow: gravity and how far loose water has slid. */
export const waterFilm = (amount: N, mm: N, px: N, down: N, flow: N): N => Fn(() => {
  const out = vec4(0).toVar(); If(amount.greaterThan(0.01), () => {
    const n = normalGeometry, a = abs(n), k = amount.mul(smoothstep(-0.75, 0.25, dot(n, down).negate())).mul(openSky(positionWorld).mul(0.4).add(0.6)).toVar(), s = px, f = flow, g = down;
    If(a.y.greaterThan(max(a.x, a.z)), () => { const d = drops(mm.xz, f.xz, g.xz, k, s); out.assign(vec4(d.x, 0, d.y, d.z)); }).ElseIf(a.x.greaterThan(a.z), () => { const d = drops(mm.zy, f.zy, g.zy, k, s); out.assign(vec4(0, d.y, d.x, d.z)); }).Else(() => { const d = drops(mm.xy, f.xy, g.xy, k, s); out.assign(vec4(d.x, d.y, 0, d.z)); });
  }); return out;
})();
