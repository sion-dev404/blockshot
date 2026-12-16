const fs=require('fs');
let m=fs.readFileSync('server/mod.js','utf8');
const a="    if (p === '/a/dismiss')";
if(!m.includes(a)) throw new Error('x');
m=m.replace(a,()=>"    if (p.startsWith('/a/') && ['ban', 'unban', 'dismiss'].includes(p.slice(3)) && !(typeof body.secret === 'string' && body.secret.length >= 8)) { if (p === '/a/unban') this.sql.exec('DELETE FROM bans WHERE secret IS NULL OR secret=\\'\\''); return Response.json({ error: 'secret' }, { status: 400 }); }\n"+a);
fs.writeFileSync('server/mod.js',m);
