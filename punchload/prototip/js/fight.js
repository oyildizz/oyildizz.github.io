// The fight: duel, crowd waves and the prologue final. Logic coordinates: lx = screen right, lz = into the screen.
// World coordinates mirror x (the camera looks down +z, so screen right is -x).
import { THREE, Ring, FaceOff, facePicture, drawHidden, makeFighter, preloadBody, slowMo, view } from './engine.js';
import { TUNE, punchPower, playerHealth, rivalHealth, CARDS, T, levelInfo, GLOVES, WEAPONS, SKILLS, gearPower, passLook, RIVAL_BODY, crowdLooks, rivalLook, playerLook } from './data.js';
import { sfx } from './sfx.js';
import { Director, Tape, FINISHERS, fallStyle } from './finishers.js';
export { FINISHERS };

const R = TUNE.rival;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wx = (lx) => -lx;

const makeRival = (id, model, glove) => { const r = rivalLook(id, model); return makeFighter(r.name, { ...r.opts, glove }); };

const FACE_TIME = 2.3; // seconds of the face-off picture
let faceOff = null;
let ring = null;
export function getRing() { if (!ring) ring = new Ring(); return ring; }
const director = (r) => r.director || (r.director = new Director(r)); // made with the ring, so its shaders are ready long before the last blow
let warmed = null; // kept: throwing it away would throw its shaders away too
// Everything a first fight would otherwise prepare while the player waits, one piece at a time.
export async function warmUp(model, opts, others) {
  const r = getRing(), breath = () => new Promise((res) => setTimeout(res, 30));
  await r.build(); director(r);
  const f = warmed = await makeFighter(model, opts);
  faceOff = faceOff || new FaceOff();
  for (const [scene, camera, look] of [[r.scene, r.camera, r.look], [faceOff.scene, faceOff.camera], ...others]) {
    camera.position.set(0, 1.4, -5); camera.lookAt(0, 1.2, 0);
    scene.add(f.root); drawHidden(scene, camera, look); f.root.removeFromParent();
    await breath();
  }
  facePicture(f);
}

// Crowd fights carry the gun only when the player took the gun booster on the brief.
const gunTakenOf = (o) => o.gunTaken !== false;

export class Fight {
  // opts: { level, save, prologue, onEnd(result) , ui }
  constructor(opts) {
    this.o = opts; this.ui = opts.ui; this.save = opts.save;
    this.info = opts.prologue ? prologueInfo() : levelInfo(opts.level);
    this.skill = opts.prologue ? null : SKILLS.find((k) => k.id === opts.save.skill) || SKILLS[0]; this.skillGrow = this.skill ? gearPower(opts.save, this.skill.id) : 1;
    this.skillCd = TUNE.skill.first; this.skillT = 0; this.ammoMax = 0;
    this.t = 0; this.state = 'loading'; this.enemies = []; this.cards = []; this.picked = false;
    this.stats = { dmg: 0, hits: 0, swings: 0, maxCombo: 0, combo: 0, punchKo: 0, kicks: 0 };
    this.input = { x: 0, z: 0, attack: false, dash: false, kick: false, skill: false };
    this.waveIndex = 0; this.pending = []; this.spawned = 0;
    this.excite = 0.2; this.timeScale = 1;
    this.lastBreath = null; this.lastBreathUsed = false; this.revived = false;
    this.camPos = new THREE.Vector3(0, 7, -9.5); this.camLook = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
  }

  async start() {
    const r = getRing();
    this.ring = r;
    await r.build(); this.show = director(r); this.show.stop();
    const s = this.save;
    const pro = !!this.info.prologue;
    const glove = pro ? GLOVES[0] : GLOVES.find((g) => g.id === s.glove) || GLOVES[0];
    const weapon = pro ? WEAPONS.find((w) => w.id === 'machine_gun') : WEAPONS.find((w) => w.id === s.weapon) || WEAPONS[0];
    this.glove = glove; this.weapon = weapon;
    this.gunPower = pro ? 1 : gearPower(s, weapon.id);
    const model = pro ? 'FighterA' : s.model || 'FighterA';
    const look = pro ? null : passLook(s);
    const p = await makeFighter(model, { ...playerLook(pro ? null : s), glove: look ? look.glove : null, gearTint: !!look, gear: glove.icon, gun: weapon.icon, gunOn: false, robe: look && look.robe, trim: look && look.trim, band: look && look.band, robeOn: false });
    const st = pro ? { stamina: 4, speed: 4, power: 4, agility: 4, accuracy: 4 } : s.stats;
    this.player = this.makeActor(p, {
      side: 'player', hp: playerHealth(st.stamina) + (pro ? 78 : 0),
      speed: TUNE.playerSpeed * (1 + st.speed * 0.02),
      power: punchPower(pro ? { stats: st, level: 40 } : s, glove) * (pro ? 3 : 1),
    });
    this.player.lx = 0; this.player.lz = -2.4;
    // Ring duels are fists only; guns come out in the cage (crowd) and the prologue.
    this.ammo = this.info.prologue ? 60 : this.info.type === 'crowd' && gunTakenOf(this.o) ? weapon.ammo : 0;
    this.ammoMax = this.ammo;
    if (this.ammo > 0) p.holdGun(weapon.icon); // carried from the bell until it is empty
    this.r.scene.add(p.root);
    // Ringside crew.
    try {
      const [ref, coach] = await Promise.all([makeFighter('Referee'), makeFighter('Coach')]);
      ref.gloves.forEach((g) => (g.visible = false)); coach.gloves.forEach((g) => (g.visible = false));
      ref.setBase('Idle_Loop'); coach.setBase('Idle_Talking_Loop');
      ref.root.position.set(wx(-12.6), -0.6, 7.6); ref.face(Math.PI * 0.85, true);
      // The referee works inside the ring in a duel; the coach shouts from the far corner, where the camera sees him.
      this.ref = this.info.type === 'crowd' || this.info.prologue ? null : { f: ref, x: wx(-3), z: 4.6 };
      if (this.ref) ref.root.position.set(this.ref.x, 0, this.ref.z);
      coach.root.position.set(wx(-6.4), -0.6, 7.7); coach.face(Math.PI * 0.85, true);
      this.crew = [ref, coach]; this.crew.forEach((c) => this.r.scene.add(c.root));
    } catch (e) { this.crew = []; }
    const I = this.info;
    if (I.type === 'crowd' || I.prologue) {
      this.waves = I.waves.map((w) => w);
      // Everyone who will step in is loaded now, so nobody arrives late in a wave.
      const crowd = crowdLooks(I.city || 0);
      const who = [...crowd.normal, ...crowd.fast, ...crowd.armored, ...(I.bossLook ? [I.bossLook] : [])];
      await Promise.all(who.map((id) => preloadBody(RIVAL_BODY[id])));
      this.queueWave(0);
    } else {
      await this.spawnRival();
    }
    r.setScreens(I.prologue ? T('game.prologue.sign') : T('league.' + I.league), I.type === 'crowd' ? T('brief.rule.crowd.title').replace('Kural: ', '') : I.rivalName);
    r.setCity((I.league || I.city || 0) % 5, I.prologue ? T('game.prologue.sign') : T('league.' + I.league));
    let foes = this.rival ? [this.rival.f] : [];
    if (I.type === 'crowd') {
      const c = crowdLooks(I.city || 0);
      foes = await Promise.all([c.normal[0], c.fast[0], c.armored[0]].map((id) => makeRival(id, null, 0x1C1B22)));
      foes.forEach((f, i) => { f.setBase('Guard', 1); f.update(i * 0.8); });
    }
    if (this.gone) { foes.forEach((f) => f.dispose()); this.dispose(); return; }
    r.activate((dt, rdt) => this.update(dt, rdt));
    this.placeCamera(true);
    this.state = 'intro'; this.t = 0;
    this.ui.onIntro(this);
    // Ring entrance from the Arena Pass: ring duels only, never the prologue or a crowd level.
    const ent = s.set && s.set.worn ? s.set.worn.entrance : -1;
    this.entrance = !I.prologue && I.type !== 'crowd' && ent >= 0;
    this.face = !I.prologue;
    if (this.entrance) { this.player.f.setRobe(true); if (this.ui.entrance) this.ui.entrance(this, ent); sfx.crowd(0.6); }
    if (this.face) { faceOff = faceOff || new FaceOff(); faceOff.enter(this.player.f, foes); }
    sfx.crowd(0.5);
  }

  get r() { return this.ring; }

  makeActor(f, o) {
    f.setBase('Guard', 1); // on guard from the first picture, the ring introduction included
    return {
      f, side: o.side, hp: o.hp, max: o.hp, speed: o.speed || 3, power: o.power || 1,
      lx: 0, lz: 0, vx: 0, vz: 0, yaw: 0, state: 'idle', st: 0, busy: 0, combo: 0, comboT: 0, queued: false,
      iframes: 0, dashCd: 0, kickCd: 0, shotCd: 0, guard: false, dazed: 0, stun: 0, kind: o.kind || 'normal',
      ai: o.ai || null, dead: false, contactAt: -1, contact: null, dashT: 0, dashDir: [0, 0], shield: 0, entering: 0,
    };
  }

