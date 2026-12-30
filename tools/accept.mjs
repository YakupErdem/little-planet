/** What the brief asks of walking, weather and the machine together, measured frame by frame.   node tools/accept.mjs */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] }), page = await b.newPage({ viewport: { width: 480, height: 270 } }), errs = new Set(); let bad = 0;
page.on('console', (m) => { if (m.type() === 'error') errs.add(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.add(String(e.stack ?? e).slice(0, 500)));
const ok = (n, c, d = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, typeof d === 'string' ? d : JSON.stringify(d)); };
await page.goto('http://localhost:5188/?test&q=low'); await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await page.evaluate(() => { const a = window.__app; a.debug.freeze(true); a.dynamicResolution = false; a.attract = false;
  window.go = async (n, each) => { for (let i = 0; i < n; i++) { await a.debug.step(1); each?.(i); } }; window.W = a.world.walker; window.P = a.physics; });
const run = (f, x) => page.evaluate(f, x);

// third person: climbing on must not swing the view
let r = await run(async () => { const a = window.__app; a.debug.teleport(17, -40, 74); a.rig.set({ mode: 'third', oyaw: 0, opitch: 14, dist: 3.5 }); await go(30); a.mount(); await go(170); a.walkScript = {}; const off = W.mode; a.rig.set({ mode: 'third', oyaw: 110 }); await go(40);
  const at = a.camera.position.clone(), dir = () => a.camera.position.clone().sub(P.pos).normalize(); a.mount(); await go(20); let last = null, worst = 0; const first = dir(); await go(260, () => { const d = dir(); if (last && W.mode === 'seat') worst = Math.max(worst, d.angleTo(last) * 57.3 * 60); last = d; }); return { off, mode: W.mode, worst: +worst.toFixed(1), drift: +(dir().angleTo(first) * 57.3).toFixed(1) }; });
ok('third person: no swing after climbing on (deg/s)', r.off === 'walk' && r.mode === 'seat' && r.worst < 40, r);

// hemmed in: one side, then both
r = await run(async () => { const a = window.__app, out = {}; const wall = (s) => { const c = P.pos.clone().addScaledVector(P.right, 0.85 * s), f = P.fwd; return { a: c.clone().addScaledVector(f, -1).normalize().toArray(), b: c.clone().addScaledVector(f, 1).normalize().toArray(), r: 0.1 }; };
  a.rig.set({ mode: 'first' }); a.debug.teleport(17, -40, 74); await go(30); const L = wall(-1), Rr = wall(1); W.colliders.push(L); a.mount(); await go(170); out.leftShut = W.pos.clone().sub(P.pos).dot(P.right) > 0.3 ? 'right' : 'left'; out.mode = W.mode; a.mount(); await go(200); out.back = W.mode;
  W.colliders.push(Rr); out.both = a.mount(); await go(30); out.still = W.mode; for (const c of [L, Rr]) W.colliders.splice(W.colliders.indexOf(c), 1); return out; });
ok('left side shut: gets off to the right, and on again', r.leftShut === 'right' && r.mode === 'walk' && r.back === 'seat', r); ok('both sides shut: stays seated', r.both === 'blocked' && r.still === 'seat', r.both);

// walking hard into things: fences, house, trees, rocks
r = await run(async () => { const a = window.__app; a.debug.teleport(17, -40, 74); await go(20); a.mount(); await go(170); const R = 22, out = { n: 0, worst: 9, who: null }, cs = W.colliders, step = Math.max(1, Math.floor(cs.length / 36)); out.total = cs.length;
  for (let i = 0; i < cs.length; i += step) { const c = cs[i], m = W.pos.clone().set(c.a[0] + c.b[0], c.a[1] + c.b[1], c.a[2] + c.b[2]).normalize(), up = m.clone(), side = W.pos.clone().set(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]); if (side.length() < 1e-4) side.set(up.y, up.z, up.x); side.cross(up).normalize();
    W.pos.copy(m.clone().multiplyScalar(R).addScaledVector(side, c.r + 1.1)).setLength(R + 0.05); W.vel.set(0, 0, 0); if (cs.some((q) => W.gap(q, ...W.pos.clone().normalize().toArray()) < 0.24)) continue; W.up.copy(W.pos).normalize(); W.lookYaw = W.angleOf(side.clone().negate()); a.walkScript = { z: 1, run: true }; out.n++;
    await go(75, () => { const u = W.pos.clone().normalize().toArray(); for (const q of cs) { const g = W.gap(q, ...u); if (g < out.worst) { out.worst = g; out.who = cs.indexOf(q); } } }); }
  a.walkScript = {}; return out; });
ok('walks into nothing solid', r.n > 10 && r.worst > 0.1, r);

// other cameras and the menu on foot
r = await run(async () => { const a = window.__app, out = {}; await go(10); for (const m of ['orbit', 'third', 'first']) { a.rig.set({ mode: m }); await go(20); out[m] = +a.camera.position.distanceTo(W.pos).toFixed(2); } const p = W.pos.clone(); a.rig.togglePhoto(); await go(40); out.photo = a.rig.photo; a.rig.togglePhoto(); await go(10); out.stay = +W.pos.distanceTo(p).toFixed(3); out.eye = +a.camera.position.distanceTo(W.pos).toFixed(2); return out; });
ok('orbit, third, first, photo on foot', r.orbit > 1.5 && r.third > 1.5 && r.first < 1.9 && r.photo && r.stay < 0.02 && r.eye < 1.9, r);

// cut grass stays cut through storm, sun changes and a walk
r = await run(async () => { const a = window.__app, st = P.state; W.pos.copy(P.pos).addScaledVector(P.right, -0.86).addScaledVector(P.fwd, 0.09).setLength(22); await go(20); const on = a.mount(); await go(200); a.debug.teleport(30, 60, 20); a.script = { throttle: 0.7 }; st.bladesOn = true; await go(300); st.bladesOn = false; a.script = { brake: true }; await go(60); const sum = () => a.cut.coarse.reduce((x, y) => x + y, 0), one = sum(), area = a.cut.mownArea;
  a.script = {}; a.mount(); await go(180); a.debug.weather('storm', 1); a.debug.sun('sunset'); await go(120); a.walkScript = { z: 1, run: true }; await go(600); a.walkScript = {}; a.debug.weather('after', 1); await go(120); return { on, cells: one, later: sum(), area: +area.toFixed(1), area2: +a.cut.mownArea.toFixed(1) }; });
ok('mown grass stays mown', r.cells > 20 && r.later === r.cells && r.area2 === r.area, r);

// weather travels, never jumps; water builds up and goes slowly
r = await run(async () => { const a = window.__app, w = a.weather, k = ['clouds', 'rain', 'wind', 'fog', 'storm'], big = {}; a.debug.weather('sunny', 0); await go(5); let last = { ...w.now }; const see = () => { for (const n of k) big[n] = Math.max(big[n] ?? 0, Math.abs(w.now[n] - last[n])); last = { ...w.now }; };
  for (const p of ['storm', 'after', 'heavyRain', 'mist']) { w.set(p, 12); await go(240, see); } return big; });
ok('no weather value jumps between frames', Object.values(r).every((x) => x < 0.02), r);
for (const e of errs) console.log('CONSOLE', e); if (errs.size) bad++; console.log(bad ? `${bad} FAILED` : 'all passed'); await b.close(); process.exit(bad ? 1 : 0);
