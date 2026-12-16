let ctx = null, master = null, noiseBuf = null, volume = 0.6;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
function noise(dur, f0, f1, q, g, type = 'bandpass', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); f.Q.value = q;
  const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(e); e.connect(master); s.start(t); s.stop(t + dur + 0.05);
}
function tone(f0, f1, dur, type, g, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(e); e.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
export function sfx(name, vol = 1) {
  if (!ctx || vol <= 0.02) return;
  const v = vol;
  switch (name) {
    case 'pistol': noise(0.12, 3000, 500, 0.8, 0.5 * v); tone(220, 70, 0.1, 'square', 0.18 * v); break;
    case 'smg': noise(0.09, 3500, 700, 0.9, 0.4 * v); tone(260, 90, 0.07, 'square', 0.12 * v); break;
    case 'rifle': noise(0.16, 2600, 300, 0.7, 0.6 * v); tone(150, 55, 0.14, 'sawtooth', 0.22 * v); break;
    case 'lmg': noise(0.17, 2200, 250, 0.7, 0.62 * v); tone(120, 45, 0.16, 'sawtooth', 0.26 * v); break;
    case 'shotgun': noise(0.35, 2000, 150, 0.5, 0.9 * v); tone(100, 35, 0.3, 'sawtooth', 0.35 * v); break;
    case 'sniper': noise(0.5, 1800, 100, 0.5, 1.0 * v); tone(90, 28, 0.45, 'sawtooth', 0.4 * v); noise(0.4, 600, 200, 1, 0.2 * v, 'bandpass', 0.08); break;
    case 'knife': noise(0.14, 4000, 1500, 1.2, 0.3 * v, 'highpass'); break;
    case 'reload': noise(0.05, 2500, 2500, 6, 0.3 * v); noise(0.05, 1800, 1800, 6, 0.3 * v, 'bandpass', 0.45); tone(300, 200, 0.05, 'square', 0.1 * v, 0.9); break;
    case 'hit': tone(1200, 900, 0.05, 'square', 0.12 * v); break;
    case 'head': tone(1800, 1400, 0.08, 'square', 0.16 * v); tone(2400, 2000, 0.08, 'square', 0.1 * v, 0.04); break;
    case 'kill': tone(700, 1400, 0.12, 'triangle', 0.2 * v); tone(1100, 1800, 0.14, 'triangle', 0.18 * v, 0.08); break;
    case 'hurt': tone(160, 80, 0.18, 'sawtooth', 0.3 * v); noise(0.1, 800, 300, 1, 0.2 * v); break;
    case 'zombie': tone(90 + Math.random() * 40, 50, 0.5, 'sawtooth', 0.12 * v); break;
    case 'zhit': noise(0.12, 500, 200, 1, 0.3 * v); break;
    case 'jump': noise(0.08, 900, 400, 1, 0.08 * v, 'lowpass'); break;
    case 'click': tone(900, 700, 0.03, 'square', 0.06); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.22, i * 0.12)); break;
    case 'lose': [400, 330, 262].forEach((f, i) => tone(f, f * 0.9, 0.3, 'triangle', 0.22, i * 0.16)); break;
    case 'check': tone(660, 990, 0.15, 'triangle', 0.2); tone(990, 1320, 0.15, 'triangle', 0.15, 0.1); break;
    case 'place': noise(0.06, 700, 300, 1, 0.25 * v, 'lowpass'); break;
    case 'break': noise(0.12, 1200, 200, 0.7, 0.35 * v, 'lowpass'); break;
    case 'wave': tone(200, 100, 0.8, 'sawtooth', 0.2); tone(300, 150, 0.8, 'sawtooth', 0.12, 0.05); break;
  }
}
