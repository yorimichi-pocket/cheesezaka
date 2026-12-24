// 形と質感の素を数式から作る(外部素材は使わない)
import * as T from '../vendor/three.min.js?v=6d88a3f1';
import { rng } from './sim.js?v=6d88a3f1';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h3 = (x, y, z) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z = 0) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z);
  let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const l = (k) => mix(mix(h3(a, b, k), h3(a + 1, b, k), u), mix(h3(a, b + 1, k), h3(a + 1, b + 1, k), u), v);
  return w ? mix(l(c), l(c + 1), w) : l(c);
}
// 継ぎ目なしノイズ (u,v:0..1, f:分割数)
function tile(u, v, f, k, fy = f) {
  const x = u * f, y = v * fy, a = Math.floor(x), b = Math.floor(y);
  let p = x - a, q = y - b; p *= p * (3 - 2 * p); q *= q * (3 - 2 * q);
  const g = (i, j) => h3(((i % f) + f) % f, ((j % fy) + fy) % fy, k);
  return mix(mix(g(a, b), g(a + 1, b), p), mix(g(a, b + 1), g(a + 1, b + 1), p), q);
}
export const fbm = (u, v, f, k, n = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * tile(u, v, f << i, k + i); t += a; a /= 2; } return s / t; };

// ---------- 質感 ----------
function finish(cv, srgb = true) {
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  return t;
}
const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d', { willReadFrequently: true })]; };
export function normalFrom(cv, k) { // 明るさを高さとみなして凹凸にする
  const n = cv.width, src = cv.getContext('2d').getImageData(0, 0, n, n).data, [o, g] = canvas(n), im = g.createImageData(n, n);
  const h = (x, y) => { const i = (((y + n) % n) * n + ((x + n) % n)) * 4; return (src[i] + src[i + 1] + src[i + 2]) / 765; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (h(x - 1, y) - h(x + 1, y)) * k, b = (h(x, y + 1) - h(x, y - 1)) * k, l = 1 / Math.hypot(a, b, 1), i = (y * n + x) * 4;
    im.data[i] = (a * l * 0.5 + 0.5) * 255; im.data[i + 1] = (b * l * 0.5 + 0.5) * 255; im.data[i + 2] = (l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return finish(o, false);
}
function paint(n, f) {
  const [c, g] = canvas(n), im = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = f(x / n, y / n), i = (y * n + x) * 4; im.data[i] = p[0]; im.data[i + 1] = p[1]; im.data[i + 2] = p[2]; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  return [c, g];
}
function strokes(g, n, count, r, fn) { // 端をまたぐ線は反対側にも描く
  for (let i = 0; i < count; i++) {
    const s = fn(r, i), x = r() * n, y = r() * n;
    g.strokeStyle = s.color; g.lineWidth = s.w;
    for (const ox of [0, x < 40 ? n : x > n - 40 ? -n : 0]) for (const oy of [0, y < 40 ? n : y > n - 40 ? -n : 0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + s.dx * 0.5 + s.b, y + oy + s.dy * 0.5, x + ox + s.dx, y + oy + s.dy); g.stroke();
      if (!oy) break;
    }
  }
}
export function textures() {
  const r = rng(77), out = {};
  { // 草地
    const n = 512, [c, g] = paint(n, (u, v) => { const a = fbm(u, v, 8, 3); return [62 + a * 40, 88 + a * 44, 34 + a * 20]; });
    strokes(g, n, 11000, r, (q) => { const l = q(), a = q() * 6.28, d = 5 + q() * 13, w = q(); return { color: w < 0.07 ? `rgba(160,154,96,.35)` : `hsla(${78 + q() * 26},${42 + q() * 22}%,${19 + l * 19}%,.6)`, w: 0.6 + q() * 0.9, dx: Math.cos(a) * d, dy: Math.sin(a) * d, b: (q() - 0.5) * 6 }; });
    out.grass = finish(c); out.grassN = normalFrom(c, 2.6);
  }
  { // 岩
    const [c] = paint(256, (u, v) => { const a = fbm(u, v, 4, 11, 6), k = Math.abs(fbm(u, v, 5, 31, 4) - 0.5), q = fbm(u, v, 40, 51, 2), l = 92 + a * 120 + (q - 0.5) * 60 - (k < 0.02 ? 50 * (1 - k / 0.02) : 0), m = smooth(0.55, 0.72, fbm(u, v, 6, 71, 4)); return [mix(l, l * 0.8, m), mix(l * 0.98, l * 0.88, m), mix(l * 0.93, l * 0.58, m)]; });
    out.rock = finish(c);
  }
  { // 木目(縦方向に流れる)
    const [c] = paint(256, (u, v) => { const w = fbm(u, v, 3, 5) * 0.12, a = tile(u + w, v, 48, 9, 3), b = tile(u + w, v, 14, 19, 2), l = 0.55 + a * 0.3 + b * 0.35; return [168 * l, 122 * l, 80 * l]; });
    out.wood = finish(c); out.woodN = normalFrom(c, 3);
  }
  { // 樹皮
    const [c] = paint(256, (u, v) => { const w = fbm(u, v, 4, 15) * 0.2, a = Math.abs(tile(u + w, v, 16, 29, 5) - 0.5) * 2, b = fbm(u, v, 16, 39, 3), l = 0.3 + Math.pow(a, 0.6) * 0.55 + b * 0.3; return [122 * l, 94 * l, 70 * l]; });
    out.bark = finish(c); out.barkN = normalFrom(c, 5);
  }
  const straw = (q, a, d) => ({ color: `hsla(${38 + q() * 12},${45 + q() * 28}%,${26 + q() * 46}%,.9)`, w: 0.8 + q() * 1.5, dx: Math.cos(a) * d, dy: Math.sin(a) * d, b: (q() - 0.5) * 5 });
  { // 干し草の側面
    const [c, g] = paint(256, () => [96, 70, 28]);
    strokes(g, 256, 3600, r, (q) => straw(q, (q() - 0.5) * 0.7 + (q() < 0.12 ? 1.2 : 0), 14 + q() * 24));
    out.hay = finish(c); out.hayN = normalFrom(c, 4);
  }
  { // 干し草の断面(渦)
    const [c, g] = paint(256, () => [84, 60, 24]);
    for (let i = 0; i < 4200; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 128, s = straw(r, a + 1.57 + (r() - 0.5) * 0.7, 8 + r() * 12), dark = (d + a * 2.2) % 13.8 < 3.4; g.strokeStyle = dark ? `rgba(70,48,18,.55)` : s.color; g.lineWidth = s.w; g.beginPath(); const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; g.moveTo(x, y); g.lineTo(x + s.dx, y + s.dy); g.stroke(); }
    out.hayEnd = finish(c); out.hayEndN = normalFrom(c, 4);
  }
  { // 丸太の断面(年輪)
    const [c] = paint(256, (u, v) => { const x = u - 0.5, y = v - 0.5, d = Math.hypot(x, y), a = Math.atan2(y, x), w = d * 46 + noise(x * 7 + 9, y * 7 + 9) * 3, l = 0.72 + 0.17 * Math.sin(w * 2.2) - (Math.abs(noise(Math.cos(a) * 9 + 20, Math.sin(a) * 9 + 20, 2) - 0.5) < 0.03 ? 0.16 : 0); return d > 0.46 ? [74, 54, 38] : [214 * l, 168 * l, 112 * l]; });
    out.rings = finish(c);
  }
  { // 葉のかたまり(透過)
    const [c, g] = canvas(256);
    for (let i = 0; i < 120; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 98; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.28); const l = 20 + r() * 22; g.fillStyle = `hsl(${84 + r() * 26},${36 + r() * 18}%,${l}%)`; g.beginPath(); g.ellipse(0, 0, 8, 17, 0, 0, 7); g.fill(); g.strokeStyle = `hsl(88,34%,${l + 9}%)`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -15); g.lineTo(0, 15); g.stroke(); g.restore(); }
    out.leaf = finish(c);
  }
  { // 布目・皮のしみ(灰色。色は材質側で付ける)
    const [c] = paint(256, (u, v) => { const l = 205 + 34 * Math.sin(u * 402) * Math.sin(v * 402) + (fbm(u, v, 6, 91, 4) - 0.5) * 50; return [l, l, l]; }); out.cloth = finish(c);
    const [d] = paint(256, (u, v) => { const a = fbm(u, v, 5, 61, 6), p = tile(u, v, 60, 63), k = Math.abs(fbm(u, v, 7, 67, 4) - 0.5) < 0.012 ? 40 : 0, l = 150 + a * 130 - (p > 0.86 ? 45 : 0) - k; return [l, l * 0.985, l * 0.95]; }); out.rind = finish(d);
  }
  { const [c, g] = canvas(64), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.8)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); out.soft = finish(c); }
  return out;
}

