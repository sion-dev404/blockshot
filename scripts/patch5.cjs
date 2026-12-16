const fs=require('fs');
let s=fs.readFileSync('src/main.js','utf8');
const rep=(a,b)=>{ if(!s.includes(a)) throw new Error('missing '+a.slice(0,50)); s=s.replace(a,()=>b); };
rep("function notice(t) {",`// ---- 일일 퀘스트·출석 ----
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
  if (res.mode !== 'duel') return;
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
function notice(t) {`);
rep('<div class="sec"><h4>상위 랭킹</h4><table class="lb" id="lb">',"${questHtml()}\n    <div class=\"sec\"><h4>상위 랭킹</h4><table class=\"lb\" id=\"lb\">");
rep("p.querySelectorAll('select[data-s]')","bindQuests(p);\n    p.querySelectorAll('select[data-s]')");
rep("save.coins += res.coins; save.xp += res.xp;","save.coins += res.coins; save.xp += res.xp; questProgress(res);");
fs.writeFileSync('src/main.js',s);
let c=fs.readFileSync('src/style.css','utf8');
c+="\n.qrow{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:13px;color:#334155}.qd{color:#16a34a;font-size:12px;margin-left:8px}\n";
fs.writeFileSync('src/style.css',c);
