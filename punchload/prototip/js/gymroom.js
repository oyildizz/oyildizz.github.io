// Gym interiors: a 3D room per gym, equipment per stat and the fighter training at it.
import { THREE, view, renderer, makeFighter, loadTex, clips } from './engine.js';

// Shared station layout. The camera looks down +z, so screen right is -x.
// pos: where the fighter stands; yaw: the way the fighter faces (0 = +z, PI = toward the camera).
const STATIONS = {
  bag: { pos: [-3.0, 2.5], yaw: -Math.PI / 2, look: [-3.4, 1.2, 2.5] },
  rope: { pos: [-0.7, 1.6], yaw: Math.PI, look: [-0.7, 1.0, 1.6] },
  weights: { pos: [1.5, 2.2], yaw: Math.PI, look: [1.5, 0.8, 2.2] },
  target: { pos: [3.2, 2.5], yaw: Math.PI / 2, look: [3.6, 1.3, 2.5] },
};
export const STATION_KINDS = Object.keys(STATIONS);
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
    const g = c.createRadialGradient(r() * w, r() * h, 2, r() * w, r() * h, 60 + r() * 90);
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

// Theme per gym.
const THEMES = {
  neighborhood: { wall: 'brick', floor: '#3a3532', stripe: 0xC9761E, bag: 0xA8262A, light: 0xffe3b8, ambient: 0.5, ropeColor: 0xE8B04B, mat: 0x23415e, sign: ['MAHALLE', 'SALONU'] },
  pro: { wall: 'panel', floor: 'rubber', stripe: 0xE1252B, bag: 0x1c1c21, light: 0xf2f4ff, ambient: 0.6, ropeColor: 0xE1252B, mat: 0x1d1d22, sign: ['PRO', 'SALON'] },
  camp: { wall: 'dark', floor: 'rubber', stripe: 0xE8B04B, bag: 0x7a1b1e, light: 0xfff0d8, ambient: 0.4, ropeColor: 0xE8B04B, mat: 0x2a2208, sign: ['ŞAMPİYON', 'KAMPI'] },
};

