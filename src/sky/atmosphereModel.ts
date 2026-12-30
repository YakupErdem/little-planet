/**
 * Physically based atmosphere (Rayleigh, Mie, ozone, multiple scattering after Hillaire 2020),
 * integrated offline into small tables. The observer is always at the surface, which removes a
 * dimension and lets one 3D table hold the sky for *every* sun elevation. Shaders index it with the
 * sun elevation at each surface point, so day, sunset and night coexist on the planet.
 * Lengths in km. Radiance is relative to a unit solar illuminance.
 */
import { clamp, smoothstep } from '../core/noise.ts';
import { IRR_DIM, MIE_G, SKY_DIM, TRANS_DIM, uToSun } from './atmosphereModel.dims.ts';

type C3 = [number, number, number];
const RG = 6360, RT = 6460;
const RAY: C3 = [5.802e-3, 13.558e-3, 33.1e-3], MIE_S = 5.2e-3, MIE_E = 5.8e-3, OZ: C3 = [0.65e-3, 1.881e-3, 0.085e-3];
const ALBEDO: C3 = [0.1, 0.13, 0.045];

const density = (h: number): C3 => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const extinction = (h: number): C3 => {
  const [r, m, o] = density(h);
  return [RAY[0] * r + MIE_E * m + OZ[0] * o, RAY[1] * r + MIE_E * m + OZ[1] * o, RAY[2] * r + MIE_E * m + OZ[2] * o];
};
const toTop = (r: number, mu: number) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
const hitsGround = (r: number, mu: number) => mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0;

// transmittance table, (height, mu)
const TW = 256, TH = 64;
const trans = new Float32Array(TW * TH * 3);
const muMin = -0.35;
for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
  const r = RG + 0.001 + (RT - RG) * (j / (TH - 1)) ** 2, mu = muMin + (1 - muMin) * (i / (TW - 1)) ** 1.5;
  const len = toTop(r, mu), N = 48, od: C3 = [0, 0, 0];
  for (let k = 0; k < N; k++) {
    const t = ((k + 0.5) / N) * len, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG, e = extinction(Math.max(0, h));
    for (let c = 0; c < 3; c++) od[c]! += (e[c]! * len) / N;
  }
  const o = (j * TW + i) * 3;
  for (let c = 0; c < 3; c++) trans[o + c] = Math.exp(-od[c]!);
}
export function transmittance(h: number, mu: number, out: C3): C3 {
  const r = RG + Math.max(h, 0);
  const muH = -Math.sqrt(Math.max(0, 1 - (RG / r) ** 2));
  const vis = smoothstep(muH - 0.0075, muH + 0.0075, mu); // solar disc crossing the horizon
  if (vis <= 0) return (out[0] = out[1] = out[2] = 0, out);
  const x = clamp((mu - muMin) / (1 - muMin)) ** (1 / 1.5) * (TW - 1), y = Math.sqrt(clamp(h / (RT - RG))) * (TH - 1);
  const i = Math.min(TW - 2, x | 0), j = Math.min(TH - 2, y | 0), fx = x - i, fy = y - j, o = (j * TW + i) * 3;
  for (let c = 0; c < 3; c++) out[c] = vis * ((trans[o + c]! * (1 - fx) + trans[o + 3 + c]! * fx) * (1 - fy) + (trans[o + TW * 3 + c]! * (1 - fx) + trans[o + TW * 3 + 3 + c]! * fx) * fy);
  return out;
}

// multiple scattering table, (height, sun mu)
const MW = 32, MH = 24;
const ms = new Float32Array(MW * MH * 3);
{
  const t3: C3 = [0, 0, 0];
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const h = 0.01 + (RT - RG - 0.02) * (j / (MH - 1)) ** 2, r = RG + h, ms0 = -0.4 + 1.4 * (i / (MW - 1)), sn = Math.sqrt(Math.max(0, 1 - ms0 * ms0));
    const L: C3 = [0, 0, 0], F: C3 = [0, 0, 0], A = 8, B = 8;
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) {
      const mu = 1 - (2 * (a + 0.5)) / A, ph = ((b + 0.5) / B) * 2 * Math.PI, sv = Math.sqrt(1 - mu * mu);
      const g = hitsGround(r, mu), len = g ? -r * mu - Math.sqrt(r * r * (mu * mu - 1) + RG * RG) : toTop(r, mu), N = 20, dt = len / N;
      const T: C3 = [1, 1, 1], cosVS = mu * ms0 + sv * sn * Math.cos(ph);
      for (let k = 0; k < N; k++) {
        const t = (k + 0.4) * dt, rr = Math.sqrt(r * r + t * t + 2 * r * mu * t), hh = rr - RG, d = density(hh), e = extinction(hh);
        const mus = (r * ms0 + t * cosVS) / rr; transmittance(hh, mus, t3);
        for (let c = 0; c < 3; c++) {
          const sc = RAY[c]! * d[0] + MIE_S * d[1], st = Math.exp(-e[c]! * dt), k1 = (T[c]! * (1 - st)) / Math.max(e[c]!, 1e-9);
          L[c]! += (sc * t3[c]! * k1) / (4 * Math.PI) / (A * B); F[c]! += (sc * k1) / (A * B); T[c]! *= st;
        }
      }
      if (g) { transmittance(0, ms0, t3); for (let c = 0; c < 3; c++) L[c]! += (T[c]! * t3[c]! * Math.max(0, ms0) * ALBEDO[c]!) / Math.PI / (A * B); }
    }
    for (let c = 0; c < 3; c++) ms[(j * MW + i) * 3 + c] = L[c]! / (1 - F[c]!);
  }
}
function multi(h: number, mus: number, c: number) {
  const x = clamp((mus + 0.4) / 1.4) * (MW - 1), y = Math.sqrt(clamp(h / (RT - RG))) * (MH - 1), i = Math.min(MW - 2, x | 0), j = Math.min(MH - 2, y | 0), fx = x - i, fy = y - j, o = (j * MW + i) * 3 + c;
  return (ms[o]! * (1 - fx) + ms[o + 3]! * fx) * (1 - fy) + (ms[o + MW * 3]! * (1 - fx) + ms[o + MW * 3 + 3]! * fx) * fy;
}

