// Everything around the fight that makes the ring a place: the worn canvas, the hall with its windows on the city, the
// lamps and their light in the smoke, the light boards, dust, sweat on the floor and a crowd that claps.
import * as THREE from 'three';

const TAU = Math.PI * 2;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
// Smooth value noise.
function noise(seed) {
  const r = rng(seed), g = new Float32Array(4096).map(() => r()), at = (x, y) => g[((x & 63) << 6) | (y & 63)];
  return (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v; };
}

// ---------- the canvas ----------
export const HALF_W = 11.67, HALF_D = 7.17;
const FEET = 10;
// One picture for the whole floor. Red: dirt, green: worn shiny, blue: height.
function wearPicture() {
  const W = 1024, H = 640, [c, g] = canvas(W, H), r = rng(41), mx = W / (2 * HALF_W);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  // Boot marks: short dark arcs, most of them where the fights happen.
  g.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const a = r() * TAU, d = Math.pow(r(), 0.7), x = W / 2 + Math.cos(a) * d * W * 0.42, y = H / 2 + Math.sin(a) * d * H * 0.42, t = r() * TAU, n = (0.08 + r() * 0.42) * mx;
    g.strokeStyle = `rgba(0,0,0,${0.03 + r() * 0.13})`; g.lineWidth = (0.012 + r() * 0.045) * mx;
    g.beginPath(); g.arc(x, y, n, t, t + 0.3 + r() * 0.9); g.stroke();
  }
  for (let i = 0; i < 46; i++) { const x = r() * W, y = r() * H, q = (0.15 + r() * 0.8) * mx, k = g.createRadialGradient(x, y, 0, x, y, q); k.addColorStop(0, `rgba(0,0,0,${0.05 + r() * 0.13})`); k.addColorStop(0.75, `rgba(0,0,0,${0.03 + r() * 0.05})`); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(x - q, y - q, q * 2, q * 2); }
  const p = g.getImageData(0, 0, W, H), D = p.data, n1 = noise(5), n2 = noise(9), n3 = noise(23);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, X = x / mx, Y = y / mx, ex = Math.min(X, 2 * HALF_W - X), ey = Math.min(Y, 2 * HALF_D - Y), edge = Math.min(1, Math.min(ex, ey) / 0.5);
    const cloud = n1(X * 0.5, Y * 0.5) * 0.6 + n1(X * 1.3 + 9, Y * 1.3) * 0.4;
    // Folds run from the posts to the middle, where the cloth is tied.
    const cx = X < HALF_W ? X : 2 * HALF_W - X, cy = Y < HALF_D ? Y : 2 * HALF_D - Y, ang = Math.atan2(cy + 0.4, cx + 0.4), far = Math.hypot(cx, cy);
    const ridge = 1 - Math.abs(2 * n2(ang * 9 + n3(X * 0.35, Y * 0.35) * 1.6, far * 0.22) - 1), fold = Math.pow(ridge, 5) * Math.max(0, 1 - far / 8.5);
    const wave = n3(X * 0.75 + 3, Y * 0.75) * 0.55 + n2(X * 1.9, Y * 1.9 + 7) * 0.18;
    D[i] = D[i] * (0.8 + 0.2 * Math.min(1, cloud * 1.5)); // dirt
    D[i + 1] = 255 * Math.min(1, Math.pow(Math.max(0, cloud - 0.42) * 2.1, 1.5) + (255 - D[i]) / 700); // shine
    D[i + 2] = 255 * edge * Math.min(1, wave * 0.75 + fold * 0.62); // height
  }
  g.putImageData(p, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}
