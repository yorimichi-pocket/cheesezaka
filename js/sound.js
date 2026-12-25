// 効果音はすべてその場で合成
let ac = null, off = false;
try { off = localStorage.getItem('cheese-mute') === '1'; } catch { /* 保存不可 */ }
export const muted = () => off;
export function setMute(v) { off = v; try { localStorage.setItem('cheese-mute', v ? '1' : '0'); } catch { /* 保存不可 */ } }
export function unlock() {
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch { /* 音なしで続行 */ }
}
function tone(f0, f1, len, type = 'triangle', vol = 0.2, at = 0) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}
function noise(len, freq, vol) {
  const n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start();
}
const P = {
  beep: () => tone(520, 520, 0.14), go: () => tone(780, 1040, 0.35),
  bump: () => { tone(170, 60, 0.2, 'square', 0.16); noise(0.15, 900, 0.3); },
  soft: () => noise(0.12, 500, 0.22), bush: () => noise(0.25, 3500, 0.16),
  hop: () => { tone(230, 430, 0.16, 'sine', 0.2); noise(0.08, 700, 0.2); },
  jump: () => tone(260, 720, 0.28, 'sine', 0.25), lunge: () => { tone(620, 240, 0.25, 'sawtooth', 0.08); noise(0.2, 1800, 0.12); },
  catch: () => [660, 520, 390, 260].forEach((f, i) => tone(f, f * 0.94, 0.17, 'square', 0.1, i * 0.12)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.2, i * 0.12)),
  lose: () => [392, 349, 294].forEach((f, i) => tone(f, f, 0.28, 'triangle', 0.18, i * 0.2)),
};
export function sfx(n) { if (off || !ac || ac.state !== 'running') return; P[n](); }
