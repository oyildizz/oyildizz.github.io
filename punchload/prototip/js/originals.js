// The characters the game's owner made and uploaded: the man, the woman, the referee and the coach. They keep the look
// they were made with. The two fighters can also be recoloured or dressed as boxers; the graphics card paints their
// picture in one go from a map that says which part of the body a pixel belongs to, so a new look shows at once.
import * as THREE from 'three';

// parts: what the numbers of the part map stand for; tone and hairColor: the colours they were made with.
export const ORIGINALS = {
  FighterA: { parts: ['trim', 'wrap', 'hair', 'skin', 'bottom', 'top', 'shoe'], tone: 0xD8976E, hairColor: 0x1A1412 },
  FighterD: { parts: ['hair', 'trim', 'skin', 'top', 'bottom'], tone: 0xF9CCB0, hairColor: 0xC4281C, woman: true },
  Referee: null, Coach: null,
};
export const isOriginal = (name) => name in ORIGINALS;
const KIT_PARTS = ['skin', 'hair', 'top', 'trim', 'boot', 'white', 'lace', 'own', 'under', 'bottom', 'trim'];
const KIT = { top: 0x1B1B20, bottom: 0xB3121C, trim: 0xE8E6EE, boot: 0x17171B, white: 0xE8E6EE, under: 0x101014 };

const loader = new THREE.TextureLoader(), maps = new Map();
function mapOf(file) {
  if (!maps.has(file)) maps.set(file, loader.loadAsync('./img/original/' + file).then((t) => {
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
    return t;
  }).catch((e) => { maps.delete(file); throw e; }));
  return maps.get(file);
}
export async function loadMaps(name) {
  if (!ORIGINALS[name]) return {};
  const [own, kit] = await Promise.all([mapOf(name + '.png'), mapOf(name + 'Kit.png')]);
  return { own, kit };
}

