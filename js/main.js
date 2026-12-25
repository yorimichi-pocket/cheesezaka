import * as S from './sim.js?v=71fc5f59';
import { View } from './render.js?v=71fc5f59';
import { Net, Remote, pack, newCode } from './net.js?v=71fc5f59';
import { sfx, unlock, setMute, muted } from './sound.js?v=71fc5f59';

const $ = (id) => document.getElementById(id);
const show = (id) => { for (const e of document.querySelectorAll('.screen')) e.hidden = e.id !== id; document.body.classList.toggle('playing', !id); };
const rec = (g, i) => `${m1(g.results[i])} m${g.results[i] >= S.RULES.goal ? ` ${m1(g.times[i])}秒` : ''}`; // ゴールしたら時間も
const m1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const view = new View($('c'));
let net = null, G = null, host = false, solo = false, lastSend = 0, again = [false, false];

// ---------- 操作 ----------
const keys = new Set(), stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
let pounce = false;
const R = 52;
const cv = $('c');
cv.addEventListener('pointerdown', (e) => {
  unlock();
  if (stick.id !== null || !G) return;
  Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
  try { cv.setPointerCapture(e.pointerId); } catch { /* 合成イベント */ }
  $('joy').hidden = false; $('joy').style.transform = `translate(${e.clientX}px,${e.clientY}px)`; $('knob').style.transform = '';
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let x = (e.clientX - stick.x0) / R, y = (e.clientY - stick.y0) / R;
  const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
  $('knob').style.transform = `translate(${x * R}px,${y * R}px)`;
  const dead = (v) => (Math.abs(v) < 0.12 ? 0 : Math.max(-1, Math.min(1, (v - Math.sign(v) * 0.12) / 0.7)));
  stick.x = dead(x); stick.y = dead(-y);
});
const lift = (e, fire) => {
  if (e.pointerId !== stick.id) return;
  stick.id = null; stick.x = stick.y = 0; $('joy').hidden = true;
  if (fire) pounce = true;
};
cv.addEventListener('pointerup', (e) => lift(e, true));
cv.addEventListener('pointercancel', (e) => lift(e, false));
for (const t of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) cv.addEventListener(t, (e) => e.preventDefault(), { passive: false });
addEventListener('keydown', (e) => {
  if (!G) return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  unlock();
  if (e.code === 'Space' && !e.repeat) pounce = true;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function input() {
  const k = (...a) => (a.some((c) => keys.has(c)) ? 1 : 0);
  const x = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), y = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS');
  const o = { x: x || stick.x, y: y || stick.y, pounce };
  pounce = false;
  return o;
}

// ---------- 試合 ----------
const iAmCheese = (round) => (solo ? solo === 'cheese' : (round === 0) === host); // solo: false / 'cheese' / 'chaser'

function prepare(m, seed, round, results, times = []) {
  const c = new S.Course(seed), ch = iAmCheese(round);
  const cheese = S.newCheese(c), chaser = S.newChaser(c, -S.RULES.startGap);
  if (solo && ch) chaser.cpu = { i: 9, r: S.rng(seed + 5), speed: 0.98, off: 0, offT: 0, aim: 0 };
  G = { m, seed, round, results, times, c, ch, cheese, chaser, cpus: [], rem: null, remCpu: [], phase: 'wait', goAt: 0, acc: 0, left: S.RULES.time, beep: 4, oppSt: 'run' };
  if (solo && !ch) G.bot = S.newCheeseBot(seed);
  if (!solo) G.rem = new Remote(ch ? chaser : cheese);
  pounce = false;
  view.setCourse(c);
  show(null);
  $('role').textContent = ch ? 'あなたはチーズ' : 'あなたは追っ手';
  $('role').className = ch ? 'cheese' : 'chaser';
  $('tip').textContent = ch ? '上で加速。ジャンプ台で高くはねると捕まらない' : '近づいたら指を離して飛びつく(PCはスペース)';
  $('intro').hidden = false; $('count').textContent = solo ? '' : '相手を待っています';
  $('rnd').textContent = solo ? '練習' : `${round + 1}回戦`;
  $('target').textContent = round === 1 ? `目標 ${rec(G, 0)}` : `ゴール ${S.RULES.goal} m`;
  $('toast').textContent = '';
  if (solo) G.goAt = performance.now() + 3300;
  else if (host) { G.meReady = true; tryGo(); }
  else net.send({ k: 'ready', m, r: round });
}
let early = null; // こちらの準備より先に届いた ready
function tryGo() {
  if (!host || !G || G.phase !== 'wait' || G.goAt) return;
  if (!early || early.m !== G.m || early.r !== G.round) return;
  G.goAt = performance.now() + 3300;
  net.send({ k: 'go', m: G.m, r: G.round, at: G.goAt });
}
function newMatch() {
  again = [false, false];
  const m = (Date.now() % 1e9), seed = (Math.random() * 2 ** 31) | 0;
  if (!solo) net.send({ k: 'match', m, seed });
  prepare(m, seed, 0, []);
}

function finish(dist, why, t) { // どちらの端末でも、確定した記録で1回だけ呼ぶ
  if (!G || G.phase === 'over') return;
  G.phase = 'over'; G.why = why; G.results[G.round] = dist; G.times[G.round] = t;
  const safe = why === 'time' || why === 'goal';
  sfx(safe ? 'win' : 'catch'); view.shake = safe ? 0 : 1;
  view.puff(G.cheese.s, G.cheese.x, 0.6, 14);
  const g = G;
  $('count').textContent = ''; $('intro').hidden = true; $('menu').hidden = true; $('toast').textContent = '';
  $('big').textContent = why === 'goal' ? (G.ch ? 'ゴール！' : 'ゴールされた！') : why === 'time' ? (G.ch ? '逃げきった！' : '逃げられた！') : !G.ch ? (why === 'cpu' ? 'CPUが捕まえた！' : '捕まえた！') : why === 'cpu' ? 'CPUに捕まった！' : '捕まった！';
  $('bigsub').textContent = rec(G, G.round);
  $('banner').hidden = false;
  setTimeout(() => {
    if (G !== g) return;
    $('banner').hidden = true;
    if (!solo && g.round === 0) prepare(g.m, g.seed, 1, g.results, g.times);
    else result(g);
  }, 3000);
}
function endAsCheese(why) {
  const d = why === 'goal' ? S.RULES.goal : Math.max(0, Math.min(S.RULES.goal - 0.1, Math.round(G.cheese.s * 10) / 10)), t = Math.round((S.RULES.time - G.left) * 10) / 10;
  if (!solo) net.send({ k: 'end', m: G.m, r: G.round, d, why, t });
  finish(d, why, t);
}

function result(g) {
  G = null; hideHud();
  show('result');
  const ia = host || solo ? 0 : 1, ib = 1 - ia, a = g.results[ia], b = g.results[ib];
  const win = a !== b ? a - b : a >= S.RULES.goal ? g.times[ib] - g.times[ia] : 0; // 両者ゴールなら早いほう
  $('barB').closest('.row').hidden = solo;
  $('whoA').textContent = !solo ? 'あなた' : g.ch ? '逃げた距離' : 'チーズが逃げた距離';
  if (solo) $('verdict').textContent = g.ch ? (g.why === 'goal' ? 'ゴール！' : '記録') : g.why === 'human' ? '捕まえた！' : '逃げられた';
  else { $('verdict').textContent = win > 0 ? 'あなたの勝ち！' : win < 0 ? 'あなたの負け' : '引き分け'; sfx(win >= 0 ? 'win' : 'lose'); }
  const top = Math.max(a, solo ? 0 : b, 1);
  $('distA').textContent = rec(g, ia); $('barA').style.width = `${(a / top) * 100}%`;
  if (!solo) { $('distB').textContent = rec(g, ib); $('barB').style.width = `${(b / top) * 100}%`; }
  $('again').disabled = false; $('again').textContent = 'もう1回';
  if (!solo && a === b && win) $('verdict').textContent += '(タイム差)';
  $('againNote').textContent = solo ? (g.ch ? '' : '短い距離で捕まえるほど上手です') : again[1] ? '相手はもう1回を希望しています' : '新しいコースで対戦します';
}
function checkAgain() {
  if (again[0] && again[1] && host) newMatch();
}
$('again').onclick = () => {
  unlock();
  if (solo) return newMatch();
  again[0] = true; net.send({ k: 'again' });
  $('again').disabled = true; $('again').textContent = '相手を待っています'; $('againNote').textContent = '';
  checkAgain();
};

// ---------- 中断 ----------
// 対戦中は2人とも止まり、どちらからでも再開できる
function pause(mine = true) {
  if (!G || G.phase !== 'run') return;
  G.phase = 'pause'; G.resumeAt = 0;
  stick.id = null; stick.x = stick.y = 0; $('joy').hidden = true; keys.clear(); pounce = false;
  $('menuNote').textContent = solo ? '' : mine ? '相手の画面も止まっています' : '相手が中断しました';
  $('menu').hidden = false;
  if (mine && !solo) net.send({ k: 'pause', m: G.m, r: G.round });
}
function resume(mine = true) {
  if (!G || G.phase !== 'pause' || G.resumeAt) return;
  $('menu').hidden = true; G.resumeAt = performance.now() + 2000; G.beep = 3;
  if (mine && !solo) net.send({ k: 'resume', m: G.m, r: G.round });
}
$('pause').onclick = () => pause();
$('resume').onclick = () => { unlock(); resume(); };
addEventListener('keydown', (e) => { if (e.code === 'Escape' && G && !e.repeat) (G.phase === 'pause' ? resume : pause)(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && solo) pause(); });

// ---------- 通信 ----------
function onData(d) {
  const same = G && d.m === G.m && d.r === G.round;
  switch (d.k) {
    case 'match': if (!host) { again = [false, false]; prepare(d.m, d.seed, 0, []); } break;
    case 'ready': if (host) { early = d; tryGo(); } break;
    case 'go': if (same) G.goAt = d.at - net.offset; break;
    case 'again': again[1] = true; if (!$('result').hidden && !again[0]) $('againNote').textContent = '相手はもう1回を希望しています'; checkAgain(); break;
    case 'pause': if (same) pause(false); break;
    case 'resume': if (same) resume(false); break;
    case 'catch': if (same && G.ch && (G.phase === 'run' || G.phase === 'pause')) endAsCheese('human'); break;
    case 'end': if (same && !G.ch) { G.cheese.s = d.d; finish(d.d, d.why, d.t); } break;
    case 's':
      if (!same || G.phase === 'over') break;
      G.rem.push(d.e, net.age(d.t), d.t, d.st);
      if (G.ch) { if (d.st !== G.oppSt) { G.oppSt = d.st; if (d.st === 'lunge' && G.cheese.s - G.rem.e.s < 12) sfx('lunge'); } } else {
        G.left = d.left - net.age(d.t);
        d.c.forEach((q, i) => { (G.remCpu[i] ||= new Remote(S.newChaser(G.c, q[0]))).push(q, net.age(d.t), d.t, q[6]); });
        if (d.c.length > (G.nCpu || 0)) { G.nCpu = d.c.length; toast('CPUの追っ手が増えた！'); }
      }
  }
}
const NET_TEXT = {
  ready: '', noroom: '部屋が見つかりません。相手の画面が開いているか確認してください。自動で探し直しています。',
  neterr: '接続の中継につながりません。電波を確認してください。自動でつなぎ直しています。',
  full: 'この部屋では別の2人が対戦中です。', unsupported: 'このブラウザでは対戦できません。SafariかChromeで開いてください。',
};
function connect(code) {
  net?.close();
  net = new Net(code, host, {
    status: (k) => { if (net?.live) return; $('netmsg').textContent = NET_TEXT[k] || ''; if (k === 'full') $('roomState').textContent = '入れませんでした'; },
    open: () => { $('netmsg').textContent = ''; sfx('go'); lobby(); },
    lost: () => { G = null; early = null; again = [false, false]; hideHud(); lobby(); $('netmsg').textContent = '相手との接続が切れました。つながると、試合を最初から始められます。'; },
    data: onData,
  });
  lobby();
}
function lobby() {
  if (G) return;
  show('room');
  const on = net.live;
  $('roomState').textContent = on ? 'つながりました！' : host ? '相手を待っています' : '部屋につないでいます';
  $('invite').hidden = !host || on;
  $('start').hidden = !(host && on);
  $('roomNote').textContent = on ? (host ? '1回戦はあなたがチーズです' : '1回戦はあなたが追っ手です。相手が始めるのを待っています') : host ? 'リンクを送ったら、この画面を開いたまま待ってください' : '';
}
const link = () => `${location.origin}${location.pathname}#${net.code}`;
$('make').onclick = () => { unlock(); host = true; solo = false; connect(newCode()); $('url').value = link(); $('share').hidden = !navigator.share; };
$('share').onclick = () => navigator.share({ title: 'にげろ！チーズ坂', text: 'チーズ坂で勝負！', url: link() }).catch(() => {});
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(link()); } catch { $('url').select(); document.execCommand('copy'); }
  $('copy').textContent = 'コピーしました'; setTimeout(() => { $('copy').textContent = 'リンクをコピー'; }, 1800);
};
$('start').onclick = () => { unlock(); if (net?.live) newMatch(); };
for (const [id, role] of [['solo', 'cheese'], ['soloC', 'chaser']]) $(id).onclick = () => { unlock(); solo = role; host = true; newMatch(); };
$('join').onclick = () => { unlock(); solo = false; host = false; connect(location.hash.slice(1)); };
const home = () => {
  net?.close(); net = null; G = null; solo = false; hideHud();
  history.replaceState(null, '', location.pathname + location.search);
  $('netmsg').textContent = ''; top0();
};
for (const b of [...document.querySelectorAll('.home'), $('quit')]) b.onclick = home;
$('mute').onclick = () => { setMute(!muted()); label(); };
const label = () => { $('mute').textContent = muted() ? '音 オフ' : '音 オン'; };
label();
function top0() {
  const inv = /^#[a-z2-9]{8}$/.test(location.hash);
  $('join').hidden = !inv; $('make').hidden = inv; $('solos').hidden = inv; $('invited').hidden = !inv;
  show('title');
}
addEventListener('hashchange', () => { if (!G && !net) top0(); });
addEventListener('pagehide', (e) => { if (!e.persisted) net?.send({ k: 'bye' }); });

