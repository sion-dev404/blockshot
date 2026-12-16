import * as THREE from 'three';
import { Match, fmtTime2 } from './game.js';
import { World, mapArena, mapZombie, mapObby, mapFlat, PALETTE } from './world.js';
import { makeAvatar, lam } from './avatar.js';
import { WEAPONS, HATS, SKINS, COLORS } from './weapons.js';
import { initAudio, setVolume, sfx } from './audio.js';
import { api, findMatch, joinRoom, makePractice, sendReport, deviceFp, ev, post } from './net.js';

const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

// ---------- 저장 ----------
const KEY = 'blockshot.save.v1', WKEY = 'blockshot.world.v1';
function defaults() {
  return {
    coins: 600, xp: 0, owned: ['pistol', 'knife', 'smg'], primary: 'smg', hats: ['none'],
    avatar: { skin: SKINS[0], shirt: COLORS[0], pants: 0x1f2937, hat: 'none' },
    settings: { sens: 1, fov: 80, vol: 0.6, diff: 'normal', tps: false },
    obbyBest: 0, zBest: 0,
    id: 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: '플레이어' + (100 + Math.floor(Math.random() * 900)),
    duel: { size: 1, lo: ['rifle', 'revolver', 'axe'] }, rating: 1000,
  };
}
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { const d = defaults(); return { ...d, ...s, avatar: { ...d.avatar, ...s.avatar }, settings: { ...d.settings, ...s.settings } }; } } catch (e) { }
  return defaults();
}
const save = loadSave();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } schedSync(); };
var acct = null, syncT = null;
try { acct = JSON.parse(localStorage.getItem('bs.acct')); } catch (e) { }
if (acct && acct.secret) { save.id = acct.secret; save.name = acct.name; } else acct = null;
persist();
const level = (xp) => Math.floor(Math.sqrt(xp / 60)) + 1;
const lvStart = (l) => (l - 1) * (l - 1) * 60;

// ---------- 렌더러 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 260);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
const input = { joy: null, keys: {}, mouse: { left: false, right: false, pressed: false }, dx: 0, dy: 0, wheel: 0, slot: -1, pressR: false, btn: 0 };
const app = {
  save, camera, input,
  loadCustomWorld() { try { const s = localStorage.getItem(WKEY); if (!s) return null; const w = mapFlat(); w.decode(s); return w; } catch (e) { return null; } },
  saveCustomWorld(w) { try { localStorage.setItem(WKEY, w.encode()); } catch (e) { alert('저장 공간이 부족합니다'); } },
  onMatchEnd,
};

// ---------- 로비 3D ----------
const lobby = new THREE.Scene();
lobby.background = new THREE.Color(0xa9d8ff); lobby.fog = new THREE.Fog(0xa9d8ff, 20, 70);
lobby.add(new THREE.AmbientLight(0xffffff, 1.2));
const ls = new THREE.DirectionalLight(0xffffff, 1.3); ls.position.set(3, 6, 4); lobby.add(ls);
let lobbyAvatar = null, lobbyYaw = 0.5, lobbyDrag = false;
(function buildLobbyDecor() {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const grass = new THREE.MeshLambertMaterial({ color: 0x6bbf59 }), dirt = new THREE.MeshLambertMaterial({ color: 0x8a6a4a }), stone = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
  const base = new THREE.Mesh(g, grass); base.scale.set(22, 1, 22); base.position.set(0, -0.5, 0); lobby.add(base);
  const d = new THREE.Mesh(g, dirt); d.scale.set(22, 3, 22); d.position.set(0, -2.5, 0); lobby.add(d);
  const pod = new THREE.Mesh(g, stone); pod.scale.set(3.2, 0.3, 3.2); pod.position.set(-1.5, 0.15, 0); lobby.add(pod);
  const wood = new THREE.MeshLambertMaterial({ color: 0x5a3d26 }), leaf = new THREE.MeshLambertMaterial({ color: 0x2f7d3a });
  const tree = (x, z, h) => { const t = new THREE.Mesh(g, wood); t.scale.set(0.8, h, 0.8); t.position.set(x, h / 2, z); lobby.add(t); const l = new THREE.Mesh(g, leaf); l.scale.set(3.6, 2.4, 3.6); l.position.set(x, h + 0.8, z); lobby.add(l); };
  tree(-8, -6, 4); tree(7, -9, 5); tree(-10, 2, 3.5); tree(9, 3, 4); tree(2, -11, 4.5);
  const crate = (x, z, s, c) => { const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c })); m.scale.setScalar(s); m.position.set(x, s / 2, z); lobby.add(m); };
  crate(3.2, -2, 1.2, 0xc89b5e); crate(4.4, -1.6, 0.9, 0xc0583f); crate(3.6, -3.4, 1.0, 0x4a8fe0);
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff }); for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(g, cm); c.scale.set(6 + Math.random() * 6, 1.6, 3 + Math.random() * 3); c.position.set(-30 + Math.random() * 60, 14 + Math.random() * 6, -25 - Math.random() * 15); lobby.add(c); }
})();
function rebuildLobbyAvatar() {
  if (lobbyAvatar) lobby.remove(lobbyAvatar.root);
  lobbyAvatar = makeAvatar({ ...save.avatar, accent: 0xffffff });
  lobbyAvatar.setGun(save.primary);
  lobbyAvatar.root.position.set(-1.5, 0.3, 0);
  lobby.add(lobbyAvatar.root);
}

// ---------- 썸네일 ----------
const thumbs = {};
function makeThumb(key, world) { const c = document.createElement('canvas'); world.topView(c); thumbs[key] = c; return c; }
function drawThumbs() {
  makeThumb('arena', mapArena()); makeThumb('zombie', mapZombie()); makeThumb('obby', mapObby());
  const cw = app.loadCustomWorld(); makeThumb('custom', cw || mapFlat());
}

// ---------- 로비 UI ----------
let tab = 'ranked', me = null, queueCtl = null, lastPractice = false, qTimer = null;

