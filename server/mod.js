// 운영(모더레이션): 소유자 계정, 신고, 정지(계정·IP·기기), 경기 기록, 초대 보상, 통계.
const DAY = 86400000;
const REASONS = { cheat: '핵·에임봇 의심', abuse: '부적절한 닉네임·행동', grief: '고의 방해·패배', other: '기타' };
const EVENTS = new Set(['visit', 'practice', 'queue', 'share', 'invite_open']);
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function sha(t) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function pbkdf(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, k, 256));
}
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const day = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 한국 날짜

export class Mod {
  constructor(state) {
    this.sql = state.storage.sql;
    const x = (q) => this.sql.exec(q);
    x('CREATE TABLE IF NOT EXISTS roster (room TEXT, pub TEXT, secret TEXT, name TEXT, ip TEXT, ts INTEGER, PRIMARY KEY(room,pub))');
    x('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, room TEXT, reporter TEXT, reporter_name TEXT, target TEXT, target_name TEXT, reason TEXT, note TEXT, status TEXT DEFAULT \'open\', UNIQUE(room,reporter,target))');
    x('CREATE TABLE IF NOT EXISTS bans (secret TEXT PRIMARY KEY, name TEXT, reason TEXT, ts INTEGER, until INTEGER, by TEXT)');
    x('CREATE TABLE IF NOT EXISTS ipbans (ip TEXT PRIMARY KEY, until INTEGER, reason TEXT)');
    x('CREATE TABLE IF NOT EXISTS fpbans (fp TEXT PRIMARY KEY, until INTEGER, reason TEXT)');
    x('CREATE TABLE IF NOT EXISTS bhist (secret TEXT, ts INTEGER, days INTEGER, by TEXT)');
    x('CREATE TABLE IF NOT EXISTS plays (room TEXT, secret TEXT, name TEXT, shots INTEGER, hits INTEGER, heads INTEGER, sus REAL, kicked INTEGER, why TEXT, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS seen2 (secret TEXT, ip TEXT, fp TEXT, ts INTEGER, PRIMARY KEY(secret,ip,fp))');
    x('CREATE TABLE IF NOT EXISTS owner (username TEXT PRIMARY KEY, salt TEXT, hash TEXT, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS sessions (th TEXT PRIMARY KEY, exp INTEGER)');
    x('CREATE TABLE IF NOT EXISTS audit (ts INTEGER, action TEXT, detail TEXT)');
    x('CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, n INTEGER, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS stats (day TEXT, k TEXT, n INTEGER, PRIMARY KEY(day,k))');
    x('CREATE TABLE IF NOT EXISTS uv (day TEXT, h TEXT, PRIMARY KEY(day,h))');
    x('CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, secret TEXT UNIQUE)');
    x('CREATE TABLE IF NOT EXISTS refs (invitee TEXT PRIMARY KEY, inviter TEXT, ts INTEGER, rewarded INTEGER DEFAULT 0)');
    x('CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, name TEXT, nl TEXT UNIQUE, secret TEXT UNIQUE, salt TEXT, hash TEXT, ts INTEGER, last INTEGER, ip TEXT, fp TEXT)');
    x('CREATE TABLE IF NOT EXISTS psess (th TEXT PRIMARY KEY, secret TEXT, exp INTEGER)');
    x('CREATE TABLE IF NOT EXISTS cloud (secret TEXT PRIMARY KEY, data TEXT, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS bonus (id INTEGER PRIMARY KEY AUTOINCREMENT, secret TEXT, coins INTEGER, why TEXT, claimed INTEGER DEFAULT 0)');
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  log(action, detail) { this.sql.exec('INSERT INTO audit VALUES (?,?,?)', Date.now(), action, String(detail || '').slice(0, 300)); }
  bump(k, n = 1) { this.sql.exec('INSERT INTO stats VALUES (?,?,?) ON CONFLICT(day,k) DO UPDATE SET n=n+?', day(), k, n, n); }
  rateOk(k, limit, win) {
    const now = Date.now(), r = this.rows('SELECT * FROM rate WHERE k=?', k)[0];
    if (!r || now - r.ts > win) { this.sql.exec('INSERT OR REPLACE INTO rate VALUES (?,?,?)', k, 1, now); return true; }
    this.sql.exec('UPDATE rate SET n=n+1 WHERE k=?', k); return r.n + 1 <= limit;
  }

  // ---------- 정지 ----------
  banInfo(secret, ip, fp) {
    const now = Date.now(), act = (u) => u === 0 || u > now;
    const b = this.rows('SELECT * FROM bans WHERE secret=?', secret)[0];
    if (b && act(b.until)) return { banned: true, reason: b.reason, until: b.until };
    let hit = null;
    if (ip) { const i = this.rows('SELECT * FROM ipbans WHERE ip=?', ip)[0]; if (i && act(i.until)) hit = i; }
    if (!hit && fp) { const f = this.rows('SELECT * FROM fpbans WHERE fp=?', fp)[0]; if (f && act(f.until)) hit = f; }
    if (hit && secret) {
      // 정지된 기기·네트워크로 새 계정을 만들어 우회하는 경우: 새 계정도 같은 기간 정지
      this.sql.exec('INSERT OR REPLACE INTO bans VALUES (?,?,?,?,?,?)', secret, '', '정지된 기기·네트워크에서 접속 (우회 시도)', now, hit.until, 'auto');
      this.log('우회 차단', secret.slice(0, 8) + ' → ' + (hit.reason || ''));
      return { banned: true, reason: hit.reason || '정지된 기기·네트워크에서 접속했어요', until: hit.until };
    }
    return { banned: false };
  }
  doBan(secret, name, reason, days, by, withDevice) {
    const now = Date.now(), until = days > 0 ? now + days * DAY : 0;
    this.sql.exec('INSERT OR REPLACE INTO bans VALUES (?,?,?,?,?,?)', secret, name || '', reason, now, until, by);
    this.sql.exec('INSERT INTO bhist VALUES (?,?,?,?)', secret, now, days, by);
    this.sql.exec('UPDATE reports SET status=\'actioned\' WHERE target=? AND status=\'open\'', secret);
    if (withDevice) for (const s of this.rows('SELECT ip, fp FROM seen2 WHERE secret=?', secret)) {
      if (s.ip) this.sql.exec('INSERT OR REPLACE INTO ipbans VALUES (?,?,?)', s.ip, until, reason);
      if (s.fp) this.sql.exec('INSERT OR REPLACE INTO fpbans VALUES (?,?,?)', s.fp, until, reason);
    }
    this.log('정지', `${name || secret.slice(0, 8)} · ${days > 0 ? days + '일' : '영구'}${withDevice ? ' · 기기/IP 포함' : ''} · ${reason} · ${by}`);
  }
  linked(secret) {
    const nm = '(SELECT name FROM roster WHERE secret=s2.secret ORDER BY ts DESC LIMIT 1)';
    const byFp = this.rows(`SELECT DISTINCT s2.secret secret, ${nm} name FROM seen2 s1 JOIN seen2 s2 ON s1.fp=s2.fp AND s1.fp!='' WHERE s1.secret=? AND s2.secret!=?`, secret, secret);
    const byIp = this.rows(`SELECT DISTINCT s2.secret secret, ${nm} name FROM seen2 s1 JOIN seen2 s2 ON s1.ip=s2.ip AND s1.ip!='' WHERE s1.secret=? AND s2.secret!=? LIMIT 10`, secret, secret);
    return { byFp, byIp };
  }

  // ---------- 소유자 로그인 ----------
  async session(req) {
    const t = req.headers.get('x-token'); if (!t) return false;
    const r = this.rows('SELECT exp FROM sessions WHERE th=?', await sha(t))[0];
    return !!r && r.exp > Date.now();
  }
  async newSession() {
    const raw = crypto.getRandomValues(new Uint8Array(32)), token = b64(raw).replace(/[+/=]/g, '');
    this.sql.exec('DELETE FROM sessions WHERE exp<?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?,?)', await sha(token), Date.now() + 12 * 3600000);
    return token;
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname;
    const body = req.method === 'POST' ? await req.json() : null;
    const now = Date.now();
    // --- 공개 ---
    if (p === '/check') {
      const s = url.searchParams.get('secret'), ip = url.searchParams.get('ip') || '', fp = url.searchParams.get('fp') || '';
      if (s) this.sql.exec('INSERT OR REPLACE INTO seen2 VALUES (?,?,?,?)', s, ip, fp, now);
      const ac = s ? this.rows('SELECT name FROM accounts WHERE secret=?', s)[0] : null;
      return Response.json({ ...this.banInfo(s, ip, fp), name: ac ? ac.name : '', noacct: !ac });
    }
    if (p === '/rate') return Response.json({ ok: this.rateOk(url.searchParams.get('k'), +url.searchParams.get('limit') || 30, +url.searchParams.get('win') || 60000) });
    if (p === '/ev') {
      if (!EVENTS.has(body.e)) return Response.json({ ok: false });
      this.bump(body.e);
      if (body.e === 'visit' && body.h) { const h = (await sha(body.h + ':uv')).slice(0, 16); const r = this.sql.exec('INSERT OR IGNORE INTO uv VALUES (?,?)', day(), h); if (r.rowsWritten) this.bump('visitors'); }
      return Response.json({ ok: true });
    }
    if (p === '/roster') { for (const q of body.players) this.sql.exec('INSERT OR REPLACE INTO roster VALUES (?,?,?,?,?,?)', body.room, q.pub, q.secret, q.name, q.ip || '', now); return Response.json({ ok: true }); }
    if (p === '/play') {
      const out = []; this.bump('matches');
      for (const q of body.players) {
        this.sql.exec('INSERT INTO plays VALUES (?,?,?,?,?,?,?,?,?,?)', body.room, q.secret, q.name, q.shots | 0, q.hits | 0, q.heads | 0, +q.sus || 0, q.kicked ? 1 : 0, String(q.why || '').slice(0, 30), now);
        if (q.kicked) {
          const n = this.sql.exec('SELECT COUNT(*) c FROM plays WHERE secret=? AND kicked=1 AND ts>?', q.secret, now - 7 * DAY).one().c;
          if (n >= 3) {
            const prior = this.sql.exec('SELECT COUNT(*) c FROM bhist WHERE secret=?', q.secret).one().c;
            const days = prior === 0 ? 3 : prior === 1 ? 14 : 0;
            this.doBan(q.secret, q.name, `서버 검증에서 반복적으로 비정상 플레이가 감지되었습니다 (${days ? days + '일' : '영구'} 자동 정지)`, days, 'auto', prior >= 1);
            out.push(q.secret);
          }
        } else this.firstMatchReward(q.secret);
      }
      return Response.json({ autoBanned: out });
    }
    if (p === '/report') {
      const { room, reporter, target, reason, note } = body;
      if (!REASONS[reason]) return Response.json({ error: '신고 사유가 올바르지 않아요' }, { status: 400 });
      const me = this.rows('SELECT * FROM roster WHERE room=? AND secret=?', room, reporter)[0];
      const tg = this.rows('SELECT * FROM roster WHERE room=? AND pub=?', room, target)[0];
      if (!me || !tg) return Response.json({ error: '이 경기에서 만난 사람만 신고할 수 있어요' }, { status: 400 });
      if (tg.secret === reporter) return Response.json({ error: '자기 자신은 신고할 수 없어요' }, { status: 400 });
      const today = this.sql.exec('SELECT COUNT(*) c FROM reports WHERE reporter=? AND ts>?', reporter, now - DAY).one().c;
      if (today >= 10) return Response.json({ error: '하루 신고 한도(10건)를 넘었어요' }, { status: 429 });
      try { this.sql.exec('INSERT INTO reports (ts,room,reporter,reporter_name,target,target_name,reason,note) VALUES (?,?,?,?,?,?,?,?)', now, room, reporter, me.name, tg.secret, tg.name, reason, String(note || '').slice(0, 100)); }
      catch (e) { return Response.json({ error: '이미 신고한 사람이에요' }, { status: 409 }); }
      this.bump('reports');
      return Response.json({ ok: true });
    }
    // --- 회원 ---
    if (p.startsWith('/acct/')) return this.acct(p, body, url, now);
    // --- 초대·보상 ---
    if (p === '/code') {
      const s = url.searchParams.get('secret'); let c = this.rows('SELECT code FROM codes WHERE secret=?', s)[0];
      if (!c) { const code = (await sha(s + ':bs-code')).slice(0, 8); this.sql.exec('INSERT OR IGNORE INTO codes VALUES (?,?)', code, s); c = { code }; this.bump('accounts'); }
      const pending = this.sql.exec('SELECT COALESCE(SUM(coins),0) c FROM bonus WHERE secret=? AND claimed=0', s).one().c;
      const invited = this.sql.exec('SELECT COUNT(*) c FROM refs WHERE inviter=? AND rewarded=1', s).one().c;
      return Response.json({ code: c.code, pending, invited });
    }
    if (p === '/invite') {
      const inviter = this.rows('SELECT secret FROM codes WHERE code=?', body.code)[0];
      if (!inviter || inviter.secret === body.id) return Response.json({ error: '초대 코드가 올바르지 않아요' }, { status: 400 });
      if (this.rows('SELECT 1 FROM refs WHERE invitee=?', body.id)[0]) return Response.json({ error: 'already' }, { status: 409 });
      this.sql.exec('INSERT INTO refs VALUES (?,?,?,0)', body.id, inviter.secret, now); this.bump('invite_open');
      return Response.json({ ok: true });
    }
    if (p === '/claim') {
      const t = this.sql.exec('SELECT COALESCE(SUM(coins),0) c FROM bonus WHERE secret=? AND claimed=0', body.id).one().c;
      this.sql.exec('UPDATE bonus SET claimed=1 WHERE secret=? AND claimed=0', body.id);
      return Response.json({ coins: t });
    }
    // --- 소유자 인증 ---
    if (p === '/auth/status') return Response.json({ setup: this.rows('SELECT COUNT(*) c FROM owner')[0].c > 0 });
    if (p === '/auth/setup') { // 워커가 부트스트랩 키를 확인한 뒤에만 호출
      const u = String(body.username || '').toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(u)) return Response.json({ error: '아이디는 영문 소문자·숫자·밑줄 3~20자예요' }, { status: 400 });
      if (String(body.password || '').length < 10) return Response.json({ error: '비밀번호는 10자 이상이어야 해요' }, { status: 400 });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      this.sql.exec('DELETE FROM owner'); this.sql.exec('DELETE FROM sessions');
      this.sql.exec('INSERT INTO owner VALUES (?,?,?,?)', u, b64(salt), await pbkdf(body.password, salt), now);
      this.log('계정 설정', u + (body.reset ? ' (재설정)' : ' (최초)'));
      return Response.json({ token: await this.newSession() });
    }
    if (p === '/auth/wipe') { this.sql.exec('DELETE FROM owner'); this.sql.exec('DELETE FROM sessions'); this.log('계정 초기화', '설정 키로 운영자 계정을 삭제'); return Response.json({ ok: true }); }
    if (p === '/auth/login') {
      const ipk = 'login:' + body.ip;
      if (!this.rateOk(ipk, 8, 600000)) return Response.json({ error: '시도가 너무 많아요. 10분 뒤에 다시 해주세요' }, { status: 429 });
      const o = this.rows('SELECT * FROM owner')[0];
      const ok = o && String(body.username || '').toLowerCase() === o.username && same(await pbkdf(String(body.password || ''), unb64(o.salt)), o.hash);
      if (!ok) { this.log('로그인 실패', 'ip ' + String(body.ip).slice(0, 8)); return Response.json({ error: '아이디 또는 비밀번호가 올바르지 않아요' }, { status: 401 }); }
      this.log('로그인', 'ip ' + String(body.ip).slice(0, 8));
      return Response.json({ token: await this.newSession() });
    }
    // --- 이하 로그인 필요 ---
    if (p.startsWith('/a/') || p.startsWith('/auth/')) {
      if (!(await this.session(req))) return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (p === '/auth/logout') { this.sql.exec('DELETE FROM sessions WHERE th=?', await sha(req.headers.get('x-token'))); return Response.json({ ok: true }); }
    if (p === '/auth/passwd') {
      const o = this.rows('SELECT * FROM owner')[0];
      if (!same(await pbkdf(String(body.old || ''), unb64(o.salt)), o.hash)) return Response.json({ error: '현재 비밀번호가 달라요' }, { status: 401 });
      if (String(body.new || '').length < 10) return Response.json({ error: '새 비밀번호는 10자 이상이어야 해요' }, { status: 400 });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      this.sql.exec('UPDATE owner SET salt=?, hash=?', b64(salt), await pbkdf(body.new, salt)); this.sql.exec('DELETE FROM sessions'); this.log('비밀번호 변경', '');
      return Response.json({ token: await this.newSession() });
    }
    if (p === '/a/reports') {
      const open = this.rows('SELECT target, target_name, COUNT(*) n, COUNT(DISTINCT reporter) who, MAX(ts) last FROM reports WHERE status=\'open\' GROUP BY target ORDER BY who DESC, last DESC LIMIT 50');
      for (const t of open) {
        t.reasons = this.rows('SELECT reason, note, reporter_name, room, ts FROM reports WHERE target=? AND status=\'open\' ORDER BY ts DESC LIMIT 8', t.target);
        t.plays = this.rows('SELECT room, shots, hits, heads, sus, kicked, why, ts FROM plays WHERE secret=? ORDER BY ts DESC LIMIT 6', t.target);
        t.total7d = this.sql.exec('SELECT COUNT(*) c FROM reports WHERE target=? AND ts>?', t.target, now - 7 * DAY).one().c;
        t.ban = this.banInfo(t.target, null, null); t.linked = this.linked(t.target);
        t.prior = this.sql.exec('SELECT COUNT(*) c FROM bhist WHERE secret=?', t.target).one().c;
      }
      return Response.json({ reports: open });
    }
    if (p.startsWith('/a/') && ['ban', 'unban', 'dismiss'].includes(p.slice(3)) && !(typeof body.secret === 'string' && body.secret.length >= 8)) { if (p === '/a/unban') this.sql.exec('DELETE FROM bans WHERE secret IS NULL OR secret=\'\''); return Response.json({ error: 'secret' }, { status: 400 }); }
    if (p === '/a/dismiss') { this.sql.exec('UPDATE reports SET status=\'dismissed\' WHERE target=? AND status=\'open\'', body.secret); this.log('신고 무시', body.name || body.secret.slice(0, 8)); return Response.json({ ok: true }); }
    if (p === '/a/ban') {
      this.doBan(body.secret, body.name, String(body.reason || '운영 정책 위반').slice(0, 120), +body.days || 0, 'owner', !!body.device);
      if (body.linked) for (const l of this.linked(body.secret).byFp) this.doBan(l.secret, l.name, String(body.reason || '운영 정책 위반').slice(0, 120) + ' (연관 기기)', +body.days || 0, 'owner', !!body.device);
      return Response.json({ ok: true });
    }
    if (p === '/a/unban') {
      this.sql.exec('DELETE FROM bans WHERE secret=?', body.secret);
      for (const s of this.rows('SELECT ip, fp FROM seen2 WHERE secret=?', body.secret)) { this.sql.exec('DELETE FROM ipbans WHERE ip=?', s.ip); this.sql.exec('DELETE FROM fpbans WHERE fp=?', s.fp); }
      this.log('정지 해제', body.name || body.secret.slice(0, 8)); return Response.json({ ok: true });
    }
    if (p === '/a/bans') return Response.json({ bans: this.rows('SELECT secret, name, reason, ts, until, by FROM bans ORDER BY ts DESC LIMIT 100').map((b) => ({ ...b, active: b.until === 0 || b.until > now })) });
    if (p === '/a/suspects') return Response.json({ plays: this.rows('SELECT name, secret, COUNT(*) matches, SUM(kicked) kicks, SUM(shots) shots, SUM(hits) hits, SUM(heads) heads, MAX(sus) maxsus FROM plays WHERE ts>? GROUP BY secret HAVING kicks>0 OR maxsus>6 ORDER BY kicks DESC, maxsus DESC LIMIT 30', now - 7 * DAY) });
    if (p === '/a/users') {
      const q = '%' + String(url.searchParams.get('q') || '').replace(/%/g, '').slice(0, 20) + '%';
      const list = this.rows('SELECT username, name, secret, ts, last FROM accounts WHERE username LIKE ? OR name LIKE ? ORDER BY last DESC LIMIT 60', q, q);
      for (const u of list) {
        u.ban = this.banInfo(u.secret, null, null);
        u.plays = this.sql.exec('SELECT COUNT(*) c FROM plays WHERE secret=?', u.secret).one().c;
        u.reports = this.sql.exec('SELECT COUNT(*) c FROM reports WHERE target=?', u.secret).one().c;
      }
      return Response.json({ users: list, total: this.sql.exec('SELECT COUNT(*) c FROM accounts').one().c });
    }
    if (p === '/a/user-reset') {
      const a = this.rows('SELECT * FROM accounts WHERE secret=?', body.secret)[0]; if (!a) return Response.json({ error: '없는 계정이에요' }, { status: 404 });
      const raw = crypto.getRandomValues(new Uint8Array(8)), temp = [...raw].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('') + '7';
      const salt = crypto.getRandomValues(new Uint8Array(16));
      this.sql.exec('UPDATE accounts SET salt=?, hash=? WHERE secret=?', b64(salt), await pbkdf(temp, salt), body.secret);
      this.sql.exec('DELETE FROM psess WHERE secret=?', body.secret); this.log('임시 비밀번호 발급', a.username);
      return Response.json({ temp });
    }
    if (p === '/a/user-rename') {
      const nm = String(body.name || '').replace(/[<>&"'`]/g, '').trim().slice(0, 12);
      if (nm.length < 2) return Response.json({ error: '이름은 2자 이상이어야 해요' }, { status: 400 });
      try { this.sql.exec('UPDATE accounts SET name=?, nl=? WHERE secret=?', nm, nm.toLowerCase(), body.secret); } catch (e) { return Response.json({ error: '이미 쓰는 이름이에요' }, { status: 409 }); }
      this.log('닉네임 변경', nm); return Response.json({ ok: true });
    }
    if (p === '/a/user-delete') {
      const a = this.rows('SELECT username FROM accounts WHERE secret=?', body.secret)[0];
      this.sql.exec('DELETE FROM accounts WHERE secret=?', body.secret); this.sql.exec('DELETE FROM psess WHERE secret=?', body.secret); this.sql.exec('DELETE FROM cloud WHERE secret=?', body.secret);
      this.log('회원 삭제', a ? a.username : ''); return Response.json({ ok: true });
    }
    if (p === '/a/audit') return Response.json({ rows: this.rows('SELECT ts, action, detail FROM audit ORDER BY ts DESC LIMIT 150') });
    if (p === '/a/stats') {
      const days = this.rows('SELECT day, k, n FROM stats WHERE day>=? ORDER BY day DESC', new Date(now + 9 * 3600000 - 14 * DAY).toISOString().slice(0, 10));
      return Response.json({ days, accounts: this.sql.exec('SELECT COUNT(*) c FROM accounts').one().c, bans: this.sql.exec('SELECT COUNT(*) c FROM bans').one().c });
    }
    return new Response('?', { status: 404 });
  }
  async acct(p, body, url, now) {
    const err = (error, code = 400) => Response.json({ error, code }, { status: code });
    const tokSecret = async (t) => { const r = this.rows('SELECT secret, exp FROM psess WHERE th=?', await sha(String(t || '')))[0]; return r && r.exp > now ? r.secret : null; };
    const newTok = async (secret) => {
      const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, '');
      this.sql.exec('DELETE FROM psess WHERE exp<?', now);
      this.sql.exec('INSERT INTO psess VALUES (?,?,?)', await sha(token), secret, now + 30 * DAY); return token;
    };
    const cloud = (secret) => { const r = this.rows('SELECT data FROM cloud WHERE secret=?', secret)[0]; return r ? r.data : null; };
    if (p === '/acct/signup') {
      const u = String(body.username || ''), pw = String(body.password || '');
      if (pw.length < 8 || pw.length > 64) return err('비밀번호는 8자 이상이어야 해요');
      if (!this.rateOk('signup:' + body.ip, 4, 3600000)) return err('가입 시도가 너무 많아요. 잠시 후 다시 해주세요', 429);
      const act = (v) => v === 0 || v > now;
      const ib = body.ip && this.rows('SELECT * FROM ipbans WHERE ip=?', body.ip)[0], fb = body.fp && this.rows('SELECT * FROM fpbans WHERE fp=?', body.fp)[0];
      if ((ib && act(ib.until)) || (fb && act(fb.until))) return err('정지된 기기·네트워크에서는 가입할 수 없어요', 403);
      const secret = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''), salt = crypto.getRandomValues(new Uint8Array(16));
      try { this.sql.exec('INSERT INTO accounts VALUES (?,?,?,?,?,?,?,?,?,?)', u, u, u.toLowerCase(), secret, b64(salt), await pbkdf(pw, salt), now, now, body.ip || '', body.fp || ''); }
      catch (e) { return err('이미 사용 중인 아이디예요', 409); }
      this.bump('signup'); this.sql.exec('INSERT OR REPLACE INTO seen2 VALUES (?,?,?,?)', secret, body.ip || '', body.fp || '', now);
      return Response.json({ token: await newTok(secret), secret, name: u, data: null });
    }
    if (p === '/acct/login') {
      const u = String(body.username || '').toLowerCase();
      if (!this.rateOk('plogin:' + body.ip, 20, 600000) || !this.rateOk('pl:' + u, 8, 600000)) return err('시도가 너무 많아요. 10분 뒤에 다시 해주세요', 429);
      const a = this.rows('SELECT * FROM accounts WHERE username=?', u)[0];
      if (!a || !same(await pbkdf(String(body.password || ''), unb64(a.salt)), a.hash)) return err('아이디 또는 비밀번호가 올바르지 않아요', 401);
      this.sql.exec('UPDATE accounts SET last=? WHERE secret=?', now, a.secret);
      if (body.ip) this.sql.exec('INSERT OR REPLACE INTO seen2 VALUES (?,?,?,?)', a.secret, body.ip, body.fp || '', now);
      return Response.json({ token: await newTok(a.secret), secret: a.secret, name: a.name, data: cloud(a.secret) });
    }
    const secret = await tokSecret(body.token);
    if (!secret) return err('로그인이 필요해요', 401);
    const a = this.rows('SELECT * FROM accounts WHERE secret=?', secret)[0];
    if (!a) return err('로그인이 필요해요', 401);
    if (p === '/acct/me') { this.sql.exec('UPDATE accounts SET last=? WHERE secret=?', now, secret); return Response.json({ secret, name: a.name, data: cloud(secret) }); }
    if (p === '/acct/save') {
      const d = typeof body.data === 'string' ? body.data : '';
      if (!d || d.length > 40000) return err('저장 데이터가 올바르지 않아요');
      if (!this.rateOk('save:' + secret, 40, 60000)) return err('잠시 후 다시 해주세요', 429);
      this.sql.exec('INSERT OR REPLACE INTO cloud VALUES (?,?,?)', secret, d, now); return Response.json({ ok: true });
    }
    if (p === '/acct/logout') { this.sql.exec('DELETE FROM psess WHERE th=?', await sha(String(body.token))); return Response.json({ ok: true }); }
    if (p === '/acct/passwd') {
      if (!this.rateOk('pw:' + secret, 8, 600000)) return err('잠시 후 다시 해주세요', 429);
      if (!same(await pbkdf(String(body.old || ''), unb64(a.salt)), a.hash)) return err('현재 비밀번호가 달라요', 401);
      const nw = String(body.new || ''); if (nw.length < 8 || nw.length > 64) return err('새 비밀번호는 8자 이상이어야 해요');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      this.sql.exec('UPDATE accounts SET salt=?, hash=? WHERE secret=?', b64(salt), await pbkdf(nw, salt), secret);
      this.sql.exec('DELETE FROM psess WHERE secret=?', secret);
      return Response.json({ token: await newTok(secret) });
    }
    return err('?', 404);
  }
  firstMatchReward(secret) {
    const r = this.rows('SELECT * FROM refs WHERE invitee=? AND rewarded=0', secret)[0]; if (!r) return;
    const a = this.rows('SELECT DISTINCT ip FROM seen2 WHERE secret=? AND ip!=\'\'', secret).map((x) => x.ip), b = this.rows('SELECT DISTINCT ip FROM seen2 WHERE secret=? AND ip!=\'\'', r.inviter).map((x) => x.ip);
    const fa = this.rows('SELECT DISTINCT fp FROM seen2 WHERE secret=? AND fp!=\'\'', secret).map((x) => x.fp), fb = this.rows('SELECT DISTINCT fp FROM seen2 WHERE secret=? AND fp!=\'\'', r.inviter).map((x) => x.fp);
    this.sql.exec('UPDATE refs SET rewarded=1 WHERE invitee=?', secret);
    if (a.some((i) => b.includes(i)) || fa.some((i) => fb.includes(i))) { this.log('초대 보상 보류', '같은 기기·네트워크 (자기 초대 의심)'); return; }
    this.sql.exec('INSERT INTO bonus (secret,coins,why) VALUES (?,?,?)', secret, 100, '초대받아 첫 대전 완료');
    const n = this.sql.exec('SELECT COUNT(*) c FROM bonus WHERE secret=? AND why=?', r.inviter, '친구 초대').one().c;
    if (n < 10) this.sql.exec('INSERT INTO bonus (secret,coins,why) VALUES (?,?,?)', r.inviter, 150, '친구 초대');
    this.bump('invite_done');
  }
}