// ---------- 表示 ----------
let toastT = 0;
function toast(t) { $('toast').textContent = t; toastT = 1.6; }
const chips = [...Array(6)].map((_, i) => { const d = document.createElement('div'); d.className = i ? 'chip' : 'chip foe'; d.hidden = true; $('chips').append(d); return d; });
function hideHud() { chips.forEach((c) => { c.hidden = true; }); $('banner').hidden = true; $('intro').hidden = true; $('menu').hidden = true; $('pause').hidden = true; $('joy').hidden = true; stick.id = null; stick.x = stick.y = 0; }
const put = (el, t) => { if (el.last !== t) { el.last = t; el.textContent = t; } }; // 変わったときだけ書き換える
function hud(dt) {
  const z = G.cheese, h = G.chaser, all = [h, ...G.cpus];
  put($('dist'), Math.max(0, Math.floor(z.s)));
  put($('time'), Math.max(0, Math.ceil(G.left))); $('time').classList.toggle('hot', G.left <= 10);
  put($('gap'), Math.round(Math.abs(z.s - h.s)));
  $('pause').hidden = G.phase !== 'run';
  toastT -= dt; if (toastT <= 0 && $('toast').textContent) $('toast').textContent = '';
  // チーズ側: カメラに映らない後ろの追っ手を下端に出す
  chips.forEach((el, i) => {
    const e = all[i], d = e ? z.s - e.s : 0, on = G.phase === 'run' && e && (G.ch ? d > 1.5 && d < 30 : i === 0 && d < -2);
    el.hidden = !on; if (!on) return;
    const x = 50 + Math.max(-44, Math.min(44, (e.x - z.x) * (G.ch ? 6 : -6)));
    el.style.left = `${x}%`; el.style.transform = `translateX(-50%) scale(${1.25 - Math.abs(d) / 50})`; el.style.opacity = G.ch ? 1.15 - d / 32 : 1; el.style.zIndex = 99 - Math.round(d);
    const t = G.ch ? `▲ ${Math.round(d)}m` : `▼ チーズは後ろ ${Math.round(-d)}m・下で止まれる`; if (el.textContent !== t) el.textContent = t;
    el.classList.toggle('near', G.ch && d < 5);
  });
}

