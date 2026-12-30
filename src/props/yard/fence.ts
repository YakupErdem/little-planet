/** Split-rail fence: hand-riven posts and rails lashed with wire, silvered, lichened and starting to fall over. */
import * as THREE from 'three/webgpu';
import type { Asset, WorldCollider } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import type { V3 } from '../../core/sphere.ts';
import { smoothstep } from '../../core/noise.ts';
import type { Geo, P3, P4 } from '../../geo/builders.ts';
import { dress, lerp, mesh, pipe, span, split } from './kit.ts';
import { localGround, planetGround, type Ground } from './ground.ts';
import { steel, woodGrey } from './materials.ts';

/** World-space fence along unit directions. `ground` can replace the planet sampler (the viewer uses a local one). */
export function createFence(path: V3[], seed: number, ground: Ground = planetGround(path)): THREE.Object3D & { colliders: WorldCollider[] } {
  const rng = new Rng(seed * 7919 + 13), wood: Geo[] = [], wire: Geo[] = [], colliders: WorldCollider[] = [], v = (p: THREE.Vector3): P3 => [p.x, p.y, p.z];
  interface Post { s: number; base: THREE.Vector3; dir: THREE.Vector3; side: THREE.Vector3; along: THREE.Vector3; h: number; w: number; top: THREE.Vector3 }
  const posts: Post[] = []; let s = 0; const L = ground.length;
  while (s < L - 0.6) { posts.push({ s } as Post); s += rng.range(1.5, 1.9); } posts.push({ s: L } as Post);
  if (posts.length > 2 && posts[posts.length - 1]!.s - posts[posts.length - 2]!.s < 1.15) posts.splice(posts.length - 2, 1);
  posts.forEach((p, i) => {
    const g = ground.at(p.s, rng.range(-0.05, 0.05)), lean = rng.next() < 0.22 ? 0.17 : 0.065;
    p.w = rng.range(0.1, 0.145); p.h = rng.range(0.98, 1.2) + (rng.next() < 0.2 ? 0.1 : 0); p.side = g.side; p.along = g.t;
    p.dir = g.up.clone().addScaledVector(g.side, rng.range(-lean, lean)).addScaledVector(g.t, rng.range(-lean, lean) * 0.8).normalize();
    p.base = g.p.clone().addScaledVector(p.dir, -0.16); p.top = p.base.clone().addScaledVector(p.dir, p.h + 0.16);
    // rot at the soil line: darker, a little waisted
    wood.push(span(split(p.h + 0.16, p.w, p.w * rng.range(0.78, 1), seed * 3.1 + i * 1.37 + 0.2, { segs: 7, dirt: (y) => smoothstep(0.62, 0.17, y) ** 1.4, ragged: rng.range(0.01, 0.035), taper: rng.range(0.02, 0.22), wild: 1.3 }), v(p.base), v(p.top), rng.next() * 6));
    const c = g.p.clone().addScaledVector(g.up, 0); p.base.copy(c); if (i) colliders.push({ a: v(posts[i - 1]!.base) as V3, b: v(c) as V3, r: 0.12 });
  });
  const on = (p: Post, h: number, off: number) => p.base.clone().addScaledVector(p.dir, h).addScaledVector(p.side, off);
  const bays = posts.length - 1, broken = bays > 2 ? 1 + Math.floor(rng.next() * (bays - 2)) : Math.max(0, bays - 1), fallen = bays > 4 ? (broken + 2 + Math.floor(rng.next() * (bays - 3))) % bays : -1;
  const levels = [0.36, 0.66, 0.93], face = rng.sign();
  const tie = (p: Post, at: THREE.Vector3, off: number, rh: number) => {
    // two turns round post and rail, ends twisted
    const c = at.clone().addScaledVector(p.side, -off * 0.5), hw = p.w * 0.56, hd = Math.abs(off) * 0.5 + p.w * 0.36 + 0.012, tw = rng.range(-0.3, 0.3);
    for (const x of [-1, 1]) { const pts: P3[] = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), sx = Math.sign(ca) * Math.abs(ca) ** 0.55, sz = Math.sign(sa) * Math.abs(sa) ** 0.55; pts.push(v(c.clone().addScaledVector(p.along, sx * hw).addScaledVector(p.side, sz * hd).addScaledVector(p.dir, x * sx * rh * 0.42 * (sz * off > 0 ? 1 : -0.4) + tw * 0.03))); } wire.push(pipe(pts, 0.0017, { closed: true, radial: 3, segs: 11 })); }
    const e = c.clone().addScaledVector(p.along, hw).addScaledVector(p.side, hd * Math.sign(-off) * 0.7); wire.push(pipe([v(e), v(e.clone().addScaledVector(p.along, 0.022).addScaledVector(p.dir, -0.012)), v(e.clone().addScaledVector(p.along, 0.03).addScaledVector(p.dir, -0.035))], 0.0024, { radial: 3, segs: 3 }));
  };
  for (let b = 0; b < bays; b++) {
    const A = posts[b]!, B = posts[b + 1]!, three = rng.next() < 0.62;
    levels.forEach((lv, l) => {
      if (l === 1 && !three) return;
      const w = rng.range(0.082, 0.122), d = rng.range(0.052, 0.078), sd = seed * 2.3 + b * 1.77 + l * 0.61, over = rng.range(0.09, 0.2), over2 = rng.range(0.09, 0.2), alt = b % 2 ? 0.045 : -0.035;
      const h0 = Math.min(A.h - 0.07, lv + alt + rng.range(-0.03, 0.03)), h1 = Math.min(B.h - 0.07, lv + alt + rng.range(-0.03, 0.03)), oA = face * (A.w * 0.42 + d * 0.42), oB = face * (B.w * 0.42 + d * 0.42);
      let a = on(A, h0, oA), z = on(B, h1, oB); const dir = z.clone().sub(a).normalize(), len = z.distanceTo(a), seg = Math.max(7, Math.round(len / 0.19));
      const rail = (p: THREE.Vector3, q: THREE.Vector3, bow: number, sdd: number, rag = 0.02, splinter = false) => {
        // bow must sag toward the ground: build along +Y with bend on +X, then roll so +X points down
        const D = q.clone().sub(p), n = D.length(), g = split(n, w, d, sdd, { bow, segs: seg, ragged: rag, splinter, wild: 1.8, taper: rng.range(-0.18, 0.26), twist: rng.range(-0.5, 0.5) });
        D.normalize(); const up = A.dir.clone().addScaledVector(D, -A.dir.dot(D)).normalize(), m = new THREE.Matrix4().makeBasis(up.clone().negate(), D, up.clone().negate().cross(D)).setPosition(p); wood.push(g.applyMatrix4(m));
      };
      if (b === broken && l === 2) { // snapped: stub still wired at one end, the rest fallen into the grass
        const mid = a.clone().addScaledVector(dir, len * 0.36).addScaledVector(A.dir, -0.09), g = ground.at(lerp(A.s, B.s, 0.42), face * 0.16), e = ground.at(B.s - 0.12, face * 0.3);
        rail(a.clone().addScaledVector(dir, -over), mid, 0.004, sd, 0.07, true); rail(g.p.clone().addScaledVector(g.up, 0.045), e.p.clone().addScaledVector(e.up, 0.035), 0, sd + 0.4, 0.07, true); tie(A, on(A, h0, oA), oA, w); return;
      }
      if (b === fallen && l === 2) { // one tie let go: far end on the ground
        const e = ground.at(B.s - 0.22, face * 0.2); rail(a.clone().addScaledVector(dir, -over), e.p.clone().addScaledVector(e.up, 0.05), 0.02, sd); tie(A, on(A, h0, oA), oA, w); return;
      }
      rail(a.clone().addScaledVector(dir, -over), z.clone().addScaledVector(dir, over2), rng.range(0.008, 0.04), sd);
      if (rng.next() < 0.92) tie(A, on(A, h0, oA), oA, w); tie(B, on(B, h1, oB), oB, w);
    });
  }
  const root = new THREE.Group(); root.name = 'fence';
  root.add(mesh(wood.map((g) => dressKeep(g)), woodGrey()), mesh(wire.map((g) => dress(g, [0.7, 0.68, 0.66], [0, 0.15, 0.4, 0] as P4)), steel(), false));
  return Object.assign(root, { colliders });
}
/** Wood parts keep the aux made by the timber builder. */
const dressKeep = (g: Geo) => g;
/** Short run in local space for the viewer. */
export const createFenceSample = (): Asset => ({ object: createFence([], 5, localGround(6.6)) });