export class Canvas {
  constructor(print, fabric, weave) {
    const wear = wearPicture(), u = this.u = { wear: { value: wear }, weave: { value: weave }, fabric: { value: fabric }, feet: { value: Array.from({ length: FEET }, () => new THREE.Vector3(0, 0, 0)) }, wet: { value: 0 } };
    const geo = new THREE.PlaneGeometry(2 * HALF_W, 2 * HALF_D, 150, 92); geo.rotateX(-Math.PI / 2);
    const P = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, 0.5 - P.getX(i) / (2 * HALF_W), 0.5 + P.getZ(i) / (2 * HALF_D));
    const m = this.mat = new THREE.MeshStandardMaterial({ map: print, color: 0x7C7C88, roughness: 0.9, metalness: 0, envMapIntensity: 0.75 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      const head = `uniform sampler2D wear;varying vec2 vFloor;const vec2 HALF = vec2(${HALF_W}, ${HALF_D});\n`;
      sh.vertexShader = head + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vFloor = position.xz; transformed.y += texture2D(wear, vFloor / (2.0 * HALF) + 0.5).b * 0.022;`);
      sh.fragmentShader = head + `uniform sampler2D weave;uniform sampler2D fabric;uniform vec3 feet[${FEET}];uniform float wet;\n` + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 at = vFloor / (2.0 * HALF) + 0.5; vec3 worn = texture2D(wear, at).rgb;
          diffuseColor.rgb *= worn.r * (0.55 + 1.0 * texture2D(fabric, vFloor * 1.7).g);
          // Feet press the padding down: dark right under them, a dip around them.
          float under = 1.0; vec2 dip = vec2(0.0);
          for (int i = 0; i < ${FEET}; i++) { vec2 d = vFloor - feet[i].xy; float q = dot(d, d); under *= 1.0 - 0.62 * feet[i].z * exp(-q * 42.0); dip += d * feet[i].z * exp(-q * 16.0) * 1.9; }
          diffuseColor.rgb *= under;`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * mix(1.0, 0.44, clamp(worn.g + wet * 0.3, 0.0, 1.0)) * (0.86 + 0.28 * texture2D(fabric, vFloor * 1.7).g);`)
        .replace('#include <normal_fragment_maps>', `vec2 e = vec2(1.0 / 1024.0, 1.0 / 640.0);
          float hx = texture2D(wear, at + vec2(e.x, 0.0)).b - texture2D(wear, at - vec2(e.x, 0.0)).b, hz = texture2D(wear, at + vec2(0.0, e.y)).b - texture2D(wear, at - vec2(0.0, e.y)).b;
          vec2 grain = (texture2D(weave, vFloor * 1.7).xy - 0.5) * 0.85 + (texture2D(weave, vFloor.yx * 0.43).xy - 0.5) * 0.25;
          vec3 up = normalize(vec3(-hx * 3.4 - dip.x + grain.x, 1.0, -hz * 3.4 - dip.y + grain.y));
          normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);`);
    };
    this.mesh = new THREE.Mesh(geo, m); this.mesh.receiveShadow = true;
    // Sweat that landed: flat shiny drops, the oldest dries first.
    const drop = new THREE.CircleGeometry(1, 9); drop.rotateX(-Math.PI / 2);
    this.drops = new THREE.InstancedMesh(drop, new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 90);
    this.drops.count = 0; this.drops.frustumCulled = false; this.next = 0; this.m4 = new THREE.Matrix4(); this.v = new THREE.Vector3();
  }
  drip(x, z, size) {
    if (Math.abs(x) > HALF_W - 0.4 || Math.abs(z) > HALF_D - 0.4) return;
    const i = this.next++ % 90, a = Math.random() * TAU; this.m4.makeRotationY(a).scale(this.v.set(size * (1 + Math.random() * 0.8), 1, size)).setPosition(x, 0.026, z);
    this.drops.setMatrixAt(i, this.m4); this.drops.count = Math.max(this.drops.count, i + 1); this.drops.instanceMatrix.needsUpdate = true;
  }
  dry() { this.drops.count = 0; this.next = 0; }
  // list of [x, height, z]: a foot in the air presses less.
  press(list, n) { const F = this.u.feet.value; for (let i = 0; i < FEET; i++) if (i < n) { const f = list[i]; F[i].set(f.x, f.z, Math.max(0, 1 - Math.max(0, f.y - 0.1) * 6)); } else F[i].z = 0; }
}

// ---------- the hall ----------
// What stands against the night sky in each city's windows.
const LANDMARK = [
  (g, x, b) => { g.beginPath(); g.arc(x, b - 34, 40, Math.PI, 0); g.rect(x - 62, b - 36, 124, 40); g.fill(); g.beginPath(); g.arc(x - 50, b - 34, 20, Math.PI, 0); g.arc(x + 50, b - 34, 20, Math.PI, 0); g.fill(); for (const d of [-82, -64, 64, 82]) { g.fillRect(x + d - 3, b - 118, 6, 120); g.beginPath(); g.moveTo(x + d - 4, b - 116); g.lineTo(x + d, b - 142); g.lineTo(x + d + 4, b - 116); g.fill(); g.fillRect(x + d - 5, b - 88, 10, 4); } },
  (g, x, b) => { g.fillRect(x - 4, b - 130, 8, 132); g.beginPath(); g.arc(x, b - 112, 15, 0, 7); g.fill(); g.fillRect(x - 1.5, b - 172, 3, 50); g.fillRect(x + 50, b - 34, 90, 36); for (let i = 0; i < 6; i++) g.fillRect(x + 52 + i * 16, b - 60, 6, 30); g.fillRect(x + 48, b - 68, 94, 9); },
  (g, x, b) => { g.beginPath(); g.moveTo(x - 150, b); g.quadraticCurveTo(x - 40, b - 60, x, b - 112); g.quadraticCurveTo(x + 40, b - 60, x + 150, b); g.fill(); g.fillRect(x - 3, b - 140, 6, 32); g.fillRect(x - 17, b - 132, 34, 5); g.beginPath(); g.arc(x, b - 143, 4, 0, 7); g.fill(); g.beginPath(); g.ellipse(x + 190, b, 60, 80, 0, Math.PI, 0); g.fill(); },
  (g, x, b) => { g.beginPath(); g.moveTo(x - 130, b); g.lineTo(x - 30, b - 52); g.lineTo(x + 40, b - 52); g.lineTo(x + 140, b); g.fill(); g.fillRect(x - 22, b - 86, 50, 40); g.fillRect(x - 22, b - 130, 17, 80); g.beginPath(); g.moveTo(x - 24, b - 128); g.lineTo(x - 13, b - 158); g.lineTo(x - 3, b - 128); g.fill(); g.beginPath(); g.arc(x + 12, b - 86, 15, Math.PI, 0); g.fill(); for (let i = 0; i < 7; i++) g.fillRect(x + 150 + i * 14, b - 60 - (i % 3) * 14, 2, 62); },
  (g, x, b) => { for (const [d, w, h] of [[-90, 34, 92], [-46, 28, 128], [-10, 40, 104], [40, 26, 150], [76, 38, 88]]) g.fillRect(x + d, b - h, w, h + 2); g.fillRect(x + 51, b - 176, 3, 30); g.beginPath(); g.moveTo(x - 34, b - 128); g.lineTo(x - 32, b - 152); g.lineTo(x - 18, b - 128); g.fill(); },
];
function hallPicture(c, g, city) {
  const W = c.width, H = c.height, r = rng(77 + city), m = H / 15, y0 = (metres) => H - (metres + 1) * m; // the wall runs from 1 m under the floor to 14 m
  let k = g.createLinearGradient(0, H, 0, 0); k.addColorStop(0, '#2A0F14'); k.addColorStop(0.36, '#241620'); k.addColorStop(0.66, '#15131D'); k.addColorStop(1, '#09090D'); g.fillStyle = k; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.02)'; for (let i = 0; i < 24; i++) g.fillRect(i * W / 24, 0, 2, H);
  const n = 4, w = W / n, top = y0(10.4), base = y0(5.0), pane = w * 0.74;
  for (let i = 0; i < n; i++) {
    const x = i * w + (w - pane) / 2;
    g.save(); g.beginPath(); g.moveTo(x, base); g.lineTo(x, top + 30); g.quadraticCurveTo(x + pane / 2, top - 34, x + pane, top + 30); g.lineTo(x + pane, base); g.closePath(); g.clip();
    k = g.createLinearGradient(0, top - 30, 0, base); k.addColorStop(0, '#0B1330'); k.addColorStop(0.5, '#1B2A5C'); k.addColorStop(0.8, '#51406E'); k.addColorStop(1, '#B0603F'); g.fillStyle = k; g.fillRect(x, top - 40, pane, base - top + 40);
    for (let s = 0; s < 34; s++) { g.fillStyle = `rgba(230,238,255,${0.25 + r() * 0.7})`; const q = 0.8 + r() * 1.3; g.fillRect(x + r() * pane, top - 20 + r() * (base - top) * 0.55, q, q); }
    if (i === 1) { k = g.createRadialGradient(x + pane * 0.72, top + 40, 4, x + pane * 0.72, top + 40, 70); k.addColorStop(0, '#FFF6DE'); k.addColorStop(0.2, '#FFEFC8'); k.addColorStop(0.24, 'rgba(255,230,190,.35)'); k.addColorStop(1, 'rgba(255,230,190,0)'); g.fillStyle = k; g.fillRect(x, top - 40, pane, 200); }
    for (let s = 0; s < 3; s++) { g.fillStyle = `rgba(150,130,180,${0.08 + r() * 0.08})`; g.beginPath(); g.ellipse(x + r() * pane, top + 30 + r() * 80, 60 + r() * 80, 7 + r() * 9, 0, 0, 7); g.fill(); }
    // far houses, then the city's own outline
    g.fillStyle = '#2A2140'; for (let q = x; q < x + pane;) { const a = 14 + r() * 26; g.fillRect(q, base - 20 - r() * 34, a, 60); q += a; }
    g.fillStyle = '#120F1E'; LANDMARK[city % LANDMARK.length](g, x + pane * (i % 2 ? 0.36 : 0.6), base - 6);
    for (let q = x; q < x + pane;) { const a = 16 + r() * 30, h = 10 + r() * 28; g.fillStyle = '#0D0B16'; g.fillRect(q, base - h, a, h); g.fillStyle = 'rgba(255,196,110,.85)'; for (let s = 0; s < 4; s++) if (r() < 0.5) g.fillRect(q + 3 + r() * (a - 6), base - h + 3 + r() * (h - 6), 2.4, 2.4); q += a; }
    g.restore();
    g.strokeStyle = '#0A090E'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, base); g.lineTo(x, top + 30); g.quadraticCurveTo(x + pane / 2, top - 34, x + pane, top + 30); g.lineTo(x + pane, base); g.closePath(); g.stroke();
    g.lineWidth = 3; for (let s = 1; s < 5; s++) { g.beginPath(); g.moveTo(x + pane * s / 5, base); g.lineTo(x + pane * s / 5, top - 10); g.stroke(); } for (const s of [0.34, 0.68]) { g.beginPath(); g.moveTo(x, base + (top - base) * s); g.lineTo(x + pane, base + (top - base) * s); g.stroke(); }
    // a banner between the windows
    const bx = (i + 1) * w - w * 0.045; g.fillStyle = '#6E1116'; g.fillRect(bx, y0(10.2), w * 0.09, y0(4.6) - y0(10.2)); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(bx + w * 0.02, y0(8.2), w * 0.05, 5); g.fillRect(bx + w * 0.02, y0(7.7), w * 0.05, 5);
  }
  // roof beams
  g.strokeStyle = '#1C1A24'; g.lineWidth = 6; for (const y of [y0(11.6), y0(12.8)]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.lineWidth = 3; for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, y0(11.6)); g.lineTo(x + 16, y0(12.8)); g.lineTo(x + 32, y0(11.6)); g.stroke(); }
}

const LAMPS = [[-12.5, 0xBFD0FF], [-7.5, 0xFF5A50], [-2.5, 0xFFE6C4], [2.5, 0xFFE6C4], [7.5, 0xFF5A50], [12.5, 0xBFD0FF]];
const BOARD_Z = 8.75, BOARD_X = 13.05;
export class Hall {
  constructor(scene, metal) {
    this.scene = scene; this.city = -1;
    const [c, g] = canvas(2048, 512); this.c = c; this.g = g;
    this.sky = new THREE.CanvasTexture(c); this.sky.colorSpace = THREE.SRGBColorSpace; this.sky.wrapS = THREE.RepeatWrapping; this.sky.repeat.x = 3; this.sky.offset.x = 0.12;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(27, 27, 15, 60, 1, true), new THREE.MeshBasicMaterial({ map: this.sky, color: new THREE.Color(1.5, 1.5, 1.5), side: THREE.BackSide, fog: false })); wall.position.y = 6.5; scene.add(wall);
    this.time = { value: 0 }; this.party = { value: 0.2 };
    this.truss(metal); this.beams(); this.boards(); this.air(); this.phones();
  }
  setCity(city) { if (city === this.city) return; this.city = city; hallPicture(this.c, this.g, city); this.sky.needsUpdate = true; }
  // A lattice girder over the far stands with a row of lamps, each a housing and a lit lens.
  truss(metal) {
    const steel = new THREE.MeshStandardMaterial({ color: 0x6E717C, roughness: 0.4, metalness: 0.85, map: metal }), dark = new THREE.MeshStandardMaterial({ color: 0x16161B, roughness: 0.55, metalness: 0.4 });
    const bars = [], bar = (ax, ay, az, bx, by, bz, r) => bars.push([ax, ay, az, bx, by, bz, r]);
    const Y = 6.1, Z = 14.2, W = 16, s = 0.22;
    for (const [dy, dz] of [[s, s], [s, -s], [-s, s], [-s, -s]]) bar(-W, Y + dy, Z + dz, W, Y + dy, Z + dz, 0.035);
    for (let i = 0; i < 40; i++) { const x = -W + i * 0.8, q = i % 2 ? s : -s; bar(x, Y - q, Z - s, x + 0.8, Y + q, Z - s, 0.016); bar(x, Y - q, Z + s, x + 0.8, Y + q, Z + s, 0.016); bar(x, Y - s, Z - q, x + 0.8, Y - s, Z + q, 0.016); }
    for (const k of [-1, 1]) for (const [dx, dz] of [[-s, -s], [s, s], [-s, s], [s, -s]]) bar(k * W + dx, -0.6, Z + dz, k * W + dx, Y + s, Z + dz, 0.035);
    const one = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1), steel, bars.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    bars.forEach(([ax, ay, az, bx, by, bz, r], i) => { a.set(ax, ay, az); b.set(bx, by, bz).sub(a); const l = b.length(); a.addScaledVector(b, 0.5); q.setFromUnitVectors(up, b.normalize()); one.setMatrixAt(i, m.compose(a, q, new THREE.Vector3(r, l, r))); });
    one.frustumCulled = false; this.scene.add(one);
    const can = new THREE.CylinderGeometry(0.2, 0.15, 0.42, 14), lens = new THREE.CircleGeometry(0.17, 18);
    this.heads = LAMPS.map(([x, col]) => {
      const h = new THREE.Group(); h.position.set(x, Y - 0.55, Z - 0.1); h.rotation.x = 0.36;
      const body = new THREE.Mesh(can, dark); body.rotation.x = Math.PI / 2; h.add(body);
      const l = new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(6), fog: false })); l.rotation.y = Math.PI; l.position.z = -0.22; h.add(l);
      this.scene.add(h); return h;
    });
  }
  // Light in the smoke: soft cones that thin out downwards, with slow smoke moving through them.
  beams() {
    const g = new THREE.CylinderGeometry(0.16, 1.75, 1, 28, 1, true); g.translate(0, -0.5, 0);
    const u = { time: this.time };
    this.cones = LAMPS.map(([x, col], i) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...u, tint: { value: new THREE.Color(col) }, power: { value: 0.2 }, seed: { value: i * 3.7 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'varying vec3 vN;varying vec3 vV;varying float vT;varying vec3 vP;void main() { vT = -position.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = (modelMatrix * vec4(position, 1.0)).xyz; vV = -p.xyz; vN = normalMatrix * vec3(normal.x, 0.0, normal.z); gl_Position = projectionMatrix * p; }',
        fragmentShader: `varying vec3 vN;varying vec3 vV;varying float vT;varying vec3 vP;uniform vec3 tint;uniform float power;uniform float time;uniform float seed;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.4), fall = pow(1.0 - vT, 1.7) * smoothstep(0.0, 0.02, vT);
            float smoke = 0.68 + 0.32 * sin(vP.x * 0.9 + time * 0.31 + seed) * sin(vP.y * 1.3 - time * 0.22) + 0.16 * sin(vP.z * 2.1 + vP.x * 1.7 + time * 0.5);
            gl_FragColor = vec4(tint * edge * fall * smoke * power, 1.0);
          }` }));
      m.position.copy(this.heads[i].position); m.scale.set(1, 15, 1); m.rotation.order = 'ZXY'; this.scene.add(m); return m;
    });
  }
  // Light boards behind the ropes; the words run along them.
  boards() {
    const [c, g] = canvas(2048, 64); this.bc = c; this.bg = g;
    this.words = new THREE.CanvasTexture(c); this.words.colorSpace = THREE.SRGBColorSpace; this.words.wrapS = THREE.RepeatWrapping; this.words.anisotropy = 4;
    const lit = this.boardMat = new THREE.MeshBasicMaterial({ map: this.words, color: new THREE.Color(1.7, 1.7, 1.7) }), body = new THREE.MeshStandardMaterial({ color: 0x0D0D11, roughness: 0.6 });
    const put = (len, x, z, ry) => {
      const geo = new THREE.PlaneGeometry(len, 0.56), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 18);
      const f = new THREE.Mesh(geo, lit); f.position.set(x, 0.12, z); f.rotation.y = ry; this.scene.add(f);
      const b = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 1.06, 0.12), body); b.position.set(x, -0.1, z); b.rotation.y = ry; b.translateZ(-0.07); this.scene.add(b);
    };
    put(26, 0, BOARD_Z, Math.PI); put(15, BOARD_X, 1.4, -Math.PI / 2); put(15, -BOARD_X, 1.4, Math.PI / 2);
  }
  setWords(text) {
    const g = this.bg; g.fillStyle = '#12060A'; g.fillRect(0, 0, 2048, 64); g.fillStyle = '#E1252B'; g.fillRect(0, 0, 2048, 4); g.fillRect(0, 60, 2048, 4);
    g.font = 'italic 800 50px "Barlow Condensed", sans-serif'; g.textBaseline = 'middle';
    const parts = [text.toUpperCase(), '\u2605 \u2605 \u2605']; let x = 24, i = 0; const room = 2048 / 4;
    for (; i < 4; i++) { x = i * room + 24; g.fillStyle = i % 2 ? '#F4F4F6' : '#FF3A40'; g.fillText(parts[i % 2], x, 34, room - 70); g.fillStyle = '#E8B04B'; g.beginPath(); g.arc((i + 1) * room - 16, 33, 7, 0, 7); g.fill(); }
    this.words.needsUpdate = true;
  }
  // Dust that floats through the lamps' light over the ring.
  air() {
    const n = 150, r = rng(3), p = new Float32Array(n * 3), s = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { p.set([(r() - 0.5) * 20, 0.2 + r() * 4.6, (r() - 0.45) * 13], i * 3); s.set([r() * TAU, 0.4 + r()], i * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 2));
    this.scale = { value: 800 };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { time: this.time, scale: this.scale }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 seed;uniform float time;uniform float scale;varying float vA;
        void main() { vec3 q = position; q.x += sin(time * 0.13 * seed.y + seed.x) * 0.9; q.z += cos(time * 0.11 * seed.y + seed.x * 2.0) * 0.7; q.y = mod(q.y + time * 0.035 * seed.y, 4.8);
          vec4 p = modelViewMatrix * vec4(q, 1.0); vA = (0.35 + 0.65 * abs(sin(time * 0.6 * seed.y + seed.x * 3.0))) * smoothstep(1.0, 3.0, -p.z) * smoothstep(0.0, 0.6, q.y) * smoothstep(4.8, 4.0, q.y);
          gl_PointSize = scale * 0.017 * seed.y / -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: 'varying float vA;void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.86, 0.7) * vA * 0.5 * pow(max(0.0, 1.0 - d), 1.5), 1.0); }' }));
    m.frustumCulled = false; this.scene.add(m);
  }
  // Phones held up in the stands, and cameras that go off when something happens.
  phones() {
    const n = 120, r = rng(12), p = new Float32Array(n * 3), s = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const row = i % 5, y = 1.05 + row * 0.72, far = 9.5 + row * 1.25, u = r(); if (i % 3) p.set([-17 + 34 * u, y, far], i * 3); else p.set([(i % 2 ? 1 : -1) * (far + 4.3), y, -4 + 16 * u], i * 3); s.set([r(), i % 3 === 1 ? 1 : 0], i * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 2));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { time: this.time, scale: this.scale, party: this.party, lit: this.lit = { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 seed;uniform float time;uniform float scale;uniform float party;uniform float lit;varying float vA; // lit: share of the stands that hold a phone light up
        void main() { vec4 p = modelViewMatrix * vec4(position + vec3(sin(time * 1.6 + seed.x * 9.0) * 0.12 * lit, 0.0, 0.0), 1.0); float up = step(seed.x + 0.001, lit), tick = floor(time * 9.0 + seed.x * 7.0), h = fract(sin(tick * 12.9 + seed.x * 311.7) * 4375.5);
          float flash = step(1.0 - 0.012 - 0.05 * party * party, h) * (1.0 - seed.y); vA = seed.y * (0.55 + 0.45 * party) + flash * 9.0 + up * 5.0;
          gl_PointSize = scale * (seed.y > 0.5 || up > 0.5 ? 0.13 : 0.24) / -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: 'varying float vA;void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * vA * smoothstep(1.0, 0.2, d), 1.0); }' }));
    m.frustumCulled = false; this.scene.add(m);
  }
  update(t, excite, height) {
    this.time.value = t; this.party.value = excite; this.scale.value = height;
    this.words.offset.x = t * 0.035 % 1; const lit = 1.35 + 0.9 * excite * (0.6 + 0.4 * Math.sin(t * 9)); this.boardMat.color.setRGB(lit, lit, lit);
    this.cones.forEach((c, i) => { const sway = Math.sin(t * 0.32 + i * 1.7) * 0.2; c.rotation.set(0.93 + Math.sin(t * 0.23 + i) * 0.07, 0, sway * 0.8 + (i - 2.5) * -0.05); c.material.uniforms.power.value = 0.2 + 0.12 * excite; const h = this.heads[i]; h.rotation.set(0.62, sway, 0); });
  }
}

// What the ring reflects: the lamps over it, the red of the stands and a dark hall.
export function hallLight(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x0B0A10);
  const panel = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  for (const x of [-4.5, -1.5, 1.5, 4.5]) panel(x, 5, 5.5, 1.1, 0.7, 0xFFF1DD, 26);
  panel(0, 9, 0, 5, 3, 0xffffff, 5); panel(-9, 1.5, 2, 3, 5, 0xFF2A2A, 2.4); panel(9, 1.5, 2, 3, 5, 0xFF2A2A, 2.4); panel(0, 1, 10, 16, 2.4, 0x5C5F78, 1.2); panel(0, -6, 0, 14, 14, 0x3A3A44, 0.8);
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0.03).texture; pm.dispose();
  return t;
}

// ---------- the crowd ----------
// Two poses of one person take turns, each fan on a beat of their own, faster when the fight is good.
// `speed`: how quick the two poses change; `first`: this is the pose of the first half of the beat. speed 0: one pose only.
export function fanMaterial(matcap, hall, speed, first) {
  const m = new THREE.MeshMatcapMaterial({ matcap, fog: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = hall.time; sh.uniforms.party = hall.party;
    sh.vertexShader = 'uniform float time;uniform float party;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 seat = instanceMatrix[3].xyz; float own = fract(sin(dot(seat.xz, vec2(12.99, 78.23))) * 4375.5), hop = 1.0;
      ${speed ? `float beat = fract(time * (0.7 + 0.8 * party) * ${speed.toFixed(2)} * (0.75 + 0.5 * own) + own * 7.0) * step(own, 0.25 + 0.9 * party);
      hop = beat ${first ? '<' : '>='} 0.5 ? 1.0 : 0.0; transformed *= hop;` : ''}
      transformed.y += abs(sin(time * (4.0 + 3.0 * own) + own * 20.0)) * (0.01 + 0.08 * party * own) * hop;`);
  };
  m.customProgramCacheKey = () => 'fan' + speed + first;
  return m;
}

