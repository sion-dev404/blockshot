const fs = require('fs');
let s = fs.readFileSync('server/admin.js', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing ' + a.slice(0, 50)); s = s.replace(a, () => b); };
rep('<button data-t="bans">정지 목록</button>', '<button data-t="users">회원</button><button data-t="bans">정지 목록</button>');
rep(" if(tab==='audit'){", ` if(tab==='users'){const q=window.__uq||'';const d=(await api('users?q='+encodeURIComponent(q))).j;
  m.innerHTML='<div class="card"><div class="row"><input id="uq" placeholder="아이디·닉네임 검색" value="'+esc(q)+'" style="max-width:280px;margin:0"><button class="a p" id="usr">검색</button><span class="muted">전체 회원 '+d.total+'명 · 최근 접속 순</span></div></div>'
  +'<div class="card"><table><tr><th>닉네임</th><th>아이디</th><th>가입</th><th>최근 접속</th><th>상태</th><th>경기/신고</th><th>관리</th></tr>'+(d.users||[]).map(u=>'<tr><td><b>'+esc(u.name)+'</b></td><td>'+esc(u.username)+'</td><td>'+fmt(u.ts)+'</td><td>'+fmt(u.last)+'</td><td>'+(u.ban.banned?'<span class="pill r">정지'+(u.ban.until?' ~'+fmt(u.ban.until):' 영구')+'</span>':'<span class="pill">정상</span>')+'</td><td>'+u.plays+' / '+u.reports+'</td><td>'
  +(u.ban.banned?'<button class="a" data-u="unban" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">해제</button>':'<button class="a d" data-u="ban7" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">7일</button><button class="a d" data-u="ban0" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">영구</button>')
  +'<button class="a" data-u="reset" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">임시 비번</button><button class="a" data-u="rename" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">이름</button><button class="a" data-u="del" data-s="'+u.secret+'" data-n="'+esc(u.name)+'">삭제</button></td></tr>').join('')+'</table></div>';
  $('usr').onclick=()=>{window.__uq=$('uq').value.trim();load()};$('uq').onkeydown=e=>{if(e.key==='Enter')$('usr').click()};
  m.onclick=async e=>{const b=e.target.closest('button[data-u]');if(!b)return;const a=b.dataset.u,sec=b.dataset.s,nm=b.dataset.n;
   if(a==='unban'){await api('unban',{secret:sec,name:nm})}
   else if(a==='ban7'||a==='ban0'){const days=a==='ban7'?7:0;if(!confirm(nm+' 님을 '+(days?'7일':'영구')+' 정지할까요?'))return;await api('ban',{secret:sec,name:nm,days,reason:'운영 정책 위반',device:days===0})}
   else if(a==='reset'){if(!confirm(nm+' 님의 임시 비밀번호를 발급할까요? 기존 로그인은 모두 풀립니다.'))return;const r=await api('user-reset',{secret:sec});if(r.j.temp)prompt('임시 비밀번호 (이 화면에서만 보여요. 복사해서 전달하세요)',r.j.temp);return}
   else if(a==='rename'){const v=prompt('새 닉네임 (2~12자)',nm);if(!v)return;const r=await api('user-rename',{secret:sec,name:v});if(r.j.error)alert(r.j.error)}
   else if(a==='del'){if(!confirm(nm+' 님의 계정을 삭제할까요? 서버에 저장된 진행 상황이 지워지며 되돌릴 수 없어요.'))return;await api('user-delete',{secret:sec})}
   load()};
 }
 if(tab==='audit'){`);
fs.writeFileSync('server/admin.js', s);
