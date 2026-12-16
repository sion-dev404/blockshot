import { RoomCore } from '../src/shared/room.js';
import { VoxelWorld, buildDuel } from '../src/voxel.js';
import { Mod } from './mod.js';
import { ADMIN_HTML } from './admin.js';
export { Mod };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } });
const cleanId = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const modStub = (env) => env.MOD.get(env.MOD.idFromName('mod'));
const modCall = (env, path, body) => modStub(env).fetch('https://m' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined).then((r) => r.json());
function bannedSocket(info) { const [c, s] = Object.values(new WebSocketPair()); s.accept(); s.send(JSON.stringify({ t: 'banned', reason: info.reason, until: info.until })); s.close(1000, 'banned'); return new Response(null, { status: 101, webSocket: c }); }
const BAD = ['시발', '씨발', '씨팔', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '존나', '지랄', '개새', '애미', '느금', '섹스', '야동', '강간', '자지', '보지', 'fuck', 'shit', 'bitch', 'nigg', 'porn', 'admin', '운영자', '관리자'];
const cleanName = (s) => {
  const n = String(s || '플레이어').replace(/[<>&"'`]/g, '').trim().slice(0, 12) || '플레이어';
  const flat = n.toLowerCase().replace(/[\s._\-*0-9]/g, '');
  return BAD.some((w) => flat.includes(w)) ? '플레이어' + (100 + Math.floor(Math.random() * 900)) : n;
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const ip = await sha((req.headers.get('CF-Connecting-IP') || '') + ':bs-ip-salt').then((h) => h.slice(0, 20));
    const fp = cleanId(url.searchParams.get('fp'));
    if (path === '/api/ping') return json({ ok: true });
    if (path === '/api/top') return env.LADDER.get(env.LADDER.idFromName('main')).fetch('https://l/top').then((r) => new Response(r.body, { headers: { 'content-type': 'application/json', ...CORS } }));
    if (path.startsWith('/api/acct/') && req.method === 'POST') {
      const b = await req.json().catch(() => ({})), sub = path.split('/')[3];
      const out = (r) => json(r, r.error ? (r.code || 400) : 200);
      if (sub === 'signup') {
        const u = String(b.username || '').toLowerCase();
        if (!/^[a-z0-9_]{3,12}$/.test(u)) return json({ error: '아이디는 영문 소문자·숫자·밑줄 3~12자예요' }, 400);
        if (cleanName(u) !== u) return json({ error: '사용할 수 없는 아이디예요' }, 400);
        return out(await modCall(env, '/acct/signup', { username: u, password: String(b.password || ''), ip, fp: cleanId(b.fp) }));
      }
      if (sub === 'login') return out(await modCall(env, '/acct/login', { username: String(b.username || '').toLowerCase().slice(0, 20), password: String(b.password || '').slice(0, 64), ip, fp: cleanId(b.fp) }));
      if (['me', 'save', 'logout', 'passwd'].includes(sub)) return out(await modCall(env, '/acct/' + sub, { token: String(b.token || '').slice(0, 64), data: b.data, old: b.old, new: b.new }));
      return json({ error: '?' }, 404);
    }
    if (path === '/api/me') {
      const id = cleanId(url.searchParams.get('id')); if (!id) return json({ error: 'id' }, 400);
      if (!(await modCall(env, '/rate?k=me:' + ip + '&limit=40&win=60000')).ok) return json({ error: '요청이 너무 많아요' }, 429);
      const ci = await modCall(env, '/check?secret=' + id);
      if (ci.noacct) return json({ error: '로그인이 필요해요' }, 401);
      const name = cleanName(ci.name);
      const [me, code] = await Promise.all([
        env.LADDER.get(env.LADDER.idFromName('main')).fetch('https://l/me?id=' + id + '&name=' + encodeURIComponent(name)).then((r) => r.json()),
        modCall(env, '/code?secret=' + id),
      ]);
      return json({ ...me, ...code });
    }
    if (path === '/api/ev' && req.method === 'POST') { const b = await req.json().catch(() => ({})); if (!(await modCall(env, '/rate?k=ev:' + ip + '&limit=60&win=60000')).ok) return json({ ok: false }, 429); return json(await modCall(env, '/ev', { e: String(b.e), h: cleanId(b.h) })); }
    if (path === '/api/invite' && req.method === 'POST') { const b = await req.json().catch(() => ({})); const r = await modCall(env, '/invite', { id: cleanId(b.id), code: cleanId(b.code) }); return json(r, r.error ? (r.error === 'already' ? 409 : 400) : 200); }
    if (path === '/api/claim' && req.method === 'POST') { const b = await req.json().catch(() => ({})); return json(await modCall(env, '/claim', { id: cleanId(b.id) })); }
    if (path === '/api/report' && req.method === 'POST') {
      let b; try { b = await req.json(); } catch (e) { return json({ error: '잘못된 요청' }, 400); }
      const r = await modCall(env, '/report', { room: cleanId(b.room), reporter: cleanId(b.id), target: cleanId(b.target), reason: String(b.reason), note: String(b.note || '').replace(/[<>]/g, '') });
      return json(r, r.error ? 400 : 200);
    }
    if (path === '/admin') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store' } });
    if (path.startsWith('/api/admin/')) return adminApi(req, env, url, ip);
    if (path === '/api/queue') {
      if (!(await modCall(env, '/rate?k=q:' + ip + '&limit=20&win=60000')).ok) return bannedSocket({ reason: '접속 시도가 너무 많아요. 잠시 후 다시 해주세요' });
      const bi = await modCall(env, '/check?secret=' + cleanId(url.searchParams.get('id')) + '&ip=' + ip + '&fp=' + fp);
      if (bi.banned) return bannedSocket(bi);
      if (bi.noacct) return bannedSocket({ reason: '온라인 대전은 로그인 후에 할 수 있어요' });
      const u2 = new URL(req.url); u2.searchParams.set('name', bi.name);
      return env.MM.get(env.MM.idFromName('mm')).fetch(new Request(u2.toString(), req));
    }
    if (path.startsWith('/api/room/')) {
      const room = cleanId(path.split('/')[3]); if (!room) return new Response('bad', { status: 400 });
      const h = new Headers(req.headers); h.set('x-ip', ip); h.set('x-room', room);
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(new Request(req, { headers: h }));
    }
    return new Response('블록샷 온라인 서버', { headers: CORS });
  },
};

async function adminApi(req, env, url, ip) {
  const sub = url.pathname.split('/')[3];
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : null;
  const call = (p, b, token) => modStub(env).fetch('https://m' + p, { method: b ? 'POST' : 'GET', body: b ? JSON.stringify(b) : undefined, headers: token ? { 'x-token': token } : {} }).then((r) => r.json().then((j) => json(j, r.status)));
  if (sub === 'status') return call('/auth/status');
  if (sub === 'setup') { // 최초 설정·복구: 부트스트랩 키가 있어야 함
    if (!env.ADMIN_KEY || !body || body.key !== env.ADMIN_KEY) return json({ error: '설정 키가 올바르지 않아요' }, 401);
    if (!(await modCall(env, '/rate?k=setup:' + ip + '&limit=5&win=600000')).ok) return json({ error: '잠시 후 다시 해주세요' }, 429);
    if (body.wipe) return call('/auth/wipe', {});
    return call('/auth/setup', { username: body.username, password: body.password, reset: !!body.reset });
  }
  if (sub === 'login') return call('/auth/login', { username: body && body.username, password: body && body.password, ip });
  const token = req.headers.get('x-token') || '';
  if (sub === 'logout' || sub === 'passwd') return call('/auth/' + sub, body || {}, token);
  return call('/a/' + sub + url.search, body, token);
}

// ---------- 매칭 ----------
export class Matchmaker {
  constructor(state, env) { this.env = env; this.q = { 1: [], 2: [] }; this.iv = null; }
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('ws only', { status: 426 });
    const url = new URL(req.url);
    const size = url.searchParams.get('size') === '2' ? 2 : 1;
    const entry = { id: cleanId(url.searchParams.get('id')), name: cleanName(url.searchParams.get('name')), size };
    entry.r = 1000; entry.t = Date.now();
    try { const lr = await this.env.LADDER.get(this.env.LADDER.idFromName('main')).fetch('https://l/me?id=' + entry.id + '&name=' + encodeURIComponent(entry.name)).then((x) => x.json()); if (lr && Number.isFinite(lr.rating)) entry.r = lr.rating; } catch (x) { }
    const [c, s] = Object.values(new WebSocketPair()); s.accept(); entry.ws = s;
    // 같은 사람이 중복으로 대기열에 있으면 이전 것을 제거
    this.q[size] = this.q[size].filter((e) => { if (e.id === entry.id) { try { e.ws.close(1000, 'dup'); } catch (x) { } return false; } return true; });
    this.q[size].push(entry);
    const drop = () => { this.q[size] = this.q[size].filter((e) => e !== entry); };
    s.addEventListener('close', drop); s.addEventListener('error', drop);
    s.addEventListener('message', (ev) => { if (String(ev.data).includes('cancel')) { drop(); try { s.close(1000, 'cancel'); } catch (x) { } } });
    s.send(JSON.stringify({ t: 'queued', waiting: this.q[size].length }));
    this.tryMatch(size);
    return new Response(null, { status: 101, webSocket: c });
  }
  tryMatch(size) {
    const need = size * 2, now = Date.now();
    this.q[size] = this.q[size].filter((e) => e.ws.readyState === 1);
    // 비슷한 실력끼리: 허용 격차는 100에서 시작해 1초에 25씩 넓어지고, 25초 뒤에는 제한이 없습니다.
    const gap = (e) => ((now - e.t) / 1000 >= 25 ? 1e9 : 100 + 25 * ((now - e.t) / 1000));
    for (;;) {
      const sorted = [...this.q[size]].sort((a, b) => a.r - b.r);
      let found = null;
      for (let k = 0; k + need <= sorted.length && !found; k++) {
        const g = sorted.slice(k, k + need), spread = g[need - 1].r - g[0].r;
        if (spread <= Math.max(...g.map(gap))) found = g;
      }
      if (!found) break;
      this.q[size] = this.q[size].filter((e) => !found.includes(e));
      const room = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
      for (const e of found) { try { e.ws.send(JSON.stringify({ t: 'match', room, size })); e.ws.close(1000, 'matched'); } catch (x) { } }
    }
    const waiting = this.q[1].length + this.q[2].length;
    if (waiting && !this.iv) this.iv = setInterval(() => { this.tryMatch(1); this.tryMatch(2); }, 2000);
    else if (!waiting && this.iv) { clearInterval(this.iv); this.iv = null; }
  }
}