// ---------- what flies ----------
// One pool for everything small in the air: sweat, dust from the boots and the flash of a heavy blow.
const MANY = 260, SPARE = -99;
export class Bits {
  constructor(scene, hall) {
    this.p = new Float32Array(MANY * 3).fill(SPARE); this.v = new Float32Array(MANY * 3); this.c = new Float32Array(MANY * 4); this.s = new Float32Array(MANY);
    this.age = new Float32Array(MANY); this.life = new Float32Array(MANY); this.kind = new Uint8Array(MANY); this.size = new Float32Array(MANY); this.next = 0; this.busy = 0;
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('tone', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.s, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { scale: hall.scale }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 tone;attribute float size;uniform float scale;varying vec4 vC;void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vC = tone; gl_PointSize = min(scale * size / max(0.3, -p.z), 220.0); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec4 vC;void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = pow(max(0.0, 1.0 - d), 1.4); gl_FragColor = vec4(vC.rgb * a, vC.a * a); }' }));
    m.frustumCulled = false; scene.add(m);
  }
  add(kind, x, y, z, vx, vy, vz, life, size) {
    const i = this.next = (this.next + 1) % MANY, a = i * 3;
    this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.kind[i] = kind; this.size[i] = size; this.busy = 1.5;
  }
  sweat(at, dir, n) { for (let i = 0; i < n; i++) { const k = 1 + Math.random() * 2.6; this.add(0, at.x, at.y, at.z, dir.x * k + Math.random() * 2 - 1, 0.4 + Math.random() * 2.2, dir.z * k + Math.random() * 2 - 1, 1.1, 0.022 + Math.random() * 0.03); } }
  dust(x, z, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, k = 0.25 + Math.random() * 0.6; this.add(1, x, 0.05, z, Math.cos(a) * k, 0.12 + Math.random() * 0.2, Math.sin(a) * k, 0.55 + Math.random() * 0.4, 0.22 + Math.random() * 0.2); } }
  flash(at, big) { this.add(2, at.x, at.y, at.z, 0, 0, 0, 0.13, big ? 1.5 : 0.8); if (big) for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, k = 2 + Math.random() * 3; this.add(3, at.x, at.y, at.z, Math.cos(a) * k, Math.random() * 3, Math.sin(a) * k, 0.28, 0.06); } }
  update(dt, landed) {
    if (this.busy <= 0) return; this.busy -= dt;
    for (let i = 0; i < MANY; i++) {
      const a = i * 3, b = i * 4, L = this.life[i]; if (!L) continue;
      const k = (this.age[i] += dt) / L, t = this.kind[i];
      if (k >= 1 || (t === 0 && this.p[a + 1] < 0.03)) { if (t === 0 && k < 1) landed(this.p[a], this.p[a + 2], this.size[i] * 0.6); this.life[i] = 0; this.s[i] = 0; this.p[a + 1] = SPARE; this.c[b + 3] = 0; continue; }
      const drag = t === 1 ? Math.exp(-3 * dt) : 1; this.v[a] *= drag; this.v[a + 2] *= drag; if (t === 0 || t === 3) this.v[a + 1] -= 9 * dt;
      this.p[a] += this.v[a] * dt; this.p[a + 1] += this.v[a + 1] * dt; this.p[a + 2] += this.v[a + 2] * dt;
      const f = 1 - k;
      if (t === 0) { this.c[b] = this.c[b + 1] = 0.95 * f; this.c[b + 2] = 1.1 * f; this.c[b + 3] = 0.5 * f; this.s[i] = this.size[i]; }
      else if (t === 1) { this.c[b] = 0.10 * f; this.c[b + 1] = 0.095 * f; this.c[b + 2] = 0.095 * f; this.c[b + 3] = 0.16 * f; this.s[i] = this.size[i] * (0.5 + k * 1.3); }
      else { const h = t === 2 ? 1.5 : 5; this.c[b] = h * f; this.c[b + 1] = h * 0.72 * f; this.c[b + 2] = h * 0.4 * f; this.c[b + 3] = 0; this.s[i] = this.size[i] * (t === 2 ? 0.6 + k * 0.6 : 1); }
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.tone.needsUpdate = this.g.attributes.size.needsUpdate = true;
  }
}