const TIERS = [[1100, '브론즈', '#b45309'], [1250, '실버', '#64748b'], [1400, '골드', '#ca8a04'], [1550, '플래티넘', '#0891b2'], [99999, '다이아', '#7c3aed']];
const tierOf = (r) => TIERS.find((t) => r < t[0]);
function hello() { return { id: save.id, name: save.name, look: { skin: save.avatar.skin, shirt: save.avatar.shirt, pants: save.avatar.pants, hat: save.avatar.hat }, lo: save.duel.lo, fp: deviceFp }; }
// ---- 일일 퀘스트·출석 ----
const QUESTS = [
  { id: 'play', text: '랭크 대전 2경기 마치기', need: 2, coins: 120, key: 'play' },
  { id: 'win', text: '랭크 대전 1승 하기', need: 1, coins: 180, key: 'win' },
  { id: 'prac', text: '연습 대전 1경기 마치기', need: 1, coins: 50, key: 'prac' },
];
const dkey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function quest() {
  const t = dkey(new Date());
  if (!save.q || save.q.d !== t) {
    const prev = save.q && save.q.d, yk = dkey(new Date(Date.now() - 864e5));
    save.q = { d: t, p: {}, c: {}, streak: prev === yk ? (save.q.streak || 0) + 1 : 1, att: false };
    persist();
  }
  return save.q;
}
function questProgress(res) {
  if (res.mode !== 'duel' || !res.rows || !res.rows.length) return;
  const q = quest(), k = res.practice ? 'prac' : 'play';
  q.p[k] = (q.p[k] || 0) + 1;
  if (!res.practice && res.win) q.p.win = (q.p.win || 0) + 1;
  persist();
}
function questHtml() {
  const q = quest(), bonus = Math.min(q.streak, 7) * 20;
  const rows = QUESTS.map((x) => { const p = Math.min(q.p[x.key] || 0, x.need), done = p >= x.need;
    return '<div class="qrow"><span>' + x.text + ' <small>(' + p + '/' + x.need + ')</small></span>' + (q.c[x.id] ? '<b class="qd">받음</b>' : done ? '<button class="btn sm primary" data-q="' + x.id + '">+' + x.coins + ' 코인 받기</button>' : '<small>+' + x.coins + ' 코인</small>') + '</div>'; }).join('');
  const att = q.att ? '<b class="qd">출석 완료</b>' : '<button class="btn sm primary" id="qAtt">출석 +' + bonus + ' 코인</button>';
  return '<div style="margin-bottom:16px;border:1px solid var(--line);border-radius:12px;padding:14px 18px"><div style="display:flex;justify-content:space-between;align-items:center"><small style="color:var(--muted);font-weight:700;font-size:12px">오늘의 퀘스트</small><span style="font-size:12px;color:#475569">연속 출석 ' + q.streak + '일 ' + att + '</span></div>' + rows + '</div>';
}
function bindQuests(p) {
  const q = quest();
  p.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { const x = QUESTS.find((z) => z.id === b.dataset.q); if (!x || q.c[x.id] || (q.p[x.key] || 0) < x.need) return; q.c[x.id] = 1; save.coins += x.coins; persist(); sfx('check'); render(); }));
  const a = p.querySelector('#qAtt'); if (a) a.addEventListener('click', () => { if (q.att) return; q.att = true; save.coins += Math.min(q.streak, 7) * 20; persist(); sfx('check'); render(); });
}
// ---- 계정 ----
function schedSync() { if (!acct) return; clearTimeout(syncT); syncT = setTimeout(pushCloud, 4000); }
async function pushCloud() {
  if (!acct) return; clearTimeout(syncT);
  const d = { ...save }; delete d.id; delete d.name;
  try { const r = await post('/api/acct/save', { token: acct.token, data: JSON.stringify(d) }); if (r.status === 401) dropAcct(); } catch (e) { }
}
function applyRemote(str) {
  try {
    const r = JSON.parse(str), d = defaults();
    Object.assign(save, d, r, { avatar: { ...d.avatar, ...r.avatar }, settings: { ...d.settings, ...r.settings }, id: acct.secret, name: acct.name });
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { }
  } catch (e) { }
}
function dropAcct() {
  acct = null; localStorage.removeItem('bs.acct'); me = null;
  const keep = { settings: save.settings, consent: save.consent };
  Object.assign(save, defaults(), keep); try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { }
  renderTop(); render();
}
function authOk(r, fresh) {
  acct = { token: r.token, secret: r.secret, name: r.name }; localStorage.setItem('bs.acct', JSON.stringify(acct));
  if (r.data) applyRemote(r.data); else { save.id = acct.secret; save.name = acct.name; if (fresh) save.consent = Date.now(); persist(); pushCloud(); }
  save.id = acct.secret; save.name = acct.name; me = null; persist();
  $('auth').hidden = true; renderTop(); render(); refreshMe(); notice(fresh ? '가입했어요! ' + acct.name + ' 님, 환영합니다' : acct.name + ' 님, 어서 오세요');
}
let authMode = 'login', authThen = null;
function setAuthMode(m) {
  authMode = m; const su = m === 'signup';
  document.querySelectorAll('#auSeg button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
  $('auTitle').textContent = su ? '회원가입' : '로그인'; $('auGo').textContent = su ? '동의하고 가입' : '로그인';
  $('auPw2').hidden = !su; $('auAgree').hidden = !su; $('auErr').textContent = '';
  $('auPw').autocomplete = su ? 'new-password' : 'current-password';
}
function openAuth(msg, then) { authThen = then || null; $('auMsg').textContent = msg || ''; setAuthMode('login'); $('auId').value = ''; $('auPw').value = ''; $('auPw2').value = ''; $('auth').hidden = false; setTimeout(() => $('auId').focus(), 50); }
async function submitAuth() {
  const id = $('auId').value.trim().toLowerCase(), pw = $('auPw').value, su = authMode === 'signup', err = $('auErr');
  if (!/^[a-z0-9_]{3,12}$/.test(id)) { err.textContent = '아이디는 영문 소문자·숫자·밑줄 3~12자예요'; return; }
  if (pw.length < 8) { err.textContent = '비밀번호는 8자 이상이어야 해요'; return; }
  if (su && pw !== $('auPw2').value) { err.textContent = '비밀번호 확인이 달라요'; return; }
  $('auGo').disabled = true; err.textContent = '';
  try {
    const r = await post(su ? '/api/acct/signup' : '/api/acct/login', { username: id, password: pw, fp: deviceFp });
    if (r.ok && r.json.token) { const t = authThen; authThen = null; authOk(r.json, su); if (t) setTimeout(t, 400); } else err.textContent = r.json.error || '실패했어요. 잠시 후 다시 해주세요';
  } catch (e) { err.textContent = '서버에 연결하지 못했어요'; }
  $('auGo').disabled = false;
}
function bindAuth() {
  $('auSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setAuthMode(b.dataset.m); });
  $('auGo').addEventListener('click', submitAuth); $('auNo').addEventListener('click', () => { $('auth').hidden = true; });
  ['auId', 'auPw', 'auPw2'].forEach((i) => $(i).addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth(); }));
  $('acctBtn').addEventListener('click', () => { if (acct) { tab = 'settings'; render(); } else openAuth(''); });
}
async function logoutAcct() {
  await pushCloud(); try { await post('/api/acct/logout', { token: acct.token }); } catch (e) { }
  dropAcct(); notice('로그아웃했어요');
}
async function changePw() {
  const o = prompt('현재 비밀번호'); if (!o) return; const n = prompt('새 비밀번호 (8자 이상)'); if (!n) return;
  const r = await post('/api/acct/passwd', { token: acct.token, old: o, new: n });
  if (r.ok && r.json.token) { acct.token = r.json.token; localStorage.setItem('bs.acct', JSON.stringify(acct)); notice('비밀번호를 바꿨어요. 다른 기기는 다시 로그인해야 해요'); } else alert(r.json.error || '실패했어요');
}
function notice(t) { const e = $('lnotice'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 5000); }
const inviteLink = () => location.origin + location.pathname + '?inv=' + (me ? me.code : '');
async function refreshMe() {
  if (!acct) { me = null; return; }
  try {
    me = await api('/api/me?id=' + save.id + '&name=' + encodeURIComponent(save.name)); save.rating = me.rating; persist();
    const inv = localStorage.getItem('bs.inv');
    if (inv && !save.invSent) { save.invSent = true; persist(); const r = await post('/api/invite', { id: save.id, code: inv }); if (r.ok) notice('초대 링크로 오셨네요! 첫 온라인 대전을 마치면 100코인을 받아요'); }
    if (me.pending > 0) { const r = await post('/api/claim', { id: save.id }); if (r.json.coins) { save.coins += r.json.coins; persist(); renderTop(); notice('초대 보상 ' + r.json.coins + '코인을 받았어요!'); } }
  } catch (e) { me = null; } if (tab === 'ranked' && state === 'lobby') render(); }
