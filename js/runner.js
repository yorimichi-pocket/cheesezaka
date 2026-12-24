// 追っ手: 滑らかな人体を作り、骨で動かす
import * as T from '../vendor/three.min.js?v=7fbef169';
import { mesh, smin, cone, ell, wrapMat, noise, mix, smooth, clamp } from './sculpt.js?v=7fbef169';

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

// 細かさ2段階: 0=主役, 1=CPU
const GEOS = [];
function build(lv) {
  const f = lv ? 1.5 : 1;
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
  const sk = mesh(skin, [-0.69, 0.88, -0.15], [0.69, 1.8, 0.13], 0.0165 * (lv ? 1.3 : 1));
  return {
    shirt: weigh(mesh(shirt, [-0.4, 0.88, -0.17], [0.4, 1.56, 0.17], 0.027 * f), ['hips', 'chest', 'armL', 'armR']),
    pants: weigh(mesh(pants, [-0.22, 0.08, -0.16], [0.22, 1.12, 0.17], 0.026 * f), ['hips', 'legL', 'shinL', 'legR', 'shinR'], 6),
    skin: weigh(sk, ['head', 'chest', ...A]),
    hair: weigh(mesh(hair, [-0.13, 1.54, -0.13], [0.13, 1.83, 0.15], 0.017 * f), ['head']),
    shoe: weigh(mesh(shoe, [-0.2, -0.02, -0.23], [0.2, 0.17, 0.12], 0.02 * f, (p) => (p[1] < 0.034 ? [0.95, 0.95, 0.92] : p[1] < 0.115 ? [0.86, 0.86, 0.88] : [0.25, 0.25, 0.28])), ['footL', 'footR']),
  };
}

const Q = new T.Quaternion(), X = new T.Vector3(1, 0, 0);
const AX = { L: new T.Vector3(1, -1, 0).normalize(), R: new T.Vector3(1, 1, 0).normalize() };
const POSE = ['y', 'pitch', 'roll', 'bend', 'head', 'aL', 'aR', 'sp', 'eL', 'eR', 'lL', 'lR', 'kL', 'kR', 'fL', 'fR', 'ls', 'hy', 'cy', 'cr', 'iL', 'iR'];

// ---------- 走りの1周期(0=着地, 0.25=蹴り出し, 以降は空中で脚を戻す) ----------
const key = (pts) => { // 周期的になめらかにつなぐ
  const n = pts.length;
  return (x) => {
    x -= Math.floor(x); let i = n - 1; while (i > 0 && pts[i][0] > x) i--;
    const P = (j) => { const m = ((j % n) + n) % n; return [pts[m][0] + Math.floor(j / n), pts[m][1]]; };
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), h = c[0] - b[0], t = (x - b[0]) / h, m0 = ((c[1] - a[1]) / (c[0] - a[0])) * h, m1 = ((d[1] - b[1]) / (d[0] - b[0])) * h, t2 = t * t, t3 = t2 * t;
    return ((2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1) * Math.PI / 180;
  };
};
const THIGH = key([[0, 31], [0.12, 8], [0.25, -19], [0.36, -17], [0.5, 14], [0.65, 53], [0.78, 66], [0.9, 48]]);
const KNEE = key([[0, 10], [0.1, 29], [0.25, 28], [0.36, 68], [0.5, 114], [0.62, 106], [0.78, 72], [0.9, 28]]);
const FOOT = key([[0, 6], [0.08, 0], [0.16, -14], [0.25, -48], [0.4, -84], [0.55, -62], [0.75, -24], [0.9, 0]]); // 足裏の向き
const L1 = 0.42, L2 = 0.405;
function limb(x, k, slope) {
  const th = THIGH(x) * mix(0.42, 1, k) - 0.6 * Math.atan(slope), // 下り坂では脚を体の真下寄りに着く
     kn = KNEE(x) * mix(0.5, 1, k), f = FOOT(x) * mix(0.55, 1, k) - Math.atan(slope), an = clamp(f - (th - kn), -0.75, 0.4), w = an + th - kn;
  const toe = 0.085 * Math.cos(w) - 0.15 * Math.sin(w), heel = 0.085 * Math.cos(w) + 0.05 * Math.sin(w);
  const d = L1 * Math.sin(th) + L2 * Math.sin(th - kn); // 足の前後位置
  return { th, kn, an, y: L1 * Math.cos(th) + L2 * Math.cos(th - kn) + Math.max(toe - 0.15 * slope, heel + 0.05 * slope) - slope * d + 0.03 };
}
// run: 1で2歩。支えている足がちょうど地面に付く腰の高さも求める
function gait(run, k, slope, sty) {
  const x = run - Math.floor(run), L = limb(x, k, slope), R = limb(x + 0.5 + sty.limp, k, slope), h = (x % 0.5) * 2, left = x < 0.5;
  let y;
  if (h < 0.5) y = (left ? L : R).y;
  else { const p = (h - 0.5) * 2; y = mix(limb(0.25, k, slope).y, limb(0, k, slope).y, p * p * (3 - 2 * p)) + 0.035 * k * 4 * p * (1 - p); } // 両足が浮く
  return { L, R, y, side: Math.sin(x * Math.PI * 2) };
}

