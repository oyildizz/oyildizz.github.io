// The layer that makes a fighter move like a boxer. The clips give the arms and the shape of a punch; this file adds what
// a clip cannot know: feet that stay where they were put and step, weight that shifts, a glove that really lands on the
// rival, a head that snaps away from the punch, and a body that falls by its own weight.
import * as THREE from 'three';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), q1 = Q(), q2 = Q(), q3 = Q();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);

// ---------- bone helpers, all in world space ----------
const at = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld);
const worldQ = (bone, out) => { bone.matrixWorld.decompose(a5, out, h1); return out; };
const h1 = V();
// Turns a bone by a world rotation.
function turnBone(bone, r) {
  worldQ(bone.parent, q2); q3.copy(q2).invert().multiply(r).multiply(q2);
  bone.quaternion.premultiply(q3); bone.updateMatrixWorld(true);
}
function setWorldQ(bone, q) { worldQ(bone.parent, q2); bone.quaternion.copy(q2.invert()).multiply(q); bone.updateMatrixWorld(true); }
// Turns `bone` so that `child` lies in the direction of `target`.
function aimBone(bone, child, target) {
  at(bone, a1); at(child, a2).sub(a1).normalize(); a3.copy(target).sub(a1).normalize();
  turnBone(bone, q1.setFromUnitVectors(a2, a3));
}
const mid = V(), side = V(), knee = V(), root0 = V(), end0 = V(), dir = V();
// Two bones reach for a target; `bend` is the way the middle joint points.
function reach(upper, lower, end, target, bend) {
  at(upper, root0); const la = at(lower, mid).distanceTo(root0), lb = at(end, end0).distanceTo(mid);
  dir.copy(target).sub(root0); const d = clamp(dir.length(), Math.abs(la - lb) + 0.02, (la + lb) * 0.995); dir.normalize();
  const x = (la * la - lb * lb + d * d) / (2 * d), y = Math.sqrt(Math.max(0, la * la - x * x));
  side.copy(bend).addScaledVector(dir, -bend.dot(dir)); if (side.lengthSq() < 1e-6) side.set(0, 0, 1); side.normalize();
  knee.copy(root0).addScaledVector(dir, x).addScaledVector(side, y);
  end0.copy(root0).addScaledVector(dir, d);
  aimBone(upper, lower, knee); aimBone(lower, end, end0);
}

// How a fighter carries themselves. wide: feet apart, low: knees bent, hop: bounce on the toes, beat: its rhythm.
export const STANCES = {
  boxer: { wide: 1, low: 0, hop: 1, beat: 1.9, lean: 0.04 },
  tank: { wide: 1.18, low: 0.02, hop: 0.45, beat: 1.2, lean: 0.12 },
  tall: { wide: 1.12, low: -0.05, hop: 0.7, beat: 1.5, lean: -0.05 },
  brawler: { wide: 1.16, low: 0.07, hop: 0.8, beat: 1.7, lean: 0.17 },
  quick: { wide: 1.02, low: -0.02, hop: 1.5, beat: 2.5, lean: 0.02 },
};
// Clips in which the legs belong to the clip.
const OWN_LEGS = /Kick|GetUp|Victory|KnockedOut|PushUp|JumpRope|Jog|Dance|Roll/;

const FLOOR_HAND = 0.12, FLOOR_TOE = 0.045;

