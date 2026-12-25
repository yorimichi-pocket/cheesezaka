import * as T from '../vendor/three.min.js?v=71fc5f59';
import { rng, RULES } from './sim.js?v=71fc5f59';
import { textures, wrapMat, mesh, noise, clamp, mix, smooth, smin } from './sculpt.js?v=71fc5f59';
import { Runner } from './runner.js?v=71fc5f59';

const CH = 26, HAZE = 0x9dbcc4, UP = new T.Vector3(0, 1, 0);
const SUN = new T.Vector3(-0.52, 0.72, 0.3).normalize();
const D = new T.Object3D(), V1 = new T.Vector3(), V2 = new T.Vector3();

// 遠景: 坂の下に広がる谷、もや、雲
function sky() {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { haze: { value: new T.Color(HAZE) }, sun: { value: SUN }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 haze, sun; uniform float t;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.; a*=.5; } return s; }
      void main(){ vec3 v=normalize(d); float e=v.y, az=atan(v.x,-v.z); vec3 c;
        float r1=.0, r2=.0; if(abs(e)<.07){ r1=.012+.05*fb(vec2(az*3.+4.,1.)); r2=-.012+.045*fb(vec2(az*5.+20.,3.)); }
        if(e>r1){ c=mix(vec3(.50,.70,.88),vec3(.07,.25,.62),pow(clamp(e*1.5,0.,1.),.6));
          vec2 q=v.xz/(e+.16); float k=fb(q*1.1+vec2(t*.006,0.)); float a=smoothstep(.5,.78,k)*smoothstep(.02,.2,e);
          c=mix(c,mix(vec3(.72,.77,.84),vec3(1.05),smoothstep(.45,.75,fb(q*1.1+vec2(t*.006,0.)+sun.xz*.16)*-1.+1.25)),a*.92);
          c+=vec3(1.,.8,.5)*pow(max(dot(v,sun),0.),24.)*.25; }
        else if(e>r2) c=mix(vec3(.13,.25,.33),haze,.35+.3*smoothstep(r1,r2,e));
        else { vec2 g=v.xz/max(-e,.012); vec2 w=g*1.5+vec2(fb(g*.8),fb(g*.8+9.))*1.6; vec2 id=floor(w); float a=h(id);
          vec3 f=mix(vec3(.16,.27,.07),vec3(.40,.45,.15),a); f=mix(f,vec3(.52,.46,.20),step(.82,h(id+5.)));
          vec2 u=abs(fract(w)-.5); f=mix(f,vec3(.07,.14,.05),smoothstep(.43,.47,max(u.x,u.y))); f=mix(f,vec3(.06,.13,.05),smoothstep(.56,.62,fb(g*2.6+3.)));
          f=mix(vec3(.24,.32,.10),f,smoothstep(.03,.16,-e));
          c=mix(f,haze,clamp(.92-1.15*smoothstep(0.,.40,-e),.16,1.)); }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const s = new T.Mesh(new T.SphereGeometry(100, 40, 24), m);
  s.renderOrder = 10; // 最後に、見えている部分だけ描く
  s.frustumCulled = false;
  return s;
}

