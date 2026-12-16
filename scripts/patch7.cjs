const fs = require('fs');
let m = fs.readFileSync('server/mod.js', 'utf8');
const rm = (a, b) => { if (!m.includes(a)) throw new Error('mod missing: ' + a.slice(0, 50)); m = m.replace(a, () => b); };

// 표
rm("    x('CREATE TABLE IF NOT EXISTS bonus", `    x('CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, name TEXT, nl TEXT UNIQUE, secret TEXT UNIQUE, salt TEXT, hash TEXT, ts INTEGER, last INTEGER, ip TEXT, fp TEXT)');
    x('CREATE TABLE IF NOT EXISTS psess (th TEXT PRIMARY KEY, secret TEXT, exp INTEGER)');
    x('CREATE TABLE IF NOT EXISTS cloud (secret TEXT PRIMARY KEY, data TEXT, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS bonus`);

// /check 에 계정 정보 추가
rm("      return Response.json(this.banInfo(s, ip, fp));", `      const ac = s ? this.rows('SELECT name FROM accounts WHERE secret=?', s)[0] : null;
      return Response.json({ ...this.banInfo(s, ip, fp), name: ac ? ac.name : '', noacct: !ac });`);

// 회원 기능
rm("    // --- 초대·보상 ---", `    // --- 회원 ---
    if (p.startsWith('/acct/')) return this.acct(p, body, url, now);
    // --- 초대·보상 ---`);

// 관리자 회원 관리
rm("    if (p === '/a/audit')", `    if (p === '/a/users') {
      const q = '%' + String(url.searchParams.get('q') || '').replace(/[%_]/g, '').slice(0, 20) + '%';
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
      const nm = String(body.name || '').replace(/[<>&"'\`]/g, '').trim().slice(0, 12);
      if (nm.length < 2) return Response.json({ error: '이름은 2자 이상이어야 해요' }, { status: 400 });
      try { this.sql.exec('UPDATE accounts SET name=?, nl=? WHERE secret=?', nm, nm.toLowerCase(), body.secret); } catch (e) { return Response.json({ error: '이미 쓰는 이름이에요' }, { status: 409 }); }
      this.log('닉네임 변경', nm); return Response.json({ ok: true });
    }
    if (p === '/a/user-delete') {
      const a = this.rows('SELECT username FROM accounts WHERE secret=?', body.secret)[0];
      this.sql.exec('DELETE FROM accounts WHERE secret=?', body.secret); this.sql.exec('DELETE FROM psess WHERE secret=?', body.secret); this.sql.exec('DELETE FROM cloud WHERE secret=?', body.secret);
      this.log('회원 삭제', a ? a.username : ''); return Response.json({ ok: true });
    }
    if (p === '/a/audit')`);

rm("accounts: this.sql.exec('SELECT COUNT(*) c FROM codes').one().c", "accounts: this.sql.exec('SELECT COUNT(*) c FROM accounts').one().c");

// 회원 메서드
rm("  firstMatchReward(secret) {", `  async acct(p, body, url, now) {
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
  firstMatchReward(secret) {`);
fs.writeFileSync('server/mod.js', m);

// ----- 워커 -----
let s = fs.readFileSync('server/index.js', 'utf8');
const rs = (a, b) => { if (!s.includes(a)) throw new Error('idx missing: ' + a.slice(0, 50)); s = s.replace(a, () => b); };
rs("    if (path === '/api/me') {", `    if (path.startsWith('/api/acct/') && req.method === 'POST') {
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
    if (path === '/api/me') {`);
// /api/me: 계정 필수, 이름은 계정 이름
rs("      const name = cleanName(url.searchParams.get('name'));\n      const [me, code]", `      const ci = await modCall(env, '/check?secret=' + id);
      if (ci.noacct) return json({ error: '로그인이 필요해요' }, 401);
      const name = cleanName(ci.name);
      const [me, code]`);
// 대기열: 계정 필수, 이름 강제
rs("      if (bi.banned) return bannedSocket(bi);\n      return env.MM.get(env.MM.idFromName('mm')).fetch(req);", `      if (bi.banned) return bannedSocket(bi);
      if (bi.noacct) return bannedSocket({ reason: '온라인 대전은 로그인 후에 할 수 있어요' });
      const u2 = new URL(req.url); u2.searchParams.set('name', bi.name);
      return env.MM.get(env.MM.idFromName('mm')).fetch(new Request(u2.toString(), req));`);
// 방: 계정 필수, 이름 강제
rs("        const id = (await sha(secret + ':' + roomName + ':bs-pub')).slice(0, 10);", `        if (bi.noacct) { s.send(JSON.stringify({ t: 'banned', reason: '온라인 대전은 로그인 후에 할 수 있어요' })); s.close(1000, 'noacct'); return; }
        m.name = bi.name;
        const id = (await sha(secret + ':' + roomName + ':bs-pub')).slice(0, 10);`);
fs.writeFileSync('server/index.js', s);