  async spawnRival() {
    const I = this.info;
    const f = await makeRival(I.rivalLook, I.rivalModel, 0x1C1B22);
    const boss = I.type === 'champion', mini = I.type === 'mini_boss';
    const hp = rivalHealth(I, this.save);
    const a = this.makeActor(f, { side: 'rival', hp, speed: R.speed * (boss ? 1.12 : mini ? 1.06 : 1), power: I.diff * (boss ? 1.25 : mini ? 1.12 : 1), kind: boss ? 'boss' : mini ? 'mini' : 'normal' });
    a.adv = boss || mini || I.league >= 2;
    a.lx = 0; a.lz = 2.6; a.ai = { s: 'approach', t: 0, plan: [], dashCd: 2 };
    this.r.scene.add(f.root);
    this.enemies.push(a);
    this.rival = a; a.look = I.rivalLook;
  }

  queueWave(i) {
    const w = this.waves[i];
    this.pending = [];
    for (let k = 0; k < (w.normal || 0); k++) this.pending.push('normal');
    for (let k = 0; k < (w.fast || 0); k++) this.pending.splice(1 + k * 2, 0, 'fast');
    for (let k = 0; k < (w.armored || 0); k++) this.pending.push('armored');
    if (w.boss) this.pending.push('boss');
    this.waveIndex = i; this.waveTotal = this.pending.length; this.spawnT = 0.2;
    if (i > 0) this.ui.banner(w.boss ? T('game.wave.boss') : T('game.wave', i + 1), w.boss ? 'gold' : '');
  }

  async spawnCrowdEnemy(kind) {
    const I = this.info;
    const isBoss = kind === 'boss';
    const looks = isBoss ? [I.bossLook] : crowdLooks(I.city || 0)[kind];
    const look = looks[this.spawned++ % looks.length];
    const f = await makeRival(look, null, isBoss ? 0x8E1418 : 0x1C1B22);
    const base = (I.prologue ? 66 : I.hp) * I.diff;
    const hp = Math.round(isBoss ? I.bossHp : kind === 'armored' ? base * 1.8 : kind === 'fast' ? base * 0.8 : base);
    const a = this.makeActor(f, { side: 'rival', hp, kind, speed: R.speed * (kind === 'fast' ? 1.45 : kind === 'armored' ? 0.8 : 0.95) * (isBoss ? 1.2 : 1), power: I.diff * (kind === 'armored' ? 1.2 : 0.8) * (isBoss ? 1.6 : 1) });
    a.look = look;
    // Enter from the ring corners away from the player.
    const corners = [[-9.5, 5], [9.5, 5], [-9.5, -5], [9.5, -5], [0, 5.5]];
    corners.sort((c1, c2) => dist2(c2[0], c2[1], this.player.lx, this.player.lz) - dist2(c1[0], c1[1], this.player.lx, this.player.lz));
    const c = corners[Math.floor(Math.random() * 2)];
    a.lx = c[0]; a.lz = c[1]; a.entering = 0.6;
    a.ai = { s: 'approach', t: rand(0, 0.5), plan: [], dashCd: 3 };
    a.adv = isBoss;
    f.setBase('Guard', 1, 0); f.root.position.set(wx(a.lx), 0, a.lz); f.update(0.001); // in the picture for the first time already on guard
    this.r.scene.add(f.root);
    this.enemies.push(a);
    if (isBoss) { this.rival = a; this.ui.bossIn(a, I.bossName); }
  }

  // ---------- main update ----------
  update(dt, rdt) {
    this.t += dt;
    const P = this.player;
    // A press waits a moment for its turn and is then forgotten.
    for (const k of ['dash', 'kick', 'skill']) { const v = this.input[k]; this.input[k] = !v || this.state !== 'fight' ? false : v === true ? TUNE.pressKeep : v > rdt ? v - rdt : false; }
    if (this.state === 'intro') {
      if (this.face) {
        faceOff.update(rdt);
        if (this.t < FACE_TIME) return;
        faceOff.leave(); this.face = false;
        this.player.f.face(0, true); if (this.rival) this.rival.f.face(Math.PI, true);
        view.scene = this.r.scene; view.camera = this.r.camera; view.look = this.r.look; this.r.ground();
        this.ui.onRing(); sfx.swing();
        this.t = 1.5; // the ring introduction only keeps its last second
      }
      this.introCam(rdt);
      this.animate(dt);
      if (this.t > 2.6) this.go();
      return;
    }
    if (this.state === 'cards' || this.state === 'paused' || this.state === 'revive') { this.animate(0); if (this.state === 'revive') this.player.f.update(rdt); this.placeCamera(false, rdt); return; } // the fallen body still comes to rest
    if (this.state === 'fight') {
      this.clock += rdt; // real fight time: pauses and skill cards do not count
      this.playerUpdate(dt);
      for (const e of this.enemies) if (!e.dead) this.enemyUpdate(e, dt);
      this.separate();
      this.skillUpdate(dt);
      this.spawnUpdate(dt);
      this.lastBreathUpdate(rdt);
      this.checkCards();
      if (this.info.prologue) this.prologueUpdate(dt);
    } else if (this.state === 'finisher') { this.finisherUpdate(rdt); return;
    } else if (this.state === 'won' || this.state === 'lost' || this.state === 'fall') {
      this.endUpdate(dt);
    }
    this.animate(dt);
    if (this.state === 'fight') this.record();
    this.fxUpdate(rdt);
    if (this.gunDrop > 0 && this.ammo < 1) { this.gunDrop -= dt; if (this.gunDrop <= 0) this.player.f.hideGun(); }
    if (this.state === 'won') this.show.rest(rdt);
    this.placeCamera(false, rdt);
    this.excite = Math.max(0.15, this.excite - dt * 0.15);
    this.r.crowdBounce(this.t, this.excite);
    this.ui.hud(this);
  }

  go() {
    if (this.entrance) { this.player.f.setRobe(false); this.entrance = false; }
    this.state = 'fight'; this.t = 0; this.clock = 0;
    this.ui.banner(this.info.prologue ? T('game.prologue.level') : this.info.type === 'crowd' ? T('game.wave', 1) : T('fight.button.attack') + '!', '');
    sfx.bell();
  }

  animate(dt) {
    const all = [this.player, ...this.enemies];
    for (const a of all) {
      a.f.root.position.set(wx(a.lx), 0, a.lz);
      a.f.update(dt);
    }
    if (this.state !== 'finisher') this.refStep(dt);
    this.stage(dt);
    if (this.crew) for (const c of this.crew) c.update(dt);
  }

  // What the ring needs to know about the fight: where feet press the canvas, where to put the shadow and the focus.
  stage(dt) {
    const r = this.r, feet = this.feet || (this.feet = Array.from({ length: 10 }, () => new THREE.Vector3())); let n = 0;
    const near = (a) => dist2(a.lx, a.lz, this.player.lx, this.player.lz);
    const all = [this.player.f, ...this.enemies.slice().sort((a, b) => near(a) - near(b)).map((e) => e.f), ...(this.ref ? [this.ref.f] : [])];
    for (const f of all) for (const s of ['L', 'R']) { const b = f.bones['DEF-foot' + s]; if (b && n < 10) { const p = feet[n++].setFromMatrixPosition(b.matrixWorld), u = b.userData; if (p.y > 0.17) u.up = true; else if (u.up && p.y < 0.14) { u.up = false; r.bits.dust(p.x, p.z, f === this.player.f && this.player.dashT > 0 ? 5 : 2); } } }
    r.canvas.press(feet, n);
    for (const a of [this.player, ...this.enemies]) { const m = a.f.motion; if (!m.fall) a.down = false; else if (!a.down) { const p = this.hipAt || (this.hipAt = new THREE.Vector3()); p.setFromMatrixPosition(a.f.bones['DEF-hips'].matrixWorld); if (p.y < 0.36) { a.down = true; r.bits.dust(p.x, p.z, 16); this.shake = Math.max(this.shake || 0, 0.22); } } }
    r.bits.update(this.state === 'finisher' ? Math.max(dt, this.show.rdt * 0.6) : dt, this.landed || (this.landed = (x, z, size) => r.canvas.drip(x, z, size)));
    // A streak behind each of the nearest gloves that is on its way.
    for (let i = 0; i < r.streaks.length; i++) {
      const f = all[i], m = f && f.motion, a = m && m.aim, S = r.streaks[i]; if (!f || f === (this.ref && this.ref.f)) { S.mesh.visible = false; continue; }
      const limb = a ? a.limb : S.limb || 'R', b = f.bones[limb === 'K' ? 'DEF-footR' : 'DEF-hand' + limb], fresh = !!a && (a !== S.last || S.limb !== limb); if (a) S.limb = limb; S.last = a;
      const p = this.gloveAt || (this.gloveAt = new THREE.Vector3()); p.setFromMatrixPosition(b.matrixWorld); S.update(p.x, p.y, p.z, dt, !!a && a.t < a.at + 0.1, fresh);
    }
    // Skin gets wetter as the fight goes on.
    const wet = Math.min(1, (this.clock || 0) / 60); for (const f of all) { if (!f.wetMats) { f.wetMats = []; const q = f.person; if (q && q.mat) f.wetMats.push([q.mat, 0.7]); else f.root.traverse((o) => { if (o.material && o.material.userData && o.material.userData.u) f.wetMats.push([o.material, 0.52]); }); } for (const m of f.wetMats) m[0].roughness = m[1] - 0.17 * wet; }
    if (this.focus) r.follow(this.focus.x, this.focus.z);
    const L = r.look, d = r.camera.position.distanceTo(this.camLook), k = 1 - Math.exp(-4 * dt);
    L.near += (d + 3 - L.near) * k; L.far += (d + 13 - L.far) * k;
    const P = this.player, low = this.state === 'fight' ? clamp(1 - P.hp / P.max / 0.3, 0, 1) * (0.55 + 0.45 * Math.sin(this.t * 5)) : 0;
    this.sting = Math.max(0, (this.sting || 0) - dt * 3.2); L.hurt += (Math.max(low * 0.6, this.sting) - L.hurt) * Math.min(1, dt * 14);
    r.canvas.u.wet.value = Math.min(1, (this.clock || 0) / 70);
  }

