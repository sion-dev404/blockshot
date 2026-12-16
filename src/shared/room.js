// 대전 방 규칙: 서버(Durable Object)와 클라이언트 연습전이 같은 코드를 씁니다.
// 서버는 클라이언트를 믿지 않습니다: 이동 속도·비행·벽 통과, 발사 수·연사·탄창, 총알 경로와 명중을 직접 검증합니다.
import { WEAPONS } from '../weapons.js';

export const ROUND_WINS = 3, ROUND_TIME = 90, CD_FIRST = 4, CD_NEXT = 3, END_PAUSE = 3.5, JOIN_WAIT = 20;
const DEFAULT_LOADOUT = ['smg', 'pistol', 'knife'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

const MAX_SPEED = 8.6;      // 달리기 7.8 + 여유
const MAX_AIR_H = 2.15;     // 점프 최고점(1.5) + 계단·오차
const LAG_WINDOW = 0.45;    // 지연 보정: 이 시간 안의 상대 위치까지 인정
const SUS_LIMIT = 14;       // 의심 점수 한도(넘으면 퇴장)
const R = 0.3, H = 1.8, EYE = 1.62;

export function duelSpawn(team, idx, size) {
  const z = size === 1 ? 32 : 27 + idx * 10;
  return [team === 0 ? 17 : 47, z, team === 0 ? -Math.PI / 2 : Math.PI / 2];
}
export function sanitizeLoadout(lo) {
  const out = [], slots = ['primary', 'secondary', 'melee'];
  for (let i = 0; i < 3; i++) {
    const id = Array.isArray(lo) ? lo[i] : null, w = WEAPONS[id];
    out.push(w && w.slot === slots[i] ? id : DEFAULT_LOADOUT[i]);
  }
  return out;
}

function collidesBox(world, x, y, z, shrink = 0.05) {
  const r = R - shrink;
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
  const y0 = Math.floor(y + 0.08), y1 = Math.floor(y + H - 0.05);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (world.solid(xx, yy, zz)) return true;
  return false;
}
function heightAboveGround(world, x, y, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  for (let yy = Math.min(Math.floor(y + 0.05), 31); yy >= 0; yy--) if (world.solid(xi, yy, zi) || world.solid(Math.floor(x + 0.25), yy, zi) || world.solid(Math.floor(x - 0.25), yy, zi) || world.solid(xi, yy, Math.floor(z + 0.25)) || world.solid(xi, yy, Math.floor(z - 0.25))) return y - (yy + 1);
  return y;
}
function rayBox(o, d, lo, hi) {
  let tmin = 0, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return -1; }
    else {
      let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
// 한 시점의 위치로 몸통/머리 명중 시험 (조금 넉넉하게)
function testHit(o, d, p) {
  const pad = 0.1;
  const tb = rayBox(o, d, [p.x - 0.32 - pad, p.y - pad, p.z - 0.32 - pad], [p.x + 0.32 + pad, p.y + 1.35 + pad, p.z + 0.32 + pad]);
  const th = rayBox(o, d, [p.x - 0.27 - pad, p.y + 1.35, p.z - 0.27 - pad], [p.x + 0.27 + pad, p.y + 1.88 + pad, p.z + 0.27 + pad]);
  if (tb < 0 && th < 0) return null;
  if (th >= 0 && (tb < 0 || th <= tb + 0.001)) return { t: th, head: true };
  return { t: tb, head: false };
}

export class RoomCore {
  constructor(o) {
    this.size = o.size; this.send = o.send; this.onEnd = o.onEnd || (() => {}); this.now = o.now || (() => Date.now() / 1000);
    this.world = o.world || null; this.onKick = o.onKick || (() => {}); this.onBegin = o.onBegin || (() => {}); this.roomId = o.roomId || '';
    this.P = new Map(); this.phase = 'wait'; this.timer = JOIN_WAIT; this.round = 0; this.score = [0, 0]; this.over = false;
  }
  get need() { return this.size * 2; }
  all() { return [...this.P.values()]; }
  broadcast(m, except) { for (const p of this.P.values()) if (p.id !== except && !p.left && !p.bot) this.send(p.id, m); }
  info(p) { return { id: p.id, name: p.name, team: p.team, idx: p.idx, look: p.look, lo: p.lo, bot: !!p.bot }; }
  addPlayer(id, name, look, lo, bot = false) {
    if (this.P.has(id) || this.P.size >= this.need || this.phase !== 'wait') return false;
    const c = [0, 0]; for (const p of this.P.values()) c[p.team]++;
    const team = c[0] <= c[1] ? 0 : 1;
    this.P.set(id, { id, name: String(name || '플레이어').slice(0, 12), look: look || {}, lo: sanitizeLoadout(lo), team, idx: c[team], hp: 100, alive: true, left: false, bot, next: {}, shots: new Map(), ammo: {}, reloadUntil: 0, reloadW: null, pos: { x: 0, y: 4, z: 32 }, hist: [], lastT: 0, budget: 1, sus: 0, stat: { shots: 0, hits: 0, heads: 0 }, curW: null });
    if (this.P.size === this.need) this.begin();
    return true;
  }
  begin() {
    const players = this.all().map((p) => this.info(p));
    for (const p of this.P.values()) if (!p.bot) this.send(p.id, { t: 'init', you: p.id, team: p.team, size: this.size, wins: ROUND_WINS, players, room: this.roomId });
    this.onBegin(this.all().map((p) => ({ id: p.id, name: p.name, bot: p.bot })));
    this.startRound();
  }
  startRound() {
    this.round++; this.phase = 'countdown'; this.timer = this.round === 1 ? CD_FIRST : CD_NEXT;
    const spawns = {}, t = this.now();
    for (const p of this.P.values()) {
      p.hp = 100; p.alive = !p.left; const sp = duelSpawn(p.team, p.idx, this.size); spawns[p.id] = sp;
      const y = this.world ? this.world.standY(sp[0], sp[1], 8) : 4;
      p.pos = { x: sp[0], y, z: sp[1] }; p.hist = [{ t, x: sp[0], y, z: sp[1] }]; p.lastT = t; p.budget = 1;
      p.ammo = {}; for (const id of p.lo) { const w = WEAPONS[id]; if (w.type === 'gun') p.ammo[id] = w.mag; }
      p.reloadUntil = 0; p.reloadW = null; p.shots.clear(); p.next = {}; p.curW = p.lo[0];
    }
    this.broadcast({ t: 'round', n: this.round, cd: this.timer, score: this.score, spawns });
  }
  removePlayer(id) {
    const p = this.P.get(id); if (!p || p.left) return;
    if (this.phase === 'wait') { this.P.delete(id); return; }
    p.left = true; p.alive = false;
    if (this.over) return;
    this.broadcast({ t: 'left', id });
    const remaining = this.all().filter((q) => q.team === p.team && !q.left);
    if (remaining.length === 0) this.finish(1 - p.team, true);
    else if (this.phase === 'live') this.checkRoundEnd();
  }
  suspicious(p, why, w = 1) {
    p.sus += w;
    if (p.sus > SUS_LIMIT && !p.bot) this.kick(p, why);
  }
  kick(p, why) {
    p.kicked = true; p.why = why;
    this.send(p.id, { t: 'kick', reason: why });
    this.onKick(p.id, why);
    this.removePlayer(p.id);
  }
  handle(id, m) {
    const p = this.P.get(id); if (!p || p.left || !m || typeof m !== 'object') return;
    switch (m.t) {
      case 'st': this.onState(p, m); break;
      case 'shot': this.onShot(p, m); break;
      case 'hit': this.onHit(p, m); break;
      case 'reload': this.onReload(p, m); break;
    }
  }
  fix(p) { if (!p.bot) this.send(p.id, { t: 'fix', x: p.pos.x, y: p.pos.y, z: p.pos.z }); }
  onState(p, m) {
    if (this.phase !== 'live' || !p.alive) return;
    const x = +m.x, y = +m.y, z = +m.z;
    if (!fin(x) || !fin(y) || !fin(z) || !fin(+m.yaw) || !fin(+m.pitch)) return this.suspicious(p, '잘못된 데이터', 2);
    const t = this.now();
    const dt = clamp(t - p.lastT, 0, 1); p.lastT = t;
    p.budget = Math.min(p.budget + dt * MAX_SPEED, MAX_SPEED * 0.7 + 1.2);
    const dist = Math.hypot(x - p.pos.x, z - p.pos.z);
    let bad = null;
    if (x < 12.5 || x > 51.5 || z < 12.5 || z > 51.5 || y < 0 || y > 14) bad = '범위 이탈';
    else if (dist > p.budget) bad = '이동 속도';
    else if (this.world) {
      if (collidesBox(this.world, x, y, z)) bad = '벽 통과';
      else if (heightAboveGround(this.world, x, y, z) > MAX_AIR_H) bad = '공중 부양';
    }
    if (bad) { this.suspicious(p, bad, bad === '이동 속도' ? 0.6 : 1); this.fix(p); return; }
    p.budget -= dist;
    p.pos.x = x; p.pos.y = y; p.pos.z = z;
    p.hist.push({ t, x, y, z }); while (p.hist.length && p.hist[0].t < t - 1) p.hist.shift();
    if (m.w && p.lo.includes(m.w)) p.curW = m.w;
    this.sendState(p, { t: 'st', id: p.id, x, y, z, yaw: +m.yaw, pitch: +m.pitch, w: p.curW, a: 1 });
  }
  // 투시 방지: 상대 위치는 내 편 누구에게도 보이지 않는 동안에는 보내지 않습니다.
  seen(viewer, p, t) {
    if (!this.world) return true;
    const pts = [p.pos.y + 0.2, p.pos.y + 0.9, p.pos.y + 1.7];
    for (const v of this.P.values()) {
      if (v.team !== viewer.team || !v.alive || v.left) continue;
      for (const py of pts) if (this.world.los(v.pos.x, v.pos.y + EYE, v.pos.z, p.pos.x, py, p.pos.z)) return true;
    }
    return false;
  }
  sendState(p, msg) {
    const t = this.now();
    p.vis = p.vis || {};
    for (const q of this.P.values()) {
      if (q.id === p.id || q.left || q.bot) continue;
      if (q.team === p.team) { this.send(q.id, msg); continue; }
      if (this.seen(q, p, t)) { p.vis[q.id] = t; this.send(q.id, msg); }
      else if (t - (p.vis[q.id] ?? -9) < 0.3) this.send(q.id, msg);
      else if (p.vis[q.id] !== -1) { p.vis[q.id] = -1; this.send(q.id, { t: 'st', id: p.id, hid: 1 }); }
    }
  }
  onReload(p, m) {
    if (this.phase !== 'live') return;
    const w = WEAPONS[p.curW]; if (!w || w.type !== 'gun' || (p.ammo[w.id] || 0) >= w.mag || this.now() < p.reloadUntil) return;
    p.reloadW = w.id; p.reloadUntil = this.now() + w.reload * 0.75;
  }
  onShot(p, m) {
    if (this.phase !== 'live' || !p.alive) return;
    const w = WEAPONS[m.w], t = this.now();
    if (!w || !p.lo.includes(w.id) || !fin(+m.sid)) return this.suspicious(p, '잘못된 발사', 2);
    // 재장전 완료 처리
    if (p.reloadW && t >= p.reloadUntil) { p.ammo[p.reloadW] = WEAPONS[p.reloadW].mag; p.reloadW = null; }
    if (p.reloadW) { return this.suspicious(p, '재장전 중 발사', 1); }
    if ((p.next[w.id] || 0) > t) return this.suspicious(p, '연사 속도', 0.5);
    p.next[w.id] = t + (60 / w.rpm) * 0.8;
    if (w.type === 'gun') {
      if ((p.ammo[w.id] || 0) <= 0) return this.suspicious(p, '탄약 없음', 1);
      p.ammo[w.id]--;
    }
    p.shots.set(m.sid, { w: w.id, t, used: false }); if (p.shots.size > 40) p.shots.delete(p.shots.keys().next().value);
    p.stat.shots++;
    if (w.type === 'gun') this.broadcast({ t: 'shot', id: p.id, w: w.id, ox: m.ox, oy: m.oy, oz: m.oz, ex: m.ex, ey: m.ey, ez: m.ez }, p.id);
    else this.broadcast({ t: 'shot', id: p.id, w: w.id, ox: 0, oy: 0, oz: 0, ex: 0, ey: 0, ez: 0 }, p.id);
  }
  onHit(a, m) {
    if (this.phase !== 'live' || !a.alive) return;
    const sh = a.shots.get(m.sid);
    if (!sh || sh.used) return this.suspicious(a, '발사 기록 없음', 1.5);
    sh.used = true;
    const v = this.P.get(m.v); if (!v || !v.alive || v.team === a.team) return;
    const w = WEAPONS[sh.w], o = m.o, rays = m.rays;
    if (!Array.isArray(o) || o.length !== 3 || !o.every((n) => fin(n)) || !Array.isArray(rays) || !rays.length) return this.suspicious(a, '잘못된 명중', 2);
    // 발사 위치가 실제 내 위치 근처인가
    if (Math.hypot(o[0] - a.pos.x, o[1] - (a.pos.y + EYE), o[2] - a.pos.z) > 2.6) return this.suspicious(a, '발사 위치', 2);
    const range = w.type === 'melee' ? w.range + 0.8 : w.range * 1.02;
    const hm = w.id === 'sniper' ? 3 : 1.9;
    const cand = [...v.hist.filter((s) => s.t >= sh.t - LAG_WINDOW && s.t <= sh.t + 0.15), { t: sh.t, x: v.pos.x, y: v.pos.y, z: v.pos.z }];
    let total = 0, anyHead = false, hits = 0;
    for (const r of rays.slice(0, w.pellets || 1)) {
      if (!Array.isArray(r) || r.length !== 3 || !r.every(fin)) continue;
      const len = Math.hypot(r[0], r[1], r[2]); if (len < 0.5 || len > 1.5) continue;
      const d = [r[0] / len, r[1] / len, r[2] / len];
      let wd = range;
      if (this.world) { const hit = this.world.raycast(o[0], o[1], o[2], d[0], d[1], d[2], range); if (hit) wd = hit.dist; }
      let best = null;
      for (const s of cand) { const h = testHit(o, d, s); if (h && h.t <= wd + 0.2 && h.t <= range && (!best || h.t < best.t)) best = h; }
      if (!best) continue;
      hits++; if (best.head) anyHead = true;
      total += w.dmg * (1 - 0.4 * clamp(best.t / w.range, 0, 1)) * (best.head ? hm : 1);
    }
    if (hits === 0) return this.suspicious(a, '불가능한 명중', 1);
    a.stat.hits++; if (anyHead) a.stat.heads++;
    // 에임봇 의심: 표본이 충분한데 명중·헤드샷 비율이 사람 수준을 넘을 때
    if (a.stat.shots >= 24 && a.stat.hits / a.stat.shots > 0.9 && a.stat.heads / a.stat.hits > 0.75) return this.kick(a, '비정상적인 조준');
    const mul = clamp(+m.m || 1, 0.1, 1); // 봇 난이도 보정(감소만 가능)
    v.hp = Math.max(0, v.hp - total * mul);
    if (v.hp <= 0) v.alive = false;
    this.broadcast({ t: 'hp', id: v.id, hp: Math.round(v.hp * 10) / 10, by: a.id, head: anyHead, w: w.id });
    if (!v.alive) this.checkRoundEnd();
  }
  alive(team) { return this.all().filter((p) => p.team === team && p.alive).length; }
  checkRoundEnd() {
    if (this.phase !== 'live') return;
    const a0 = this.alive(0), a1 = this.alive(1);
    if (a0 === 0 && a1 === 0) this.endRound(-1); else if (a0 === 0) this.endRound(1); else if (a1 === 0) this.endRound(0);
  }
  endRound(w) {
    this.phase = 'roundEnd'; this.timer = END_PAUSE;
    if (w >= 0) this.score[w]++;
    this.broadcast({ t: 'rend', w, score: this.score });
  }
  finish(winner, forfeit = false) {
    if (this.over) return; this.over = true; this.phase = 'over';
    const players = this.all().map((p) => ({ id: p.id, name: p.name, team: p.team, left: p.left, bot: p.bot, stat: p.stat, sus: Math.round(p.sus * 10) / 10, kicked: !!p.kicked, why: p.why || '' }));
    const res = { t: 'end', winner, score: this.score, forfeit, players };
    Promise.resolve(this.onEnd(res)).then((extra) => { this.broadcast({ ...res, rating: extra || {} }); });
  }
  tick(dt) {
    if (this.over) return;
    this.timer -= dt;
    for (const p of this.P.values()) if (p.sus > 0) p.sus = Math.max(0, p.sus - dt * 0.15);
    if (this.phase === 'wait') { if (this.timer <= 0) { this.over = true; this.phase = 'over'; this.broadcast({ t: 'abort' }); } return; }
    if (this.phase === 'countdown' && this.timer <= 0) {
      this.phase = 'live'; this.timer = ROUND_TIME; const t = this.now(); for (const p of this.P.values()) { p.lastT = t; p.budget = 1; }
      this.broadcast({ t: 'live', time: ROUND_TIME });
    } else if (this.phase === 'live' && this.timer <= 0) {
      const hp = [0, 0]; for (const p of this.P.values()) if (p.alive) hp[p.team] += p.hp;
      this.endRound(hp[0] > hp[1] ? 0 : hp[1] > hp[0] ? 1 : -1);
    } else if (this.phase === 'roundEnd' && this.timer <= 0) {
      const w = this.score[0] >= ROUND_WINS ? 0 : this.score[1] >= ROUND_WINS ? 1 : -1;
      if (w >= 0) this.finish(w); else this.startRound();
    }
  }
}
