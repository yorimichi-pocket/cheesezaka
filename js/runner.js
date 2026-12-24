// 追っ手: 滑らかな人体を作り、骨で動かす
import * as T from '../vendor/three.min.js?v=7e4159da';
import { mesh, smin, cone, ell, wrapMat, noise, mix, smooth, clamp } from './sculpt.js?v=7e4159da';

// 基本姿勢の関節位置(正面は -z)
const J = { hips: [0, 0.95, 0], chest: [0, 1.2, 0], head: [0, 1.52, 0] };
for (const [n, d] of [['L', -1], ['R', 1]]) Object.assign(J, {
  ['arm' + n]: [d * 0.185, 1.415, 0], ['fore' + n]: [d * 0.375, 1.215, 0], ['hand' + n]: [d * 0.545, 1.035, 0],
  ['leg' + n]: [d * 0.095, 0.91, 0], ['shin' + n]: [d * 0.11, 0.49, 0], ['foot' + n]: [d * 0.115, 0.085, 0.02],
});
const PARENT = { chest: 'hips', head: 'chest', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
const NAMES = Object.keys(J);
const TIP = { hips: [0, 1.1, 0], chest: [0, 1.42, 0], head: [0, 1.72, 0], handL: [-0.62, 0.955, 0], handR: [0.62, 0.955, 0], footL: [-0.12, 0.04, -0.16], footR: [0.12, 0.04, -0.16], armL: J.foreL, armR: J.foreR, foreL: J.handL, foreR: J.handR, legL: J.shinL, legR: J.shinR, shinL: J.footL, shinR: J.footR };

function weigh(g, names, k = 5) {
  const p = g.attributes.position, si = [], sw = [];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const w = names.map((n) => [NAMES.indexOf(n), Math.pow(1 / (Math.max(0, cone(v, J[n], TIP[n], 0, 0)) + 0.012), k)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    while (w.length < 4) w.push([0, 0]);
    const t = w.reduce((a, b) => a + b[1], 0);
    si.push(...w.map((q) => q[0])); sw.push(...w.map((q) => q[1] / t));
  }
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4));
  return g;
}
const mir = (p) => [-Math.abs(p[0]), p[1], p[2]]; // 左右対称

let GEO = null;
function build() {
  const shirt = (p) => {
    const q = mir(p);
    let d = ell(p, [0, 1.3, 0.005], [0.185, 0.23, 0.128]);
    d = smin(d, ell(p, [0, 1.06, 0], [0.158, 0.2, 0.118]), 0.12);
    d = smin(d, cone(q, [-0.07, 1.44, 0.01], [-0.18, 1.41, 0.005], 0.06, 0.072), 0.08);
    d = smin(d, cone(q, J.armL, [-0.315, 1.279, 0], 0.07, 0.069), 0.05);
    d = Math.max(d, -(p[1] - 0.93), (-q[0] * 0.69 - q[1] * 0.725) * 1 + 0.695); // 裾と袖口
    return d - 0.006 * Math.sin(p[1] * 46 + Math.sin(p[0] * 17) * 2 + p[2] * 11) * smooth(1.32, 1.0, p[1]);
  };
  const pants = (p) => {
    const q = mir(p);
    let d = ell(p, [0, 0.95, 0.008], [0.152, 0.13, 0.122]);
    d = smin(d, cone(q, J.legL, J.shinL, 0.092, 0.064), 0.05);
    d = Math.min(d, 9); d = smin(d, cone(q, J.shinL, [-0.115, 0.12, 0.018], 0.066, 0.055), 0.03);
    d = smin(d, ell(q, [-0.112, 0.33, 0.03], [0.058, 0.12, 0.06]), 0.05);
    return Math.max(d, 0.115 - p[1]) - 0.004 * Math.sin(p[1] * 70 + p[0] * 20) * (smooth(0.4, 0.5, p[1]) - smooth(0.52, 0.62, p[1]) + smooth(0.24, 0.12, p[1]));
  };
  const skin = (p) => {
    const q = mir(p);
    let d = ell(p, [0, 1.665, -0.004], [0.083, 0.112, 0.1]);
    d = smin(d, ell(p, [0, 1.605, -0.035], [0.056, 0.055, 0.058]), 0.05); // あご
    d = smin(d, cone(p, [0, 1.665, -0.098], [0, 1.638, -0.112], 0.008, 0.014), 0.02); // 鼻
    d = smin(d, ell(q, [-0.086, 1.655, 0.008], [0.012, 0.03, 0.019]), 0.012); // 耳
    d = smin(d, cone(p, [0, 1.42, 0.012], [0, 1.58, 0.004], 0.056, 0.051), 0.04);
    let a = cone(q, [-0.27, 1.326, 0], J.foreL, 0.052, 0.043);
    a = smin(a, cone(q, J.foreL, J.handL, 0.047, 0.03), 0.03);
    a = smin(a, ell(q, [-0.58, 0.998, -0.004], [0.036, 0.042, 0.03]), 0.03);
    for (let i = 0; i < 4; i++) a = smin(a, cone(q, [-0.59, 0.99, -0.026 + i * 0.0175], [-0.645 + Math.abs(i - 1.4) * 0.006, 0.928, -0.03 + i * 0.02], 0.0105, 0.0085), 0.008);
    a = smin(a, cone(q, [-0.565, 1.01, -0.025], [-0.585, 0.965, -0.062], 0.013, 0.0095), 0.012);
    return Math.min(d, a);
  };
  const hair = (p) => {
    const n = noise(p[0] * 60 + 50, p[1] * 22, p[2] * 60 + 50) * 0.012;
    const d = ell(p, [0, 1.69, 0.012], [0.097, 0.108, 0.11]) - n;
    return Math.max(d, 1.7 - p[1] - 0.115 * smooth(-0.05, 0.04, p[2]) + 0.02 * smooth(0, -0.1, p[2]));
  };
  const shoe = (p) => {
    const q = mir(p);
    let d = cone(q, [-0.115, 0.055, 0.04], [-0.122, 0.042, -0.15], 0.05, 0.04);
    d = smin(d, cone(q, [-0.115, 0.07, 0.03], [-0.115, 0.125, 0.025], 0.046, 0.045), 0.04);
    return Math.max(d, 0.004 - p[1], p[1] - 0.14);
  };
  const T0 = ['hips', 'chest', 'head'], A = ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'], L = ['legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
  const sk = mesh(skin, [-0.69, 0.88, -0.15], [0.69, 1.8, 0.13], 0.0135);
  GEO = {
    shirt: weigh(mesh(shirt, [-0.4, 0.88, -0.17], [0.4, 1.56, 0.17], 0.02), ['hips', 'chest', 'armL', 'armR']),
    pants: weigh(mesh(pants, [-0.22, 0.08, -0.16], [0.22, 1.12, 0.17], 0.02), ['hips', 'legL', 'shinL', 'legR', 'shinR'], 6),
    skin: weigh(sk, ['head', 'chest', ...A]),
    hair: weigh(mesh(hair, [-0.13, 1.54, -0.13], [0.13, 1.83, 0.15], 0.0125), ['head']),
    shoe: weigh(mesh(shoe, [-0.2, -0.02, -0.23], [0.2, 0.17, 0.12], 0.014, (p) => (p[1] < 0.034 ? [0.95, 0.95, 0.92] : p[1] < 0.115 ? [0.86, 0.86, 0.88] : [0.25, 0.25, 0.28])), ['footL', 'footR']),
  };
}

