// The last blow of a level. A director takes over for two or three seconds: it owns the clock, the camera, the lights and
// a small set of effects, all made once and reused. Each finisher below is a short script for it.
import { THREE, filmOn, fadeFrom, canvas as picture } from './engine.js';
import { sfx, muffle } from './sfx.js';
import { HALF_W, HALF_D } from './venue.js';
import { SEASON_FINISHERS } from './data.js';

const V = () => new THREE.Vector3(), PI = Math.PI, TAU = PI * 2, R = Math.random, UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const smooth = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const t1 = V(), t2 = V(), t3 = V(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(), m1 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(1e-4, 1e-4, 1e-4), c1 = new THREE.Color();
const JOINTS = ['DEF-hips', 'DEF-spine003', 'DEF-head', 'DEF-upper_armL', 'DEF-forearmL', 'DEF-handL', 'DEF-upper_armR', 'DEF-forearmR', 'DEF-handR', 'DEF-thighL', 'DEF-shinL', 'DEF-footL', 'DEF-thighR', 'DEF-shinR', 'DEF-footR'];

// ---------- what flies ----------
// One quad for each small thing: sparks stretch along their way, flakes are six-pointed stars, dust is soft.
const MANY = 120, SPARK = 0, DUST = 1, FLAKE = 2, DROP = 3, EMBER = 4;
class Motes {
  constructor(scene) {
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const add = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MANY * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.at = add('at', 3); this.way = add('way', 3); this.tone = add('tone', 4); this.form = add('form', 3); g.instanceCount = 0;
    this.age = new Float32Array(MANY); this.life = new Float32Array(MANY); this.size = new Float32Array(MANY); this.kind = new Uint8Array(MANY); this.seed = new Float32Array(MANY); this.n = 0; this.max = MANY; this.hang = false; this.tint = new THREE.Color(1, 1, 1); this.hue = null;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 at;attribute vec3 way;attribute vec4 tone;attribute vec3 form;varying vec2 vP;varying vec4 vC;varying float vK;
        void main() { vP = position.xy * 2.0; vC = tone; vK = form.z; vec4 c = modelViewMatrix * vec4(at, 1.0); vec2 v = (mat3(modelViewMatrix) * way).xy; float l = length(v);
          vec2 up = l > 1e-3 && form.y > 0.0 ? v / l : vec2(cos(form.y), -sin(form.y)); c.xy += up * position.y * (form.x + l * max(form.y, 0.0)) + vec2(up.y, -up.x) * position.x * form.x; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vP;varying vec4 vC;varying float vK;
        void main() { float d = length(vP), a;
          if (vK > 0.5) { float s = atan(vP.y, vP.x), arm = pow(abs(cos(s * 3.0)), 14.0); a = max(arm * smoothstep(1.0, 0.1, d), smoothstep(0.34, 0.2, d)) + 0.25 * pow(max(0.0, 1.0 - d), 3.0); }
          else a = pow(max(0.0, 1.0 - d), 1.5);
          gl_FragColor = vec4(vC.rgb * a, vC.a * a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  add(kind, x, y, z, vx, vy, vz, life, size) {
    let i = this.n; if (i < this.max) this.n++; else { i = 0; for (let j = 1; j < this.max; j++) if (this.life[j] - this.age[j] < this.life[i] - this.age[i]) i = j; } // full: the one nearest its end makes room
    this.at.setXYZ(i, x, y, z); this.way.setXYZ(i, vx, vy, vz); this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.kind[i] = kind; this.seed[i] = R();
  }
  // The same small things in the colour the player won: white hot when fresh, then the colour alone.
  dye(t, i, j, f, s, H) {
    const C = this.tone.array, F = this.form.array, w = t === FLAKE ? 0.3 : 0.6 * f * f, age = this.age[i], seed = this.seed[i];
    const h = t === SPARK ? 5.5 * f * (0.7 + 0.3 * Math.sin(age * 60 + seed * 30)) : t === EMBER ? 5 * Math.min(1, f * 2) * (0.6 + 0.4 * Math.sin(age * 11 + seed * 40)) : t === FLAKE ? 1.9 * Math.min(1, f * 3) * Math.min(1, age * 30 + 0.2) * (0.65 + 0.35 * Math.sin(seed * 50 + age * 6)) : 2.6 * Math.min(1, f * 4);
    C[j] = h * mix(H.r, 1, w); C[j + 1] = h * mix(H.g, 1, w); C[j + 2] = h * mix(H.b, 1, w); C[j + 3] = 0;
    F[i * 3] = t === DROP ? s * 1.5 : s; F[i * 3 + 1] = t === SPARK ? 0.045 : t === FLAKE ? -seed * 6 : t === DROP ? 0.012 : 0; F[i * 3 + 2] = t === FLAKE ? 1 : 0;
  }
  drop(i) { const l = --this.n; if (i === l) return; for (const a of [this.at, this.way]) a.setXYZ(i, a.getX(l), a.getY(l), a.getZ(l)); this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.size[i] = this.size[l]; this.kind[i] = this.kind[l]; this.seed[i] = this.seed[l]; }
  clear() { this.n = 0; this.g.instanceCount = 0; this.hang = false; }
  update(dt, light = 1) {
    const A = this.at.array, W = this.way.array, C = this.tone.array, F = this.form.array;
    for (let i = this.n - 1; i >= 0; i--) {
      const t = this.kind[i], j = i * 3, h = t === FLAKE && this.hang ? dt * 0.12 : dt; this.age[i] += h; const k = this.age[i] / this.life[i]; if (k >= 1) { this.drop(i); continue; }
      const drag = Math.exp(-(t === DUST ? 2.6 : t === FLAKE ? 1.6 : t === SPARK ? 1.3 : t === EMBER ? 1.1 : 0.1) * h); W[j] *= drag; W[j + 2] *= drag; if (t !== DROP) W[j + 1] *= drag;
      W[j + 1] -= (t === SPARK ? 5.5 : t === DROP ? 9.5 : t === FLAKE ? 1.5 : t === EMBER ? -0.7 : -0.05) * h;
      if (t === EMBER) { W[j] += Math.sin(this.age[i] * 5 + this.seed[i] * 9) * 1.2 * h; W[j + 2] += Math.cos(this.age[i] * 4 + this.seed[i] * 7) * 1.2 * h; }
      A[j] += W[j] * h; A[j + 1] += W[j + 1] * h; A[j + 2] += W[j + 2] * h;
      if (A[j + 1] < 0.03) { if (t === DROP) { this.life[i] = 0.001; } A[j + 1] = 0.03; W[j + 1] *= -0.35; W[j] *= 0.6; W[j + 2] *= 0.6; }
    }
    for (let i = 0; i < this.n; i++) {
      const t = this.kind[i], j = i * 4, k = Math.min(1, this.age[i] / this.life[i]), f = 1 - k, s = this.size[i], T = this.tint, H = this.hue;
      if (H && t !== DUST) this.dye(t, i, j, f, s, H);
      else if (t === SPARK) { const h = 5.5 * f * (0.7 + 0.3 * Math.sin(this.age[i] * 60 + this.seed[i] * 30)); C[j] = h; C[j + 1] = h * (0.14 + 0.36 * f * f); C[j + 2] = h * 0.1 * f * f; C[j + 3] = 0; F[i * 3] = s; F[i * 3 + 1] = 0.045; F[i * 3 + 2] = 0; }
      else if (t === EMBER) { const h = 6 * Math.min(1, f * 2) * (0.6 + 0.4 * Math.sin(this.age[i] * 11 + this.seed[i] * 40)); C[j] = h; C[j + 1] = h * 0.3; C[j + 2] = h * 0.05; C[j + 3] = 0; F[i * 3] = s; F[i * 3 + 1] = 0; F[i * 3 + 2] = 0; }
      else if (t === DUST) { const h = 0.13 * f * Math.min(1, k * 9) * light; C[j] = h * T.r; C[j + 1] = h * T.g * 0.97; C[j + 2] = h * T.b * 0.93; C[j + 3] = 0.2 * f * Math.min(1, k * 9); F[i * 3] = s * (0.5 + 1.5 * Math.sqrt(k)); F[i * 3 + 1] = 0; F[i * 3 + 2] = 0; }
      else if (t === FLAKE) { const h = 1.9 * Math.min(1, f * 3) * Math.min(1, this.age[i] * 30 + 0.2) * (0.65 + 0.35 * Math.sin(this.seed[i] * 50 + this.age[i] * 6)); C[j] = h * 0.62; C[j + 1] = h * 0.86; C[j + 2] = h * 1.15; C[j + 3] = 0; F[i * 3] = s; F[i * 3 + 1] = -this.seed[i] * 6; F[i * 3 + 2] = 1; }
      else { const h = 0.8 * Math.min(1, f * 4); C[j] = h * 0.95; C[j + 1] = h; C[j + 2] = h * 1.1; C[j + 3] = 0.3 * f; F[i * 3] = s; F[i * 3 + 1] = 0.012; F[i * 3 + 2] = 0; }
    }
    this.g.instanceCount = this.n; if (this.n) this.at.needsUpdate = this.way.needsUpdate = this.tone.needsUpdate = this.form.needsUpdate = true;
  }
}

// Strips of gold paper: each turns about its own long side and sways like a leaf.
const SHEETS = 100;
class Paper {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(0.05, 0.14, 1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.pow(p.getY(i) / 0.07, 2) * 0.016); g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xFFB52E, metalness: 0.75, roughness: 0.3, side: THREE.DoubleSide, envMap: scene.environment, envMapIntensity: 1.3, emissive: 0x6A3200, emissiveIntensity: 0.7 }), SHEETS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
    this.d = new Float32Array(SHEETS * 8); this.n = 0; this.t = 0;
  }
  paint(hue) { const m = this.mesh.material; m.color.setHex(0xFFB52E); m.emissive.setHex(0x6A3200); if (hue) { m.color.copy(hue); m.emissive.copy(hue).multiplyScalar(0.35); } }
  // They leave a frame or two apart, so the rain grows.
  rain(n, x, z, wide) { this.n = n; this.t = 0; for (let i = 0; i < n; i++) { const a = R() * TAU, r = Math.sqrt(R()) * wide; this.d.set([x + Math.cos(a) * r, 1.9 + R() * 2.6, z + Math.sin(a) * r, 0.75 + R() * 0.6, R() * TAU, 3 + R() * 6, R() * TAU, i / n * 0.35], i * 8); } }
  clear() { this.n = 0; this.mesh.count = 0; }
  update(dt, eye) {
    if (!this.n) return; this.t += dt; const D = this.d;
    for (let i = 0; i < this.n; i++) {
      const j = i * 8, own = this.t - D[j + 7], y = own < 0 ? -9 : Math.max(0.035, D[j + 1] - D[j + 3] * own + 0.05 * Math.sin(own * 5 + D[j + 6])), down = y <= 0.036, a = D[j + 4] + (down ? 0 : own * D[j + 5]), s = down ? 0 : 1;
      if (!down && own > 0) { D[j] += Math.sin(own * 3.1 + D[j + 6]) * 0.55 * dt; D[j + 2] += Math.cos(own * 2.6 + D[j + 6]) * 0.4 * dt; }
      e1.set(down ? PI / 2 : a, D[j + 6] + own * s, down ? 0 : Math.sin(own * 2.4 + D[j + 4]) * 0.7, 'YXZ'); this.mesh.setMatrixAt(i, m1.compose(t1.set(D[j], y, D[j + 2]), q1.setFromEuler(e1), t1.distanceToSquared(eye) < 1.1 ? none : one));
    }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Rings of light and frost lying on the canvas. look 0 a thin shock ring, 1 embers, 2 a pale circle, 3 frost.
const RINGS = 5;
class Rings {
  constructor(scene) {
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); q.rotateX(-PI / 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); this.tone = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); g.setAttribute('spot', this.spot); g.setAttribute('tone', this.tone); g.instanceCount = 0;
    this.t = new Float32Array(RINGS); this.life = new Float32Array(RINGS); this.n = 0; this.hue = null; this.hot = { value: new THREE.Vector3(1, 0.75, 0.32) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { hot: this.hot }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 spot;attribute vec4 tone;varying vec2 vP;varying vec2 vW;varying vec4 vC;varying float vK;varying float vR;
        void main() { vR = spot.z; vP = position.xz * spot.z; vW = spot.xy + vP; vK = spot.w; vC = tone; gl_Position = projectionMatrix * viewMatrix * vec4(vW.x, 0.034, vW.y, 1.0); }`,
      fragmentShader: `uniform vec3 hot;varying vec2 vP;varying vec2 vW;varying vec4 vC;varying float vK;varying float vR;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          if (abs(vW.x) > ${HALF_W.toFixed(2)} || abs(vW.y) > ${HALF_D.toFixed(2)}) discard;
          float r = length(vP) / vR, open = 1.0 - pow(1.0 - vK, 3.0), a = atan(vP.y, vP.x), fade = 1.0 - smoothstep(0.45, 1.0, vK), k = 0.0, dark = 0.0; vec3 c = vC.rgb;
          if (vC.a < 0.5) { float e = (r - open * 0.92) * vR; k = exp(-e * e * 90.0) * fade + exp(-e * e * 7.0) * 0.16 * fade; }
          else if (vC.a < 1.5) {
            float n = noise(vP * 3.2) * 0.6 + noise(vP * 8.0) * 0.4, edge = r + (n - 0.5) * 0.2 - open * 0.8, rim = smoothstep(-0.13, 0.0, edge) * smoothstep(0.045, 0.0, edge);
            float coal = smoothstep(0.62, 0.9, noise(vP * 17.0) * 0.6 + n * 0.45) * smoothstep(0.02, -0.12, edge) * (1.0 - smoothstep(0.2, 1.0, vK));
            k = (rim * 1.25 + coal * 0.8) * fade; c = mix(c, hot * max(c.r, max(c.g, c.b)), rim * rim * 0.6); dark = smoothstep(0.03, -0.1, edge) * 0.42 * fade; }
          else if (vC.a < 2.5) { float e = (r - open * 0.93) * vR; k = (exp(-e * e * 26.0) * 0.8 + exp(-e * e * 2.2) * 0.2 + smoothstep(0.0, -1.2, e) * 0.035) * fade; }
          else { float vein = pow(1.0 - abs(2.0 * noise(vec2(a * 5.0 + noise(vP * 2.5) * 2.0, length(vP) * 1.6)) - 1.0), 7.0), n = noise(vP * 5.0), edge = smoothstep(open * 0.95, open * 0.6, r + (n - 0.5) * 0.35); k = edge * (0.18 + vein * 0.9 + 0.3 * pow(noise(vP * 21.0), 5.0) * 3.0) * fade; dark = edge * 0.18 * fade; }
          gl_FragColor = vec4(c * k, dark);
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  paint(hue) { this.hue = hue; if (hue) this.hot.value.set(mix(hue.r, 1, 0.45), mix(hue.g, 1, 0.45), mix(hue.b, 1, 0.45)); else this.hot.value.set(1, 0.75, 0.32); }
  add(look, x, z, radius, life, r, g, b) { if (this.hue) { const k = Math.max(r, g, b); r = this.hue.r * k; g = this.hue.g * k; b = this.hue.b * k; } const i = this.n < RINGS ? this.n++ : 0; this.spot.setXYZW(i, x, z, radius, 0); this.tone.setXYZW(i, r, g, b, look); this.t[i] = 0; this.life[i] = life; this.tone.needsUpdate = true; this.g.instanceCount = this.n; }
  clear() { this.n = 0; this.g.instanceCount = 0; }
  update(dt) { if (!this.n) return; for (let i = 0; i < this.n; i++) { this.t[i] += dt; this.spot.setW(i, Math.min(1, this.t[i] / this.life[i])); } this.spot.needsUpdate = true; }
}

// One jagged ribbon of light from the lamps to the canvas, with two short branches.
const TRUNK = 26, TWIG = 9, KNOTS = TRUNK + TWIG * 2;
class Bolt {
  constructor(scene) {
    this.p = new Float32Array(KNOTS * 6); this.path = new Float32Array(KNOTS * 3); this.u = new Float32Array(KNOTS * 4); const ix = []; let n = 0;
    for (const len of [TRUNK, TWIG, TWIG]) { for (let i = 0; i < len; i++) { this.u.set([-1, i / (len - 1), 1, i / (len - 1)], (n + i) * 4); if (i < len - 1) { const a = (n + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } n += len; }
    const g = this.g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.u, 2)); this.count = ix.length; g.setDrawRange(0, 0);
    this.power = { value: 0 }; this.hue = { value: new THREE.Vector3(0.35, 0.55, 1) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { power: this.power, hue: this.hue }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv;void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv;uniform float power;uniform vec3 hue;void main() { float u = abs(vUv.x); gl_FragColor = vec4((vec3(1.0, 1.0, 1.0) * smoothstep(0.1, 0.02, u) * 5.0 + hue * (pow(1.0 - u, 3.0) * 0.5 + smoothstep(0.3, 0.05, u) * 1.1)) * power, 1.0); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  strike(x, z, camera) {
    const P = this.path, side = t1.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize(); let wx = 0;
    for (let i = 0; i < TRUNK; i++) { const k = i / (TRUNK - 1), y = 7.5 * (1 - k); wx += (R() - 0.5) * 0.62; const w = wx * Math.sin(k * PI) + (R() - 0.5) * 0.1; P[i * 3] = x + side.x * w; P[i * 3 + 1] = y + 0.02; P[i * 3 + 2] = z + side.z * w; }
    for (let b = 0; b < 2; b++) { const from = 11 + b * 6 + Math.floor(R() * 3), s = b ? 1 : -1; let w = 0, y = P[from * 3 + 1]; for (let i = 0; i < TWIG; i++) { const j = (TRUNK + b * TWIG + i) * 3; P[j] = P[from * 3] + side.x * w; P[j + 1] = y; P[j + 2] = P[from * 3 + 2] + side.z * w; w += s * (0.05 + R() * 0.24); y = Math.max(0.1, y - R() * 0.26); } }
    for (let i = 0; i < KNOTS; i++) { const w = i < TRUNK ? 0.42 : 0.2 * (1 - (i - TRUNK) % TWIG / TWIG); for (const s of [0, 1]) { const o = i * 6 + s * 3, k = s ? w : -w; this.p[o] = P[i * 3] + side.x * k; this.p[o + 1] = P[i * 3 + 1]; this.p[o + 2] = P[i * 3 + 2] + side.z * k; } }
    this.g.attributes.position.needsUpdate = true; this.g.setDrawRange(0, this.count);
  }
  paint(hue) { if (hue) this.hue.value.set(hue.r, hue.g, hue.b); else this.hue.value.set(0.35, 0.55, 1); }
  glow(k) { this.power.value = k; if (k <= 0) this.g.setDrawRange(0, 0); }
}

// ---------- the hall's lights ----------
// Knows how bright everything is by itself, dims it in three banks and lends two lamps to the finishers.
class Lamps {
  constructor(ring, own) {
    this.ring = ring; this.lights = []; this.mats = []; const seen = new Set(); let points = 0;
    ring.scene.traverse((o) => {
      if (o.isLight) { const bank = o.isDirectionalLight && o.castShadow || o.isHemisphereLight ? 0 : o.isSpotLight ? 1 : o.isPointLight ? 2 : 1; this.lights.push({ o, bank, i: o.intensity, c: o.color.clone(), p: o.position.clone(), a: o.angle, s: o.penumbra, d: o.decay, t: o.target ? o.target.position.clone() : null }); if (o.isSpotLight && !this.spot) this.spot = o; if (o.isPointLight && points++ === 1) this.point = o; if (o.isDirectionalLight && !o.castShadow && !this.rim) this.rim = o; }
      else if (o.isMesh && !own.includes(o)) { const m = o.material; if ((m.isMeshBasicMaterial || m.isMeshMatcapMaterial) && !m.vertexColors && m !== ring.hall.boardMat && !seen.has(m)) { seen.add(m); this.mats.push({ m, c: m.color.clone() }); } }
    });
    this.env = ring.scene.environmentIntensity; this.k = [1, 1, 1]; this.lent = new Set();
  }
  bank(a, b = a, c = a) {
    this.k[0] = a; this.k[1] = b; this.k[2] = c;
    for (const l of this.lights) if (!this.lent.has(l.o)) l.o.intensity = l.i * this.k[l.bank];
    this.ring.scene.environmentIntensity = this.env * mix(a, b, 0.5); for (const m of this.mats) m.m.color.copy(m.c).multiplyScalar(c);
  }
  // The hall sets its boards and beams anew in every frame.
  hall() { const c = this.k[2], h = this.ring.hall; if (c === 1) return; h.boardMat.color.multiplyScalar(c); for (const b of h.cones) b.material.uniforms.power.value *= c; }
  lend(o) { this.lent.add(o); return o; }
  back(o) { this.lent.delete(o); const l = this.lights.find((x) => x.o === o); o.intensity = l.i * this.k[l.bank]; o.color.copy(l.c); o.position.copy(l.p); if (o.isSpotLight) { o.angle = l.a; o.penumbra = l.s; o.decay = l.d; } if (l.t) o.target.position.copy(l.t); }
  reset() { for (const o of [this.spot, this.point, this.rim]) if (this.lent.has(o)) this.back(o); this.bank(1); }
}

// ---------- the last moments on tape ----------
const FRAMES = 48;
export class Tape {
  constructor(a, b) { this.f = [a, b]; this.size = this.f.map((f) => 7 + f.motion.all.length * 4); this.row = this.size[0] + this.size[1]; this.d = new Float32Array(FRAMES * this.row); this.t = new Float32Array(FRAMES); this.n = 0; }
  take(t) {
    const i = this.n++ % FRAMES; this.t[i] = t; let j = i * this.row;
    for (const f of this.f) { const r = f.root, h = f.bones['DEF-hips'].position, D = this.d; D[j] = r.position.x; D[j + 1] = r.position.z; D[j + 2] = r.rotation.y; D[j + 3] = h.x; D[j + 4] = h.y; D[j + 5] = h.z; j += 7; for (const b of f.motion.all) { b.quaternion.toArray(D, j); j += 4; } }
  }
  show(t) {
    const from = Math.max(0, this.n - FRAMES); let i = from; while (i < this.n - 2 && this.t[(i + 1) % FRAMES] < t) i++;
    const A = i % FRAMES, B = Math.min(i + 1, this.n - 1) % FRAMES, k = clamp((t - this.t[A]) / Math.max(1e-4, this.t[B] - this.t[A]), 0, 1), D = this.d; let a = A * this.row, b = B * this.row;
    for (const f of this.f) {
      f.root.position.set(mix(D[a], D[b], k), 0, mix(D[a + 1], D[b + 1], k)); f.root.rotation.y = D[a + 2]; f.bones['DEF-hips'].position.set(mix(D[a + 3], D[b + 3], k), mix(D[a + 4], D[b + 4], k), mix(D[a + 5], D[b + 5], k)); a += 7; b += 7;
      for (const bone of f.motion.all) { THREE.Quaternion.slerpFlat(q4, 0, D, a, D, b, k); bone.quaternion.fromArray(q4); a += 4; b += 4; }
      f.root.updateMatrixWorld(true);
    }
  }
}
const q4 = [0, 0, 0, 1];

// ---------- the scripts ----------
// pace(t): speed of the bodies at a moment (real seconds). fall: [power, lift, style]. swing: the camera's place beside the
// rival, 0 square to the blow, positive towards the winner's back. cam(D, t): moves the shot. play(D, t): cues and effects.
const after = (D, s) => D.land >= 0 && D.t >= D.land + s;
const SCRIPT = {
  kor: { len: 2.7, swing: [0.55, 0.05], fall: [1.2, 2.5, { tip: 1 }], pace: (t) => (t < 0.1 ? 0 : t < 0.9 ? 0.2 : mix(0.2, 1, smooth(t, 0.9, 1.0))),
    cam(D, t) { const C = D.shot, k = smooth(t, 0, 0.9); C.yaw = D.side(mix(0.55, 0.05, smooth(t, 0, 2.2))); C.el = mix(0.03, 0.16, k) + 0.2 * smooth(t, 1.0, 1.9); C.near = mix(3, 1.8, k) + 0.5 * smooth(t, 1, 1.6); C.roll = 0.05 * (1 - k); },
    play(D, t) {
      if (D.cue(0.08)) { D.head(t1); D.sparks(t1, 60, 4.6); sfx.fire(); D.shakeBy(0.3); D.light(D.lamps.point, 1, 0.42, 0.1); D.lamps.point.position.set(t1.x, t1.y + 0.3, t1.z).addScaledVector(D.to, -0.5); }
      if (D.lamps.lent.has(D.lamps.point)) { const p = D.lamps.point; if (after(D, 0)) p.position.set(D.mid.x, 0.7, D.mid.z); p.intensity = after(D, 0) ? 9 * Math.exp(-(t - D.land) * 1.6) * (0.85 + 0.15 * Math.sin(t * 31)) : 8 * Math.exp(-Math.max(0, t - 0.1) * 1.4); }
      if (after(D, 0) && D.once('coals')) { D.rings.add(1, D.mid.x, D.mid.z, 2.5, 1.5, 3.4, 0.72, 0.08); sfx.fire(); D.each(40, () => { const a = R() * TAU, r = 0.5 + R() * 1.1; D.motes.add(EMBER, D.mid.x + Math.cos(a) * r, 0.05, D.mid.z + Math.sin(a) * r, Math.cos(a) * 0.7, 0.5 + R() * 1.3, Math.sin(a) * 0.7, 0.8 + R() * 0.7, 0.02 + R() * 0.03); }); }
    } },

  salter: { len: 2.6, swing: [0, 0], fall: [0.42, 0, { kind: 'fold' }], pace: (t) => (t < 0.06 ? 0.1 : 0.72),
    cam(D, t) { const C = D.shot; C.yaw = D.side(0.25); C.el = 1.2; C.fill = 0.64; C.near = 2.7; C.roll = mix(-0.15, 0.11, t / 2.6); C.lag = 4; },
    play(D, t) {
      const L = D.lamps; if (D.cue(0.02)) { sfx.dark(); D.light(L.spot, 1, 0.98, 0.94); L.spot.angle = 0.2; L.spot.penumbra = 0.55; L.spot.decay = 1.4; }
      const off = 1 - 0.95 * smooth(t, 0, 0.15), up = (at) => Math.max(off, t < at ? 0 : t < at + 0.05 ? 0.7 : t < at + 0.1 ? 0.3 : smooth(t, at + 0.1, at + 0.25)); L.bank(up(1.7) , up(1.5), up(1.3));
      for (const [i, at] of [1.3, 1.5, 1.7].entries()) if (D.cue(at)) sfx.lamp(i);
      if (L.lent.has(L.spot)) { L.spot.position.set(D.mid.x + 0.4, 8, D.mid.z - 0.6); L.spot.target.position.set(D.mid.x, 0, D.mid.z); L.spot.intensity = 115 * smooth(t, 0.05, 0.16) * (1 - 0.88 * smooth(t, 1.3, 1.7)); }
      D.dustLight = mix(0.4, 1, L.k[0]); D.party = L.k[2] < 0.5 ? 0.9 : 0.6;
    } },

  yildirim: { len: 2.6, swing: [0.35, 0.05], fall: [1.5, 3, { tip: 1.6 }], pace: (t) => (t < 0.7 ? 0.15 : mix(0.15, 1, smooth(t, 0.7, 0.8))),
    cam(D, t) { const C = D.shot; C.yaw = D.side(mix(0.35, -0.1, smooth(t, 0, 1.8))); C.low = 0.3 + 0.5 * smooth(t, 1.25, 2.1); C.near = 2.5; C.fill = 0.6; C.roll = -0.05 * (1 - smooth(t, 0.6, 1.4)); },
    play(D, t) {
      const L = D.lamps, P = L.point, S = L.spot;
      if (D.cue(0)) { D.flash(0.36, 0.13); sfx.thunder(); D.light(P, 0.55, 0.7, 1); D.light(S, 0.6, 0.75, 1); S.angle = 0.7; }
      for (const at of [0, 0.1, 0.27, 0.5]) if (D.cue(at + 0.001)) { t2.copy(D.mid).sub(D.eye).setY(0).normalize(); D.boltAt.copy(D.mid).addScaledVector(t2, 1.7).addScaledVector(t3.crossVectors(UP, t2), at ? (R() - 0.5) * 0.7 : 0.45); D.boltAt.x = clamp(D.boltAt.x, -10.8, 10.8); D.boltAt.z = clamp(D.boltAt.z, -6.4, 6.4); D.bolt.strike(D.boltAt.x, D.boltAt.z, D.camera); D.beat = t; if (!at) { D.rings.add(0, D.boltAt.x, D.boltAt.z, 3.4, 0.9, 0.8, 1.2, 2.6); D.dust(D.boltAt.x, D.boltAt.z, 26, 2.6); D.shakeBy(0.4); } }
      const k = t < 0.72 ? Math.exp(-(t - D.beat) * 5) : 0; D.bolt.glow(k > 0.02 ? k : 0); P.position.set(D.boltAt.x, 1.6, D.boltAt.z); P.intensity = 90 * k; S.position.set(D.boltAt.x, 5, D.boltAt.z); S.target.position.copy(D.mid); S.intensity = 260 * k; L.bank(mix(1, 0.42, Math.min(1, t * 8) * (1 - smooth(t, 0.9, 1.6))));
      if (after(D, 0) && D.once('shock')) { D.rings.add(0, D.mid.x, D.mid.z, 2.8, 0.7, 0.5, 0.75, 1.5); D.dust(D.mid.x, D.mid.z, 30, 2.2); D.shakeBy(0.4); sfx.timber(); }
    } },

  altin: { len: 3, swing: [0.1, -0.1], fall: [1.25, 1.5, { tip: 0.8 }], pace: (t) => (t < 0.07 ? 0 : t < 0.95 ? 0.3 : mix(0.3, 0.9, smooth(t, 0.95, 1.15))),
    cam(D, t) { const C = D.shot; C.yaw = D.side(mix(0.1, -0.15, t / 3)); C.el = 0.06 + 0.75 * smooth(t, 0.85, 2.6); C.near = 2.7 + 0.5 * smooth(t, 1.2, 2.6); C.fill = 0.62; C.lag = 9; },
    play(D, t) {
      const k = smooth(t, 0.1, 0.9); D.mood(mix(1, 1.06, k), 1, mix(1, 0.88, k), 1.05); D.glow = mix(0.55, 0.75, k);
      if (D.cue(0.8)) { D.paper.rain(D.weak ? 55 : 100, D.mid.x, D.mid.z, 2.4); sfx.paper(); sfx.cheer(); D.party = 0.95; D.lingers = true; }
    } },

  donma: { len: 2.5, swing: [1.05, -1.05], fall: [1.3, 1.6], pace: (t) => (t < 0.08 ? 1.8 : t < 0.7 ? 0 : t < 0.78 ? 0.35 : 1),
    cam(D, t) { const C = D.shot; C.yaw = D.side(0.95 - 2.09 * smooth(t, 0.02, 0.78) + 0.7 * smooth(t, 0.85, 2)); C.el = 0.1 + 0.24 * smooth(t, 0.8, 1.6); C.near = 2.3; C.fill = 0.68; C.lag = t < 0.8 ? 30 : 6; },
    play(D, t) {
      const L = D.lamps, k = smooth(t, 0.05, 0.14) * (1 - smooth(t, 0.7, 1.0));
      if (D.cue(0.06)) { sfx.ice(); sfx.hush(); D.light(L.rim, 0.25, 0.62, 1); D.head(t1); D.motes.hang = true; D.each(80, (i) => { const a = R() * TAU, h = R() * 1.9, r = 0.35 + R() * 1.0; if (i < 26) D.motes.add(FLAKE, t1.x + (R() - 0.5) * 0.4, t1.y + (R() - 0.3) * 0.4, t1.z + (R() - 0.5) * 0.4, D.to.x * (1 + R() * 4) + (R() - 0.5) * 3, R() * 2.4, D.to.z * (1 + R() * 4) + (R() - 0.5) * 3, 1.5 + R() * 0.7, 0.03 + R() * 0.045); else D.motes.add(FLAKE, D.mid.x + Math.cos(a) * r, h + 0.1, D.mid.z + Math.sin(a) * r, 0, 0, 0, 1.3 + R() * 0.8, 0.025 + R() * 0.05); }); D.rings.add(3, D.mid.x, D.mid.z, 1.7, 1.6, 0.55, 0.85, 1.25); }
      if (L.lent.has(L.rim)) { L.rim.intensity = 1.5 + 7 * k; L.rim.position.copy(D.mid).sub(D.eye).setY(0).normalize().multiplyScalar(6).setY(3.4); }
      L.bank(1 - 0.72 * k); D.mood(1 - 0.16 * k, 1 - 0.02 * k, 1 + 0.12 * k, 1 - 0.45 * k); D.glaze(k * 0.012, k * 0.035, k * 0.07);
      if (D.cue(0.7)) { sfx.shatter(); sfx.crowd(1); D.motes.hang = false; }
    } },

  gong: { len: 2.8, swing: [0.5, 0.1], fall: [0.95, 0.7], pace: (t) => (t < 0.08 ? 0 : t < 1.3 ? 0.32 : mix(0.32, 0.9, smooth(t, 1.3, 1.45))),
    cam(D, t) { const C = D.shot, k = smooth(t, 0, 2.6); C.yaw = D.side(mix(0.5, 0.12, k)); C.el = mix(0.05, 0.42, k); C.near = mix(2.2, 3.9, k); C.fill = mix(0.7, 0.55, k); },
    play(D, t) {
      const k = smooth(t, 0, 0.2); D.mood(mix(1, 0.98, k), 1, mix(1, 1.04, k), 1 - k); D.lamps.bank(1 - 0.3 * k, 1 - 0.3 * k, 1 - 0.55 * k); if (D.cue(0.02)) { sfx.hush(); muffle(0.6, 0.2); }
      for (const [i, at] of [0.3, 0.8, 1.3].entries()) if (D.cue(at)) { if (i === 2) { muffle(0, 0.6); sfx.crowd(0.8); } sfx.gong(1 - i * 0.12); D.rings.add(2, D.mid.x, D.mid.z, 4.2 + i, 1.5, 0.95, 0.95, 1); D.shakeBy(0.1); }
    } },

  ipler: { len: 2.8, swing: [0.75, 0.55], fall: [1.8, 0.6, { bounce: 0.25 }], pace: (t, D) => (t < 0.08 ? 0 : D.rope >= 0 && t < D.rope + 0.6 ? 0.3 : D.rope < 0 ? 0.45 : 0.85),
    cam(D, t) { const C = D.shot; C.yaw = D.side(mix(0.75, 0.55, smooth(t, 0, 1.2))); C.el = 0.1 + 0.16 * smooth(t, 1.2, 2.2); C.near = 2.7; C.fill = 0.64; C.lag = 9; },
    play(D, t) {
      const r = D.fall && D.fall.rope; if (r && r.on > 0.02 && D.rope < 0) { D.rope = t; sfx.rope(); D.shakeBy(0.16); D.head(t1); D.each(16, () => D.motes.add(DROP, t1.x, t1.y, t1.z, D.to.x * (1 + R() * 2.5) + (R() - 0.5) * 2, R() * 2, D.to.z * (1 + R() * 2.5) + (R() - 0.5) * 2, 1, 0.011 + R() * 0.011)); }
      if (D.rope >= 0 && D.fall.rope.on === 0 && t > D.rope + 0.1 && D.once('back')) { D.fall.slack(1.1); sfx.rope(); }
    } },

  topac: { len: 2.6, against: true, swing: [0.7, -0.5], fall: [0.55, 1.5, { kind: 'spin', turn: 4.7 }], pace: (t) => (t < 0.06 ? 0.1 : t < 1.15 ? 0.62 : 0.9),
    cam(D, t) { const C = D.shot; C.yaw = D.side(mix(0.65, -0.55, smooth(t, 0, 1.5))); C.el = 0.12 + 0.3 * smooth(t, 1.0, 1.9); C.near = 2.7; C.fill = 0.64; },
    play(D, t) {
      if (D.cue(0.06)) sfx.rise(); const f = D.fall; D.sweat = (D.sweat || 0) + D.rdt;
      // Sweat leaves the head the way it is turning, so it hangs in the air as an arc.
      if (f && Math.abs(f.angle) < 4.5 && t > 0.06) while (D.sweat > 0.013) { D.sweat -= 0.013; D.head(t1); const x = t1.x - D.mid.x, z = t1.z - D.mid.z, l = Math.hypot(x, z) || 1, s = D.turn * 1.7, o = 1.5 + R() * 0.5; t1.y += 0.06; D.motes.add(DROP, t1.x + x / l * 0.12, t1.y, t1.z + z / l * 0.12, z / l * s + x / l * o, 1.1 + R() * 0.7, -x / l * s + z / l * o, 1.0, 0.011 + R() * 0.012); }
    } },

  agac: { len: 2.6, swing: [0.1, 0.1], fall: [1, 0, { kind: 'tree', bounce: 0.24 }], pace: (t) => (t < 0.09 ? 0 : 0.8), still: true,
    cam(D) { const C = D.shot; C.yaw = D.side(0.12); C.el = 0.07; },
    play(D, t) {
      if (D.cue(0.25)) sfx.creak();
      if (after(D, 0) && D.once('thud')) { sfx.timber(); D.shakeBy(0.42); for (let i = 0; i < (D.weak ? 34 : 64); i++) { const k = R() * 1.8, s = R() < 0.5 ? -1 : 1, a = 0.9 + R() * 1.5; D.motes.add(DUST, D.start.x + D.to.x * k, 0.06, D.start.z + D.to.z * k, D.across.x * s * a + D.to.x * (k - 0.6) * 0.9, 0.2 + R() * 0.75, D.across.z * s * a + D.to.z * (k - 0.6) * 0.9, 0.7 + R() * 0.8, 0.28 + R() * 0.34); } }
    } },

  asansor: { len: 2.7, swing: [0.45, 0.1], fall: [0.5, 4.5, { up: 1.35, tip: 1.5 }], pace: (t) => (t < 0.08 ? 0 : t < 0.55 ? mix(0.85, 0.4, smooth(t, 0.1, 0.55)) : t < 1.1 ? 0.13 : mix(0.13, 1, smooth(t, 1.1, 1.3))),
    cam(D, t) { const C = D.shot; C.yaw = D.side(mix(0.5, 0.0, smooth(t, 0, 1.6))); D.head(t1); C.low = t < 1.15 ? mix(0.7, clamp(t1.y + 0.05, 0.7, 2.6), smooth(t, 0.1, 0.6)) : mix(2.1, 1.1, smooth(t, 1.15, 1.9)); C.near = 2.6; C.fill = 0.62; C.lag = 8; },
    play(D, t) {
      if (D.cue(0.08)) { sfx.rise(); D.head(t1); D.each(50, () => { const a = R() * TAU, k = R() * 1.1; D.motes.add(DROP, t1.x, t1.y + 0.05, t1.z, Math.cos(a) * k + D.to.x * 0.8, 2.6 + R() * 2.6, Math.sin(a) * k + D.to.z * 0.8, 1.5, 0.012 + R() * 0.015); }); }
      D.moteSlow = 0.55;
    } },

  uc_aci: { len: 3, swing: [0.2, 0.2], fall: [1.25, 1.7], pace: (t) => (t < 0.12 ? 1.6 : t < 1.47 ? 0 : mix(0.7, 1, smooth(t, 1.5, 1.7))),
    cam(D, t) {
      const C = D.shot, n = t < 0.12 ? -1 : t < 0.57 ? 0 : t < 1.02 ? 1 : t < 1.47 ? 2 : 3, k = clamp((t - 0.12 - Math.max(0, n) * 0.45) / 0.45, 0, 1); C.near = 2.4; C.fill = 0.66; C.roll = 0; C.el = 0.08; C.low = 0;
      if (n === 0) { C.yaw = D.side(-0.02 + 0.06 * k); C.near = 1.55; C.upper = 1; C.fill = 0.7; }
      else if (n === 1) { C.yaw = D.side(0.85); C.low = 0.25; C.near = 2.5; C.roll = 0.12; C.upper = 0; }
      else if (n === 2) { C.yaw = D.side(-0.5 + PI * 0 - 0.08 * k); C.el = 0.95; C.near = 2.6; C.roll = -0.12; }
      else { C.yaw = D.side(0.2); C.el = 0.1 + 0.22 * smooth(t, 1.8, 2.5); C.near = 2.6; }
      if (n !== D.take) { D.take = n; D.cut = true; if (n >= 0) { sfx.cut(); D.motes.clear(); } }
    },
    play(D, t) {
      if (!D.tape) return; const n = D.take;
      if (n >= 0 && n < 3) { const k = clamp((t - 0.12 - n * 0.45) / 0.45, 0, 1), at = D.hitAt - 0.16 + 0.35 * k; D.tape.show(at); D.played = true; if (at >= D.hitAt && D.once('hit' + n)) { sfx.punch(3); D.head(t1); D.each(24, () => D.motes.add(DROP, t1.x, t1.y + 0.05, t1.z, D.to.x * (1 + R() * 3) + (R() - 0.5) * 2.4, R() * 2.6, D.to.z * (1 + R() * 3) + (R() - 0.5) * 2.4, 0.9, 0.011 + R() * 0.013)); D.ring.bits.flash(t1.addScaledVector(D.to, -0.12), true); D.shakeBy(0.14); } }
      D.moteSlow = n < 3 ? 0.8 : 0;
    } },

  sessizlik: { len: 3, swing: [0, 0], fall: [1, 0, { kind: 'tree', wait: 0.42, bounce: 0.2 }], pace: (t) => (t < 0.1 ? 0.1 : 0.8), face: true,
    play(D, t) {
      const loud = smooth(t, 1.4, 1.6); D.ring.hall.lit.value = smooth(t, 1.4, 1.9); const k = smooth(t, 0, 0.35) * (1 - loud);
      if (D.cue(0.02)) { muffle(1, 0.12); sfx.hush(); sfx.pulse(); } if (D.cue(0.7)) sfx.pulse(); if (D.cue(1.15)) sfx.pulse();
      if (D.cue(1.4)) { muffle(0, 0.08); sfx.roar(); D.party = 1.7; D.shakeBy(0.16); }
      D.lamps.bank(1 - 0.55 * k, 1 - 0.35 * k, 1 - 0.8 * smooth(t, 0, 0.35) * (1 - 0.7 * loud)); D.mood(1, 1, 1 + 0.05 * k, 1 - 0.45 * k); D.glow = mix(0.55, 0.9, loud);
    } },
};
const LIST = [
  ['agac', 'Ağaç Devrildi', 'Timber', 'Rakip kaskatı kesilir, kesilmiş ağaç gibi devrilir; minder toz kaldırır.'],
  ['asansor', 'Asansör', 'Elevator', 'Aparkat rakibi havaya kaldırır; kamera çenesiyle birlikte yükselir.'],
  ['topac', 'Topaç', 'Spinning Top', 'Kroşe rakibi kendi etrafında döndürür, terler havada yay çizer.'],
  ['kor', 'Kor Patlaması', 'Ember Burst', 'Yumruk kıvılcım saçar; düştüğü yerde minder kor kor yanar.'],
  ['altin', 'Altın Yağmur', 'Gold Rain', 'Rakip düşerken salona altın şeritler yağar.'],
  ['ipler', 'İplere', 'To the Ropes', 'Rakip iplere savrulur, ipler onu geri fırlatır. Yalnızca iplerin yakınında.'],
  ['yildirim', 'Yıldırım', 'Thunderclap', 'Arkasına yıldırım düşer, şok halkası minderi süpürür.'],
  ['gong', 'Son Gong', 'Final Bell', 'Renkler söner, gong üç kez çalar, halkalar mindere yayılır.'],
  ['salter', 'Şalter', 'Blackout', 'Işıklar kesilir; tek bir ışıkta dizleri çözülür.'],
  ['donma', 'Donma Anı', 'Deep Freeze', 'Zaman donar, kamera havada asılı kalan rakibin çevresinde döner.'],
  ['uc_aci', 'Üç Açı', 'Triple Take', 'Son yumruk üç ayrı kameradan yeniden oynar.'],
  ['sessizlik', 'Sessizlik', 'The Hush', 'Ses kesilir, sen arkanı dönersin; rakip düşünce salon patlar.'],
];
// Colours of the effects, won by knockouts with that very finisher: MASTERY says how many. Looks only.
export const MASTERY = [10, 25, 50];
const BLUE = ['Mavi', 0x2A7BFF], PURPLE = ['Mor', 0x9A45FF], GREEN = ['Ye\u015fil', 0x2EE06A], RED = ['K\u0131rm\u0131z\u0131', 0xFF2B2B], PINK = ['Pembe', 0xFF3FA4], GOLD = ['Alt\u0131n', 0xFFB020];
const TINTS = {
  kor: [BLUE, GREEN, PURPLE], altin: [RED, BLUE, PURPLE], ipler: [BLUE, RED, GOLD], yildirim: [PURPLE, RED, GOLD], gong: [BLUE, RED, GOLD], salter: [RED, BLUE, GOLD], donma: [PURPLE, GREEN, GOLD],
  uc_aci: [BLUE, PURPLE, GOLD], sessizlik: [BLUE, PURPLE, GOLD], agac: [GREEN, RED, GOLD], asansor: [BLUE, PURPLE, GOLD], topac: [PINK, BLUE, GOLD],
};
export const tintsOf = (id) => TINTS[id].map(([name, color], i) => ({ name, color, at: MASTERY[i] }));
// free: true belongs to everyone; the others name the first pass season that gives them.
export const FINISHERS = LIST.map(([id, tr, en, desc]) => [id, tr, en, desc, SEASON_FINISHERS.indexOf(id) + 1]).map(([id, tr, en, desc, season]) => ({ id, tr, en, desc, free: !season, season: season || null, seconds: SCRIPT[id].len, play: (director, blow) => director.begin(id, blow) }));
export const finisherOf = (id) => FINISHERS.find((f) => f.id === id) || null;
export const autoFinisher = (kind) => (kind === 'up' ? 'asansor' : kind === 'side' ? 'topac' : 'agac');
// How the bodies of ordinary knockouts go down: by the blow.
export function fallStyle(blow, chance = R()) {
  if (blow.kind === 'body') return { kind: 'fold' };
  if (blow.kind === 'side') return { kind: 'spin', turn: (blow.turn || 1) * (2 + chance * 1.2) };
  if (blow.kind === 'straight' && blow.power > 1 && chance < 0.35) return { kind: 'tree' };
  return null;
}
// How far it is to the ropes the way the blow goes.
function toRopes(p, d) { const x = d.x ? (Math.sign(d.x) * 11.2 - p.x) / d.x : 99, z = d.z ? (Math.sign(d.z) * 6.7 - p.z) / d.z : 99; return x < z ? [x, Math.abs(d.x)] : [z, Math.abs(d.z)]; }

const quiet = window.matchMedia('(prefers-reduced-motion: reduce)');

const PLAIN = { agac: 0, asansor: 0, topac: 0, ipler: 0, uc_aci: 0, salter: 0, sessizlik: 1.4 }; // 0: when he lands, otherwise the second

// ---------- the director ----------
export class Director {
  constructor(ring) {
    this.ring = ring; this.camera = ring.camera; const s = ring.scene; this.motes = new Motes(s); this.paper = new Paper(s); this.rings = new Rings(s); this.bolt = new Bolt(s);
    this.lamps = new Lamps(ring, [this.motes.mesh, this.paper.mesh, this.rings.mesh, this.bolt.mesh]);
    this.pts = JOINTS.map(V); this.mid = V(); this.eye = V(); this.look = V(); this.to = V(); this.across = V(); this.start = V(); this.boltAt = V(); this.goal = V(); this.right = V(); this.up = V(); this.back = V(); this.shot = {}; this.on = false; this.lingers = false; this.t = 0; this.own = new THREE.Color(); this.hue = null;
    this.tap = () => { if (this.on && this.t > 0.5) this.skipped = true; };
  }
  // cast: { winner, rival, others: [{ f, move(x, z) }], layer, tape, hitAt, tints: { id: the place of the worn colour, 1 the first } }. blow: { dir, power, kind, turn }. wish: a finisher's id or null.
  play(cast, blow, wish) {
    const still = quiet.matches; let id = window.__finisher || wish; if (!SCRIPT[id]) id = null;
    this.cast = cast; if (id === 'ipler') { const [far, square] = toRopes(cast.rival.f.root.position, blow.dir); if (far > 2.7 || square < 0.5) id = null; this.flyUp = clamp(far * 1.17, 0.9, 2.8); } if (id === 'uc_aci' && (!cast.tape || still)) id = null;
    finisherOf(id || autoFinisher(blow.kind)).play(this, blow);
  }
  begin(id, blow) {
    const S = this.script = SCRIPT[id], { winner, rival } = this.cast, C = this.shot; this.id = id; this.t = 0; this.on = true; this.skipped = false; this.done = false; this.land = -1; this.rope = -1; this.trauma = 0; this.still = quiet.matches; this.weak = !filmOn();
    this.gone = 0; this.cues = new Set(); this.cut = true; this.take = -2; this.beat = 0; this.sweat = 0; this.moteSlow = 0; this.dustLight = 1; this.party = 0; this.glow = 0.55; this.played = false; this.tape = this.cast.tape; this.hitAt = this.cast.hitAt; this.lingers = false;
    const t = this.cast.tints && this.cast.tints[id], tint = t ? tintsOf(id)[t - 1] : null; this.hue = tint ? this.own.setHex(tint.color) : null; this.hueCss = tint ? '#' + tint.color.toString(16).padStart(6, '0') : '#E1252B';
    this.motes.hue = this.hue; this.motes.tint.setRGB(1, 1, 1); if (tint) this.motes.tint.copy(this.hue).lerp(c1.setRGB(1, 1, 1), 0.35).multiplyScalar(1.6); this.paper.paint(this.hue); this.rings.paint(this.hue); this.bolt.paint(this.hue);
    this.motes.max = this.weak ? 60 : MANY; this.motes.clear(); this.paper.clear(); this.rings.clear();
    Object.assign(C, { yaw: 0, el: 0.1, near: 2.6, fill: 0.62, roll: 0, low: 0, lag: 7, upper: 0, dist: 3 });
    this.to.copy(blow.dir).setY(0).normalize(); this.turn = blow.turn || 1; this.start.copy(rival.f.root.position); this.track(); fadeFrom.value = 0;
    this.s = 1; this.pickSide(S); this.across.set(Math.sin(this.side(0)), 0, Math.cos(this.side(0)));
    const [power, lift, style] = S.fall, push = this.to.clone().multiplyScalar(2.6 * power); push.lift = lift;
    const st = style ? { ...style } : {}; if (st.turn) st.turn *= this.turn; if (id === 'ipler') st.fly = this.flyUp; if (S.face) st.to = this.faceSide();
    rival.f.ko(push, st); this.fall = rival.f.motion.fall;
    this.clearStage(S); this.open();
    if (S.face) { const y = Math.atan2(-this.to.x, -this.to.z) - this.s * 0.5; this.wait = y; }
    window.addEventListener('pointerdown', this.tap, true);
  }
  // The camera's way round the rival: `off` as in the scripts.
  side(off) { return Math.atan2(this.to.x, this.to.z) + this.s * (PI / 2 + off); }
  pickSide(S) {
    let best = 1, low = 1e9; const c = t1.copy(this.start).addScaledVector(this.to, 0.7);
    for (const s of [1, -1]) { this.s = s; let bad = 0; for (let i = 0; i < 4; i++) { const y = this.side(mix(S.swing[0], S.swing[1], i / 3)), x = c.x + Math.sin(y) * 3.4, z = c.z + Math.cos(y) * 3.4; if (i === 0 && S.against && s !== this.turn) bad += 2.5; bad += Math.max(0, Math.abs(x) - 10.4) * 3 + Math.max(0, Math.abs(z) - 6) * 3 + Math.max(0, Math.cos(y)) * 1.3; } if (bad < low) { low = bad; best = s; } }
    this.s = best;
  }
  faceSide() { return V().copy(this.across).multiplyScalar(0.75).add(this.to).normalize(); }
  // The referee and anyone still standing wait where they never cross the picture.
  clearStage(S) {
    const list = this.cast.others, c = V().copy(this.start).addScaledVector(this.to, 0.8), used = [];
    for (const o of list) {
      let bx = 0, bz = 0, top = -1e9;
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * TAU, r = i % 2 ? 3.7 : 4.6, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; if (Math.abs(x) > 10.6 || Math.abs(z) > 6.1) continue;
        let free = 9; for (let k = 0; k < 4; k++) { const y = S.face ? Math.atan2(-this.to.x, -this.to.z) : this.side(mix(S.swing[0], S.swing[1], k / 3)), g = Math.sin(a - y) * r, front = Math.cos(a - y) * r; free = Math.min(free, front > -1 ? Math.abs(g) * 0.55 : Math.abs(g)); }
        free = Math.min(free, 3); free -= Math.abs(x - this.cast.winner.f.root.position.x) + Math.abs(z - this.cast.winner.f.root.position.z) < 1.8 ? 3 : 0; for (const u of used) if (Math.hypot(u[0] - x, u[1] - z) < 1.1) free -= 3; if (S.swing[0] * S.swing[1] < -0.5) free += r * 0.1;
        if (free > top) { top = free; bx = x; bz = z; }
      }
      used.push([bx, bz]); o.move(bx, bz); o.f.face(Math.atan2(c.x - bx, c.z - bz), true);
    }
  }
  // ---------- cues ----------
  cue(at) { if (this.t < at || this.cues.has(at)) return false; this.cues.add(at); return true; }
  once(name) { return this.cue0(name); }
  cue0(name) { if (this.cues.has(name)) return false; this.cues.add(name); return true; }
  each(n, make) { const m = this.weak ? n >> 1 : n; for (let i = 0; i < m; i++) make(i); }
  head(out) { return out.copy(this.pts[2]).setY(this.pts[2].y + 0.06); }
  shakeBy(k) { if (!this.still) this.trauma = Math.max(this.trauma, k); }
  sparks(at, n, speed) { this.each(n, () => { const a = R() * TAU, k = speed * (0.35 + R() * R() * 1.1), w = 0.75 * R(); this.motes.add(SPARK, at.x, at.y, at.z, this.to.x * k + Math.cos(a) * w * k, (R() - 0.18) * k * 0.95, this.to.z * k + Math.sin(a) * w * k, 0.35 + R() * 0.5, 0.014 + R() * 0.022); }); }
  dust(x, z, n, speed) { this.each(n, () => { const a = R() * TAU, k = speed * (0.4 + R() * 0.7); this.motes.add(DUST, x + Math.cos(a) * 0.3, 0.07, z + Math.sin(a) * 0.3, Math.cos(a) * k, 0.15 + R() * 0.5, Math.sin(a) * k, 0.6 + R() * 0.7, 0.24 + R() * 0.3); }); }
  // Borrows a lamp in the script's colour, or in the one the player won.
  light(o, r, g, b) { this.lamps.lend(o); if (this.hue) o.color.copy(this.hue).lerp(c1.setRGB(1, 1, 1), 0.15); else o.color.setRGB(r, g, b); }
  // Finishers that show little light of their own get a ring and embers in the won colour where he lands.
  dyed() {
    const plain = PLAIN[this.id]; if (!this.hue || plain == null || (plain ? this.t < plain : !after(this, 0)) || !this.once('dyed')) return;
    this.rings.add(0, this.mid.x, this.mid.z, 3, 1.1, 2.6, 2.6, 2.6); this.rings.add(2, this.mid.x, this.mid.z, 1.9, 1.3, 0.9, 0.9, 0.9);
    this.each(44, () => { const a = R() * TAU, r = 0.4 + R() * 1.3; this.motes.add(EMBER, this.mid.x + Math.cos(a) * r, 0.06, this.mid.z + Math.sin(a) * r, Math.cos(a) * 0.6, 0.6 + R() * 1.6, Math.sin(a) * 0.6, 0.8 + R() * 0.7, 0.02 + R() * 0.03); });
    if (plain) { const w = this.cast.winner.f.root.position; this.each(40, () => { const a = R() * TAU; this.motes.add(EMBER, w.x + Math.cos(a) * 0.7, 0.4 + R() * 1.4, w.z + Math.sin(a) * 0.7, Math.cos(a) * 0.5, 0.5 + R() * 1.3, Math.sin(a) * 0.5, 0.9 + R() * 0.6, 0.012 + R() * 0.02); }); }
  }
  mood(r, g, b, sat) { if (this.hue) { const k = Math.max(r, g, b) - Math.min(r, g, b), H = this.hue, a = (H.r + H.g + H.b) / 3; sat = Math.max(sat, 0.5); r = 1 + (H.r - a) * k; g = 1 + (H.g - a) * k; b = 1 + (H.b - a) * k; } const m = this.ring.look.mood; m[0] = r; m[1] = g; m[2] = b; m[3] = sat; if (this.weak) { const s = Math.round(sat * 20) / 20; if (s !== this.sat) { this.sat = s; picture.style.filter = s < 1 ? `saturate(${s})` : ''; } } }
  glaze(r, g, b) { if (this.hue) { const k = Math.max(r, g, b); r = this.hue.r * k; g = this.hue.g * k; b = this.hue.b * k; } for (const m of this.cast.rival.f.mats) m.emissive.setRGB(r, g, b); }
  // ---------- the frame around the picture ----------
  open() {
    if (!this.cine) {
      const el = this.cine = document.createElement('div'); el.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4';
      const bar = 'position:absolute;left:0;right:0;height:10%;background:#050506;transition:transform .2s cubic-bezier(.2,.8,.2,1);';
      el.innerHTML = `<i style="${bar}top:0;transform:translateY(-100%)"></i><i style="${bar}bottom:0;transform:translateY(100%)"></i><b style="position:absolute;inset:0;background:#fff;opacity:0"></b>
        <div style="position:absolute;left:5%;bottom:12.5%;opacity:0;transform:translateX(-18px);transition:opacity .16s,transform .22s cubic-bezier(.2,.9,.2,1);font-family:'Barlow Condensed',sans-serif;font-style:italic;text-transform:uppercase;text-shadow:0 2px 10px rgba(0,0,0,.75)">
        <span style="display:block;font-weight:700;font-size:17px;letter-spacing:1.5px;color:#F4F4F6;line-height:18px"></span><span style="display:block;font-weight:800;font-size:46px;line-height:42px;color:#E1252B"></span></div>`;
      [this.top, this.bottom, this.white, this.plate] = el.children; [this.name, this.word] = this.plate.children; this.plate.lang = 'tr';
    }
    (this.cast.layer || document.body).appendChild(this.cine); const f = finisherOf(this.id); this.name.textContent = f.tr; this.word.textContent = this.cast.word || 'NAKAVT'; this.word.style.color = this.hueCss; this.white.style.opacity = 0; this.bars = -1; this.sat = 1;
    this.plate.style.opacity = 0; this.plate.style.transform = 'translateX(-18px)';
  }
  flash(k, sec) { if (this.still || this.flashed) return; this.flashed = sec; this.flashT = 0; this.flashK = k; }
  frame() {
    const open = this.t > 0.02 ? 1 : 0; if (open !== this.bars) { this.bars = open; this.top.style.transform = open ? 'none' : 'translateY(-100%)'; this.bottom.style.transform = open ? 'none' : 'translateY(100%)'; }
    if (this.flashed) { this.flashT += this.rdt; const k = this.flashK * Math.max(0, 1 - this.flashT / this.flashed); this.white.style.opacity = k; if (k <= 0) this.flashed = 0; }
    if ((this.land >= 0 && this.t > this.land + 0.05 || this.t > this.script.len - 0.7) && this.once('plate')) { this.plate.style.opacity = 1; this.plate.style.transform = 'none'; }
  }
  // ---------- every frame ----------
  // First the clock: how far the bodies move in this frame.
  tick(rdt) { this.rdt = rdt; this.t += rdt; const g = rdt * this.script.pace(this.t, this); return this.gdt = Math.max(0, g); }
  // The winner walks back a little and leaves the picture to the fallen: metres in this frame.
  retreat(dt) { if (this.script.face || this.t < 0.25 || dt <= 0) return 0; const go = Math.min(1.5 - (this.gone || 0), 1.5 * dt * smooth(this.t, 0.25, 0.7)); if (go <= 0) return 0; this.gone += go; return go; }
  track() { const b = this.cast.rival.f.bones; for (let i = 0; i < 15; i++) this.pts[i].setFromMatrixPosition(b[JOINTS[i]].matrixWorld); this.mid.copy(this.pts[0]).lerp(this.pts[1], 0.5); }
  // Then, with the bodies in place, the script, the effects and the camera.
  after(excite) {
    const S = this.script, f = this.fall, t = this.t; this.track();
    if (f.hit > 0) { const v = f.hit; f.hit = 0; if (this.land < 0) { this.land = t; if (S !== SCRIPT.agac && S !== SCRIPT.yildirim) { sfx.body(clamp(v / 4, 0.5, 1)); this.shakeBy(clamp(v * 0.06, 0.12, 0.28)); this.dust(this.mid.x, this.mid.z, 14, 1.3); } } else if (v > 1.4 && t > this.land + 0.12 && this.once('second')) sfx.body(0.45); }
    if (this.cast.hold) this.cast.hold();
    if (S.play) S.play(this, t); this.dyed();
    const L = this.ring.look; L.glow = this.glow; this.lamps.hall(); if (this.party) this.ring.hall.party.value = Math.max(excite, this.party);
    const r = f.rope, G = this.ring.ropeGive.value; if (r.on > 0) { this.ring.ropeAt.value.set(r.x, r.y || 0.95, r.z); G.set(r.nx * r.on, r.nz * r.on); this.ropeT = 0; } else if (G.lengthSq() > 1e-6) { this.ropeT += this.gdt; const k = Math.exp(-5 * this.ropeT) * Math.cos(this.ropeT * 34); G.set(this.ropeN0(r.nx) * 0.2 * k, this.ropeN0(r.nz) * 0.2 * k); if (this.ropeT > 1) G.set(0, 0); }
    this.fly(this.rdt, this.gdt); this.film(); this.frame();
    if (t >= S.len || this.skipped) this.done = true;
  }
  ropeN0(v) { return v || 0; }
  fly(rdt, gdt) { const slow = this.moteSlow ? this.moteSlow * rdt : Math.max(gdt, rdt * 0.4); this.motes.update(this.motes.hang ? rdt : slow, this.dustLight); this.rings.update(rdt); this.paper.update(rdt, this.camera.position); }
  // After the cut to the winner whatever still falls may finish falling.
  rest(rdt) { if (this.motes.n || this.rings.n || this.paper.n) { this.motes.update(rdt); this.rings.update(rdt); this.paper.update(rdt, this.camera.position); } }
  // ---------- the camera ----------
  film() {
    const cam = this.camera, S = this.script, C = this.shot, rdt = this.rdt; let fov = 50;
    if (S.face) { fov = this.portrait(); } else if (S.still || this.still) { if (this.cut) { S.cam(this, this.still ? S.len * 0.5 : 0); this.wide(); } this.cut = false; }
    else { S.cam(this, this.t); this.fit(this.cut ? 1 : 1 - Math.exp(-C.lag * rdt)); this.cut = false; }
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.position.copy(this.eye); this.trauma = Math.max(0, this.trauma - rdt * 0.9);
    if (this.trauma > 0) { const s = this.trauma * this.trauma * 0.55, t = this.t; cam.position.x += Math.sin(t * 71) * s; cam.position.y = Math.max(0.16, cam.position.y + Math.sin(t * 83 + 1) * s); cam.position.z += Math.sin(t * 64 + 2) * s; }
    cam.up.copy(UP); if (Math.abs(this.look.y - this.eye.y) > 3 * Math.hypot(this.look.x - this.eye.x, this.look.z - this.eye.z)) cam.up.set(-Math.sin(C.yaw), 0, -Math.cos(C.yaw));
    cam.lookAt(this.look); cam.up.copy(UP); if (C.roll && !this.still) cam.rotateZ(C.roll);
    const L = this.ring.look, d = this.eye.distanceTo(this.look); if (S.face) { L.near = this.focal + 0.15; L.far = this.focal + 1.9; L.soft = 0.95; } else { L.near = d + 1.6; L.far = d + 9; L.soft = 0.85; }
  }
  // Puts the rival's fifteen points into the picture: as near as `near` allows and as large as `fill` asks for.
  fit(k) {
    const C = this.shot, tan = Math.tan(25 * PI / 180), wide = Math.min(1.9, this.camera.aspect); let el = C.el; if (C.low) el = Math.atan2(C.low - this.look.y, C.dist);
    const Z = this.back.set(Math.sin(C.yaw) * Math.cos(el), Math.sin(el), Math.cos(C.yaw) * Math.cos(el)), X = this.right.crossVectors(UP, Z).normalize(), Y = this.up.crossVectors(Z, X);
    let u0 = 1e9, u1 = -1e9, r0 = 1e9, r1 = -1e9, z1 = -1e9, z0 = 1e9;
    for (let i = 0; i < 15; i++) { if (C.upper && i > 8) continue; const p = this.pts[i], pad = i === 2 ? 0.17 : 0.1, u = p.dot(Y), r = p.dot(X), z = p.dot(Z); u0 = Math.min(u0, u - pad); u1 = Math.max(u1, u + pad); r0 = Math.min(r0, r - pad); r1 = Math.max(r1, r + pad); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const zm = (z0 + z1) / 2, far = clamp(Math.max((u1 - u0) / 2 / (C.fill * tan), (r1 - r0) / 2 / (0.6 * tan * wide)) + (z1 - z0) * 0.3, C.near, 5.4);
    this.goal.set(0, 0, 0).addScaledVector(X, (r0 + r1) / 2).addScaledVector(Y, (u0 + u1) / 2).addScaledVector(Z, zm);
    this.look.lerp(this.goal, k); C.dist = mix(C.dist, far, k); this.eye.copy(this.look).addScaledVector(this.back, C.dist); this.inside();
  }
  // Inside the ropes, above the canvas and never in the winner.
  inside() {
    const C = this.shot, E = this.eye, w = this.cast.winner.f.root.position; for (let i = 0; i < 3; i++) { const over = Math.max(Math.abs(E.x) - 10.7, Math.abs(E.z) - 6.25); if (over > 0) { E.x = clamp(E.x, -10.7, 10.7); E.z = clamp(E.z, -6.25, 6.25); } const x = E.x - w.x, z = E.z - w.z, d = Math.hypot(x, z) || 1; if (d < 1.05 && E.y < 2.3) { E.x += x / d * (1.05 - d); E.z += z / d * (1.05 - d); } }
    E.y = Math.max(C.low ? Math.max(0.22, Math.min(C.low, E.y + 9)) : 0.3, C.low ? C.low : E.y);
  }
  // One place that shows him standing and lying: for the fixed camera.
  wide() { const C = this.shot; this.look.copy(this.start).addScaledVector(this.to, 0.72).setY(0.82); C.dist = 3.05; this.back.set(Math.sin(C.yaw), 0.1, Math.cos(C.yaw)); this.eye.copy(this.look).addScaledVector(this.back, C.dist); this.inside(); }
  // The winner's face, close; the rival behind the shoulder.
  portrait() {
    const w = this.cast.winner.f, t = this.t, k = smooth(t, 1.45, 3), S = this.across; if (this.once('turn')) { w.setBase('Mx_Idle', 1, 0.3); w.face(this.wait); }
    t1.setFromMatrixPosition(w.bones['DEF-head'].matrixWorld); if (this.cut) { this.goal.copy(t1); this.cut = false; } else this.goal.lerp(t1, 1 - Math.exp(-8 * this.rdt));
    const h = this.goal, d = this.still ? 1.35 : mix(1.5, 1.3, smooth(t, 0, 1.4)) + 0.75 * k; this.eye.copy(h).addScaledVector(this.to, -d).addScaledVector(S, 0.72 + 0.1 * k); this.eye.y = h.y + 0.02 + (this.still ? 0 : 0.22 * k); this.inside();
    this.look.copy(h).addScaledVector(S, 0.16).addScaledVector(this.to, 0.4); this.look.y = h.y - 0.17 - 0.3 * k; this.focal = this.eye.distanceTo(h); return 48;
  }
  // ---------- the end ----------
  end() {
    if (!this.on) return; this.on = false; window.removeEventListener('pointerdown', this.tap, true); muffle(0, 0.15); this.ring.hall.lit.value = 0; this.lamps.reset(); fadeFrom.value = 3; this.bolt.glow(0); this.mood(1, 1, 1, 1); picture.style.filter = ''; const L = this.ring.look; L.glow = 0.55; L.soft = 0.72; this.ring.ropeGive.value.set(0, 0); this.glaze(0, 0, 0);
    this.camera.fov = 50; this.camera.updateProjectionMatrix(); this.motes.hang = false; this.motes.clear(); this.rings.clear(); if (!this.lingers) this.paper.clear(); this.flashed = 0; this.cine.remove(); sfx.crowd(1);
    if (this.fall) this.fall.rope.on = 0; this.cast = null; this.tape = null; this.fall = null;
  }
  // The ring is left: nothing of the show may stay in it.
  stop() { this.end(); this.lingers = false; this.motes.clear(); this.rings.clear(); this.paper.clear(); }
}
