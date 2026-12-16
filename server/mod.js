// 운영(모더레이션): 신고, 정지, 경기 기록. 사람이 보고 판단할 수 있게 자료를 모읍니다.
const DAY = 86400000;
const REASONS = { cheat: '핵·에임봇 의심', abuse: '부적절한 닉네임·행동', grief: '고의 방해·패배', other: '기타' };

export class Mod {
  constructor(state) {
    this.sql = state.storage.sql;
    const x = (q) => this.sql.exec(q);
    x('CREATE TABLE IF NOT EXISTS roster (room TEXT, pub TEXT, secret TEXT, name TEXT, ip TEXT, ts INTEGER, PRIMARY KEY(room,pub))');
    x('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, room TEXT, reporter TEXT, reporter_name TEXT, target TEXT, target_name TEXT, reason TEXT, note TEXT, status TEXT DEFAULT \'open\', UNIQUE(room,reporter,target))');
    x('CREATE TABLE IF NOT EXISTS bans (secret TEXT PRIMARY KEY, name TEXT, reason TEXT, ts INTEGER, until INTEGER, by TEXT)');
    x('CREATE TABLE IF NOT EXISTS ipbans (ip TEXT PRIMARY KEY, until INTEGER, reason TEXT)');
    x('CREATE TABLE IF NOT EXISTS plays (room TEXT, secret TEXT, name TEXT, shots INTEGER, hits INTEGER, heads INTEGER, sus REAL, kicked INTEGER, why TEXT, ts INTEGER)');
    x('CREATE TABLE IF NOT EXISTS seen (secret TEXT, ip TEXT, ts INTEGER, PRIMARY KEY(secret,ip))');
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  banInfo(secret, ip) {
    const now = Date.now();
    const b = this.rows('SELECT * FROM bans WHERE secret=?', secret)[0];
    if (b && (b.until === 0 || b.until > now)) return { banned: true, reason: b.reason, until: b.until };
    if (ip) { const i = this.rows('SELECT * FROM ipbans WHERE ip=?', ip)[0]; if (i && (i.until === 0 || i.until > now)) return { banned: true, reason: i.reason || '같은 기기·네트워크에서 정지된 계정이 있어요', until: i.until }; }
    return { banned: false };
  }
  doBan(secret, name, reason, days, by, withIp) {
    const until = days > 0 ? Date.now() + days * DAY : 0;
    this.sql.exec('INSERT OR REPLACE INTO bans VALUES (?,?,?,?,?,?)', secret, name || '', reason, Date.now(), until, by);
    this.sql.exec('UPDATE reports SET status=\'actioned\' WHERE target=? AND status=\'open\'', secret);
    if (withIp) for (const s of this.rows('SELECT ip FROM seen WHERE secret=?', secret)) this.sql.exec('INSERT OR REPLACE INTO ipbans VALUES (?,?,?)', s.ip, until, reason);
  }
  async fetch(req) {
    const url = new URL(req.url), p = url.pathname;
    const body = req.method === 'POST' ? await req.json() : null;
    const now = Date.now();
    if (p === '/check') { const s = url.searchParams.get('secret'), ip = url.searchParams.get('ip'); if (s && ip) this.sql.exec('INSERT OR REPLACE INTO seen VALUES (?,?,?)', s, ip, now); return Response.json(this.banInfo(s, ip)); }
    if (p === '/roster') { for (const q of body.players) this.sql.exec('INSERT OR REPLACE INTO roster VALUES (?,?,?,?,?,?)', body.room, q.pub, q.secret, q.name, q.ip || '', now); return Response.json({ ok: true }); }
    if (p === '/play') {
      const out = [];
      for (const q of body.players) {
        this.sql.exec('INSERT INTO plays VALUES (?,?,?,?,?,?,?,?,?,?)', body.room, q.secret, q.name, q.shots | 0, q.hits | 0, q.heads | 0, +q.sus || 0, q.kicked ? 1 : 0, String(q.why || '').slice(0, 30), now);
        if (q.kicked) {
          const n = this.sql.exec('SELECT COUNT(*) c FROM plays WHERE secret=? AND kicked=1 AND ts>?', q.secret, now - 7 * DAY).one().c;
          if (n >= 3) { this.doBan(q.secret, q.name, '서버 검증에서 반복적으로 비정상 플레이가 감지되었습니다 (자동 정지, 운영자가 검토합니다)', 3, 'auto', false); out.push(q.secret); }
        }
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
      return Response.json({ ok: true });
    }
    // ---- 관리자 ----
    if (p === '/a/reports') {
      const open = this.rows('SELECT target, target_name, COUNT(*) n, COUNT(DISTINCT reporter) who, MAX(ts) last FROM reports WHERE status=\'open\' GROUP BY target ORDER BY who DESC, last DESC LIMIT 50');
      for (const t of open) {
        t.reasons = this.rows('SELECT reason, note, reporter_name, room, ts FROM reports WHERE target=? AND status=\'open\' ORDER BY ts DESC LIMIT 8', t.target);
        t.plays = this.rows('SELECT room, shots, hits, heads, sus, kicked, why, ts FROM plays WHERE secret=? ORDER BY ts DESC LIMIT 6', t.target);
        t.total7d = this.sql.exec('SELECT COUNT(*) c FROM reports WHERE target=? AND ts>?', t.target, now - 7 * DAY).one().c;
        t.ban = this.banInfo(t.target, null);
      }
      return Response.json({ reports: open, reasons: REASONS });
    }
    if (p === '/a/dismiss') { this.sql.exec('UPDATE reports SET status=\'dismissed\' WHERE target=? AND status=\'open\'', body.secret); return Response.json({ ok: true }); }
    if (p === '/a/ban') { this.doBan(body.secret, body.name, String(body.reason || '운영 정책 위반').slice(0, 120), +body.days || 0, 'admin', !!body.ip); return Response.json({ ok: true }); }
    if (p === '/a/unban') { this.sql.exec('DELETE FROM bans WHERE secret=?', body.secret); for (const s of this.rows('SELECT ip FROM seen WHERE secret=?', body.secret)) this.sql.exec('DELETE FROM ipbans WHERE ip=?', s.ip); return Response.json({ ok: true }); }
    if (p === '/a/bans') return Response.json({ bans: this.rows('SELECT secret, name, reason, ts, until, by FROM bans ORDER BY ts DESC LIMIT 100').map((b) => ({ ...b, active: b.until === 0 || b.until > now })) });
    if (p === '/a/suspects') return Response.json({ plays: this.rows('SELECT name, secret, COUNT(*) matches, SUM(kicked) kicks, SUM(shots) shots, SUM(hits) hits, SUM(heads) heads, MAX(sus) maxsus FROM plays WHERE ts>? GROUP BY secret HAVING kicks>0 OR maxsus>6 ORDER BY kicks DESC, maxsus DESC LIMIT 30', now - 7 * DAY) });
    return new Response('?', { status: 404 });
  }
}
