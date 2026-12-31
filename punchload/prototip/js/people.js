// The fighters: a few shared bodies (MakeHuman, CC0) that carry many heads (Microsoft Rocketbox, MIT). A head is its own
// small file, so another fighter is a quick download and the body, the clothes and the shaders are already there.
// The files are written by the scripts named in models/LICENSES.txt.
import * as THREE from 'three';
import * as SkeletonUtils from '../lib/addons/utils/SkeletonUtils.js';
import { ROSTER } from './roster.js';

// body: the shared body; head: the head's files; tone: the skin colour of the head's own picture; skin: the body's skin picture.
export const PEOPLE = ROSTER;
export const isPerson = (name) => !!PEOPLE[name];
// What a part of the kit wears when the player has not picked a colour.
export const KIT_COLORS = { top: 0x1B1B20, bottom: 0xB3121C, trim: 0xE8E6EE, boot: 0x17171B };
const DENIM = 0x34435C;

const loader = new THREE.TextureLoader(), textures = new Map();
// Pictures are unpacked beside the main thread where the browser can (old Safari turns them upside down: it takes the slow way).
const offThread = typeof createImageBitmap === 'function' && !(/^((?!chrome|android).)*safari/i.test(navigator.userAgent) && !(+((navigator.userAgent.match(/Version\/(\d+)/) || [])[1]) >= 17));
export async function fetchPicture(url) {
  if (offThread) try {
    const r = await fetch(url); if (!r.ok) throw new Error(url);
    const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    t.needsUpdate = true; return t;
  } catch (e) { /* the plain way below */ }
  return loader.loadAsync(url);
}
function picture(file, { color = true, tile = false } = {}) {
  if (!textures.has(file)) textures.set(file, fetchPicture('./img/' + file).then((t) => {
    t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }).catch((e) => { textures.delete(file); throw e; }));
  return textures.get(file);
}
const headPictures = (p) => ({ face: picture(`people/${p.head}.webp`), bumps: picture(`people/${p.head}-n.webp`, { color: false }), locks: p.locks ? picture(`people/${p.head}-h.webp`) : null });
const FILES = (p) => ({
  ...headPictures(p), skin: picture(`skin/${p.skin}.webp`), ink: picture('skin/ink.webp', { color: false }), satin: picture('skin/satin.jpg', { color: false, tile: true }),
  shoe: picture('skin/shoe.jpg'), lace: picture('skin/lace.jpg', { color: false, tile: true }),
});
export async function loadPictures(name) {
  const f = FILES(PEOPLE[name]), keys = Object.keys(f), got = await Promise.all(keys.map((k) => f[k]));
  return Object.fromEntries(keys.map((k, i) => [k, got[i]]));
}
// The head's pictures leave the graphics memory when nobody wears them and they were not looked at lately.
const worn = new Map(), lately = [];
function wearHead(name, n) {
  const head = PEOPLE[name].head; worn.set(head, (worn.get(head) || 0) + n);
  const i = lately.indexOf(head); if (i >= 0) lately.splice(i, 1); lately.push(head);
  for (const old of lately.slice(0, -7)) {
    if (worn.get(old) > 0) continue;
    lately.splice(lately.indexOf(old), 1); worn.delete(old);
    for (const end of ['', '-n', '-h']) { const f = `people/${old}${end}.webp`, t = textures.get(f); textures.delete(f); if (t) t.then((x) => { x.dispose(); if (x.image && x.image.close) x.image.close(); }).catch(() => {}); }
  }
}
// One person as the engine wants it: the shared body with this head hung on the same bones. `load`: the engine's file loader.
export const FILES_OF = (name) => [`./models/people/${PEOPLE[name].body}.glb`, `./models/people/${PEOPLE[name].head}.glb`];
const whole = new Map();
export async function loadPerson(name, load) {
  if (whole.has(name)) return whole.get(name);
  const [body, head] = await Promise.all(FILES_OF(name).map(load));
  if (whole.has(name)) return whole.get(name);
  const scene = SkeletonUtils.clone(body.scene); let on = null;
  scene.traverse((o) => { if (o.isSkinnedMesh && !on) on = o; });
  const parts = []; head.scene.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
  for (const o of parts) {
    const m = new THREE.SkinnedMesh(o.geometry, o.material); m.name = o.name;
    if (o.morphTargetDictionary) { m.morphTargetDictionary = o.morphTargetDictionary; m.morphTargetInfluences = o.morphTargetInfluences.map(() => 0); }
    on.parent.add(m); m.bind(on.skeleton, on.bindMatrix);
  }
  const g = { scene, userData: { person: name } };
  whole.set(name, g); return g;
}

