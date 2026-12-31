// The fighters: real human shapes (MakeHuman, CC0) in one file each, with every part of the kit as its own mesh.
// Colours, clothes and tattoos are plain material settings, so a new look shows in the same frame it is picked.
// The files are written by tools/blender/people in the game's repository.
import * as THREE from 'three';

// skin: which shared skin picture; tone: the skin colour; scalp and beard: how dense the short hair painted on the skin is.
export const PEOPLE = {
  FighterA: { skin: 'light', tone: 0xCF9A72, hair: 'crop', hairColor: 0x2A1B14, brow: '002', eye: 'brown', scalp: 0.75, beard: 0.55 },
  FighterD: { skin: 'woman', tone: 0xE9B696, hair: 'ponytail01', hairColor: 0x9C2A16, brow: '006', eye: 'green', lash: '02', scalp: 0.7, beard: 0, woman: true },
  ChampionBerlin: { skin: 'mature', tone: 0xE8B897, hair: 'crop', hairColor: 0xA9783F, brow: '009', eye: 'blue', scalp: 0.7, beard: 0.7 },
  ChampionRio: { skin: 'dark', tone: 0x8F5B3A, hair: 'curl', hairColor: 0x15110F, brow: '003', eye: 'brown', scalp: 0.9, beard: 0.45 },
  ChampionIstanbul: { skin: 'mature', tone: 0xD8A583, hair: null, hairColor: 0x2A1C15, brow: '012', eye: 'brown', scalp: 0.85, beard: 0.5 },
  ChampionMarseille: { skin: 'light', tone: 0xC98F68, hair: 'crop', hairColor: 0x17110E, brow: '009', eye: 'brown', scalp: 0.85, beard: 0.95 },
  // Rivals only.
  RivalVeteran: { skin: 'mature', tone: 0xD79C78, hair: null, hairColor: 0x5A5450, brow: '012', eye: 'blue', scalp: 0.6, beard: 0.75 },
  RivalEast: { skin: 'east', tone: 0xCF9A72, hair: 'crop', hairColor: 0x15110F, brow: '002', eye: 'brown', scalp: 0.8, beard: 0.2 },
  RivalNorth: { skin: 'light', tone: 0xE8B897, hair: 'short04', hairColor: 0x3A2820, brow: '003', eye: 'blue', scalp: 0.7, beard: 0.5 },
  RivalNoor: { skin: 'darkwoman', tone: 0x7C4B30, hair: 'curl', hairColor: 0x15110F, brow: '006', eye: 'brown', lash: '02', scalp: 0.7, beard: 0, woman: true },
  RivalMei: { skin: 'woman', tone: 0xDDA680, hair: 'ponytail01', hairColor: 0x17120F, brow: '006', eye: 'brown', lash: '02', scalp: 0.6, beard: 0, woman: true },
  RivalFreya: { skin: 'woman', tone: 0xE9B696, hair: 'braid01', hairColor: 0xC79B55, brow: '003', eye: 'blue', lash: '02', scalp: 0.5, beard: 0, woman: true },
  // The men beside the ring wear what they always wear.
  Referee: { skin: 'mature', tone: 0xDCAA88, hair: 'crop', hairColor: 0x3B332E, brow: '009', eye: 'brown', scalp: 0.6, beard: 0.2, staff: { Shirt: 0xDDE3EA, ShirtTrim: 0x16161B, Pants: 0x16161B, Belt: 0x0C0C0F, Shoes: 0x16161B, Sole: 0x26262C } },
  Coach: { skin: 'mature', tone: 0xBE8662, hair: null, hairColor: 0x6E6660, brow: '012', eye: 'brown', scalp: 0.4, beard: 0.7, staff: { Shirt: 0x8E1418, ShirtTrim: 0xE8E6EE, Pants: 0x1B1D24, Belt: 0x0C0C0F, Shoes: 0xE8E6EE, Sole: 0xD9D6D0 } },
};
export const isPerson = (name) => !!PEOPLE[name];
// What a part of the kit wears when the player has not picked a colour.
export const KIT_COLORS = { top: 0x1B1B20, bottom: 0xB3121C, trim: 0xE8E6EE, boot: 0x17171B };
const DENIM = 0x34435C;

