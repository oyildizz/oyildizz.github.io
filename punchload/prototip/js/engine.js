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
let gloveGeo = null;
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
  const glove = await loadOBJ('./models/Glove.obj');
  glove.traverse((o) => { if (o.isMesh && !gloveGeo) gloveGeo = o.geometry; });
  if (gloveGeo) gloveGeo.computeVertexNormals();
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

// ---------- fighter ----------
const tmpV = new THREE.Vector3();
export class Fighter {
  constructor(gltf, opts = {}) {
    this.opts = opts;
    this.root = new THREE.Group();
    this.body = SkeletonUtils.clone(gltf.scene);
    this.root.add(this.body);
    this.mats = [];
    const tint = opts.tint;
    this.body.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        let m;
        if (tint != null || !o.material.map) {
          m = new THREE.MeshStandardMaterial({ color: tint != null ? tint : 0xBFC1C8, roughness: 0.55, metalness: 0.05 });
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
    // Gloves at the wrists (the game draws its own gloves).
    this.gloves = [];
    const gc = opts.glove != null ? opts.glove : 0xE1252B;
    this.gloveMat = new THREE.MeshStandardMaterial({ color: gc, roughness: 0.35, metalness: 0.1, emissive: new THREE.Color(0) });
    const reach = opts.gloved ? 0.05 : 0.08;
    for (const side of ['L', 'R']) {
      const hand = this.bones['DEF-hand' + side];
      if (!hand || !gloveGeo) continue;
      const g = new THREE.Mesh(gloveGeo, this.gloveMat);
      g.castShadow = true;
      this.body.updateMatrixWorld(true);
      hand.getWorldScale(tmpV);
      const s = 0.19 / (tmpV.x || 1);
      g.scale.set(s, s * 1.08, s);
      g.position.set(0, reach / (tmpV.y || 1), 0.01 / (tmpV.z || 1));
      hand.add(g); this.gloves.push(g);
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
    if (this.flash > 0) {
      this.flash -= dt;
      const k = Math.max(0, this.flash / (this.flashMax || 0.12)) * (this.flashRed ? 0.9 : 0.55);
      // White flash = this fighter took a hit from the player; red = the player got hit.
      for (const m of this.mats) m.emissive.setRGB(k, this.flashRed ? k * 0.05 : k * 0.9, this.flashRed ? k * 0.05 : k * 0.9);
    }
  }
  setGlowGloves(on) { this.gloveMat.emissive.setHex(on ? 0x401008 : 0x000000); }
  // A simple procedural gun held in the right hand; shown only while shooting.
  holdGun(kind = 'pistol') {
    if (this.gloves[1]) { this.gloves[1].visible = false; }
    if (this.gun) { this.gun.visible = true; return this.gun; }
    const hand = this.bones['DEF-handR'];
    if (!hand) return null;
    const metal = new THREE.MeshStandardMaterial({ color: 0x1b1b20, roughness: 0.35, metalness: 0.8 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xFF9500, roughness: 0.5, metalness: 0.2 });
    const g = new THREE.Group();
    const long = kind === 'machine_gun' || kind === 'sniper' || kind === 'shotgun';
    const len = long ? 0.42 : 0.22;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, len, 0.07), metal); body.position.set(0, len / 2, 0.03);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8), metal); barrel.position.set(0, len + 0.04, 0.045);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.1), accent); grip.position.set(0, 0.03, -0.03);
    g.add(body, barrel, grip);
    if (long) { const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.09), metal); mag.position.set(0, len * 0.55, -0.04); g.add(mag); }
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, len + 0.09, 0.045); g.add(this.muzzle);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.body.updateMatrixWorld(true);
    hand.getWorldScale(tmpV);
    g.scale.set(1 / (tmpV.x || 1), 1 / (tmpV.y || 1), 1 / (tmpV.z || 1));
    g.position.set(0, 0.06 / (tmpV.y || 1), 0.04 / (tmpV.z || 1));
    hand.add(g); this.gun = g;
    return g;
  }
  hideGun() { if (this.gun) { this.gun.visible = false; } if (this.gloves[1]) { this.gloves[1].visible = true; } }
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
  dispose() { for (const m of this.setMats) m.dispose(); this.mixer.stopAllAction(); this.root.removeFromParent(); for (const m of this.mats) m.dispose(); this.gloveMat.dispose(); }
}

export async function makeFighter(name, opts = {}) {
  // A picture that fails to load leaves the body's own colours.
  const [g, picture] = await Promise.all([loadGLB(BODY_URL(name)), opts.picture ? loadPicture(opts.picture).catch(() => null) : null]);
  const isMannequin = name === 'Mannequin';
  const f = new Fighter(g, { ...opts, tint: isMannequin ? (opts.tint != null ? opts.tint : 0xBFC1C8) : null, gloved: !isMannequin });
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
    this.fighter = null; this.frame = 'lobby'; this.camPos = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.t = 0;
  }
  async setFighter(name, opts) {
    const f = await makeFighter(name, opts);
    if (this.fighter) this.fighter.dispose();
    this.fighter = f; this.scene.add(f.root);
    f.face(Math.PI, true);
    f.setBase('Mx_Idle', 1);
    return f;
  }
  framing(kind) {
    this.frame = kind;
    // World x is mirrored (screen right is -x when looking down +z), so a look point at -x puts the fighter on the left.
    const F = {
      lobby: { pos: [-0.95, 1.32, -2.85], look: [-0.95, 1.22, 0] },
      result: { pos: [-1.05, 1.3, -3.1], look: [-1.05, 1.15, 0] },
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
    if (this.fighter) this.fighter.update(dt);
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

export async function loadRingAssets() {
  const parts = RING_PARTS.map((p) => loadOBJ(`./models/ring/${p[0]}.obj`));
  const fans = FANS.map((f) => loadOBJ(`./models/crowd/${f}.obj`));
  const tex = [loadTex('./img/ringprint.png'), loadTex('./img/Fabric082A_c.jpg', true, 3), loadTex('./img/Leather025_c.jpg', true, 2), loadTex('./img/Metal049A_c.jpg', true, 2)];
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
    const [print, fabric, leather, metal] = await Promise.all([loadTex('./img/ringprint.png'), loadTex('./img/Fabric082A_c.jpg', true, 3), loadTex('./img/Leather025_c.jpg', true, 2), loadTex('./img/Metal049A_c.jpg', true, 2)]);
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
          mat.map = print;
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
    renderer.setClearColor(0x07070A, 1);
    view.update = update;
  }
  crowdBounce(t, excite) {
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      f.position.y = Math.max(0, Math.sin(t * (6 + i) + i)) * 0.05 * (0.4 + excite);
    }
  }
}

export function startLoop() { resize(); loop(); }
