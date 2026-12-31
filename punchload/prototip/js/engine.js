import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { OBJLoader } from '../lib/addons/loaders/OBJLoader.js';
import * as SkeletonUtils from '../lib/addons/utils/SkeletonUtils.js';
import { CLIP_TIMES, PAL } from './data.js';
import { aspect, turn, viewW, viewH } from './stage.js';
import { Motion } from './motion.js';
import { applyBuild } from './builds.js';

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
  const w = viewW(), h = viewH();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; canvas.style.transform = turn(h);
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

export const BODY_URL = (name) => (name === 'Mannequin' ? './models/mannequin.glb' : `./models/${name}.glb`);
export function preloadBody(name) { return loadGLB(BODY_URL(name)); }
// A painted picture for a body (see RIVAL_BODY in data.js); loaded once and shared by everyone who wears it.
const pictures = new Map();
export function loadPicture(url) {
  if (!pictures.has(url)) pictures.set(url, new THREE.TextureLoader().loadAsync(url).then((t) => {
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }).catch((e) => { pictures.delete(url); throw e; }));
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
// A picture the game no longer shows is freed a little later: whoever wears it may still be on its way out.
function trimPainted() {
  if (painted.size <= 12) return;
  const [k, t] = painted.entries().next().value; painted.delete(k);
  t.then((x) => { x.userData.old = true; if (!x.userData.worn) x.dispose(); }).catch(() => {});
}
function pictureOf(data, n, to = n) {
  const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').putImageData(data, 0, 0);
  let out = c;
  if (to !== n) { out = document.createElement('canvas'); out.width = out.height = to; out.getContext('2d').drawImage(c, 0, 0, to, to); }
  const t = new THREE.CanvasTexture(out);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
export function paintBody(body, colors) {
  const key = body + JSON.stringify(colors);
  if (!painted.has(key)) {
    trimPainted();
    painted.set(key, sourceOf(body).then(([base, map]) => {
      const out = new ImageData(new Uint8ClampedArray(base.data), 1024, 1024), d = out.data, m = map.data;
      const pal = PARTS[body].map((p) => (colors[p] != null ? [colors[p] >> 16, (colors[p] >> 8) & 255, colors[p] & 255] : null));
      for (let i = 0; i < d.length; i += 4) {
        const c = m[i] ? pal[Math.round(m[i] / 28) - 1] : null;
        if (!c) continue;
        const q = (m[i + 1] / 252) * 1.7;
        d[i] = c[0] * q; d[i + 1] = c[1] * q; d[i + 2] = c[2] * q;
      }
      return pictureOf(out, 1024, 512);
    }));
  }
  return painted.get(key);
}

// ---------- boxing kit ----------
// All bodies share one skeleton, so a head can sit on another body. A fighter in a boxing kit is the head of the picked
// fighter on one of three clean bodies; the other three have a jacket or a belt modelled in and cannot show a bare chest.
const KIT_BODY = { FighterA: 'FighterA', ChampionBerlin: 'FighterA', ChampionRio: 'FighterA', ChampionIstanbul: 'ChampionIstanbul', ChampionMarseille: 'ChampionIstanbul', FighterD: 'FighterD' };
export const OWN_HAIR = { FighterA: 0x1A1412, FighterD: 0xC4281C, ChampionIstanbul: 0x33231B, ChampionBerlin: 0x9A6A44, ChampionRio: 0x1E1613, ChampionMarseille: 0x1C1512 };
export const OWN_SKIN = { FighterA: 0xD8976E, FighterD: 0xF9CCB0, ChampionIstanbul: 0xE0BDA4, ChampionBerlin: 0xDBA385, ChampionRio: 0xB77E5C, ChampionMarseille: 0xF7A577 };
export const kitBodies = (name) => [...new Set([name, KIT_BODY[name]])];
const KIT_PARTS = ['skin', 'hair', 'top', 'trim', 'boot', 'white', 'lace', 'own', 'under', 'bottom', 'trim'];
export const KIT_COLORS = { top: 0x1B1B20, bottom: 0xB3121C, trim: 0xE8E6EE, boot: 0x17171B, white: 0xE8E6EE, under: 0x101014 };
const kitMaps = new Map();
const pixels = async (url, n) => {
  const key = url + n;
  if (!kitMaps.has(key)) {
    if (kitMaps.size > 8) kitMaps.delete(kitMaps.keys().next().value);
    kitMaps.set(key, image(url).then((i) => {
      const c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = !url.endsWith('.png'); g.drawImage(i, 0, 0, n, n);
      return g.getImageData(0, 0, n, n).data;
    }).catch((e) => { kitMaps.delete(key); throw e; }));
  }
  return kitMaps.get(key);
};
// `kit`: { top: 'bare' | 'vest', ink }; `picture`: the painted picture whose face the body wears, when it is not the body's own.
function paintKit(name, kit, colors, picture, n) {
  const body = KIT_BODY[name], key = 'kit' + name + JSON.stringify([kit, colors, picture, n]);
  if (!painted.has(key)) {
    trimPainted();
    painted.set(key, Promise.all([pixels(body === name && picture ? picture : `./img/look/${body}.jpg`, n), pixels(`./img/look/${body}Kit.png`, n)]).then(([base, m]) => {
      const out = new ImageData(new Uint8ClampedArray(base), n, n), d = out.data, all = { ...KIT_COLORS, ...colors };
      if (all.skin == null) all.skin = OWN_SKIN[name];
      const bt = all.boot; all.lace = (bt >> 16) + ((bt >> 8) & 255) + (bt & 255) > 520 ? 0x2A2A31 : 0xE8E6EE; // laces that show on the boot
      const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];
      const pal = KIT_PARTS.map((p) => (all[p] != null ? rgb(all[p]) : null)), vest = kit.top === 'vest';
      for (let i = 0; i < d.length; i += 4) {
        let k = Math.round(m[i] / 20) - 1, q = (m[i + 1] / 252) * 1.7; const b = m[i + 2];
        if (k < 0) continue;
        if (vest && b > 40 && b < 200) { k = b > 120 ? 3 : 2; q = b > 120 ? 1 : 0.62 + 0.38 * q; }
        else if (kit.ink && b > 200) q *= 0.2;
        const c = pal[k];
        if (!c) continue;
        d[i] = c[0] * q; d[i + 1] = c[1] * q; d[i + 2] = c[2] * q;
      }
      return pictureOf(out, n);
    }));
  }
  return painted.get(key);
}

// ---------- fighter ----------
// All bodies share one skeleton and stand with the arms out when at rest, so one pattern fits everyone.
// The cloth is the body's surface pushed out a little; the pattern below is cut in the shader from the place at rest.
const PATTERN = {
  // x: how far inside the edge (metres), y: how far inside the belt
  robe: `vec2 pattern(vec3 p) {
    float ax = abs(p.x), a = min(0.6 - ax, p.y - 0.68);
    if (ax < 0.17) a = min(a, 1.485 - p.y);
    if (p.z > -0.01 && p.y > 1.0 && ax < 0.17) a = min(a, ax - (p.y - 1.04) * 0.2);
    return vec2(a, ax < 0.3 ? 0.022 - abs(p.y - 1.0) : -1.0);
  }`,
  shorts: `vec2 pattern(vec3 p) {
    float ax = abs(p.x), slit = 0.012 + max(0.0, 0.66 - p.y) * 0.34;
    float a = min(0.3 - ax, min(p.y - 0.53, 1.012 - p.y));
    if (ax > 0.13) a = min(a, max(abs(p.z + 0.02) - slit, p.y - 0.655));
    float side = ax > 0.12 ? 0.03 - abs(p.z + 0.02) : -1.0;
    return vec2(a, max(p.y - 0.968, side));
  }`,
  band: 'vec2 pattern(vec3 p) { return vec2(min(0.3 - abs(p.x), 0.034 - abs(p.y - 0.985)), -1.0); }',
};
const cloths = new Map();
function clothOf(body, kind) {
  const key = body.uuid + kind;
  if (cloths.has(key)) return cloths.get(key);
  const P = body.attributes.position, N = body.attributes.normal, n = P.count, sum = new Map(), ids = new Array(n);
  // One normal for every place, so the cloth does not tear where the picture's pieces meet.
  for (let i = 0; i < n; i++) {
    const k = ids[i] = `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
    const v = sum.get(k) || new THREE.Vector3(); v.x += N.getX(i); v.y += N.getY(i); v.z += N.getZ(i); sum.set(k, v);
  }
  for (const v of sum.values()) v.normalize();
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = P.getY(i), v = sum.get(ids[i]);
    const off = kind === 'band' ? 0.012 : kind === 'shorts' ? 0.008 + Math.max(0, 0.97 - y) * 0.075 : 0.02 + Math.max(0, 0.95 - y) * 0.1;
    pos[i * 3] = P.getX(i) + v.x * off; pos[i * 3 + 1] = y + v.y * off * 0.5; pos[i * 3 + 2] = P.getZ(i) + v.z * off;
  }
  const g = new THREE.BufferGeometry();
  for (const k of ['normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, body.attributes[k]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rest', P);
  g.setIndex(body.index);
  cloths.set(key, g);
  return g;
}
const parts = new Map();
// The triangles of a head, or of a body without its head. The blue of a body's
// part map marks its head, so a jacket's collar stays behind and a long beard comes along.
function partOf(src, map, high) {
  const key = src.uuid + !!map;
  if (parts.has(key)) return parts.get(key);
  const P = src.attributes.position, ix = src.index, keep = [];
  const U = src.attributes.uv, n = 1024;
  const head = (t) => { let u = 0, v = 0; for (const i of t) { u += U.getX(i) / 3; v += U.getY(i) / 3; } return map[((Math.floor(v * n) & (n - 1)) * n + (Math.floor(u * n) & (n - 1))) * 4 + 2] > 128; };
  const top = (i) => P.getY(i) > high(P.getZ(i)) && Math.abs(P.getX(i)) < 0.2;
  for (let i = 0; i < ix.count; i += 3) {
    const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    if (map ? head(t) : !t.every(top)) keep.push(...t);
  }
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
  g.setIndex(keep);
  parts.set(key, g);
  return g;
}
// From which height a head is taken, and how wide and deep it is there: a beard hangs low, a jacket's collar stands high.
function skinOf(root) { let m = null; root.traverse((o) => { if (o.isSkinnedMesh && !m) m = o; }); return m; }

export class Fighter {
  // `head`: another body whose head this one wears (see KIT_BODY).
  constructor(gltf, opts = {}, head = null) {
    this.opts = opts;
    this.root = new THREE.Group();
    this.body = SkeletonUtils.clone(gltf.scene);
    this.root.add(this.body);
    this.headMesh = null;
    if (head) {
      const own = skinOf(this.body), from = skinOf(head.scene);
      own.geometry = partOf(own.geometry, null, (z) => (z < 0 ? head.neck : 1.6));
      const h = this.headMesh = new THREE.SkinnedMesh(partOf(from.geometry, head.map), from.material);
      h.bind(own.skeleton, own.bindMatrix); h.position.copy(own.position); h.quaternion.copy(own.quaternion); h.scale.copy(own.scale);
      own.parent.add(h);
    }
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
        if (o === this.headMesh) this.headMat = m;
      }
    });
    this.bones = {}; this.tall = 1;
    this.body.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    if (opts.build) applyBuild(this, opts.build);
    // What the hands wear: the picked glove, brass knuckles, claws or chain.
    this.gloves = []; this.gearMats = [];
    const icon = opts.gear || 'BoxingGlove';
    const tint = opts.glove != null && (icon === 'BoxingGlove' || opts.gearTint) ? opts.glove : null;
    this.handScale = icon === 'BoxingGlove' ? 0.2 : icon === 'ChainWrap' ? 0.18 : 0.2;
    for (const side of ['L', 'R']) {
      const g = this.wear(icon, side, tint, this.handScale);
      if (g) this.gloves.push(g);
    }
    // Season set from the Arena Pass: a waistband on the trunks and a robe for the lobby and the ring entrance.
    this.robe = null; this.band = null; this.setMats = [];
    if (opts.robe != null || opts.band != null || opts.shorts != null) this.dress(opts);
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
  // `push`: which way and how hard the last blow threw the body (world metres a second, push.lift = upwards share).
  ko(push) { if (this.motion) { this.motion.knockout(push || new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(1.6)); return; } this.oneShot('Mx_KnockedOut', { from: 0, speed: 1.1, clamp: true, fade: 0.06 }); }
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
  dress(opts) {
    let skin = null;
    this.body.traverse((o) => { if (o.isSkinnedMesh && !skin) skin = o; });
    if (!skin) return;
    const add = (kind, color, trim) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, envMap: studio(), envMapIntensity: kind === 'shorts' ? 0.12 : 0.25 });
      const edge = { value: new THREE.Color(trim) };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.edge = edge;
        sh.vertexShader = 'attribute vec3 rest;varying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
        sh.fragmentShader = `uniform vec3 edge;varying vec3 vRest;\n${PATTERN[kind]}\n` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec2 cut = pattern(vRest);\nif (cut.x < 0.0) discard;\nif (cut.x < 0.014 || cut.y > 0.0) diffuseColor.rgb = edge;');
      };
      m.customProgramCacheKey = () => 'cloth-' + kind;
      this.setMats.push(m);
      const cloth = new THREE.SkinnedMesh(clothOf(skin.geometry, kind), m);
      cloth.frustumCulled = false; cloth.bind(skin.skeleton, skin.bindMatrix);
      cloth.position.copy(skin.position); cloth.quaternion.copy(skin.quaternion); cloth.scale.copy(skin.scale);
      skin.parent.add(cloth);
      return cloth;
    };
    const trim = opts.trim != null ? opts.trim : 0xE8B04B;
    if (opts.shorts != null) this.shorts = add('shorts', opts.shorts, opts.stripe != null ? opts.stripe : 0xE8E6EE);
    if (opts.band != null) this.band = add('band', opts.band, trim);
    if (opts.robe != null) { this.robe = add('robe', opts.robe, trim); this.robe.visible = !!opts.robeOn; }
  }
  wearPicture(m, t) { m.map = t; t.userData.worn = (t.userData.worn || 0) + 1; (this.worn = this.worn || []).push(t); }
  setRobe(on) { if (this.robe) this.robe.visible = on; }
  dispose() {
    for (const t of this.worn || []) if (!--t.userData.worn && t.userData.old) t.dispose();
    for (const m of this.setMats) m.dispose(); this.mixer.stopAllAction(); this.root.removeFromParent(); for (const m of this.mats) m.dispose(); for (const m of this.gearMats) m.dispose(); }
}

export async function makeFighter(name, opts = {}) {
  const gear = [opts.gear, opts.gun].filter(Boolean).map((k) => loadGear(k));
  if (opts.kit && KIT_BODY[name]) {
    const body = KIT_BODY[name], other = body !== name, c = { ...opts.kit.colors }, own = {};
    for (const p of ['skin', 'hair']) if (c[p] != null && !opts.picture) own[p] = c[p];
    const [g, h, map, below, above] = await Promise.all([loadGLB(BODY_URL(body)), other ? loadGLB(BODY_URL(name)) : null, other ? sourceOf(name) : null,
      paintKit(name, { top: opts.kit.top, ink: !!opts.kit.ink }, c, opts.picture, opts.picture ? 512 : 1024).catch(() => null),
      !other ? null : opts.picture ? loadPicture(opts.picture).catch(() => null) : Object.keys(own).length ? paintBody(name, own).catch(() => null) : null, ...gear]);
    const kit = { ...KIT_COLORS, ...c };
    const f = new Fighter(g, { ...opts, tint: null, shorts: body === 'ChampionIstanbul' ? null : kit.bottom, stripe: kit.trim }, other ? { scene: h.scene, map: map[1].data, neck: name === 'ChampionMarseille' ? 1.67 : 1.62 } : null);
    for (const m of f.mats) {
      if (m === f.headMat) { if (above) f.wearPicture(m, above); } else { if (below) f.wearPicture(m, below); m.normalMap = null; } // the muscles are painted; the folds of the old clothes go
    }
    if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
    return f;
  }
  // A picture that fails to load leaves the body's own colours.
  const [g, picture] = await Promise.all([loadGLB(BODY_URL(name)), opts.paint ? paintBody(name, opts.paint).catch(() => null) : opts.picture ? loadPicture(opts.picture).catch(() => null) : null, ...gear]);
  const isMannequin = name === 'Mannequin';
  const f = new Fighter(g, { ...opts, tint: isMannequin ? (opts.tint != null ? opts.tint : 0xBFC1C8) : null, gloved: !isMannequin });
  if (opts.gun && opts.gunOn) f.holdGun(opts.gun);
  if (picture) for (const m of f.mats) if (m.map) f.wearPicture(m, picture);
  return f;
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
    this.fighter = null; this.group = []; this.frame = 'lobby'; this.camPos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.toPos = new THREE.Vector3(); this.toLook = new THREE.Vector3();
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
      f.root.position.set(side * 0.5, 0, side ? 0.9 : 0);
      this.scene.add(f.root);
      f.face(Math.PI - side * 0.22, true);
      f.setBase(list[i].opts && list[i].opts.pose || 'Mx_Idle', 1); f.update(i * 0.7);
    });
    return this.fighter;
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
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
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
    for (const f of this.group) f.update(dt);
  }
}

// Draws a scene once out of sight, so its shaders and pictures are ready before the player sees it.
export function drawHidden(scene, camera) {
  canvas.style.visibility = 'hidden';
  renderer.render(scene, camera); renderer.clear();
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
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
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

export async function loadRingAssets() {
  const parts = RING_PARTS.map((p) => loadOBJ(`./models/ring/${p[0]}.obj`));
  const fans = FANS.map((f) => loadOBJ(`./models/crowd/${f}.obj`));
  const tex = [loadTex('./img/ringfloor.jpg'), loadTex('./img/Fabric082A_c.jpg', true, 3), loadTex('./img/Leather025_c.jpg', true, 2), loadTex('./img/Metal049A_c.jpg', true, 2)];
  await Promise.all([...parts, ...fans, ...tex]);
}

function firstGeo(obj) { let g = null; obj.traverse((o) => { if (o.isMesh && !g) g = o.geometry; }); return g; }

// A corner post or rope right in front of the camera melts away instead of covering the fight.
function nearFade(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if ((length(vViewPosition) - 3.0) / 1.2 < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;`);
  };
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
    // Light from the far side: draws the edge of the bodies against the dark hall.
    const rim = new THREE.DirectionalLight(0xA9C4FF, 1.9); rim.position.set(5, 6, 12); s.add(rim);
    const rim2 = new THREE.DirectionalLight(0xFF6A5A, 0.9); rim2.position.set(-9, 4, 8); s.add(rim2);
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
          mat.map = print; mat.color.setHex(0x84848E);
          const m = new THREE.Mesh(g2, mat); m.receiveShadow = true; s.add(m);
          continue;
        }
        mat.color.setHex(0x2E3A50);
      } else if (kind === 'neon') {
        mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.action).multiplyScalar(1.6) });
      } else if (kind === 'screen') {
        // The file's picture coordinates are metres; each of the two screens shows the whole picture.
        const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) { const x = p.getX(i); uv[i * 2] = ((x > 0 ? 15.82 : -12.45) - x) / 3.37; uv[i * 2 + 1] = (p.getY(i) - 2.8) / 2.2; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        mat = new THREE.MeshBasicMaterial({ map: this.screenTex, color: 0xffffff, side: THREE.DoubleSide, fog: false });
      } else {
        const map = mapKind === 'fabric' ? fabric : mapKind === 'leather' ? leather : metal;
        mat = new THREE.MeshStandardMaterial({ color: kind, map: map || null, roughness: mapKind === 'metal' ? 0.35 : 0.7, metalness: mapKind === 'metal' ? 0.8 : 0 });
      }
      if (mat.isMeshStandardMaterial) nearFade(mat);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = name.startsWith('Ring_Post') || name.startsWith('Ring_Rope');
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
    this.haze();
    // The steps they stand on.
    const step = new THREE.MeshBasicMaterial({ color: 0x0E0D13 }), edge = new THREE.MeshBasicMaterial({ color: 0x2A2430 });
    for (let row = 1; row < 5; row++) {
      const y = -0.6 + row * 0.72, a = 9 + row * 1.25;
      const put = (w, h, d, x, yy, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, yy, z); s.add(b); };
      put(36, 0.72, 1.25, 0, y - 0.36, a + 0.62, step); put(36, 0.04, 0.05, 0, y, a, edge);
      for (const k of [-1, 1]) { put(1.25, 0.72, 19, k * (a + 5.05), y - 0.36, 4.5, step); put(0.05, 0.04, 19, k * (a + 4.42), y, 4.5, edge); }
    }
    const byPose = FANS.map(() => []);
    let k = 0;
    for (const st of seats) { byPose[(k * 5 + (k >> 2)) % FANS.length].push(st); k++; }
    const tops = [0x8C8C9A, 0x605D74, 0x93474E, 0x5E7494, 0xA2A2AE, 0xA84F4C, 0x687E8A, 0x807D64];
    const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc3 = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < FANS.length; i++) {
      const geo = firstGeo(await loadOBJ(`./models/crowd/${FANS[i]}.obj`));
      if (!geo || !byPose[i].length) continue;
      const mat = new THREE.MeshMatcapMaterial({ matcap, fog: true });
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
  // The dark of the hall: a glow above the heads, beams through the smoke and phones held up in the stands.
  haze() {
    const s = this.scene, c = document.createElement('canvas'); c.width = 8; c.height = 128; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, '#2A0F14'); gr.addColorStop(0.3, '#1D1420'); gr.addColorStop(0.65, '#0D0D15'); gr.addColorStop(1, '#07070A'); g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(27, 27, 15, 40, 1, true), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })); wall.position.y = 6.5; s.add(wall);
    const b = document.createElement('canvas'); b.width = 64; b.height = 128; const h = b.getContext('2d');
    for (let x = 0; x < 64; x++) { const e = Math.sin(Math.PI * x / 63) ** 2, l = h.createLinearGradient(0, 0, 0, 128); l.addColorStop(0, `rgba(255,255,255,${0.55 * e})`); l.addColorStop(1, 'rgba(255,255,255,0)'); h.fillStyle = l; h.fillRect(x, 0, 1, 128); }
    const bt = new THREE.CanvasTexture(b); this.beams = [];
    const shape = new THREE.PlaneGeometry(1, 1, 1, 1), p = shape.attributes.position; // narrow at the lamp, wide below
    p.setX(0, -0.12); p.setX(1, 0.12);
    shape.translate(0, -0.5, 0);
    [[-13, 0xBFD0FF], [-8, 0xFF5A50], [-3, 0xBFD0FF], [3, 0xBFD0FF], [8, 0xFF5A50], [13, 0xBFD0FF]].forEach(([x, col], i) => {
      const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: bt, color: col, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      m.position.set(x, 11, 17); m.scale.set(5, 14, 1); m.rotation.z = -x * 0.03; m.userData.a = i * 1.7; m.userData.z = m.rotation.z; s.add(m); this.beams.push(m);
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.28, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.5), fog: false, side: THREE.DoubleSide })); lamp.position.set(x, 11, 16.9); s.add(lamp);
    });
    const n = 46, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const row = i % 5, side = i % 3; const y = 1.15 + row * 0.72, far = 9.5 + row * 1.25, u = ((i * 61) % 97) / 97; if (side) pos.set([-16 + 32 * u, y, far], i * 3); else pos.set([(i % 2 ? 1 : -1) * (far + 4.3), y, -4 + 16 * u], i * 3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.phones = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xE6EEFF, size: 0.13, transparent: true, opacity: 0.8, fog: false })); s.add(this.phones);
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
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
    this.camera.aspect = aspect(); this.camera.updateProjectionMatrix();
    this.ground();
    view.update = update;
  }
  ground() { renderer.setClearColor(0x07070A, 1); }
  crowdBounce(t, excite) {
    if (this.beams) { for (let i = 0; i < this.beams.length; i++) { const b = this.beams[i]; b.rotation.z = b.userData.z + Math.sin(t * 0.35 + b.userData.a) * 0.22; } this.phones.material.opacity = 0.35 + 0.5 * Math.min(1, excite); }
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      f.position.y = Math.max(0, Math.sin(t * (6 + i) + i)) * 0.05 * (0.4 + excite);
    }
  }
}

export function startLoop() { resize(); loop(); }
