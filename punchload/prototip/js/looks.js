// Fighter looks: repaints a body's colour texture so one 3D model can be many different people.
// Each rule picks pixels by hue (degrees), saturation and value (0-1) and gives them a new colour, keeping the shading.
import { THREE, loadGLB, BODY_URL } from './engine.js';

const RED_HAIR = { h: [350, 18], s: [0.6, 1], v: [0.12, 0.88], ref: 0.68 };
const D_ORANGE = { h: [18.01, 40], s: [0.62, 1], v: [0.3, 1], ref: 0.95 };
const D_CLOTH = { h: [230, 330], s: [0.08, 1], v: [0.04, 0.3], ref: 0.14 };
const D_SKIN = { h: [5, 40], s: [0.08, 0.5], v: [0.45, 1], ref: 0.98 };
const A_ORANGE = { h: [18, 40], s: [0.7, 1], v: [0.35, 1], ref: 0.9 };
const A_RED = { h: [345, 12], s: [0.62, 1], v: [0.25, 1], ref: 0.78 };
const A_NAVY = { h: [205, 250], s: [0.45, 1], v: [0.05, 0.45], ref: 0.27 };
const A_TOP = { h: [0, 360], s: [0, 0.16], v: [0.1, 0.24], ref: 0.17 };
const A_SKIN = { h: [12, 40], s: [0.2, 0.6], v: [0.35, 1], ref: 0.85 };
const R_SHIRT = { h: [185, 230], s: [0.08, 0.45], v: [0.45, 1], ref: 0.88 };
const R_DARK = { h: [0, 360], s: [0, 0.35], v: [0.03, 0.22], ref: 0.12 };
const R_SKIN = { h: [8, 40], s: [0.2, 0.65], v: [0.4, 1], ref: 0.92 };
const c = (rule, to, on) => ({ ...rule, to, on }); // on: 'head' or 'body', or nothing for the whole fighter

export const LOOKS = {
  // story people
  defne: { body: 'FighterD', rules: [c(RED_HAIR, 0x2A1B16), c(D_ORANGE, 0x24242B), c(D_CLOTH, 0x25262F), c(D_SKIN, 0x25262F, 'body'), c(D_SKIN, 0xC99A78)] },
  usta: { body: 'Referee', rules: [c(R_DARK, 0x8F9096, 'head'), c(R_SHIRT, 0x3A322C), c(R_DARK, 0x2C2622, 'body'), c(R_SKIN, 0x3A322C, 'body'), c(R_SKIN, 0xB98A6B)] },
  // champions without a model of their own
  dewi: { body: 'FighterD', rules: [c(RED_HAIR, 0x17120F), c(D_ORANGE, 0xC9952E), c(D_CLOTH, 0x12503F), c(D_SKIN, 0xB57A50)] },
  kerem: { body: 'FighterA', rules: [c(A_ORANGE, 0x8E1418), c(A_RED, 0x17171B), c(A_NAVY, 0x101014), c(A_TOP, 0x0E0E11), c(A_SKIN, 0xC29A80)] },
};

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx / 255];
}
const inHue = (h, [a, b]) => (a <= b ? h >= a && h <= b : h >= a || h <= b);

// White where the texture belongs to the head and neck, black elsewhere.
function headMask(mesh, size) {
  const g = mesh.geometry, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index;
  const names = mesh.skeleton.bones.map((b) => /head|neck/i.test(b.name));
  const head = new Uint8Array(uv.count);
  for (let i = 0; i < uv.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (names[si.getComponent(i, k)]) w += sw.getComponent(i, k);
    head[i] = w > 0.5 ? 1 : 0;
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 2;
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i), b = ix.getX(i + 1), d = ix.getX(i + 2);
    if (head[a] + head[b] + head[d] < 2) continue;
    x.beginPath(); x.moveTo(uv.getX(a) * size, uv.getY(a) * size); x.lineTo(uv.getX(b) * size, uv.getY(b) * size); x.lineTo(uv.getX(d) * size, uv.getY(d) * size); x.closePath(); x.fill(); x.stroke();
  }
  return x.getImageData(0, 0, size, size).data;
}

export function paint(image, rules, size = 1024, mesh = null) {
  const cv = document.createElement('canvas'); cv.width = cv.height = Math.min(size, image.width);
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, cv.width, cv.height);
  const im = x.getImageData(0, 0, cv.width, cv.height), p = im.data;
  const mask = mesh && rules.some((r) => r.on) ? headMask(mesh, cv.width) : null;
  for (let i = 0; i < p.length; i += 4) {
    const [h, s, v] = hsv(p[i], p[i + 1], p[i + 2]);
    for (const r of rules) {
      if (r.on && mask && (mask[i + 3] > 127) !== (r.on === 'head')) continue;
      if (!inHue(h, r.h) || s < r.s[0] || s > r.s[1] || v < r.v[0] || v > r.v[1]) continue;
      const k = Math.min(1.6, v / r.ref);
      p[i] = Math.min(255, (r.to >> 16) * k); p[i + 1] = Math.min(255, ((r.to >> 8) & 255) * k); p[i + 2] = Math.min(255, (r.to & 255) * k);
      break;
    }
  }
  x.putImageData(im, 0, 0);
  return cv;
}

const cache = new Map();
// The repainted texture for a look; made once and shared by every fighter that wears it.
export async function lookMap(id, size = 512) {
  if (cache.has(id)) return cache.get(id);
  const L = LOOKS[id];
  const g = await loadGLB(BODY_URL(L.body));
  let src = null, mesh = null;
  g.scene.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.material.map && !src) { src = o.material.map; mesh = o; } });
  const t = new THREE.CanvasTexture(paint(src.image, L.rules, size, mesh));
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = src.flipY; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.anisotropy = src.anisotropy;
  t.channel = src.channel;
  cache.set(id, t);
  return t;
}
export const lookBody = (id) => LOOKS[id].body;
