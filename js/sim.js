// ゲームの計算だけを行う(画面・通信に依存しない)
// 座標: s=坂に沿った距離(m), x=横位置(m), h=地面からの高さ(m)
export const DT = 1 / 60;
export const RULES = {
  time: 90, goal: 1000, startGap: 15, spawnGap: 20, dashFrom: 14, dashFull: 38, dashMax: 0.35,
  cpuEvery: 100, cpuMax: 5, missTime: 1.5, tripTime: 1.0, safeHeight: 1.2,
};
const G = 20;
export const CHEESE = { max: 20, cruise: 15, slow: 6, fade: 13, lat: 9, latAcc: 34, r: 0.75 };
export const CHASER = { max: CHEESE.max * 1.05, cruise: 16, slow: 7, back: 6.5, lat: 7, latAcc: 15, r: 0.45 };

export function rng(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

const KIND = {
  rock: { hw: 1.1, hd: 1.1, top: 1.2 },
  hay: { hw: 1.05, hd: 1.05, top: 1.3 },
  log: { hw: 2.2, hd: 0.45, top: 0.8, box: true },
  bush: { hw: 1.4, hd: 1.4, top: 1.0 },
  ramp: { hw: 2.0, hd: 1.4, top: 0.7, box: true },
};

export class Course {
  constructor(seed) {
    this.seed = seed | 0;
    const r = rng(this.seed);
    this.p = Array.from({ length: 5 }, () => r() * Math.PI * 2);
    this.rows = new Map();
  }
  center(s) { return 9 * Math.sin(s / 95 + this.p[0]) + 4 * Math.sin(s / 47 + this.p[1]); }
  bend(s) { return (9 / 95) * Math.cos(s / 95 + this.p[0]) + (4 / 47) * Math.cos(s / 47 + this.p[1]); }
  half(s) { return 8 + 1.2 * Math.sin(s / 60 + this.p[2]); }
  ground(s) { return -0.27 * s + 0.9 * Math.sin(s / 19 + this.p[3]) + 0.5 * Math.sin(s / 11 + this.p[4]); }
  row(i) {
    if (i < 0) return [];
    let out = this.rows.get(i);
    if (out) return out;
    out = [];
    const r = rng(this.seed ^ Math.imul(i + 1, 0x9e3779b1));
    const s0 = 45 + i * 13;
    if (s0 > RULES.goal - 14 && s0 < RULES.goal + 25) { this.rows.set(i, out); return out; } // ゴール前後は空ける
    const w = this.half(s0) - 0.6;
    const lane = (r() * 2 - 1) * (w - 2.2); // 必ず通れるすき間
    const n = 1 + (r() < 0.25 + s0 / 900 ? 1 : 0) + (r() < s0 / 1500 ? 1 : 0);
    const ramp = r() < 0.2;
    for (let k = 0; k < n; k++) {
      const q = r();
      const type = k === 0 && ramp ? 'ramp' : q < 0.28 ? 'rock' : q < 0.5 ? 'log' : q < 0.74 ? 'hay' : 'bush';
      const d = KIND[type];
      for (let tr = 0; tr < 8; tr++) {
        const u = (r() * 2 - 1) * (w - d.hw), ds = r() * 4 - 2;
        if (Math.abs(u - lane) < d.hw + 1.9) continue;
        if (out.some((o) => Math.abs(o.u - u) < o.hw + d.hw + 0.3)) continue;
        const s = s0 + ds;
        out.push({ id: i * 4 + k, type, s, u, x: this.center(s) + u, rot: r() * 6.28, ...d });
        break;
      }
    }
    this.rows.set(i, out);
    return out;
  }
  near(a, b) {
    const out = [];
    for (let i = Math.floor((a - 48) / 13); i <= Math.ceil((b - 42) / 13); i++)
      for (const o of this.row(i)) if (o.s + o.hd >= a && o.s - o.hd <= b) out.push(o);
    return out;
  }
}

// 当たっていれば押し出し方向と深さを返す
function hit(o, e, rad) {
  if (e.h > o.top * 0.8) return null;
  const ds = e.s - o.s, dx = e.x - o.x;
  if (o.box) {
    const cs = clamp(ds, -o.hd, o.hd), cx = clamp(dx, -o.hw, o.hw);
    const a = ds - cs, b = dx - cx, d = Math.hypot(a, b);
    if (d >= rad) return null;
    return d > 1e-4 ? { ns: a / d, nx: b / d, pen: rad - d } : { ns: -1, nx: 0, pen: rad + ds + o.hd };
  }
  const d = Math.hypot(ds, dx), R = o.hw + rad;
  if (d >= R) return null;
  return d > 1e-4 ? { ns: ds / d, nx: dx / d, pen: R - d } : { ns: -1, nx: 0, pen: R };
}

function walls(c, e, rad) {
  const mid = c.center(e.s), w = c.half(e.s) - rad;
  if (Math.abs(e.x - mid) <= w) return false;
  const side = Math.sign(e.x - mid);
  e.x = mid + side * w;
  const rel = e.vx - c.bend(e.s) * e.vs;
  if (rel * side > 0) e.vx -= rel * 1.4;
  return Math.abs(rel) > 3;
}

export const newCheese = (c) => ({ s: 0, x: c.center(0), h: 0, vs: 0, vx: 0, vy: 0, ev: '' });
export const newChaser = (c, s, cpu = null) =>
  ({ s, x: c.center(s), h: 0, vs: 0, vx: 0, vy: 0, st: 'run', t: 0, ghost: -1, ghostT: 0, cpu, ev: '' });

export function stepCheese(c, e, inp, dt = DT) {
  e.ev = '';
  const air = e.h > 0.05;
  let bush = false;
  for (const o of c.near(e.s - 2, e.s + 2)) {
    if (o.type === 'ramp') {
      if (!air && e.vs > 5 && Math.abs(e.x - o.x) < o.hw + 0.3 && Math.abs(e.s - o.s) < o.hd) {
        e.vy = 3.6 + 0.3 * e.vs; e.h = 0.4; e.ev = 'jump';
      }
      continue;
    }
    if (o.id === e.over) continue;
    const k = hit(o, e, CHEESE.r);
    if (!k) continue;
    if (o.type === 'log' && !air && k.ns < -0.9 && e.vs > 11) { // 丸太: まっすぐ当たるほどよくはねる。斜めだとはね返る
      const q = 1 - Math.abs(e.vx / e.vs) / 0.3;
      if (q > 0) { e.over = o.id; e.h = 0.45; e.vy = 3 + 1.8 * q; e.vs *= 0.8 + 0.14 * q; e.ev = 'hop'; continue; }
    }
    if (o.type === 'bush') { bush = true; continue; }
    e.s += k.ns * k.pen; e.x += k.nx * k.pen;
    const vn = e.vs * k.ns + e.vx * k.nx;
    if (vn < 0) {
      e.vs -= 1.3 * vn * k.ns; e.vx -= 1.5 * vn * k.nx;
      e.vs *= 0.75;
      if (vn < -3) { e.vy = 3; e.ev = 'bump'; }
    }
  }
  const p = CHEESE, y = inp.y;
  // 下り坂なのでブレーキは長く続かない(押し続けると約1.5秒で効かなくなり、離すと戻る)
  e.heat = clamp((e.heat || 0) + (y < -0.1 ? dt / 1.5 : -dt / 3), 0, 1);
  const slow = p.slow + (p.fade - p.slow) * clamp((e.heat - 0.5) * 2, 0, 1);
  let tgt = y >= 0 ? p.cruise + (p.max - p.cruise) * y : p.cruise + (p.cruise - slow) * y;
  if (bush) { tgt = Math.min(tgt, 7); if (e.vs > 9) e.ev = 'bush'; }
  if (!air) e.vs = toward(e.vs, tgt, (e.vs < tgt ? 11 * (1.12 - e.vs / p.max) : bush ? 32 : y < 0 ? 13 : 5) * dt);
  e.vx = toward(e.vx, inp.x * p.lat + c.bend(e.s) * e.vs, p.latAcc * (air ? 0.4 : 1) * dt);
  e.s += e.vs * dt; e.x += e.vx * dt;
  if (e.over !== undefined && e.over !== -1 && !c.near(e.s - 1.4, e.s + 1.4).some((o) => o.id === e.over)) e.over = -1;
  e.vy -= G * dt; e.h += e.vy * dt;
  if (e.h <= 0) { if (e.vy < -6) { e.vy *= -0.25; if (!e.ev) e.ev = 'land'; } else e.vy = 0; e.h = 0; }
  if (walls(c, e, p.r) && !e.ev) e.ev = 'wall';
}

export function stepChaser(c, e, inp, dt = DT) {
  e.ev = '';
  const p = CHASER, k = (e.cpu ? e.cpu.speed : 1) * (1 + dash(e));
  const slow = e.lead < -0.5 ? 0 : p.slow; // チーズを追い越したら、止まって待てる
  e.t -= dt; e.ghostT -= dt;
  if (e.ghostT <= 0) e.ghost = -1;
  if (e.st === 'miss' || e.st === 'trip') {
    e.vs = toward(e.vs, 0, 60 * dt); e.vx = toward(e.vx, 0, 60 * dt);
    if (e.t <= 0) e.st = 'run';
  } else if (e.st === 'lunge') {
    if (e.t <= 0) { e.st = 'miss'; e.t = RULES.missTime; e.ev = 'miss'; }
  } else {
    let tgt = (inp.y >= 0 ? p.cruise + (p.max - p.cruise) * inp.y : p.cruise + (p.cruise - slow) * inp.y) * k;
    if (e.bush) tgt = Math.min(tgt, 8);
    if (inp.back) tgt = -CHASER.back; // 振り返って坂を駆け上がる
    e.vs = toward(e.vs, tgt, (e.vs < tgt ? 13 * (1.12 - e.vs / (p.max * Math.max(1, k))) : e.bush ? 32 : inp.back ? 20 : inp.y < 0 ? 13 : 6) * dt);
    e.vx = toward(e.vx, inp.x * p.lat + c.bend(e.s) * e.vs, p.latAcc * dt);
    if (inp.pounce) { e.st = 'lunge'; e.t = 0.42; e.vs = Math.max(e.vs, 9) + (e.cpu ? 4 : 6); e.vy = 4; e.h = 0.05; e.ev = 'lunge'; }
  }
  e.bush = false;
  if (e.st === 'run' || e.st === 'lunge') {
    for (const o of c.near(e.s - 2, e.s + 2)) {
      if (o.type === 'ramp') { if (e.h <= 0 && Math.abs(e.x - o.x) < o.hw && Math.abs(e.s - o.s) < o.hd) { e.vy = 4; e.h = 0.05; } continue; }
      if (o.id === e.ghost || !hit(o, e, p.r)) continue;
      if (e.cpu && (e.lead > 24 || e.vs < -1)) { if (e.h <= 0) { e.vy = 7; e.h = 0.05; } continue; } // 大きく離された・駆け戻り中のCPUは飛び越える
      if (o.type === 'bush') { e.bush = true; continue; }
      e.st = 'trip'; e.t = RULES.tripTime; e.vs = 2; e.vx = 0; e.ghost = o.id; e.ghostT = RULES.tripTime + 1.2; e.ev = 'trip';
      break;
    }
  }
  e.s += e.vs * dt; e.x += e.vx * dt;
  e.vy -= G * dt; e.h += e.vy * dt;
  if (e.h <= 0) { e.h = 0; e.vy = 0; }
  walls(c, e, p.r);
}

export const catches = (ch, z) =>
  ch.st === 'lunge' && z.h < RULES.safeHeight && Math.abs(ch.s - z.s) < 1.6 && Math.abs(ch.x - z.x) < 1.35;

// 追い上げダッシュ: 離されるほど速くなる(e.lead = チーズまでの距離)
export const dash = (e) => RULES.dashMax * clamp(((e.lead || 0) - RULES.dashFrom) / (RULES.dashFull - RULES.dashFrom), 0, 1);

export function placeBehind(c, e, z) {
  const s = z.s - RULES.spawnGap;
  let x = c.center(s);
  const obs = c.near(s - 3, s + 9);
  for (const u of [0, 2, -2, 4, -4, 6, -6])
    if (!obs.some((o) => Math.abs(o.x - (c.center(o.s) + u)) < o.hw + 0.8)) { x = c.center(s) + u; break; }
  Object.assign(e, { s, x, h: 0, vy: 0, vs: Math.max(8, Math.min(z.vs, CHASER.max)), vx: 0, st: 'run', t: 0, ev: '' });
}

// 障害物をよけつつ want へ寄る横入力(-1..1)
export function steer(c, e, want, look, rad, back = false) {
  const obs = (back ? c.near(e.s - look, e.s - 0.3) : c.near(e.s + 0.3, e.s + look)).filter((o) => o.type !== 'ramp' && o.id !== e.ghost);
  const u0 = e.x - c.center(e.s), w = c.half(e.s) - rad;
  let best = u0, bc = 1e9;
  for (let u = -w; u <= w; u += 0.5) {
    let cost = Math.abs(u - want) + 0.25 * Math.abs(u - u0);
    for (const o of obs) {
      const g = o.hw + rad + 0.35 - Math.abs(u - o.u);
      if (g > 0) cost += (o.type === 'bush' ? 8 : 25) * (1.2 - Math.abs(o.s - e.s) / look / 1.2) + g;
    }
    if (cost < bc) { bc = cost; best = u; }
  }
  return clamp((best - u0) * 0.9 - 0.12 * (e.vx - c.bend(e.s) * e.vs), -1, 1);
}

export function newCpu(c, z, i, seed) {
  const r = rng(seed ^ (7919 * (i + 1)));
  const e = newChaser(c, 0, { i, r, speed: 0.865 + 0.012 * i, off: 0, offT: 0, aim: 0 });
  placeBehind(c, e, z);
  return e;
}

export function cpuThink(c, e, z, dt = DT) {
  const a = e.cpu;
  e.lead = z.s - e.s;
  a.offT -= dt;
  if (a.offT <= 0) { a.offT = 1 + a.r() * 1.5; a.off = (a.r() * 2 - 1) * 2.6; }
  const gap = z.s - e.s;
  const off = gap < 5 ? a.off * 0.31 : a.off;
  // 前に出すぎたら駆け戻り、チーズが近づいたら向き直って並走する
  const turn = 5 + Math.max(0, z.vs) * 0.45;
  a.back = -gap > (a.back ? turn : turn + 4);
  if (a.back) return { x: steer(c, e, z.x - c.center(z.s) + off, 9, CHASER.r, true), y: -1, back: true, pounce: false };
  const inp = { x: steer(c, e, (gap > 25 ? 0 : z.x - c.center(z.s) + clamp((z.vx - c.bend(z.s) * z.vs) * 0.05, -2, 2)) + off, Math.max(13, e.vs * 0.95), CHASER.r), y: gap < -6 ? -1 : gap < -1 ? -0.56 : 1, pounce: false };
  if (e.st === 'run' && gap > 0.2 && gap < 3.2 && Math.abs(z.x - e.x) < 1.5) {
    a.aim += dt;
    if (a.aim > 0.24) { inp.pounce = true; a.aim = 0; }
  } else a.aim = 0;
  return inp;
}

export const cpuCount = (dist) => Math.min(RULES.cpuMax, Math.floor(dist / RULES.cpuEvery));

// 1人用: 逃げるチーズ。近い追っ手から横へ逃げ、少し遅れて反応する
export const newCheeseBot = (seed) => ({ r: rng(seed ^ 0x5bd1e995), q: [], t: 0, look: 18, side: 1, brake: 0, age: 0 });
export function cheeseThink(c, z, foes, b, dt = DT) {
  b.t -= dt; b.brake -= dt; b.age += dt;
  if (b.t <= 0) { b.t = 0.7 + b.r() * 1.3; b.look = 9 + b.r() * 11; } // 先読みのむらで時々ぶつかる
  let want = z.x - c.center(z.s), near = null;
  for (const e of foes) { const d = z.s - e.s; if (d > -1 && d < 7 && e.st === 'run' && (!near || e.s > near.s)) near = e; }
  if (near) {
    if (near !== b.near) { b.side = z.x > near.x ? 1 : -1; if (b.r() < 0.25) b.brake = 0.5; }
    const w = c.half(z.s) - 2; if (want * b.side > w) b.side *= -1; // 柵ぎわでは切り返す
    want += b.side * 4;
  }
  b.near = near;
  b.q.push({ x: steer(c, z, want, b.look, CHEESE.r), y: b.brake > 0 ? -0.6 : Math.max(-0.15, 0.6 - b.age / 50) }); // だんだん疲れて遅くなる
  return b.q.length > 10 ? b.q.shift() : { x: 0, y: 1 };
}
