const fs=require('fs');
let s=fs.readFileSync('src/shared/room.js','utf8');
const a=`    this.broadcast({ t: 'st', id: p.id, x, y, z, yaw: +m.yaw, pitch: +m.pitch, w: p.curW, a: 1 }, p.id);
  }`;
if(!s.includes(a)) throw new Error('anchor');
s=s.replace(a,`    this.sendState(p, { t: 'st', id: p.id, x, y, z, yaw: +m.yaw, pitch: +m.pitch, w: p.curW, a: 1 });
  }
  // 투시 방지: 상대 위치는 내 편 누구에게도 보이지 않는 동안에는 보내지 않습니다.
  seen(viewer, p, t) {
    if (!this.world) return true;
    const pts = [p.pos.y + 0.2, p.pos.y + 0.9, p.pos.y + 1.7];
    for (const v of this.P.values()) {
      if (v.team !== viewer.team || !v.alive || v.left) continue;
      for (const py of pts) if (this.world.los(v.pos.x, v.pos.y + EYE, v.pos.z, p.pos.x, py, p.pos.z)) return true;
    }
    return false;
  }
  sendState(p, msg) {
    const t = this.now();
    p.vis = p.vis || {};
    for (const q of this.P.values()) {
      if (q.id === p.id || q.left || q.bot) continue;
      if (q.team === p.team) { this.send(q.id, msg); continue; }
      if (this.seen(q, p, t)) { p.vis[q.id] = t; this.send(q.id, msg); }
      else if (t - (p.vis[q.id] ?? -9) < 0.3) this.send(q.id, msg);
      else if (p.vis[q.id] !== -1) { p.vis[q.id] = -1; this.send(q.id, { t: 'st', id: p.id, hid: 1 }); }
    }
  }`);
fs.writeFileSync('src/shared/room.js',s);
let g=fs.readFileSync('src/game.js','utf8');
const b="case 'st': { const a = this.byId.get(m.id); if (!a || a.isPlayer || !a.alive) return; a.tgt = m;";
if(!g.includes(b)) throw new Error('anchor2');
g=g.replace(b,"case 'st': { const a = this.byId.get(m.id); if (!a || a.isPlayer || !a.alive) return; if (m.hid) { a.hidden = true; a.av.root.visible = false; return; } if (a.hidden) { a.hidden = false; a.av.root.visible = true; a.pos.x = m.x; a.pos.y = m.y; a.pos.z = m.z; } a.tgt = m;");
fs.writeFileSync('src/game.js',g);