const MODES = [
  { id: 'tdm', name: '팀 데스매치', tag: '5 대 5 · 봇 대전', desc: '아군 4명과 함께 30킬을 먼저 채우세요. 크로스 아레나에서 벌어지는 정통 팀전입니다.', map: 'arena' },
  { id: 'gungame', name: '총기 진급전', tag: '8인 개인전', desc: '한 명을 처치할 때마다 다음 무기로 진급해요. 마지막은 검 한 방!', map: 'arena' },
  { id: 'zombie', name: '좀비 서바이벌', tag: '1인 + 경비병 2명', desc: '폐허 마을에 밀려오는 좀비를 막아내세요. 웨이브가 오를수록 거세집니다.', map: 'zombie' },
  { id: 'obby', name: '스카이 장애물 코스', tag: '1인 · 기록 경쟁', desc: '용암 위 하늘길을 건너 깃발까지. 체크포인트가 있어서 편해요.', map: 'obby' },
  { id: 'custom', name: '내 월드 팀전', tag: '내가 만든 맵에서', desc: '직접 만든 월드에서 봇과 팀전을 즐겨요.', map: 'custom' },
  { id: 'build', name: '만들기 스튜디오', tag: '창작 · 코드로 공유', desc: '블록을 쌓아 나만의 월드를 만들고, 코드로 친구에게 보내보세요.', map: 'custom' },
];
function record(m) {
  if (m.id === 'obby') return save.obbyBest ? `최고 기록 ${fmtTime2(save.obbyBest)}` : '아직 기록 없음';
  if (m.id === 'zombie') return save.zBest ? `최고 웨이브 ${save.zBest}` : '아직 기록 없음';
  return '';
}
function renderTop() {
  const l = level(save.xp), a = lvStart(l), b = lvStart(l + 1);
  $('lvText').textContent = 'Lv.' + l; $('xpFill').style.width = ((save.xp - a) / (b - a) * 100) + '%';
  $('coinText').textContent = save.coins.toLocaleString();
  $('acctBtn').textContent = acct ? acct.name : '로그인 · 가입'; $('acctBtn').className = 'btn sm' + (acct ? '' : ' primary');
}
function swatches(list, cur, key) {
  return `<div class="sw-row">${list.map((c) => `<div class="swc ${c === cur ? 'on' : ''}" data-k="${key}" data-v="${c}" style="background:${hex(c)}"></div>`).join('')}</div>`;
}
function weaponSide(def) {
  const c = document.createElement('canvas'); c.width = 260; c.height = 84; const g = c.getContext('2d');
  const s = 130 / (def.id === 'sniper' ? 1.4 : def.id === 'knife' ? 0.9 : 1.1);
  const ox = 130 + (def.id === 'sniper' ? 70 : 40) * 0 + 40, oy = 44;
  let minx = 1e9, maxx = -1e9; for (const p of def.parts) { minx = Math.min(minx, -(p[5] + p[2] / 2)); maxx = Math.max(maxx, -(p[5] - p[2] / 2)); }
  const cx = (minx + maxx) / 2;
  for (const [w, h, d, x, y, z, col] of def.parts) {
    g.fillStyle = hex(col); g.fillRect(130 + (-z - cx - d / 2) * s, oy - (y + h / 2) * s, d * s, h * s);
  }
  return c;
}
function render() {
  renderTop();
  const p = $('panel'); p.innerHTML = '';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'ranked') {
    const r = me ? me.rating : save.rating, t = tierOf(r);
    const opts = (slot, cur) => Object.values(WEAPONS).filter((w) => w.slot === slot).map((w) => `<option value="${w.id}" ${w.id === cur ? 'selected' : ''}>${w.name}</option>`).join('');
    p.innerHTML = `<div class="ph"><h2>랭크 대전</h2><span>3라운드 먼저 이기면 승리 · 레이팅이 오르내려요</span></div>
    <div class="rk"><div class="rcard"><small>내 레이팅</small><div class="big">${r}<span class="tier" style="background:${t[2]}">${t[1]}</span></div><div class="sub">${me ? `${me.wins}승 ${me.losses}패 · 전체 ${me.rank}위` : acct ? '서버에 연결하는 중…' : '로그인하면 전적과 랭킹이 저장돼요'}</div></div>
    <div class="rcard"><small>무기 선택 (대전에서는 모든 무기가 열려 있어요)</small><div class="lsel" style="margin-top:8px"><span>주무기</span><select data-s="0">${opts('primary', save.duel.lo[0])}</select><span>보조</span><select data-s="1">${opts('secondary', save.duel.lo[1])}</select><span>근접</span><select data-s="2">${opts('melee', save.duel.lo[2])}</select></div></div></div>
    <div class="ph" style="margin-bottom:10px"><div class="seg" id="sizeSeg"><button data-z="1" class="${save.duel.size === 1 ? 'on' : ''}">1 대 1</button><button data-z="2" class="${save.duel.size === 2 ? 'on' : ''}">2 대 2</button></div>
    <div style="display:flex;gap:10px"><button class="btn" id="bPractice">연습 대전 (봇)</button><button class="btn primary" id="bQueue">랭크 매칭 시작</button></div></div>
    <div style="margin-bottom:16px;border:1px solid var(--line);border-radius:12px;padding:14px 18px"><small style="color:var(--muted);font-weight:700;font-size:12px">친구 초대</small><div style="margin-top:4px;font-size:13px;color:#475569">친구가 링크로 들어와 첫 온라인 대전을 마치면 <b>나 150코인 · 친구 100코인</b> (최대 10명)${me ? ' · 지금까지 ' + me.invited + '명 초대' : ''}</div><div class="invite"><input id="invLink" readonly value="${me ? inviteLink() : acct ? '불러오는 중…' : '로그인하면 초대 링크가 생겨요'}"><button class="btn sm primary" id="invCopy">링크 복사</button><button class="btn sm" id="invShare">공유</button></div></div>
    ${questHtml()}
    <div class="sec"><h4>상위 랭킹</h4><table class="lb" id="lb"><tr><td style="color:var(--muted)">불러오는 중…</td></tr></table></div>`;
    bindQuests(p);
    p.querySelectorAll('select[data-s]').forEach((s) => s.addEventListener('change', () => { save.duel.lo[+s.dataset.s] = s.value; persist(); }));
    p.querySelectorAll('#sizeSeg button').forEach((b) => b.addEventListener('click', () => { save.duel.size = +b.dataset.z; persist(); sfx('click'); render(); }));
    $('invCopy').addEventListener('click', async () => { if (!me) return; try { await navigator.clipboard.writeText(inviteLink()); notice('초대 링크를 복사했어요'); ev('share', save.id); } catch (e) { $('invLink').select(); } });
    $('invShare').addEventListener('click', () => shareText('블록샷에서 같이 1대1 해요! 설치·가입 없이 링크만 누르면 바로 시작: ' + (me ? inviteLink() : location.href)));
    $('bQueue').addEventListener('click', startRanked); $('bPractice').addEventListener('click', startPractice);
    api('/api/top').then((rows) => { const el = $('lb'); if (!el) return; el.innerHTML = '<tr><th>순위</th><th>이름</th><th>레이팅</th><th>전적</th></tr>' + (rows.length ? rows.map((x, i) => `<tr class="${x.name === save.name ? 'mine' : ''}"><td>${i + 1}</td><td>${x.name}</td><td>${x.rating}</td><td>${x.wins}승 ${x.losses}패</td></tr>`).join('') : '<tr><td colspan=4 style="color:var(--muted)">아직 랭킹이 비어 있어요. 첫 번째 주인공이 되어보세요!</td></tr>'); }).catch(() => { const el = $('lb'); if (el) el.innerHTML = '<tr><td style="color:var(--muted)">서버에 연결할 수 없어요. 연습 대전은 계속 할 수 있어요.</td></tr>'; });
  } else if (tab === 'play') {
    p.innerHTML = `<div class="ph"><h2>게임 선택</h2><div class="seg" id="diffSeg">${[['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']].map(([k, n]) => `<button data-d="${k}" class="${save.settings.diff === k ? 'on' : ''}">봇 ${n}</button>`).join('')}</div></div>
    <div class="grid">${MODES.map((m) => `<div class="gcard" data-m="${m.id}"><canvas data-th="${m.map}"></canvas><div class="gb"><span class="tag">${m.tag}</span><h3>${m.name}</h3><p>${m.desc}</p><div class="rec">${record(m)}</div></div></div>`).join('')}</div>
    <div class="help"><b>W A S D</b> 이동 <b>Shift</b> 달리기 <b>Space</b> 점프 <b>좌클릭</b> 사격 <b>우클릭</b> 조준 <b>R</b> 재장전 <b>1 2 3</b>/<b>휠</b> 무기 교체 <b>V</b> 3인칭 <b>Tab</b> 점수판 <b>Esc</b> 메뉴</div>`;
    p.querySelectorAll('canvas[data-th]').forEach((c) => { const src = thumbs[c.dataset.th]; if (!src) return; c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); });
    p.querySelectorAll('.gcard').forEach((c) => c.addEventListener('click', () => startMatch(c.dataset.m)));
    p.querySelectorAll('#diffSeg button').forEach((b) => b.addEventListener('click', () => { save.settings.diff = b.dataset.d; persist(); sfx('click'); render(); }));
  } else if (tab === 'avatar') {
    p.innerHTML = `<div class="ph"><h2>아바타 꾸미기</h2><span>모든 게임에서 이 모습으로 나와요</span></div>
    <div class="sec"><h4>피부색</h4>${swatches(SKINS, save.avatar.skin, 'skin')}</div>
    <div class="sec"><h4>상의</h4>${swatches(COLORS, save.avatar.shirt, 'shirt')}</div>
    <div class="sec"><h4>하의</h4>${swatches([0x1f2937, 0x374151, 0x1e3a8a, 0x7f1d1d, 0x14532d, 0x78350f, 0xe5e7eb], save.avatar.pants, 'pants')}</div>
    <div class="sec"><h4>모자</h4><div class="hat-row">${Object.entries(HATS).map(([k, h]) => { const own = save.hats.includes(k); return `<button class="item ${save.avatar.hat === k ? 'on' : ''}" data-hat="${k}"><b>${h.name}</b><small>${own ? (save.avatar.hat === k ? '착용 중' : '보유') : h.price.toLocaleString() + ' 코인'}</small></button>`; }).join('')}</div></div>`;
    p.querySelectorAll('.swc').forEach((e) => e.addEventListener('click', () => { save.avatar[e.dataset.k] = +e.dataset.v; persist(); sfx('click'); rebuildLobbyAvatar(); render(); }));
    p.querySelectorAll('[data-hat]').forEach((e) => e.addEventListener('click', () => {
      const k = e.dataset.hat, h = HATS[k];
      if (!save.hats.includes(k)) { if (save.coins < h.price) { sfx('lose'); return; } save.coins -= h.price; save.hats.push(k); sfx('check'); }
      save.avatar.hat = k; persist(); rebuildLobbyAvatar(); render();
    }));
  } else if (tab === 'armory') {
    const ids = ['smg', 'rifle', 'shotgun', 'sniper', 'lmg'];
    p.innerHTML = `<div class="ph"><h2>무기고</h2><span>주무기를 고르면 모든 팀전·좀비전에서 사용해요</span></div>
    <div class="wgrid">${ids.map((id) => { const w = WEAPONS[id], own = save.owned.includes(id), eq = save.primary === id; const dps = Math.round(w.dmg * w.pellets * w.rpm / 60);
      const bar = (v, m) => `<i><b style="width:${Math.min(100, v / m * 100)}%"></b></i>`;
      return `<div class="wcard ${eq ? 'on' : ''}"><canvas data-w="${id}" width="260" height="84"></canvas><h3>${w.name}<span style="font-size:12px;color:var(--muted)">${own ? (eq ? '장착 중' : '보유') : w.price.toLocaleString() + ' 코인'}</span></h3><p>${w.desc}</p>
      <div class="stat">위력${bar(w.dmg * Math.min(w.pellets, 4), 110)}</div><div class="stat">연사${bar(w.rpm, 850)}</div><div class="stat">사거리${bar(w.range, 200)}</div><div class="stat">탄창${bar(w.mag, 80)}</div>
      <button class="btn ${own && !eq ? 'primary' : ''} sm" data-w="${id}" ${eq ? 'disabled' : ''}>${eq ? '장착 중' : own ? '장착하기' : '구매하기'}</button></div>`; }).join('')}</div>
    <div class="help">기본 보조 무기는 <b>블록 권총</b>, 근접 무기는 <b>블록 검</b>이에요. 게임에서 이기면 코인을 얻습니다.</div>`;
    p.querySelectorAll('canvas[data-w]').forEach((c) => c.getContext('2d').drawImage(weaponSide(WEAPONS[c.dataset.w]), 0, 0));
    p.querySelectorAll('button[data-w]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.w, w = WEAPONS[id];
      if (!save.owned.includes(id)) { if (save.coins < w.price) { sfx('lose'); b.textContent = '코인이 부족해요'; return; } save.coins -= w.price; save.owned.push(id); sfx('check'); }
      save.primary = id; persist(); lobbyAvatar.setGun(id); render();
    }));
  } else if (tab === 'settings') {
    const s = save.settings;
    p.innerHTML = `<div class="ph"><h2>설정</h2></div>
    <div class="field"><label>마우스 감도</label><input type="range" id="sSens" min="0.3" max="2.5" step="0.05" value="${s.sens}"><output>${s.sens}</output></div>
    <div class="field"><label>시야각(FOV)</label><input type="range" id="sFov" min="65" max="105" step="1" value="${s.fov}"><output>${s.fov}</output></div>
    <div class="field"><label>효과음 볼륨</label><input type="range" id="sVol" min="0" max="1" step="0.05" value="${s.vol}"><output>${Math.round(s.vol * 100)}%</output></div>
    <div class="field"><label>닉네임</label><input type="text" id="sName" maxlength="12" value="${save.name}" ${acct ? 'disabled' : ''}></div>
    <div class="field"><label>계정</label>${acct ? '<span style="font-size:13px;color:#475569">' + acct.name + ' 으로 로그인됨 · 진행 상황이 서버에 저장돼요</span><button class="btn sm" id="sPw">비밀번호 변경</button><button class="btn sm" id="sOut">로그아웃</button>' : '<button class="btn sm primary" id="sIn">로그인 · 가입</button>'}</div>
    <div class="field"><label>기본 시점</label><div class="seg"><button data-t="0" class="${!s.tps ? 'on' : ''}">1인칭</button><button data-t="1" class="${s.tps ? 'on' : ''}">3인칭</button></div></div>
    <div class="field"><label>저장 데이터</label><button class="btn sm" id="sReset">진행 상황 초기화</button></div>
    <div class="help">로그인하면 진행 상황이 서버에 저장돼 다른 기기에서도 이어서 할 수 있어요. 로그인하지 않으면 이 브라우저에만 저장돼요. 직접 만든 월드는 만들기 스튜디오의 <b>월드 코드</b>로 백업하거나 친구에게 보낼 수 있어요.</div>`;
    const bind = (id, k, fmt = (v) => v) => { const e = $(id); e.addEventListener('input', () => { s[k] = +e.value; e.nextElementSibling.textContent = fmt(+e.value); if (k === 'vol') setVolume(s.vol); persist(); }); };
    bind('sSens', 'sens'); bind('sFov', 'fov'); bind('sVol', 'vol', (v) => Math.round(v * 100) + '%');
    if ($('sPw')) { $('sPw').addEventListener('click', changePw); $('sOut').addEventListener('click', logoutAcct); } if ($('sIn')) $('sIn').addEventListener('click', () => openAuth(''));
    $('sName').addEventListener('change', (e) => { save.name = e.target.value.replace(/[<>&]/g, '').trim().slice(0, 12) || save.name; e.target.value = save.name; persist(); me = null; refreshMe(); });
    p.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { s.tps = b.dataset.t === '1'; persist(); render(); }));
    $('sReset').addEventListener('click', () => { if (confirm('코인·무기·아바타 등 모든 진행 상황이 지워집니다. 계속할까요?')) { localStorage.removeItem(KEY); location.reload(); } });
  }
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; initAudio(); tab = b.dataset.tab; sfx('click'); render(); });

