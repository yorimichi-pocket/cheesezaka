// PeerJS による1対1通信。切れたら自動でつなぎ直す。
// 自前の中継を使うときだけ window.CHEESE_PEER に PeerJS のオプションを入れる
const PREFIX = 'nigero-cheesezaka-v1-';
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ABC[b % ABC.length]).join('');

export class Net {
  // on: {open(), lost(), data(msg), status(kind)}
  constructor(code, host, on) {
    Object.assign(this, { code, host, on, conn: null, live: false, last: 0, pings: [], offset: 0, rtt: 0 });
    this.token = newCode();
    this.start();
    this.timer = setInterval(() => this.tick(), 1000);
    this.onVis = () => { if (!document.hidden) { this.last = performance.now(); this.wake(); } };
    document.addEventListener('visibilitychange', this.onVis);
  }
  start() {
    const opt = window.CHEESE_PEER || {};
    const p = this.peer = this.host ? new Peer(PREFIX + this.code, opt) : new Peer(opt);
    this.born = performance.now();
    p.on('open', () => { this.on.status('ready'); if (!this.host) this.dial(); });
    p.on('connection', (c) => this.incoming(c));
    p.on('error', (e) => {
      if (this.peer !== p || this.closed) return;
      if (e.type === 'peer-unavailable') { this.on.status('noroom'); this.pending = null; }
      else if (e.type === 'browser-incompatible') this.on.status('unsupported');
      else if (!this.live) this.on.status('neterr');
    });
  }
  wake() {
    if (this.closed) return;
    if (this.peer.destroyed) this.start();
    else if (this.peer.disconnected && performance.now() - this.born > 2500) { this.born = performance.now(); try { this.peer.reconnect(); } catch { this.peer.destroy(); } }
  }
  dial() {
    if (this.live || this.closed || !this.peer.open) return;
    if (this.pending) this.pending.close();
    const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json', metadata: { token: this.token } });
    if (!c) return;
    this.pending = c; this.dialed = performance.now();
    this.bind(c);
  }
  incoming(c) {
    if (!this.host) return c.close();
    const busy = this.live && c.metadata?.token !== this.guest && performance.now() - this.last < 4000;
    if (busy) { c.on('open', () => { c.send({ k: 'full' }); setTimeout(() => c.close(), 800); }); return; }
    this.bind(c);
  }
  bind(c) {
    c.on('open', () => {
      if (this.closed) return c.close();
      const old = this.conn;
      if (old && old !== c) { this.conn = null; old.close(); if (this.live) { this.live = false; this.on.lost(); } }
      this.conn = c; this.pending = null; this.live = true; this.guest = c.metadata?.token;
      this.last = performance.now(); this.pings = []; this.rtt = 0;
      for (let i = 0; i < 4; i++) setTimeout(() => this.ping(), i * 120);
      this.on.open();
    });
    c.on('data', (d) => {
      if (c !== this.conn || !d || typeof d !== 'object') return;
      const now = this.last = performance.now();
      if (d.k === 'ping') return this.send({ k: 'pong', a: d.a, b: now });
      if (d.k === 'pong') {
        this.pings.push({ r: now - d.a, o: d.b - (now + d.a) / 2 });
        if (this.pings.length > 12) this.pings.shift();
        const b = this.pings.reduce((x, y) => (y.r < x.r ? y : x));
        this.rtt = b.r; this.offset = b.o; // 相手の時計 = 自分の時計 + offset
        return;
      }
      if (d.k === 'full') { this.live = false; this.close(); return this.on.status('full'); }
      if (d.k === 'bye') return this.drop();
      this.on.data(d);
    });
    c.on('close', () => { if (c === this.conn) this.drop(); });
    c.on('error', () => { if (c === this.conn) this.drop(); });
  }
  ping() { this.send({ k: 'ping', a: performance.now() }); }
  tick() {
    const now = performance.now();
    if (this.live) {
      this.ping();
      if (now - this.last > 9000) this.drop();
    } else if (!this.host && (!this.pending || now - this.dialed > 12000)) this.dial();
    this.wake();
  }
  drop() {
    if (this.closed) return;
    const c = this.conn; this.conn = null;
    if (c) c.close();
    if (this.live) { this.live = false; this.on.lost(); }
  }
  send(m) { if (this.conn?.open) try { this.conn.send(m); } catch { /* 切断は tick で検出 */ } }
  age(t) { return this.pings.length ? Math.max(0, Math.min(300, performance.now() + this.offset - t)) / 1000 : 0.05; }
  close() {
    if (this.closed) return;
    this.send({ k: 'bye' });
    this.closed = true; clearInterval(this.timer); document.removeEventListener('visibilitychange', this.onVis);
    const p = this.peer; setTimeout(() => p.destroy(), 200);
  }
}

// 相手のキャラ: 届いた位置を現在時刻まで進め、ずれはなめらかに直す
export class Remote {
  constructor(e) { this.e = { ...e }; this.b = null; this.err = [0, 0, 0]; this.t = -1; }
  push(a, age, t, st) {
    if (t <= this.t) return;
    this.t = t;
    const o = this.e, had = this.b;
    this.b = { s: a[0], x: a[1], h: a[2], vs: a[3], vx: a[4], vy: a[5], st, at: performance.now() - age * 1000 };
    const n = this.calc();
    this.err = had && Math.abs(o.s - n.s) < 6 && Math.abs(o.x - n.x) < 5 ? [o.s - n.s, o.x - n.x, o.h - n.h] : [0, 0, 0];
  }
  calc() {
    const b = this.b, d = Math.min(0.35, (performance.now() - b.at) / 1000);
    let h = b.h; if (b.h > 0.01 || b.vy > 0) h = Math.max(0, b.h + b.vy * d - 10 * d * d);
    return { s: b.s + b.vs * d, x: b.x + b.vx * d, h, vs: b.vs, vx: b.vx, vy: b.vy, st: b.st };
  }
  step(dt) {
    if (!this.b) return this.e;
    const k = Math.exp(-dt * 10); this.err = this.err.map((v) => v * k);
    const n = this.calc();
    n.s += this.err[0]; n.x += this.err[1]; n.h = Math.max(0, n.h + this.err[2]);
    return Object.assign(this.e, n);
  }
  get stale() { return this.b ? performance.now() - this.b.at : 0; }
}
export const pack = (e) => [e.s, e.x, e.h, e.vs, e.vx, e.vy].map((v) => Math.round(v * 100) / 100);
