// Body types. These numbers turn a fighter's own body into different builds by swelling the
// muscles around the bones, and by moving the shoulders out. 1 = as drawn.
import * as THREE from 'three';

// chest, waist: [wide, deep]; arm: upper arm, fore: forearm; out: metres the shoulders move outwards; tall: whole body.
export const BUILDS = {
  athlete: { tall: 1.05 },
  tank: { tall: 1.08, chest: [1.08, 1.12], waist: [1.13, 1.24], neck: 1.14, delt: 1.1, arm: 1.12, fore: 1.1, thigh: 1.12, calf: 1.08, out: 0.014, head: 0.99 },
  brawler: { tall: 1.03, chest: [1.08, 1.08], waist: [1.02, 1.04], neck: 1.12, delt: 1.16, arm: 1.18, fore: 1.14, thigh: 1.1, calf: 1.08, out: 0.016, head: 0.99 },
  tall: { tall: 1.13, chest: [0.97, 0.95], waist: [0.94, 0.95], neck: 0.98, delt: 0.96, arm: 0.94, fore: 0.96, thigh: 0.94, calf: 0.97, out: 0, head: 0.95 },
  quick: { tall: 1.01, chest: [0.94, 0.93], waist: [0.93, 0.93], neck: 0.95, delt: 0.93, arm: 0.9, fore: 0.94, thigh: 0.93, calf: 0.96, out: -0.006, head: 1 },
  champion: { tall: 1.12, chest: [1.06, 1.05], waist: [1, 1], neck: 1.08, delt: 1.1, arm: 1.1, fore: 1.08, thigh: 1.05, calf: 1.05, out: 0.012, head: 0.97 },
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
  if (!B.chest) { fighter.body.scale.multiplyScalar(B.tall); fighter.tall = B.tall; return; } // as drawn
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