function cheeseGeo() { // 角の丸い円盤に、切り欠きと気泡の穴
  const r = rng(5), holes = [];
  for (let i = 0; i < 15; i++) { const a = 0.95 + (i / 15) * 5.0, w = (r() - 0.5) * 0.44, q = 0.05 + r() * 0.06; holes.push([Math.sin(a) * 0.76, w, Math.cos(a) * 0.76, q]); }
  for (const sd of [-1, 1]) for (let i = 0; i < 10; i++) { const a = 0.9 + r() * 5.0, d = 0.16 + r() * 0.46; holes.push([Math.sin(a) * d, sd * 0.33, Math.cos(a) * d, 0.05 + r() * 0.055]); }
  for (let i = 0; i < 8; i++) { const a = i % 2 ? 0.44 : -0.44, d = 0.2 + r() * 0.48; holes.push([Math.sin(a) * d, (r() - 0.5) * 0.4, Math.cos(a) * d, 0.04 + r() * 0.045]); }
  const wheel = (p) => { const d = Math.hypot(p[0], p[2]), a = d - 0.69, b = Math.abs(p[1]) - 0.245; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.06 + (noise(p[0] * 9 + 20, p[1] * 9 + 20, p[2] * 9 + 20) - 0.5) * 0.02; };
  const wedge = (p) => Math.abs(p[0]) * Math.cos(0.44) - p[2] * Math.sin(0.44); // 負なら切り欠きの中
  const f = (p) => { let d = wheel(p); d = -smin(-d, wedge(p), 0.025); for (const h of holes) d = Math.max(d, h[3] - Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2])); return d; };
  return mesh(f, [-0.8, -0.35, -0.8], [0.8, 0.35, 0.8], 0.031, (p) => {
    const inn = smooth(-0.004, -0.03, wheel(p)), n = noise(p[0] * 5 + 9, p[1] * 5 + 9, p[2] * 5 + 9);
    return [mix(mix(0.82, 0.96, n), 1.0, inn), mix(mix(0.38, 0.52, n), 0.76, inn), mix(mix(0.045, 0.09, n), 0.3, inn)];
  });
}
function rockGeo(seed) { // 面取りした石
  const r = rng(seed), pl = [];
  for (let i = 0; i < 13; i++) { const a = r() * 6.28, y = r() * 1.7 - 0.6, k = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y))); const l = Math.hypot(k, y); pl.push([Math.cos(a) * k / l, y / l, Math.sin(a) * k / l, 0.7 + r() * 0.3]); }
  const o = r() * 50 + 10;
  return mesh((p) => { let d = Math.hypot(p[0], p[1] * 1.15, p[2]) - 1.12; for (const q of pl) d = -smin(-d, -(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] - q[3]), 0.09); return d + (noise(p[0] * 2.6 + o, p[1] * 2.6 + o, p[2] * 2.6 + o) - 0.5) * 0.2 + (noise(p[0] * 8 + o, p[1] * 8 + o, p[2] * 8 + o) - 0.5) * 0.06; }, [-1.35, -0.6, -1.35], [1.35, 1.3, 1.35], 0.12);
}
// 葉の板を球状に並べる。法線は中心から外向きにして柔らかく見せる
function leafGeo(n, blobs, size, seed) {
  const r = rng(seed), P = [], N = [], U = [], C = [], I = [];
  for (let i = 0; i < n; i++) {
    const b = blobs[i % blobs.length], a = r() * 6.28, y = r() * 1.75 - 0.75, k = Math.sqrt(Math.max(0, 1 - y * y)), d = 0.72 + r() * 0.32;
    const nx = Math.cos(a) * k, nz = Math.sin(a) * k, c = [b[0] + nx * b[3] * d, b[1] + y * b[3] * d * 0.85, b[2] + nz * b[3] * d];
    D.position.set(0, 0, 0); D.rotation.set(r() * 6.28, r() * 6.28, r() * 6.28); D.updateMatrix();
    const s = size * (0.75 + r() * 0.5), o = P.length / 3, l = 0.62 + 0.38 * clamp((y + 0.8) / 1.5, 0, 1) + (r() - 0.5) * 0.16;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { V1.set((u - 0.5) * s, (v - 0.5) * s, 0).applyMatrix4(D.matrix); P.push(c[0] + V1.x, c[1] + V1.y, c[2] + V1.z); V2.set(nx, y + 0.35, nz).normalize(); N.push(V2.x, V2.y, V2.z); U.push(u, v); C.push(l, l, l); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}
function tuftGeo() {
  const r = rng(3), P = [], N = [], C = [], I = [];
  for (let b = 0; b < 6; b++) {
    const a = r() * 6.28, ox = (r() - 0.5) * 0.3, oz = (r() - 0.5) * 0.3, h = 0.13 + r() * 0.13, w = 0.011 + r() * 0.007, lean = 0.04 + r() * 0.09, cx = Math.cos(a), cz = Math.sin(a), o = P.length / 3;
    for (const [y, k] of [[0, 1], [0.55, 0.75], [1, 0]]) for (const s of k ? [-1, 1] : [0]) { P.push(ox + cx * w * k * s - cz * lean * y * y, y * h, oz + cz * w * k * s + cx * lean * y * y); N.push(0, 1, 0); const l = 0.42 + 0.75 * y; C.push(l, l, l * 0.92); }
    I.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}
const noFlip = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
function trunkGeo() {
  const g = new T.CylinderGeometry(0.13, 0.3, 4.6, 9, 5); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 4.6 + 0.5; p.setX(i, p.getX(i) * (1 + 0.7 * Math.pow(1 - y, 6)) + Math.sin(y * 3) * 0.12); p.setZ(i, p.getZ(i) * (1 + 0.7 * Math.pow(1 - y, 6))); p.setY(i, y * 4.6 - 0.3); }
  g.computeVertexNormals(); return g;
}
function logGeo(hw) {
  const g = new T.CylinderGeometry(0.42, 0.46, hw * 2, 22, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + (noise(p.getX(i) * 3 + 9, p.getY(i) * 1.6 + 9, p.getZ(i) * 3 + 9) - 0.5) * 0.22; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
}

// 品質段階: [画素密度, 草の見える区画数, 影の解像度]
function goalTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#c4261d'; g.fillRect(0, 0, 1024, 128);
  for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) if (x < 8 || x > 23) { g.fillStyle = (x + y) % 2 ? '#1c1c1e' : '#f6f2e8'; g.fillRect(x * 32, y * 32, 32, 32); }
  g.fillStyle = '#fff8e4'; g.font = '900 96px "Hiragino Sans","BIZ UDPGothic","Yu Gothic","Noto Sans JP","Noto Sans CJK JP",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ゴール', 512, 68);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
const Q = [[2, 3, 1536], [1.6, 3, 1536], [1.3, 2, 1024]];
export class View {
  constructor(canvas) {
    const R = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.02;
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
    const S = this.scene = new T.Scene();
    S.fog = new T.Fog(0x7f9f9a, 50, 185);
    this.sky = sky(); S.add(this.sky);
    { const e = new T.Scene(), k = sky(); e.add(k); const g = new T.PMREMGenerator(R); S.environment = g.fromScene(e, 0.02, 1, 200).texture; S.environmentIntensity = 0.55; g.dispose(); }
    S.add(new T.HemisphereLight(0xcfe4ff, 0x5d7a33, 0.75));
    const sun = this.sun = new T.DirectionalLight(0xffefd2, 3.5);
    sun.castShadow = true; sun.shadow.camera.left = sun.shadow.camera.bottom = -19; sun.shadow.camera.right = sun.shadow.camera.top = 19; sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.5;
    S.add(sun, sun.target);
    this.cam = new T.PerspectiveCamera(70, 1, 0.1, 210);

    const X = textures(), std = (o) => new T.MeshStandardMaterial(o);
    this.windT = { value: 0 };
    this.M = {
      ground: std({ map: X.grass, normalMap: X.grassN, vertexColors: true, roughness: 0.96, envMapIntensity: 0.5 }),
      rock: wrapMat(X.rock, 0.42, 0.05, { color: 0xd8d4cc, roughness: 0.93 }),
      cheese: wrapMat(X.rind, 1.1, 0.012, { vertexColors: true, roughness: 0.46 }),
      wood: std({ map: X.wood, normalMap: X.woodN, color: 0xffecd2, roughness: 0.9 }), fence: std({ map: X.wood, normalMap: X.woodN, color: 0xa8977f, roughness: 0.95 }),
      paint: std({ map: X.wood, normalMap: X.woodN, color: 0xffffff, emissive: 0xa39a86, roughness: 0.85 }),
      bark: std({ map: X.bark, normalMap: X.barkN, roughness: 0.97 }), rings: std({ map: X.rings, roughness: 0.9 }),
      hay: std({ map: X.hay, normalMap: X.hayN, roughness: 0.97 }), hayEnd: std({ map: X.hayEnd, normalMap: X.hayEndN, roughness: 0.97 }),
      leaf: std({ map: X.leaf, alphaTest: 0.5, side: T.DoubleSide, vertexColors: true, roughness: 0.8, envMapIntensity: 0.5 }),
      core: std({ color: 0x1c2a10, roughness: 1 }),
      blade: std({ vertexColors: true, side: T.DoubleSide, roughness: 0.85, envMapIntensity: 0.4 }),
      petal: std({ color: 0xffffff, emissive: 0x55534a, roughness: 0.8 }), clod: std({ color: 0x4d6a22, roughness: 1 }),
    };
    this.M.leaf.onBeforeCompile = noFlip;
    this.M.blade.onBeforeCompile = (s) => {
      noFlip(s); s.uniforms.uT = this.windT;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `vec3 transformed = position;
        vec3 ip = (modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float dd = distance(ip, cameraPosition);
        transformed *= smoothstep(48., 26., dd); float wv = sin(uT*2.3+ip.x*.55+ip.z*.4)+.5*sin(uT*5.1+ip.x*1.7);
        transformed.x += wv*.9*position.y*position.y; transformed.z += wv*.5*position.y*position.y;`);
    };
    for (const t of [X.hay, X.hayN]) t.repeat.set(4, 1.3);
    for (const t of [X.bark, X.barkN]) t.repeat.set(2, 2.4);
    this.G = {
      box: new T.BoxGeometry(1, 1, 1), rocks: [1, 2, 3].map((i) => rockGeo(i * 31)), hay: new T.CylinderGeometry(0.95, 0.95, 1.95, 36, 1), log: logGeo(2.2), trunk: trunkGeo(), tuft: tuftGeo(),
      bush: leafGeo(150, [[-0.55, 0.5, 0.1, 0.75], [0.5, 0.6, -0.1, 0.82], [0, 0.85, 0.15, 0.7], [0.1, 0.35, -0.65, 0.6], [-0.1, 0.35, 0.65, 0.62]], 0.62, 4), ball: new T.IcosahedronGeometry(1, 2), petal: new T.SphereGeometry(0.035, 6, 4),
      trees: [leafGeo(230, [[0, 5.6, 0, 1.7], [-1.2, 4.6, 0.3, 1.35], [1.25, 4.7, -0.2, 1.4], [0.1, 4.4, 1.2, 1.3], [0, 4.5, -1.2, 1.3], [0.3, 6.6, 0.1, 1.1]], 1.35, 8), leafGeo(210, [[0, 4.2, 0, 1.45], [0.2, 5.5, 0, 1.3], [-0.2, 6.7, 0.1, 1.05], [0.8, 4.0, 0.6, 1.0], [-0.8, 4.1, -0.6, 1.0]], 1.2, 9)],
      clod: new T.IcosahedronGeometry(1, 0),
    };
    this.shared = new Set(Object.values(this.G).flat());

    this.cheese = new T.Group(); this.roll = new T.Group();
    const w = new T.Mesh(cheeseGeo(), this.M.cheese); w.rotation.z = Math.PI / 2; w.castShadow = w.receiveShadow = true;
    this.roll.add(w); this.cheese.add(this.roll); S.add(this.cheese);
    const L = (shirt, stripe, pants, skin, hair) => ({ shirt, stripe, pants, skin, hair });
    this.people = [L(0xc4261d, 0xf1ece0, 0x24304f, 0xe0a37e, 0x2a1a11), L(0x2f62b5, null, 0x3d3d42, 0xc98a63, 0x18120e), L(0xe0a21a, null, 0x26262b, 0xe8b595, 0x5b3620), L(0x3f8a55, null, 0x4a3d30, 0x8a5637, 0x120d0a), L(0xe8e4da, null, 0x2c4468, 0xdda07a, 0x8a5a2a), L(0x6d4595, null, 0x2b2b30, 0xd4966f, 0x24170f)].map((l, i) => new Runner(X, l, i ? 1 : 0));
    for (const p of this.people) S.add(p.root);
    // 追っ手用: チーズの目印
    this.mark = new T.Mesh(new T.CylinderGeometry(0.26, 0, 0.5, 4), std({ color: 0xff4a26, emissive: 0xb02a10, roughness: 0.4 })); S.add(this.mark);
    this.clods = [...Array(40)].map(() => { const m = new T.Mesh(this.G.clod, this.M.clod); m.visible = false; m.userData = { t: 1, v: [0, 0, 0] }; S.add(m); return m; });
    this.dust = [...Array(14)].map(() => { const m = new T.Sprite(new T.SpriteMaterial({ map: X.soft, color: 0xc9bd98, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; m.userData = { t: 1 }; S.add(m); return m; });
    this.chunks = new Map(); this.shake = 0; this.level = 0; this.ema = 16; this.warm = 0;
    this.quality(0);
    addEventListener('resize', () => this.resize());
  }
  quality(i) {
    this.level = i; const s = this.sun.shadow;
    s.mapSize.set(Q[i][2], Q[i][2]); if (s.map) { s.map.dispose(); s.map = null; }
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, Q[i][0])); this.resize();
  }
  // コマ落ちが続く端末では画質を下げる。省電力の30fps制限のように、下げても変わらないときは戻す
  adapt(ms) {
    if (this.locked || ms > 400) return;
    this.warm += ms; if (this.warm < 1500) return; // 開始直後は数えない
    this.sum += ms; this.n++;
    if (this.sum < 3000) return;
    const avg = this.sum / this.n; this.ema = avg; this.calm();
    if (this.before) {
      const same = avg > this.before * 0.93, cap = avg > 31 && avg < 36;
      if (same && cap) { this.quality(this.level - 1); this.locked = true; return; }
      this.before = 0;
    }
    if (avg > 18.2 && this.level < 2) { this.before = avg; this.quality(this.level + 1); }
  }
  calm() { this.warm = 0; this.sum = 0; this.n = 0; }
  // 障害物などの描画準備を先に済ませ、初登場のときに止まらないようにする
  prepare() {
    this.ready = true; const g = new T.Group();
    for (const [type, hw, hd] of [['rock', 1.1, 1.1], ['hay', 1, 1], ['log', 2.2, 0.45], ['bush', 1.4, 1.4], ['ramp', 2, 1.4]]) g.add(this.obstacle({ id: 1, type, s: 10, x: this.c.center(10), hw, hd, rot: 1 }));
    this.scene.add(g); this.r.compile(this.scene, this.cam); this.scene.remove(g);
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w < h ? 72 : 56; this.cam.updateProjectionMatrix();
  }
  // 見た目の地面。横の傾きと起伏を足す(ルール上の高さは地面からの差なので影響しない)
  y(s, x) {
    const c = this.c, u = x - c.center(s), w = c.half(s), o = Math.max(0, Math.abs(u) - w - 1);
    const tilt = 0.15 * Math.sin(s / 68 + c.p[2] * 2) + 0.07 * Math.sin(s / 31 + c.p[0]);
    return c.ground(s) - 0.05 * s + tilt * u * (1 - 0.35 * smooth(10, 60, Math.abs(u))) + (noise(x * 0.16 + 500, s * 0.16 + 500) - 0.5) * 0.7 + (noise(x * 0.5 + 500, s * 0.5 + 500) - 0.5) * 0.14 + (noise(x * 0.045 + 90, s * 0.045 + 90) - 0.42) * Math.min(o, 40) * 0.24;
  }
  normal(s, x, out, e = 0.4) { return out.set(this.y(s, x - e) - this.y(s, x + e), 2 * e, -(this.y(s - e, x) - this.y(s + e, x))).normalize(); }
  setCourse(c) {
    for (const k of [...this.chunks.keys()]) this.drop(k);
    this.c = c; this.snap = true; this.job = null; this.calm();
    if (!this.ready) this.prepare();
    for (const p of [...this.clods, ...this.dust]) { p.visible = false; p.userData.t = 1; }
  }
  drop(k) {
    const g = this.chunks.get(k); this.scene.remove(g);
    g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !this.shared.has(o.geometry)) o.geometry.dispose(); });
    this.chunks.delete(k);
  }
  inst(g, geo, mat, list, cast = true) {
    if (!list.length) return null;
    const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
  }
  // 1区画分を少しずつ作る(yield の所で次のコマへ持ち越せる)
  build(k) { const it = this.make(k); while (!it.next().done); }
  *make(k) {
    const c = this.c, g = new T.Group(), s0 = k * CH, r = rng(c.seed ^ Math.imul(k + 99, 0x45d9f3b)), M = this.M, G = this.G;
    { // 地面
      const NS = 20, us = [-120, -80, -55, -40, -30, -23, -18, -14, -11.5]; for (let u = -10; u <= 10; u += 1) us.push(u); us.push(11.5, 14, 18, 23, 30, 40, 55, 80, 120);
      const P = [], N = [], U = [], C = [], I = [], n = us.length;
      for (let i = 0; i <= NS; i++) for (let j = 0; j < n; j++) {
        const s = s0 + (i / NS) * CH, x = c.center(s) + us[j]; P.push(x, this.y(s, x), -s); this.normal(s, x, V1, 0.6); N.push(V1.x, V1.y, V1.z); U.push(x / 2.7, s / 2.7);
        const m = noise(x * 0.12 + 300, s * 0.12 + 300), q = noise(x * 0.7 + 300, s * 0.7 + 300), out = smooth(-0.5, 1.5, Math.abs(us[j]) - c.half(s)), worn = smooth(0.5, 0.95, noise(x * 0.3 + 40, s * 0.09 + 40)) * (1 - out);
        const l = 0.92 + m * 0.62 + q * 0.26; C.push(l * mix(1, 0.86, out) + worn * 0.5, l * mix(0.93, 0.84, out) + worn * 0.16, l * 0.95 + worn * 0.14);
      }
      yield;
      for (let i = 0; i < NS; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; I.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new T.Float32BufferAttribute(C, 3)); geo.setIndex(I);
      const m = new T.Mesh(geo, M.ground); m.receiveShadow = true; g.add(m);
    }
    yield;
    { // 柵
      const L = [], n = 8, at = (i, sd, h) => { const s = s0 + (i / n) * CH, q = (v) => (noise(i + k * n + 900, sd * 7 + 50, v) - 0.5); const x = c.center(s) + sd * (c.half(s) + 0.55) + q(1.5) * 0.25; return new T.Vector3(x, this.y(s, x) + h + q(2.5) * 0.14, -s); };
      const beam = (a, b, w, d) => { D.position.copy(a).add(b).multiplyScalar(0.5); D.quaternion.setFromUnitVectors(UP, V1.copy(b).sub(a).normalize()); D.scale.set(w, a.distanceTo(b) + 0.12, d); D.updateMatrix(); L.push(D.matrix.clone()); };
      for (const sd of [-1, 1]) for (let i = 0; i < n; i++) {
        const p = at(i, sd, 0); beam(p.clone().setY(p.y - 0.3), p.clone().setY(p.y + 1.12), 0.15, 0.15);
        const wob = (noise(i + k * n + 77, sd * 9 + 40) - 0.5) * 0.16;
        beam(at(i, sd, 0.92), at(i + 1, sd, 0.92 + wob), 0.055, 0.13); beam(at(i, sd, 0.48), at(i + 1, sd, 0.48 - wob), 0.055, 0.13);
      }
      this.inst(g, G.box, M.fence, L);
    }
    yield;
    { // 木と外の茂み
      const t = [[], []], tr = [], b = [];
      for (let i = 0; i < 9; i++) {
        const s = s0 + r() * CH, u = (r() < 0.5 ? -1 : 1) * (c.half(s) + 5 + Math.pow(r(), 0.8) * 42), x = c.center(s) + u, z = 0.8 + r() * 0.75; if (noise(x * 0.05 + 70, s * 0.05 + 70) < 0.36) continue;
        D.position.set(x, this.y(s, x), -s); D.rotation.set(0, r() * 6.28, 0); D.scale.set(z, z * (0.9 + r() * 0.25), z); D.updateMatrix();
        if (r() < 0.72) { t[r() < 0.6 ? 0 : 1].push(D.matrix.clone()); tr.push(D.matrix.clone()); } else { D.scale.multiplyScalar(1.25); D.updateMatrix(); b.push(D.matrix.clone()); }
      }
      t.forEach((l, i) => this.inst(g, G.trees[i], M.leaf, l)); this.inst(g, G.trunk, M.bark, tr); this.inst(g, G.bush, M.leaf, b);
    }
    yield;
    { // 草の束と小花
      const n = 2800, m = new T.InstancedMesh(G.tuft, M.blade, n), fl = [], col = new T.Color(); m.name = 'grass'; m.receiveShadow = true;
      for (let i = 0; i < n; i++) {
        if (i % 150 === 149) yield;
        const s = s0 + r() * CH, w = c.half(s), out = i % 3 === 0, u = out ? (r() < 0.5 ? -1 : 1) * (w + 0.1 + r() * 5) : (r() * 2 - 1) * (w + 0.4), x = c.center(s) + u, q = noise(x * 0.7 + 300, s * 0.7 + 300), z = (out ? 1.25 + r() * 1.1 : 0.6 + r() * 0.65) * (0.7 + q * 0.6);
        D.position.set(x, this.y(s, x) - 0.012, -s); D.rotation.set(0, r() * 6.28, 0); D.scale.set(z * 1.1, z, z * 1.1); D.updateMatrix(); m.setMatrixAt(i, D.matrix);
        const dry = r() < 0.06; col.setHSL(dry ? 0.145 : 0.215 + r() * 0.045, dry ? 0.36 : 0.46, (dry ? 0.32 : 0.165) + r() * 0.07); m.setColorAt(i, col);
        if (i % 75 === 0 && noise(x * 0.2 + 11, s * 0.2 + 11) > 0.45) { D.position.y += 0.13 * z; D.scale.setScalar(0.8 + r() * 0.6); D.scale.y *= 0.5; D.updateMatrix(); fl.push(D.matrix.clone()); }
      }
      g.add(m); this.inst(g, G.petal, M.petal, fl, false);
    }
    for (const o of c.near(s0 - 3, s0 + CH + 3)) if (o.s >= s0 && o.s < s0 + CH) { yield; g.add(this.obstacle(o)); }
    if (RULES.goal >= s0 && RULES.goal < s0 + CH) g.add(this.gate(RULES.goal));
    this.scene.add(g); this.chunks.set(k, g);
  }
  gate(s) { // ゴールの門
    const g = new T.Group(), c = this.c, w = c.half(s) + 0.2, x0 = c.center(s), M = this.M;
    M.goal ||= new T.MeshStandardMaterial({ map: goalTex(), roughness: 0.8 });
    const a = V1.set(x0 - w, this.y(s, x0 - w), -s).clone(), b = V1.set(x0 + w, this.y(s, x0 + w), -s).clone();
    for (const p of [a, b]) { const m = new T.Mesh(this.G.box, M.fence); m.scale.set(0.28, 6.4, 0.28); m.position.set(p.x, p.y + 2.9, p.z); m.castShadow = true; g.add(m); }
    const m = new T.Mesh(this.G.box, [M.fence, M.fence, M.fence, M.fence, M.goal, M.fence]); m.scale.set(a.distanceTo(b), 2 * w / 8, 0.12); m.position.copy(a).add(b).multiplyScalar(0.5); m.position.y += 5.1; m.rotation.z = Math.atan2(b.y - a.y, 2 * w); m.castShadow = true; g.add(m);
    return g;
  }
  obstacle(o) {
    const g = new T.Group(), M = this.M, G = this.G, r = rng(o.id * 71 + 5);
    const add = (geo, mat, f) => { const m = new T.Mesh(geo, mat); f(m); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    if (o.type === 'rock') {
      add(G.rocks[o.id % 3], M.rock, (m) => { m.scale.set(1.12, 1.15, 1.08); m.rotation.y = o.rot; m.position.y = 0.2; });
      add(G.rocks[(o.id + 1) % 3], M.rock, (m) => { m.scale.setScalar(0.34); m.rotation.y = o.rot * 2; m.position.set(Math.cos(o.rot) * 1.1, 0.06, Math.sin(o.rot) * 1.0); });
    } else if (o.type === 'hay') add(G.hay, [M.hay, M.hayEnd, M.hayEnd], (m) => { m.rotation.z = Math.PI / 2; m.position.y = 0.88; });
    else if (o.type === 'log') {
      add(G.log, [M.bark, M.rings, M.rings], (m) => { m.rotation.set(o.rot, 0, Math.PI / 2, 'ZYX'); m.position.y = 0.36; });
      add(G.log, [M.bark, M.rings, M.rings], (m) => { const d = o.rot > 3 ? 1 : -1; m.scale.set(0.24, 0.1, 0.24); m.rotation.set(0.5, 0, -0.5 * d); m.position.set(d * 0.9, 0.8, 0.05); });
    } else if (o.type === 'bush') {
      add(G.bush, M.leaf, (m) => { m.scale.set(1.08, 1, 1.08); m.rotation.y = o.rot; });
      add(G.ball, M.core, (m) => { m.scale.set(0.95, 0.75, 0.95); m.position.y = 0.4; });
    } else { // 板のジャンプ台
      const len = o.hd * 2 + 0.3, a = Math.atan2(0.72, len), n = 8;
      for (let i = 0; i < n; i++) { const z = len / 2 - ((i + 0.5) / n) * len, h = ((i + 0.5) / n) * 0.72; add(G.box, i === n - 1 || i === n - 3 ? M.paint : M.wood, (m) => { m.rotation.set(a, 0, Math.PI / 2, 'XYZ'); m.scale.set(0.07, o.hw * 2 + (r() - 0.5) * 0.12, len / n - 0.025); m.position.set((r() - 0.5) * 0.06, h + 0.05, z); }); }
      for (const x of [-1, 0, 1]) { add(G.box, M.fence, (m) => { m.scale.set(0.12, 0.95, 0.12); m.position.set(x * (o.hw - 0.15), 0.22, -len / 2 + 0.12); }); add(G.box, M.fence, (m) => { m.rotation.x = a - Math.PI / 2; m.scale.set(0.1, len, 0.12); m.position.set(x * (o.hw - 0.15), 0.28, 0); }); }
    }
    g.position.set(o.x, this.y(o.s, o.x), -o.s); g.quaternion.setFromUnitVectors(UP, this.normal(o.s, o.x, V2, 0.9));
    return g;
  }
  puff(s, x, h = 0.15, n = 7) {
    const y = this.y(s, x); let d = Math.ceil(n / 3);
    for (const p of this.dust) if (d > 0 && p.userData.t >= 1) { d--; p.userData.t = 0; p.visible = true; p.position.set(x + (Math.random() - 0.5), y + h + 0.2, -s + (Math.random() - 0.5)); }
    for (const p of this.clods) { if (p.userData.t < 1) continue; if (n-- <= 0) break; p.visible = true; p.userData.t = 0; p.position.set(x, y + h, -s); p.scale.setScalar(0.012 + Math.random() * 0.026); p.userData.v = [(Math.random() - 0.5) * 6, 2 + Math.random() * 3.5, -7 + Math.random() * 6]; }
  }
  // v: {me, cheese, chaser, cpus, still, orbit}
  draw(v, dt, now) {
    if (!this.c) return;
    const c = this.c, me = v.me === 'cheese' ? v.cheese : v.chaser, z = v.cheese;
    this.windT.value = this.sky.material.uniforms.t.value = now;
    const k0 = Math.floor((me.s - 14) / CH), k1 = Math.floor((me.s + 132) / CH);
    for (const k of [...this.chunks.keys()]) if (k < k0 || k > k1) this.drop(k);
    if (this.snap) { this.job = null; for (let k = k0; k <= k1; k++) if (!this.chunks.has(k)) this.build(k); } else {
      if (this.job && (this.job.k < k0 || this.job.k > k1)) this.job = null;
      if (!this.job) for (let k = k0; k <= k1; k++) if (!this.chunks.has(k)) { this.job = { k, it: this.make(k) }; break; }
      const t0 = performance.now(), need = this.job && this.job.k * CH < me.s + 60; // 近くが足りないときだけ急ぐ
      while (this.job && (need || performance.now() - t0 < 1.5)) if (this.job.it.next().done) this.job = null;
    }
    const km = Math.floor(me.s / CH);
    for (const [k, g] of this.chunks) { const m = g.grass || (g.grass = g.getObjectByName('grass')); m.visible = k <= km + Q[this.level][1] - 1; m.count = k <= km ? 2800 : k === km + 1 ? 2000 : 900; } // 遠くは間引く

    // チーズ
    this.cheese.position.set(z.x, this.y(z.s, z.x) + z.h + 0.73, -z.s);
    this.roll.rotation.x -= (z.vs / 0.75) * dt * 0.5; // 目で追える程度の回転
    const slip = clamp((z.vx - c.bend(z.s) * z.vs) * 0.035, -0.4, 0.4);
    this.lean = (this.lean || 0) + (slip - (this.lean || 0)) * Math.min(1, dt * 9);
    this.cheese.rotation.set(0, -z.vx / Math.max(8, z.vs) * 0.8, -this.lean, 'YXZ');
    if (z.h < 0.05 && z.vs > 13 && Math.random() < dt * 9) this.puff(z.s - 0.4, z.x, 0.05, 1);
    // 人
    const all = [v.chaser, ...v.cpus];
    this.people.forEach((p, i) => {
      const e = all[i]; p.root.visible = !!e; if (!e) return;
      const back = e.vs < -0.5, sl = this.y(e.s - 0.5, e.x) - this.y(e.s + 0.5, e.x);
      p.pose(back ? { ...e, vs: -e.vs, vx: -e.vx } : e, dt, v.still, clamp(back ? -sl : sl, -0.45, 0.55));
      const yaw = back ? Math.PI - Math.atan2(e.vx, Math.max(4, -e.vs)) * -0.9 : -Math.atan2(e.vx, Math.max(8, e.vs)) * 0.9;
      p.yaw = this.snapped || p.yaw === undefined ? yaw : p.yaw + (yaw - p.yaw) * Math.min(1, dt * 11);
      p.root.position.set(e.x, this.y(e.s, e.x) + (v.still ? 0 : e.h * 0.7), -e.s); p.root.rotation.set(0, p.yaw, 0);
      if (e.st === 'miss' || e.st === 'trip' || v.still) { this.normal(e.s, e.x, V2, 0.6); p.root.quaternion.premultiply(D.quaternion.setFromUnitVectors(UP, V2)); }
      if (e.st === 'miss' && e.vs > 5 && Math.random() < dt * 25) this.puff(e.s, e.x, 0.05, 2);
    });
    this.mark.visible = v.me === 'chaser' && !v.still;
    this.mark.position.set(z.x, this.y(z.s, z.x) + z.h + 2.15 + Math.sin(now * 5) * 0.12, -z.s); this.mark.rotation.y = now * 1.5;
    for (const p of this.clods) { const u = p.userData; if (u.t >= 1) { p.visible = false; continue; } u.t += dt * 1.4; u.v[1] -= 13 * dt; p.position.x += u.v[0] * dt; p.position.y += u.v[1] * dt; p.position.z += u.v[2] * dt; p.rotation.x += dt * 9; p.rotation.z += dt * 7; }
    for (const p of this.dust) { const u = p.userData; if (u.t >= 1) { p.visible = false; continue; } u.t += dt * 1.3; p.scale.setScalar(0.5 + u.t * 1.9); p.position.y += dt * 0.5; p.material.opacity = 0.34 * (1 - u.t); }

    // カメラ
    const back = v.me === 'cheese' ? 5.9 : 5.5, s = me.s, up = v.me === 'cheese' ? 3.2 : 3.6;
    const far = Math.abs(s - this.cs) > 15; if (this.snap || far) this.cs = s;
    this.cs += (s - this.cs) * (this.snap ? 1 : 1 - Math.exp(-dt * 22));
    const tx = me.x * 0.85 + c.center(s) * 0.15, ty = mix(this.y(s, me.x), this.y(this.cs - back, tx), 0.55) + me.h * 0.4 + up, f = this.snap || far ? 1 : 1 - Math.exp(-dt * 9);
    if (this.snap) { this.cx = tx; this.cy = ty; this.cr = 0; }
    this.cx += (tx - this.cx) * f; this.cy += (ty - this.cy) * f;
    this.snap = false; this.shake = Math.max(0, this.shake - dt * 2.5);
    const q = this.shake * 0.25, rnd = () => (Math.random() - 0.5) * q;
    this.cam.position.set(this.cx + rnd(), Math.max(this.cy, this.y(this.cs - back, this.cx) + 1.6) + rnd(), -(this.cs - back));
    const la = 8, lx = mix(this.cx, c.center(s + 14) + (me.x - c.center(s)) * 0.7, 0.3);
    this.cam.lookAt(lx, mix(this.y(s, me.x) - 0.32 * la, this.y(s + la, lx), 0.6) + 0.75, -(this.cs + la));
    const roll = -(this.y(s, me.x + 2) - this.y(s, me.x - 2)) / 4 * 0.35; this.cr += (roll - this.cr) * Math.min(1, dt * 3); this.cam.rotateZ(this.cr); // 傾きを少しだけ強調
    this.people.forEach((p, i) => { if (all[i] && all[i] !== me && all[i].s < this.cs - back + 2.6) p.root.visible = false; }); // 目の前をふさぐ人は隠す
    this.sky.position.copy(this.cam.position);
    // 影は自分の少し先を中心に。ちらつき防止に位置を丸める
    const gx = Math.round(me.x), gs = Math.round(s + 8), gy = Math.round(this.y(gs, gx));
    this.sun.target.position.set(gx, gy, -gs); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 45);
    this.r.render(this.scene, this.cam);
  }
}