// 로비 아바타 회전
canvas.addEventListener('pointerdown', (e) => { if (state === 'lobby') { lobbyDrag = true; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => { if (lobbyDrag && state === 'lobby') lobbyYaw += e.movementX * 0.01; });
canvas.addEventListener('pointerup', () => { lobbyDrag = false; });

// ---------- 매치 흐름 ----------
let state = 'boot', match = null, lastMode = null, wasLocked = false;
function startMatch(modeId, opts) {
  initAudio(); setVolume(save.settings.vol); sfx('click');
  lastMode = modeId;
  if (match) { match.dispose(); match = null; }
  match = new Match(app, modeId, opts);
  window.__bs.match = match;
  state = 'play'; wasLocked = false;
  $('lobby').hidden = true; $('hud').hidden = false; $('pause').hidden = true; $('result').hidden = true;
  match.paused = false;
  input.keys = {}; input.mouse.left = input.mouse.right = input.mouse.pressed = false; input.dx = input.dy = 0;
  requestLock();
  if (isTouch) { try { document.documentElement.requestFullscreen?.().catch(() => { }); screen.orientation?.lock?.('landscape').catch(() => { }); } catch (e) { } }
}
function requestLock() {
  if (isTouch) return;
  if (!document.pointerLockElement) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }
}
function toLobby() {
  if (match) { if (match.mode === 'build' && match.changed) match.saveWorld(); match.dispose(); match = null; window.__bs.match = null; }
  if (document.pointerLockElement) document.exitPointerLock();
  state = 'lobby'; $('hud').hidden = true; $('pause').hidden = true; $('result').hidden = true; $('lobby').hidden = false;
  rebuildLobbyAvatar(); drawThumbs(); render();
}
function onMatchEnd(res, m) {
  if (state !== 'play') return;
  if (document.pointerLockElement) document.exitPointerLock();
  const l0 = level(save.xp);
  save.coins += res.coins; save.xp += res.xp; questProgress(res);
  if (res.mode === 'obby' && res.best && (!save.obbyBest || res.best < save.obbyBest)) save.obbyBest = res.best;
  if (res.mode === 'zombie' && res.best > save.zBest) save.zBest = res.best;
  persist();
  const l1 = level(save.xp);
  state = 'result';
  $('resTitle').textContent = res.title; $('resTitle').style.color = res.win ? '#2563eb' : '#1f2937';
  $('resSub').textContent = res.sub;
  $('resRows').innerHTML = res.rows.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
  $('resReward').innerHTML = `<span>+${res.coins} 코인</span><span class="xp">+${res.xp} XP</span>${l1 > l0 ? `<span class="up">레벨 업! Lv.${l1}</span>` : ''}${res.rating ? `<span class="rt2">레이팅 ${res.rating.old} → ${res.rating.new} (${res.rating.new - res.rating.old >= 0 ? '+' : ''}${res.rating.new - res.rating.old})</span>` : ''}`;
  if (res.rating) { save.rating = res.rating.new; persist(); }
  lastResText = res.mode === 'duel' ? '블록샷 ' + (res.practice ? '연습' : '랭크') + ' 대전 ' + res.title + ' (' + res.sub + ')' + (res.rating ? ' · 레이팅 ' + res.rating.new : '') + ' — 같이 해요: ' + inviteLink() : '블록샷 ' + res.title + ' — ' + res.sub + ' ' + inviteLink();
  const onlineDuel = res.mode === 'duel' && !res.practice && m.duel;
  reportCtx = onlineDuel ? { room: m.duel.init.room, you: m.duel.init.you, team: m.duel.init.team, players: m.duel.init.players } : null;
  $('rReport').hidden = !reportCtx;
  $('result').hidden = false; $('hud').hidden = true;
}
$('rAgain').addEventListener('click', () => { if (lastMode === 'duel') { toLobby(); lastPractice ? startPractice() : startRanked(); } else startMatch(lastMode); });
$('rLobby').addEventListener('click', toLobby);

// 공유
async function shareText(text) {
  ev('share', save.id);
  try { if (navigator.share) { await navigator.share({ title: '블록샷', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); notice('문구를 복사했어요. 붙여넣어 공유하세요'); } catch (e) { prompt('아래 문구를 복사하세요', text); }
}
let lastResText = '';
$('rShare').addEventListener('click', () => shareText(lastResText || '블록샷 — 설치·가입 없이 바로 하는 블록 슈팅'));
// 동의
function needConsent(then) { if (save.consent) return then(); $('consent').hidden = false; $('cYes').onclick = () => { save.consent = Date.now(); persist(); $('consent').hidden = true; then(); }; $('cNo').onclick = () => { $('consent').hidden = true; }; }
// 신고
let reportCtx = null;
function openReport() {
  if (!reportCtx) return;
  const others = reportCtx.players.filter((p) => p.id !== reportCtx.you && !p.bot);
  $('rpTarget').innerHTML = others.map((p) => '<option value="' + p.id + '">' + p.name.replace(/[<>&]/g, '') + (p.team === reportCtx.team ? ' (같은 팀)' : ' (상대 팀)') + '</option>').join('');
  $('rpNote').value = ''; $('rpSend').disabled = false; $('rpSend').textContent = '신고 보내기'; $('report').hidden = false;
}
$('rReport').addEventListener('click', openReport); $('pReport').addEventListener('click', openReport);
$('rpCancel').addEventListener('click', () => { $('report').hidden = true; });
$('rpSend').addEventListener('click', async () => {
  const b = $('rpSend'); b.disabled = true; b.textContent = '보내는 중…';
  try { await sendReport({ id: save.id, room: reportCtx.room, target: $('rpTarget').value, reason: $('rpReason').value, note: $('rpNote').value }); b.textContent = '신고가 접수됐어요'; sfx('check'); setTimeout(() => { $('report').hidden = true; }, 900); }
  catch (e) { b.textContent = e.message; setTimeout(() => { b.disabled = false; b.textContent = '신고 보내기'; }, 1800); }
});
// 매칭
function showQueue(title, text) { $('qTitle').textContent = title; $('qText').textContent = text; $('queue').hidden = false; $('qPractice').hidden = true; }
function hideQueue() { $('queue').hidden = true; clearInterval(qTimer); }
function startRanked() { if (!acct) return openAuth('온라인 랭크 대전은 로그인 후에 할 수 있어요. 가입은 10초면 끝나요.', () => needConsent(doRanked)); needConsent(doRanked); }
function doRanked() {
  initAudio(); sfx('click'); lastPractice = false; ev('queue', save.id);
  const t0 = Date.now(); showQueue('상대를 찾는 중', '같은 인원을 기다리고 있어요');
  clearInterval(qTimer);
  qTimer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('qText').textContent = '대기 ' + s + '초' + (s >= 15 ? ' · 지금은 접속한 사람이 적어요' : ''); if (s >= 15) $('qPractice').hidden = false; }, 500);
  queueCtl = findMatch({ id: save.id, name: save.name, size: save.duel.size,
    onMatch: async (room, size) => {
      $('qTitle').textContent = '매칭 완료'; $('qText').textContent = '방에 입장하는 중…'; clearInterval(qTimer);
      try { const { net, init } = await joinRoom(room, size, hello()); hideQueue(); startMatch('duel', { net, init }); }
      catch (e) { showQueue('입장 실패', e.message); $('qPractice').hidden = e.message.includes('정지'); }
    },
    onBanned: (b) => { clearInterval(qTimer); showQueue('이용이 정지된 계정이에요', (b.reason || '운영 정책 위반') + (b.until ? ' · ' + new Date(b.until).toLocaleString('ko-KR') + '까지' : ' · 영구')); },
    onFail: () => { clearInterval(qTimer); showQueue('서버에 연결하지 못했어요', '잠시 후 다시 시도하거나 연습 대전을 해보세요'); $('qPractice').hidden = false; } });
}
function startPractice() { initAudio(); lastPractice = true; ev('practice', save.id); hideQueue(); const { net, init } = makePractice(save.duel.size, hello()); startMatch('duel', { net, init, practice: true }); }
$('qCancel').addEventListener('click', () => { if (queueCtl) queueCtl.cancel(); queueCtl = null; hideQueue(); });
$('qPractice').addEventListener('click', () => { if (queueCtl) queueCtl.cancel(); startPractice(); });

// 일시정지
function pauseGame() { if (state !== 'play' || !match || match.over) return; match.paused = true; $('pause').hidden = false; const od = match.mode === 'duel' && !match.opts.practice; reportCtx = od ? { room: match.duel.init.room, you: match.duel.init.you, team: match.duel.init.team, players: match.duel.init.players } : null; $('pReport').hidden = !od; $('buildMenu').hidden = match.mode !== 'build'; input.mouse.left = input.mouse.right = false; }
function resumeGame() { if (!match) return; $('pause').hidden = true; match.paused = false; requestLock(); }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) wasLocked = true;
  if (!locked && wasLocked && state === 'play') pauseGame();
  if (!locked) wasLocked = false;
});
$('pResume').addEventListener('click', resumeGame);
$('pLeave').addEventListener('click', toLobby);
$('pSave').addEventListener('click', () => { match.saveWorld(); });
$('pExport').addEventListener('click', async () => {
  const code = match.exportCode();
  try { await navigator.clipboard.writeText(code); alert('월드 코드를 복사했어요. 친구에게 붙여넣어 보내보세요.'); } catch (e) { prompt('아래 코드를 복사하세요', code); }
});
$('pImport').addEventListener('click', () => { const c = prompt('월드 코드를 붙여넣으세요'); if (!c) return; try { match.importCode(c); alert('월드를 불러왔어요.'); } catch (e) { alert(e.message || '코드가 올바르지 않습니다'); } });
$('pReset').addEventListener('click', () => { if (confirm('지금 월드를 평지로 되돌릴까요?')) match.resetFlat(); });
$('pPlayCustom').addEventListener('click', () => { match.saveWorld(); startMatch('custom'); });
$('lockhint').addEventListener('click', requestLock);

