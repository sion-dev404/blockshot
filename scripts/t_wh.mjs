import { RoomCore } from '../src/shared/room.js';
import { VoxelWorld, buildDuel } from '../src/voxel.js';
const w = new VoxelWorld(); buildDuel(w);
w.standY ||= (x,z,y)=>{ for(let yy=y;yy>=0;yy--) if(w.solid(Math.floor(x),yy,Math.floor(z))) return yy+1; return 1; };
let T=0; const log=[];
const c = new RoomCore({ size:1, send:(id,m)=>log.push([id,m]), now:()=>T, world:w });
c.addPlayer('A','A',{}, null); c.addPlayer('B','B',{}, null);
for(let i=0;i<200;i++){T+=0.05;c.tick(0.05);}
console.log('phase',c.phase);
const A=c.P.get('A'), B=c.P.get('B');
// 모두 같은 z에서 중앙 벽 뒤/앞
const mv=(p,x,z)=>{T+=0.1; c.handle(p.id,{t:'st',x,y:p.pos.y,z,yaw:0,pitch:0,w:'smg'});};
for(let i=0;i<10;i++){ mv(A,17+i*0.5,32); mv(B,47-i*0.5,32); }
const sts=(to)=>log.filter(l=>l[0]===to&&l[1].t==='st');
console.log('A got', sts('A').length, 'hid', sts('A').filter(l=>l[1].hid).length, 'B got', sts('B').length);
