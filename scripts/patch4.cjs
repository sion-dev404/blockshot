const fs=require('fs');
let s=fs.readFileSync('server/admin.js','utf8');
const a='</script></body></html>`;';
if(!s.includes(a)) throw new Error('x');
s=s.replace(a,`
let lastN=-1;
async function poll(){if(!tok)return;try{const d=(await api('reports')).j;const n=(d.reports||[]).filter(t=>!t.ban||!t.ban.banned).length;
 document.title=(n?'('+n+') ':'')+'운영 · 블록샷';
 if(lastN>=0&&n>lastN&&window.Notification&&Notification.permission==='granted'){new Notification('새 신고가 들어왔습니다',{body:'처리 대기 '+n+'건'});}
 lastN=n;}catch(e){}}
setInterval(poll,45000);poll();
if(window.Notification&&Notification.permission==='default'){document.addEventListener('click',()=>{if(Notification.permission==='default')Notification.requestPermission()},{once:true});}
${a}`);
fs.writeFileSync('server/admin.js',s);