const Q = new T.Quaternion(), X = new T.Vector3(1, 0, 0);
const AX = { L: new T.Vector3(1, -1, 0).normalize(), R: new T.Vector3(1, 1, 0).normalize() };
const POSE = ['y', 'pitch', 'roll', 'bend', 'head', 'aL', 'aR', 'sp', 'eL', 'eR', 'lL', 'lR', 'kL', 'kR', 'fL', 'fR', 'ls'];

export class Runner {
  constructor(tex, look) {
    if (!GEO) build();
    const bones = {}; this.b = bones;
    for (const n of NAMES) { const b = bones[n] = new T.Bone(), p = PARENT[n], o = p ? J[p] : [0, 0, 0]; b.position.set(J[n][0] - o[0], J[n][1] - o[1], J[n][2] - o[2]); if (p) bones[p].add(b); }
    this.root = new T.Group(); this.root.add(bones.hips); this.root.updateMatrixWorld(true);
    const sk = new T.Skeleton(NAMES.map((n) => bones[n]));
    const M = {
      shirt: wrapMat(tex.cloth, 3.2, 0.004, { color: look.shirt, roughness: 0.92, side: T.DoubleSide }, look.stripe),
      pants: wrapMat(tex.cloth, 4.1, 0.004, { color: look.pants, roughness: 0.88 }),
      skin: new T.MeshStandardMaterial({ color: look.skin, roughness: 0.58 }),
      hair: new T.MeshStandardMaterial({ color: look.hair, roughness: 0.62 }),
      shoe: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    };
    for (const k of Object.keys(GEO)) { const m = new T.SkinnedMesh(GEO[k], M[k]); m.bind(sk, new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.root.add(m); }
    const eye = new T.SphereGeometry(0.0095, 8, 6), em = new T.MeshStandardMaterial({ color: 0x17120f, roughness: 0.2 });
    for (const d of [-1, 1]) { const m = new T.Mesh(eye, em); m.position.set(d * 0.033, 0.152, -0.094); bones.head.add(m); }
    this.p = Object.fromEntries(POSE.map((k) => [k, 0])); this.p.y = 0.93;
    this.run = Math.random() * 6; this.st = 'run'; this.t = 0; this.v = 0;
  }
  // st: run / lunge / miss / trip
  pose(e, dt, still) {
    let st = e.st;
    if (still && st === 'lunge') st = 'miss';
    if (st !== this.st) { this.st = st; this.t = 0; }
    this.t += dt;
    const t = this.t, k = clamp(e.vs / 19, 0, 1.1);
    this.run += e.vs * dt * (still ? 0 : 0.78);
    const w = this.run, s = Math.sin(w), c = Math.cos(w), q = {};
    let rate = 22, spin = 0;
    if (st === 'run') {
      const leg = (a) => 0.28 * k + 0.95 * k * Math.sin(a), knee = (a) => 0.18 + k * (0.35 + 1.25 * Math.max(0, Math.cos(a + 0.25))); // 足の振りと引き付け
      Object.assign(q, { y: 0.93 - 0.05 * k + 0.045 * k * Math.abs(c), pitch: 0.05 + 0.3 * k, roll: 0.05 * s * k, bend: 0.06, head: -0.2 * k, sp: 0.2, aL: -0.15 - 0.95 * s * k, aR: -0.15 + 0.95 * s * k, eL: 0.3 + 1.25 * k, eR: 0.3 + 1.25 * k, lL: leg(w), lR: leg(w + Math.PI), kL: knee(w), kR: knee(w + Math.PI), fL: -0.25 * k * c, fR: 0.25 * k * c, ls: 0 });
      if (k < 0.04) { const br = Math.sin(performance.now() / 420); Object.assign(q, { y: 0.88, pitch: 0.34, bend: 0.2, aL: 0.25, aR: -0.35, eL: 1.1, eR: 1, lL: 0.75, kL: 0.8, lR: -0.15, kR: 0.45, head: -0.42 + br * 0.03, ls: 0.06 }); }
      if (t < 0.45) rate = 9; // 起き上がり
    } else if (st === 'lunge') {
      Object.assign(q, { y: 0.8, pitch: 1.32, roll: 0, bend: -0.1, head: -0.75, sp: 0.28, aL: 2.75, aR: 2.9, eL: 0.25, eR: 0.12, lL: -0.12, lR: 0.18, kL: 0.35, kR: 0.8, fL: -0.6, fR: -0.6, ls: 0.12 });
    } else if (st === 'miss') { // 腹ばいで滑る
      const f = Math.exp(-t * 2.4) * (still ? 0.4 : 1), a = Math.sin(t * 17) * f;
      Object.assign(q, { y: 0.17 + 0.05 * f, pitch: 1.58, roll: 0.12 * a, bend: -0.16 * f, head: -0.5 + 0.3 * smooth(0.5, 1, t), sp: 0.55, aL: 2.6 + a * 0.2, aR: 2.85 - a * 0.2, eL: 0.7, eR: 0.35, lL: 0.02 + a * 0.15, lR: 0.02 - a * 0.15, kL: 0.35 + 1.1 * f, kR: 0.2 + 1.35 * f, fL: -0.7, fR: -0.7, ls: 0.22 });
      if (!still && t > 1.1) Object.assign(q, { y: 0.42, pitch: 1.0, aL: 1.5, aR: 1.5, eL: 0.4, eR: 0.4, lL: 1.3, kL: 1.9, kR: 1.2, lR: 0.4 });
      rate = 14;
    } else { // つまずいて前転
      const a = smooth(0, 0.62, t); spin = a * Math.PI * 2;
      const tuck = Math.sin(Math.min(1, t / 0.62) * Math.PI);
      Object.assign(q, { y: mix(0.7, 0.36, tuck) - (t > 0.62 ? 0.2 : 0), pitch: 0.2, roll: 0.35 * tuck, bend: 0.75 * tuck, head: 0.6 * tuck, sp: 0.7, aL: 1.5, aR: 1.1, eL: 1.1, eR: 0.8, lL: 0.5 + 1.3 * tuck, lR: 0.2 + 1.3 * tuck, kL: 0.6 + 1.3 * tuck, kR: 0.9 + tuck, fL: -0.3, fR: -0.3, ls: 0.25 });
      rate = 18;
    }
    const f = 1 - Math.exp(-dt * rate), p = this.p, b = this.b;
    for (const n of POSE) p[n] += (q[n] - p[n]) * f;
    b.hips.position.y = p.y; b.hips.rotation.set(-p.pitch - spin, 0, p.roll);
    b.chest.rotation.set(-p.bend, -0.22 * (p.aL - p.aR) * 0.3, 0); b.head.rotation.set(-p.head, 0, 0);
    b.armL.rotation.set(p.aL, 0, 0.74 - p.sp); b.armR.rotation.set(p.aR, 0, -0.74 + p.sp);
    b.foreL.quaternion.setFromAxisAngle(AX.L, p.eL); b.foreR.quaternion.setFromAxisAngle(AX.R, p.eR);
    b.legL.rotation.set(p.lL, 0, -p.ls); b.legR.rotation.set(p.lR, 0, p.ls);
    b.shinL.quaternion.copy(Q.setFromAxisAngle(X, -p.kL)); b.shinR.quaternion.copy(Q.setFromAxisAngle(X, -p.kR));
    b.footL.rotation.x = p.fL; b.footR.rotation.x = p.fR;
  }
}
