import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { OBJLoader } from '../lib/addons/loaders/OBJLoader.js';
import * as SkeletonUtils from '../lib/addons/utils/SkeletonUtils.js';
import { CLIP_TIMES, PAL } from './data.js';

export { THREE };

// ---------- renderer ----------
export const canvas = document.getElementById('gl');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000, 0);
let pixelCap = 2;
export function setQuality(low) { pixelCap = low ? 1.25 : 2; resize(); }
export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  if (view.camera) { view.camera.aspect = w / h; view.camera.updateProjectionMatrix(); }
}

// The current view: a scene, a camera and an update callback. Screens switch views.
export const view = { scene: null, camera: null, update: null, visible: true };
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
  if (fpsT > 2) { const fps = frames / fpsT; frames = 0; fpsT = 0; if (fps < 38 && pixelCap > 1.25) { lowFps++; if (lowFps >= 2) setQuality(true); } }
  if (view.update) view.update(gdt, dt);
  if (view.scene && view.camera && view.visible) renderer.render(view.scene, view.camera);
  else renderer.clear();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

// ---------- assets ----------
export const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager);
const objLoader = new OBJLoader(manager);
const texLoader = new THREE.TextureLoader(manager);
const cache = new Map();
export function loadGLB(url) {
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => gltfLoader.load(url, res, undefined, rej)));
  return cache.get(url);
}
export function loadOBJ(url) {
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => objLoader.load(url, res, undefined, rej)));
  return cache.get(url);
}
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
export function loadGear(icon) {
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
  await Promise.all([loadGear('BoxingGlove'), loadGear('Fist')]);
}

export const BODY_URL = (name) => (name === 'Mannequin' ? './models/mannequin.glb' : `./models/${name}.glb`);
export function preloadBody(name) { return loadGLB(BODY_URL(name)); }
// A painted picture for a body (see RIVAL_BODY in data.js); loaded once and shared by everyone who wears it.
const pictures = new Map();
export function loadPicture(url) {
  if (!pictures.has(url)) pictures.set(url, new THREE.TextureLoader().loadAsync(url).then((t) => {
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }));
  return pictures.get(url);
}

// The player's own colours: every body has a map that says which part (skin, hair, kit) a pixel belongs to.
const PARTS = {'FighterA': ['trim', 'wrap', 'hair', 'skin', 'bottom', 'top', 'shoe'], 'FighterD': ['hair', 'trim', 'skin', 'top', 'bottom'], 'ChampionIstanbul': ['wrap', 'bottom', 'hair', 'skin', 'top', 'shoe'], 'ChampionBerlin': ['hair', 'skin', 'top', 'bottom'], 'ChampionRio': ['trim', 'top', 'hair', 'skin', 'bottom'], 'ChampionMarseille': ['top', 'hair', 'skin', 'bottom', 'shirt']};
export const partsOf = (body) => PARTS[body] || [];
const sources = new Map(), painted = new Map();
const image = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
function sourceOf(body) {
  if (!sources.has(body)) sources.set(body, Promise.all(['jpg', 'png'].map((e) => image(`./img/look/${body}.${e}`))).then((pair) => {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('2d', { willReadFrequently: true });
    return pair.map((i) => { g.drawImage(i, 0, 0, 1024, 1024); return g.getImageData(0, 0, 1024, 1024); });
  }));
  return sources.get(body);
}
export function paintBody(body, colors) {
  const key = body + JSON.stringify(colors);
  if (!painted.has(key)) {
    if (painted.size > 6) { const [k, t] = painted.entries().next().value; painted.delete(k); t.then((x) => setTimeout(() => x.dispose(), 3000)); }
    painted.set(key, sourceOf(body).then(([base, map]) => {
      const out = new ImageData(new Uint8ClampedArray(base.data), 1024, 1024), d = out.data, m = map.data;
      const pal = PARTS[body].map((p) => (colors[p] != null ? [colors[p] >> 16, (colors[p] >> 8) & 255, colors[p] & 255] : null));
      for (let i = 0; i < d.length; i += 4) {
        const c = m[i] ? pal[Math.round(m[i] / 28) - 1] : null;
        if (!c) continue;
        const q = (m[i + 1] / 252) * 1.7;
        d[i] = c[0] * q; d[i + 1] = c[1] * q; d[i + 2] = c[2] * q;
      }
      const full = document.createElement('canvas'), half = document.createElement('canvas');
      full.width = full.height = 1024; half.width = half.height = 512;
      full.getContext('2d').putImageData(out, 0, 0); half.getContext('2d').drawImage(full, 0, 0, 512, 512);
      const t = new THREE.CanvasTexture(half);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      return t;
    }));
  }
  return painted.get(key);
}

