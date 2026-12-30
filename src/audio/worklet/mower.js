/*
 * The machine. Physical events (valve openings, combustion, blade passes, grass stalks, stones) happen at their
 * true times on the crank / rotor / ground and excite resonators; nothing is looped.
 * Outputs: 0 exhaust, 1 engine body + intake + sheet metal, 2 deck (blades, belt, cutting), 3 running gear (stereo).
 */
const OFF = 0, CRANK = 1, RUN = 2, STOP = 3;
/** Crank angles (deg, 720 cycle, 0 = TDC gas exchange): exhaust valve seats, intake valve seats, combustion, exhaust opens. */
const EV_ANGLE = [12, 228, 366, 506];

registerProcessor('lp-mower', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return krate('rpm', 'throttle', 'load', 'blade', 'cut', 'speed', 'gravel', 'soil', 'ride'); }
  constructor(o) {
    super();
    const R = this.R = new Rand(o.processorOptions.seed);
    // --- engine state
    this.rest = 9; this.mode = OFF; this.modeT = 0; this.crankFor = 1; this.rpm = 0; this.theta = 300; this.ev = 2; this.amp = 0; this.flare = 0;
    this.hunt = new Svf(1.35, 5); // tick()ed once per block; set() below compensates the rate
    { const g = Math.tan(Math.PI * 1.35 * BLOCK_DT); this.hunt.k = 0.2; this.hunt.a1 = 1 / (1 + g * (g + 0.2)); this.hunt.a2 = g * this.hunt.a1; this.hunt.a3 = g * this.hunt.a2; }
    this.wander = new Drift(R, 2.5); this.thrS = 0; this.lift = 0; this.pop = 0; this.popLp = 0; this.lastMiss = false;
    // --- exhaust: header + muffler can waveguide, then chamber formants
    this.e1 = 0; this.e2 = 0; this.pipe = new Float32Array(1024); this.pi = 0; this.pipeLp = 0; this.can = new Float32Array(1024); this.canLp = 0;
    this.xF = [new Svf(105, 1.1), new Svf(172, 1.6), new Svf(305, 1.5), new Svf(690, 1.2), new Svf(1650, 0.9)];
    this.xHp = new Svf(38, 0.7); this.jet = new Svf(1500, 0.6);
    // --- intake, cooling fan, starter
    this.inA = new Svf(310, 2.4); this.inB = new Svf(1050, 1.4); this.inS = 0;
    this.fan = new Svf(900, 0.8); this.fanHi = new Svf(2600, 0.7); this.fanPh = 0; this.stPh = 0; this.stPh2 = 0; this.stEnv = 0; this.stBp = new Svf(1300, 1.2);
    // --- iron and sheet metal
    this.block = new Modes([146, 243, 418, 707, 1130, 1745], [0.014, 0.012, 0.009, 0.007, 0.005, 0.004], [0.17, 0.42, 0.75, 0.85, 0.75, 0.6]);
    this.valve = new Modes([1960, 2710, 3640, 5120, 6850], [0.0017, 0.0014, 0.0011, 0.0009, 0.0007], [0.7, 1, 0.8, 0.55, 0.3]);
    const sf = [], sd = [], sg = []; for (let i = 0; i < 12; i++) { const f = 290 * Math.pow(1.29, i) * R.range(0.95, 1.05); sf.push(f); sd.push((f < 900 ? 0.021 : 0.013) * R.range(0.6, 1.3) * Math.pow(900 / Math.max(900, f), 0.5)); sg.push(0.72 * R.range(0.5, 1.1) * Math.pow(f / 700, f < 700 ? 0.6 : -0.35)); }
    this.sheet = new Modes(sf, sd, sg); this.clackE = 0; this.clack = new Svf(2100, 0.7);
    this.pendT = new Int32Array(40).fill(-1); this.pendA = new Float32Array(40);
    this.thump = new Modes([58, 91, 137], [0.05, 0.04, 0.03], [1, 0.8, 0.5]);
    // --- deck
    this.p1 = 0; this.p2 = 0.37; this.slip = new Drift(R, 0.8); this.whoosh = new Svf(700, 0.7); this.whooshHi = new Svf(2400, 0.6); this.toneHp = new Svf(70, 0.8); this.toneLp = new Svf(520, 0.7);
    this.beltPh = 0; this.beltE = 0; this.beltF = new Svf(420, 1.1); this.bearPh = 0; this.bladePrev = 0; this.squeal = 0; this.sqPh = 0; this.sqLp = new Svf(2400, 0.8);
    this.gE = new Float64Array(12); this.gD = new Float64Array(12); this.gF = []; for (let i = 0; i < 12; i++) this.gF.push(new Svf(1500, 1)); this.gi = 0;
    this.deckM = new Modes([173, 312, 541, 983, 1660], [0.026, 0.02, 0.014, 0.009, 0.006], [0.9, 1, 0.8, 0.5, 0.3]);
    this.dis = new Svf(3100, 0.55); this.disEnv = 0; this.clump = new Drift(R, 0.12); this.thick = new Drift(R, 0.7);
    // --- running gear
    this.gr1 = new Svf(620, 0.6); this.gr2 = new Svf(640, 0.6); this.br1 = new Svf(3300, 0.6); this.br2 = new Svf(3500, 0.6); this.so1 = new Svf(120, 0.8);
    this.roll1 = new Drift(R, 0.09); this.roll2 = new Drift(R, 0.09);
    this.stE = new Float64Array(14); this.stD = new Float64Array(14); this.stP = new Float64Array(14); this.stF = []; for (let i = 0; i < 14; i++) this.stF.push(new Svf(2600, 3)); this.si = 0;
    this.sqkT = -1; this.sqkDur = 1; this.sqkF = 700; this.sqkPh = 0; this.sqkA = 0; this.sqkSh = 0; this.sq1 = new Svf(1480, 5); this.sq2 = new Svf(2740, 5); this.sqkHold = 0;
    this.whPh = 0; this.ridePrev = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.t === 'ign') {
        if (m.on && this.mode !== RUN && this.mode !== CRANK) {
          if (m.instant) { this.mode = RUN; this.rpm = 1200; } else { this.mode = CRANK; this.crankFor = this.R.range(0.75, 1.45); this.stEnv = 0; this.valve.strike(0.35, this.R, 0.6); this.block.strike(0.3, this.R, 0.5); }
          this.modeT = 0; this.rest = 0;
        } else if (!m.on && this.mode !== OFF) { this.mode = STOP; this.modeT = 0; }
      } else if (m.t === 'bump') this.bump(m.s);
    };
  }
  later(sec, a) { for (let i = 0; i < 40; i++) if (this.pendT[i] < 0) { this.pendT[i] = 128 + ((sec * SR) | 0); this.pendA[i] = a; return; } }
  bump(s) {
    const R = this.R; this.rest = 0; s = clamp(s, 0, 2);
    this.thump.strike(1.5 * s, R, 0.35); this.sheet.strike(0.10 * s, R, 0.8);
    // loose hood, footrests and grille chatter until the bounce has died away
    const n = 5 + (12 * s) | 0; for (let i = 0; i < n; i++) { const t = R.e() * 0.075; this.later(t, 0.16 * s * R.u() * Math.exp(-t * 7)); }
    if (R.u() < 0.35 + 0.5 * s) this.squeak(R.range(0.35, 0.8) * Math.min(1, s + 0.25), R.range(0.03, 0.12));
  }
  squeak(a, delay) { if (this.sqkT >= 0 || this.sqkHold > 0) return; const R = this.R; this.sqkT = -delay; this.sqkDur = R.range(0.07, 0.24); this.sqkF = R.range(430, 760); this.sqkA = a; this.sqkSh = R.n(); this.sqkHold = this.sqkDur + delay + R.e() * 0.7; }
  grain(cut) {
    const R = this.R, i = this.gi = (this.gi + 1) % 12, wet = R.u() < 0.28;
    const a = Math.exp(R.g() * 0.55) * (wet ? 1.0 : 0.8);
    this.gE[i] = a; this.gD[i] = decay(wet ? R.range(0.006, 0.016) : R.range(0.0015, 0.006));
    this.gF[i].set(wet ? R.range(330, 900) : 900 * Math.pow(5.2, R.u()), wet ? R.range(1.2, 3) : R.range(0.8, 2));
    if (R.u() < 0.3) this.deckM.strike(0.22 * a * (0.4 + cut), R, 0.8); // clipping slaps the underside of the deck
  }
  stone(a, soil) {
    const R = this.R, i = this.si = (this.si + 1) % 14;
    this.stE[i] = a * Math.exp(R.g() * 0.6); this.stD[i] = decay(R.range(0.0012, soil ? 0.01 : 0.0055)); this.stP[i] = R.u();
    this.stF[i].set(soil ? R.range(220, 900) : 1100 * Math.pow(4.6, R.u()), R.range(1.2, 4.5));
  }
  /** One combustion cycle is decided when the inlet closes: how good the charge is, whether it lights at all. */
  charge(demand, rpm) {
    const R = this.R, idle = 1 - sstep(1300, 2200, rpm);
    let a = (0.34 + 0.66 * demand) * (1 + R.g() * (0.11 + 0.09 * idle));
    if (this.lastMiss) a *= 1.25; // a missed cycle leaves a rich charge behind
    const miss = R.u() < 0.004 + 0.035 * idle * (1 - demand);
    this.lastMiss = miss; if (miss) a *= 0.12;
    this.amp = Math.max(0.05, a);
  }
  process(_, outputs, P) {
    const R = this.R, X = outputs[0][0], M = outputs[1][0], D = outputs[2][0], GL = outputs[3][0], GR = outputs[3][1];
    if (!GR) return true;
    const throttle = clamp(P.throttle[0], 0, 1), load = clamp(P.load[0], 0, 1), blade = clamp(P.blade[0], 0, 1.2), cut = clamp(P.cut[0], 0, 1);
    const spd = Math.abs(P.speed[0]), gravel = clamp(P.gravel[0], 0, 1), soil = clamp(P.soil[0], 0, 1), ride = P.ride[0], dt = BLOCK_DT;
    // parked and rung out: nothing to compute
    if (this.mode !== OFF || blade > 0.004 || spd > 0.008) this.rest = 0; else if ((this.rest += BLOCK_DT) > 1.5) return true;
    // ---- crank speed ---------------------------------------------------------------------
    this.modeT += dt; this.hunt.tick(R.g() * 20); const wander = this.wander.next();
    const cmd = clamp(P.rpm[0] > 700 ? P.rpm[0] : 1200, 1050, 3600);
    let firing = 0, starter = 0, tgt = 0;
    const comp = this.theta > 200 && this.theta < 360 ? Math.sin((this.theta - 200) / 160 * Math.PI) : 0; // compression drag
    if (this.mode === CRANK) {
      starter = 1; tgt = 330 * (1 - 0.62 * comp) + (this.theta > 366 && this.theta < 470 ? 120 : 0);
      this.rpm += (tgt - this.rpm) * (1 - Math.exp(-dt / 0.028));
      firing = this.modeT > this.crankFor * 0.6 ? 0.35 : 0;
      if (this.modeT > this.crankFor && this.theta > 370 && this.theta < 500) { this.mode = RUN; this.modeT = 0; this.flare = 1; this.amp = 1.3; }
    } else if (this.mode === RUN) {
      firing = 1; this.flare *= Math.exp(-dt / 0.75);
      // governor: hunts slowly, more so under a heavy uneven load
      const hunting = this.hunt.bp * (0.010 + 0.030 * load) + wander * (0.004 + 0.011 * (1 - sstep(1300, 2200, this.rpm))) + (this.flare * (this.modeT < 0.35 ? 0.1 : 0.55));
      tgt = cmd * (1 + clamp(hunting, -0.12, 0.6)) * (1 - 0.05 * load * cut);
      this.rpm += (tgt - this.rpm) * (1 - Math.exp(-dt / (tgt > this.rpm ? 0.16 : 0.24)));
    } else if (this.mode === STOP) {
      this.rpm -= dt * (this.rpm * 0.95 + 330) * (1 + 1.6 * comp * (this.rpm < 700 ? 1 : 0.2));
      if (this.rpm < 95) { this.rpm = 0; this.mode = OFF; this.block.strike(0.35, R, 0.4); this.sheet.strike(0.05, R, 0.8); this.thump.strike(0.5, R, 0.2); }
    }
    const rpm = this.rpm, run = rpm > 1 ? 1 : 0, rel = rpm / 3300, dTheta = rpm * 6 / SR;
    this.stEnv += ((starter ? 1 : 0) - this.stEnv) * (starter ? 0.25 : 0.05);
    // throttle lift at speed: unburnt charge lights off in the muffler for the next second
    this.thrS += (throttle - this.thrS) * (1 - Math.exp(-dt / 0.12));
    if (this.thrS - throttle > 0.28 && rpm > 1900) this.lift = 1; this.lift *= Math.exp(-dt / 0.45);
    const demand = clamp(0.12 + 0.75 * load + 0.3 * throttle * (0.4 + 0.6 * Math.min(1, spd / 2)) + this.flare * 0.5 + 0.15 * rel, 0, 1) * (1 - 0.5 * this.lift);
    // ---- block-rate coefficients ---------------------------------------------------------
    const kE1 = decay(0.0034 - 0.0014 * rel), kAtt = onePole(620 + 700 * demand), kPop = decay(0.018), kPL = onePole(1500 + 1100 * demand), kCan = onePole(900);
    const Lp = SR / (2 * (196 + 14 * rel)), Lc = SR / (2 * 118); // header+can and tail resonances (hot gas)
    this.fan.set(480 + 900 * rel, 0.75); const fanA = run * 0.24 * Math.pow(rel, 2.1), fanTone = 0.012 * Math.pow(rel, 1.6), dFan = rpm / 60 * 19 / SR;
    const exG = 0.95 * (0.42 + 0.58 * rel), jetA = 0.8 + 1.5 * demand;
    const bodyG = 0.55 + 0.4 * Math.min(1, rel) + 0.3 * this.stEnv;
    const rattle = run * (0.055 + 0.17 * Math.exp(-Math.pow((rpm - 1290) / 270, 2)) + 0.07 * Math.exp(-Math.pow((rpm - 2450) / 200, 2)) + 0.05 * load);
    const slip = this.slip.next(), bHz = blade * (16 + 33 * clamp(rel, 0.3, 1.05)) * (1 + 0.002 * slip), b2 = blade * blade; // spindle rev/s
    const dP1 = bHz * 2 / SR, dP2 = bHz * 2 * (1 + 0.0011 * slip) / SR, blHi = b2 * blade; this.whoosh.set(260 + 620 * blade, 0.65); this.whooshHi.set(1300 + 1500 * blade, 0.6);
    const dBelt = bHz * 0.29 / SR, beltK = decay(0.011);
    const dB = (blade - this.bladePrev) / dt; this.bladePrev = blade; this.squeal += ((dB > 0.25 && blade > 0.05 && blade < 0.8 ? 1 : 0) - this.squeal) * 0.02;
    const clump = Math.max(0.4, 1 + 0.42 * this.clump.next()), thick = Math.max(0.5, 1 + 0.22 * this.thick.next());
    const cutN = cut * Math.min(1, blade * 1.2) * thick, pGrain = cutN * (70 + 210 * Math.min(1, spd / 2)) * clump / SR, kDis = onePole(9);
    const mv = Math.min(1, spd / 2.6), mvA = Math.pow(mv, 1.25), grass = clamp(1 - gravel - 0.75 * soil, 0, 1);
    const r1 = Math.max(0, 1 + 0.5 * this.roll1.next()), r2 = Math.max(0, 1 + 0.5 * this.roll2.next());
    const aGrass = (0.18 * grass + 0.05) * mvA, aBrush = 0.060 * grass * mv, aSoil = 0.5 * soil * mvA + 0.3 * gravel * mvA + 0.12 * grass * mvA;
    const pStone = (gravel * 420 * mv + soil * 45 * mv + grass * 5 * mv) / SR; this.gr1.set(330 + 380 * mv, 0.6); this.gr2.set(350 + 370 * mv, 0.6);
    this.sqkHold -= dt; const dRide = Math.abs(ride - this.ridePrev); this.ridePrev = ride;
    if (dRide > 0.0008 && R.u() < dRide * 6) this.squeak(R.range(0.2, 0.6), 0);
    const dWh = spd * 128 / SR, whA = 0.008 * mv;
    let due = false; for (let i = 0; i < 40; i++) if (this.pendT[i] >= 128) this.pendT[i] -= 128; else if (this.pendT[i] >= 0) due = true;
    for (let n = 0; n < X.length; n++) {
      const w = R.n(), w2 = R.n();
      // ---- crank events ------------------------------------------------------------------
      let push = 0, suck = 0;
      if (run) {
        this.theta += dTheta;
        const th = this.theta;
        if (this.ev < 4 && th >= EV_ANGLE[this.ev]) {
          const hard = 0.35 + 0.65 * rel;
          if (this.ev === 0) this.valve.strike(0.6 * hard * R.range(0.6, 1.3), R, 0.9);
          else if (this.ev === 1) { this.valve.strike(0.7 * hard * R.range(0.6, 1.3), R, 0.9); if (R.u() < firing) this.charge(demand, rpm); else this.amp = 0.10 + 0.05 * rel; }
          else if (this.ev === 2) {
            const a = this.amp; this.block.strike(0.75 * (0.3 + a) * hard, R, 0.35); // piston slap + combustion knock
            this.valve.strike(0.3 * hard * a, R, 0.7); this.thump.strike(0.10 * a, R, 0.1);
            const hits = 1 + (R.u() * 3 | 0); for (let i = 0; i < hits; i++) this.later(R.range(0.0008, 0.030) * (1.6 - rel), rattle * a * R.u() * R.u() * 1.9);
          } else { this.e1 += this.amp; if (this.lift > 0.1 && R.u() < 0.30 * this.lift) this.pop = R.range(0.5, 1.5); }
          this.ev++; // stays at 4 until the crank passes 720
        }
        if (this.theta >= 720) { this.theta -= 720; this.ev = 0; }
        if (th > 540) push = Math.sin((th - 540) * 0.01745329) * (0.05 + 0.10 * this.amp) * rel; // piston pushes the rest out
        else if (th > 10 && th < 222) suck = Math.sin((th - 10) * 0.0148189);
      }
      // ---- exhaust -----------------------------------------------------------------------
      this.e1 *= kE1; this.e2 += (this.e1 - this.e2) * kAtt; this.pop *= kPop;
      this.jet.tick(w); const flow = this.e2 + push;
      this.popLp += (w2 * this.pop * 1.9 - this.popLp) * 0.12;
      const src = flow + this.jet.bp * flow * jetA + this.popLp;
      const i0 = this.pi; let rp = i0 - Lp; if (rp < 0) rp += 1024; let k = rp | 0, f = rp - k; const po = this.pipe[k] * (1 - f) + this.pipe[(k + 1) & 1023] * f;
      this.pipeLp += (po - this.pipeLp) * kPL; this.pipe[i0] = src - 0.62 * this.pipeLp + 1e-18;
      rp = i0 - Lc; if (rp < 0) rp += 1024; k = rp | 0; f = rp - k; const co = this.can[k] * (1 - f) + this.can[(k + 1) & 1023] * f;
      this.canLp += (co - this.canLp) * kCan; const cin = po - 0.45 * this.canLp; this.can[i0] = cin + 1e-18; this.pi = (i0 + 1) & 1023;
      const q = this.xF; q[0].tick(cin); q[1].tick(cin); q[2].tick(cin); q[3].tick(po); q[4].tick(po);
      this.xHp.tick(q[0].lp * 0.8 + q[1].bp * 0.75 + q[2].bp * 1.30 + q[3].bp * 1.5 + q[4].bp * 1.25);
      X[n] = soft(this.xHp.hp * exG * 2.5) * 0.75;
      // ---- engine body -------------------------------------------------------------------
      if (due) for (let i = 0; i < 40; i++) if (this.pendT[i] === n) { this.pendT[i] = -1; this.sheet.strike(this.pendA[i], R, 1); this.clackE += this.pendA[i]; }
      this.inS += (suck - this.inS) * 0.05; const iv = this.inS * (0.25 + 0.75 * demand) * (0.4 + 0.6 * rel);
      this.clackE *= 0.9935; this.clack.tick(w2 * this.clackE);
      this.inA.tick(iv * (0.12 + w * 1.3)); this.inB.tick(iv * w2);
      this.fan.tick(w); this.fanHi.tick(w2); this.fanPh += dFan; if (this.fanPh > 1) this.fanPh -= 1;
      let m = this.block.tick() + this.valve.tick() * 1.25 + this.sheet.tick() + this.clack.bp * 0.55 + this.thump.tick() * 0.9 + this.inA.bp * 0.34 + this.inB.bp * 0.22
        + this.fan.bp * fanA + this.fanHi.bp * fanA * 0.25 + Math.sin(TAU * this.fanPh) * fanTone;
      if (this.stEnv > 0.001) { // starter: pinion on the ring gear, plus the commutator
        this.stPh += rpm / 60 * 97 / SR; this.stPh2 += (rpm + 60) / 60 * 311 / SR; this.stPh -= this.stPh | 0; this.stPh2 -= this.stPh2 | 0;
        const g = this.stPh * 2 - 1, c = this.stPh2 < 0.35 ? 1 : -0.54; this.stBp.tick(g * 0.7 + c * 0.35 + w * 0.5);
        m += (this.stBp.bp * 0.13 + this.stBp.lp * 0.05) * this.stEnv * (0.75 + 0.5 * comp);
      }
      M[n] = soft(m * bodyG);
      // ---- deck --------------------------------------------------------------------------
      let d = 0;
      if (blade > 0.004) {
        this.p1 += dP1; if (this.p1 >= 1) this.p1 -= 1; this.p2 += dP2; if (this.p2 >= 1) this.p2 -= 1;
        const c1 = 0.5 + 0.5 * Math.cos(TAU * this.p1), c2 = 0.5 + 0.5 * Math.cos(TAU * this.p2), u1 = c1 * c1 * c1, u2 = c2 * c2 * c2, pass = u1 + u2;
        this.whoosh.tick(w); this.whooshHi.tick(w2); this.toneHp.tick(pass); this.toneLp.tick(this.toneHp.hp);
        d = this.whoosh.bp * b2 * (0.22 + 0.40 * pass) + this.whooshHi.bp * blHi * (0.09 + 0.13 * pass) + this.toneLp.lp * 0.10 * b2;
        this.beltPh += dBelt; if (this.beltPh >= 1) { this.beltPh -= 1; this.beltE = R.range(0.4, 1); }
        this.beltE *= beltK; this.beltF.tick(w * this.beltE); d += this.beltF.bp * 0.10 * blade;
        this.bearPh += bHz * 7.13 / SR; if (this.bearPh > 1) this.bearPh -= 1; d += Math.sin(TAU * this.bearPh + slip) * 0.006 * b2;
        if (this.squeal > 0.002) { this.sqPh += (820 + 900 * blade + 40 * w) / SR; if (this.sqPh > 1) this.sqPh -= 1; this.sqLp.tick((this.sqPh * 2 - 1) * (0.7 + 0.6 * w2)); d += this.sqLp.bp * this.squeal * 0.05; }
        if (pGrain > 0 && R.u() < pGrain * (0.35 + 1.3 * pass)) this.grain(cut);
        this.disEnv += (cutN * clump - this.disEnv) * kDis * 0.2; this.dis.tick(w2); d += this.dis.bp * this.disEnv * 0.15 * (0.6 + 0.5 * pass);
      }
      let gsum = 0; for (let i = 0; i < 12; i++) if (this.gE[i] > 1e-3) { const F = this.gF[i]; F.tick((i & 1 ? w : w2) * this.gE[i]); this.gE[i] *= this.gD[i]; gsum += F.bp; }
      D[n] = soft((d + gsum * 0.42 + this.deckM.tick() * 0.30) * 1.1);
      // ---- tyres, stones, seat -----------------------------------------------------------
      let l = 0, r = 0;
      if (mv > 0.003) {
        this.gr1.tick(w); this.gr2.tick(w2); this.br1.tick(w2); this.br2.tick(w); this.so1.tick(w + w2);
        const lo = -this.so1.lp * aSoil; l = this.gr1.bp * aGrass * r1 + this.br1.bp * aBrush * r2 + lo * r1; r = this.gr2.bp * aGrass * r2 + this.br2.bp * aBrush * r1 + lo * r2;
        if (R.u() < pStone) this.stone(0.95 * (0.5 + 0.5 * mv), R.u() > gravel);
        this.whPh += dWh; if (this.whPh > 1) this.whPh -= 1; const wh = Math.sin(TAU * this.whPh) * whA * r1; l += wh; r += wh;
      }
      for (let i = 0; i < 14; i++) if (this.stE[i] > 1e-3) { const F = this.stF[i]; F.tick((i & 1 ? w : w2) * this.stE[i]); this.stE[i] *= this.stD[i]; l += F.bp * (1 - this.stP[i]) * 0.5; r += F.bp * this.stP[i] * 0.5; }
      if (this.sqkT > -1) { // seat spring: stick-slip pulses through the spring's own resonances
        this.sqkT += 1 / SR; const u = this.sqkT / this.sqkDur;
        if (u >= 1) this.sqkT = -1; else if (u >= 0) {
          const env = Math.sin(Math.PI * Math.sqrt(u)); this.sqkPh += this.sqkF * (1 + this.sqkSh * 0.35 * u + 0.25 * env + 0.05 * w) / SR; let imp = 0; if (this.sqkPh >= 1) { this.sqkPh -= 1; imp = R.range(0.6, 1.3); }
          this.sq1.tick(imp * env * this.sqkA * 6); this.sq2.tick(imp * env * this.sqkA * 4.5); const s = (this.sq1.bp + this.sq2.bp) * 0.10; l += s; r += s * 0.8;
        }
      }
      GL[n] = soft(l); GR[n] = soft(r);
    }
    return true;
  }
});
