import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { OBJLoader } from '../lib/addons/loaders/OBJLoader.js';
import { MeshoptDecoder } from '../lib/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from '../lib/addons/utils/SkeletonUtils.js';
import { CLIP_TIMES, PAL } from './data.js';
import { aspect, turn, viewW, viewH } from './stage.js';
import { Motion } from './motion.js';
import { applyBuild } from './builds.js';
import { Person, isPerson, loadPictures, loadPerson, fetchPicture } from './people.js';
import { Original, isOriginal, loadMaps, ORIGINALS } from './originals.js';
import { Cinema } from './cinema.js';
import { Canvas, Hall, hallLight, fanMaterial, Bits, Streak } from './venue.js';
export { ORIGINALS };
export { PEOPLE, KIT_COLORS } from './people.js';

export { THREE };

// ---------- renderer ----------
export const canvas = document.getElementById('gl');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // soft edges by each light's radius
renderer.setClearColor(0x000000, 0);
let pixelCap = 2;
export function setQuality(low) { pixelCap = low ? 1.25 : 2; resize(); }
const cinema = new Cinema(renderer);
const wish = new URLSearchParams(location.search).get('film'), keepFilm = wish === '1'; // ?film=1 keeps it on a slow computer, ?film=0 shows the plain picture
let film = cinema.can && wish !== '0'; // off on a phone that can't keep up
export const filmOn = () => film;
// The first films are looked at: a phone whose graphics chip answers with an error or a black picture gets the plain one.
let proofs = 3;
function filmFails() {
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4); let lit = 0;
  for (let i = 0; i < 12; i++) { gl.readPixels(Math.floor(w * (0.1 + 0.27 * (i % 4))), Math.floor(h * (0.15 + 0.3 * (i >> 2))), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (px[0] + px[1] + px[2] > 14) lit++; }
  return gl.getError() !== 0 || lit < 2;
}
function draw(scene, camera, look, dt) {
  if (!look || !film) { renderer.render(scene, camera); return; }
  if (proofs === 3) for (let i = 0; i < 8 && renderer.getContext().getError(); i++); // old errors are not the film's
  cinema.render(scene, camera, look, dt);
  if (proofs > 0) { proofs--; if (filmFails()) { film = false; cinema.dispose(); renderer.setRenderTarget(null); renderer.render(scene, camera); } }
}
export function resize() {
  const w = viewW(), h = viewH();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; canvas.style.transform = turn(h);
  if (view.camera) { view.camera.aspect = w / h; view.camera.updateProjectionMatrix(); }
}