let nth = 0;
export class Runner {
  constructor(tex, look, lv = 0) {
    const GEO = GEOS[lv] ||= build(lv);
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
    this.run = Math.random(); this.bank = 0; this.pvx = 0;
    { const i = nth++, v = (a, b) => a + (b - a) * noise(i * 3.7 + 5, a * 90 + 40); this.sty = { lean: v(0.0, 0.09), wide: v(0.05, 0.34), arm: v(0.8, 1.12), pace: v(0.94, 1.07), limp: v(-0.012, 0.0121) }; } // 1人ずつ走り方のくせを変える
    this.st = 'run'; this.t = 0; this.v = 0;
  }
  // st: run / lunge / miss / trip
  pose(e, dt, still, slope = 0) {
    let st = e.st;
    if (still && st === 'lunge') st = 'miss';
    if (st !== this.st) { this.st = st; this.t = 0; }
    this.t += dt;
    const t = this.t, k = clamp(e.vs / 19, 0, 1.1);
    if (!still) this.run += Math.min(1, e.vs / 2.5) * (1.28 + 0.056 * e.vs) * this.sty.pace * dt; // 歩数は速さほどには増えない
    if (dt > 0) { const a = clamp((e.vx - this.pvx) / Math.max(dt, 0.012), -16, 16); this.pvx = e.vx; this.bank += (-a * 0.02 - this.bank) * Math.min(1, dt * 7); } // 曲がる側へ体を倒す
    const q = { hy: 0, cy: 0, cr: 0, iL: 0, iR: 0 };
    let rate = 22, spin = 0;
    if (st === 'run') {
      const g = gait(this.run, clamp(k, 0, 1), slope, this.sty), S = this.sty, dy = (g.R.th - g.L.th) / 1.6; // dy: 右脚が前なら正
      Object.assign(q, {
        y: g.y, pitch: S.lean + 0.17 * k, roll: 0.055 * k * g.side + this.bank, bend: 0.05 + 0.04 * k, head: -0.1 - 0.14 * k,
        hy: 0.15 * dy * k, cy: -0.36 * dy * k, cr: -0.05 * k * g.side,
        sp: 0.2 + S.wide * k, aL: 0.12 + S.arm * k * (0.72 * dy - 0.3), aR: 0.12 + S.arm * k * (-0.72 * dy - 0.3),
        eL: 0.4 + k * (1.3 + 0.5 * dy), eR: 0.4 + k * (1.3 - 0.5 * dy), iL: k * (0.24 + 0.24 * dy), iR: k * (0.24 - 0.24 * dy),
        lL: g.L.th, lR: g.R.th, kL: g.L.kn, kR: g.R.kn, fL: g.L.an, fR: g.R.an, ls: -0.015,
      });
      q.lL += q.pitch; q.lR += q.pitch; // 脚の角度は鉛直が基準なので、上体の前傾を打ち消す
      rate = 70;
      if (k < 0.04) { const br = Math.sin(performance.now() / 420); Object.assign(q, { y: 0.88, pitch: 0.34, bend: 0.2, aL: 0.25, aR: -0.35, eL: 1.1, eR: 1, lL: 0.75, kL: 0.8, lR: -0.15, kR: 0.45, head: -0.42 + br * 0.03, ls: 0.06 }); }
      if (t < 0.4) rate = mix(9, 40, t / 0.4); // 起き上がり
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
    b.hips.position.y = p.y; b.hips.rotation.set(-p.pitch - spin, p.hy, p.roll);
    b.chest.rotation.set(-p.bend, p.cy, p.cr); b.head.rotation.set(-p.head, -(p.hy + p.cy) * 0.9, -(p.roll + p.cr) * 0.7);
    b.armL.rotation.set(p.aL, -p.iL, 0.74 - p.sp); b.armR.rotation.set(p.aR, p.iR, -0.74 + p.sp);
    b.foreL.quaternion.setFromAxisAngle(AX.L, p.eL); b.foreR.quaternion.setFromAxisAngle(AX.R, p.eR);
    b.legL.rotation.set(p.lL, 0, -p.ls); b.legR.rotation.set(p.lR, 0, p.ls);
    b.shinL.quaternion.copy(Q.setFromAxisAngle(X, -p.kL)); b.shinR.quaternion.copy(Q.setFromAxisAngle(X, -p.kR));
    b.footL.rotation.x = p.fL; b.footR.rotation.x = p.fR;
  }
}