// 物体に巻き付ける質感(UV不要)。質感の明暗を細かい凹凸にも使う
export function wrapMat(tex, scale, bump, o = {}, stripes = null) {
  const m = new T.MeshStandardMaterial(o);
  m.onBeforeCompile = (s) => {
    s.uniforms.uTri = { value: tex }; s.uniforms.uS2 = { value: new T.Color(stripes || 0) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp; varying vec3 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOp; varying vec3 vOn; uniform sampler2D uTri; uniform vec3 uS2;
      vec3 tri(){ vec3 w = pow(abs(normalize(vOn)), vec3(4.)); w /= w.x+w.y+w.z; vec3 p = vOp*${scale.toFixed(2)};
        return texture2D(uTri,p.zy).rgb*w.x + texture2D(uTri,p.xz).rgb*w.y + texture2D(uTri,p.xy).rgb*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 tc = tri(); ${stripes ? 'float sb = abs(fract(vOp.y*6.2)-.5); diffuseColor.rgb = mix(diffuseColor.rgb, uS2, smoothstep(.24,.26,sb));' : ''} diffuseColor.rgb *= tc;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float hh = tc.g*${bump.toFixed(3)}; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float de = dot(sx, r1);
          normal = normalize(abs(de)*normal - sign(de)*(dFdx(hh)*r1 + dFdy(hh)*r2)); }`);
  };
  m.customProgramCacheKey = () => `w${scale}|${bump}|${!!stripes}`;
  return m;
}

// ---------- 距離関数から滑らかな立体を作る ----------
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export function cone(p, a, b, ra, rb) { // 太さの変わる棒
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / (x * x + y * y + z * z), 0, 1);
  return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t, p[2] - a[2] - z * t) - mix(ra, rb, t);
}
export const ell = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = Math.hypot(x, y, z); return (k - 1) * Math.min(...r); };
export function mesh(f, lo, hi, d, color = null) { // surface nets
  const nx = Math.ceil((hi[0] - lo[0]) / d) + 1, ny = Math.ceil((hi[1] - lo[1]) / d) + 1, nz = Math.ceil((hi[2] - lo[2]) / d) + 1, V = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  const I = (x, y, z) => x + nx * (y + ny * z), p = [0, 0, 0];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { p[0] = lo[0] + x * d; p[1] = lo[1] + y * d; p[2] = lo[2] + z * d; V[I(x, y, z)] = f(p); }
  const pos = [], nor = [], col = [], idx = [];
  const E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    const v = (k) => V[I(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))];
    for (const [a, b] of E) { const u = v(a), w = v(b); if ((u < 0) === (w < 0)) continue; const t = u / (u - w), g = (s) => mix((a >> s) & 1, (b >> s) & 1, t); sx += g(0); sy += g(1); sz += g(2); n++; }
    if (!n) continue;
    id[I(x, y, z)] = pos.length / 3;
    const q = [lo[0] + (x + sx / n) * d, lo[1] + (y + sy / n) * d, lo[2] + (z + sz / n) * d], e = d * 0.6;
    const g = [0, 1, 2].map((k) => { const a = [...q], b = [...q]; a[k] += e; b[k] -= e; return f(a) - f(b); }), l = Math.hypot(...g) || 1;
    pos.push(...q); nor.push(g[0] / l, g[1] / l, g[2] / l);
    if (color) col.push(...color(q));
  }
  const quad = (a, b, c, e, flip) => { if (flip) idx.push(a, c, b, a, e, c); else idx.push(a, b, c, a, c, e); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const s = V[I(x, y, z)] < 0;
    if (s !== V[I(x + 1, y, z)] < 0) quad(id[I(x, y - 1, z - 1)], id[I(x, y, z - 1)], id[I(x, y, z)], id[I(x, y - 1, z)], !s);
    if (s !== V[I(x, y + 1, z)] < 0) quad(id[I(x - 1, y, z - 1)], id[I(x - 1, y, z)], id[I(x, y, z)], id[I(x, y, z - 1)], !s);
    if (s !== V[I(x, y, z + 1)] < 0) quad(id[I(x - 1, y - 1, z)], id[I(x, y - 1, z)], id[I(x, y, z)], id[I(x - 1, y, z)], !s);
  }
  const G = new T.BufferGeometry();
  G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  if (color) G.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  G.setIndex(idx);
  return G;
}