const loader = new THREE.TextureLoader(), textures = new Map();
function picture(file, { color = true, tile = false } = {}) {
  if (!textures.has(file)) textures.set(file, loader.loadAsync('./img/skin/' + file).then((t) => {
    t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }).catch((e) => { textures.delete(file); throw e; }));
  return textures.get(file);
}
const FILES = (p) => ({
  skin: picture(p.skin + '.jpg'), masks: picture('masks.webp', { color: false }), eye: picture(`eye-${p.eye}.jpg`), lash: picture(`lash-${p.lash || '01'}.webp`),
  brow: picture(`brow-${p.brow}.webp`), hair: !p.hair || p.hair === 'crop' ? null : p.hair === 'curl' ? picture('curl.webp', { color: false, tile: true }) : picture(`hair-${p.hair}.webp`), satin: picture('satin.jpg', { color: false, tile: true }),
  shoe: picture('shoe.jpg'), strand: picture('strand.webp', { color: false, tile: true }), lace: picture('lace.jpg', { color: false, tile: true }),
});
export async function loadPictures(name) {
  const f = FILES(PEOPLE[name]), keys = Object.keys(f), got = await Promise.all(keys.map((k) => f[k]));
  return Object.fromEntries(keys.map((k, i) => [k, got[i]]));
}