const legLen = (l) => { const h = at(l.hip, V()), k = at(l.knee, V()); return h.distanceTo(k) + k.distanceTo(at(l.foot, V())); };
export class Motion {
  constructor(fighter, stance = 'boxer') {
    this.f = fighter; this.b = fighter.bones; this.s = STANCES[stance] || STANCES.boxer;
    this.t = Math.random() * 10; this.legs = 1; this.vel = V(); this.last = V(); this.fresh = true;
    this.bend = V(); this.bendV = V(); this.nod = V(); this.nodV = V(); this.twist = 0; this.twistV = 0; this.dip = 0; this.dipV = 0;
    this.woozy = 0; this.aim = null; this.fall = null; this.mix = null; this.lead = V();
    this.spine = ['DEF-spine001', 'DEF-spine002', 'DEF-spine003'].map((n) => this.b[n]);
    this.legsOf = ['L', 'R'].map((s) => ({ s, hip: this.b['DEF-thigh' + s], knee: this.b['DEF-shin' + s], foot: this.b['DEF-foot' + s],
      home: V(), bend: V(), q: Q(), ankle: 0.12, pos: V(), from: V(), yaw: 0, yaw0: 0, k: 1, time: 0.2, save: [Q(), Q(), Q()] }));
    this.armsOf = {}; for (const s of ['L', 'R']) this.armsOf[s] = { up: this.b['DEF-upper_arm' + s], low: this.b['DEF-forearm' + s], hand: this.b['DEF-hand' + s], save: [Q(), Q()] };
    this.all = Object.values(this.b); this.raw = this.all.map((b) => b.quaternion.clone()); this.rawHips = V();
    this.learn(); this.keep();
  }
  // The mixer leaves a bone alone while its clip stands still, so the clip's own pose is put back before every frame.
  keep() { this.all.forEach((b, i) => this.raw[i].copy(b.quaternion)); this.rawHips.copy(this.b['DEF-hips'].position); }
  undo() { this.all.forEach((b, i) => b.quaternion.copy(this.raw[i])); this.b['DEF-hips'].position.copy(this.rawHips); }
  // Reads the stance (where the feet stand, how the knees point) from the guard pose.
  learn() {
    const f = this.f, p = f.root.position.clone(), y = f.root.rotation.y;
    f.root.position.set(0, 0, 0); f.root.rotation.y = 0;
    const a = f.action('Guard'); if (a) { f.mixer.stopAllAction(); a.reset().play(); f.mixer.update(0); }
    f.root.updateMatrixWorld(true);
    for (const l of this.legsOf) {
      at(l.foot, l.home); l.ankle = l.home.y; l.home.y = 0;
      l.home.x *= 1.05 * this.s.wide; l.home.z *= this.s.wide;
      at(l.hip, a1); at(l.knee, l.bend); l.bend.x -= (a1.x + l.home.x) / 2; l.bend.z -= (a1.z + l.home.z) / 2; l.bend.y = 0; l.bend.normalize();
      worldQ(l.foot, l.q);
    }
    if (a) { a.stop(); f.base = null; }
    f.root.position.copy(p); f.root.rotation.y = y; f.root.updateMatrixWorld(true);
  }
  place() {
    const r = this.f.root; this.last.copy(r.position); this.vel.set(0, 0, 0); this.fresh = false;
    for (const l of this.legsOf) { l.pos.copy(l.home).applyAxisAngle(UP, r.rotation.y).add(r.position); l.yaw = r.rotation.y; l.k = 1; }
  }
  // A punch or kick that has to land: `point()` gives the place in the world, `limb` is L, R or K (right foot).
  strikeAt(limb, contact, point, kind) { this.aim = { limb, at: contact, t: 0, point, kind }; }
  // A blow. `to`: the way it pushes (world), `power` 0.4 light .. 1.5 heavy, kind: straight, side, up or body.
  blow(to, power, kind, sideways = 1) {
    a1.copy(to).setY(0).normalize();
    if (kind === 'side') { a2.crossVectors(UP, a1).multiplyScalar(sideways); this.nodV.addScaledVector(a2, 13 * power).addScaledVector(a1, 3 * power); this.bendV.addScaledVector(a2, 4 * power).addScaledVector(a1, 2 * power); this.twistV += 9 * power * sideways; }
    else if (kind === 'up') { this.nodV.addScaledVector(a1, 17 * power); this.bendV.addScaledVector(a1, 5.5 * power); this.dipV += 0.7 * power; }
    else if (kind === 'body') { this.bendV.addScaledVector(a1, -7.5 * power); this.nodV.addScaledVector(a1, -5 * power); this.dipV -= 1.1 * power; }
    else { this.nodV.addScaledVector(a1, 14 * power); this.bendV.addScaledVector(a1, 4 * power); this.dipV -= 0.25 * power; }
  }
  // Keeps the current pose for a moment and lets it melt into the next one.
  hold(seconds) {
    const save = new Map(); for (const n in this.b) save.set(this.b[n], [this.b[n].quaternion.clone(), this.b[n].position.clone()]);
    this.mix = { t: 0, len: seconds, save };
  }
  knockout(push, style) { if (!this.fall) { this.fall = new Fall(this, push, style); this.aim = null; } }
  stand() { if (this.fall) { this.fall = null; this.hold(0.45); } this.fresh = true; }