// The current view: a scene, a camera and an update callback. Screens switch views.
// `look`: what cinema.js does with the picture; null draws it plain (the menus, which lie over a page).
export const view = { scene: null, camera: null, update: null, visible: true, look: null };
const clock = new THREE.Clock();
let slow = 1, slowUntil = 0;
export function slowMo(scale, seconds) { slow = scale; slowUntil = performance.now() + seconds * 1000; }
let frames = 0, fpsT = 0, lowFps = 0;
function loop() {
  requestAnimationFrame(loop);
  let dt = Math.min(clock.getDelta(), 1 / 20);
  if (performance.now() > slowUntil) slow = 1;
  const gdt = dt * slow;
  frames++; fpsT += dt;
  if (fpsT > 2) { const fps = frames / fpsT; frames = 0; fpsT = 0; if (fps < 38 && document.visibilityState === 'visible') { lowFps++; if (lowFps >= 2) { lowFps = 0; if (pixelCap > 1.5) { pixelCap = 1.5; resize(); } else if (film && !keepFilm) { film = false; cinema.dispose(); } else if (pixelCap > 1.25) setQuality(true); } } else lowFps = 0; }
  if (view.update) view.update(gdt, dt);
  if (view.scene && view.camera && view.visible) draw(view.scene, view.camera, view.look, dt);
  else renderer.clear();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

// ---------- assets ----------
export const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager); gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const objLoader = new OBJLoader(manager);
const texLoader = new THREE.TextureLoader(manager);
const cache = new Map();
// A dropped connection is tried twice more, and a file that never came is asked for again next time.
function fetched(loader, url) {
  if (!cache.has(url)) {
    const once = () => new Promise((res, rej) => loader.load(url, res, undefined, rej));
    const again = (ms) => () => new Promise((r) => setTimeout(r, ms)).then(once);
    cache.set(url, once().catch(again(400)).catch(again(1500)).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
export const loadGLB = (url) => fetched(gltfLoader, url);
export const loadOBJ = (url) => fetched(objLoader, url);
export function loadTex(url, srgb = true, repeat = 1) {
  const key = url + '|' + repeat;
  if (!cache.has(key)) cache.set(key, new Promise((res) => texLoader.load(url, (t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    res(t);
  }, undefined, () => res(null))));
  return cache.get(key);
}

export const clips = {};
// ---------- worn gear ----------
// Every glove and gun of the gear screen as a model (models/gear), so what is picked there is what the fighter wears.
// Hand models: +y runs to the knuckles, the fingers curl to +z, the thumb is on +x. Guns: +x is the muzzle, +y is up.
const tmpV = new THREE.Vector3();
const gearModels = new Map();
let gearEnv = null;
function studio() {
  if (gearEnv) return gearEnv;
  const s = new THREE.Scene(); s.background = new THREE.Color(0x15151b);
  const panel = (x, y, z, w, h, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(-3, 5, 4, 5, 3, 0xffffff, 6); panel(5, 2, 2, 1.5, 5, 0xffe0c0, 4); panel(-6, 0, -2, 1.5, 6, 0xff3030, 3); panel(2, 4, -6, 6, 2, 0xffffff, 4); panel(0, -5, 0, 6, 6, 0x33333c, 1);
  const pm = new THREE.PMREMGenerator(renderer); gearEnv = pm.fromScene(s, 0.04).texture; pm.dispose();
  return gearEnv;
}
// The claws sit on a wrapped fist: the plate lies on the back of the hand instead of standing off a thick boxing glove.
async function clawHand() {
  const [claw, fist] = await Promise.all([loadGLB('./models/gear/TigerClaw.glb'), loadGLB('./models/gear/Fist.glb')]);
  const hand = new THREE.Group(), top = new THREE.Group();
  hand.add(fist.scene.clone(true), top);
  claw.scene.updateMatrixWorld(true);
  claw.scene.traverse((m) => {
    if (!m.isMesh || m.material.metalness < 0.5) return;
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, keep = [];
    // plate, rivets and blades are the metal above the wrist
    for (let i = 0; i < n; i += 3) {
      const tri = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      if (tri.every((k) => tmpV.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).y > 0.2)) keep.push(...tri);
    }
    if (!keep.length) return;
    const g = m.geometry.clone(); g.setIndex(keep);
    const part = new THREE.Mesh(g, m.material); part.applyMatrix4(m.matrixWorld); top.add(part);
  });
  top.scale.setScalar(0.8); top.position.set(0.04, 0, 0.32);
  return hand;
}
export function loadGear(icon) {
  if (icon === 'TigerClaw' && !gearModels.has(icon)) gearModels.set(icon, clawHand().then((o) => { gearModels.set(icon, o); return o; }));
  if (!gearModels.has(icon)) gearModels.set(icon, loadGLB(`./models/gear/${icon}.glb`).then((g) => { gearModels.set(icon, g.scene); return g.scene; }));
  return Promise.resolve(gearModels.get(icon));
}
// A copy with its own materials. `tint` repaints the leather (the first material); `list` collects the materials.
function gearCopy(icon, list, tint) {
  const src = gearModels.get(icon);
  if (!src || !src.isObject3D) return null;
  const o = src.clone(true), made = new Map();
  o.traverse((m) => {
    if (!m.isMesh) return;
    let mat = made.get(m.material);
    if (!mat) {
      mat = m.material.clone(); mat.envMap = studio(); mat.envMapIntensity = mat.metalness > 0.3 ? 1.1 : 0.45; mat.emissive = new THREE.Color(0);
      if (tint != null && made.size < 2) mat.color.setHex(tint).multiplyScalar(made.size ? 0.62 : 1);
      made.set(m.material, mat); list.push(mat);
    }
    m.material = mat; m.castShadow = true; m.frustumCulled = false;
  });
  return o;
}
const GUN_FIT = { Pistol: { s: 0.13, at: [0.86, 0.5, 0], tip: [1.45, 0.46] }, Shotgun: { s: 0.17, at: [1.2, 0.2, 0], tip: [2.75, 0.2] },
  MachineGun: { s: 0.17, at: [0.66, 0.5, 0], tip: [2.85, 0.17] }, Sniper: { s: 0.18, at: [1.1, 0.4, 0], tip: [3.2, 0.1] } };
export async function loadCore() {
  const g = await loadGLB('./models/mannequin.glb');
  for (const c of g.animations) {
    c.tracks = c.tracks.filter((t) => {
      if (t.name.endsWith('.scale')) return false;
      if (t.name.endsWith('.position')) return t.name.startsWith('DEF-hips');
      return true;
    });
    // Keep the hips over the feet: remove the horizontal drift of looping clips.
    if (/Idle|Loop|^Gym_/.test(c.name)) {
      const hp = c.tracks.find((t) => t.name === 'DEF-hips.position');
      if (hp) { const v = hp.values, x0 = v[0], z0 = v[2]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; } }
    }
    clips[c.name] = c;
  }
  // The tight guard every punch starts from, as a still pose; motion.js makes it breathe, hop and step.
  const jab = clips.Mx_Jab;
  clips.Guard = new THREE.AnimationClip('Guard', 1, jab.tracks.map((t) => { const n = t.getValueSize(), v = Array.from(t.values.slice(0, n)); return new t.constructor(t.name, [0, 1], v.concat(v)); }));
  await Promise.all([loadGear('BoxingGlove'), loadGear('Fist')]);
}

export const BODY_URL = (name) => (name === 'Mannequin' ? './models/mannequin.glb' : `./models/${isOriginal(name) ? 'original/' : ''}${name}.glb`);
export function preloadBody(name) { return Promise.all([isPerson(name) ? loadPerson(name, loadGLB) : loadGLB(BODY_URL(name)), isPerson(name) ? loadPictures(name) : isOriginal(name) ? loadMaps(name) : null]); }

// ---------- fighter ----------

export class Fighter {
  // `opts.pictures`: a person of people.js wears these; without them the body is a plain mannequin.
  constructor(gltf, opts = {}) {
    this.opts = opts;
    this.root = new THREE.Group();
    this.body = SkeletonUtils.clone(gltf.scene);
    this.root.add(this.body);
    this.mats = [];
    const bodyTint = opts.tint, person = this.person = opts.maps ? new Original(gltf.userData.person, this.body, opts.maps, studio(), renderer) : opts.pictures ? new Person(gltf.userData.person, this.body, opts.pictures, studio()) : null;
    if (person) { if (!opts.maps) person.look(opts); this.mats = person.mats; }
    this.body.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        if (person) return;
        const m = new THREE.MeshStandardMaterial({ color: bodyTint != null ? bodyTint : 0xBFC1C8, roughness: 0.55, metalness: 0.05 });
        m.emissive = new THREE.Color(0x000000);
        o.material = m; this.mats.push(m);
      }
    });
    this.bones = {}; this.tall = 1;
    this.body.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    if (opts.build) applyBuild(this, opts.build);
    if (opts.maps) person.look(opts); // the cloth is cut from the body as built
    // What the hands wear: the picked glove, brass knuckles, claws or chain.
    this.gloves = []; this.gearMats = [];
    const icon = opts.gear || 'BoxingGlove';
    const tint = opts.glove != null && (icon === 'BoxingGlove' || opts.gearTint) ? opts.glove : null;
    this.handScale = icon === 'BoxingGlove' ? 0.2 : icon === 'ChainWrap' ? 0.18 : 0.2;
    for (const side of ['L', 'R']) {
      const g = this.wear(icon, side, tint, this.handScale);
      if (g) this.gloves.push(g);
    }
    this.mixer = new THREE.AnimationMixer(this.body);
    this.actions = {};
    this.base = null; this.shot = null; this.shotEnd = 0; this.time = 0;
    this.yaw = 0; this.targetYaw = 0;
    this.flash = 0;
    this.motion = opts.stance ? new Motion(this, opts.stance) : null;
  }
  action(name) {
    if (!this.actions[name]) {
      const c = clips[name];
      if (!c) return null;
      this.actions[name] = this.mixer.clipAction(c);
    }
    return this.actions[name];
  }
  setBase(name, speed = 1, fade = 0.2) {
    const a = this.action(name);
    if (!a) return;
    a.timeScale = speed;
    if (this.base === a) return;
    a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.clampWhenFinished = false;
    a.enabled = true; a.setEffectiveWeight(1);
    if (this.shot) { a.play(); a.setEffectiveWeight(0.001); }
    else if (this.base) { a.play(); this.base.crossFadeTo(a, fade, false); }
    else { a.play(); }
    this.base = a;
  }
  // Plays part of a clip once, then fades back to the base clip. Returns the clip seconds scale.
  oneShot(name, { from = 0, speed = 1, hold = 0.5, fade = 0.08, clamp = false, pauseAt = null } = {}) {
    const a = this.action(name);
    if (!a) return;
    if (name === 'Mx_GetUp' && this.person && this.person.out) this.person.out(false); // eyes open again
    const prev = this.shot || this.base;
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true;
    a.time = from; a.timeScale = speed; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
    this.shot = a; this.shotEnd = clamp ? Infinity : this.time + hold; this.pauseAt = pauseAt;
  }
  release(fade = 0.15) {
    if (!this.shot) return;
    const a = this.shot; this.shot = null; this.pauseAt = null;
    if (this.base) { this.base.enabled = true; this.base.setEffectiveWeight(1); this.base.play(); a.crossFadeTo(this.base, fade, false); }
  }
  clipScale(name) {
    const c = clips[name], t = CLIP_TIMES[name];
    if (!c || !t || !t[2]) return 1;
    return c.duration / t[2];
  }
  // A strike: plays from the wind-up so the glove lands after `contact` seconds.
  strike(name, contact, stay) {
    const t = CLIP_TIMES[name], r = this.clipScale(name);
    const from = t[0] * r, key = t[1] * r;
    const speed = Math.max(0.6, (key - from) / contact);
    this.oneShot(name, { from, speed, hold: contact + stay, fade: 0.05 });
  }
  hit(name = 'Mx_HitHeadLeft', big = false, red = false) {
    this.oneShot(name, { from: 0, speed: 1.3, hold: big ? 0.5 : 0.32, fade: 0.04 });
    if (this.person && this.person.hurt) this.person.hurt(big); this.flash = red ? 0.3 : 0.12; this.flashMax = this.flash; this.flashRed = red;
  }
  guard(on) {
    if (on) {
      const r = this.clipScale('Mx_Block');
      this.oneShot('Mx_Block', { from: 0, speed: 1.6, clamp: true, pauseAt: 0.2083 * r, fade: 0.08 });
    } else if (this.shot === this.actions.Mx_Block) this.release(0.12);
  }
  // `push`: which way and how hard the last blow threw the body (world metres a second, push.lift = upwards share).
  ko(push, style) { if (this.person && this.person.out) this.person.out(); if (this.motion) { this.motion.knockout(push || new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(1.6), style); return; } this.oneShot('Mx_KnockedOut', { from: 0, speed: 1.1, clamp: true, fade: 0.06 }); }
  victory() { this.oneShot('Mx_Victory', { from: 0, speed: 1, clamp: true, fade: 0.25 }); }
  face(yaw, instant = false) { this.targetYaw = yaw; if (instant) { this.yaw = yaw; this.root.rotation.y = yaw; } }
  update(dt) {
    this.time += dt;
    if (this.shot && this.pauseAt != null && this.shot.time >= this.pauseAt) { this.shot.time = this.pauseAt; this.shot.timeScale = 0; }
    if (this.shot && this.time >= this.shotEnd) this.release();
    if (this.motion) this.motion.undo();
    this.mixer.update(dt);
    let d = this.targetYaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const step = 15.7 * dt;
    this.yaw += Math.abs(d) < step ? d : Math.sign(d) * step;
    this.root.rotation.y = this.yaw;
    if (this.motion) this.motion.update(dt);
    if (this.person && this.person.update) this.person.update(dt);
    this.placeGun();
    if (this.flash > 0) {
      this.flash -= dt;
      const k = Math.max(0, this.flash / (this.flashMax || 0.12)) * (this.flashRed ? 0.26 : 0.13); // a hint, not a painted body
      // White flash = this fighter took a hit from the player; red = the player got hit.
      for (const m of this.mats) m.emissive.setRGB(k, this.flashRed ? k * 0.05 : k * 0.9, this.flashRed ? k * 0.05 : k * 0.9);
    }
  }
  // Hangs a hand model on a wrist. The hand bone runs along +y with the thumb on +z; the palm is +x left and -x right.
  wear(icon, side, tint, size) {
    const hand = this.bones['DEF-hand' + side];
    const o = hand && gearCopy(icon, this.gearMats, tint);
    if (!o) return null;
    const g = new THREE.Group(); g.add(o);
    this.body.updateMatrixWorld(true);
    hand.getWorldScale(tmpV);
    const s = size / (tmpV.x || 1);
    if (side === 'L') { g.scale.set(-s, s, s); g.rotation.y = Math.PI / 2; } else { g.scale.setScalar(s); g.rotation.y = -Math.PI / 2; }
    g.position.set(0, (this.opts.gloved ? 0.025 : 0.05) / (tmpV.y || 1), 0);
    hand.add(g);
    return g;
  }
  // Gloves off: the taped fists for the rope and the floor work.
  bareHands(on) {
    if (on && !this.fists) this.fists = ['L', 'R'].map((s) => this.wear('Fist', s, null, 0.19)).filter(Boolean);
    if (this.fists) for (const h of this.fists) h.visible = on;
    for (const g of this.gloves) g.visible = !on;
  }
  setGlowGloves(on) { for (const m of this.gearMats) m.emissive.setHex(on ? 0x401008 : 0x000000); }
  // The picked gun in the right hand. It hangs on the fighter's root and follows the hand, so it always points ahead.
  holdGun(icon) {
    if (!this.gun) {
      const o = gearCopy(icon, this.gearMats), fit = GUN_FIT[icon];
      if (!o || !fit) return null;
      this.gun = new THREE.Group(); this.gun.rotation.y = -Math.PI / 2; this.gun.scale.setScalar(fit.s);
      const inner = new THREE.Group(); inner.position.fromArray(fit.at); inner.add(o);
      this.muzzle = new THREE.Object3D(); this.muzzle.position.set(fit.tip[0], fit.tip[1], 0); inner.add(this.muzzle);
      this.gun.add(inner); this.root.add(this.gun);
      this.gunFist = this.wear('Fist', 'R', null, 0.19);
    }
    this.gun.visible = true; if (this.gunFist) this.gunFist.visible = true;
    if (this.gloves[1]) this.gloves[1].visible = false;
    this.placeGun();
    return this.gun;
  }
  placeGun() {
    if (!this.gun || !this.gun.visible || !this.gunFist) return;
    this.root.updateMatrixWorld(true);
    tmpV.set(0, 0.25, 0.1); this.gunFist.localToWorld(tmpV); this.root.worldToLocal(tmpV);
    this.gun.position.copy(tmpV);
  }
  hideGun() { if (this.gun) this.gun.visible = false; if (this.gunFist) this.gunFist.visible = false; if (this.gloves[1]) this.gloves[1].visible = true; }
  muzzleWorld(out) { return this.gun && this.gun.visible && this.muzzle ? this.muzzle.getWorldPosition(out) : this.handWorld('R', out); }
  handWorld(side, out) {
    const g = this.gloves[side === 'L' ? 0 : 1];
    return g ? g.getWorldPosition(out) : this.root.getWorldPosition(out).setY(1.3);
  }
  // The robe and the waistband of a season set are cut from the body's own surface and worn a little outside it,
  // so they bend with the hips and shoulders and nothing pokes through.
  // A new look on the same body: colours, clothes and the season's robe change at once.
  wearLook(opts) { this.opts = { ...this.opts, ...opts }; if (this.person) this.person.look(opts); }
  // The season's robe, for the lobby and the walk to the ring.
  setRobe(on) { if (this.person && this.opts.robe != null) this.person.robe(on); }
  dispose() {
    if (this.person && this.person.dispose) this.person.dispose();
    this.root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); // the picture of its bones on the graphics card
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.body); this.root.removeFromParent(); for (const m of this.mats) m.dispose(); for (const m of this.gearMats) m.dispose(); }
}

