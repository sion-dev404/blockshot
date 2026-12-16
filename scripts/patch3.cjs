const fs=require('fs');
let s=fs.readFileSync('server/index.js','utf8');
const rep=(a,b)=>{ if(!s.includes(a)) throw new Error('missing '+a.slice(0,40)); s=s.replace(a,b); };
rep("constructor(state, env) { this.q = { 1: [], 2: [] }; }","constructor(state, env) { this.env = env; this.q = { 1: [], 2: [] }; this.iv = null; }");
rep("const [c, s] = Object.values(new WebSocketPair()); s.accept(); entry.ws = s;",
`entry.r = 1000; entry.t = Date.now();
    try { const lr = await this.env.LADDER.get(this.env.LADDER.idFromName('main')).fetch('https://l/me?id=' + entry.id + '&name=' + encodeURIComponent(entry.name)).then((x) => x.json()); if (lr && Number.isFinite(lr.rating)) entry.r = lr.rating; } catch (x) { }
    const [c, s] = Object.values(new WebSocketPair()); s.accept(); entry.ws = s;`);
const i=s.indexOf('  tryMatch(size) {'); const j=s.indexOf('// ---------- 방 ----------');
const nw=`  tryMatch(size) {
    const need = size * 2, now = Date.now();
    this.q[size] = this.q[size].filter((e) => e.ws.readyState === 1);
    // 비슷한 실력끼리: 허용 격차는 100에서 시작해 1초에 25씩 넓어지고, 25초 뒤에는 제한이 없습니다.
    const gap = (e) => ((now - e.t) / 1000 >= 25 ? 1e9 : 100 + 25 * ((now - e.t) / 1000));
    for (;;) {
      const sorted = [...this.q[size]].sort((a, b) => a.r - b.r);
      let found = null;
      for (let k = 0; k + need <= sorted.length && !found; k++) {
        const g = sorted.slice(k, k + need), spread = g[need - 1].r - g[0].r;
        if (spread <= Math.max(...g.map(gap))) found = g;
      }
      if (!found) break;
      this.q[size] = this.q[size].filter((e) => !found.includes(e));
      const room = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
      for (const e of found) { try { e.ws.send(JSON.stringify({ t: 'match', room, size })); e.ws.close(1000, 'matched'); } catch (x) { } }
    }
    const waiting = this.q[1].length + this.q[2].length;
    if (waiting && !this.iv) this.iv = setInterval(() => { this.tryMatch(1); this.tryMatch(2); }, 2000);
    else if (!waiting && this.iv) { clearInterval(this.iv); this.iv = null; }
  }
}

`;
s=s.slice(0,i)+nw+s.slice(j);
fs.writeFileSync('server/index.js',s);