  update(dt) {
    const f = this.f, r = f.root;
    this.t += dt; this.keep();
    if (this.mix) this.melt(dt);
    r.updateMatrixWorld(true);
    if (this.fall) { this.fall.update(dt); return; }
    const jump = this.last.distanceTo(r.position);
    if (this.fresh || jump > 1.6) this.place();
    if (dt > 0) { a1.copy(r.position).sub(this.last).multiplyScalar(1 / dt); this.vel.lerp(a1, 1 - Math.exp(-14 * dt)); this.last.copy(r.position); }
    const clip = f.shot ? f.shot.getClip().name : f.base ? f.base.getClip().name : '';
    const want = OWN_LEGS.test(clip) ? 0 : 1;
    this.legs += clamp(want - this.legs, -dt * 11, dt * 6);
    this.drive = clamp((this.drive || 0) + (this.aim && this.aim.t < this.aim.at + 0.05 ? 16 : -5) * dt, 0, 1);
    this.springs(dt);
    this.steps(dt);
    if (this.legs > 0.001) this.stand2(dt);
    this.torso();
    if (this.aim) this.land(dt);
    if (clip.includes('PushUp')) this.floorWork(dt); else this.palms = null;
  }
  // Push-ups: the clip keeps the hips at one height and lets the hands sink. Here the hands and the toes hold the floor and
  // the body goes up and down between them. `floor` is the height of the mat.
  floorWork(dt) {
    const f = this.f, w = f.base ? f.base.getEffectiveWeight() : 1, hips = this.b['DEF-hips'], floor = f.root.position.y;
    const hands = ['L', 'R'].map((s) => this.armsOf[s]), toes = ['L', 'R'].map((s) => this.b['DEF-toe' + s]);
    const hy = Math.min(at(hands[0].hand, a1).y, at(hands[1].hand, a1).y), ty = Math.min(at(toes[0], a1).y, at(toes[1], a1).y);
    const up = floor + (FLOOR_HAND + FLOOR_TOE) / 2 - (hy + ty) / 2;
    at(hips, a1); a1.y += up * w; hips.parent.worldToLocal(a1); hips.position.copy(a1); hips.updateMatrixWorld(true);
    if (w < 0.98) return;
    // The legs stay straight: the feet settle where a straight leg ends and the whole body sways over them.
    const first = !this.palms, follow = first ? 1 : 1 - Math.exp(-1.5 * dt);
    const back = V(); for (const l of this.legsOf) back.add(at(l.foot, a1)).sub(at(l.hip, a2)); back.setY(0).normalize();
    if (first) this.palms = hands.map(() => V()).concat(this.legsOf.map(() => V()));
    let sway = 0;
    this.legsOf.forEach((l, i) => {
      at(l.hip, a1); at(l.foot, a4); const y = floor + FLOOR_TOE + a4.y - at(toes[i], a2).y, drop = a1.y - y, len = legLen(l) * 0.993, straight = Math.sqrt(Math.max(0, len * len - drop * drop));
      a4.sub(a1); a4.addScaledVector(back, straight - a4.dot(back)).add(a1); // beside the hip as the clip has it, one straight leg behind it
      const p = this.palms[2 + i]; p.x += (a4.x - p.x) * follow; p.z += (a4.z - p.z) * follow; p.y = y;
      sway += a2.copy(p).sub(a1).dot(back) - straight;
    });
    hands.forEach((h, i) => { const p = this.palms[i]; at(h.hand, a4); p.x += (a4.x - p.x) * follow; p.z += (a4.z - p.z) * follow; p.y = floor + FLOOR_HAND; });
    at(hips, a1).addScaledVector(back, sway / 2); hips.parent.worldToLocal(a1); hips.position.copy(a1); hips.updateMatrixWorld(true);
    hands.forEach((h, i) => {
      const p = this.palms[i];
      const q = worldQ(h.hand, Q()); at(h.up, a1); at(h.low, a3).sub(a1.lerp(at(h.hand, a2), 0.5)); const bend = a3.clone();
      reach(h.up, h.low, h.hand, p, bend); setWorldQ(h.hand, q);
    });
    this.legsOf.forEach((l, i) => {
      const p = this.palms[2 + i];
      const q = worldQ(l.foot, Q()); at(l.hip, a1); at(l.knee, a3).sub(a1.lerp(at(l.foot, a2), 0.5)); const bend = a3.clone();
      reach(l.hip, l.knee, l.foot, p, bend); setWorldQ(l.foot, q);
    });
  }
  melt(dt) {
    const m = this.mix; m.t += dt; const k = 1 - ease(Math.min(1, m.t / m.len));
    for (const [b, [q, p]] of m.save) { b.quaternion.slerp(q, k); if (b.name === 'DEF-hips') b.position.lerp(p, k); }
    if (m.t >= m.len) this.mix = null;
  }
  springs(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.bendV.addScaledVector(this.bend, -95 * h).multiplyScalar(Math.exp(-9 * h)); this.bend.addScaledVector(this.bendV, h);
      this.nodV.addScaledVector(this.nod, -150 * h).multiplyScalar(Math.exp(-10 * h)); this.nod.addScaledVector(this.nodV, h);
      this.twistV += -90 * this.twist * h; this.twistV *= Math.exp(-9 * h); this.twist += this.twistV * h;
      this.dipV += -120 * this.dip * h; this.dipV *= Math.exp(-10 * h); this.dip += this.dipV * h;
    }
    this.bend.clampLength(0, 0.6); this.nod.clampLength(0, 0.85);
  }
  // Feet: each stays put until its place under the body has moved away, then steps there; never both at once.
  steps(dt) {
    const r = this.f.root, yaw = r.rotation.y, sp = Math.hypot(this.vel.x, this.vel.z);
    const T = 0.21 - 0.075 * Math.min(1, sp / 4);
    let worst = null, far = 0, busy = false;
    for (const l of this.legsOf) {
      l.goal = (l.goal || V()).copy(l.home).applyAxisAngle(UP, yaw).add(r.position);
      if (l.k < 1) { busy = true; continue; }
      const turn = Math.abs(Math.atan2(Math.sin(yaw - l.yaw), Math.cos(yaw - l.yaw)));
      let e = Math.hypot(l.pos.x - l.goal.x, l.pos.z - l.goal.z);
      if (e > 0.75) { l.pos.x += (l.goal.x - l.pos.x) * (1 - 0.75 / e); l.pos.z += (l.goal.z - l.pos.z) * (1 - 0.75 / e); e = 0.75; } // too fast to step: the foot skids
      e += turn * 0.16;
      if (e > far) { far = e; worst = l; }
    }
    if (!busy && worst && far > (sp > 0.4 ? 0.1 : 0.07)) { worst.k = 0; worst.time = T; worst.from.copy(worst.pos); worst.yaw0 = worst.yaw; }
    for (const l of this.legsOf) {
      l.lift = 0;
      if (l.k >= 1) continue;
      l.k = Math.min(1, l.k + dt / l.time);
      const lead = (1 - l.k) * l.time + 0.5 * l.time;
      a1.copy(l.goal).addScaledVector(this.vel, sp > 0.3 ? lead : 0); a1.y = 0;
      const e = ease(l.k);
      l.pos.lerpVectors(l.from, a1, e); l.pos.y = 0;
      l.yaw = l.yaw0 + Math.atan2(Math.sin(yaw - l.yaw0), Math.cos(yaw - l.yaw0)) * e;
      l.lift = Math.sin(Math.PI * l.k) * (0.035 + 0.035 * Math.min(1, sp / 3));
    }
  }
  // Hips over the feet, then the legs reach down to where the feet stand.
  stand2() {
    const s = this.s, w = this.legs, hips = this.b['DEF-hips'], [L, R] = this.legsOf;
    for (const l of this.legsOf) { l.save[0].copy(l.hip.quaternion); l.save[1].copy(l.knee.quaternion); l.save[2].copy(l.foot.quaternion); }
    const beat = this.t * s.beat * Math.PI * 2, still = 1 - Math.min(1, this.vel.length() / 2.5);
    at(hips, a1);
    const cx = (L.pos.x + R.pos.x - L.goal.x - R.goal.x) / 2, cz = (L.pos.z + R.pos.z - L.goal.z - R.goal.z) / 2;
    const sway = Math.sin(beat / 2) * 0.022 * still, yaw = this.f.root.rotation.y;
    // The hips hang between the body's place and the feet; a punch drives them in ahead of the feet.
    const lag = 0.55 - 0.43 * this.drive;
    a1.x += (cx * lag + Math.sin(yaw) * sway) * w; a1.z += (cz * lag + Math.cos(yaw) * sway) * w;
    a1.y += (-s.low - 0.015 + Math.abs(Math.sin(beat / 2)) * 0.026 * s.hop + clamp(this.dip, -0.22, 0.08) - Math.min(0.05, this.vel.length() * 0.012)) * w;
    const move = (p) => { a2.copy(p); hips.parent.worldToLocal(a2); hips.position.copy(a2); hips.updateMatrixWorld(true); };
    move(a1);
    // A foot the body has left behind is dragged along; it may pull the hips down only a little.
    for (const l of this.legsOf) {
      at(l.hip, a3); const len = legLen(l), drop = Math.max(0, a3.y - 0.05 - this.f.root.position.y - l.ankle - l.lift);
      const far = Math.sqrt(Math.max(0.04, len * len * 0.965 - drop * drop)), ox = l.pos.x - a3.x, oz = l.pos.z - a3.z, flat = Math.hypot(ox, oz);
      if (flat > far) { l.pos.x -= ox * (1 - far / flat); l.pos.z -= oz * (1 - far / flat); }
    }
    for (let i = 0; i < 2; i++) {
      let low = 0;
      for (const l of this.legsOf) {
        at(l.hip, a3); const len = at(l.knee, a4).distanceTo(a3) + a4.distanceTo(at(l.foot, a2));
        const ground = this.f.root.position.y;
        const flat = Math.hypot(a3.x - l.pos.x, a3.z - l.pos.z), top = ground + l.ankle + l.lift + Math.sqrt(Math.max(0.09, len * len * 0.965 - flat * flat));
        low = Math.max(low, a3.y - top);
      }
      if (low > 0) { at(hips, a1); a1.y -= low * w; move(a1); }
    }
    for (const l of this.legsOf) {
      const bendTo = (l.bw = l.bw || V()).copy(l.bend).applyAxisAngle(UP, (yaw + l.yaw) / 2 + (Math.abs(yaw - l.yaw) > Math.PI ? Math.PI : 0));
      const goal = (l.gw = l.gw || V()).copy(l.pos); goal.y = this.f.root.position.y + l.ankle + l.lift;
      reach(l.hip, l.knee, l.foot, goal, bendTo);
      setWorldQ(l.foot, (l.qw = l.qw || Q()).setFromAxisAngle(UP, l.yaw).multiply(l.q));
      if (w < 1) { l.hip.quaternion.slerpQuaternions(l.save[0], l.hip.quaternion.clone(), w); l.knee.quaternion.slerpQuaternions(l.save[1], l.knee.quaternion.clone(), w); l.foot.quaternion.slerpQuaternions(l.save[2], l.foot.quaternion.clone(), w); l.hip.updateMatrixWorld(true); }
    }
  }
  torso() {
    const s = this.s, w = this.legs, yaw = this.f.root.rotation.y, beat = this.t * s.beat * Math.PI * 2;
    const lean = this.lead.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar((s.lean + 0.018 * Math.sin(beat / 2 + 0.7)) * w).addScaledVector(a4.copy(this.vel).clampLength(0, 7), 0.03 * w).add(this.bend);
    // Badly shaken: the body circles on soft legs and the head hangs.
    if (this.woozy > 0) { const z = this.woozy * w; lean.x += Math.sin(this.t * 2.3) * 0.13 * z; lean.z += Math.cos(this.t * 1.9) * 0.13 * z; }
    const turn = this.twist + Math.sin(beat / 4) * 0.03 * w;
    const tilt = (bone, v, k, tw) => { const m = v.length(); q1.identity(); if (m > 1e-4) q1.setFromAxisAngle(a4.set(v.z / m, 0, -v.x / m), m * k); if (tw) q1.multiply(q3.setFromAxisAngle(UP, tw)); turnBone(bone, q1.clone()); };
    this.spine.forEach((b, i) => tilt(b, lean, [0.3, 0.3, 0.4][i], turn / 3));
    // The head stays level against the lean and only goes with the blow.
    a5.copy(lean).multiplyScalar(-0.45).add(this.nod); a5.x += Math.sin(yaw) * 0.3 * this.woozy; a5.z += Math.cos(yaw) * 0.3 * this.woozy; const nod = a5.clone();
    tilt(this.b['DEF-neck'], nod, 0.4, this.twist * 0.5); tilt(this.b['DEF-head'], nod, 0.6, this.twist * 0.7);
  }
  // Pulls the striking limb onto its target around the moment of contact.
  land(dt) {
    const m = this.aim; m.t += dt;
    const d = m.t - m.at, w = d < -0.09 ? 0 : d < 0 ? ease(1 + d / 0.09) : d < 0.05 ? 1 : d < 0.21 ? 1 - ease((d - 0.05) / 0.16) : -1;
    if (w < 0) { this.aim = null; return; }
    if (w === 0) return;
    const goal = m.point(); if (!goal) return;
    const to = (m.to = m.to || V()).copy(goal);
    if (m.limb === 'K') {
      const l = this.legsOf[1]; at(l.hip, a1); a2.copy(to).sub(a1).normalize(); to.addScaledVector(a2, -0.12);
      l.save[0].copy(l.hip.quaternion); l.save[1].copy(l.knee.quaternion);
      at(l.knee, a3).sub(a1.lerp(at(l.foot, a2), 0.5)); const bend = a3.clone();
      reach(l.hip, l.knee, l.foot, to, bend);
      l.hip.quaternion.slerpQuaternions(l.save[0], l.hip.quaternion.clone(), w); l.knee.quaternion.slerpQuaternions(l.save[1], l.knee.quaternion.clone(), w); l.hip.updateMatrixWorld(true);
      return;
    }
    const A = this.armsOf[m.limb]; at(A.up, a1);
    // The body goes with the punch when the arm alone is too short.
    const len = at(A.low, a2).distanceTo(a1) + a2.distanceTo(at(A.hand, a3)), gap = a1.distanceTo(to) - 0.17 - len * 0.97;
    if (gap > 0) { a4.copy(to).sub(a1).setY(0).normalize(); const k = Math.min(0.42, gap / 0.62) * w; for (const b of this.spine) turnBone(b, q1.setFromAxisAngle(a5.set(a4.z, 0, -a4.x), k / 3).clone()); at(A.up, a1); }
    a2.copy(to).sub(a1).normalize(); to.addScaledVector(a2, -0.17);
    A.save[0].copy(A.up.quaternion); A.save[1].copy(A.low.quaternion);
    at(A.low, a3).sub(a1.lerp(at(A.hand, a2), 0.5)); const bend = a3.clone(); bend.y -= m.kind === 'up' ? 0.5 : 0.02;
    reach(A.up, A.low, A.hand, to, bend);
    A.up.quaternion.slerpQuaternions(A.save[0], A.up.quaternion.clone(), w); A.low.quaternion.slerpQuaternions(A.save[1], A.low.quaternion.clone(), w); A.up.updateMatrixWorld(true);
  }
}

