// 대전 방 규칙: 서버(Durable Object)와 클라이언트 연습전이 같은 코드를 씁니다.
import { WEAPONS } from '../weapons.js';

export const ROUND_WINS = 3, ROUND_TIME = 90, CD_FIRST = 4, CD_NEXT = 3, END_PAUSE = 3.5, JOIN_WAIT = 20;
const DEFAULT_LOADOUT = ['smg', 'pistol', 'knife'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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

export class RoomCore {
  constructor(o) {
    this.size = o.size; this.send = o.send; this.onEnd = o.onEnd || (() => {}); this.now = o.now || (() => Date.now() / 1000);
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
    this.P.set(id, { id, name: String(name || '플레이어').slice(0, 12), look: look || {}, lo: sanitizeLoadout(lo), team, idx: c[team], hp: 100, alive: true, left: false, bot, next: {} });
    if (this.P.size === this.need) this.begin();
    return true;
  }
  begin() {
    const players = this.all().map((p) => this.info(p));
    for (const p of this.P.values()) if (!p.bot) this.send(p.id, { t: 'init', you: p.id, team: p.team, size: this.size, wins: ROUND_WINS, players });
    this.startRound();
  }
  startRound() {
    this.round++; this.phase = 'countdown'; this.timer = this.round === 1 ? CD_FIRST : CD_NEXT;
    const spawns = {};
    for (const p of this.P.values()) { p.hp = 100; p.alive = !p.left; spawns[p.id] = duelSpawn(p.team, p.idx, this.size); }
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
  handle(id, m) {
    const p = this.P.get(id); if (!p || p.left || !m) return;
    if (m.t === 'st') {
      this.broadcast({ t: 'st', id, x: +m.x, y: +m.y, z: +m.z, yaw: +m.yaw, pitch: +m.pitch, w: m.w, a: p.alive ? 1 : 0 }, id);
    } else if (m.t === 'shot') {
      this.broadcast({ t: 'shot', id, w: m.w, ox: m.ox, oy: m.oy, oz: m.oz, ex: m.ex, ey: m.ey, ez: m.ez }, id);
    } else if (m.t === 'hit') this.hit(p, m);
  }
  hit(a, m) {
    if (this.phase !== 'live' || !a.alive) return;
    const v = this.P.get(m.v); if (!v || !v.alive || v.team === a.team) return;
    const w = WEAPONS[m.w]; if (!w || !a.lo.includes(w.id)) return;
    const t = this.now(), gap = (60 / w.rpm) * 0.55;
    if ((a.next[w.id] || 0) > t) return; a.next[w.id] = t + gap;
    const n = clamp(m.n | 0, 1, w.pellets || 1), heads = clamp(m.h | 0, 0, n);
    const range = w.type === 'melee' ? w.range : w.range * 1.05;
    const d = clamp(+m.d || 0, 0, range);
    const mul = clamp(+m.m || 1, 0.1, 1);
    const per = w.dmg * (1 - 0.4 * clamp(d / w.range, 0, 1)) * mul;
    const hm = w.id === 'sniper' ? 3 : 1.9;
    const dmg = per * (n - heads) + per * hm * heads;
    v.hp = Math.max(0, v.hp - dmg);
    if (v.hp <= 0) v.alive = false;
    this.broadcast({ t: 'hp', id: v.id, hp: Math.round(v.hp * 10) / 10, by: a.id, head: heads > 0, w: w.id });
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
    const players = this.all().map((p) => ({ id: p.id, name: p.name, team: p.team, left: p.left, bot: p.bot }));
    const res = { t: 'end', winner, score: this.score, forfeit, players };
    Promise.resolve(this.onEnd(res)).then((extra) => { this.broadcast({ ...res, rating: extra || {} }); });
  }
  tick(dt) {
    if (this.over) return;
    this.timer -= dt;
    if (this.phase === 'wait') { if (this.timer <= 0) { this.over = true; this.phase = 'over'; this.broadcast({ t: 'abort' }); } return; }
    if (this.phase === 'countdown' && this.timer <= 0) { this.phase = 'live'; this.timer = ROUND_TIME; this.broadcast({ t: 'live', time: ROUND_TIME }); }
    else if (this.phase === 'live' && this.timer <= 0) {
      const hp = [0, 0]; for (const p of this.P.values()) if (p.alive) hp[p.team] += p.hp;
      this.endRound(hp[0] > hp[1] ? 0 : hp[1] > hp[0] ? 1 : -1);
    } else if (this.phase === 'roundEnd' && this.timer <= 0) {
      const w = this.score[0] >= ROUND_WINS ? 0 : this.score[1] >= ROUND_WINS ? 1 : -1;
      if (w >= 0) this.finish(w); else this.startRound();
    }
  }
}