const lum = (c) => 0.3 * (c >> 16) + 0.6 * ((c >> 8) & 255) + 0.1 * (c & 255);
const std = (o) => new THREE.MeshStandardMaterial({ metalness: 0, ...o });
// Light goes a little way round the edge of skin and comes back warm; and one calm place for both skins, so the neck shows no line.
function softLight(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;',
    `vec3 irradiance = dotNL * directLight.color;
    vec3 round_ = clamp((vec3(dot(geometryNormal, directLight.direction)) + vec3(0.28, 0.17, 0.13)) / vec3(1.28, 1.17, 1.13), 0.0, 1.0) * directLight.color;`)
    .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', 'reflectedLight.directDiffuse += mix(irradiance, round_, uSoft) * BRDF_Lambert( material.diffuseColor );'));
  sh.fragmentShader = 'float uSoft = 1.0;\n' + sh.fragmentShader;
}
// The body: a skin picture without a colour of its own, times the tone; the tattoo lies on it.
function skinMaterial(pic, env) {
  const m = std({ map: pic.skin, bumpMap: pic.skin, bumpScale: 1.2, vertexColors: true, roughness: 0.5, envMap: env, envMapIntensity: 0.22 });
  const u = m.userData.u = { inkMap: { value: pic.ink }, ink: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u); softLight(sh);
    sh.fragmentShader = 'uniform sampler2D inkMap;uniform float ink;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(0.55), texture2D(map, vMapUv).rgb, vColor.a);')
      .replace('#include <color_fragment>', `
      float mk = texture2D(inkMap, vMapUv).r * ink;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.09, 0.115, 0.14) + vec3(0.004, 0.006, 0.009), mk);
      float ao = vColor.r; diffuseColor.rgb *= vec3(mix(0.62, 1.0, ao), mix(0.36, 1.0, ao), mix(0.3, 1.0, ao)); diffuseColor.a = 1.0;`);
  };
  m.customProgramCacheKey = () => 'person-skin2';
  return m;
}
// The head: its own full picture. Vertex colours say what a place is: r the picture (1) or the body's tone (0, at the neck),
// b the eyes, a where hair can grow. Another skin or hair colour bends the picture instead of painting over it.
function headMaterial(pic, env, info) {
  const m = std({ map: pic.face, normalMap: pic.bumps, normalScale: new THREE.Vector2(BUMP, -BUMP), vertexColors: true, roughness: 0.52, envMap: env, envMapIntensity: 0.22 });
  const u = m.userData.u = { tone: { value: new THREE.Color() }, born: { value: new THREE.Color(info.tone) }, dye: { value: new THREE.Color() }, dyed: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u); softLight(sh);
    sh.fragmentShader = 'uniform vec3 tone;uniform vec3 born;uniform vec3 dye;uniform float dyed;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      float eye = smoothstep(0.5, 0.9, vColor.b), lumB = dot(born, vec3(0.3, 0.6, 0.1)), lumP = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
      float fur = vColor.a * (1.0 - eye) * (1.0 - smoothstep(lumB * 0.28, lumB * 0.62, lumP));
      vec3 own = diffuseColor.rgb;
      diffuseColor.rgb = mix(own * mix(tone / born, vec3(1.0), max(eye, fur)), dye * (0.35 + 1.5 * lumP / max(lumB * 0.3, 0.01)), fur * dyed);
      diffuseColor.rgb = mix(diffuseColor.rgb, own * vec3(1.22, 1.24, 1.28), eye);
      diffuseColor.rgb = mix(tone, diffuseColor.rgb, vColor.r); diffuseColor.a = 1.0; uSoft = 1.0 - eye;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.5, roughness, vColor.r) + 0.22 * fur, 0.1, eye);')
      .replace('#include <normal_fragment_maps>', 'vec3 plain_ = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(plain_, normal, vColor.r * (1.0 - eye)));')
      .replace('#include <opaque_fragment>', `
      vec3 back_ = reflect(-normalize(vViewPosition), normal);
      outgoingLight += eye * vec3(0.95, 0.93, 0.9) * smoothstep(0.965, 0.985, dot(back_, normalize(vec3(-0.34, 0.42, 0.84)))) * 0.75; // the light in the eye
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'person-head';
  return m;
}
const BUMP = 0.85;
function locksMaterial(pic, env, info) {
  const m = std({ map: pic.locks, alphaTest: 0.5, roughness: 0.55, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.25 });
  m.userData.u = { dye: { value: new THREE.Color() }, dyed: { value: 0 }, bornHair: { value: new THREE.Color(info.hairColor) } };
  dyeing(m); return m;
}
function dyeing(m) {
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, m.userData.u);
    sh.fragmentShader = 'uniform vec3 dye;uniform vec3 bornHair;uniform float dyed;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, dye * clamp(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) / max(dot(bornHair, vec3(0.3, 0.6, 0.1)), 0.008), 0.2, 2.4), dyed);'); };
  m.customProgramCacheKey = () => 'person-locks';
}
const cloth = (pic, env, o = {}) => std({ normalMap: pic.satin, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.42, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.35, ...o });
function materialFor(part, pic, env, info) {
  switch (part) {
    case 'Skin': case 'SkinUnder': return skinMaterial(pic, env);
    case 'Head': return headMaterial(pic, env, info);
    case 'Locks': return locksMaterial(pic, env, info);
    case 'Lash': return std({ map: pic.locks, color: 0x0c0a0a, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide });
    case 'Boots': case 'BootTrim': return std({ roughness: 0.38, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.4 });
    case 'Shoes': return std({ map: pic.shoe, roughness: 0.4, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.4 });
    case 'BootLace': return laceMaterial(pic);
    case 'Sole': return std({ roughness: 0.7, side: THREE.DoubleSide });
    case 'Wraps': return std({ color: 0xE9E5DC, normalMap: pic.lace, normalScale: new THREE.Vector2(0.2, 0.2), roughness: 0.95, side: THREE.DoubleSide });
    case 'Vest': return edged(cloth(pic, env, { roughness: 0.8, envMapIntensity: 0.1, normalScale: new THREE.Vector2(0.35, 0.35) }), 0.011);
    case 'Jacket': return edged(cloth(pic, env, { roughness: 0.85, envMapIntensity: 0.08, normalScale: new THREE.Vector2(0.7, 0.7) }), 0.014);
    case 'Shirt': case 'ShirtTrim': case 'Pants': return cloth(pic, env, { roughness: 0.85, envMapIntensity: 0.08, normalScale: new THREE.Vector2(0.7, 0.7) });
    default: return cloth(pic, env);
  }
}
// Vest and jacket are cut to the pixel: the vertex colours hold how far a place is from each seam (0.5 = on it, 0.1 = a centimetre).
function edged(m, wide) {
  m.vertexColors = true; const u = m.userData.u = { edge: { value: new THREE.Color() } };
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform vec3 edge;\n' + sh.fragmentShader.replace('#include <color_fragment>', `float seam = (min(min(vColor.r, vColor.g), min(vColor.b, vColor.a)) - 0.5) * 0.1;
      if (seam < 0.0) discard; diffuseColor.rgb = mix(edge * (0.7 + 0.3 * smoothstep(0.0, 0.004, seam)), diffuseColor.rgb, smoothstep(${wide} - 0.0008, ${wide} + 0.0008, seam)); diffuseColor.a = 1.0;`); };
  m.customProgramCacheKey = () => 'person-edged' + wide;
  return m;
}
function laceMaterial(pic) {
  const m = std({ map: pic.lace, roughness: 0.6, side: THREE.DoubleSide });
  const u = m.userData.u = { lace: { value: new THREE.Color() } };
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform vec3 lace;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'float lc = texture2D(map, vMapUv).r;\ndiffuseColor.rgb = mix(diffuseColor.rgb, lace * lc, step(0.2, lc));'); };
  m.customProgramCacheKey = () => 'person-lace';
  return m;
}

const soft = new THREE.Color();
// The materials of one fighter and the switch between looks. `opts`: see playerLook and rivalLook in data.js.
export class Person {
  constructor(name, body, pic, env) {
    this.name = name; this.info = PEOPLE[name]; this.pic = pic; this.parts = {}; this.mats = []; this.faces = [];
    this.t = Math.random() * 3; this.pain = 0; this.gone = 0; this.isOut = false; wearHead(name, 1);
    body.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material = materialFor(o.name, pic, env, this.info);
      m.emissive = new THREE.Color(0);
      this.parts[o.name] = o; this.mats.push(m);
      if (o.morphTargetInfluences) this.faces.push(o);
    });
    // Loose hair is drawn twice: its solid locks, then the thin ends over them.
    const h = this.parts.Locks;
    if (h) {
      const m = h.material.clone(); m.userData.u = h.material.userData.u; dyeing(m); m.alphaTest = 0.03; m.transparent = true; m.depthWrite = false;
      const ends = new THREE.SkinnedMesh(h.geometry, m); ends.name = 'LocksEnds'; ends.bind(h.skeleton, h.bindMatrix); ends.position.copy(h.position); ends.quaternion.copy(h.quaternion); ends.scale.copy(h.scale); ends.frustumCulled = false; ends.renderOrder = 1;
      h.parent.add(ends); this.parts.LocksEnds = ends; this.mats.push(m);
    }
  }
  color(part, c) { if (this.parts[part]) this.parts[part].material.color.setHex(c); }
  edge(part, c, k = 1) { if (this.parts[part]) this.parts[part].material.userData.u.edge.value.setHex(c).multiplyScalar(k); }
  show(part, on) { if (this.parts[part]) this.parts[part].visible = !!on; }
  // The face lives: it blinks, winces under a blow and goes slack when the lights are out.
  hurt(big) { this.pain = Math.max(this.pain, big ? 1 : 0.7); }
  out(on = true) { this.isOut = on; }
  update(dt) {
    this.t -= dt; if (this.t < -0.16) this.t = 2 + Math.random() * 3.5;
    this.pain = Math.max(0, this.pain - dt * 2.2); this.gone += ((this.isOut ? 1 : 0) - this.gone) * Math.min(1, dt * 7);
    const pain = Math.min(1, this.pain * 1.6) * (1 - this.gone), blink = this.t < 0 ? Math.sin(Math.min(1, -this.t / 0.16) * Math.PI) : 0;
    for (const o of this.faces) { const w = o.morphTargetInfluences; w[0] = blink * (1 - this.gone) * (1 - pain * 0.6); w[1] = pain; w[2] = this.gone; }
  }
  look(opts = {}) {
    const P = this.info, kit = opts.kit || { top: P.woman ? 'bare' : 'own' }, c = { ...KIT_COLORS, ...(opts.paint || {}), ...(kit.colors || {}) };
    for (const n of ['Skin', 'SkinUnder']) { if (!this.parts[n]) continue; const m = this.parts[n].material; m.color.setHex(c.skin != null ? c.skin : P.tone).multiplyScalar(1 / 0.55); m.userData.u.ink.value = kit.ink ? 0.94 : 0; }
    const u = this.parts.Head.material.userData.u; u.tone.value.setHex(c.skin != null ? c.skin : P.tone);
    for (const n of ['Head', 'Locks']) if (this.parts[n]) { const v = this.parts[n].material.userData.u; v.dyed.value = c.hair != null ? 1 : 0; v.dye.value.setHex(c.hair != null ? c.hair : P.hairColor); }
    const own = kit.top === 'own', vest = kit.top === 'vest' || P.woman;
    this.color('Shorts', c.bottom); this.color('ShortsTrim', c.trim); this.color('ShortsBand', c.trim);
    this.color('Boots', c.boot); this.color('Shoes', c.boot); this.color('BootTrim', c.trim); this.color('BootLace', c.boot); this.color('Sole', 0xD9D6D0);
    if (this.parts.BootLace) this.parts.BootLace.material.userData.u.lace.value.setHex(lum(c.boot) > 150 ? 0x2A2A31 : 0xF0EEF4);
    if (this.parts.Shoes) this.parts.Shoes.material.color.multiplyScalar(1.6);
    this.show('SkinUnder', !vest); this.show('Vest', vest); this.color('Vest', own ? 0x1B1B20 : c.top); this.edge('Vest', c.trim);
    this.show('Jacket', own); const cut = (opts.paint && opts.paint.top != null) || (kit.colors && kit.colors.top != null) ? c.top : DENIM;
    this.color('Jacket', cut); this.edge('Jacket', cut, 0.6);
    const set = opts.robe != null || opts.band != null, trim = opts.trim != null ? opts.trim : 0xE8B04B;
    this.show('Band', opts.band != null); if (opts.band != null) this.color('Band', opts.band);
    this.show('Robe', set && opts.robe != null && !!opts.robeOn); this.show('RobeTrim', set && opts.robe != null && !!opts.robeOn);
    if (opts.robe != null) { this.color('Robe', opts.robe); this.color('RobeTrim', trim); }
  }
  robe(on) { this.show('Robe', on); this.show('RobeTrim', on); }
  dispose() { wearHead(this.name, -1); }
}
