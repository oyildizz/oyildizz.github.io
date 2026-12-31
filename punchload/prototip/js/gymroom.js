// Gym interiors: a 3D room per gym, equipment per stat and the fighter training at it.
import { aspect } from './stage.js';
import { THREE, view, renderer, makeFighter, loadTex, clips } from './engine.js';

// Shared station layout. The camera looks down +z, so screen right is -x.
// pos: where the fighter stands; yaw: the way the fighter faces (0 = +z, PI = toward the camera).
const STATIONS = {
  bag: { pos: [-3.0, 2.5], yaw: -Math.PI / 2, look: [-3.6, 1.2, 2.5] },
  rope: { pos: [-0.7, 1.6], yaw: Math.PI, look: [-0.7, 1.0, 1.6] },
  weights: { pos: [2.1, 2.3], yaw: Math.PI * 0.44, look: [1.5, 0.8, 2.2] },
  target: { pos: [3.2, 2.5], yaw: Math.PI / 2, look: [3.6, 1.3, 2.5] },
};
// Clip, hand, kind of blow and the height it lands on the bag.
const HITS = [['Mx_Jab', 'L', 'straight', 1.48], ['Mx_Cross', 'R', 'straight', 1.44], ['Mx_Hook', 'R', 'side', 1.3]];
export const STATION_KINDS = Object.keys(STATIONS);
const BAG_AT = 1.04, BOARD_AT = 1.0; // from the feet to the middle of the bag, and to the target
const DOOR = [4.4, 0.4];

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}
function speckle(ctx, w, h, n, alpha, seed) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const v = Math.floor(r() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
  }
}
const brickTex = () => canvasTex(512, 512, (c, w, h) => {
  c.fillStyle = '#2b1f1b'; c.fillRect(0, 0, w, h);
  const r = rng(7), rows = 16, bh = h / rows, bw = w / 6;
  for (let y = 0; y < rows; y++) {
    for (let x = -1; x < 7; x++) {
      const ox = (y % 2) * bw / 2;
      const k = 0.75 + r() * 0.35;
      c.fillStyle = `rgb(${Math.round(128 * k)},${Math.round(58 * k)},${Math.round(44 * k)})`;
      c.fillRect(x * bw + ox + 3, y * bh + 3, bw - 6, bh - 6);
    }
  }
  speckle(c, w, h, 5000, 0.18, 3);
}, 4, 1.5);
const concreteTex = (base, seed) => canvasTex(512, 512, (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  speckle(c, w, h, 9000, 0.12, seed);
  const r = rng(seed + 1);
  for (let i = 0; i < 14; i++) {
    const x = r() * w, y = r() * h, g = c.createRadialGradient(x, y, 2, x, y, 60 + r() * 90);
    g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
}, 4, 3);
const panelTex = (base, line) => canvasTex(512, 256, (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  c.fillStyle = line;
  for (let x = 0; x < w; x += w / 4) c.fillRect(x, 0, 3, h);
  speckle(c, w, h, 2500, 0.06, 11);
}, 3, 1);
const rubberTex = () => canvasTex(256, 256, (c, w, h) => {
  c.fillStyle = '#16161a'; c.fillRect(0, 0, w, h);
  speckle(c, w, h, 6000, 0.1, 5);
  c.fillStyle = '#0c0c0e'; c.fillRect(0, 0, w, 3); c.fillRect(0, 0, 3, h);
}, 8, 6);
function textTex(lines, { w = 1024, h = 256, bg = '#0A0A0C', color = '#F4F4F6', accent = '#E1252B', size = 120 } = {}) {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = accent; c.fillRect(0, 0, 14, h);
    c.fillStyle = color; c.font = `italic 800 ${size}px "Barlow Condensed", sans-serif`;
    c.textBaseline = 'middle';
    lines.forEach((t, i) => c.fillText(t, 48, h / (lines.length + 1) * (i + 1)));
  });
}
const targetTex = () => canvasTex(256, 256, (c, w) => {
  const rings = ['#F4F4F6', '#E1252B', '#F4F4F6', '#E1252B', '#E8B04B'];
  rings.forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(w / 2, w / 2, w / 2 - i * 24, 0, Math.PI * 2); c.fill(); });
});

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...extra });
function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }
function cyl(r, h, mat, x, y, z, seg = 20) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }

function plane(w, h, mat, x, y, z, ry = Math.PI) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; return m; }
const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
// Fight poster: two big lines over a red or gold block, with a fighter silhouette cut from simple shapes.
const posterTex = (big, small, bg, accent, seed) => canvasTex(512, 720, (c, w, h) => {
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = accent; c.beginPath(); c.moveTo(0, h * 0.62); c.lineTo(w, h * 0.5); c.lineTo(w, h * 0.78); c.lineTo(0, h * 0.86); c.fill();
  c.fillStyle = 'rgba(0,0,0,.55)';
  for (const [x, k] of [[w * 0.32, 1], [w * 0.7, -1]]) {
    c.beginPath(); c.arc(x, h * 0.2, 44, 0, 7); c.fill();
    c.beginPath(); c.moveTo(x - 86, h * 0.33); c.quadraticCurveTo(x, h * 0.24, x + 86, h * 0.33); c.lineTo(x + 58, h * 0.62); c.lineTo(x - 58, h * 0.62); c.fill();
    c.beginPath(); c.arc(x + 74 * k, h * 0.27, 34, 0, 7); c.fill();
  }
  c.fillStyle = '#F4F4F6'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'italic 800 128px "Barlow Condensed", sans-serif'; c.fillText(big, w / 2, h * 0.69);
  c.font = 'italic 800 54px "Barlow Condensed", sans-serif'; c.fillText(small, w / 2, h * 0.92);
  speckle(c, w, h, 3500, 0.12, seed);
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2;
  for (const y of [h / 3, h * 2 / 3]) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 4); c.stroke(); }
});
// Lit letters on nothing: the sign glows on the wall itself.
const neonTex = (text, color) => canvasTex(1024, 256, (c, w, h) => {
  c.font = 'italic 800 170px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = color; c.fillStyle = color;
  for (const blur of [60, 30, 12]) { c.shadowBlur = blur; c.fillText(text, w / 2, h / 2); }
  c.shadowBlur = 0; c.fillStyle = '#fff4ee'; c.fillText(text, w / 2, h / 2);
});
const lockerTex = () => canvasTex(256, 512, (c, w, h) => {
  c.fillStyle = '#5b1a1c'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#1d0a0b'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8);
  c.fillStyle = '#1d0a0b'; for (let i = 0; i < 5; i++) { c.fillRect(70, 60 + i * 18, 116, 7); c.fillRect(70, 400 + i * 18, 116, 7); }
  c.fillStyle = '#b9b9c2'; c.fillRect(206, 236, 14, 52);
  speckle(c, w, h, 2600, 0.16, 9);
});

// Theme per gym. One accent colour each; everything else stays near black so the fighter reads first.
const THEMES = {
  neighborhood: { wall: 'brick', floor: '#4a4541', accent: 0xE1252B, bag: 0x8f2226, light: 0xffd2a0, ambient: 0.55, rim: 0xff5a30, ropeColor: 0xE8B04B, mat: 0x23415e, sign: 'MAHALLE', neon: '#ff3b30', key: 150 },
  pro: { wall: 'panel', floor: 'rubber', accent: 0xE1252B, bag: 0x1c1c21, light: 0xe8eeff, ambient: 0.75, rim: 0xff2a2a, ropeColor: 0xE1252B, mat: 0x5a1114, sign: 'PRO', neon: '#ff2a34', key: 170 },
  camp: { wall: 'dark', floor: 'rubber', accent: 0xE8B04B, bag: 0x7a1b1e, light: 0xffe6bd, ambient: 0.55, rim: 0xE8B04B, ropeColor: 0xE8B04B, mat: 0x4a3a12, sign: 'ŞAMPİYON', neon: '#ffb640', key: 170 },
};
const HALF_W = 8, BACK = 5.6, HEIGHT = 4.6;

// A soft studio around the props, so metal and leather have something to reflect.
let envMap = null;
function studio() {
  if (envMap) return envMap;
  const sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), new THREE.MeshBasicMaterial({ color: 0x0c0c10, side: THREE.BackSide })));
  for (const [x, y, z, w, d, k] of [[0, 4.8, 0, 8, 3, 9], [-9, 2, 0, 0.2, 6, 3], [9, 2, 2, 0.2, 5, 2]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, w < 1 ? 5 : 0.1, d), glow(0xffffff, k)); m.position.set(x, y, z); sc.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer); envMap = pm.fromScene(sc, 0.05).texture; pm.dispose();
  return envMap;
}

class Bag {
  constructor(color, leather, x, z, top = 3.8) {
    this.pivot = new THREE.Group(); this.pivot.position.set(x, top, z);
    const chain = cyl(0.012, top - 2.05, std(0x8a8a90, { metalness: 0.8, roughness: 0.35 }), 0, -(top - 2.05) / 2, 0, 6);
    // The bag hangs on its chain: two swings, the chain from the rail and the leather from its ring.
    this.top = top; this.sack = new THREE.Group(); this.sack.position.y = -(top - 2.05);
    this.skin = cyl(0.24, 1.15, std(color, { map: leather || null, roughness: 0.55 }), 0, -0.6, 0, 36);
    this.skin.geometry = new THREE.CylinderGeometry(0.24, 0.24, 1.15, 36, 12); this.flat = this.skin.geometry.attributes.position.array.slice();
    this.sack.add(this.skin, cyl(0.245, 0.08, std(0x111114), 0, -0.02, 0, 28), cyl(0.246, 0.05, std(0x0d0d10), 0, -1.14, 0, 28));
    this.pivot.add(chain, this.sack);
    this.angle = 0; this.vel = 0; this.tip = 0; this.tipV = 0; this.spin = 0; this.spinV = 0; this.dent = 0; this.dentAt = -0.6; this.dentSide = 1;
  }
  // `force` 0.3 light .. 1.5 heavy, `height` where the glove lands, `side` turns it. The fighter stands on the +x side.
  punch(force, height = 1.4, side = 0) {
    this.vel -= force * 0.62; this.tipV += force * (1.35 - height) * 2.4 - force * 0.7; this.spinV += side * force * 2.2;
    this.dent = Math.min(0.06, 0.03 + force * 0.02); this.dentAt = height - 2.05;
  }
  // The point of the leather that faces the fighter, at a height, in the world.
  face(height, out) {
    this.pivot.updateMatrixWorld(true);
    return this.sack.localToWorld(out.set(0.24 * Math.cos(this.spin), height - 2.05, 0.24 * Math.sin(this.spin)));
  }
  update(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    for (let i = 0; i < n; i++) {
      // A sixty kilo bag: slow, and most of the swing is gone when it comes back.
      this.vel += (-this.angle * 13 - this.vel * 4.4) * h; this.angle += this.vel * h;
      if (this.angle > 0.012) { this.angle = 0.012; this.vel = Math.min(0, this.vel) * 0.2; } // never past the hanging point towards the fighter
      this.tipV += (-this.tip * 60 - this.tipV * 6) * h; this.tip += this.tipV * h;
      if (this.tip > 0.03) { this.tip = 0.03; this.tipV = Math.min(0, this.tipV); }
      this.spinV += (-this.spin * 9 - this.spinV * 2.4) * h; this.spin += this.spinV * h;
    }
    this.pivot.rotation.z = this.angle; this.sack.rotation.z = this.tip; this.sack.rotation.y = this.spin;
    if (this.dent > 0 || this.dented) {
      this.dent = Math.max(0, this.dent - dt * 0.28); this.dented = this.dent > 0;
      const p = this.skin.geometry.attributes.position, c = Math.cos(this.spin), s = Math.sin(this.spin);
      for (let i = 0; i < p.count; i++) {
        const x = this.flat[i * 3], y = this.flat[i * 3 + 1], z = this.flat[i * 3 + 2], a = Math.max(0, (x * c + z * s) / 0.24), d = this.dent * a * a * a * Math.exp(-(((y - 0.6 - this.dentAt) / 0.16) ** 2));
        p.setX(i, x - c * d); p.setZ(i, z - s * d);
      }
      p.needsUpdate = true;
    }
  }
}