const EV = { bump: 'bump', wall: 'soft', bush: 'bush', jump: 'jump', hop: 'hop', land: 'soft', lunge: 'lunge', trip: 'bump', miss: 'soft' };
let bushT = 0;
function feel(e) {
  if (!e.ev) return;
  if (e.ev === 'bush') { if (bushT > 0) return; bushT = 0.4; }
  if (EV[e.ev]) sfx(EV[e.ev]);
  if (e.ev === 'bump' || e.ev === 'trip') { view.shake = 0.8; navigator.vibrate?.(40); }
  if (e.ev !== 'jump' && e.ev !== 'lunge') view.puff(e.s, e.x);
}

function chase(inp) { // 自分が追っ手のとき
  const { c, cheese: z, chaser: h } = G;
  h.lead = z.s - h.s;
  const d = S.dash(h) > 0.06;
  if (d && !G.dash && h.st === 'run') { G.dash = true; toast('追い上げダッシュ！'); sfx('jump'); }
  if (h.lead < S.RULES.dashFrom) G.dash = false;
  S.stepChaser(c, h, inp); feel(h);
}
// 計算は1/60秒刻み、描画は画面の更新に合わせる。間の位置を補って動きをなめらかにする
const keep = (e) => { e.ps = e.s; e.px = e.x; e.ph = e.h; };
function tween(e, a) {
  const v = e.view || (e.view = {});
  const on = e.ps !== undefined && Math.abs(e.s - e.ps) < 3;
  v.s = on ? e.ps + (e.s - e.ps) * a : e.s; v.x = on ? e.px + (e.x - e.px) * a : e.x; v.h = on ? e.ph + (e.h - e.ph) * a : e.h;
  v.vs = e.vs; v.vx = e.vx; v.st = e.st;
  return v;
}
function step(inp) {
  const { c, cheese: z, chaser: h } = G;
  if (G.ch || solo) {
    if (G.ch) {
      S.stepCheese(c, z, inp); feel(z);
      if (z.heat >= 1 && !G.hot) { G.hot = true; toast('ブレーキが効かない！'); }
      if (z.heat < 0.4) G.hot = false;
    } else {
      S.stepCheese(c, z, S.cheeseThink(c, z, [h, ...G.cpus], G.bot));
      chase(inp);
    }
    if (solo && G.ch) S.stepChaser(c, h, S.cpuThink(c, h, z));
    if (!G.bot && G.cpus.length < S.cpuCount(z.s)) { G.cpus.push(S.newCpu(c, z, G.cpus.length, G.seed)); toast('CPUの追っ手が増えた！'); }
    for (const e of G.cpus) S.stepChaser(c, e, S.cpuThink(c, e, z));
    if (z.s >= S.RULES.goal) return endAsCheese('goal');
    if (solo && S.catches(h, z)) return endAsCheese(G.ch ? 'cpu' : 'human');
    for (const e of G.cpus) if (S.catches(e, z)) return endAsCheese('cpu');
  } else {
    chase(inp);
    if (S.catches(h, z) && G.rem.stale < 700) { G.phase = 'claim'; G.claimT = performance.now(); net.send({ k: 'catch', m: G.m, r: G.round }); }
  }
}
function sendState(now) {
  if (solo || !G || G.phase === 'wait' || G.phase === 'pause' || G.phase === 'over' || now - lastSend < 48) return;
  lastSend = now;
  const me = G.ch ? G.cheese : G.chaser, d = { k: 's', m: G.m, r: G.round, t: now, e: pack(me), st: me.st || 'run' };
  if (G.ch) { d.left = G.left; d.c = G.cpus.map((e) => [...pack(e), e.st]); }
  net.send(d);
}

