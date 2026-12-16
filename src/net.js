import { RoomCore } from './shared/room.js';
import { mapDuel } from './world.js';

export const API = localStorage.getItem('bs.api') || 'https://blockshot-online.hangul-editor-cloud.workers.dev';
const wsBase = () => API.replace(/^http/, 'ws');
export async function api(path) { const r = await fetch(API + path); if (!r.ok) throw new Error('서버 오류'); return r.json(); }

export function findMatch({ id, name, size, onQueued, onMatch, onFail, onBanned }) {
  let done = false;
  let ws;
  try { ws = new WebSocket(`${wsBase()}/api/queue?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}&size=${size}`); } catch (e) { setTimeout(() => onFail(e), 0); return { cancel() { } }; }
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'queued') onQueued && onQueued(m); else if (m.t === 'banned') { done = true; onBanned && onBanned(m); } else if (m.t === 'match') { done = true; onMatch(m.room, m.size); } };
  ws.onerror = () => { if (!done) { done = true; onFail(new Error('연결 실패')); } };
  ws.onclose = () => { if (!done) { done = true; onFail(new Error('연결 종료')); } };
  return { cancel() { done = true; try { ws.send('cancel'); ws.close(); } catch (e) { } } };
}

export function joinRoom(room, size, hello) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase()}/api/room/${room}?size=${size}`);
    let handler = null; const buf = []; let settled = false;
    const net = {
      myId: hello.id,
      send(m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
      close() { try { ws.close(); } catch (e) { } },
      set onmessage(f) { handler = f; for (const m of buf.splice(0)) f(m); },
    };
    const fail = (msg) => { if (!settled) { settled = true; reject(new Error(msg)); try { ws.close(); } catch (e) { } } };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ...hello }));
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === 'init' && !settled) { settled = true; resolve({ net, init: m }); return; }
      if (m.t === 'abort' && !settled) { fail('상대가 입장하지 않았어요'); return; }
      if (m.t === 'banned' && !settled) { fail('이용이 정지된 계정이에요'); return; }
      if (handler) handler(m); else buf.push(m);
    };
    ws.onerror = () => fail('연결 실패');
    ws.onclose = () => { if (!settled) fail('연결 종료'); else if (handler) handler({ t: 'closed' }); };
    setTimeout(() => fail('시간 초과'), 25000);
  });
}

const BOT_NAMES = ['블럭왕', '루나', '쿠키런', '타코', '민트', '바둑이', '제이든', '핑퐁', '아이언', '새벽'];
const BOT_LO = [['rifle', 'pistol', 'knife'], ['smg', 'revolver', 'fists'], ['shotgun', 'pistol', 'axe'], ['dmr', 'revolver', 'knife'], ['lmg', 'pistol', 'knife']];
// 연습전: 방 규칙을 브라우저 안에서 돌리고 봇을 채웁니다.
export function makePractice(size, hello) {
  let handler = null; const buf = []; let T = 0;
  const core = new RoomCore({
    size, world: mapDuel(), now: () => T,
    send: (id, m) => { if (id === hello.id) { if (handler) handler(m); else buf.push(m); } },
    onEnd: () => ({}),
  });
  const net = {
    myId: hello.id, core,
    send(m, asId) { core.handle(asId || hello.id, m); },
    tick(dt) { T += dt; core.tick(dt); },
    close() { },
    set onmessage(f) { handler = f; for (const m of buf.splice(0)) f(m); },
  };
  core.addPlayer(hello.id, hello.name, hello.look, hello.lo);
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  for (let i = 0; core.P.size < core.need; i++) {
    const skins = [0xf1c9a5, 0xe0ac7c, 0xc68642, 0x8d5524];
    core.addPlayer('bot' + i, names[i], { skin: skins[i % 4], pants: 0x374151, hat: ['none', 'cap', 'helmet', 'ears'][i % 4] }, BOT_LO[(Math.random() * BOT_LO.length) | 0], true);
  }
  const init = buf.shift();
  return { net, init };
}

export async function sendReport(body) {
  const r = await fetch(API + '/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '신고에 실패했어요'); return j;
}
