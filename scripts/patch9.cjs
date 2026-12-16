const fs = require('fs');
// ---------- index.html ----------
let h = fs.readFileSync('index.html', 'utf8');
const rh = (a, b) => { if (!h.includes(a)) throw new Error('html missing ' + a.slice(0, 40)); h = h.replace(a, () => b); };
rh('<div class="coin"><span class="cdot"></span><b id="coinText">0</b></div>', '<div class="coin"><span class="cdot"></span><b id="coinText">0</b></div>\n      <button class="btn sm" id="acctBtn">로그인</button>');
rh('<div id="consent" class="overlay" hidden>', `<div id="auth" class="overlay" hidden>
  <div class="card" style="max-width:400px">
    <h2 id="auTitle">로그인</h2>
    <p id="auMsg" class="hint" style="text-align:left;font-size:13px;color:#475569;margin:0 0 10px"></p>
    <div class="seg" id="auSeg" style="margin-bottom:12px"><button data-m="login" class="on">로그인</button><button data-m="signup">회원가입</button></div>
    <div class="field" style="display:block"><input type="text" id="auId" placeholder="아이디 (영문 소문자·숫자·밑줄 3~12자)" maxlength="12" autocomplete="username" autocapitalize="none" style="width:100%;margin-bottom:8px">
    <input type="password" id="auPw" placeholder="비밀번호 (8자 이상)" maxlength="64" autocomplete="current-password" style="width:100%;margin-bottom:8px">
    <input type="password" id="auPw2" placeholder="비밀번호 확인" maxlength="64" autocomplete="new-password" style="width:100%;margin-bottom:8px" hidden></div>
    <p id="auAgree" class="hint" style="text-align:left;font-size:12.5px;color:#475569;margin:0 0 8px" hidden>가입하면 <a href="terms.html" target="_blank">이용약관</a>과 <a href="privacy.html" target="_blank">개인정보처리방침</a>에 동의하는 것으로 봅니다. 만 14세 미만은 보호자의 동의가 필요해요. 아이디가 곧 닉네임이에요.</p>
    <p id="auErr" style="color:#b91c1c;font-size:13px;min-height:18px;margin:0 0 8px"></p>
    <div class="row"><button class="btn" id="auNo">닫기</button><button class="btn primary" id="auGo">로그인</button></div>
  </div>
</div>
<div id="consent" class="overlay" hidden>`);
fs.writeFileSync('index.html', h);

// ---------- main.js ----------
let s = fs.readFileSync('src/main.js', 'utf8');
const rs = (a, b) => { if (!s.includes(a)) throw new Error('main missing ' + a.slice(0, 50)); s = s.replace(a, () => b); };
rs("const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } };", "const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } schedSync(); };\nvar acct = null, syncT = null;\ntry { acct = JSON.parse(localStorage.getItem('bs.acct')); } catch (e) { }\nif (acct && acct.secret) { save.id = acct.secret; save.name = acct.name; } else acct = null;");

rs("function notice(t) {", `// ---- 계정 ----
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
function notice(t) {`);

rs("async function refreshMe() {\n  try {", "async function refreshMe() {\n  if (!acct) { me = null; return; }\n  try {");
rs("  $('coinText').textContent = save.coins.toLocaleString();", "  $('coinText').textContent = save.coins.toLocaleString();\n  $('acctBtn').textContent = acct ? acct.name : '로그인 · 가입'; $('acctBtn').className = 'btn sm' + (acct ? '' : ' primary');");
rs("${me ? `${me.wins}승 ${me.losses}패 · 전체 ${me.rank}위` : '서버에 연결하는 중…'}", "${me ? `${me.wins}승 ${me.losses}패 · 전체 ${me.rank}위` : acct ? '서버에 연결하는 중…' : '로그인하면 전적과 랭킹이 저장돼요'}");
rs("${me ? inviteLink() : '불러오는 중…'}", "${me ? inviteLink() : acct ? '불러오는 중…' : '로그인하면 초대 링크가 생겨요'}");
rs('<div class="field"><label>닉네임</label><input type="text" id="sName" maxlength="12" value="${save.name}"></div>', '<div class="field"><label>닉네임</label><input type="text" id="sName" maxlength="12" value="${save.name}" ${acct ? \'disabled\' : \'\'}></div>\n    <div class="field"><label>계정</label>${acct ? \'<span style="font-size:13px;color:#475569">\' + acct.name + \' 으로 로그인됨 · 진행 상황이 서버에 저장돼요</span><button class="btn sm" id="sPw">비밀번호 변경</button><button class="btn sm" id="sOut">로그아웃</button>\' : \'<button class="btn sm primary" id="sIn">로그인 · 가입</button>\'}</div>');
rs("    $('sName').addEventListener('change',", "    if ($('sPw')) { $('sPw').addEventListener('click', changePw); $('sOut').addEventListener('click', logoutAcct); } if ($('sIn')) $('sIn').addEventListener('click', () => openAuth(''));\n    $('sName').addEventListener('change',");
rs("function startRanked() { needConsent(doRanked); }", "function startRanked() { if (!acct) return openAuth('온라인 랭크 대전은 로그인 후에 할 수 있어요. 가입은 10초면 끝나요.', () => needConsent(doRanked)); needConsent(doRanked); }");
rs("진행 상황은 이 브라우저에 저장돼요.", "로그인하면 진행 상황이 서버에 저장돼 다른 기기에서도 이어서 할 수 있어요. 로그인하지 않으면 이 브라우저에만 저장돼요.");
rs("\nrefreshMe();", `\nbindAuth(); renderTop();
(async () => {
  if (acct) {
    try { const r = await post('/api/acct/me', { token: acct.token }); if (r.status === 401) dropAcct(); else if (r.ok && r.json.data) { applyRemote(r.json.data); renderTop(); render(); } } catch (e) { }
  }
  refreshMe();
})();
document.addEventListener('visibilitychange', () => { if (document.hidden) pushCloud(); });`);
fs.writeFileSync('src/main.js', s);
let c = fs.readFileSync('src/style.css', 'utf8');
c += '\n#auSeg{display:flex}#auSeg button{flex:1}#acctBtn{margin-left:10px}\n';
fs.writeFileSync('src/style.css', c);