// タイトルの背景: 自動で転がり続ける
let dm = null;
function demo(dt, now) {
  if (!dm || view.c !== dm.c || dm.z.s > 960) {
    const c = new S.Course(2024), z = S.newCheese(c); z.s = 60; z.x = c.center(60);
    dm = { c, z, p: [0, 1, 2].map((i) => S.newCpu(c, z, i, 9)), acc: 0 };
    dm.p.forEach((e, i) => { e.s = z.s - 1 + i * 1.6; e.x = z.x + [-2.4, 2.2, -3.6][i]; }); view.setCourse(c);
  }
  const { c, z, p } = dm;
  for (dm.acc += dt; dm.acc >= S.DT; dm.acc -= S.DT) {
    keep(z); p.forEach(keep);
    S.stepCheese(c, z, { x: S.steer(c, z, 0, 20, 0.8), y: -0.45 });
    p.forEach((e, i) => { S.stepChaser(c, e, { x: S.steer(c, e, z.x - c.center(z.s) + [-2.4, 2.2, -3.8][i], 14, 0.6), y: z.s + [0.5, 2, -1.5][i] > e.s ? 0.6 : -0.9, pounce: false }); if (z.s - e.s > 14) S.placeBehind(c, e, z); });
  }
  view.draw({ me: 'cheese', cheese: tween(z, dm.acc / S.DT), chaser: tween(p[0], dm.acc / S.DT), cpus: p.slice(1).map((e) => tween(e, dm.acc / S.DT)) }, dt, now / 1000);
}