// ---------- fighter ----------
const tmpV = new THREE.Vector3();
export class Fighter {
  constructor(gltf, opts = {}) {
    this.opts = opts;
    this.root = new THREE.Group();
    this.body = SkeletonUtils.clone(gltf.scene);
    this.root.add(this.body);
    this.mats = [];
    const bodyTint = opts.tint;
    this.body.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        let m;
        if (bodyTint != null || !o.material.map) {
          m = new THREE.MeshStandardMaterial({ color: bodyTint != null ? bodyTint : 0xBFC1C8, roughness: 0.55, metalness: 0.05 });
        } else {
          m = o.material.clone();
          m.roughness = 0.7; m.metalness = 0;
        }
        m.emissive = new THREE.Color(0x000000);
        o.material = m; this.mats.push(m);
      }
    });
    this.bones = {};
    this.body.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    // What the hands wear: the picked glove, brass knuckles, claws or chain.
    this.gloves = []; this.gearMats = [];
    const icon = opts.gear || 'BoxingGlove';
    const tint = opts.glove != null && (icon === 'BoxingGlove' || opts.gearTint) ? opts.glove : null;
    this.handScale = icon === 'BoxingGlove' ? 0.2 : icon === 'BrassKnuckles' ? 0.2 : 0.18;
    for (const side of ['L', 'R']) {
      const g = this.wear(icon, side, tint, this.handScale);
      if (g) this.gloves.push(g);
    }
    // Season set from the Arena Pass: a waistband on the trunks and a robe for the lobby and the ring entrance.
    this.robe = null; this.band = null; this.setMats = [];
    if (opts.robe != null || opts.band != null) this.dress(opts);
    this.mixer = new THREE.AnimationMixer(this.body);
    this.actions = {};
    this.base = null; this.shot = null; this.shotEnd = 0; this.time = 0;
    this.yaw = 0; this.targetYaw = 0;
    this.flash = 0;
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
    this.flash = red ? 0.3 : 0.12; this.flashMax = this.flash; this.flashRed = red;
  }
  guard(on) {
    if (on) {
      const r = this.clipScale('Mx_Block');
      this.oneShot('Mx_Block', { from: 0, speed: 1.6, clamp: true, pauseAt: 0.2083 * r, fade: 0.08 });
    } else if (this.shot === this.actions.Mx_Block) this.release(0.12);
  }
  ko() { this.oneShot('Mx_KnockedOut', { from: 0, speed: 1.1, clamp: true, fade: 0.06 }); }
  victory() { this.oneShot('Mx_Victory', { from: 0, speed: 1, clamp: true, fade: 0.25 }); }
  face(yaw, instant = false) { this.targetYaw = yaw; if (instant) { this.yaw = yaw; this.root.rotation.y = yaw; } }
  update(dt) {
    this.time += dt;
    if (this.shot && this.pauseAt != null && this.shot.time >= this.pauseAt) { this.shot.time = this.pauseAt; this.shot.timeScale = 0; }
    if (this.shot && this.time >= this.shotEnd) this.release();
    this.mixer.update(dt);
    let d = this.targetYaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const step = 15.7 * dt;
    this.yaw += Math.abs(d) < step ? d : Math.sign(d) * step;
    this.root.rotation.y = this.yaw;
    this.placeGun();
    if (this.flash > 0) {
      this.flash -= dt;
      const k = Math.max(0, this.flash / (this.flashMax || 0.12)) * (this.flashRed ? 0.9 : 0.55);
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
  dress(opts) {
    const hips = this.bones['DEF-hips'];
    if (!hips) return;
    this.body.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.body);
    const H = Math.max(1, box.max.y - box.min.y);
    const hp = hips.getWorldPosition(new THREE.Vector3());
    const holder = new THREE.Group();
    const q = hips.getWorldQuaternion(new THREE.Quaternion()).invert();
    const ws = hips.getWorldScale(new THREE.Vector3());
    holder.quaternion.copy(q); holder.scale.set(1 / (ws.x || 1), 1 / (ws.y || 1), 1 / (ws.z || 1));
    hips.add(holder);
    const mat = (c, rough = 0.8) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.05, side: THREE.DoubleSide }); this.setMats.push(m); return m; };
    const trim = opts.trim != null ? opts.trim : 0xE8B04B;
    if (opts.band != null) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.098, H * 0.1, H * 0.034, 24, 1, true), mat(opts.band, 0.6));
      band.position.y = -H * 0.012; band.scale.z = 0.78; holder.add(band); this.band = band;
    }
    if (opts.robe != null) {
      const robe = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.098, H * 0.135, H * 0.5, 28, 1, true), mat(opts.robe));
      shell.position.y = H * 0.05; shell.scale.z = 0.74; shell.castShadow = true; robe.add(shell);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(H * 0.085, H * 0.014, 8, 28), mat(trim, 0.5));
      collar.rotation.x = Math.PI / 2; collar.position.y = H * 0.3; collar.scale.y = 0.74; robe.add(collar);
      const sash = new THREE.Mesh(new THREE.TorusGeometry(H * 0.108, H * 0.012, 8, 28), mat(trim, 0.5));
      sash.rotation.x = Math.PI / 2; sash.position.y = H * 0.01; sash.scale.y = 0.76; robe.add(sash);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(H * 0.03, H * 0.5, H * 0.008), mat(trim, 0.5));
      strip.position.set(0, H * 0.05, H * 0.087); strip.rotation.x = -0.07; robe.add(strip);
      holder.add(robe); this.robe = robe; robe.visible = !!opts.robeOn;
    }
  }
  setRobe(on) { if (this.robe) this.robe.visible = on; }
  dispose() { for (const m of this.setMats) m.dispose(); this.mixer.stopAllAction(); this.root.removeFromParent(); for (const m of this.mats) m.dispose(); for (const m of this.gearMats) m.dispose(); }
}