const lum = (c) => 0.3 * (c >> 16) + 0.6 * ((c >> 8) & 255) + 0.1 * (c & 255);
const std = (o) => new THREE.MeshStandardMaterial({ metalness: 0, ...o });
// Short hair and tattoos lie on the skin through one shared mask: red the scalp, green the beard, blue the ink.
function skinMaterial(pic, env) {
  const m = std({ map: pic.skin, vertexColors: true, roughness: 0.52, envMap: env, envMapIntensity: 0.22 });
  const u = m.userData.u = { masks: { value: pic.masks }, cut: { value: new THREE.Vector3() }, hairTone: { value: new THREE.Color() } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform sampler2D masks;uniform vec3 cut;uniform vec3 hairTone;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      vec3 mk = texture2D(masks, vMapUv).rgb * cut;
      diffuseColor.rgb = mix(diffuseColor.rgb, hairTone * 0.45, max(mk.r, mk.g));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.09, 0.115, 0.14) + vec3(0.004, 0.006, 0.009), mk.b);
      float ao = vColor.r; diffuseColor.rgb *= vec3(mix(0.62, 1.0, ao), mix(0.36, 1.0, ao), mix(0.3, 1.0, ao));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + 0.3 * max(mk.r, mk.g);');
  };
  m.customProgramCacheKey = () => 'person-skin';
  return m;
}
function furMaterial(map) {
  const m = std({ map, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'float strand = texture2D(map, vMapUv).r;')
    .replace('#include <color_fragment>', 'if (strand < 1.04 - vColor.a) discard;\ndiffuseColor.rgb *= vColor.rgb * (0.55 + 0.75 * strand);'); };
  m.customProgramCacheKey = () => 'person-beard';
  return m;
}
const cloth = (pic, env, o = {}) => std({ normalMap: pic.satin, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.42, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.35, ...o });
function materialFor(part, pic, env, info) {
  switch (part) {
    case 'Skin': case 'SkinUnder': return skinMaterial(pic, env);
    case 'Eyes': return std({ map: pic.eye, color: 0xB9B2AC, roughness: 0.12, envMap: env, envMapIntensity: 0.5 });
    case 'Lashes': return std({ map: pic.lash, color: 0x080808, opacity: info.woman ? 0.9 : 0.45, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide });
    case 'Brows': return std({ map: pic.brow, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide });
    case 'Hair': if (info.hair === 'crop' || info.hair === 'curl') return furMaterial(info.hair === 'curl' ? pic.hair : pic.strand); return std({ map: pic.hair, alphaTest: 0.55, roughness: 0.55, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.3 });
    case 'Beard': return furMaterial(pic.strand);
    case 'Boots': case 'BootTrim': return std({ roughness: 0.38, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.4 });
    case 'Shoes': return std({ map: pic.shoe, roughness: 0.4, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.4 });
    case 'BootLace': return laceMaterial(pic);
    case 'Sole': return std({ roughness: 0.7, side: THREE.DoubleSide });
    case 'Wraps': return std({ color: 0xE9E5DC, normalMap: pic.lace, normalScale: new THREE.Vector2(0.2, 0.2), roughness: 0.95, side: THREE.DoubleSide });
    case 'Vest': case 'VestTrim': return cloth(pic, env, { roughness: 0.8, envMapIntensity: 0.1, normalScale: new THREE.Vector2(0.35, 0.35) });
    case 'Shirt': case 'ShirtTrim': case 'Pants': case 'Jacket': case 'JacketTrim': return cloth(pic, env, { roughness: 0.85, envMapIntensity: 0.08, normalScale: new THREE.Vector2(0.7, 0.7) });
    default: return cloth(pic, env);
  }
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
    this.info = PEOPLE[name]; this.pic = pic; this.parts = {}; this.mats = [];
    body.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material = materialFor(o.name, pic, env, this.info);
      m.emissive = new THREE.Color(0);
      this.parts[o.name] = o; this.mats.push(m);
    });
    // Long hair is drawn twice: its solid locks, then the thin ends over them.
    const h = this.parts.Hair;
    if (h && h.material.alphaTest) {
      const m = h.material.clone(); m.alphaTest = 0.02; m.transparent = true; m.depthWrite = false;
      const ends = new THREE.SkinnedMesh(h.geometry, m); ends.name = 'HairEnds'; ends.bind(h.skeleton, h.bindMatrix); ends.position.copy(h.position); ends.quaternion.copy(h.quaternion); ends.scale.copy(h.scale); ends.frustumCulled = false; ends.renderOrder = 1;
      h.parent.add(ends); this.parts.HairEnds = ends; this.mats.push(m);
    }
  }
  color(part, c) { if (this.parts[part]) this.parts[part].material.color.setHex(c); }
  show(part, on) { if (this.parts[part]) this.parts[part].visible = !!on; }
  look(opts = {}) {
    const P = this.info, kit = opts.kit || { top: P.woman ? 'bare' : 'own' }, c = { ...KIT_COLORS, ...(P.kit || {}), ...(opts.paint || {}), ...(kit.colors || {}) };
    const hair = c.hair != null ? c.hair : P.hairColor, tone = c.skin != null ? c.skin : P.tone, head = { ...P, ...(opts.head || {}) };
    for (const n of ['Skin', 'SkinUnder']) { if (!this.parts[n]) continue; const skin = this.parts[n].material; skin.color.setHex(tone).multiplyScalar(1 / 0.55);
    skin.userData.u.cut.value.set(head.scalp, head.beard, kit.ink ? 0.94 : 0); skin.userData.u.hairTone.value.setHex(hair); }
    this.color('Hair', hair); this.color('Beard', hair);
    this.parts.Brows.material.color.copy(soft.setHex(hair)).multiplyScalar(0.55);
    if (this.parts.HairEnds) { this.parts.Hair.material.color.multiplyScalar(1.5); this.parts.HairEnds.material.color.copy(this.parts.Hair.material.color); }
    this.show('Hair', head.hair !== null); this.show('HairEnds', head.hair !== null); this.show('Beard', !head.shaved);
    if (P.staff) { for (const n in P.staff) this.color(n, P.staff[n]); return; }
    const own = kit.top === 'own', vest = kit.top === 'vest' || P.woman;
    this.color('Shorts', c.bottom); this.color('ShortsTrim', c.trim); this.color('ShortsBand', c.trim);
    this.color('Boots', c.boot); this.color('Shoes', c.boot); this.color('BootTrim', c.trim); this.color('BootLace', c.boot); this.color('Sole', 0xD9D6D0);
    if (this.parts.BootLace) this.parts.BootLace.material.userData.u.lace.value.setHex(lum(c.boot) > 150 ? 0x2A2A31 : 0xF0EEF4);
    if (this.parts.Shoes) this.parts.Shoes.material.color.multiplyScalar(1.6);
    this.show('SkinUnder', !vest); this.show('Vest', vest); this.show('VestTrim', vest); this.color('Vest', own ? 0x1B1B20 : c.top); this.color('VestTrim', c.trim);
    this.show('Jacket', own); this.show('JacketTrim', own); const cut = (opts.paint && opts.paint.top != null) || (kit.colors && kit.colors.top != null) ? c.top : DENIM;
    this.color('Jacket', cut); if (this.parts.JacketTrim) this.parts.JacketTrim.material.color.setHex(cut).multiplyScalar(0.6);
    const set = opts.robe != null || opts.band != null, trim = opts.trim != null ? opts.trim : 0xE8B04B;
    this.show('Band', opts.band != null); if (opts.band != null) this.color('Band', opts.band);
    this.show('Robe', set && opts.robe != null && !!opts.robeOn); this.show('RobeTrim', set && opts.robe != null && !!opts.robeOn);
    if (opts.robe != null) { this.color('Robe', opts.robe); this.color('RobeTrim', trim); }
  }
  robe(on) { this.show('Robe', on); this.show('RobeTrim', on); }
}