// ---------- 방 ----------
export class Room {
  constructor(state, env) {
    this.env = env; this.core = null; this.socks = new Map(); this.timer = null; this.secret = new Map(); this.ips = new Map(); this.roomName = '';
  }
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('ws only', { status: 426 });
    const url = new URL(req.url);
    const size = url.searchParams.get('size') === '2' ? 2 : 1;
    if (!this.core) {
      this.core = new RoomCore({
        size, world: buildDuel(new VoxelWorld()), roomId: req.headers.get('x-room') || '',
        onBegin: (players) => { this.roomName = req.headers.get('x-room') || ''; modCall(this.env, '/roster', { room: this.roomName, players: players.filter((p) => !p.bot).map((p) => ({ pub: p.id, secret: this.secret.get(p.id), name: p.name, ip: this.ips.get(p.id) })) }).catch(() => { }); },
        onKick: (id) => { const w = this.socks.get(id); if (w) setTimeout(() => { try { w.close(1008, 'kick'); } catch (e) { } }, 300); },
        send: (id, m) => { const w = this.socks.get(id); if (w && w.readyState === 1) w.send(JSON.stringify(m)); },
        onEnd: (res) => this.report(res),
      });
      let last = Date.now();
      this.timer = setInterval(() => { const n = Date.now(); this.core.tick((n - last) / 1000); last = n; if (this.core.over && !this.socks.size) clearInterval(this.timer); }, 100);
    }
    const [c, s] = Object.values(new WebSocketPair()); s.accept();
    let pid = null, joining = false;
    const myIp = req.headers.get('x-ip') || '', roomName = req.headers.get('x-room') || '';
    let cnt = 0, win = Date.now();
    s.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || ev.data.length > 2000) return;
      const nw = Date.now(); if (nw - win > 1000) { win = nw; cnt = 0; } if (++cnt > 160) { if (cnt === 161) s.close(1008, 'rate'); return; }
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello' && !pid && !joining) {
        joining = true;
        (async () => {
        const secret = cleanId(m.id); if (!secret) { s.close(1008, 'id'); return; }
        const bi = await modCall(this.env, '/check?secret=' + secret + '&ip=' + myIp + '&fp=' + cleanId(m.fp)).catch(() => ({ banned: false, noacct: true }));
        if (bi.banned) { s.send(JSON.stringify({ t: 'banned', reason: bi.reason, until: bi.until })); s.close(1000, 'banned'); return; }
        if (bi.noacct) { s.send(JSON.stringify({ t: 'banned', reason: '온라인 대전은 로그인 후에 할 수 있어요' })); s.close(1000, 'noacct'); return; }
        m.name = bi.name;
        const id = (await sha(secret + ':' + roomName + ':bs-pub')).slice(0, 10);
        if (this.socks.has(id)) { s.close(1008, 'dup'); return; }
        pid = id; this.socks.set(id, s); this.secret.set(id, secret); this.ips.set(id, myIp);
        const look = { skin: m.look?.skin | 0, shirt: m.look?.shirt | 0, pants: m.look?.pants | 0, hat: String(m.look?.hat || 'none').slice(0, 10) };
        if (!this.core.addPlayer(id, cleanName(m.name), look, m.lo)) { s.send(JSON.stringify({ t: 'abort' })); s.close(1000, 'full'); }
        })();
      } else if (pid) this.core.handle(pid, m);
    });
    const leave = () => { if (pid) { this.socks.delete(pid); this.core.removePlayer(pid); } if (!this.socks.size) clearInterval(this.timer); };
    s.addEventListener('close', leave); s.addEventListener('error', leave);
    return new Response(null, { status: 101, webSocket: c });
  }
  async report(res) {
    const humans = res.players.map((p) => ({ ...p, secret: this.secret.get(p.id) || p.id }));
    modCall(this.env, '/play', { room: this.roomName, players: humans.map((p) => ({ secret: p.secret, name: p.name, shots: p.stat.shots, hits: p.stat.hits, heads: p.stat.heads, sus: p.sus, kicked: p.kicked, why: p.why })) }).catch(() => { });
    const win = humans.filter((p) => p.team === res.winner && !p.left).map((p) => ({ id: p.secret, name: p.name }));
    const lose = humans.filter((p) => p.team !== res.winner || p.left).map((p) => ({ id: p.secret, name: p.name }));
    try {
      const r = await this.env.LADDER.get(this.env.LADDER.idFromName('main')).fetch('https://l/report', { method: 'POST', body: JSON.stringify({ win, lose }) });
      const ratings = await r.json(); const out = {}; for (const [pub, sec] of this.secret) if (ratings[sec]) out[pub] = ratings[sec]; return out;
    } catch (e) { return {}; }
  }
}