export async function makeFighter(name, opts = {}) {
  // A picture that fails to load leaves the body's own colours.
  const [g, picture] = await Promise.all([loadGLB(BODY_URL(name)), opts.paint ? paintBody(name, opts.paint).catch(() => null) : opts.picture ? loadPicture(opts.picture).catch(() => null) : null,
    ...[opts.gear, opts.gun].filter(Boolean).map((k) => loadGear(k))]);
  const isMannequin = name === 'Mannequin';
  const f = new Fighter(g, { ...opts, tint: isMannequin ? (opts.tint != null ? opts.tint : 0xBFC1C8) : null, gloved: !isMannequin });
  if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
  if (picture) for (const m of f.mats) if (m.map) m.map = picture;
  return f;
}

// ---------- showcase (lobby, result, character) ----------
export class Showcase {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 50);
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xdfe3ff, 0x1a0a0a, 0.55));
    const key = new THREE.SpotLight(0xffffff, 60, 14, Math.PI / 5, 0.6, 1.6);
    key.position.set(1.8, 4.5, -3.2); key.target.position.set(0, 1, 0); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xff2a2a, 2.6); rim.position.set(-2.5, 2.8, 3.5); s.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffb070, 0.9); rim2.position.set(3, 2, 2.5); s.add(rim2);
    const fill = new THREE.DirectionalLight(0x8fa0ff, 0.35); fill.position.set(-2, 1.5, -4); s.add(fill);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.ShadowMaterial({ opacity: 0.55 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
    this.fighter = null; this.group = []; this.frame = 'lobby'; this.camPos = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.t = 0;
  }
  async setFighter(name, opts) { return this.setGroup([{ name, opts }]); }
  // One fighter in the middle, or a leader with two behind him.
  async setGroup(list) {
    const turn = this.turn = (this.turn || 0) + 1;
    const made = await Promise.all(list.map((l) => makeFighter(l.name, l.opts)));
    if (turn !== this.turn) { made.forEach((f) => f.dispose()); return this.fighter; } // a newer picture was asked for
    for (const f of this.group) f.dispose();
    this.group = made; this.fighter = made[0];
    made.forEach((f, i) => {
      const side = i === 0 ? 0 : i === 1 ? 1 : -1;
      f.root.position.set(side * 0.62, 0, side ? 0.9 : 0);
      this.scene.add(f.root);
      f.face(Math.PI - side * 0.22, true);
      f.setBase('Mx_Idle', 1); f.update(i * 0.7);
    });
    return this.fighter;
  }
  framing(kind) {
    this.frame = kind;
    // World x is mirrored (screen right is -x when looking down +z), so a look point at -x puts the fighter on the left.
    const F = {
      lobby: { pos: [-0.95, 1.32, -2.85], look: [-0.95, 1.22, 0] },
      result: { pos: [-1.12, 1.42, -3.45], look: [-1.12, 1.24, 0] },
      brief: { pos: [0.1, 1.28, -3.0], look: [0.1, 1.17, 0] },
      crowd: { pos: [0.16, 1.35, -3.5], look: [0.16, 1.15, 0] },
      look: { pos: [-0.98, 1.3, -3.05], look: [-0.98, 1.1, 0] },
      center: { pos: [0, 1.3, -3.4], look: [0, 1.05, 0] },
      pass: { pos: [-1.77, 1.5, -3.3], look: [-1.77, 1.4, 0] },
      right: { pos: [0.9, 1.3, -2.9], look: [0.9, 1.15, 0] },
    }[kind] || { pos: [-0.95, 1.32, -2.85], look: [-0.95, 1.22, 0] };
    this.camPos.fromArray(F.pos); this.look.fromArray(F.look);
  }
  activate() {
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
    this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix();
    renderer.setClearColor(0x000000, 0);
    view.update = (dt) => this.update(dt);
  }
  update(dt) {
    this.t += dt;
    const sway = Math.sin(this.t * 0.4) * 0.06;
    this.camera.position.set(this.camPos.x + sway, this.camPos.y, this.camPos.z);
    this.camera.lookAt(this.look);
    for (const f of this.group) f.update(dt);
  }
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
    const w = Math.min(0.95, 0.4 * (window.innerWidth / window.innerHeight)); // half of the picture's width, less on a narrow screen
    const at = [[w, 0, 0.42], [-w, 0, -0.42], [-w + 0.62, 0.85, -0.5], [-w - 0.62, 0.8, -0.3]];
    this.all.forEach((f, i) => {
      this.scene.add(f.root);
      f.root.position.set(at[i][0], 0, at[i][1]); f.face(Math.PI + at[i][2], true); f.update(0.01);
    });
    this.base = this.all.map((f) => f.root.position.x);
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
    this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix();
    renderer.setClearColor(0x000000, 0);
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / 0.35), out = Math.pow(1 - k, 3) * 1.6;
    this.camera.position.set(0, 1.42, -4.7 + Math.min(1, this.t / 2.4) * 0.3);
    this.camera.lookAt(0, 1.36, 0);
    this.all.forEach((f, i) => { f.root.position.x = this.base[i] + (i ? -out : out); f.update(dt); });
  }
  leave() { this.all.forEach((f, i) => { if (this.home[i]) this.home[i].add(f.root); else f.dispose(); }); this.all = null; }
}