// The streak a fast glove leaves: a thin ribbon through its last places, gone within a tenth of a second.
const LONG = 9;
export class Streak {
  constructor(scene) {
    this.at = new Float32Array(LONG * 3); this.p = new Float32Array(LONG * 6); this.c = new Float32Array(LONG * 6); this.on = 0;
    const g = this.g = new THREE.BufferGeometry(), ix = []; g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    for (let i = 0; i < LONG - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  // `x, y, z`: where the glove is now; `fresh`: true on the first frame of a punch.
  update(x, y, z, dt, punching, fresh) {
    const A = this.at;
    if (fresh) for (let i = 0; i < LONG; i++) { A[i * 3] = x; A[i * 3 + 1] = y; A[i * 3 + 2] = z; }
    const far = Math.hypot(x - A[0], y - A[1], z - A[2]) / Math.max(dt, 1e-3);
    this.on = Math.max(0, Math.min(1, this.on + (punching && far > 3.2 ? 14 : -9) * dt)); if (fresh) this.on = 0;
    A.copyWithin(3, 0, (LONG - 1) * 3); A[0] = x; A[1] = y; A[2] = z;
    this.mesh.visible = this.on > 0.02; if (!this.mesh.visible) return;
    for (let i = 0; i < LONG; i++) { const k = 1 - i / (LONG - 1), w = 0.075 * k, a = i * 6, v = 0.42 * this.on * k * k * (i ? 1 : 0.4); for (const s of [0, 3]) { this.p[a + s] = A[i * 3]; this.p[a + s + 1] = A[i * 3 + 1] + (s ? w : -w); this.p[a + s + 2] = A[i * 3 + 2]; this.c[a + s] = v; this.c[a + s + 1] = v * 0.86; this.c[a + s + 2] = v * 0.7; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.color.needsUpdate = true;
  }
}