class Rope {
  constructor(color) {
    this.mat = std(color, { roughness: 0.5 });
    this.mesh = null; this.visible = false;
    this.group = new THREE.Group();
    this.handles = [0, 1].map(() => { const h = cyl(0.025, 0.14, std(0x111114), 0, 0, 0, 8); this.group.add(h); return h; });
    this.group.visible = false;
  }
  update(fighter, theta) {
    if (!this.visible || !fighter) { this.group.visible = false; return; }
    this.group.visible = true;
    const L = fighter.handWorld('L', new THREE.Vector3()), R = fighter.handWorld('R', new THREE.Vector3());
    const yaw = fighter.yaw;
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const down = new THREE.Vector3(0, -1, 0);
    const side = R.clone().sub(L).setY(0).normalize();
    const reach = (L.y + R.y) / 2 - fighter.root.position.y - 0.012; // brushes the floor, never goes under it
    const dir = down.clone().multiplyScalar(Math.cos(theta)).addScaledVector(f, -Math.sin(theta));
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const s = i / 16;
      const p = L.clone().lerp(R, s);
      p.addScaledVector(dir, Math.sin(Math.PI * s) * reach);
      // Widen the loop a little so it clears the shoulders.
      p.addScaledVector(side, (s - 0.5) * 0.5 * Math.sin(Math.PI * s));
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    if (this.mesh) { this.mesh.geometry.dispose(); this.group.remove(this.mesh); }
    this.mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.011, 5, false), this.mat);
    this.group.add(this.mesh);
    this.handles[0].position.copy(L); this.handles[1].position.copy(R);
  }
}

// Rope clip: when the feet are highest in each hop, so the rope can pass under them.
let ropeInfo = null;
function ropeTiming() {
  if (ropeInfo) return ropeInfo;
  const c = clips.Gym_JumpRope;
  if (!c) return null;
  const tr = c.tracks.find((t) => t.name === 'DEF-hips.position');
  const peaks = [];
  if (tr) {
    const v = tr.values, n = tr.times.length;
    for (let i = 1; i < n - 1; i++) if (v[i * 3 + 1] > v[(i - 1) * 3 + 1] && v[i * 3 + 1] >= v[(i + 1) * 3 + 1]) peaks.push(tr.times[i]);
  }
  const hops = Math.max(1, peaks.length);
  ropeInfo = { dur: c.duration, period: c.duration / hops, peak: peaks.length ? peaks[0] : 0 };
  return ropeInfo;
}

// Where the coach watches from in the first gym: x, z and the way he looks.
const COACH = [0.75, 3.9, Math.PI];