export async function loadRingAssets() {
  const parts = RING_PARTS.map((p) => loadOBJ(`./models/ring/${p[0]}.obj`));
  const fans = FANS.map((f) => loadOBJ(`./models/crowd/${f}.obj`));
  const tex = [loadTex('./img/ringfloor.jpg'), loadTex('./img/Fabric082A_c.jpg', true, 3), loadTex('./img/Leather025_c.jpg', true, 2), loadTex('./img/Metal049A_c.jpg', true, 2)];
  await Promise.all([...parts, ...fans, ...tex]);
}

function firstGeo(obj) { let g = null; obj.traverse((o) => { if (o.isMesh && !g) g = o.geometry; }); return g; }

export class Ring {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07070A);
    this.scene.fog = new THREE.Fog(0x07070A, 22, 48);
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 120);
    this.built = false;
    this.screenCanvas = document.createElement('canvas'); this.screenCanvas.width = 1024; this.screenCanvas.height = 256;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.fans = [];
  }
  async build() {
    if (this.built) return;
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xb8c0ff, 0x14080a, 0.35));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 14, -6); sun.target.position.set(0, 0, 0); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -13; sc.right = 13; sc.top = 9; sc.bottom = -9; sc.near = 2; sc.far = 30;
    sun.shadow.bias = -0.0006;
    s.add(sun, sun.target);
    for (const [x, z, c, i] of [[-8, -5, 0xffffff, 38], [8, -5, 0xffffff, 38], [-8, 5, 0xfff2e0, 30], [8, 5, 0xfff2e0, 30]]) {
      const l = new THREE.SpotLight(c, i * 6, 30, Math.PI / 4.2, 0.55, 1.4);
      l.position.set(x, 11, z); l.target.position.set(x * 0.3, 0, z * 0.3); s.add(l, l.target);
    }
    const red = new THREE.PointLight(0xff2020, 60, 30, 1.6); red.position.set(14, 5, 10); s.add(red);
    const red2 = new THREE.PointLight(0xff2020, 60, 30, 1.6); red2.position.set(-14, 5, 10); s.add(red2);
    const [print, fabric, leather, metal] = await Promise.all([loadTex('./img/ringfloor.jpg'), loadTex('./img/Fabric082A_c.jpg', true, 3), loadTex('./img/Leather025_c.jpg', true, 2), loadTex('./img/Metal049A_c.jpg', true, 2)]);
    for (const [name, kind, mapKind] of RING_PARTS) {
      const obj = await loadOBJ(`./models/ring/${name}.obj`);
      const geo = firstGeo(obj);
      if (!geo) continue;
      let mat;
      if (kind === 'canvas') {
        mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
        if (print) {
          // RingPrint covers x and z in +-(11.35+0.32) and +-(6.85+0.32).
          const g2 = geo.clone(); const p = g2.attributes.position; const uv = new Float32Array(p.count * 2);
          const hw = 11.67, hd = 7.17;
          for (let i = 0; i < p.count; i++) { uv[i * 2] = 0.5 - p.getX(i) / (2 * hw); uv[i * 2 + 1] = 0.5 + p.getZ(i) / (2 * hd); }
          g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          mat.map = print; mat.color.setHex(0xa2a2ac);
          const m = new THREE.Mesh(g2, mat); m.receiveShadow = true; s.add(m);
          continue;
        }
        mat.color.setHex(0x2E3A50);
      } else if (kind === 'neon') {
        mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.action).multiplyScalar(1.6) });
      } else if (kind === 'screen') {
        mat = new THREE.MeshBasicMaterial({ map: this.screenTex, color: 0xffffff });
      } else {
        const map = mapKind === 'fabric' ? fabric : mapKind === 'leather' ? leather : metal;
        mat = new THREE.MeshStandardMaterial({ color: kind, map: map || null, roughness: mapKind === 'metal' ? 0.35 : 0.7, metalness: mapKind === 'metal' ? 0.8 : 0 });
      }
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = name.startsWith('Ring_Post') || name.startsWith('Ring_Rope');
      m.receiveShadow = true;
      s.add(m);
    }
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x0E0D12, roughness: 0.95 }));
    hall.rotation.x = -Math.PI / 2; hall.position.y = -0.6; hall.receiveShadow = true; s.add(hall);
    // Crowd: instanced fans in rows behind and beside the ring.
    const seats = [];
    for (let row = 0; row < 3; row++) {
      const zBack = 9.6 + row * 1.25, y = -0.6 + row * 0.55;
      for (let x = -15; x <= 15; x += 1.05) seats.push([x + (row % 2) * 0.5, y, zBack, Math.PI]);
      for (let z = -4; z <= 8.5; z += 1.1) { seats.push([-14 - row * 1.25, y, z, Math.PI / 2]); seats.push([14 + row * 1.25, y, z, -Math.PI / 2]); }
    }
    const byPose = FANS.map(() => []);
    let k = 0;
    for (const st of seats) { byPose[(k * 5 + (k >> 2)) % FANS.length].push(st); k++; }
    const tops = [0x3a3a44, 0x2a2833, 0x5a1a1e, 0x1e2a3a, 0x444450, 0x7a2020, 0x22303a, 0x30302a];
    const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc3 = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < FANS.length; i++) {
      const geo = firstGeo(await loadOBJ(`./models/crowd/${FANS[i]}.obj`));
      if (!geo || !byPose[i].length) continue;
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
      const inst = new THREE.InstancedMesh(geo, mat, byPose[i].length);
      byPose[i].forEach((st, j) => {
        e.set(0, st[3] + (Math.sin(j * 7.3) * 0.25), 0); q.setFromEuler(e);
        const s1 = 0.92 + ((j * 37) % 10) / 60; sc3.set(s1, s1, s1);
        m4.compose(new THREE.Vector3(st[0], st[1], st[2]), q, sc3); inst.setMatrixAt(j, m4);
        col.setHex(tops[(i * 3 + j) % tops.length]); inst.setColorAt(j, col);
      });
      inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      s.add(inst); this.fans.push(inst);
    }
    this.built = true;
  }
  setScreens(title, name, accent = '#E1252B') {
    const c = this.screenCanvas.getContext('2d');
    c.fillStyle = '#0A0A0C'; c.fillRect(0, 0, 1024, 256);
    c.fillStyle = accent; c.fillRect(0, 0, 12, 256);
    c.fillStyle = '#9A9AA3'; c.font = '600 44px Inter, sans-serif'; c.fillText(title.toUpperCase(), 48, 86);
    c.fillStyle = '#F4F4F6'; c.font = 'italic 800 104px "Barlow Condensed", sans-serif'; c.fillText(name.toUpperCase().slice(0, 18), 44, 200);
    this.screenTex.needsUpdate = true;
  }
  activate(update) {
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
    this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix();
    this.ground();
    view.update = update;
  }
  ground() { renderer.setClearColor(0x07070A, 1); }
  crowdBounce(t, excite) {
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      f.position.y = Math.max(0, Math.sin(t * (6 + i) + i)) * 0.05 * (0.4 + excite);
    }
  }
}

export function startLoop() { resize(); loop(); }
