// Gym mini games from spec 7 (same numbers as Logic/Progression/Drills.cs).
export const DRILL = {
  single: 10, split: 5,
  perfect: 0.08, good: 0.18, goodQuality: 0.6,
  bagFirst: 0.8, bagInterval: 0.6,
  ropeFirst: 0.8, ropeStart: 0.8, ropeEnd: 0.45,
  targetPeriod: 1.8, targetPerfect: 0.12, targetGood: 0.35, targetCooldown: 0.35,
  weightsPerTap: 0.06, weightsPull: 0.6, weightsFull: 0.8,
  autoMult: 1, maxMult: 1.3,
};

export const drillFor = (stat) => (stat === 'power' ? 'bag' : stat === 'accuracy' ? 'target' : stat === 'stamina' ? 'weights' : 'rope');
export const multiplier = (q) => DRILL.autoMult + (DRILL.maxMult - DRILL.autoMult) * Math.max(0, Math.min(1, q));
const qualityOf = (g) => (g === 'perfect' ? 1 : g === 'good' ? DRILL.goodQuality : 0);
const judge = (e) => (Math.abs(e) <= DRILL.perfect ? 'perfect' : Math.abs(e) <= DRILL.good ? 'good' : 'miss');

export class Drill {
  constructor(kind, seconds) {
    this.kind = kind; this.dur = seconds; this.t = 0;
    this.sum = 0; this.count = 0; this.perfects = 0;
    this.beats = []; this.judged = []; this.open = 0;
    if (kind === 'bag' || kind === 'rope') {
      const first = kind === 'bag' ? DRILL.bagFirst : DRILL.ropeFirst;
      const step = (t) => (kind === 'bag' ? DRILL.bagInterval : DRILL.ropeStart + (DRILL.ropeEnd - DRILL.ropeStart) * Math.min(1, t / seconds));
      for (let t = first; t <= seconds - DRILL.good; t += step(t)) this.beats.push(t);
      this.judged = this.beats.map(() => false);
    }
    this.cool = 0; this.fill = 0; this.area = 0;
  }
  get done() { return this.t >= this.dur; }
  get left() { return Math.max(0, this.dur - this.t); }
  add(grade) { this.sum += qualityOf(grade); this.count++; if (grade === 'perfect') this.perfects++; }
  get quality() {
    if (this.kind === 'weights') return this.t <= 0 ? 0 : Math.min(1, this.area / this.t / DRILL.weightsFull);
    return this.count ? this.sum / this.count : 0;
  }
  // Sweep position of the target sight, -1..1; 0 is the bullseye.
  sight(t = this.t) { return Math.sin((2 * Math.PI * t) / DRILL.targetPeriod); }
  // The beat the player should hit next (for drawing), or -1.
  nextBeat() { for (let i = this.open; i < this.beats.length; i++) if (!this.judged[i]) return i; return -1; }
  // Advances time. Returns the number of beats that passed unhit.
  update(dt) {
    this.t = Math.min(this.dur, this.t + dt);
    let missed = 0;
    if (this.kind === 'target') this.cool = Math.max(0, this.cool - dt);
    if (this.kind === 'weights' && dt > 0) {
      this.fill = Math.max(0, this.fill - DRILL.weightsPull * this.fill * dt);
      this.area += this.fill * dt;
    }
    while (this.open < this.beats.length && (this.judged[this.open] || this.t > this.beats[this.open] + DRILL.good)) {
      if (!this.judged[this.open]) { this.judged[this.open] = true; this.add('miss'); missed++; }
      this.open++;
    }
    return missed;
  }
  // A tap. Returns 'perfect' | 'good' | 'miss', or null when the tap is not judged (weights, target cooldown).
  tap() {
    if (this.done) return null;
    if (this.kind === 'weights') { this.fill = Math.min(1, this.fill + DRILL.weightsPerTap); return null; }
    if (this.kind === 'target') {
      if (this.cool > 0) return null;
      this.cool = DRILL.targetCooldown;
      const off = Math.abs(this.sight());
      const g = off <= DRILL.targetPerfect ? 'perfect' : off <= DRILL.targetGood ? 'good' : 'miss';
      this.add(g); return g;
    }
    let best = -1, err = Infinity;
    for (let i = this.open; i < this.beats.length; i++) {
      if (this.judged[i]) continue;
      const e = Math.abs(this.t - this.beats[i]);
      if (e < err) { best = i; err = e; }
      if (this.beats[i] > this.t) break;
    }
    const g = best >= 0 ? judge(err) : 'miss';
    if (g !== 'miss') this.judged[best] = true;
    this.add(g);
    return g;
  }
}

// Pro gym equipment: 3 levels, each +10% on the stat gain. Base gain stays the same in the full game (form only).
export const GEAR_MAX = 3;
export const GEAR_STEP = 0.1;
export const GEAR_COST = [400, 1200, 3000];