export async function makeFighter(name, opts = {}) {
  const gear = [opts.gear, opts.gun].filter(Boolean).map((k) => loadGear(k));
  if (isOriginal(name)) {
    const [g, maps] = await Promise.all([loadGLB(BODY_URL(name)), loadMaps(name), ...gear]);
    g.userData.person = name;
    const f = new Fighter(g, { ...opts, maps, gloved: true });
    if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
    return f;
  }
  if (isPerson(name)) {
    const [g, pictures] = await Promise.all([loadPerson(name, loadGLB), loadPictures(name), ...gear]);
    const f = new Fighter(g, { ...opts, pictures, gloved: true });
    if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
    return f;
  }
  const [g] = await Promise.all([loadGLB(BODY_URL(name)), ...gear]);
  const f = new Fighter(g, { ...opts, tint: opts.tint != null ? opts.tint : 0xBFC1C8 });
  if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
  return f;
}

// The next picture is on the screen when this comes back.
const painted = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); }, 0)); });
// The standing pictures of the character screen, small enough to have them all at hand.
const stands = new Map();
export function loadStand(name) {
  if (!stands.has(name)) stands.set(name, fetchPicture(`./img/hero/stand/${name}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; const uv = t; uv.repeat.y = -1; uv.offset.y = 1; renderer.initTexture(t); return t; }).catch((e) => { stands.delete(name); throw e; }));
  return stands.get(name);
}
// ---------- showcase (lobby, result, character) ----------
export class Showcase {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, aspect(), 0.1, 50);
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xe6e9ff, 0x2a1212, 0.8));
    const front = new THREE.DirectionalLight(0xfff0e0, 0.95); front.position.set(0.9, 2.4, -3.2); s.add(front);
    const key = new THREE.SpotLight(0xffffff, 60, 14, Math.PI / 5, 0.6, 1.6);
    key.position.set(1.8, 4.5, -3.2); key.target.position.set(0, 1, 0); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xff2a2a, 2.6); rim.position.set(-2.5, 2.8, 3.5); s.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffb070, 0.9); rim2.position.set(3, 2, 2.5); s.add(rim2);
    const fill = new THREE.DirectionalLight(0x8fa0ff, 0.35); fill.position.set(-2, 1.5, -4); s.add(fill);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.ShadowMaterial({ opacity: 0.55 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
    this.fighter = null; this.group = []; this.kept = new Map(); this.frame = 'lobby'; this.camPos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.toPos = new THREE.Vector3(); this.toLook = new THREE.Vector3();
    this.t = 0;
  }
  // Going back to one of the last fighters, or changing only the look, takes no loading at all.
  // `now`: a new fighter is on the stage at once as a picture (img/hero/stand) and the living one takes its place when ready.
  async setFighter(name, opts, now = false) {
    const { kit, paint, head, robe, trim, band, robeOn, ...body } = opts, key = name + JSON.stringify(body), kept = this.kept.get(key);
    if (!kept) {
      if (!now) return this.setGroup([{ name, opts, key }]);
      const turn = this.turn = (this.turn || 0) + 1;
      if (await this.poster(name, turn)) { for (const f of this.group) f.root.visible = false; await painted(); }
      if (turn !== this.turn) return this.fighter; // tapped on: nothing heavy was begun yet
      const wait = this.ready(name, opts); await wait;
      if (turn !== this.turn) return this.fighter;
      if (!this.kept.has(key)) return this.setGroup([{ name, opts, key }]);
      return this.setFighter(name, opts);
    }
    this.turn = (this.turn || 0) + 1;
    kept.wearLook({ kit: null, paint: null, head: null, robe: null, band: null, robeOn: false, ...opts });
    kept.root.visible = true;
    if (this.fighter !== kept || this.group.length > 1) this.stand([kept], [{ name, opts }]);
    this.kept.delete(key); this.kept.set(key, kept); // the newest stays longest
    this.trim();
    if (this.card && this.card.visible) this.fade = 1;
    return kept;
  }
  // One fighter in the middle, or a leader with two behind him.
  async setGroup(list) {
    const turn = this.turn = (this.turn || 0) + 1;
    const made = await Promise.all(list.map((l) => makeFighter(l.name, l.opts)));
    if (turn !== this.turn) { made.forEach((f) => f.dispose()); return this.fighter; } // a newer picture was asked for
    if (list[0].key) this.kept.set(list[0].key, made[0]);
    this.stand(made, list); this.trim();
    if (this.card && this.card.visible) this.fade = 1;
    return this.fighter;
  }
  // At most five built fighters stay: the shown one and the last four.
  trim() { for (const [k, f] of this.kept) { if (this.kept.size <= 5) break; if (!this.group.includes(f)) { this.kept.delete(k); f.dispose(); } } }
  // The standing picture, drawn beforehand by this very stage: 1.8 wide, 2.4 high, the floor at a twelfth.
  async poster(name, turn) {
    const t = await loadStand(name).catch(() => null);
    if (!t || turn !== this.turn) return !!t;
    if (!this.card) {
      this.card = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.4), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      this.card.position.set(0, 1, 0); this.card.rotation.y = Math.PI; this.card.renderOrder = 20; this.scene.add(this.card);
    }
    const m = this.card.material; if (!m.map) m.needsUpdate = true;
    m.map = t; m.opacity = 1; this.card.visible = true; this.fade = 0;
    return true;
  }
  // Builds a fighter for later and shows it to the graphics card once, out of sight.
  async ready(name, opts) {
    const { kit, paint, head, robe, trim, band, robeOn, ...body } = opts, key = name + JSON.stringify(body);
    if (this.kept.has(key)) return;
    this.coming = this.coming || new Map();
    if (this.coming.has(key)) return this.coming.get(key);
    const job = (async () => {
      const f = await makeFighter(name, opts);
      f.setBase(opts.pose || 'Mx_Idle', 1); f.update(0);
      this.scene.add(f.root); f.root.visible = false; const wait = renderer.compileAsync(f.root, this.camera, this.scene).catch(() => {}); f.root.removeFromParent(); await wait;
      for (const m of f.mats) for (const t of [m.map, m.normalMap]) if (t && !t.isRenderTargetTexture && !renderer.properties.get(t).__webglInit) { renderer.initTexture(t); await painted(); }
      f.root.visible = true;
      if (this.kept.has(key)) f.dispose(); else { const last = [...this.kept.entries()].pop(); if (last && this.group.includes(last[1])) { this.kept.delete(last[0]); this.kept.set(key, f); this.kept.set(last[0], last[1]); } else this.kept.set(key, f); this.trim(); }
    })().finally(() => this.coming.delete(key));
    this.coming.set(key, job); return job;
  }
  stand(made, list) {
    const kept = new Set(this.kept.values());
    for (const f of made) f.root.visible = true;
    for (const f of this.group) if (!made.includes(f)) { if (kept.has(f)) f.root.removeFromParent(); else f.dispose(); }
    this.group = made; this.fighter = made[0];
    made.forEach((f, i) => {
      const side = i === 0 ? 0 : i === 1 ? 1 : -1;
      f.root.position.set(side * 0.5, 0, side ? 0.9 : 0);
      this.scene.add(f.root);
      f.face(Math.PI - side * 0.22, true);
      f.setBase(list[i].opts && list[i].opts.pose || 'Mx_Idle', 1); f.update(i * 0.7);
    });
  }
  // `at`: where the fighter stands across the picture (0 left, 1 right), whatever the screen's shape.
  // `glide`: the camera moves there instead of jumping.
  framing(kind, at = null, glide = false) {
    this.frame = kind;
    // World x is mirrored (screen right is -x when looking down +z), so a look point at -x puts the fighter on the left.
    const F = {
      lobby: { pos: [-0.66, 1.0, -3.3], look: [-0.66, 0.83, 0] },
      result: { pos: [-1.12, 1.42, -3.45], look: [-1.12, 1.24, 0] },
      brief: { pos: [0, 1.22, -3.15], look: [0, 1.06, 0] },
      crowd: { pos: [0, 1.32, -3.9], look: [0, 1.04, 0] },
      look: { pos: [-0.98, 1.3, -3.05], look: [-0.98, 1.1, 0] },
      full: { pos: [0, 0.95, -3.3], look: [0, 0.79, 0] },
      torso: { pos: [0, 1.3, -2.2], look: [0, 1.16, 0] },
      head: { pos: [0, 1.6, -1.15], look: [0, 1.53, 0] },
      center: { pos: [0, 1.3, -3.4], look: [0, 1.05, 0] },
      pass: { pos: [-1.77, 1.5, -3.3], look: [-1.77, 1.4, 0] },
      right: { pos: [0.9, 1.3, -2.9], look: [0.9, 1.15, 0] },
    }[kind] || { pos: [-0.95, 1.32, -2.85], look: [-0.95, 1.22, 0] };
    const P = this.toPos.fromArray(F.pos), L = this.toLook.fromArray(F.look);
    if (at != null) P.x = L.x = (at - 0.5) * 2 * Math.tan(Math.PI / 9) * aspect() * -F.pos[2];
    if (!glide) { this.camPos.copy(P); this.look.copy(L); }
  }
  activate() {
    view.scene = this.scene; view.camera = this.camera; view.visible = true; view.look = null;
    this.camera.aspect = aspect(); this.camera.updateProjectionMatrix();
    renderer.setClearColor(0x000000, 0);
    view.update = (dt) => this.update(dt);
  }
  update(dt) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 7); this.camPos.lerp(this.toPos, k); this.look.lerp(this.toLook, k);
    const sway = Math.sin(this.t * 0.4) * 0.06;
    this.camera.position.set(this.camPos.x + sway, this.camPos.y, this.camPos.z);
    this.camera.lookAt(this.look);
    if (this.fade > 0) { this.fade -= dt / 0.18; this.card.material.opacity = Math.max(0, this.fade); if (this.fade <= 0) this.card.visible = false; }
    for (const f of this.group) f.update(dt);
  }
}

// Draws a scene once out of sight, so its shaders and pictures are ready before the player sees it.
export function drawHidden(scene, camera, look = null) {
  canvas.style.visibility = 'hidden';
  draw(scene, camera, look, 0); renderer.clear();
  requestAnimationFrame(() => { canvas.style.visibility = ''; });
}

// ---------- ring ----------
const RING_PARTS = [
  ['Ring_Canvas', 'canvas'], ['Ring_Skirt', 0x17161D, 'fabric'], ['Ring_Edge', 0x1C1B22, 'leather'],
  ['Ring_Post', 0xBFC1C8, 'metal'], ['Ring_PadPlayer', 0xFF9500, 'leather'], ['Ring_PadRival', 0xD7263D, 'leather'],
  ['Ring_PadNeutral', 0xE8E6EE, 'leather'], ['Ring_RopeTop', 0xFF9500, 'leather'], ['Ring_RopeMiddle', 0xE8E6EE, 'leather'],
  ['Ring_RopeBottom', 0x24222B, 'leather'], ['Ring_Strap', 0x111014, 'leather'], ['Ring_Banner', 0x15141A, 'fabric'],
  ['Ring_BannerText', 'neon'], ['Ring_ScreenFrame', 0x1A1920, 'metal'], ['Ring_ScreenFace', 'screen'],
];
const FANS = ['Fan_Stand', 'Fan_ClapOpen', 'Fan_ClapShut', 'Fan_CheerA', 'Fan_CheerB', 'Fan_PumpUp', 'Fan_PumpDown', 'Fan_Phone'];

// The picture before a fight: the player on the left, the rival (or three of the crowd) on the right.
// The fighters are the ones of the fight, so the hands show what is really worn.
export class FaceOff {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20.5, 2, 0.1, 40);
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xdfe3ff, 0x1a0a0a, 0.6));
    const key = new THREE.DirectionalLight(0xfff2e6, 2.3); key.position.set(0.4, 3.2, -4); s.add(key);
    for (const [x, c, i] of [[3.4, 0xffa040, 3.2], [-3.4, 0xff2028, 4.2]]) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, 2.4, 2.6); s.add(l); }
  }
  enter(player, foes) {
    this.all = [player, ...foes]; this.t = 0;
    this.home = this.all.map((f) => f.root.parent);
    const w = Math.min(foes.length > 1 ? 1.05 : 0.95, 0.44 * aspect()); // half of the picture's width, less on a narrow screen
    const at = [[w, 0, 0.42], [-w, 0, -0.42], [-w + 0.4, 0.85, -0.5], [-w - 0.62, 0.8, -0.3]];
    this.all.forEach((f, i) => {
      this.scene.add(f.root);
      f.root.position.set(at[i][0], 0, at[i][1]); f.face(Math.PI + at[i][2], true); f.update(0.01);
    });
    this.base = this.all.map((f) => f.root.position.x);
    view.scene = this.scene; view.camera = this.camera; view.visible = true; view.look = null;
    this.camera.aspect = aspect(); this.camera.updateProjectionMatrix();
    renderer.setClearColor(0x000000, 0);
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / 0.35), out = Math.pow(1 - k, 3) * 0.5;
    this.camera.position.set(0, 1.42, -4.7 + Math.min(1, this.t / 2.4) * 0.3);
    this.camera.lookAt(0, 1.36, 0);
    this.all.forEach((f, i) => { f.root.position.x = this.base[i] + (i ? -out : out); f.update(dt); });
  }
  leave() { this.all.forEach((f, i) => { if (this.home[i]) this.home[i].add(f.root); else f.dispose(); }); this.all = null; }
}

const ringPictures = () => ({ print: loadTex('./img/ringfloor.jpg'), fabric: loadTex('./img/Fabric082A_c.jpg', true, 3), leather: loadTex('./img/Leather025_c.jpg', true, 2), metal: loadTex('./img/Metal049A_c.jpg', true, 2),
  fabricN: loadTex('./img/Fabric082A_n.jpg', false, 3), leatherN: loadTex('./img/Leather025_n.jpg', false, 2), metalN: loadTex('./img/Metal049A_n.jpg', false, 2) });
export async function loadRingAssets() {
  const parts = RING_PARTS.map((p) => loadOBJ(`./models/ring/${p[0]}.obj`));
  const fans = FANS.map((f) => loadOBJ(`./models/crowd/${f}.obj`));
  const tex = Object.values(ringPictures());
  await Promise.all([...parts, ...fans, ...tex]);
}

function firstGeo(obj) { let g = null; obj.traverse((o) => { if (o.isMesh && !g) g = o.geometry; }); return g; }

// A corner post or rope right in front of the camera melts away instead of covering the fight.
export const fadeFrom = { value: 3 }; // metres from the camera; the finishers film from inside the ring and set it to 0
function nearFade(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.fadeFrom = fadeFrom;
    sh.fragmentShader = 'uniform float fadeFrom;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if ((length(vViewPosition) - fadeFrom) / 1.2 < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;`);
  };
}
// Ropes give where a body leans on them. bend: x, z of the body, y its height, w unused; give: which way and how far (metres).
function ropeBend(mat, bend, give) {
  const fade = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    fade(sh); sh.uniforms.bend = bend; sh.uniforms.give = give;
    sh.vertexShader = 'uniform vec3 bend;uniform vec2 give;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec2 d = position.xz - bend.xz; float along = dot(d, d) - pow(dot(d, normalize(give + vec2(1e-5, 0.0))), 2.0), same = 1.0 - smoothstep(0.5, 1.4, abs(dot(d, normalize(give + vec2(1e-5, 0.0)))));
        transformed.xz += give * same * exp(-along * 0.42) * (1.0 - 0.45 * min(1.0, abs(position.y - bend.y))); }`);
  };
  mat.customProgramCacheKey = () => 'rope';
}
// A small picture of a fighter's face for the fight's health bar.
export function facePicture(fighter, size = 128) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, aspect(), 0.1, 20), home = fighter.root.parent, at = fighter.root.position.clone(), yaw = fighter.root.rotation.y;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x40302c, 1.6));
  const l = new THREE.DirectionalLight(0xffffff, 2.4); l.position.set(-1, 2.5, 3); scene.add(l);
  fighter.root.position.set(0, 0, 0); fighter.root.rotation.y = 0; scene.add(fighter.root); fighter.root.updateMatrixWorld(true);
  const head = fighter.bones['DEF-head'] ? fighter.bones['DEF-head'].getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.6, 0);
  const hands = fighter.gloves.filter((g) => g.visible); hands.forEach((g) => (g.visible = false));
  cam.position.set(head.x + 0.18, head.y + 0.08, head.z + 1.15); cam.lookAt(head.x, head.y + 0.07, head.z);
  renderer.setClearColor(0x000000, 0); renderer.render(scene, cam);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const h = canvas.height, w = canvas.width; c.getContext('2d').drawImage(canvas, (w - h) / 2, 0, h, h, 0, 0, size, size);
  hands.forEach((g) => (g.visible = true));
  fighter.root.position.copy(at); fighter.root.rotation.y = yaw; if (home) home.add(fighter.root); else fighter.root.removeFromParent();
  return c.toDataURL();
}

export class Ring {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07070A);
    this.scene.fog = new THREE.Fog(0x07070A, 22, 48);
    this.camera = new THREE.PerspectiveCamera(50, aspect(), 0.1, 120);
    this.built = false;
    this.screenCanvas = document.createElement('canvas'); this.screenCanvas.width = 1024; this.screenCanvas.height = 548;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.ropeAt = { value: new THREE.Vector3() }; this.ropeGive = { value: new THREE.Vector2() }; // where a body leans on the ropes, and how far they give
    // What the camera does with the picture: soft from a little behind the fight, a glow and a warm and cool grade.
    this.look = { near: 9, far: 20, soft: 0.72, glow: 0.55, mood: [1, 1, 1, 1], hurt: 0 };
  }
  async build() {
    if (this.built) return;
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xb8c0ff, 0x14080a, 0.35));
    const sun = this.sun = new THREE.DirectionalLight(0xFFF4E6, 2.7);
    sun.position.set(-3, 14, -6); sun.castShadow = true;
    // The shadow picture follows the fight, so it can be small and fine with a soft edge.
    sun.shadow.mapSize.set(1536, 1536); sun.shadow.radius = 3.2;
    const sc = sun.shadow.camera; sc.left = -6.5; sc.right = 6.5; sc.top = 6.5; sc.bottom = -6.5; sc.near = 2; sc.far = 26;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.015;
    s.add(sun, sun.target);
    for (const [x, z, c, i] of [[-8, -5, 0xffffff, 38], [8, -5, 0xffffff, 38], [-8, 5, 0xfff2e0, 30], [8, 5, 0xfff2e0, 30]]) {
      const l = new THREE.SpotLight(c, i * 2.3, 30, Math.PI / 4.2, 0.55, 1.4);
      l.position.set(x, 11, z); l.target.position.set(x * 0.3, 0, z * 0.3); s.add(l, l.target);
    }
    // Light from the far side: draws the edge of the bodies against the dark hall.
    const rim = new THREE.DirectionalLight(0xA9C4FF, 1.5); rim.position.set(5, 6, 12); s.add(rim);
    const rim2 = new THREE.DirectionalLight(0xFF6A5A, 0.9); rim2.position.set(-9, 4, 8); s.add(rim2);
    const red = new THREE.PointLight(0xff2020, 60, 30, 1.6); red.position.set(14, 5, 10); s.add(red);
    const red2 = new THREE.PointLight(0xff2020, 60, 30, 1.6); red2.position.set(-14, 5, 10); s.add(red2);
    const pics = ringPictures(), [print, fabric, leather, metal, fabricN, leatherN, metalN] = await Promise.all([pics.print, pics.fabric, pics.leather, pics.metal, pics.fabricN, pics.leatherN, pics.metalN]);
    const env = s.environment = hallLight(renderer); s.environmentIntensity = 0.32;
    const hallAll = this.hall = new Hall(s, metal); this.bits = new Bits(s, hallAll); this.streaks = [new Streak(s), new Streak(s), new Streak(s)];
    for (const [name, kind, mapKind] of RING_PARTS) {
      const obj = await loadOBJ(`./models/ring/${name}.obj`);
      const geo = firstGeo(obj);
      if (!geo) continue;
      let mat;
      if (kind === 'canvas') {
        this.canvas = new Canvas(print, fabric, fabricN); s.add(this.canvas.mesh, this.canvas.drops);
        continue;
      } else if (kind === 'neon') {
        mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.action).multiplyScalar(2.2) });
      } else if (kind === 'screen') {
        // The file's picture coordinates are metres; each of the two screens shows the whole picture.
        const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) { const x = p.getX(i); uv[i * 2] = ((x > 0 ? 15.82 : -12.45) - x) / 3.37; uv[i * 2 + 1] = (p.getY(i) - 2.8) / 2.2; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        mat = new THREE.MeshBasicMaterial({ map: this.screenTex, color: new THREE.Color(1.35, 1.35, 1.35), side: THREE.DoubleSide, fog: false });
      } else {
        const map = mapKind === 'fabric' ? fabric : mapKind === 'leather' ? leather : metal;
        mat = new THREE.MeshStandardMaterial({ color: kind, map: map || null, roughness: mapKind === 'metal' ? 0.32 : mapKind === 'leather' ? 0.42 : 0.8, metalness: mapKind === 'metal' ? 0.85 : 0,
          normalMap: mapKind === 'fabric' ? fabricN : mapKind === 'leather' ? leatherN : metalN, normalScale: new THREE.Vector2(0.9, 0.9) });
      }
      if (mat.isMeshStandardMaterial) nearFade(mat);
      if (/Ring_(Rope|Strap)/.test(name)) ropeBend(mat, this.ropeAt, this.ropeGive);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = /Ring_(Post|Rope|Pad|Strap)/.test(name);
      m.receiveShadow = true;
      s.add(m);
    }
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x0E0D12, roughness: 0.95 }));
    hall.rotation.x = -Math.PI / 2; hall.position.y = -0.6; hall.receiveShadow = true; s.add(hall);
    // Crowd: instanced fans in rows behind and beside the ring.
    const seats = [];
    for (let row = 0; row < 5; row++) {
      const zBack = 9.6 + row * 1.25, y = -0.6 + row * 0.72;
      for (let x = -17; x <= 17; x += 1.05) seats.push([x + (row % 2) * 0.5, y, zBack, Math.PI]);
      for (let z = -4; z <= 13; z += 1.1) { seats.push([-14 - row * 1.25, y, z, Math.PI / 2]); seats.push([14 + row * 1.25, y, z, -Math.PI / 2]); }
    }
    // The stands are painted light, not lit: cool from above, red from the ring side. A real light would not reach them.
    const mc = document.createElement('canvas'); mc.width = mc.height = 64; const mg = mc.getContext('2d');
    let gr = mg.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#C9D6F4'); gr.addColorStop(0.22, '#6A7086'); gr.addColorStop(0.55, '#2C2A35'); gr.addColorStop(1, '#120D12'); mg.fillStyle = gr; mg.fillRect(0, 0, 64, 64);
    gr = mg.createRadialGradient(4, 40, 2, 4, 40, 34); gr.addColorStop(0, 'rgba(225,50,45,.75)'); gr.addColorStop(1, 'rgba(225,50,45,0)'); mg.fillStyle = gr; mg.fillRect(0, 0, 64, 64);
    const matcap = new THREE.CanvasTexture(mc); matcap.colorSpace = THREE.SRGBColorSpace;
    // The steps they stand on.
    const step = new THREE.MeshBasicMaterial({ color: 0x0E0D13 }), edge = new THREE.MeshBasicMaterial({ color: 0x2A2430 });
    for (let row = 1; row < 5; row++) {
      const y = -0.6 + row * 0.72, a = 9 + row * 1.25;
      const put = (w, h, d, x, yy, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, yy, z); s.add(b); };
      put(36, 0.72, 1.25, 0, y - 0.36, a + 0.62, step); put(36, 0.04, 0.05, 0, y, a, edge);
      for (const k of [-1, 1]) { put(1.25, 0.72, 19, k * (a + 5.05), y - 0.36, 4.5, step); put(0.05, 0.04, 19, k * (a + 4.42), y, 4.5, edge); }
    }
    // Two poses share their seats and take turns (venue.js), so the stands clap, jump and pump their fists.
    const ACTS = [['Fan_Stand'], ['Fan_ClapOpen', 'Fan_ClapShut', 2.6], ['Fan_CheerA', 'Fan_CheerB', 1.2], ['Fan_PumpUp', 'Fan_PumpDown', 1.7], ['Fan_Phone'], ['Fan_ClapOpen', 'Fan_ClapShut', 3.1]];
    const byAct = ACTS.map(() => []);
    seats.forEach((st, k) => byAct[(k * 5 + (k >> 2)) % ACTS.length].push(st));
    const tops = [0xC4C4D6, 0x8A86A6, 0xD0646E, 0x86A4D0, 0xE0E0F0, 0xEC706C, 0x94B2C4, 0xB4B08E];
    const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc3 = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < ACTS.length; i++) for (const n of [0, 1]) {
      if (typeof ACTS[i][n] !== 'string') continue;
      const geo = firstGeo(await loadOBJ(`./models/crowd/${ACTS[i][n]}.obj`)), here = byAct[i];
      if (!geo || !here.length) continue;
      const inst = new THREE.InstancedMesh(geo, fanMaterial(matcap, hallAll, ACTS[i][2] || 0, n === 0), here.length);
      here.forEach((st, j) => {
        e.set(0, st[3] + (Math.sin(j * 7.3) * 0.25), 0); q.setFromEuler(e);
        const s1 = 0.92 + ((j * 37) % 10) / 60; sc3.set(s1, s1, s1);
        m4.compose(new THREE.Vector3(st[0], st[1], st[2]), q, sc3); inst.setMatrixAt(j, m4);
        col.setHex(tops[(i * 3 + j) % tops.length]); inst.setColorAt(j, col);
      });
      s.add(inst);
    }
    this.built = true;
  }
  setScreens(title, name) {
    const c = this.screenCanvas.getContext('2d');
    const g = c.createLinearGradient(0, 0, 1024, 548); g.addColorStop(0, '#7A1014'); g.addColorStop(0.55, '#E1252B'); g.addColorStop(1, '#5A0B0F'); c.fillStyle = g; c.fillRect(0, 0, 1024, 548);
    c.fillStyle = 'rgba(0,0,0,.28)'; for (let i = -2; i < 9; i++) { c.beginPath(); c.moveTo(i * 150, 548); c.lineTo(i * 150 + 60, 548); c.lineTo(i * 150 + 260, 0); c.lineTo(i * 150 + 200, 0); c.fill(); }
    c.fillStyle = '#0A0A0C'; c.fillRect(0, 0, 1024, 104); c.textAlign = 'center';
    c.fillStyle = '#F4F4F6'; c.font = '600 54px Inter, sans-serif'; c.fillText(title.toUpperCase(), 512, 72, 940);
    c.font = 'italic 800 230px "Barlow Condensed", sans-serif'; c.fillText(name.toUpperCase().slice(0, 18), 512, 400, 940);
    c.textAlign = 'left';
    this.screenTex.needsUpdate = true;
  }
  activate(update) {
    view.scene = this.scene; view.camera = this.camera; view.visible = true; view.look = this.look;
    this.camera.aspect = aspect(); this.camera.updateProjectionMatrix();
    this.ground();
    view.update = update;
  }
  ground() { renderer.setClearColor(0x07070A, 1); }
  follow(x, z) { const g = 13 / 1536, X = Math.round(x / g) * g, Z = Math.round(z / g) * g; this.sun.target.position.set(X, 0, Z); this.sun.position.set(X - 3, 14, Z - 6); }
  setCity(city, words) {  this.hall.setCity(city || 0); this.hall.setWords(words); this.canvas.dry(); }
  crowdBounce(t, excite) {
    this.hall.update(t, excite, renderer.domElement.height);
  }
}

export function startLoop() { resize(); loop(); }