class Bag {
  constructor(color, leather, x, z, top = 3.8) {
    this.pivot = new THREE.Group(); this.pivot.position.set(x, top, z);
    const chain = cyl(0.012, top - 2.05, std(0x8a8a90, { metalness: 0.8, roughness: 0.35 }), 0, -(top - 2.05) / 2, 0, 6);
    const body = cyl(0.24, 1.15, std(color, { map: leather || null, roughness: 0.55 }), 0, -(top - 1.45), 0, 28);
    const cap = cyl(0.245, 0.08, std(0x111114), 0, -(top - 2.03), 0, 28);
    const band = cyl(0.246, 0.06, std(0x0d0d10), 0, -(top - 1.0), 0, 28);
    this.pivot.add(chain, body, cap, band);
    this.angle = 0; this.vel = 0;
  }
  punch(force) { this.vel -= force; }
  update(dt) {
    this.vel += (-this.angle * 26 - this.vel * 2.4) * dt;
    this.angle += this.vel * dt;
    this.pivot.rotation.z = this.angle;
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
    const reach = (L.y + R.y) / 2 + 0.04;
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

export class GymRoom {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 60);
    this.kind = null; this.room = null; this.fighter = null; this.coach = null; this.fighterKey = '';
    this.camPos = new THREE.Vector3(0, 2.6, -5.4); this.look = new THREE.Vector3(0, 1.25, 2.2);
    this.camGoal = this.camPos.clone(); this.lookGoal = this.look.clone();
    this.walk = null; this.station = null; this.t = 0;
    this.events = []; this.ropeTheta = 0; this.ropeHop = 0; this.drillKind = null; this.auto = false;
    this.rope = null; this.bag = null; this.board = null; this.boardWob = 0; this.extraBags = [];
    this.near = false; this.autoBeat = 0; this.combo = 0; this.weightFill = 0;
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
      this.coach = await makeFighter('Coach', { glove: 0x24222B });
      this.scene.add(this.coach.root);
    }
    const st = STATIONS.target;
    this.coach.root.visible = kind !== 'neighborhood';
    this.coach.root.position.set(st.pos[0] + 1.0, 0, st.pos[1]);
    this.coach.face(-Math.PI / 2, true);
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
  coachGuard() { if (this.coach) this.coach.guard(true); }
  async build(kind) {
    if (this.room) { this.scene.remove(this.room); this.room.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.kind = kind;
    const th = THEMES[kind];
    const g = new THREE.Group(); this.room = g; this.scene.add(g);
    const leather = await loadTex('./img/Leather025_c.jpg', true, 2);
    const metal = std(0x9a9aa3, { metalness: 0.85, roughness: 0.3 });
    this.scene.background = new THREE.Color(0x050506);
    this.scene.fog = new THREE.Fog(0x050506, 12, 26);
    // Lights.
    g.add(new THREE.HemisphereLight(th.light, 0x140a08, th.ambient));
    const key = new THREE.SpotLight(th.light, 140, 18, Math.PI / 3, 0.5, 1.5);
    key.position.set(0, 4.6, -0.5); key.target.position.set(0, 0, 2.4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005;
    g.add(key, key.target);
    for (const x of [-3.6, 0, 3.6]) {
      const l = new THREE.PointLight(th.light, 9, 9, 1.6); l.position.set(x, 3.6, 2.2); g.add(l);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(th.light).multiplyScalar(1.4) }));
      tube.position.set(x, 3.95, 2.2); g.add(tube);
    }
    const rim = new THREE.DirectionalLight(kind === 'camp' ? 0xE8B04B : 0xff2a2a, kind === 'neighborhood' ? 0.6 : 1.2);
    rim.position.set(-4, 3, 6); g.add(rim);
    // Shell: floor, back wall, side walls, ceiling.
    const floorMat = th.floor === 'rubber' ? std(0xffffff, { map: rubberTex(), roughness: 0.9 }) : std(0xffffff, { map: concreteTex(th.floor, 21), roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 10), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.5); floor.receiveShadow = true; g.add(floor);
    const wallMat = th.wall === 'brick' ? std(0xffffff, { map: brickTex(), roughness: 0.92 })
      : th.wall === 'panel' ? std(0xffffff, { map: panelTex('#2b2c31', '#1c1d21'), roughness: 0.8 })
        : std(0xffffff, { map: concreteTex('#141416', 31), roughness: 0.95 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.4), wallMat); back.position.set(0, 2.2, 4.6); back.rotation.y = Math.PI; back.receiveShadow = true; g.add(back);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.4), wallMat.clone()); side.position.set(sx * 6.4, 2.2, 0.5); side.rotation.y = -sx * Math.PI / 2; side.receiveShadow = true; g.add(side);
    }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(13, 10), std(0x0b0b0d)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 4.0, 0.5); g.add(ceil);
    // Stripe on the back wall and a sign.
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(13, 0.32), new THREE.MeshStandardMaterial({ color: th.stripe, roughness: 0.6 }));
    stripe.position.set(0, 1.55, 4.58); stripe.rotation.y = Math.PI; g.add(stripe);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: textTex([th.sign.join(' ')], { size: 130, accent: kind === 'camp' ? '#E8B04B' : '#E1252B' }) }));
    sign.position.set(-0.7, 2.95, 4.55); sign.rotation.y = Math.PI; g.add(sign);
    // Station props.
    this.bag = new Bag(th.bag, leather, STATIONS.bag.pos[0] - 0.62, STATIONS.bag.pos[1]);
    g.add(this.bag.pivot);
    this.extraBags = [];
    for (const [x, z, c] of kind === 'pro' ? [[-5.2, 3.6, 0x1c1c21], [4.9, 3.7, 0x1c1c21]] : [[-5.2, 3.6, th.bag], [5.0, 3.8, 0x232327]]) {
      const b = new Bag(c, leather, x, z); g.add(b.pivot); this.extraBags.push(b);
    }
    this.rope = new Rope(th.ropeColor); g.add(this.rope.group);
    const mat = box(0.95, 0.03, 2.1, std(th.mat, { roughness: 0.9 }), STATIONS.weights.pos[0], 0.015, STATIONS.weights.pos[1] + 0.55); g.add(mat);
    // Wall target (neighborhood) on a stand.
    const t = STATIONS.target;
    this.board = new THREE.Group(); this.board.position.set(t.pos[0] + 0.78, 1.42, t.pos[1]);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 32), [std(0x2a2a2e), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.7 }), std(0x2a2a2e)]);
    disc.rotation.z = Math.PI / 2; disc.castShadow = true; this.board.add(disc);
    const pole = cyl(0.025, 1.42, metal, 0.05, -0.71, 0, 8); this.board.add(pole);
    const foot = cyl(0.22, 0.04, std(0x18181b), 0.05, -1.4, 0, 16); this.board.add(foot);
    g.add(this.board);
    // Dressing per gym.
    if (kind === 'neighborhood') {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 12, 28), std(0x141416, { roughness: 0.95 }));
      tire.position.set(5.4, 0.59, 3.9); tire.rotation.y = 0.4; tire.castShadow = true; g.add(tire);
      g.add(box(1.6, 0.08, 0.4, std(0x4a3426), -4.6, 0.45, 4.0), box(0.06, 0.45, 0.35, metal, -5.3, 0.22, 4.0), box(0.06, 0.45, 0.35, metal, -3.9, 0.22, 4.0));
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.4), new THREE.MeshStandardMaterial({ map: textTex(['GECE', 'DÖVÜŞÜ', 'CUMA'], { w: 512, h: 720, size: 120, bg: '#1b120e' }), roughness: 0.9 }));
      poster.position.set(2.6, 2.6, 4.57); poster.rotation.y = Math.PI; g.add(poster);
    } else if (kind === 'pro') {
      // Weight rack and a mirror wall.
      const rack = new THREE.Group(); rack.position.set(4.6, 0, 3.9);
      rack.add(box(1.8, 0.06, 0.4, metal, 0, 0.5, 0), box(1.8, 0.06, 0.4, metal, 0, 1.0, 0), box(0.06, 1.1, 0.4, metal, -0.9, 0.55, 0), box(0.06, 1.1, 0.4, metal, 0.9, 0.55, 0));
      for (let i = 0; i < 5; i++) for (const y of [0.6, 1.1]) rack.add(cyl(0.06 + i * 0.008, 0.3, std(0x2a2a30, { metalness: 0.6, roughness: 0.4 }), -0.7 + i * 0.35, y, 0, 12));
      g.add(rack);
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.2), new THREE.MeshStandardMaterial({ color: 0x5a6270, metalness: 0.9, roughness: 0.12 }));
      mirror.position.set(1.8, 1.5, 4.56); mirror.rotation.y = Math.PI; g.add(mirror);
      g.add(box(3.7, 0.06, 0.06, metal, 1.8, 2.63, 4.54), box(3.7, 0.06, 0.06, metal, 1.8, 0.37, 4.54));
    } else {
      // Ring edge along the back wall, gold light and banners.
      const ring = new THREE.Group(); ring.position.set(0, 0, 4.0);
      ring.add(box(10, 0.55, 1.2, std(0x15141a, { roughness: 0.85 }), 0, 0.275, 0));
      for (const x of [-5, 5]) ring.add(box(0.22, 1.9, 0.22, std(0xE8B04B, { metalness: 0.5, roughness: 0.35 }), x, 1.5, -0.5));
      for (const [y, c] of [[0.95, 0xE8B04B], [1.35, 0xE8E6EE], [1.75, 0x24222B]]) {
        const r = cyl(0.03, 10, std(c, { roughness: 0.5 }), 0, y, -0.5, 8); r.rotation.z = Math.PI / 2; ring.add(r);
      }
      g.add(ring);
      for (const x of [-4.5, 4.5]) {
        const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.4), new THREE.MeshStandardMaterial({ color: 0x7a1b1e, roughness: 0.8 }));
        ban.position.set(x, 2.6, 4.55); ban.rotation.y = Math.PI; g.add(ban);
      }
      const gold = new THREE.SpotLight(0xE8B04B, 60, 12, Math.PI / 5, 0.6, 1.4); gold.position.set(0, 3.9, 0.5); gold.target.position.set(0, 0, 2.2); g.add(gold, gold.target);
    }
  }
  overview() { this.camGoal.set(0, 2.6, -5.4); this.lookGoal.set(0, 1.25, 2.2); }
  // Frames a station; `side` moves it to the left half of the screen while the panel covers the right.
  frame(kind, side = true) {
    const s = STATIONS[kind];
    const lx = s.look[0] - (side ? 1.3 : 0);
    const low = kind === 'weights' ? -0.35 : 0;
    this.lookGoal.set(lx, s.look[1] + low, s.look[2]);
    this.camGoal.set(lx, s.look[1] + 0.75, s.look[2] - 3.6);
  }
  // Walks the fighter to the station of `kind`.
  goTo(kind, side = true) {
    this.frame(kind, side);
    if (this.station === kind) return;
    this.stopDrill();
    this.station = kind;
    const s = STATIONS[kind];
    this.walk = { to: new THREE.Vector2(s.pos[0], s.pos[1]), yaw: s.yaw };
    this.fighter.release(0.1);
    this.fighter.setBase('Jog_Fwd_Loop', 1.1, 0.15);
  }
  get arrived() { return !this.walk; }
  // Drill pose. `auto` plays the station's clip by itself, like a short video.
  startDrill(kind, auto = false) {
    this.drillKind = kind; this.auto = auto; this.autoBeat = 0.35; this.ropeTheta = 0;
    const f = this.fighter;
    for (const gl of f.gloves) gl.visible = !(kind === 'rope' || kind === 'weights');
    if (kind === 'rope') {
      f.setBase('Gym_JumpRope', auto ? 1 : 0, 0.15);
      this.rope.visible = true;
    } else if (kind === 'weights') {
      f.setBase('Gym_PushUp', auto ? 1 : 0.4, 0.25);
    } else if (kind === 'bag' && auto) {
      f.setBase('Gym_PunchBag', 1, 0.2);
    } else {
      f.setBase('Mx_Idle', 1, 0.15);
    }
  }
  stopDrill() {
    if (!this.fighter) return;
    this.drillKind = null; this.auto = false;
    if (this.rope) this.rope.visible = false;
    for (const gl of this.fighter.gloves) gl.visible = true;
    if (!this.walk) this.fighter.setBase('Mx_Idle', 1, 0.25);
  }
  // A judged tap on the station. grade: 'perfect' | 'good' | 'miss'.
  strike(grade) {
    const f = this.fighter, k = this.drillKind;
    if (k === 'bag' || k === 'target') {
      this.combo = (this.combo + 1) % 3;
      const name = k === 'target' ? (this.combo % 2 ? 'Mx_Jab' : 'Mx_Cross') : ['Mx_Jab', 'Mx_Cross', 'Mx_Hook'][this.combo];
      f.strike(name, 0.11, 0.12);
      this.events.push({ at: this.t + 0.11, fn: () => this.land(k, grade) });
    } else if (k === 'rope' && grade === 'miss') {
      f.hit('Mx_HitBody', false, false);
    }
  }
  land(k, grade) {
    if (grade === 'miss') return;
    if (k === 'bag') this.bag.punch(grade === 'perfect' ? 1.5 : 0.85);
    else if (this.kind === 'neighborhood') this.boardWob = grade === 'perfect' ? 0.25 : 0.14;
    else { this.coach.hit('Mx_HitBody', false, false); this.events.push({ at: this.t + 0.3, fn: () => this.coachGuard() }); }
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
    this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix();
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
    if (kind === 'target') return this.kind === 'neighborhood' ? this.board.position.clone() : new THREE.Vector3(STATIONS.target.pos[0] + 0.7, 1.4, STATIONS.target.pos[1]);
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
    } else if (this.auto && (k === 'target' || (k === 'bag' && !clips.Gym_PunchBag))) {
      this.autoBeat -= dt;
      if (this.autoBeat <= 0) { this.autoBeat = 0.55; this.strike('good'); }
    }
    f.update(dt);
    // The bag swings when a glove comes close to it (clip punches and tap punches alike).
    if (k === 'bag') {
      const bp = this.bag.pivot.position;
      let close = false;
      for (const side of ['L', 'R']) {
        const h = f.handWorld(side, new THREE.Vector3());
        if (Math.hypot(h.x - bp.x, h.z - bp.z) < 0.36 && h.y > 0.9) close = true;
      }
      if (close && !this.near && this.auto) this.bag.punch(1.0);
      this.near = close;
    }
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