// ---------- 입력 ----------
addEventListener('keydown', (e) => {
  if (state !== 'play' || !match) return;
  if (e.target.tagName === 'INPUT') return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ControlLeft'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  input.keys[e.code] = true;
  if (/^Digit[0-9]$/.test(e.code)) { const n = +e.code.slice(5); input.slot = n === 0 ? 9 : n - 1; }
  if (e.code === 'KeyR') input.pressR = true;
  if (e.code === 'KeyV') { match.tps = !match.tps; }
});
addEventListener('keyup', (e) => { input.keys[e.code] = false; });
addEventListener('blur', () => { input.keys = {}; });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas && state === 'play') { input.dx += e.movementX; input.dy += e.movementY; } });
addEventListener('mousedown', (e) => {
  if (state !== 'play' || !match || match.paused) return;
  if (document.pointerLockElement !== canvas) return;
  if (e.button === 0) input.mouse.left = true; if (e.button === 2) input.mouse.right = true;
  input.mouse.pressed = true; input.btn = e.button;
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.mouse.left = false; if (e.button === 2) input.mouse.right = false; });
addEventListener('wheel', (e) => { if (state === 'play' && match && !match.paused) input.wheel = Math.sign(e.deltaY); }, { passive: true });
addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- 터치 조작 ----------
if (isTouch) {
  const zone = $('joyZone'), knob = $('joyKnob'), look = $('lookZone');
  let jid = null, jo = null, lid = null, lx = 0, ly = 0;
  const R = 55;
  zone.addEventListener('pointerdown', (e) => { if (jid !== null) return; jid = e.pointerId; jo = { x: e.clientX, y: e.clientY }; zone.setPointerCapture(jid); input.joy = { x: 0, y: 0 }; $('joyBase').style.cssText = 'display:block;left:' + (jo.x - 60) + 'px;top:' + (jo.y - 60) + 'px'; initAudio(); });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== jid) return;
    let dx = e.clientX - jo.x, dy = e.clientY - jo.y; const l = Math.hypot(dx, dy);
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    input.joy = { x: dx / R, y: dy / R }; knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  });
  const jend = (e) => { if (e.pointerId !== jid) return; jid = null; input.joy = null; knob.style.transform = ''; $('joyBase').style.display = 'none'; };
  zone.addEventListener('pointerup', jend); zone.addEventListener('pointercancel', jend);
  look.addEventListener('pointerdown', (e) => { if (lid !== null) return; lid = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(lid); });
  look.addEventListener('pointermove', (e) => { if (e.pointerId !== lid) return; input.dx += (e.clientX - lx) * 1.25; input.dy += (e.clientY - ly) * 1.25; lx = e.clientX; ly = e.clientY; });
  const lend = (e) => { if (e.pointerId === lid) lid = null; };
  look.addEventListener('pointerup', lend); look.addEventListener('pointercancel', lend);
  const press = {
    fire: (d) => { input.mouse.left = d; if (d) { input.mouse.pressed = true; input.btn = 0; } },
    jump: (d) => { input.keys.Space = d; },
    ads: (d) => { if (d) input.mouse.right = !input.mouse.right; },
    reload: (d) => { if (d) input.pressR = true; },
    swap: (d) => { if (d) input.wheel = 1; },
    menu: (d) => { if (d) pauseGame(); },
    view: (d) => { if (d && match) match.tps = !match.tps; },
    brk: (d) => { if (d) { input.mouse.pressed = true; input.btn = 0; } },
    plc: (d) => { if (d) { input.mouse.pressed = true; input.btn = 2; } },
    up: (d) => { input.keys.Space = d; },
    down: (d) => { input.keys.ShiftLeft = d; },
    score: (d) => { input.keys.Tab = d; },
  };
  document.querySelectorAll('#touch .tb').forEach((b) => {
    const f = press[b.dataset.b];
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); f(true); });
    const up = (e) => { b.classList.remove('down'); f(false); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
}