/** Sky radiance split into (Rayleigh + multiple scattering) and phase-less single Mie. */
export function skyRadiance(viewElev: number, az: number, sunElev: number): { ray: C3; mie: C3 } {
  const r = RG + 0.002, mu = Math.sin(viewElev), sv = Math.cos(viewElev), s = Math.sin(sunElev), c0 = Math.cos(sunElev);
  const cosVS = mu * s + sv * c0 * Math.cos(az), pr = (3 / (16 * Math.PI)) * (1 + cosVS * cosVS);
  const len = toTop(r, mu), N = 40, ray: C3 = [0, 0, 0], mie: C3 = [0, 0, 0], T: C3 = [1, 1, 1], t3: C3 = [0, 0, 0];
  let prev = 0;
  for (let k = 0; k < N; k++) {
    const t1 = len * ((k + 1) / N) ** 2, dt = t1 - prev, t = prev + dt * 0.5; prev = t1;
    const rr = Math.sqrt(r * r + t * t + 2 * r * mu * t), h = Math.max(0, rr - RG), d = density(h), e = extinction(h), mus = (r * s + t * cosVS) / rr;
    transmittance(h, mus, t3);
    for (let c = 0; c < 3; c++) {
      const st = Math.exp(-e[c]! * dt), k1 = (T[c]! * (1 - st)) / Math.max(e[c]!, 1e-9);
      ray[c]! += (RAY[c]! * d[0] * pr * t3[c]! + (RAY[c]! * d[0] + MIE_S * d[1]) * multi(h, mus, c)) * k1;
      mie[c]! += MIE_S * d[1] * t3[c]! * k1;
      T[c]! *= st;
    }
  }
  return { ray, mie };
}
export const miePhase = (c: number, g = MIE_G) => ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c, 1.5));

export function bakeAtmosphere() {
  const { az: AZ, view: VW, sun: SN } = SKY_DIM;
  const skyRay = new Float16Array(AZ * VW * SN * 4), skyMie = new Float16Array(AZ * VW * SN * 4);
  for (let k = 0; k < SN; k++) for (let j = 0; j < VW; j++) for (let i = 0; i < AZ; i++) {
    const { ray, mie } = skyRadiance((j / (VW - 1)) ** 2 * (Math.PI / 2), (i / (AZ - 1)) * Math.PI, uToSun(k / (SN - 1)));
    const o = ((k * VW + j) * AZ + i) * 4;
    for (let c = 0; c < 3; c++) { skyRay[o + c] = ray[c]!; skyMie[o + c] = mie[c]!; }
    skyRay[o + 3] = skyMie[o + 3] = 1;
  }
  const tr = new Float16Array(TRANS_DIM * 4), t3: C3 = [0, 0, 0];
  for (let i = 0; i < TRANS_DIM; i++) { transmittance(0.002, Math.sin(uToSun(i / (TRANS_DIM - 1))), t3); tr.set([...t3, 1], i * 4); }

  // irradiance on a plane with normal n: sky + bounce from sunlit ground
  const { az: IA, n: IN, sun: IS } = IRR_DIM;
  const irr = new Float16Array(IA * IN * IS * 4), A = 24, B = 10;
  for (let k = 0; k < IS; k++) {
    const es = uToSun(k / (IS - 1)), sx = Math.cos(es), sy = Math.sin(es);
    const smp: { d: C3; L: C3; w: number }[] = [];
    const up: C3 = [0, 0, 0];
    for (let b = 0; b < B; b++) for (let a = 0; a < A; a++) {
      const y = (b + 0.5) / B, el = Math.asin(y), ph = ((a + 0.5) / A) * 2 * Math.PI, c = Math.cos(el), d: C3 = [c * Math.cos(ph), y, c * Math.sin(ph)];
      const { ray, mie } = skyRadiance(el, ph > Math.PI ? 2 * Math.PI - ph : ph, es), p = miePhase(d[0] * sx + y * sy);
      const L: C3 = [ray[0] + mie[0] * p, ray[1] + mie[1] * p, ray[2] + mie[2] * p], w = (2 * Math.PI) / (A * B);
      smp.push({ d, L, w }); for (let q = 0; q < 3; q++) up[q]! += L[q]! * y * w;
    }
    transmittance(0.002, sy, t3);
    const g: C3 = [0, 1, 2].map((q) => (ALBEDO[q]! * (up[q]! + t3[q]! * Math.max(0, sy))) / Math.PI) as C3;
    for (let j = 0; j < IN; j++) for (let i = 0; i < IA; i++) {
      const ny = -1 + (2 * j) / (IN - 1), ph = (i / (IA - 1)) * Math.PI, c = Math.sqrt(1 - ny * ny), nx = c * Math.cos(ph), nz = c * Math.sin(ph), E: C3 = [0, 0, 0];
      for (const s of smp) {
        const u = s.d[0] * nx + s.d[1] * ny + s.d[2] * nz, dn = s.d[0] * nx - s.d[1] * ny + s.d[2] * nz;
        for (let q = 0; q < 3; q++) E[q]! += (Math.max(0, u) * s.L[q]! + Math.max(0, dn) * g[q]!) * s.w;
      }
      irr.set([...E, 1], ((k * IN + j) * IA + i) * 4);
    }
  }
  return { skyRay, skyMie, trans: tr, irr };
}