  // The referee keeps to the far side of the two fighters, a little to the side, and walks along as they move.
  refStep(dt) {
    const R = this.ref; if (!R || !this.rival || !dt) return;
    const P = this.player, turn = this.camTurn || 0, mx = (wx(P.lx) + wx(this.rival.lx)) / 2, mz = (P.lz + this.rival.lz) / 2;
    let gx = mx - Math.sin(turn) * 2.7 + Math.cos(turn) * 1.5, gz = mz + Math.cos(turn) * 2.7 + Math.sin(turn) * 1.5;
    gx = clamp(gx, -TUNE.arenaX, TUNE.arenaX); gz = clamp(gz, -TUNE.arenaZ, TUNE.arenaZ);
    // Never in the way of a fighter, whatever corner they are in.
    for (const a of [P, this.rival]) { const dx = gx - wx(a.lx), dz = gz - a.lz, d = Math.hypot(dx, dz) || 1; if (d < 1.5) { gx += dx / d * (1.5 - d); gz += dz / d * (1.5 - d); } }
    const dx = gx - R.x, dz = gz - R.z, d = Math.hypot(dx, dz);
    if (d > 0.9) R.go = true; else if (d < 0.12) R.go = false;
    if (R.go) { const s = Math.min(d, Math.min(2.6, 0.7 + d * 1.2) * dt); R.x += dx / d * s; R.z += dz / d * s; }
    R.f.root.position.set(R.x, 0, R.z);
    R.f.setBase(R.go ? 'Jog_Fwd_Loop' : 'Idle_Loop', R.go ? 0.7 : 1, 0.3);
    R.f.face(R.go && d > 0.5 ? Math.atan2(dx, dz) : Math.atan2(mx - R.x, mz - R.z));
  }

  introCam(dt) {
    const tgt = this.rival || this.enemies[0] || this.player;
    const k = Math.min(1, this.t / 2.6);
    const ang = -0.9 + k * 0.9;
    const cx = wx(tgt.lx) + Math.sin(ang) * 4.2, cz = tgt.lz - Math.cos(ang) * 4.2;
    const pos = new THREE.Vector3(cx, 1.7 + k * 2.5, cz);
    if (k > 0.75) { const m = (k - 0.75) / 0.25; this.camGoal(this.tmp); pos.lerp(this.tmp, m * m); }
    this.r.camera.position.copy(pos);
    this.camPos.copy(pos);
    this.camLook.set(wx(tgt.lx), 1.25, tgt.lz);
    if (k > 0.75) this.camLook.lerp(this.focus, (k - 0.75) / 0.25);
    this.r.camera.lookAt(this.camLook);
    for (const e of this.enemies) e.f.face(Math.atan2(wx(this.player.lx - e.lx), this.player.lz - e.lz));
  }

  // Beside the two fighters rather than behind the player, so every punch and its landing can be seen. The camera turns
  // slowly with the fight but always looks into the hall; the stick follows it (see playerUpdate).
  camGoal(out, dt = 0) {
    const P = this.player, t = this.nearestEnemy(P, 99), crowd = this.enemies.length > 1 || this.pending.length > 0;
    let dx = 0, dz = 0;
    if (t) { dx = t.lx - P.lx; dz = t.lz - P.lz; }
    const d = Math.min(8, Math.hypot(dx, dz)), k = 0.5 * Math.min(1, 7 / Math.max(7, Math.hypot(dx, dz)));
    this.focus = this.focus || new THREE.Vector3();
    this.focus.set(wx(P.lx + dx * k), 0.98, P.lz + dz * k);
    if (this.camTurn === undefined) this.camTurn = -0.7;
    if (t && d > 0.4) {
      const line = Math.atan2(dx, dz), most = crowd ? 0.4 : 0.8;
      let want = this.camTurn, gap = 9;
      for (const side of [-Math.PI / 2, Math.PI / 2]) {
        const a = Math.atan2(Math.sin(line + side), Math.cos(line + side)), c = Math.abs(a) > Math.PI / 2 + 0.3 ? Math.sign(a) * most : clamp(a, -most, most);
        const g = Math.abs(c - this.camTurn) + Math.abs(a - c) * 0.25; if (g < gap) { gap = g; want = c; }
      }
      this.camTurn += clamp(want - this.camTurn, -1, 1) * (1 - Math.exp(-1.6 * dt));
    }
    const back = (crowd ? 4.7 : 2.85) + d * 0.42, up = (crowd ? 2.7 : 1.5) + d * 0.16;
    return out.set(this.focus.x + Math.sin(this.camTurn) * back, up, this.focus.z - Math.cos(this.camTurn) * back);
  }

  placeCamera(instant, dt = 0.016) {
    const P = this.player;
    if (!P) return;
    const goal = this.camGoal(this.tmp, instant ? 0 : dt), look = this.lookTmp || (this.lookTmp = new THREE.Vector3());
    look.copy(this.focus);
    if (this.state === 'won' || this.state === 'fall') {
      // Close shot on the winner (or the falling player).
      const yaw = P.f.yaw;
      const far = this.state === 'won' ? 4.1 : 3.4, high = this.state === 'won' ? 1.42 : 1.2; // room for the raised hands
      goal.set(wx(P.lx) + Math.sin(yaw) * far, 1.8, P.lz + Math.cos(yaw) * far);
      look.set(wx(P.lx), high, P.lz);
    }
    const k = instant ? 1 : 1 - Math.exp(-5 * dt);
    this.camPos.lerp(goal, k); this.camLook.lerp(look, k);
    this.r.camera.position.copy(this.camPos);
    if (this.shake > 0) { this.shake -= dt; const s = this.shake * 0.3; this.r.camera.position.x += rand(-s, s); this.r.camera.position.y += rand(-s, s); }
    this.r.camera.lookAt(this.camLook);
  }

