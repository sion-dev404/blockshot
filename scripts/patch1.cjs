const fs = require('fs');
function patch(file, edits) {
  let t = fs.readFileSync(file, 'utf8');
  for (const [a, b] of edits) { if (!t.includes(a)) throw new Error(file + ' 앵커 없음: ' + a.slice(0, 60)); t = t.replace(a, () => b); }
  fs.writeFileSync(file, t);
}
patch('src/net.js', [
  ['export async function api(path)', `// 기기 식별값: 정지 우회 방지용 해시 (원본 값은 저장·전송하지 않음)
export const deviceFp = (() => {
  try {
    let gl = ''; try { const c = document.createElement('canvas').getContext('webgl'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); gl = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; } catch (x) { }
    const s = [navigator.language, screen.width + 'x' + screen.height + 'x' + screen.colorDepth, new Date().getTimezoneOffset(), navigator.hardwareConcurrency, navigator.platform, gl].join('|');
    let h1 = 0x811c9dc5, h2 = 5381; for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = ((h2 << 5) + h2 + s.charCodeAt(i)) | 0; }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  } catch (e) { return ''; }
})();
export function ev(e, h) { try { fetch(API + '/api/ev', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ e, h }), keepalive: true }).catch(() => { }); } catch (x) { } }
export async function post(path, body) { const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) }; }
export async function api(path)`],
  ['&size=${size}`); } catch (e)', '&size=${size}&fp=${deviceFp}`); } catch (e)'],
]);
patch('index.html', [
  ['<link rel="stylesheet" href="/src/style.css">', `<meta name="description" content="설치도 가입도 없이 링크로 바로 시작하는 블록 세계 온라인 슈팅. 1대1·2대2 랭크 대전, 팀전, 좀비, 장애물 코스. 무료.">
<meta property="og:type" content="website"><meta property="og:title" content="블록샷 — 블록 세계 온라인 슈팅">
<meta property="og:description" content="링크만 누르면 바로 시작! 1대1·2대2 랭크 대전, 팀전, 좀비 서바이벌. 무료.">
<meta property="og:image" content="og.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/src/style.css">`],
  ['<div id="lobbyHint">', `<div id="lnotice"></div>
  <div id="legal"><a href="privacy.html" target="_blank">개인정보처리방침</a> · <a href="terms.html" target="_blank">이용약관</a></div>
  <div id="lobbyHint">`],
  ['<div id="queue" class="overlay" hidden>', `<div id="consent" class="overlay" hidden>
  <div class="card" style="max-width:460px">
    <h2>온라인 대전 이용 안내</h2>
    <p class="hint" style="text-align:left;line-height:1.7;font-size:13.5px;color:#334155">온라인 대전에는 닉네임, 임의로 만든 계정 ID, 전적이 저장돼요. 부정행위와 정지 우회를 막기 위해 IP와 기기 정보는 <b>되돌릴 수 없는 암호값(해시)</b>으로만 저장하고, 신고·정지 처리에 사용합니다. 자세한 내용은 <a href="privacy.html" target="_blank">개인정보처리방침</a>과 <a href="terms.html" target="_blank">이용약관</a>을 확인해 주세요.</p>
    <p class="hint" style="text-align:left;font-size:13px">만 14세 미만은 보호자의 동의가 필요해요.</p>
    <div class="row"><button class="btn" id="cNo">취소</button><button class="btn primary" id="cYes">동의하고 시작</button></div>
  </div>
</div>
<div id="queue" class="overlay" hidden>`],
  ['<button class="btn" id="rReport" hidden>신고하기</button>', '<button class="btn" id="rShare">결과 공유</button><button class="btn" id="rReport" hidden>신고하기</button>'],
]);
fs.appendFileSync('src/style.css', `
#legal{position:absolute;left:24px;bottom:42px;font-size:12px;color:#0f172a;opacity:.6}#legal a{color:inherit}
#lnotice{position:absolute;left:24px;bottom:68px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:9px 14px;font-size:13px;font-weight:600;box-shadow:0 6px 20px rgba(15,23,42,.15);opacity:0;transform:translateY(6px);transition:.3s;pointer-events:none}#lnotice.on{opacity:1;transform:none}
.invite{display:flex;gap:10px;align-items:center;margin-top:8px}.invite input{flex:1;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;font-size:12.5px;color:#475569;background:#f8fafc}
`);
patch('src/main.js', [
  ["import { api, findMatch, joinRoom, makePractice, sendReport } from './net.js';", "import { api, findMatch, joinRoom, makePractice, sendReport, deviceFp, ev, post } from './net.js';"],
  ["look: { skin: save.avatar.skin, shirt: save.avatar.shirt, pants: save.avatar.pants, hat: save.avatar.hat }, lo: save.duel.lo };", "look: { skin: save.avatar.skin, shirt: save.avatar.shirt, pants: save.avatar.pants, hat: save.avatar.hat }, lo: save.duel.lo, fp: deviceFp };"],
  ["async function refreshMe() { try { me = await api('/api/me?id=' + save.id + '&name=' + encodeURIComponent(save.name)); save.rating = me.rating; persist(); } catch (e) { me = null; }", `function notice(t) { const e = $('lnotice'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 5000); }
const inviteLink = () => location.origin + location.pathname + '?inv=' + (me ? me.code : '');
async function refreshMe() {
  try {
    me = await api('/api/me?id=' + save.id + '&name=' + encodeURIComponent(save.name)); save.rating = me.rating; persist();
    const inv = localStorage.getItem('bs.inv');
    if (inv && !save.invSent) { save.invSent = true; persist(); const r = await post('/api/invite', { id: save.id, code: inv }); if (r.ok) notice('초대 링크로 오셨네요! 첫 온라인 대전을 마치면 100코인을 받아요'); }
    if (me.pending > 0) { const r = await post('/api/claim', { id: save.id }); if (r.json.coins) { save.coins += r.json.coins; persist(); renderTop(); notice('초대 보상 ' + r.json.coins + '코인을 받았어요!'); } }
  } catch (e) { me = null; }`],
  ['    <div class="sec"><h4>상위 랭킹</h4>', `    <div style="margin-bottom:16px;border:1px solid var(--line);border-radius:12px;padding:14px 18px"><small style="color:var(--muted);font-weight:700;font-size:12px">친구 초대</small><div style="margin-top:4px;font-size:13px;color:#475569">친구가 링크로 들어와 첫 온라인 대전을 마치면 <b>나 150코인 · 친구 100코인</b> (최대 10명)\${me ? ' · 지금까지 ' + me.invited + '명 초대' : ''}</div><div class="invite"><input id="invLink" readonly value="\${me ? inviteLink() : '불러오는 중…'}"><button class="btn sm primary" id="invCopy">링크 복사</button><button class="btn sm" id="invShare">공유</button></div></div>
    <div class="sec"><h4>상위 랭킹</h4>`],
  ["    $('bQueue').addEventListener('click', startRanked);", `    $('invCopy').addEventListener('click', async () => { if (!me) return; try { await navigator.clipboard.writeText(inviteLink()); notice('초대 링크를 복사했어요'); ev('share', save.id); } catch (e) { $('invLink').select(); } });
    $('invShare').addEventListener('click', () => shareText('블록샷에서 같이 1대1 해요! 설치·가입 없이 링크만 누르면 바로 시작: ' + (me ? inviteLink() : location.href)));
    $('bQueue').addEventListener('click', startRanked);`],
  ['// 신고', `// 공유
async function shareText(text) {
  ev('share', save.id);
  try { if (navigator.share) { await navigator.share({ title: '블록샷', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); notice('문구를 복사했어요. 붙여넣어 공유하세요'); } catch (e) { prompt('아래 문구를 복사하세요', text); }
}
let lastResText = '';
$('rShare').addEventListener('click', () => shareText(lastResText || '블록샷 — 설치·가입 없이 바로 하는 블록 슈팅'));
// 동의
function needConsent(then) { if (save.consent) return then(); $('consent').hidden = false; $('cYes').onclick = () => { save.consent = Date.now(); persist(); $('consent').hidden = true; then(); }; $('cNo').onclick = () => { $('consent').hidden = true; }; }
// 신고`],
  ["function startRanked() {\n  initAudio(); sfx('click'); lastPractice = false;", "function startRanked() { needConsent(doRanked); }\nfunction doRanked() {\n  initAudio(); sfx('click'); lastPractice = false; ev('queue', save.id);"],
  ['function startPractice() { initAudio(); lastPractice = true;', "function startPractice() { initAudio(); lastPractice = true; ev('practice', save.id);"],
  ["  const onlineDuel = res.mode === 'duel' && !res.practice && m.duel;", "  lastResText = res.mode === 'duel' ? '블록샷 ' + (res.practice ? '연습' : '랭크') + ' 대전 ' + res.title + ' (' + res.sub + ')' + (res.rating ? ' · 레이팅 ' + res.rating.new : '') + ' — 같이 해요: ' + inviteLink() : '블록샷 ' + res.title + ' — ' + res.sub + ' ' + inviteLink();\n  const onlineDuel = res.mode === 'duel' && !res.practice && m.duel;"],
  ["state = 'lobby';\nrefreshMe();", "state = 'lobby';\n{ const q = new URLSearchParams(location.search).get('inv'); if (q && /^[a-zA-Z0-9]{4,12}$/.test(q)) { if (!localStorage.getItem('bs.inv') && !save.invSent) localStorage.setItem('bs.inv', q); history.replaceState(null, '', location.pathname); } }\nif (!sessionStorage.getItem('bs.v')) { sessionStorage.setItem('bs.v', '1'); ev('visit', save.id); }\nrefreshMe();"],
]);
console.log('패치 완료');