let prev = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts || performance.now(), dt = Math.max(0, Math.min(0.25, (now - prev) / 1000));
  view.adapt(now - prev); prev = now; bushT -= dt;
  if (!G) { if (!$('title').hidden) demo(dt, now); return; }
  if (G.phase === 'wait') {
    pounce = false;
    if (G.goAt) {
      const n = Math.ceil((G.goAt - now) / 1000);
      if (n < G.beep) { G.beep = n; if (n > 0 && n <= 3) { $('count').textContent = n; sfx('beep'); } }
      if (now >= G.goAt) { G.phase = 'run'; G.endAt = G.goAt + S.RULES.time * 1000; $('intro').hidden = true; toast(G.ch ? 'にげろ！' : 'つかまえろ！'); sfx('go'); }
    }
  }
  if (G.phase === 'pause' && G.resumeAt) {
    const n = Math.ceil((G.resumeAt - now) / 1000);
    if (n > 0 && n < G.beep) { G.beep = n; toast(`${n}`); sfx('beep'); }
    if (n <= 0) { G.phase = 'run'; G.acc = 0; pounce = false; G.endAt = now + G.left * 1000; toast('再開！'); sfx('go'); }
  }
  if (G.phase === 'run') {
    if (G.ch || solo) G.left = (G.endAt - now) / 1000; else G.left -= dt;
    G.acc += dt;
    const inp = input();
    while (G.acc >= S.DT && G.phase === 'run') { G.acc -= S.DT; keep(G.cheese); keep(G.chaser); G.cpus.forEach(keep); step(inp); inp.pounce = false; }
    if (G.phase === 'run' && (G.ch || solo) && G.left <= 0) endAsCheese('time');
  }
  if (G.rem && G.phase !== 'over' && G.phase !== 'pause') {
    Object.assign(G.ch ? G.chaser : G.cheese, G.rem.step(dt));
    if (!G.ch) G.cpus = G.remCpu.map((r) => r.step(dt));
  }
  sendState(now);
  hud(dt);
  const still = G.phase === 'over' || G.phase === 'claim';
  const a = still ? 1 : G.acc / S.DT, far = G.rem ? 1 : a; // 通信相手の位置は毎コマ計算済み
  view.draw({ me: G.ch ? 'cheese' : 'chaser', cheese: tween(G.cheese, G.ch ? a : far), chaser: tween(G.chaser, G.ch ? far : a), cpus: G.cpus.map((e) => tween(e, G.ch ? a : far)), still: G.phase === 'over' }, G.phase === 'pause' ? 0 : still ? dt * 0.1 : dt, now / 1000);
}
top0();
document.body.classList.add('ready');
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { view.calm(); prev = performance.now(); });
// 画面が消えないようにする(対応端末のみ)
document.addEventListener('pointerdown', () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); });
if (window.CHEESE_TEST) window.CHEESE_TEST.get = () => ({ G, net, S, view });