// ---------- 루프 ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state === 'lobby') {
    if (!lobbyDrag) lobbyYaw += dt * 0.35;
    if (lobbyAvatar) { lobbyAvatar.root.rotation.y = Math.PI + lobbyYaw; lobbyAvatar.animate(dt, 0, 0, true); }
    camera.fov = 45; camera.updateProjectionMatrix();
    camera.position.set(1.4, 1.9, 5.2); camera.lookAt(-0.2, 1.1, 0);
    renderer.render(lobby, camera);
  } else if ((state === 'play' || state === 'result') && match) {
    match.update(state === 'result' ? dt * 0.5 : dt, input);
    const showLock = !isTouch && state === 'play' && !match.paused && !document.pointerLockElement && !match.over;
    $('lockhint').style.display = showLock ? 'block' : 'none';
    renderer.render(match.scene, camera);
  }
  requestAnimationFrame(frame);
}

// 테스트용 훅
window.__bs = { save, app, input, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) match && match.update(dt, input); }, start: startMatch, render: () => match && renderer.render(match.scene, camera), get state() { return state; } };

state = 'lobby';
{ const q = new URLSearchParams(location.search).get('inv'); if (q && /^[a-zA-Z0-9]{4,12}$/.test(q)) { if (!localStorage.getItem('bs.inv') && !save.invSent) localStorage.setItem('bs.inv', q); history.replaceState(null, '', location.pathname); } }
if (!sessionStorage.getItem('bs.v')) { sessionStorage.setItem('bs.v', '1'); ev('visit', save.id); }
bindAuth(); renderTop();
(async () => {
  if (acct) {
    try { const r = await post('/api/acct/me', { token: acct.token }); if (r.status === 401) dropAcct(); else if (r.ok && r.json.data) { applyRemote(r.json.data); renderTop(); render(); } } catch (e) { }
  }
  refreshMe();
})();
document.addEventListener('visibilitychange', () => { if (document.hidden) pushCloud(); });
rebuildLobbyAvatar(); drawThumbs(); render();
setTimeout(() => $('boot').classList.add('off'), 300);
requestAnimationFrame(frame);