// ---------- the fall ----------
// Fifteen points joined by sticks: the body drops by its own weight, the knees fold, and it lies where it lands.
// `style` gives each blow its own way down (finishers.js picks one):
//   throw   the blow carries the body away (the default)
//   fold    the knees give first, the body sinks onto them and tips over
//   tree    out on his feet: stiff from heel to head, he tips like a felled tree
//   spin    a hook turns the whole body round on its way down
// style.bounce: how much of a landing comes back; style.wait: seconds he still stands; style.turn: the spin in radians;
// style.up: more lift for the whole body than for the head; style.tip: turns head over heels, radians a second;
// style.fly: the whole body leaves the canvas at this speed upwards (into the ropes);
// style.to: the way he tips (tree, fold), when it is not the way of the blow.
const JOINTS = ['DEF-hips', 'DEF-spine003', 'DEF-head', 'DEF-upper_armL', 'DEF-forearmL', 'DEF-handL', 'DEF-upper_armR', 'DEF-forearmR', 'DEF-handR', 'DEF-thighL', 'DEF-shinL', 'DEF-footL', 'DEF-thighR', 'DEF-shinR', 'DEF-footR'];
const RADIUS = [0.12, 0.135, 0.13, 0.11, 0.08, 0.12, 0.11, 0.08, 0.12, 0.1, 0.085, 0.085, 0.1, 0.085, 0.085];
const WEIGHT = [1, 1, 1.7, 1.3, 2, 2.6, 1.3, 2, 2.6, 1, 1.6, 2.4, 1, 1.6, 2.4]; // how easily a point is moved
const STICKS = [[0, 1], [1, 2], [1, 3], [1, 6], [3, 6], [3, 4], [4, 5], [6, 7], [7, 8], [0, 9], [0, 12], [9, 12], [9, 10], [10, 11], [12, 13], [13, 14], [1, 9], [1, 12], [3, 9], [6, 12], [3, 12], [6, 9], [2, 3], [2, 6]];
const APART = [[0, 2, 0.45], [9, 11, 0.42], [12, 14, 0.42], [3, 5, 0.2], [6, 8, 0.2], [10, 13, 0.17], [11, 14, 0.19], [10, 14, 0.15], [11, 13, 0.15], [2, 5, 0.24], [2, 8, 0.24], [1, 5, 0.26], [1, 8, 0.26], [1, 4, 0.2], [1, 7, 0.2], [5, 8, 0.2], [1, 10, 0.52], [1, 13, 0.52], [1, 11, 0.62], [1, 14, 0.62], [2, 10, 0.6], [2, 13, 0.6], [0, 5, 0.24], [0, 8, 0.24], [0, 4, 0.18], [0, 7, 0.18], [0, 11, 0.46], [0, 14, 0.46]];
const WIDEST = [[10, 13, 0.62], [11, 14, 0.86]]; // no splits
const LIMBS = [[3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14]];
const BACK = ['DEF-hips', 'DEF-spine001', 'DEF-spine002', 'DEF-spine003'];
// Held together while the body is stiff, so it goes down as one board.
const BOARD = [[2, 0], [2, 10], [2, 13], [2, 11], [2, 14], [1, 10], [1, 13], [1, 11], [1, 14], [0, 11], [0, 14], [5, 0], [8, 0], [4, 0], [7, 0], [5, 1], [8, 1], [9, 11], [12, 14]];
// Elbows and knees: root, joint, end, and the two frames (0 hips, 1 chest) they hang on.
const HINGES = [[3, 4, 5, 1], [6, 7, 8, 1], [9, 10, 11, 0], [12, 13, 14, 0]];
// The ropes: how far out a body gets before they push back. They stand 11.35 m and 6.85 m from the middle.
const ROPE_X = 11.22, ROPE_Z = 6.72, ROPE_GIVE = 0.36;
const b1 = V(), b2 = V(), b3 = V(), b4 = V(), b5 = V(), fq = Q(), hq = [Q(), Q()], lowQ = Q(), highQ = Q(), midQ = Q(), basis = new THREE.Matrix4();
export class Fall {
  constructor(m, push, style) {
    style = style || {};
    const b = this.b = m.b; this.m = m; this.t = 0; this.style = style; this.kind = style.kind || 'throw';
    this.p = JOINTS.map((n) => at(b[n], V())); this.o = this.p.map((p) => p.clone()); this.was = this.p.map((p) => p.clone()); this.now = this.p.map((p) => p.clone());
    this.len = STICKS.map(([i, j]) => this.p[i].distanceTo(this.p[j]));
    this.q0 = BACK.map((n) => worldQ(b[n], Q()));
    this.up0 = this.frame(this.p, 9, 12, 0, 1, Q()).invert(); this.ch0 = this.frame(this.p, 3, 6, 0, 1, Q()).invert();
    this.stand0 = this.p[0].y;
    const fat = m.f.tall > 1.06 ? 1.1 : 1; this.rad = RADIUS.map((r, i) => (i < 3 || i === 9 || i === 12 ? r * fat : r));
    // Which way each elbow and knee opens, seen from the chest or the hips: the guard bends them all.
    const frames = [this.up0, this.ch0];
    this.hinge = HINGES.map(([r, j, e, k]) => { const u = this.p[j].clone().sub(this.p[r]).normalize(), f = this.p[e].clone().sub(this.p[j]).normalize(), h = V().crossVectors(u, f); if (h.lengthSq() < 0.01) h.set(k ? -1 : 1, 0, 0).applyQuaternion(frames[k].clone().invert()); h.normalize(); return { u: u.applyQuaternion(frames[k]), h: h.applyQuaternion(frames[k]) }; });
    // Every point starts with the body's own speed; the blow is strongest at the head and turns the shoulders.
    const h = 1 / 90; this.h = h; this.left = 0; this.push = V().copy(push); this.lift = push.lift || 0;
    this.go = V().copy(style.to || push).setY(0); if (this.go.lengthSq() < 1e-4) this.go.set(0, 0, 1); this.go.normalize();
    this.vel0 = V().copy(m.vel); this.gave = 0; this.rope = { on: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0 }; this.hit = 0; this.lowest = 0; this.released = false; this.angle = 0; this.board = 0;
    if (this.kind === 'tree') this.fell(); else this.start();
  }
  start() {
    this.push0();
    if (this.style.tip) { a1.crossVectors(UP, this.go).multiplyScalar(this.style.tip * this.h); for (let i = 0; i < 15; i++) this.o[i].sub(a3.crossVectors(a1, a2.copy(this.p[i]).sub(this.p[0]))); }
  }
  push0() {
    const h = this.h, k = this.kind, push = this.push, lift = this.lift, O = this.o;
    a1.copy(this.vel0).clampLength(0, 2).multiplyScalar(h); for (const o of O) o.sub(a1);
    const up = this.style.up || 1, kick = (i, s, y = 0) => { O[i].addScaledVector(push, -s * h); O[i].y -= y * h * (i === 2 ? 1 : up); };
    if (k === 'fold') { // the head goes with the blow, the knees come forward and the hips drop straight down
      kick(2, 0.75); kick(1, 0.2);
      a2.set(0, 0, 1).applyQuaternion(this.frame(this.p, 9, 12, 0, 1, fq)).setY(0).normalize();
      for (const i of [10, 13]) O[i].addScaledVector(a2, -1.6 * h);
      for (const i of [5, 8]) O[i].y += 1.4 * h; return;
    }
    if (k === 'spin') { kick(2, 0.75, 0.7 * lift); kick(1, 0.6, 0.7 * lift); kick(3, 0.6, 0.6 * lift); kick(6, 0.6, 0.6 * lift); kick(0, 0.5, 0.7 * lift); kick(9, 0.45, 0.6 * lift); kick(12, 0.45, 0.6 * lift); kick(5, 0.4, 0.3); kick(8, 0.4, 0.3); kick(10, 0.3, 0.2 * lift); kick(13, 0.3, 0.2 * lift); return; }
    if (this.style.fly) { for (let i = 0; i < 15; i++) kick(i, i > 8 ? 0.8 : 1, this.style.fly * (i > 9 ? 0.85 : 1)); return; }
    kick(2, 1, 1.3 * lift); kick(1, 0.7, 0.95 * lift); kick(3, 0.8, 0.8 * lift); kick(6, 0.58, 0.8 * lift); kick(0, 0.48, 0.8 * lift); kick(9, 0.42, 0.65 * lift); kick(12, 0.42, 0.65 * lift);
    kick(10, 0.3, 0.45 * lift); kick(13, 0.3, 0.4 * lift); kick(11, 0.22, 0.3 * lift); kick(14, 0.22, 0.25 * lift);
    kick(5, 0.2, 1.2 + 0.2 * lift); kick(8, 0.2, 0.9 + 0.2 * lift);
  }
  // ---------- like a tree ----------
  // Until the back is nearly down the body turns as one piece about the heels; then the points take over with its speed.
  fell() {
    const P = this.p, yaw = this.m.f.root.rotation.y, X = b1.set(Math.cos(yaw), 0, -Math.sin(yaw)), F = b2.set(Math.sin(yaw), 0, Math.cos(yaw)), T = this.tree = { from: P.map((p) => p.clone()), shape: P.map(() => V()), ang: 0.02, spd: 0.55, foot: V() };
    T.foot.copy(P[11]).lerp(P[14], 0.5).setY(0);
    const S = T.shape, L = (n) => this.len[n], hipY = L(12) + L(13) + 0.06, put = (i, x, y, z) => S[i].set(0, y, 0).addScaledVector(X, x).addScaledVector(F, z);
    const sh = L(4) / 2, hw = L(11) / 2, chest = hipY + L(0) * 0.98, neck = chest + L(1), dy = P[3].y - P[1].y, shY = chest + clamp(dy, -0.1, 0.12);
    put(0, 0, hipY, 0); put(1, 0, chest, -0.02); put(2, 0, neck, 0.0);
    put(3, sh, shY, 0); put(6, -sh, shY, 0);
    put(4, sh + 0.13, shY - L(5) * 0.9, -0.02); put(7, -sh - 0.13, shY - L(7) * 0.9, -0.02);
    put(5, sh + 0.2, shY - L(5) * 0.9 - L(6) * 0.86, 0.13); put(8, -sh - 0.2, shY - L(7) * 0.9 - L(8) * 0.86, 0.13);
    for (const [k, i] of [[1, 9], [-1, 12]]) { put(i, k * hw, hipY - 0.02, 0); put(i + 1, k * (hw + 0.02), P[i + 2].y + L(13) * 0.99, 0.035); put(i + 2, k * (hw + 0.045), P[i + 2].y, 0); }
    this.axis = V().crossVectors(UP, this.go).normalize();
  }
  lean(h) {
    const T = this.tree, P = this.p, wait = this.style.wait || 0, t = this.t0 = (this.t0 || 0) + h, k = ease(clamp(t / 0.3, 0, 1));
    if (t > wait) { T.spd += 8.8 * Math.sin(T.ang + 0.03) * h; T.ang += T.spd * h; } else T.ang = 0.02 + 0.045 * Math.sin(t * 5);
    midQ.setFromAxisAngle(this.axis, T.ang);
    let down = false;
    for (let i = 0; i < P.length; i++) {
      this.o[i].copy(P[i]); b1.copy(T.from[i]).sub(T.foot).lerp(T.shape[i], k); if (i === 2) b1.addScaledVector(this.go, 0.05 * Math.sin(Math.min(1, t * 6) * Math.PI));
      P[i].copy(b1.applyQuaternion(midQ)).add(T.foot); P[i].y += 0.1 * Math.sin(T.ang); // the heel is round
      if (i > 8) P[i].y = Math.max(P[i].y, this.rad[i]); else if (P[i].y < this.rad[i]) down = true;
    }
    if (down || T.ang > 1.52) { this.tree = null; this.board = 0.5; this.boardLen = BOARD.map(([i, j]) => P[i].distanceTo(P[j])); this.landed(4); }
  }
  // The turn of a body part from two side points and the line of the back.
  frame(P, l, r, low, high, out) {
    b3.copy(P[l]).sub(P[r]).normalize(); b4.copy(P[high]).sub(P[low]).normalize(); b5.crossVectors(b3, b4).normalize(); b4.crossVectors(b5, b3).normalize();
    return out.setFromRotationMatrix(basis.makeBasis(b3, b4, b5));
  }
  landed(speed) { this.hit = Math.max(this.hit, speed); this.down = this.down || this.t1; }
  step(h) {
    this.t1 = (this.t1 || 0) + h;
    if (this.tree) { this.lean(h); return; }
    const P = this.p, O = this.o, R = this.rad, limp = this.down ? clamp((this.t1 - this.down - 0.15) / 0.4, 0, 1) : 0, drag = Math.exp(-(0.45 + 1.2 * limp) * h), bounce = this.style.bounce || 0.2, t = this.t1;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], o = O[i], vx = (p.x - o.x) * drag, vy = (p.y - o.y) * drag, vz = (p.z - o.z) * drag;
      o.copy(p); p.x += vx; p.z += vz; p.y += vy - 11 * h * h * (i > 3 && i !== 6 && i !== 9 && i !== 12 ? 1 + 1.6 * limp : 1); // a lying body lets its arms and legs sink
    }
    if (this.kind === 'fold') this.sink(h, t); else if (this.kind === 'spin') this.whirl(h);
    this.ropes(h);
    this.frame(P, 9, 12, 0, 1, hq[0]); this.frame(P, 3, 6, 0, 1, hq[1]); this.joints(1 - limp);
    const board = this.board > 0 ? Math.min(1, this.board * 3) : 0; this.board -= h;
    for (let n = 0; n < 8; n++) {
      for (let s = 0; s < STICKS.length; s++) this.pull(STICKS[s][0], STICKS[s][1], this.len[s], s < 16 ? 1 : 0.55);
      if (board > 0) for (let s = 0; s < BOARD.length; s++) this.pull(BOARD[s][0], BOARD[s][1], this.boardLen[s], 0.5 * board);
      for (let s = 0; s < APART.length; s++) { const c = APART[s]; if (P[c[0]].distanceToSquared(P[c[1]]) < c[2] * c[2]) this.pull(c[0], c[1], c[2], 0.6); }
      for (let s = 0; s < 2; s++) { const c = WIDEST[s]; if (P[c[0]].distanceToSquared(P[c[1]]) > c[2] * c[2]) this.pull(c[0], c[1], c[2], 0.4); }
      for (let i = 0; i < P.length; i++) if (P[i].y < R[i]) {
        const p = P[i], o = O[i], g = i > 8 ? 0.045 : i === 2 ? 0.08 : 0.15, vy = o.y - p.y; p.y = R[i]; o.x += (p.x - o.x) * g; o.z += (p.z - o.z) * g;
        if (o.y > p.y) { if (i < 3 && vy > 1.2 * h && n === 0) this.landed(vy / h); o.y = p.y - (o.y - p.y > 0.8 * h ? (o.y - p.y) * bounce : 0); }
      }
    }
  }
  // The knees give, the back stays over the hips until they are on the canvas, then he tips over.
  sink(h, t) {
    const P = this.p, k = clamp((0.62 - t) / 0.25, 0, 1); if (k <= 0) { if (!this.released) { this.released = true; for (const [i, s] of [[2, 1.5], [1, 1.1], [3, 1.1], [6, 1.1], [0, 0.25]]) this.o[i].addScaledVector(this.go, -s * h); } return; }
    const want = b1.copy(P[0]).addScaledVector(this.go, 0.03 + 0.1 * t); want.y = P[0].y + this.len[0];
    b2.copy(want).sub(P[1]).multiplyScalar(0.09 * k); P[1].add(b2); P[3].add(b2); P[6].add(b2);
    P[0].y += 4.6 * h * h * k; P[1].y += 5 * h * h * k; // the thighs still fight it
    for (const i of [11, 14]) { this.o[i].x += (P[i].x - this.o[i].x) * 0.5; this.o[i].z += (P[i].z - this.o[i].z) * 0.5; }
  }
  // Turns everything about the upright line through the hips until the whole turn is spent; the legs still carry him.
  whirl(h) {
    const all = this.style.turn || 0, P = this.p, O = this.o; if (Math.abs(this.angle) >= Math.abs(all)) return;
    const left = 1 - Math.abs(this.angle / all), w = Math.sign(all) * (3.2 + 9.5 * Math.min(1, left * 1.7)) * Math.min(1, 0.35 + this.t1 * 9), c = P[0], ox = c.x - O[0].x, oz = c.z - O[0].z;
    this.angle += w * h;
    for (let i = 1; i < P.length; i++) {
      const rx = P[i].x - c.x, rz = P[i].z - c.z, tx = rz * w * h, tz = -rx * w * h, k = i > 8 ? 0.4 : 0.55;
      P[i].x += (O[i].x + ox + tx - P[i].x) * k; P[i].z += (O[i].z + oz + tz - P[i].z) * k;
    }
    const hold = Math.min(1, left * 2.2); P[0].y += (this.stand0 - 0.05 - 0.12 * (1 - left) - P[0].y) * 0.32 * hold; P[1].y += 11 * h * h * hold; for (const i of [4, 7]) P[i].y += 8 * h * h * hold;
    for (const i of [11, 14]) if (P[i].y < this.rad[i] + 0.02) P[i].y = this.rad[i] + 0.02;
  }
  // Elbows and knees only fold their own way. The hinge turns with the upper part, so this holds in any position.
  joints(firm) {
    const P = this.p;
    for (let n = 0; n < 4; n++) {
      const H = HINGES[n], S = this.hinge[n], q = hq[H[3]], r = P[H[0]], j = P[H[1]], e = P[H[2]];
      b1.copy(S.u).applyQuaternion(q); b2.copy(j).sub(r).normalize(); fq.setFromUnitVectors(b1, b2); b3.copy(S.h).applyQuaternion(q).applyQuaternion(fq); // the hinge as it lies now
      b4.crossVectors(b3, b2); // the way the lower part swings when it folds
      b5.copy(e).sub(j); const out = b5.dot(b3), fold = b5.dot(b4);
      const sure = clamp(b1.dot(b2) + 0.35, 0, 1) * firm, side = out * 0.16 * sure * sure, back = fold < 0.02 ? (0.02 - fold) * 0.5 * sure : 0; // far from where it was learnt the hinge is a guess
      e.addScaledVector(b3, -side * 0.6).addScaledVector(b4, back * 0.6); j.addScaledVector(b3, side * 0.4).addScaledVector(b4, -back * 0.4);
    }
  }
  // Leather that gives and throws the body back.
  ropes(h) {
    const P = this.p, O = this.o, r = this.rope; let far = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], o = O[i];
      for (let a = 0; a < 2; a++) {
        const v = a ? p.z : p.x, lim = (a ? ROPE_Z : ROPE_X) - this.rad[i] * 0.6, pen = Math.abs(v) - lim; if (pen <= 0) continue;
        const s = Math.sign(v), spring = p.y > 0.2 && p.y < 1.75 && i < 13 ? 205 : 700; let nv = v - s * pen * spring * h * h; if (Math.abs(nv) > lim + ROPE_GIVE) nv = s * (lim + ROPE_GIVE);
        if (a) p.z = nv; else p.x = nv;
        if (i < 9 && pen > far) { far = pen; r.x = p.x; r.z = p.z; r.nx = a ? 0 : s; r.nz = a ? s : 0; }
        if (a) o.x += (p.x - o.x) * 0.02; else o.z += (p.z - o.z) * 0.02;
      }
    }
    r.on = far > 0 ? Math.min(ROPE_GIVE, far) : 0; if (far > 0) this.touched = (this.touched || 0) + h;
  }
  // Thrown back by the ropes: the way is lost, the legs do not carry him.
  slack(k) { for (let i = 0; i < 15; i++) { const p = this.p[i], o = this.o[i]; o.x = p.x - (p.x - o.x) * 0.62 * k; o.z = p.z - (p.z - o.z) * 0.62 * k; if (i > 8) { o.x += (p.x - o.x) * 0.5; o.z += (p.z - o.z) * 0.5; } } }
  pull(i, j, len, k) {
    const a = this.p[i], b = this.p[j], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
    const s = ((d - len) / d) * k / (WEIGHT[i] + WEIGHT[j]), wa = s * WEIGHT[i], wb = s * WEIGHT[j];
    a.x += dx * wa; a.y += dy * wa; a.z += dz * wa; b.x -= dx * wb; b.y -= dy * wb; b.z -= dz * wb;
  }
  update(dt) {
    this.t += dt; this.left = Math.min(0.1, this.left + dt);
    while (this.left >= this.h) { this.left -= this.h; if (this.t < 4.5) { for (let i = 0; i < 15; i++) this.was[i].copy(this.p[i]); this.step(this.h); } else this.was.forEach((w, i) => w.copy(this.p[i])); }
    // Drawn between two steps, so slow motion runs smoothly.
    const b = this.b, P = this.now, k = this.left / this.h, hips = b['DEF-hips']; for (let i = 0; i < 15; i++) P[i].lerpVectors(this.was[i], this.p[i], k);
    a1.copy(P[0]); hips.parent.worldToLocal(a1); hips.position.copy(a1); hips.updateMatrixWorld(true);
    this.frame(P, 9, 12, 0, 1, lowQ).multiply(this.up0); this.frame(P, 3, 6, 0, 1, highQ).multiply(this.ch0);
    for (let i = 0; i < 4; i++) setWorldQ(b[BACK[i]], midQ.slerpQuaternions(lowQ, highQ, i / 3).multiply(this.q0[i]));
    aimBone(b['DEF-neck'], b['DEF-head'], P[2]);
    for (let i = 0; i < 8; i++) aimBone(b[JOINTS[LIMBS[i][0]]], b[JOINTS[LIMBS[i][1]]], P[LIMBS[i][1]]);
    // Toes and gloves rest on the canvas, never in it.
    for (let i = 0; i < 2; i++) { const l = this.m.legsOf[i], toe = b['DEF-toe' + l.s]; if (toe) this.above(l.foot, at(toe, b1), 0.045); }
    for (const s in this.m.armsOf) { const H = this.m.armsOf[s].hand; worldQ(H, fq); b1.set(0, 0.17, 0).applyQuaternion(fq).add(at(H, b2)); this.above(H, b1, 0.1); }
  }
  // Turns a hand or foot up until its far end `tip` is at least `min` high.
  above(bone, tip, min) {
    if (tip.y >= min) return;
    at(bone, b2); const len = b3.copy(tip).sub(b2).length(), y = clamp(min - b2.y, -len, len); if (len < 1e-3) return;
    b4.copy(b3).setY(0); const flat = b4.length() || 1e-3; b4.multiplyScalar(Math.sqrt(Math.max(0, len * len - y * y)) / flat).setY(y);
    turnBone(bone, midQ.setFromUnitVectors(b3.normalize(), b4.normalize()));
  }
}