// ---------- 랭킹 ----------
export class Ladder {
  constructor(state) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT, rating INTEGER, wins INTEGER, losses INTEGER)');
  }
  row(id) { return this.sql.exec('SELECT * FROM players WHERE id=?', id).toArray()[0]; }
  upsert(id, name) {
    const r = this.row(id);
    if (!r) this.sql.exec('INSERT INTO players VALUES (?,?,1000,0,0)', id, name); else if (name && r.name !== name) this.sql.exec('UPDATE players SET name=? WHERE id=?', name, id);
    return this.row(id);
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/top') return Response.json(this.sql.exec('SELECT name,rating,wins,losses FROM players ORDER BY rating DESC LIMIT 20').toArray());
    if (url.pathname === '/me') {
      const r = this.upsert(url.searchParams.get('id'), url.searchParams.get('name'));
      const rank = this.sql.exec('SELECT COUNT(*) c FROM players WHERE rating>?', r.rating).one().c + 1;
      return Response.json({ rating: r.rating, wins: r.wins, losses: r.losses, rank });
    }
    if (url.pathname === '/report') {
      const { win, lose } = await req.json();
      const W = win.map((p) => this.upsert(p.id, p.name)), L = lose.map((p) => this.upsert(p.id, p.name));
      if (!W.length || !L.length) return Response.json({});
      const avg = (a) => a.reduce((s, p) => s + p.rating, 0) / a.length;
      const aw = avg(W), al = avg(L), K = 32;
      const ew = 1 / (1 + Math.pow(10, (al - aw) / 400));
      const out = {};
      for (const p of W) { const nr = Math.round(p.rating + K * (1 - ew)); this.sql.exec('UPDATE players SET rating=?, wins=wins+1 WHERE id=?', nr, p.id); out[p.id] = { old: p.rating, new: nr }; }
      for (const p of L) { const nr = Math.max(0, Math.round(p.rating - K * (1 - ew))); this.sql.exec('UPDATE players SET rating=?, losses=losses+1 WHERE id=?', nr, p.id); out[p.id] = { old: p.rating, new: nr }; }
      return Response.json(out);
    }
    return new Response('?', { status: 404 });
  }
}