export class GymRoom {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, aspect(), 0.1, 60);
    this.kind = null; this.room = null; this.fighter = null; this.coach = null; this.fighterKey = '';
    this.camPos = new THREE.Vector3(0, 2.6, -5.4); this.look = new THREE.Vector3(0, 1.25, 2.2);
    this.camGoal = this.camPos.clone(); this.lookGoal = this.look.clone();
    this.walk = null; this.station = null; this.t = 0;
    this.events = []; this.ropeTheta = 0; this.ropeHop = 0; this.drillKind = null; this.auto = false;
    this.rope = null; this.bag = null; this.board = null; this.boardWob = 0; this.extraBags = [];
    this.autoBeat = 0; this.combo = 0; this.weightFill = 0;
  }
  // Builds the room for `kind` and puts the fighter at the door. Returns true when anything was rebuilt.
  async open(kind, fighterName, fighterOpts) {
    let fresh = false;
    if (this.kind !== kind) { await this.build(kind); fresh = true; }
    const key = fighterName + JSON.stringify(fighterOpts);
    if (!this.fighter || this.fighterKey !== key) {
      if (this.fighter) this.fighter.dispose();
      this.fighter = await makeFighter(fighterName, fighterOpts);
      this.fighterKey = key; this.scene.add(this.fighter.root); fresh = true;
    }
    if (!this.coach) {
      this.coach = await makeFighter('Coach', { stance: 'tank', glove: 0x24222B });
      this.scene.add(this.coach.root);
    }
    const st = STATIONS.target;
    // The coach is in every gym: with the pads at the pro and the camp gym, watching from beside the bag in the first one.
    const pads = this.pads = kind !== 'neighborhood';
    if (pads) this.coach.root.position.set(st.pos[0] + 1.12, 0, st.pos[1]); else this.coach.root.position.set(COACH[0], 0, COACH[1]);
    this.coach.face(pads ? -Math.PI / 2 : COACH[2], true);
    this.coach.gloves.forEach((g) => { g.visible = pads; });
    if (!pads) { this.coach.release(0); this.coach.setBase('Idle_Talking_Loop', 1, 0); }
    this.coachGuard();
    this.board.visible = kind === 'neighborhood';
    if (fresh) {
      this.stopDrill(); this.station = null; this.walk = null;
      this.fighter.root.position.set(DOOR[0], 0, DOOR[1]);
      this.fighter.face(Math.PI, true);
      this.fighter.release(0); this.fighter.setBase('Mx_Idle', 1, 0);
      this.overview(); this.camPos.copy(this.camGoal); this.look.copy(this.lookGoal);
    }
    return fresh;
  }
  coachGuard() { if (this.coach && this.pads) this.coach.guard(true); }
  async build(kind) {
    if (this.room) { this.scene.remove(this.room); this.room.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.kind = kind;
    const th = THEMES[kind];
    const g = new THREE.Group(); this.room = g; this.scene.add(g);
    const leather = await loadTex('./img/Leather025_c.jpg', true, 2);
    const metal = std(0x9a9aa3, { metalness: 0.85, roughness: 0.3 });
    this.scene.background = new THREE.Color(0x050506);
    this.scene.fog = new THREE.Fog(0x050506, 9, 24);
    this.scene.environment = studio(); this.scene.environmentIntensity = 0.45;
    // Lights: a key over the stations, two pools beside it and a coloured rim from the back corner.
    g.add(new THREE.HemisphereLight(th.light, 0x1a0d0a, th.ambient));
    const key = new THREE.SpotLight(th.light, th.key, 18, Math.PI / 2.7, 0.7, 1.5);
    key.position.set(0.6, 4.4, -1.6); key.target.position.set(0, 0, 2.6); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02;
    g.add(key, key.target);
    const rim = new THREE.DirectionalLight(th.rim, 1.3); rim.position.set(-5, 3.4, 7); g.add(rim);
    for (const x of [-4.4, 0.2, 4.6]) this.lamp(g, th, metal, x);
    // Shell.
    const rubber = th.floor === 'rubber';
    const floorMat = rubber ? std(0xb8b8c0, { map: rubberTex(), roughness: 0.62 }) : std(0xffffff, { map: concreteTex(th.floor, 21), roughness: 0.7 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 12), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
    const wallMat = th.wall === 'brick' ? std(0x6f625e, { map: brickTex(), roughness: 0.92 })
      : th.wall === 'panel' ? std(0xffffff, { map: panelTex('#26272c', '#141518'), roughness: 0.6 })
        : std(0xffffff, { map: concreteTex('#1d1c20', 31), roughness: 0.85 });
    const band = std(th.wall === 'brick' ? 0x17110f : 0x101013, { roughness: 0.6 });
    g.add(plane(HALF_W * 2, HEIGHT, wallMat, 0, HEIGHT / 2, BACK));
    g.add(box(HALF_W * 2, 1.15, 0.05, band, 0, 0.575, BACK - 0.03), box(HALF_W * 2, 0.05, 0.07, std(th.accent, { roughness: 0.5 }), 0, 1.17, BACK - 0.04));
    for (const sx of [-1, 1]) {
      g.add(plane(12, HEIGHT, wallMat, sx * HALF_W, HEIGHT / 2, 0, -sx * Math.PI / 2));
      g.add(box(0.05, 1.15, 12, band, sx * (HALF_W - 0.03), 0.575, 0));
    }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 12), std(0x0b0b0d)); ceil.rotation.x = Math.PI / 2; ceil.position.y = HEIGHT; g.add(ceil);
    for (const z of [0.4, 3.6]) g.add(box(HALF_W * 2, 0.22, 0.16, std(0x17171b, { metalness: 0.5, roughness: 0.5 }), 0, HEIGHT - 0.3, z));
    // The rail the bags hang from.
    g.add(box(HALF_W * 2, 0.1, 0.1, metal, 0, 3.85, STATIONS.bag.pos[1]));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: neonTex(th.sign, th.neon), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sign.position.set(kind === 'camp' ? 1.2 : 1.4, 2.55, BACK - 0.08); sign.rotation.y = Math.PI; g.add(sign);
    const spill = new THREE.PointLight(new THREE.Color(th.neon), 9, 5, 1.6); spill.position.set(1.4, 2.5, BACK - 0.9); g.add(spill);
    // Station props.
    this.bag = new Bag(th.bag, leather, STATIONS.bag.pos[0] - BAG_AT, STATIONS.bag.pos[1]);
    g.add(this.bag.pivot);
    this.extraBags = [];
    for (const [x, z, c] of kind === 'pro' ? [[-5.4, 4.3, 0x1c1c21], [-6.7, 4.3, 0x7a1b1e], [-4.1, 4.3, 0x1c1c21]] : [[-5.4, 4.2, kind === 'camp' ? 0x1c1c21 : 0x3a2a22]]) {
      const b = new Bag(c, leather, x, z); g.add(b.pivot); this.extraBags.push(b);
    }
    this.rope = new Rope(th.ropeColor); g.add(this.rope.group);
    // A low round platform for the rope and a mat with a border for the floor work.
    const rp = STATIONS.rope.pos;
    const disc0 = cyl(0.82, 0.03, std(0x141417, { roughness: 0.8 }), rp[0], 0.015, rp[1], 40); g.add(disc0);
    const ring0 = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.014, 8, 48), std(th.accent, { roughness: 0.4 })); ring0.rotation.x = Math.PI / 2; ring0.position.set(rp[0], 0.03, rp[1]); g.add(ring0);
    const wp = STATIONS.weights.pos;
    const mat = new THREE.Group(); mat.position.set(wp[0], 0, wp[1]); mat.rotation.y = STATIONS.weights.yaw + Math.PI; g.add(mat);
    mat.add(box(1.25, 0.03, 2.4, std(0x0e0e11, { roughness: 0.9 }), 0, 0.012, 0.5), box(1.1, 0.03, 2.25, std(th.mat, { roughness: 0.85 }), 0, 0.022, 0.5));
    // Target on a stand (neighborhood); the other gyms have the coach with the pads.
    const t = STATIONS.target;
    this.board = new THREE.Group(); this.board.position.set(t.pos[0] + BOARD_AT, 1.42, t.pos[1]);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 32), [std(0x2a2a2e), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.7 }), std(0x2a2a2e)]);
    disc.rotation.z = Math.PI / 2; disc.castShadow = true; this.board.add(disc);
    this.board.add(cyl(0.025, 1.42, metal, 0.05, -0.71, 0, 8), cyl(0.22, 0.04, std(0x18181b), 0.05, -1.4, 0, 16));
    g.add(this.board);
    if (kind === 'neighborhood') this.dressNeighborhood(g, metal);
    else if (kind === 'pro') this.dressPro(g, metal);
    else this.dressCamp(g, metal);
  }
  // A pendant lamp with its cone of light.
  lamp(g, th, metal, x) {
    const z = 2.3, y = 3.55;
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 28, 1, true), std(0x17171b, { metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide })); shade.position.set(x, y, z); g.add(shade);
    g.add(cyl(0.012, HEIGHT - y, metal, x, (HEIGHT + y) / 2, z, 6));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), glow(th.light, 2.2)); bulb.position.set(x, y - 0.1, z); g.add(bulb);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, y - 0.1, 32, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(th.light) } },
      vertexShader: 'varying float h;varying vec3 n,v;void main(){h=uv.y;n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(p.xyz);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'uniform vec3 c;varying float h;varying vec3 n,v;void main(){float e=pow(abs(dot(n,v)),2.);gl_FragColor=vec4(c,e*h*h*.13);}',
    }));
    cone.position.set(x, (y - 0.1) / 2, z); g.add(cone);
    const l = new THREE.PointLight(th.light, 10, 7.5, 1.7); l.position.set(x, y - 0.3, z + 0.3); g.add(l);
  }
  posters(g, list) {
    list.forEach(([big, small, bg, accent, x, y, k = 1, tilt = 0], i) => {
      const m = plane(1.0 * k, 1.4 * k, new THREE.MeshStandardMaterial({ map: posterTex(big, small, bg, accent, 40 + i), roughness: 0.85 }), x, y, BACK - 0.02 - i * 0.002);
      m.rotation.z = tilt; g.add(m);
    });
  }
  // A plate-loaded barbell or a rack of dumbbells.
  dumbbells(g, metal, x, z, rows = 2) {
    const dark = std(0x1a1a1f, { metalness: 0.6, roughness: 0.38 }), n = 6;
    for (let r = 0; r < rows; r++) {
      const y = 0.45 + r * 0.45;
      g.add(box(2.3, 0.05, 0.42, metal, x, y, z));
      for (let i = 0; i < n; i++) {
        const px = x - 0.95 + i * 0.38, k = 0.075 + i * 0.008;
        for (const dz of [-0.13, 0.13]) { const d = cyl(k, 0.1, dark, px, y + 0.03 + k, z + dz, 14); d.rotation.x = Math.PI / 2; g.add(d); }
        const bar = cyl(0.018, 0.2, metal, px, y + 0.03 + k, z, 8); bar.rotation.x = Math.PI / 2; g.add(bar);
      }
    }
    for (const dx of [-1.15, 1.15]) g.add(box(0.06, 0.5 + rows * 0.45, 0.42, dark, x + dx, (0.5 + rows * 0.45) / 2, z));
  }
  bench(g, x, z, color) {
    const m = std(0x121215, { metalness: 0.5, roughness: 0.45 });
    g.add(box(1.7, 0.1, 0.42, std(color, { roughness: 0.55 }), x, 0.48, z));
    for (const dx of [-0.7, 0.7]) g.add(box(0.07, 0.44, 0.36, m, x + dx, 0.22, z));
  }
  dressNeighborhood(g, metal) {
    const lock = new THREE.MeshStandardMaterial({ map: lockerTex(), roughness: 0.6, metalness: 0.2 });
    for (let i = 0; i < 4; i++) { const b = box(0.55, 1.9, 0.5, [lock, lock, std(0x2a0d0e), std(0x2a0d0e), lock, lock], 7.1 - i * 0.57, 0.95, BACK - 0.3); g.add(b); }
    const rubber = std(0x101012, { roughness: 0.95 });
    for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.16, 12, 28), rubber); t.rotation.x = Math.PI / 2; t.position.set(-2.0 + i * 0.03, 0.17 + i * 0.3, 4.8); t.castShadow = true; g.add(t); }
    const lean = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.16, 12, 28), rubber); lean.position.set(-1.1, 0.56, 5.1); lean.rotation.x = -0.25; g.add(lean);
    this.bench(g, 3.6, 4.9, 0x4a3426);
    const towel = box(0.5, 0.02, 0.46, std(0xc9c4ba, { roughness: 1 }), 3.2, 0.545, 4.9); g.add(towel, box(0.5, 0.3, 0.02, std(0xc9c4ba, { roughness: 1 }), 3.2, 0.4, 4.67));
    const bucket = cyl(0.17, 0.32, metal, 2.35, 0.16, 4.7, 18); g.add(bucket);
    // A high barred window with the street's blue light.
    g.add(plane(1.9, 0.8, glow(0x35548f, 0.9), -3.2, 3.2, BACK - 0.01));
    for (let i = 0; i < 6; i++) g.add(box(0.035, 0.84, 0.03, std(0x0c0c0e), -4.05 + i * 0.34, 3.2, BACK - 0.04));
    g.add(box(2.0, 0.06, 0.06, std(0x0c0c0e), -3.2, 2.78, BACK - 0.04), box(2.0, 0.06, 0.06, std(0x0c0c0e), -3.2, 3.62, BACK - 0.04));
    this.posters(g, [['CUMA', 'GECE DÖVÜŞÜ', '#1b120e', '#a81c21', 4.1, 2.2, 1, 0.03], ['FİNAL', 'MAHALLE LİGİ', '#121419', '#9a7432', 5.25, 2.25, 1, -0.02], ['12 RAUNT', 'SERBEST GİRİŞ', '#20100f', '#5d1417', -0.5, 2.15, 0.9, -0.04]]);
    const pipe = cyl(0.07, HALF_W * 2, std(0x2b2320, { metalness: 0.5, roughness: 0.6 }), 0, 4.05, BACK - 0.2, 10); pipe.rotation.z = Math.PI / 2; g.add(pipe);
  }
  dressPro(g, metal) {
    // Mirror wall behind the mat and the rope, framed; it shows a dim gradient, not a real reflection.
    const mirror = canvasTex(512, 256, (c, w, h) => { const k = c.createLinearGradient(0, 0, w, h); k.addColorStop(0, '#3b414d'); k.addColorStop(0.45, '#15171c'); k.addColorStop(0.55, '#2c313b'); k.addColorStop(1, '#0d0e12'); c.fillStyle = k; c.fillRect(0, 0, w, h); });
    for (let i = 0; i < 3; i++) { g.add(plane(1.5, 1.35, new THREE.MeshStandardMaterial({ map: mirror, roughness: 0.15, metalness: 0.6 }), -1.9 + i * 1.56, 1.95, BACK - 0.02)); }
    g.add(box(4.75, 0.05, 0.05, metal, -0.34, 2.65, BACK - 0.03));
    this.dumbbells(g, metal, -0.2, BACK - 0.45, 2);
    this.bench(g, 3.4, 4.9, 0x7a1b1e);
    // Red light lines on the wall and the ceiling.
    for (const y of [2.95, 3.05]) g.add(box(4.4, 0.025, 0.03, glow(0xE1252B, 1.8), -5.5, y, BACK - 0.03));
    for (const x of [-6.2, 6.2]) g.add(box(0.05, 0.03, 9, glow(0xE1252B, 1.6), x, HEIGHT - 0.05, 0.5));
    // Speed bag platform on the left wall side.
    g.add(box(1.0, 0.07, 0.8, std(0x5a4632, { roughness: 0.6 }), 5.3, 2.15, 4.9), box(0.08, 2.4, 0.08, metal, 5.3, 1.2, 5.35));
    const sb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), std(0x7a1b1e, { roughness: 0.4 })); sb.scale.y = 1.45; sb.position.set(5.3, 1.88, 4.9); g.add(sb);
    this.posters(g, [['PRO', 'LİG GECESİ', '#101115', '#E1252B', 6.6, 2.3, 1.05]]);
  }
  dressCamp(g, metal) {
    // A full ring stands behind the stations.
    const canvasMat = std(0x26262c, { roughness: 0.9 }), gold = std(0xE8B04B, { metalness: 0.85, roughness: 0.28 });
    g.add(box(7.4, 0.5, 1.7, std(0x111114, { roughness: 0.8 }), 1.2, 0.25, 4.7), box(7.4, 0.04, 1.7, canvasMat, 1.2, 0.52, 4.7), box(7.4, 0.06, 0.02, gold, 1.2, 0.47, 3.84));
    for (const x of [-2.4, 4.8]) { g.add(cyl(0.07, 1.7, gold, x, 1.35, 4.0, 16)); for (const y of [0.98, 1.4, 1.82]) g.add(box(0.2, 0.24, 0.2, std(0x7a1b1e, { roughness: 0.5 }), x, y, 4.0)); }
    for (const [y, c] of [[0.98, 0xE8B04B], [1.4, 0xE8E6EE], [1.82, 0xE1252B]]) { const r = cyl(0.024, 7.2, std(c, { roughness: 0.45 }), 1.2, y, 4.0, 8); r.rotation.z = Math.PI / 2; g.add(r); }
    const cloth = (x, a, b) => g.add(plane(1.0, 2.5, new THREE.MeshStandardMaterial({ map: posterTex(a, b, '#1a0708', '#E8B04B', x * 7 + 60), roughness: 0.9 }), x, 3.0, BACK - 0.05));
    cloth(5.4, 'ALTIN', 'KEMER'); cloth(-2.6, '1', 'NUMARA');
    // The belts in a lit case.
    const cx = -5.6; g.add(box(2.2, 1.0, 0.4, std(0x0e0e11), cx, 1.95, BACK - 0.22), box(2.0, 0.03, 0.3, glow(0xfff0d0, 1.6), cx, 2.42, BACK - 0.3));
    for (const dx of [-0.5, 0.5]) { g.add(box(0.85, 0.16, 0.04, std(0x2a1712, { roughness: 0.5 }), cx + dx, 1.95, BACK - 0.45)); const p = cyl(0.19, 0.05, gold, cx + dx, 1.95, BACK - 0.48, 24); p.rotation.x = Math.PI / 2; g.add(p); }
    for (const x of [-6.6, 6.6]) g.add(box(0.05, 0.03, 9, glow(0xE8B04B, 1.4), x, HEIGHT - 0.05, 0.5));
  }
  overview() { this.camGoal.set(-1.2, 2.1, -4.6); this.lookGoal.set(-1.2, 1.05, 2.2); }
  // Frames a station. `side` leaves the right third and the bottom strip of the screen to the panel and the stat cards.
  frame(kind, side = true) {
    const s = STATIONS[kind], tall = kind !== 'weights';
    if (side) {
      const lx = s.look[0] - 1.55;
      this.lookGoal.set(lx, tall ? 0.72 : 0.45, s.look[2]);
      this.camGoal.set(lx + 0.25, tall ? 1.5 : 1.7, s.look[2] - 4.5);
    } else {
      this.lookGoal.set(s.look[0], s.look[1] - (tall ? 0 : 0.35), s.look[2]);
      this.camGoal.set(s.look[0], s.look[1] + 0.75, s.look[2] - 3.6);
    }
  }
  // Walks the fighter to the station of `kind`.
  goTo(kind, side = true) {
    this.frame(kind, side);
    if (this.station === kind) return;
    this.stopDrill();
    const s = STATIONS[kind];
    // Fresh in the room the fighter is already a step from the station, never still on the way from the door.
    if (!this.station && side) this.fighter.root.position.set(s.pos[0] + (kind === 'target' ? -0.9 : 0.9), 0, s.pos[1] - 0.5);
    this.station = kind;
    this.walk = { to: new THREE.Vector2(s.pos[0], s.pos[1]), yaw: s.yaw };
    this.fighter.release(0.1);
    this.fighter.setBase('Jog_Fwd_Loop', 1.1, 0.15);
  }
  get arrived() { return !this.walk; }
  // Drill pose. `auto` plays the station's clip by itself, like a short video.
  startDrill(kind, auto = false) {
    this.drillKind = kind; this.auto = auto; this.autoBeat = 0.35; this.ropeTheta = 0;
    const f = this.fighter;
    f.bareHands(kind === 'rope' || kind === 'weights');
    f.root.position.y = kind === 'rope' ? 0.03 : kind === 'weights' ? 0.037 : 0; // on the platform, on the mat
    if (kind === 'rope') {
      f.setBase('Gym_JumpRope', auto ? 1 : 0, 0.15);
      this.rope.visible = true;
    } else if (kind === 'weights') {
      f.setBase('Gym_PushUp', auto ? 1 : 0.4, 0.25);
    } else {
      f.setBase('Guard', 1, 0.15);
    }
  }
  stopDrill() {
    if (!this.fighter) return;
    this.drillKind = null; this.auto = false; this.fighter.root.position.y = 0;
    if (this.rope) this.rope.visible = false;
    this.fighter.bareHands(false);
    if (!this.walk) this.fighter.setBase('Mx_Idle', 1, 0.25);
  }
  // A judged tap on the station. grade: 'perfect' | 'good' | 'miss'.
  strike(grade) {
    const f = this.fighter, k = this.drillKind;
    if (k === 'bag' || k === 'target') {
      this.combo = (this.combo + 1) % 3;
      const [name, limb, kind, high] = k === 'target' ? (this.combo % 2 ? HITS[0] : HITS[1]) : HITS[this.combo];
      f.strike(name, 0.13, 0.16);
      f.motion.strikeAt(limb, 0.13, () => this.hitPoint(k, limb, high), kind);
      this.events.push({ at: this.t + 0.13, fn: () => this.land(k, grade, high, limb) });
    } else if (k === 'rope' && grade === 'miss') {
      f.hit('Mx_HitBody', false, false);
    }
  }
  // The place the glove goes to: the leather of the bag, the middle of the target or the coach's pad.
  hitPoint(k, limb, high) {
    const v = this.hitV || (this.hitV = new THREE.Vector3());
    if (k === 'bag') return this.bag.face(high, v);
    if (this.kind === 'neighborhood') return v.copy(this.board.position).setX(this.board.position.x - 0.04);
    this.coach.handWorld(limb === 'L' ? 'R' : 'L', v); v.x -= 0.1; return v;
  }
  land(k, grade, high, limb) {
    if (k === 'bag') { this.bag.punch(grade === 'perfect' ? 1.35 : grade === 'miss' ? 0.25 : 0.85, high, limb === 'L' ? 1 : -1); return; }
    if (grade === 'miss') return;
    if (this.kind === 'neighborhood') this.boardWob = grade === 'perfect' ? 0.25 : 0.14;
    else this.coach.motion.blow(new THREE.Vector3(1, 0, 0), grade === 'perfect' ? 0.4 : 0.25, 'straight');
  }
  // Rope phase from the drill's beats: the rope passes under the feet on each beat.
  setRope(t, beats) {
    let k = 0, prev = 0, next = beats.length ? beats[0] : 1;
    for (let i = 0; i < beats.length; i++) {
      if (beats[i] <= t) { k = i + 1; prev = beats[i]; next = i + 1 < beats.length ? beats[i + 1] : prev + 0.45; } else break;
    }
    // Before the first beat the rope makes one slow turn that ends at the feet.
    const frac = k === 0 ? t / Math.max(0.05, next) : (t - prev) / Math.max(0.05, next - prev);
    this.ropeHop = k + Math.min(1, frac);
    this.ropeTheta = Math.PI * 2 * frac;
  }
  setWeights(fill) { this.weightFill = fill; }
  activate(update) {
    view.scene = this.scene; view.camera = this.camera; view.visible = true;
    const d = this.camPos.distanceTo(this.look); view.look = this.film = { near: d + 1.2, far: d + 7, soft: 0.6, glow: 0.16, mood: [1.02, 1, 0.98, 1], hurt: 0 };
    this.camera.aspect = aspect(); this.camera.updateProjectionMatrix();
    renderer.setClearColor(0x050506, 1);
    view.update = (dt, rdt) => { this.update(dt); if (update) update(dt, rdt); };
  }
  // Stage position of a world point, for the drill overlay.
  project(v, W, H) {
    this.camera.updateMatrixWorld();
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H };
  }
  anchor(kind) {
    if (kind === 'bag') return new THREE.Vector3(this.bag.pivot.position.x, 1.45, this.bag.pivot.position.z);
    if (kind === 'target') return this.kind === 'neighborhood' ? this.board.position.clone() : new THREE.Vector3(STATIONS.target.pos[0] + 0.75, 1.4, STATIONS.target.pos[1]);
    const s = STATIONS[kind];
    return new THREE.Vector3(s.pos[0], kind === 'rope' ? 0.15 : 0.5, s.pos[1]);
  }
  update(dt) {
    this.t += dt;
    const f = this.fighter;
    if (!f) return;
    if (this.walk) {
      const p = new THREE.Vector2(f.root.position.x, f.root.position.z);
      const d = this.walk.to.clone().sub(p);
      const dist = d.length(), step = 2.4 * dt;
      if (dist <= step) {
        f.root.position.set(this.walk.to.x, 0, this.walk.to.y);
        f.face(this.walk.yaw);
        f.setBase('Mx_Idle', 1, 0.2);
        this.walk = null;
      } else {
        d.multiplyScalar(step / dist);
        f.root.position.x += d.x; f.root.position.z += d.y;
        f.face(Math.atan2(d.x, d.y));
      }
    }
    for (let i = this.events.length - 1; i >= 0; i--) if (this.t >= this.events[i].at) { const e = this.events.splice(i, 1)[0]; e.fn(); }
    const k = this.drillKind, ri = ropeTiming();
    if (k === 'rope' && ri) {
      const a = f.actions.Gym_JumpRope;
      if (this.auto) {
        if (a) this.ropeTheta = Math.PI * 2 * ((((a.time - ri.peak) / ri.period) % 1 + 1) % 1);
      } else if (a) {
        a.timeScale = 0;
        a.time = ((ri.peak + this.ropeHop * ri.period) % ri.dur + ri.dur) % ri.dur;
      }
    } else if (k === 'weights' && !this.auto) {
      const a = f.actions.Gym_PushUp;
      if (a) a.timeScale = 0.25 + this.weightFill * 1.6;
    } else if (this.auto && (k === 'target' || k === 'bag')) {
      this.autoBeat -= dt;
      if (this.autoBeat <= 0) { this.autoBeat = k === 'bag' && this.combo === 1 ? 0.8 : 0.42; this.strike('good'); }
    }
    f.update(dt);
    this.rope.update(f, this.ropeTheta);
    if (this.coach.root.visible) this.coach.update(dt);
    this.bag.update(dt);
    for (const b of this.extraBags) { b.update(dt); if (Math.random() < dt * 0.05) b.punch(0.3); }
    if (this.boardWob > 0) { this.boardWob = Math.max(0, this.boardWob - dt); this.board.rotation.z = Math.sin(this.boardWob * 60) * this.boardWob * 0.4; }
    const g = 1 - Math.exp(-dt * 3.2);
    this.camPos.lerp(this.camGoal, g); this.look.lerp(this.lookGoal, g);
    const sway = Math.sin(this.t * 0.35) * 0.05;
    this.camera.position.set(this.camPos.x + sway, this.camPos.y, this.camPos.z);
    this.camera.lookAt(this.look);
  }
}
