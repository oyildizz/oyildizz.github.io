// Body types. Every fighter shares a few ready-made bodies; these numbers turn them into different builds by swelling the
// muscles around the bones, and by moving the shoulders out. 1 = as drawn.
import * as THREE from 'three';

// chest, waist: [wide, deep]; arm: upper arm, fore: forearm; out: metres the shoulders move outwards; tall: whole body.
export const BUILDS = {
  athlete: { tall: 1, chest: [1.1, 1.1], waist: [0.99, 1], neck: 1.12, delt: 1.2, arm: 1.2, fore: 1.14, thigh: 1.12, calf: 1.12, out: 0.016, head: 0.96 },
  tank: { tall: 1.05, chest: [1.16, 1.2], waist: [1.2, 1.3], neck: 1.3, delt: 1.3, arm: 1.3, fore: 1.25, thigh: 1.26, calf: 1.2, out: 0.035, head: 0.95 },
  brawler: { tall: 0.98, chest: [1.2, 1.2], waist: [1.04, 1.06], neck: 1.3, delt: 1.4, arm: 1.42, fore: 1.3, thigh: 1.24, calf: 1.2, out: 0.035, head: 0.95 },
  tall: { tall: 1.09, chest: [1.05, 1.02], waist: [0.94, 0.96], neck: 1.05, delt: 1.12, arm: 1.08, fore: 1.06, thigh: 1.02, calf: 1.04, out: 0.02, head: 0.92 },
  quick: { tall: 0.97, chest: [1.04, 1.04], waist: [0.96, 0.98], neck: 1.04, delt: 1.12, arm: 1.12, fore: 1.1, thigh: 1.08, calf: 1.1, out: 0.008, head: 0.99 },
  champion: { tall: 1.09, chest: [1.18, 1.16], waist: [1.02, 1.02], neck: 1.24, delt: 1.36, arm: 1.34, fore: 1.24, thigh: 1.2, calf: 1.18, out: 0.036, head: 0.93 },
};

const shapes = new Map();
const bell = (t, c, w) => Math.exp(-((t - c) * (t - c)) / (w * w));
function shape(mesh, kind) {
  const src = mesh.geometry, key = src.uuid + kind;
  if (shapes.has(key)) return shapes.get(key);
  const B = BUILDS[kind], sk = mesh.skeleton, P = src.attributes.position, I = src.attributes.skinIndex, W = src.attributes.skinWeight;
  const toBind = mesh.bindMatrix, back = toBind.clone().invert(), m = new THREE.Matrix4();
  const rest = sk.bones.map((b, i) => new THREE.Vector3().setFromMatrixPosition(m.copy(sk.boneInverses[i]).invert()));
  const next = sk.bones.map((b, i) => { const c = b.children.find((x) => sk.bones.includes(x)); return c ? rest[sk.bones.indexOf(c)] : null; });
  const name = sk.bones.map((b) => b.name.replace('DEF-', ''));
  const out = new Float32Array(P.count * 3), p = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i).applyMatrix4(toBind); d.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k); if (w < 0.01) continue;
      const j = I.getComponent(i, k), n = name[j], o = rest[j];
      let g = 0;
      if (/^spine|^hips|^shoulder/.test(n)) {
        // The trunk swells sideways and in depth around the line of the back; more at the chest, less at the belt.
        const y = p.y, up = THREE.MathUtils.smoothstep(y, 1.08, 1.32), hip = 1 - THREE.MathUtils.smoothstep(y, 0.8, 0.98);
        const wide = THREE.MathUtils.lerp(B.waist[0], B.chest[0], up) - 1, deep = THREE.MathUtils.lerp(B.waist[1], B.chest[1], up) - 1, f = 1 - 0.6 * hip;
        d.x += w * p.x * wide * f; d.z += w * (p.z + 0.01) * deep * f;
        if (/^shoulder/.test(n)) { d.y += w * (B.neck - 1) * 0.07; } // the slope from the neck to the shoulder
        continue;
      }
      if (n === 'neck') { const s = bell(p.y, 1.5, 0.09); d.x += w * p.x * (B.neck - 1) * s; d.z += w * (p.z + 0.02) * (B.neck - 1) * s; continue; }
      const e = next[j]; if (!e) continue;
      a.copy(e).sub(o); const len = a.length(); a.normalize(); c.copy(p).sub(o); const t = c.dot(a) / len; c.addScaledVector(a, -t * len);
      if (/^upper_arm/.test(n)) g = (B.delt - 1) * bell(t, 0.12, 0.28) + (B.arm - 1) * bell(t, 0.52, 0.3);
      else if (/^forearm/.test(n)) g = (B.fore - 1) * bell(t, 0.28, 0.34);
      else if (/^thigh/.test(n)) g = (B.thigh - 1) * bell(t, 0.42, 0.36);
      else if (/^shin/.test(n)) g = (B.calf - 1) * bell(t, 0.32, 0.3);
      d.addScaledVector(c, w * g);
    }
    p.add(d).applyMatrix4(back); out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z;
  }
  const g = src.clone(); g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  shapes.set(key, g);
  return g;
}

export function applyBuild(fighter, kind) {
  const B = BUILDS[kind]; if (!B) return;
  fighter.body.updateMatrixWorld(true);
  fighter.body.traverse((o) => { if (o.isSkinnedMesh) o.geometry = shape(o, kind); });
  const b = fighter.bones, v = new THREE.Vector3(), r = new THREE.Vector3();
  for (const s of ['L', 'R']) {
    // Out to the side, whatever way the bone's own axes point.
    const arm = b['DEF-upper_arm' + s]; arm.getWorldPosition(v); fighter.root.getWorldPosition(r);
    v.x += Math.sign(v.x - r.x) * B.out; arm.parent.worldToLocal(v); arm.position.copy(v);
  }
  b['DEF-head'].scale.setScalar(B.head);
  fighter.body.scale.multiplyScalar(B.tall);
  fighter.tall = B.tall;
}
