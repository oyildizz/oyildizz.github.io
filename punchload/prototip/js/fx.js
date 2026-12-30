// Particles for the reward screens, on one canvas: coins, sparks, rings, dust, embers and paper strips.
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Counts "+600" up from zero; returns a function that finishes it at once.
export function countUp(el, to, ms) {
  const end = el.textContent, t0 = performance.now(), fmt = (n) => '+' + n.toLocaleString('tr-TR');
  let on = true;
  const tick = (t) => {
    if (!on) return;
    const k = Math.min(1, (t - t0) / ms);
    if (k >= 1) { on = false; el.textContent = end; return; }
    el.textContent = fmt(Math.round(to * (1 - (1 - k) ** 3))); requestAnimationFrame(tick);
  };
  el.textContent = fmt(0); requestAnimationFrame(tick);
  return () => { if (on) { on = false; el.textContent = end; } };
}

const MAX = 420, R = Math.random;
export class Fx {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.list = []; this.ember = null; this.live = true;
    const scale = Math.min(2, (canvas.getBoundingClientRect().width / canvas.clientWidth || 1) * Math.min(2, devicePixelRatio || 1));
    this.w = canvas.clientWidth; this.h = canvas.clientHeight; canvas.width = this.w * scale; canvas.height = this.h * scale; this.scale = scale;
    let last = performance.now();
    const loop = (t) => { if (!this.live || !canvas.isConnected) return; this.step(Math.min(0.04, (t - last) / 1000)); last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  stop() { this.live = false; }
  add(p) { if (this.list.length < MAX) this.list.push(Object.assign({ t: 0, vx: 0, vy: 0, grav: 0, drag: 0, r: 3, rot: R() * 6, spin: (R() - 0.5) * 14 }, p)); }
  burst(x, y, n, color, speed, up = false) {
    for (let i = 0; i < n; i++) { const a = up ? -Math.PI * (0.1 + 0.8 * R()) : R() * Math.PI * 2, v = speed * (0.35 + 0.65 * R()); this.add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav: 340, drag: 1.6, life: 0.45 + R() * 0.45, r: 1.4 + R() * 2.2, color: R() < 0.3 ? '#fff' : color }); }
  }
  coins(x, y, n) {
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 1.5, v = 300 + R() * 360; this.add({ kind: 'coin', x: x + (R() - 0.5) * 90, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav: 820, life: 1.5, r: 6 + R() * 6 }); }
  }
  confetti(x, y, color, n, up = false) {
    for (let i = 0; i < n; i++) { const a = up ? -Math.PI / 2 + (R() - 0.5) * 0.9 : R() * Math.PI * 2, v = (up ? 420 : 200) * (0.4 + R()); this.add({ kind: 'paper', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav: 260, drag: 1.7, life: 1.5 + R() * 0.9, r: 3 + R() * 4, color: [color, '#fff', color, '#E1252B'][i % 4] }); }
  }
  dust(x, y, n) { for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.add({ kind: 'dust', x: x + s * R() * 90, y: y - R() * 8, vx: s * (60 + R() * 190), vy: -R() * 46, drag: 2.4, life: 0.6 + R() * 0.5, r: 12 + R() * 20 }); } }
  ring(x, y, size, color, flat) { this.add({ kind: 'ring', x, y, r: size, flat, color, life: 0.5 }); }
  // Light runs together into one point before a rare reward.
  gather(x, y, color, sec) { for (let i = 0; i < 44; i++) { const a = R() * Math.PI * 2, d = 120 + R() * 170; this.add({ kind: 'in', x, y, a, d, color, t: -R() * sec * 0.55, life: sec * 0.45, r: 1.5 + R() * 2 }); } }
  embers(color) { this.ember = color; }
  step(dt) {
    const { g, w, h } = this;
    if (this.ember && R() < dt * 26) this.add({ kind: 'spark', x: R() * w, y: h + 6, vx: (R() - 0.5) * 24, vy: -40 - R() * 70, life: 2.4 + R() * 2, r: 0.8 + R() * 1.6, color: this.ember, soft: true });
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0); g.clearRect(0, 0, w, h);
    let n = 0;
    for (const p of this.list) {
      p.t += dt;
      if (p.t >= p.life) continue;
      this.list[n++] = p;
      if (p.t < 0) continue;
      const k = p.t / p.life, slow = Math.max(0, 1 - p.drag * dt);
      p.vx *= slow; p.vy = p.vy * slow + p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
      g.globalAlpha = p.soft ? Math.sin(k * Math.PI) * 0.7 : 1 - k * k;
      if (p.kind === 'spark') { g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.r * (p.soft ? 1 : 1 - k * 0.6), 0, 7); g.fill(); }
      else if (p.kind === 'in') { const d = p.d * (1 - k * k); g.fillStyle = p.color; g.globalAlpha = k; g.beginPath(); g.arc(p.x + Math.cos(p.a + k) * d, p.y + Math.sin(p.a + k) * d, p.r, 0, 7); g.fill(); }
      else if (p.kind === 'ring') { const e = 1 - (1 - k) ** 3; g.globalAlpha = 1 - k; g.strokeStyle = p.color; g.lineWidth = 1 + 9 * (1 - k); g.beginPath(); g.ellipse(p.x, p.y, p.r * e, p.r * e * p.flat, 0, 0, 7); g.stroke(); }
      else if (p.kind === 'dust') { g.globalAlpha = 0.16 * (1 - k); g.fillStyle = '#c9c4bd'; g.beginPath(); g.arc(p.x, p.y, p.r * (0.5 + k), 0, 7); g.fill(); }
      else {
        const coin = p.kind === 'coin', turn = Math.cos(p.rot);
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot * 0.35);
        if (coin) { g.fillStyle = '#9a5f12'; g.beginPath(); g.ellipse(1.4, 1, p.r * Math.max(0.16, Math.abs(turn)), p.r, 0, 0, 7); g.fill(); g.fillStyle = turn > 0 ? '#ffd467' : '#e8a732'; g.beginPath(); g.ellipse(0, 0, p.r * Math.max(0.12, Math.abs(turn)), p.r, 0, 0, 7); g.fill(); g.fillStyle = '#fff0b8'; g.globalAlpha *= 0.6; g.beginPath(); g.ellipse(-p.r * 0.2 * turn, -p.r * 0.25, p.r * 0.35 * Math.abs(turn), p.r * 0.35, 0, 0, 7); g.fill(); }
        else { g.fillStyle = p.color; g.scale(1, turn); g.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2); }
        g.restore();
      }
    }
    this.list.length = n; g.globalAlpha = 1;
  }
}