  nearestEnemy(from, maxD) {
    let best = null, bd = maxD * maxD;
    for (const e of this.enemies) {
      if (e.dead || e.entering > 0.3) continue;
      const d = dist2(e.lx, e.lz, from.lx, from.lz);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ---------- player ----------
  playerUpdate(dt) {
    const P = this.player, inp = this.input, f = P.f;
    P.busy = Math.max(0, P.busy - dt); P.iframes = Math.max(0, P.iframes - dt);
    P.dashCd = Math.max(0, P.dashCd - dt); P.kickCd = Math.max(0, P.kickCd - dt); P.shotCd = Math.max(0, P.shotCd - dt);
    P.comboT -= dt; if (P.comboT <= 0) P.combo = 0;
    this.stats.comboT = (this.stats.comboT || 0) - dt; if (this.stats.comboT <= 0) this.stats.combo = 0;
    if (P.stun > 0) { P.stun -= dt; return; }
    // Contact of a running strike.
    if (P.contact && this.t >= P.contactAt) { this.resolvePlayerHit(P.contact); P.contact = null; }
    // Dash.
    if (P.dashT > 0) {
      P.dashT -= dt;
      const sp = TUNE.dash.dist / TUNE.dash.time;
      P.lx += P.dashDir[0] * sp * dt; P.lz += P.dashDir[1] * sp * dt;
      this.bound(P);
      return;
    }
    const cs = Math.cos(this.camTurn || 0), sn = Math.sin(this.camTurn || 0); // the stick is read as the camera sees it
    const mx = inp.x * cs + inp.z * sn, mz = inp.z * cs - inp.x * sn, mag = Math.hypot(mx, mz);
    this.stepIn(P, dt);
    const target = this.nearestEnemy(P, 12);
    // Facing: toward the nearest enemy when close or attacking, otherwise toward the move.
    if (inp.dash && P.dashCd <= 0 && !this.mods.noDash) {
      inp.dash = false;
      let dx = mx, dz = mz;
      if (mag < 0.2) { if (target) { dx = target.lx - P.lx; dz = target.lz - P.lz; } else { dx = Math.sin(P.yawL || 0); dz = Math.cos(P.yawL || 0); } }
      const l = Math.hypot(dx, dz) || 1;
      P.dashDir = [dx / l, dz / l]; P.dashT = TUNE.dash.time; P.iframes = TUNE.dash.iframes;
      P.dashCd = TUNE.dash.cooldown * (this.mods.lightStep ? 0.7 : 1) * (1 - (this.info.prologue ? 4 : this.save.stats.agility) * 0.015);
      P.dashMax = P.dashCd;
      P.dashStrike = this.mods.dashStrike ? 0.9 : 0;
      this.faceDir(P, P.dashDir[0], P.dashDir[1]);
      sfx.whoosh();
      if (P.contact) P.contact = null;
      return;
    }
    if (inp.kick && P.kickCd <= 0 && P.busy <= 0.05) {
      inp.kick = false;
      {
        P.kickCd = TUNE.kick.cooldown; P.busy = TUNE.kick.contact + TUNE.kick.stay * 0.8;
        if (target) this.faceTo(P, target, true);
        f.strike('Mx_Kick', TUNE.kick.contact, TUNE.kick.stay);
        if (target) this.closeIn(P, target, TUNE.kick.contact, 'K', 'body', TUNE.closeKick, TUNE.step);
        P.contact = { type: 'kick' }; P.contactAt = this.t + TUNE.kick.contact;
        this.ui.cooldown('kick', TUNE.kick.cooldown);
      }
    }
    if (inp.attack) {
      if (P.busy <= 0.08) {
        inp.attack = false;
        const reach = TUNE.punchReach * this.glove.reach;
        if (target && Math.sqrt(dist2(target.lx, target.lz, P.lx, P.lz)) <= reach + 0.6) {
          this.faceTo(P, target, true);
          const maxCombo = this.mods.streetFighter ? 4 : 4;
          const p = TUNE.punch[P.combo % maxCombo];
          const spd = this.glove.speed;
          f.strike(p.clip, p.contact / spd, p.stay / spd);
          this.closeIn(P, target, p.contact / spd, p.limb, p.kind, TUNE.closeTo, TUNE.step);
          P.busy = (p.contact + p.stay * 0.55) / spd + (P.combo % maxCombo === 3 ? TUNE.comboRecover : 0);
          P.contact = { type: 'punch', p, idx: P.combo % maxCombo }; P.contactAt = this.t + p.contact / spd;
          P.combo++; P.comboT = TUNE.comboWindow;
          this.stats.swings++;
          sfx.swing();
        } else if (target && this.ammo > 0 && P.shotCd <= 0 && Math.sqrt(dist2(target.lx, target.lz, P.lx, P.lz)) <= TUNE.shot.range) {
          this.shoot(target);
        } else if (!target || this.ammo <= 0) {
          // Swing at the air.
          const p = TUNE.punch[P.combo % 4];
          f.strike(p.clip, p.contact, p.stay); P.busy = p.contact + p.stay * 0.55;
          P.contact = { type: 'punch', p, idx: P.combo % 4 }; P.contactAt = this.t + p.contact;
          P.combo++; P.comboT = TUNE.comboWindow; this.stats.swings++; sfx.swing();
          if (this.ammo <= 0 && target && Math.random() < 0.3) this.ui.float(P, T('game.float.no_ammo'), 'muted');
        } else inp.attack = false;
      }
    }
    // Movement.
    const slowK = P.busy > 0 ? 0.3 : 1;
    let speed = P.speed * slowK * (this.mods.adrenaline && P.hp < P.max * 0.3 ? 1.4 : 1);
    P.lx += mx * speed * dt; P.lz += mz * speed * dt;
    this.bound(P);
    if (P.busy <= 0) {
      if (target && dist2(target.lx, target.lz, P.lx, P.lz) < 30) this.faceTo(P, target);
      else if (mag > 0.15) this.faceDir(P, mx, mz);
    }
    f.setBase('Guard', 1);
    f.motion.woozy = this.lastBreath ? 0.8 : P.hp < P.max * 0.22 ? 0.3 : 0;
  }

  // A strike starts with a step: the feet carry the body to punching distance and the glove is led onto the target.
  closeIn(a, b, time, limb, kind, want, most) {
    const dx = b.lx - a.lx, dz = b.lz - a.lz, d = Math.hypot(dx, dz) || 1, go = clamp(d - want, 0, most);
    a.step = go > 0.02 ? { t: time * 0.92, vx: dx / d * go / (time * 0.92), vz: dz / d * go / (time * 0.92) } : null;
    if (d - go > want + 0.75) return;
    const v = new THREE.Vector3(), bone = b.f.bones[kind === 'body' ? 'DEF-spine002' : 'DEF-head'];
    a.f.motion.strikeAt(limb, time, () => {
      bone.getWorldPosition(v); if (kind !== 'body') v.y += kind === 'up' ? -0.02 : 0.05;
      const ux = a.f.root.position.x - v.x, uz = a.f.root.position.z - v.z, l = Math.hypot(ux, uz) || 1, off = b.guard ? 0.26 : kind === 'body' ? 0.13 : 0.08;
      v.x += ux / l * off; v.z += uz / l * off;
      return v;
    }, kind);
  }
  stepIn(a, dt) {
    const s = a.step; if (!s) return;
    const h = Math.min(dt, s.t); a.lx += s.vx * h; a.lz += s.vz * h; s.t -= dt; if (s.t <= 0) a.step = null;
    this.bound(a);
  }
  // The body's answer to a blow, whatever the head was doing: from `a` onto `b`.
  blow(a, b, kind, power, idx = 0) {
    const d = new THREE.Vector3(b.f.root.position.x - a.f.root.position.x, 0, b.f.root.position.z - a.f.root.position.z);
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    b.f.motion.blow(d, power, kind, idx % 2 ? -1 : 1);
    return d.normalize();
  }
  // Sweat flying off the point of contact, the way the punch went.
  sweat(e, dir, n, heavy) {
    const at = this.hitAt || (this.hitAt = new THREE.Vector3()); e.f.bones['DEF-head'].getWorldPosition(at); at.y += 0.05;
    this.r.bits.sweat(at, dir, n); this.r.bits.flash(at.addScaledVector(dir, -0.12), heavy);
  }

  faceDir(a, dx, dz) { a.yawL = Math.atan2(dx, dz); a.f.face(Math.atan2(wx(dx), dz)); }
  faceTo(a, b, instant) { const dx = b.lx - a.lx, dz = b.lz - a.lz; a.yawL = Math.atan2(dx, dz); a.f.face(Math.atan2(wx(dx), dz), instant); }
  bound(a) { a.lx = clamp(a.lx, -TUNE.arenaX, TUNE.arenaX); a.lz = clamp(a.lz, -TUNE.arenaZ, TUNE.arenaZ); }

  shoot(target) {
    const P = this.player;
    this.faceTo(P, target, true);
    this.ammo--; P.shotCd = this.weapon.rate * (this.mods.rapidFire ? 0.7 : 1);
    P.busy = 0.16;
    // Aim pose: arm out and held while the trigger is pulled, gun in the hand.
    P.f.holdGun(this.weapon.icon);
    P.f.strike('Mx_Cross', 0.06, Math.max(0.3, this.weapon.rate + 0.12));
    P.f.update(0);
    const from = new THREE.Vector3(); P.f.muzzleWorld(from);
    const to = new THREE.Vector3(wx(target.lx) + rand(-0.12, 0.12), rand(1.1, 1.45), target.lz + rand(-0.12, 0.12));
    this.tracer(from, to);
    sfx.shot(this.weapon.icon);
    let dmg = this.weapon.dmg * this.gunPower * (1 + (this.info.prologue ? 4 : this.save.stats.accuracy) * 0.04) * (this.info.prologue ? 3 : 1);
    if (target.kind === 'armored') dmg *= 0.5;
    if (this.mods.lastRounds && this.ammo < 3) dmg *= 2;
    this.damageEnemy(target, dmg, 'shot');
    if (this.ammo === 0) { this.ui.float(P, T('hud.ammo.empty'), 'red'); this.gunDrop = 0.45; }
  }

  // Bullet: a bright slug that flies from the muzzle, a fading trail, a muzzle flash and sparks on impact.
  tracer(a, b) {
    if (!this.fx) this.fx = [];
    const scene = this.r.scene;
    const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(); dir.normalize();
    const add = (o, life, upd) => { scene.add(o); this.fx.push({ o, t: 0, life, upd }); };
    const glow = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
    // Muzzle flash: a star of two crossed cones plus a bright core.
    const flash = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.32, 6, 1, true), glow(0xffc46b, 0.95));
    cone.rotation.x = Math.PI / 2; cone.position.z = 0.16; flash.add(cone);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(0xfff2c8, 1)); flash.add(core);
    flash.position.copy(a); flash.lookAt(b); flash.rotateZ(Math.random() * Math.PI);
    add(flash, 0.06, (f, k) => { f.scale.setScalar(1 + k * 0.6); f.children.forEach((m) => { m.material.opacity = 1 - k; }); });
    // The slug itself.
    const slug = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6), glow(0xffe08a, 1));
    slug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const travel = Math.max(0.05, len / 70);
    slug.position.copy(a);
    add(slug, travel, (o, k) => { o.position.copy(a).addScaledVector(dir, len * k); });
    // Thin trail that fades behind the slug.
    const tg = new THREE.BufferGeometry().setFromPoints([a, b]);
    const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    add(trail, travel + 0.12, (o, k) => { o.material.opacity = 0.55 * (1 - k); });
    // Sparks where it lands.
    this.fx.push({ t: 0, life: travel, upd: (o, k, done) => {
      if (!done) { return; }
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.09), glow(i % 2 ? 0xffd27a : 0xff7a2a, 1));
        sp.position.copy(b);
        const v = new THREE.Vector3(rand(-1, 1), rand(0, 1.2), rand(-1, 1)).addScaledVector(dir, -1.2).normalize().multiplyScalar(rand(2.5, 4.5));
        sp.lookAt(b.clone().add(v));
        add(sp, 0.22, (o2, k2) => { o2.position.addScaledVector(v, 0.016); v.y -= 0.25; o2.material.opacity = 1 - k2; });
      }
    } });
  }

  fxUpdate(dt) {
    if (!this.fx || !this.fx.length) { return; }
    const keep = [];
    for (const f of this.fx.slice()) {
      f.t += dt;
      const k = Math.min(1, f.t / f.life), done = f.t >= f.life;
      if (f.upd) { f.upd(f.o, k, done); }
      if (done) {
        if (f.o) { f.o.removeFromParent(); f.o.traverse((m) => { if (m.geometry) { m.geometry.dispose(); } if (m.material) { m.material.dispose(); } }); }
      } else { keep.push(f); }
    }
    // Effects added during this pass were pushed to this.fx; keep them too.
    const added = this.fx.filter((f) => f.t === 0 && !keep.includes(f));
    this.fx = keep.concat(added);
  }

  resolvePlayerHit(c) {
    const P = this.player;
    const reach = (c.type === 'kick' ? TUNE.kickReach : TUNE.punchReach) * this.glove.reach;
    const yaw = P.yawL || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
    let hitAny = false;
    const targets = this.enemies.filter((e) => !e.dead && e.entering <= 0.3);
    targets.sort((a, b) => dist2(a.lx, a.lz, P.lx, P.lz) - dist2(b.lx, b.lz, P.lx, P.lz));
    for (const e of targets) {
      const dx = e.lx - P.lx, dz = e.lz - P.lz, d = Math.hypot(dx, dz);
      if (d > reach + 0.35) continue;
      if (d > 0.3 && (dx * fx + dz * fz) / d < 0.35) continue;
      hitAny = true;
      if (c.type === 'kick') {
        this.stats.kicks++;
        let dmg = TUNE.kick.dmg * P.power;
        if (e.guard) { e.guard = false; e.f.guard(false); e.dazed = 1.3; e.ai.s = 'dazed'; e.ai.t = 1.3; this.ui.float(e, T('game.float.guard_break'), 'gold'); this.o.onTask && this.o.onTask('kick'); sfx.crack(); }
        if (!e.dazed) sfx.crackSoft();
        this.damageEnemy(e, dmg, 'kick');
        this.push(e, dx / (d || 1), dz / (d || 1), 1.1);
      } else {
        let dmg = c.p.dmg * P.power;
        if (this.mods.ironFist) dmg *= 1.4;
        if (this.skillT > 0 && this.skill.punch) dmg *= this.skill.punch;
        if (this.mods.comboMaster && c.idx === 2) dmg *= 3;
        if (this.mods.onePunch) dmg *= 3;
        if (P.dashStrike > 0) { dmg *= 2; P.dashStrike = 0; this.ui.float(e, T('game.float.dash_strike'), 'teal'); }
        if (this.mods.crowdPleaser) dmg *= 1 + 0.05 * this.mods.crowdPleaser;
        if (e.dazed > 0) dmg *= 1.5;
        if (e.guard) {
          dmg *= R.guardTaken; this.ui.float(e, T('game.float.block'), 'muted'); sfx.block();
        } else {
          sfx.punch(c.idx);
          if (this.mods.stun && Math.random() < 0.2) e.stun = 1;
          if (this.mods.lifeSteal) P.hp = Math.min(P.max, P.hp + dmg * 0.05);
        }
        this.punchCount = (this.punchCount || 0) + 1;
        if (this.mods.shockwave && this.punchCount % 5 === 0) {
          for (const o of targets) if (o !== e && dist2(o.lx, o.lz, P.lx, P.lz) < 9) this.damageEnemy(o, dmg * 0.5, 'punch');
        }
        this.damageEnemy(e, dmg, 'punch', c.idx);
        if (c.idx === 3) this.push(e, dx / (d || 1), dz / (d || 1), 0.8);
      }
      if (this.info.type !== 'crowd' && !this.glove.id.startsWith('chain')) break;
      if (this.glove.id !== 'chain_wrap') break;
    }
    if (hitAny) {
      this.stats.hits++;
      this.stats.combo++; this.stats.comboT = 1.2; this.stats.maxCombo = Math.max(this.stats.maxCombo, this.stats.combo);
      if (this.stats.combo >= 3) this.ui.combo(this.stats.combo);
      if (this.lastBreath) { this.lastBreath.hits++; this.ui.lastBreathHit(this.lastBreath.hits); if (this.lastBreath.hits >= TUNE.lastBreathHits) this.endLastBreath(true); }
      this.shake = 0.08;
    }
  }

  push(e, dx, dz, amount) { e.vx = dx * amount * 6; e.vz = dz * amount * 6; }

  damageEnemy(e, dmg, src, idx = 0) {
    if (e.dead) return;
    dmg = Math.round(dmg);
    e.hp -= dmg; this.stats.dmg += dmg;
    this.ui.float(e, '-' + dmg, src === 'shot' ? 'out gold' : idx === 3 ? 'out big' : 'out');
    this.ui.spark(e, src === 'shot');
    const heavy = src === 'kick' || idx === 3, kind = src === 'kick' ? 'body' : src === 'shot' ? 'straight' : TUNE.punch[idx].kind;
    const dir = this.blow(this.player, e, kind, (src === 'shot' ? 0.35 : [0.8, 1, 1.15, 1.35][idx] || 1) * (e.guard ? 0.35 : 1) / (e.f.tall > 1.03 ? 1.15 : 1), idx);
    // The picture stops for a blink while the glove is in: the blow gets its weight.
    if (src !== 'shot' && !e.guard) { slowMo(0.03, heavy ? 0.1 : idx === 2 ? 0.075 : 0.045); if (src !== 'kick') this.sweat(e, dir, heavy ? 26 : 12, heavy); }
    e.lastBlow = { dir, power: heavy ? 1.35 : idx === 2 ? 1.1 : src === 'shot' ? 0.7 : 0.85, up: idx === 3 && src === 'punch' ? 1 : 0.15, kind, turn: idx % 2 ? -1 : 1 };
    this.excite = Math.min(1, this.excite + 0.06);
    if (e.hp <= 0) { if (src === 'shot' && this.o.onTask) this.o.onTask('gun_ko'); this.knockout(e, src); return; }
    if (!e.guard && e.state !== 'strike') {
      const committed = e.ai && (e.ai.s === 'windup' || e.ai.s === 'strike');
      if (e.ai) this.stagger(e, src);
      // A committed attacker only flashes, so its telegraphed swing keeps playing.
      if (committed) e.f.flash = 0.1;
      else { e.f.flash = 0.12; if (!e.guard) e.f.release(0.08); if (src === 'punch') this.push(e, dir.x * -1, dir.z, 0.12 + idx * 0.05); }
    } else { e.f.flash = 0.08; if (e.ai && e.guard && src !== 'kick') this.stagger(e, src); }
  }

  stagger(e, src) {
    // Same rule as the game's rival brain: a hit never cancels a started attack and never freezes the rival.
    // Hits close together build up; at the poise limit the rival counters at once.
    const ai = e.ai, crowd = this.info.type === 'crowd' || this.info.prologue;
    ai.hits = this.t - (ai.lastHitT ?? -9) <= R.poiseWindow ? (ai.hits || 0) + 1 : 1;
    ai.lastHitT = this.t;
    if (ai.s === 'dazed') { ai.hits = 0; return; }
    if (ai.s === 'windup' || ai.s === 'strike') return;
    if (!crowd && ai.hits >= R.poiseHits) { this.counter(e); return; }
    if ((ai.s === 'approach' || ai.s === 'retreat') && !crowd && Math.random() < R.guardOnHit) {
      ai.s = 'guard'; ai.t = rand(R.guardMin, R.guardMax); e.guard = true; e.f.guard(true);
    }
  }

  counter(e) {
    const ai = e.ai;
    ai.hits = 0;
    if (e.guard) { e.guard = false; e.f.guard(false); }
    ai.plan = e.kind === 'boss' || e.adv ? ['jab', 'cross'] : ['cross'];
    ai.s = 'windup'; ai.t = R.counterWindUp;
    this.windupAnim(e, ai.plan[0]);
  }

  knockout(e, src) {
    e.dead = true; e.hp = 0; e.contact = null; e.guard = false;
    const last = !this.info.prologue && (e === this.rival || this.info.type !== 'crowd' || (this.waveIndex + 1 >= this.waves.length && !this.pending.length && !this.spawning && this.enemies.every((x) => x.dead)));
    if (!last) { const b = e.lastBlow || { dir: new THREE.Vector3(0, 0, 1), power: 1, up: 0.2 }, style = fallStyle(b), v = b.dir.clone().multiplyScalar(2.6 * b.power * (style && style.kind === 'fold' ? 0.5 : 1)); v.lift = 2 * b.up; e.f.ko(v, style); }
    if (src !== 'shot') { this.stats.punchKo++; this.o.onTask && this.o.onTask('punch_ko'); }
    this.excite = 1;
    sfx.ko();
    if (this.mods.crowdPleaser) this.mods.crowdPleaser++;
    if (this.info.type === 'crowd' && !this.info.prologue) {
      if (src !== 'shot' && this.ammoMax > 0 && Math.random() < 0.25) { const n = 6; this.ammo = Math.min(this.ammoMax, this.ammo + n); this.ui.float(this.player, T('game.float.ammo', n), 'gold'); }
      if (!last) setTimeout(() => { e.f.root.visible = false; }, 2600);
    }
    if (last) this.win(e);
  }

  // The last rival is hit: the director shows how he goes down (finishers.js), then the winner is seen.
  win(e) {
    if (this.lastBreath) { this.lastBreath = null; this.ui.lastBreath(null, true); } // the winning blow ends it too
    if (this.wall) this.dropWall();
    if (!e) { this.crown(); return; }
    this.player.contact = null; this.player.step = null; this.endT = 0; slowMo(1, 0);
    const D = this.show, crowd = this.info.type === 'crowd', b = e.lastBlow || { dir: new THREE.Vector3(0, 0, 1), power: 1, up: 0.2, kind: 'straight', turn: 1 };
    e.step = null; e.vx = e.vz = 0; this.state = 'finisher';
    for (const x of this.enemies) if (x !== e) { if (x.dead) x.f.root.visible = false; else { x.contact = null; x.step = null; x.entering = 0; x.guard = false; x.f.guard(false); x.f.setBase('Guard', 1); } }
    const others = this.enemies.filter((x) => x !== e && !x.dead).map((x) => ({ f: x.f, move: (wX, z) => { x.lx = -wX; x.lz = z; x.f.root.position.set(wX, 0, z); } }));
    if (this.ref) others.push({ f: this.ref.f, move: (wX, z) => { const q = this.ref; q.x = wX; q.z = z; q.f.root.position.set(wX, 0, z); q.f.setBase('Idle_Loop', 1, 0.05); } });
    const tape = this.tape && this.tape.foe === e && this.tape.n > 4 ? this.tape : null; if (tape) tape.take(this.t);
    D.play({ winner: this.player, rival: e, others, layer: this.ui.fx, word: T('game.banner.knockout'), tape, hitAt: this.t, tints: this.save.finTint }, b, this.save.finisher || null); this.finisher = D.id;
    const hud = document.getElementById('hud'); if (hud) hud.classList.add('over');
    if (crowd) this.excite = 1;
  }
  finisherUpdate(rdt) {
    const D = this.show, dt = D.tick(rdt); this.t += dt; this.shake = 0;
    const P = this.player, back = D.retreat(dt); if (back) { P.lx += D.to.x * back; P.lz -= D.to.z * back; this.bound(P); }
    this.animate(dt); if (D.tape && !D.played) D.tape.take(this.t);
    this.fxUpdate(rdt); this.r.crowdBounce(this.t, this.excite);
    D.after(this.excite); this.ui.hud(this);
    if (D.done) this.crown();
  }
  // Cut to the winner.
  crown() {
    const D = this.show; if (D.on && D.skipped) for (let i = 0; i < 30; i++) D.cast.rival.f.update(0.05); // skipped: he is down by now
    D.end(); const P = this.player; this.state = 'won'; this.endT = 0; this.excite = 1; this.shake = 0;
    P.f.release(0.05); P.f.face(Math.atan2(wx(-P.lx * 0.1), -1), true); P.f.victory(); this.placeCamera(true); sfx.crowd(1); sfx.cheer();
  }
  // Only the triple take needs to look back.
  record() {
    if ((window.__finisher || this.save.finisher) !== 'uc_aci') return; const e = this.nearestEnemy(this.player, 99); if (!e) return;
    if (!this.tape || this.tape.foe !== e) { this.tape = new Tape(this.player.f, e.f); this.tape.foe = e; } this.tape.take(this.t);
  }

  // ---------- enemies ----------
  enemyUpdate(e, dt) {
    const P = this.player, ai = e.ai;
    if (e.entering > 0) { e.entering -= dt; }
    this.stepIn(e, dt);
    e.lx += e.vx * dt; e.lz += e.vz * dt; e.vx *= Math.pow(0.002, dt); e.vz *= Math.pow(0.002, dt);
    this.bound(e);
    if (e.stun > 0) { e.stun -= dt; return; }
    const dx = P.lx - e.lx, dz = P.lz - e.lz, d = Math.hypot(dx, dz);
    const crowd = this.info.type === 'crowd' || this.info.prologue;
    ai.t -= dt; ai.dashCd -= dt;
    if (e.contact && this.t >= e.contactAt) { this.resolveEnemyHit(e, e.contact); e.contact = null; }
    const faceP = () => this.faceTo(e, P);
    const moveTo = (sp) => { if (d > 0.01) { e.lx += (dx / d) * sp * dt; e.lz += (dz / d) * sp * dt; } };
    const playerDown = this.state !== 'fight' || P.hp <= 0 && !this.lastBreath;
    switch (ai.s) {
      case 'approach': {
        faceP();
        const range = R.attackRange;
        if (d > range) {
          // Close in fast from far away; crowd fighters fan out so they surround the player.
          const sp = e.speed * (d > 4 ? R.chaseBoost : 1);
          if (crowd && d > 2.2) {
            if (ai.side === undefined) ai.side = Math.random() < 0.5 ? -1 : 1;
            const k = Math.min(0.6, (d - 2.2) * 0.25) * ai.side;
            const ux = dx / d, uz = dz / d;
            const mx = ux - uz * k, mz = uz + ux * k, ml = Math.hypot(mx, mz);
            e.lx += (mx / ml) * sp * dt; e.lz += (mz / ml) * sp * dt;
          } else { moveTo(sp); }
        } else if (ai.t <= 0) { this.decide(e, d); }
        // Mini boss and champion lunge from mid range.
        if (e.adv && ai.dashCd <= 0 && d > R.dashMin && d < R.dashMax && Math.random() < R.dashChance * dt * 2) {
          ai.s = 'dash'; ai.t = R.dashTime; ai.dashCd = R.dashCd; e.dashDir = [dx / d, dz / d];
        }
        e.f.setBase('Guard', 1);
        break;
      }
      case 'guard':
        faceP(); if (d > R.attackRange) moveTo(e.speed * R.guardSpeed);
        if (ai.t <= 0) { e.guard = false; e.f.guard(false); ai.s = 'approach'; ai.t = rand(0.1, 0.4); }
        break;
      case 'windup':
        faceP(); moveTo(e.speed * R.strikeSpeed * 0.5);
        if (ai.t <= 0) this.nextHit(e);
        break;
      case 'strike':
        if (ai.t <= 0) this.nextHit(e);
        break;
      case 'recover':
        if (ai.t <= 0) {
          if (!crowd && Math.random() < 0.3) { ai.s = 'retreat'; ai.t = rand(R.retreatMin, R.retreatMax); }
          else { ai.s = 'approach'; ai.t = rand(0.3, 0.8) / (e.adv ? 1.4 : 1); }
        }
        break;
      case 'retreat':
        faceP(); if (d > 0.01) { e.lx -= (dx / d) * e.speed * R.retreatSpeed * dt; e.lz -= (dz / d) * e.speed * R.retreatSpeed * dt; }
        if (ai.t <= 0) { ai.s = 'approach'; ai.t = rand(0.2, 0.5); }
        break;
      case 'dash': {
        const sp = R.dashSpeed * e.speed;
        e.lx += e.dashDir[0] * sp * dt; e.lz += e.dashDir[1] * sp * dt;
        if (ai.t <= 0 || d < R.attackRange) { ai.s = 'windup'; ai.plan = [e.kind === 'boss' ? 'cross' : 'jab']; ai.t = R.windUp * 0.8; this.windupAnim(e, ai.plan[0]); }
        break;
      }
      case 'dazed':
        e.f.setBase('Guard', 1);
        if (ai.t <= 0) { e.dazed = 0; ai.s = 'approach'; ai.t = 0.2; }
        break;
      case 'hitstun':
        if (ai.t <= 0) {
          if (ai.guardNext) { ai.guardNext = false; ai.s = 'guard'; ai.t = rand(R.guardMin, R.guardMax); e.guard = true; e.f.guard(true); }
          else { ai.s = 'approach'; ai.t = rand(0.15, 0.45); }
        }
        break;
    }
    if (playerDown && ai.s !== 'retreat') { ai.s = 'approach'; ai.t = 9; }
    if (e.dazed > 0) e.dazed -= dt;
    e.f.motion.woozy = e.dazed > 0 ? 1 : 0;
  }

  decide(e, d) {
    const ai = e.ai, crowd = this.info.type === 'crowd' || this.info.prologue;
    if (!crowd && Math.random() < R.guardChance * 0.6 && this.player.busy > 0) {
      ai.s = 'guard'; ai.t = rand(R.guardMin, R.guardMax); e.guard = true; e.f.guard(true); return;
    }
    if (crowd && !e.adv) { ai.plan = ['jab']; }
    else {
      const odds = e.adv ? R.advOdds : R.plainOdds;
      let r = Math.random() * 100, i = 0;
      while (i < odds.length && r >= odds[i]) { r -= odds[i]; i++; }
      ai.plan = [['jab'], ['cross'], ['jab', 'cross'], ['kick'], ['jab', 'cross', 'uppercut']][Math.min(i, 4)].slice();
    }
    ai.s = 'windup'; ai.t = R.windUp * (crowd ? 1.5 : 1) / (e.adv ? 1.15 : 1);
    this.windupAnim(e, ai.plan[0]);
  }

  windupAnim(e, hit) {
    // Telegraph: the strike clip starts slowed down and the rival flashes red.
    const clip = { jab: 'Mx_Jab', cross: 'Mx_Cross', uppercut: 'Mx_Uppercut', kick: 'Mx_Kick' }[hit];
    e.f.strike(clip, e.ai.t + 0.03, 0.26);
    this.rivalClose(e, hit, e.ai.t + 0.02);
    e.f.mats.forEach((m) => m.emissive.setHex(0x3a0404)); e.f.flash = 0.25;
    this.ui.telegraph(e);
  }

  rivalClose(e, hit, time) {
    const [limb, kind] = { jab: ['L', 'straight'], cross: ['R', 'straight'], uppercut: ['L', 'up'], kick: ['K', 'body'] }[hit];
    this.closeIn(e, this.player, time, limb, kind, hit === 'kick' ? TUNE.closeKick : TUNE.closeTo, TUNE.rivalStep);
  }

  nextHit(e) {
    const ai = e.ai;
    const hit = ai.plan.shift();
    if (!hit) { ai.s = 'recover'; ai.t = R.recover * (this.info.type === 'crowd' ? 2.2 : 1.4); return; }
    const clip = { jab: 'Mx_Jab', cross: 'Mx_Cross', uppercut: 'Mx_Uppercut', kick: 'Mx_Kick' }[hit];
    if (ai.s === 'strike') { e.f.strike(clip, 0.12, 0.25); this.rivalClose(e, hit, 0.12); }
    e.contact = { hit }; e.contactAt = this.t + (ai.s === 'strike' ? 0.12 : 0.02);
    ai.s = 'strike'; ai.t = R.hitGap + (hit === 'kick' ? 0.15 : 0);
  }

  resolveEnemyHit(e, c) {
    const P = this.player;
    if (this.state !== 'fight' || P.hp <= 0 || this.lastBreath) return; // nobody is knocked out during the last breath
    const reach = c.hit === 'kick' ? TUNE.kickReach : 1.9;
    const dx = P.lx - e.lx, dz = P.lz - e.lz, d = Math.hypot(dx, dz);
    const yaw = e.yawL || 0;
    if (d > reach + 0.25 || (d > 0.3 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.3)) return;
    if (P.iframes > 0) { this.ui.float(P, T('game.float.dodge'), 'teal'); return; }
    if (this.wall && this.beyondWall(e)) { this.ui.float(P, T('game.float.block'), 'teal'); sfx.block(); return; }
    if (this.mods.shield > 0) { this.mods.shield--; this.ui.float(P, T('hud.shield', this.mods.shield), 'teal'); sfx.block(); return; }
    let dmg = R.dmg[c.hit] * e.power;
    if (this.info.prologue && e.kind !== 'boss') dmg *= 0.25;
    dmg = Math.round(dmg);
    P.hp -= dmg;
    this.ui.float(P, '-' + dmg, 'taken'); this.ui.hurt(dmg, e);
    sfx.hurt();
    this.shake = 0.32; this.sting = 1;
    P.combo = 0;
    P.contact = null; P.busy = 0.22;
    P.f.release(0.08); P.f.flash = P.f.flashMax = 0.3; P.f.flashRed = true; P.step = null;
    P.lastBlow = { turn: 1, kind: c.hit === 'kick' ? 'body' : c.hit === 'uppercut' ? 'up' : 'straight', dir: this.blow(e, P, c.hit === 'kick' ? 'body' : c.hit === 'uppercut' ? 'up' : 'straight', { jab: 0.75, cross: 1, kick: 1.1, uppercut: 1.3 }[c.hit]), power: 1.1, up: c.hit === 'uppercut' ? 1 : 0.15 };
    if (P.hp > 0) slowMo(0.05, 0.06);
    this.push(P, dx / (d || 1), dz / (d || 1), c.hit === 'kick' ? 0.9 : 0.4);
    P.lx += P.vx * 0.05; P.lz += P.vz * 0.05;
    if (P.hp <= 0) this.playerDown();
  }

  separate() {
    const all = [this.player, ...this.enemies.filter((e) => !e.dead)];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], dx = b.lx - a.lx, dz = b.lz - a.lz, d = Math.hypot(dx, dz), min = 0.95;
      if (d < min && d > 0.0001) { const p = (min - d) / 2; a.lx -= (dx / d) * p; a.lz -= (dz / d) * p; b.lx += (dx / d) * p; b.lz += (dz / d) * p; }
    }
    const P = this.player; P.lx += P.vx * 0.016; P.lz += P.vz * 0.016; P.vx *= 0.85; P.vz *= 0.85; this.bound(P);
  }

  spawnUpdate(dt) {
    if (!this.waves) return;
    const alive = this.enemies.filter((e) => !e.dead).length;
    this.spawnT -= dt;
    if (this.pending.length && alive < 4 && this.spawnT <= 0 && !this.spawning) {
      const kind = this.pending.shift(); this.spawning = true; this.spawnT = 0.9;
      this.spawnCrowdEnemy(kind).finally(() => { this.spawning = false; });
    }
    if (!this.pending.length && !this.spawning && alive === 0 && this.state === 'fight') {
      if (this.lastBreath) { this.endLastBreath(true); return; } // nobody left to hit: back on the feet
      if (this.waveIndex + 1 < this.waves.length) {
        if (this.mods.secondWind) this.player.hp = Math.min(this.player.max, this.player.hp + this.player.max * 0.15);
        if (this.waveIndex === 0 && !this.picked && !this.info.prologue) { this.picked = true; this.openCards(() => this.queueWave(1)); }
        else this.queueWave(this.waveIndex + 1);
      } else if (!this.info.prologue) this.win(this.enemies[this.enemies.length - 1]);
    }
  }

  checkCards() {
    if (this.info.type === 'crowd' || this.info.prologue || this.picked || this.lastBreath || !this.rival || this.rival.dead) return;
    if (this.rival.hp <= this.rival.max * 0.5) { this.picked = true; this.openCards(); }
  }

  openCards(after) {
    this.state = 'cards';
    const crowd = this.info.type === 'crowd';
    const pool = CARDS.filter((c) => (crowd ? true : !c.crowdOnly && c.group !== 'weapon'));
    const pick = [];
    while (pick.length < 3 && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    this.ui.cards(pick, (card) => {
      this.applyCard(card);
      this.state = 'fight'; this.input.attack = false;
      if (after) after();
    });
  }

  applyCard(c) {
    const m = this.mods;
    switch (c.id) {
      case 'iron_fist': m.ironFist = true; break;
      case 'combo_master': m.comboMaster = true; break;
      case 'dash_strike': m.dashStrike = true; break;
      case 'stun': m.stun = true; break;
      case 'shockwave': m.shockwave = true; break;
      case 'life_steal': m.lifeSteal = true; break;
      case 'adrenaline': m.adrenaline = true; break;
      case 'shield': m.shield = 3; break;
      case 'light_step': m.lightStep = true; break;
      case 'one_punch': m.onePunch = true; m.noDash = true; break;
      case 'cage_match': m.cageMatch = true; break;
      case 'rapid_fire': m.rapidFire = true; break;
      case 'spare_magazine': this.ammo = Math.min(this.ammoMax * 1.5, this.ammo + Math.ceil(this.ammoMax * 0.5)); break;
      case 'second_wind': m.secondWind = true; break;
    }
    this.cardsPicked = (this.cardsPicked || []).concat(c.id);
  }

  // ---------- the equipped skill ----------
  // An ammo box, `k` times its size. Nothing in a fight without a gun.
  addAmmo(k) {
    if (!this.ammoMax) return;
    const n = Math.ceil(this.ammoMax * TUNE.ammoBox * k); this.ammo = Math.max(this.ammo, Math.min(this.ammoMax, this.ammo + n)); this.gunDrop = 0;
    this.player.f.holdGun(this.weapon.icon); this.ui.float(this.player, T('game.float.ammo', n), 'gold');
  }
  // Why the skill can't be used at all in this fight ('' when it can).
  get skillOff() { return this.skill && this.skill.id === 'magazine' && !this.ammoMax ? T('fight.skill.no_gun') : ''; }
  skillUpdate(dt) {
    this.skillCd = Math.max(0, this.skillCd - dt); this.skillT = Math.max(0, this.skillT - dt);
    if (this.input.skill && this.skill && this.skillCd <= 0 && !this.lastBreath) { this.input.skill = false; this.useSkill(); }
    const w = this.wall; if (!w) return;
    if (this.skillT <= 0) { this.dropWall(); return; }
    w.mesh.material.opacity = 0.5 * Math.min(1, this.skillT * 4);
    for (const e of this.enemies) if (!e.dead && w.held.has(e)) {
      const ax = e.lx - w.x, az = e.lz - w.z, on = ax * w.nx + az * w.nz, side = Math.abs(ax * w.nz - az * w.nx);
      if (on < 0.5 && on > -2 && side < w.half) { e.lx += w.nx * (0.5 - on); e.lz += w.nz * (0.5 - on); this.bound(e); }
    }
  }
  dropWall() { const w = this.wall; w.mesh.removeFromParent(); w.mesh.geometry.dispose(); w.mesh.material.dispose(); this.wall = null; }
  beyondWall(e) { const w = this.wall; return w.held.has(e) && (e.lx - w.x) * w.nx + (e.lz - w.z) * w.nz > 0; }
  useSkill() {
    const P = this.player, K = this.skill;
    if (this.skillOff) { this.ui.float(P, this.skillOff, 'muted'); return; }
    this.skillCd = TUNE.skill.cooldown; this.skillT = this.skillMax = K.secs * this.skillGrow; this.excite = 1;
    this.ui.banner(T('card.skill.' + K.id + '.name') + '!', 'gold'); sfx.charge();
    if (K.id === 'magazine') this.addAmmo(this.skillGrow);
    else if (K.id === 'rage') { P.f.flash = P.f.flashMax = 0.5; P.f.flashRed = true; } else if (K.id === 'roar') {
      sfx.cheer(); this.shake = 0.35; this.r.bits.dust(wx(P.lx), P.lz, 16);
      for (const e of this.enemies) if (!e.dead && dist2(e.lx, e.lz, P.lx, P.lz) < K.range * K.range) {
        e.stun = this.skillT; e.contact = null; e.step = null; e.ai.plan = []; e.ai.s = 'approach'; e.ai.t = 0.3; e.f.motion.woozy = 1;
        if (e.guard) { e.guard = false; e.f.guard(false); }
      }
    } else if (K.id === 'wall') {
      const t = this.nearestEnemy(P, 99), dx = t ? t.lx - P.lx : Math.sin(P.yawL || 0), dz = t ? t.lz - P.lz : Math.cos(P.yawL || 0), d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(K.width, 2.1, 0.08), new THREE.MeshBasicMaterial({ color: 0xE1252B, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      const x = P.lx + nx * K.ahead, z = P.lz + nz * K.ahead;
      mesh.position.set(wx(x), 1.05, z); mesh.rotation.y = Math.atan2(wx(nx), nz); this.r.scene.add(mesh);
      this.wall = { x, z, nx, nz, half: K.width / 2 + 0.3, mesh, held: new Set(this.enemies.filter((e) => !e.dead && (e.lx - P.lx) * nx + (e.lz - P.lz) * nz > 0)) };
      for (const e of this.wall.held) { e.contact = null; }
    }
  }

  // ---------- last breath, loss and revive ----------
  playerDown() {
    const P = this.player;
    if (this.info.prologue) { P.hp = 1; return; }
    if (!this.lastBreathUsed && !this.mods.cageMatch) {
      this.lastBreathUsed = true; P.hp = 1; P.contact = null;
      // `hold`: the clock waits while the player reads what to do. A started attack is called off, everyone steps back.
      this.lastBreath = { t: TUNE.lastBreathSeconds, hits: 0, hold: 1.1 };
      for (const e of this.enemies) if (!e.dead) { e.contact = null; e.ai.plan = []; e.ai.s = 'approach'; e.ai.t = 1.4; if (e.guard) { e.guard = false; e.f.guard(false); } }
      slowMo(0.25, 1.1); sfx.ko();
      this.ui.lastBreath(this.lastBreath);
      return;
    }
    this.lose();
  }

  lastBreathUpdate(rdt) {
    const lb = this.lastBreath;
    if (!lb) return;
    if (lb.hold > 0) { lb.hold -= rdt; return; }
    lb.t -= rdt;
    if (lb.t <= 0) this.endLastBreath(false);
  }

  endLastBreath(ok) {
    this.lastBreath = null;
    const P = this.player;
    this.ui.lastBreath(null, ok);
    if (ok) {
      P.hp = Math.round(P.max * 0.3); P.iframes = 2;
      for (const e of this.enemies) if (!e.dead) { const dx = e.lx - P.lx, dz = e.lz - P.lz, d = Math.hypot(dx, dz) || 1; if (d < 4) { this.push(e, dx / d, dz / d, 2); e.ai.s = 'retreat'; e.ai.t = 0.9; } }
      this.shake = 0.4; slowMo(0.35, 0.5);
      this.ui.banner(T('game.banner.comeback'), 'gold'); sfx.bell(); sfx.cheer();
    } else { P.hp = 0; this.lose(); }
  }

  lose() {
    const P = this.player;
    P.hp = 0; this.state = 'lost'; this.endT = 0;
    { const b = P.lastBlow, v = b ? b.dir.clone().multiplyScalar(2.6 * b.power) : null; if (v) v.lift = 2 * b.up; P.f.ko(v, b ? fallStyle(b) : null); } slowMo(0.35, 1);
    sfx.ko();
    for (const e of this.enemies) if (!e.dead) { e.contact = null; e.guard = false; e.f.guard(false); }
  }

  revive() {
    const P = this.player;
    // Exactly what the offer says: health, a safe moment (not in a cage match), a shockwave and an ammo box.
    this.revived = true; P.hp = Math.round(P.max * TUNE.revive.hp); P.iframes = this.mods.cageMatch ? 0 : TUNE.revive.safe;
    { const h = P.f.bones['DEF-hips'].getWorldPosition(new THREE.Vector3()); P.lx = -h.x; P.lz = h.z; this.bound(P); }
    P.f.motion.stand(); P.f.oneShot('Mx_GetUp', { from: 3.2, speed: 2.4, hold: 0.9 });
    for (const e of this.enemies) if (!e.dead) {
      e.ai.s = 'retreat'; e.ai.t = 1;
      const dx = e.lx - P.lx, dz = e.lz - P.lz, d = Math.hypot(dx, dz) || 1; if (d < TUNE.revive.range) this.push(e, dx / d, dz / d, TUNE.revive.push);
    }
    this.r.bits.dust(wx(P.lx), P.lz, 16); this.shake = 0.4;
    this.addAmmo(1);
    this.state = 'fight';
    this.ui.banner(T('revive.banner'), 'gold');
  }

  endUpdate(dt) {
    this.endT += dt;
    if (this.wall) this.dropWall();
    const P = this.player;
    for (const e of this.enemies) if (!e.dead) { e.f.setBase('Guard', 1); e.f.motion.woozy = 0; }
    if (this.state === 'won' && this.endT > 2.4) {
      this.state = 'done'; this.finish(true);
    } else if (this.state === 'lost' && this.endT > 1.6) {
      this.state = 'revive';
      if (!this.revived) this.ui.reviveOffer(() => this.revive(), () => { this.state = 'done'; this.finish(false); });
      else { this.state = 'done'; this.finish(false); }
    } else if (this.state === 'fall') this.fallUpdate(dt);
  }

  finish(won) {
    const secs = Math.max(1, Math.round(this.clock || 0));
    const P = this.player;
    const hpFrac = Math.max(0, P.hp / P.max);
    const stars = won ? (hpFrac > 0.7 ? 3 : hpFrac > 0.35 ? 2 : 1) : 0;
    const acc = this.stats.swings ? Math.round((this.stats.hits / Math.max(this.stats.swings, this.stats.hits)) * 100) : 0;
    this.o.onEnd({ won, stars, secs, hpFrac, dmg: this.stats.dmg, acc, maxCombo: this.stats.maxCombo, punchKo: this.stats.punchKo, cage: !!this.mods.cageMatch, info: this.info, wave: this.waveIndex + 1, finisher: this.finisher || null });
  }

  // ---------- prologue ----------
  prologueUpdate(dt) {
    const b = this.rival;
    if (b && !b.dead) {
      this.bossT = (this.bossT || 0) + dt;
      if (b.hp <= b.max * 0.35 || this.bossT > 9) this.startFall(b);
    }
    if (this.t > 45) this.startFall(b || this.enemies[0]);
  }
  startFall(b) {
    if (this.state !== 'fight') return;
    this.state = 'fall'; this.endT = 0;
    const P = this.player;
    if (b) { this.faceTo(b, P, true); b.f.strike('Mx_Uppercut', 0.18, 0.6); }
    setTimeout(() => { const v = new THREE.Vector3(-Math.sin(P.f.yaw), 0, -Math.cos(P.f.yaw)).multiplyScalar(3.4); v.lift = 2.2; P.f.ko(v); sfx.ko(); this.shake = 0.4; }, 200);
    slowMo(0.35, 2.4);
    this.ui.prologueFall();
  }
  fallUpdate(dt) {
    if (this.endT > 2.6 && !this.fallDone) { this.fallDone = true; this.finish(false); }
  }

  get mods() { if (!this._mods) this._mods = {}; return this._mods; }

  dispose() {
    this.gone = true; if (this.wall) this.dropWall(); if (this.show && (this.show.on || this.show.lingers)) this.show.stop();
    if (this.face && faceOff && faceOff.all) { faceOff.leave(); this.face = false; }
    for (const e of this.enemies) e.f.dispose();
    if (this.player) this.player.f.dispose();
    if (this.crew) for (const c of this.crew) c.dispose();
    this.enemies = [];
    view.update = null;
  }
}

// Shows one finisher on a pair in the ring, for the pass and the profile. `layer`: the element its bars are drawn over.
// Returns the fight; call dispose() on it when the screen closes. onEnd comes after the winner's pose.
class Preview extends Fight {
  update(dt, rdt) {
    if (this.state === 'intro') {
      if (this.face) { faceOff.leave(); this.face = false; }
      view.scene = this.r.scene; view.camera = this.r.camera; view.look = this.r.look; this.r.ground();
      const near = this.o.id === 'ipler' ? 9.2 : 0, P = this.player, e = this.rival; P.lx = near - 0.75; e.lx = near + 0.75; P.lz = e.lz = 0; this.faceTo(P, e, true); this.faceTo(e, P, true); e.ai = null;
      this.state = 'set'; this.t = 0; this.clock = 0; this.placeCamera(true);
    }
    if (this.state !== 'set') { super.update(dt, rdt); return; }
    this.t += dt; const P = this.player, e = this.rival, idx = { asansor: 3, topac: 2 }[this.o.id] || 1, p = TUNE.punch[idx];
    if (this.t > 0.7 && !P.contact) { P.contact = p; P.contactAt = this.t + p.contact; P.f.strike(p.clip, p.contact, p.stay); this.closeIn(P, e, p.contact, p.limb, p.kind, TUNE.closeTo, TUNE.step); }
    this.stepIn(P, dt); this.animate(dt); this.record(); this.placeCamera(false, rdt); this.r.crowdBounce(this.t, 0.3);
    if (P.contact && this.t >= P.contactAt) { P.contact = null; e.hp = 1; sfx.punch(3); this.damageEnemy(e, 99, 'punch', idx); }
  }
}
export async function previewFinisher(id, save, { layer, onEnd } = {}) {
  const ui = new Proxy({ fx: layer }, { get: (t, k) => (k in t ? t[k] : () => {}) });
  const F = new Preview({ level: 6, id, save: { ...save, finisher: id, set: null }, ui, onEnd: onEnd || (() => {}) }); await F.start(); return F;
}

function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

function prologueInfo() {
  return {
    n: 40, league: 0, stage: 10, type: 'crowd', prologue: true, diff: 1,
    waves: [{ normal: 6, fast: 3, armored: 0 }, { normal: 5, fast: 0, armored: 3 }, { normal: 0, fast: 0, armored: 0, boss: true }],
    bossLook: 'Kerem', bossName: T('rival.boss.5'), bossHp: 260, rivalName: T('rival.boss.5'),
  };
}