// ---------- paint ----------
const SIZE = 1024;
const painter = new THREE.ShaderMaterial({
  uniforms: { base: { value: null }, map: { value: null }, pal: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, step_: { value: 28 }, vest: { value: 0 }, ink: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 vUv;uniform sampler2D base;uniform sampler2D map;uniform vec4 pal[12];uniform float step_;uniform float vest;uniform float ink;
    void main() {
      vec4 m = texture2D(map, vUv) * 255.0; vec3 c = texture2D(base, vUv).rgb; // the base comes in linear light
      int k = int(floor(m.r / step_ + 0.5)) - 1; float q = m.g / 252.0 * 1.7;
      if (k >= 0) {
        if (vest > 0.5 && m.b > 40.0 && m.b < 200.0) { k = m.b > 120.0 ? 3 : 2; q = m.b > 120.0 ? 1.0 : 0.62 + 0.38 * q; }
        else if (ink > 0.5 && m.b > 200.0) q *= 0.2;
        vec4 p = vec4(0.0);
        for (int i = 0; i < 12; i++) if (i == k) p = pal[i];
        if (p.a > 0.5) { vec3 s = clamp(p.rgb * q, 0.0, 1.0); c = mix(pow((s + 0.055) / 1.055, vec3(2.4)), s / 12.92, step(s, vec3(0.04045))); }
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), painter), stage = new THREE.Scene(), eye = new THREE.Camera();
quad.frustumCulled = false; stage.add(quad);
function paint(renderer, target, { base, map, pal, step, vest, ink }) {
  const u = painter.uniforms;
  u.base.value = base; u.map.value = map; u.step_.value = step; u.vest.value = vest ? 1 : 0; u.ink.value = ink ? 1 : 0;
  u.pal.value.forEach((v, i) => { const c = pal[i]; if (c == null) v.set(0, 0, 0, 0); else v.set((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1); });
  const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(target); renderer.render(stage, eye); renderer.setRenderTarget(was);
  renderer.shadowMap.autoUpdate = shadows;
}

// ---------- cloth ----------
// Trunks, robe and waistband are the body's own surface pushed out a little; the pattern is cut in the shader from the
// place at rest, so they bend with the body and nothing pokes through.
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

// Same calls as Person in people.js: look() dresses, robe() hangs the season's robe on or off.
export class Original {
  constructor(name, body, maps_, env, renderer) {
    this.info = ORIGINALS[name]; this.maps = maps_; this.env = env; this.renderer = renderer; this.mats = []; this.cloth = {}; this.target = null; this.key = '';
    body.traverse((o) => { if (o.isSkinnedMesh && !this.skin) this.skin = o; });
    const m = this.mat = this.skin.material = this.skin.material.clone();
    m.roughness = 0.7; m.metalness = 0; m.emissive = new THREE.Color(0);
    this.base = m.map; this.folds = m.normalScale.x; this.mats.push(m);
  }
  wear(kind, color, edge) {
    let c = this.cloth[kind];
    if (color == null) { if (c) c.visible = false; return; }
    if (!c) {
      const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide, envMap: this.env, envMapIntensity: kind === 'shorts' ? 0.12 : 0.25 });
      const u = m.userData.edge = { value: new THREE.Color() };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.edge = u;
        sh.vertexShader = 'attribute vec3 rest;varying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
        sh.fragmentShader = `uniform vec3 edge;varying vec3 vRest;\n${PATTERN[kind]}\n` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec2 cut = pattern(vRest);\nif (cut.x < 0.0) discard;\nif (cut.x < 0.014 || cut.y > 0.0) diffuseColor.rgb = edge;');
      };
      m.customProgramCacheKey = () => 'cloth-' + kind;
      const s = this.skin;
      c = this.cloth[kind] = new THREE.SkinnedMesh(clothOf(s.geometry, kind), m);
      c.castShadow = true; c.frustumCulled = false; c.bind(s.skeleton, s.bindMatrix); c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.scale.copy(s.scale);
      s.parent.add(c); this.mats.push(m);
    }
    c.visible = true; c.material.color.setHex(color); c.material.userData.edge.value.setHex(edge);
  }
  look(opts = {}) {
    if (this.info) {
      const kit = opts.kit || { top: 'own' }, colors = { ...(opts.paint || {}), ...(kit.colors || {}) }, boxer = kit.top !== 'own', all = { ...KIT, ...colors };
      let job = null;
      if (boxer) {
        if (all.skin == null) all.skin = this.info.tone;
        const b = all.boot; all.lace = (b >> 16) + ((b >> 8) & 255) + (b & 255) > 520 ? 0x2A2A31 : 0xE8E6EE; // laces that show on the boot
        job = { base: this.base, map: this.maps.kit, pal: KIT_PARTS.map((p) => all[p]), step: 20, vest: kit.top === 'vest', ink: !!kit.ink };
      } else if (this.info.parts.some((p) => colors[p] != null)) job = { base: this.base, map: this.maps.own, pal: this.info.parts.map((p) => colors[p]), step: 28 };
      const key = job ? JSON.stringify([job.pal, job.step, job.vest, job.ink]) : '';
      if (job && key !== this.key) {
        if (!this.target) {
          const t = this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, anisotropy: 4 });
          t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping;
        }
        paint(this.renderer, this.target, job);
      }
      this.key = key;
      this.mat.map = job ? this.target.texture : this.base;
      this.mat.normalScale.setScalar(boxer ? 0 : this.folds); // the muscles are painted; the folds of the old clothes go
      this.wear('shorts', boxer ? all.bottom : null, all.trim);
    }
    const trim = opts.trim != null ? opts.trim : 0xE8B04B;
    this.wear('band', opts.band, trim); this.wear('robe', opts.robe, trim); this.robe(!!opts.robeOn && opts.robe != null);
  }
  robe(on) { if (this.cloth.robe) this.cloth.robe.visible = on; }
  dispose() { if (this.target) this.target.dispose(); }
}
