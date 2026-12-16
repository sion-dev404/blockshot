import { moveActor, EYE } from './actor.js';
import { SX, SZ } from './world.js';

const IDEAL = { pistol: 14, smg: 12, rifle: 22, shotgun: 7, sniper: 38, lmg: 24, knife: 1 };

export function newAI(kind = 'soldier') {
  return { kind, think: Math.random() * 0.3, react: 0, avoid: 0, avoidDir: 1, strafeT: 0, strafeDir: 1, burstT: 0, burstN: 0, target: null, vis: false, last: null, goal: null, stuckT: 0, lx: 0, lz: 0, atk: 0, snd: 2 + Math.random() * 6, aimErrX: 0, aimErrY: 0 };
}

function retarget(m, b) {
  const ai = b.ai; let best = null, bs = 1e9, bvis = false;
  const ex = b.pos.x, ey = b.pos.y + EYE, ez = b.pos.z;
  for (const e of m.actors) {
    if (!e.alive || e === b || e.team === b.team || e.hidden) continue;
    const dx = e.pos.x - ex, dz = e.pos.z - ez, d = Math.hypot(dx, dz);
    let vis = false;
    if (d < (ai.kind === 'zombie' ? 90 : 75)) vis = m.world.los(ex, ey, ez, e.pos.x, e.pos.y + 1.2 * e.scale, e.pos.z);
    const sc = (vis ? 0 : 500) + d;
    if (sc < bs) { bs = sc; best = e; bvis = vis; }
  }
  if (best !== ai.target) { ai.target = best; ai.react = m.diff.react * (0.6 + Math.random() * 0.8); ai.aimErrX = (Math.random() - 0.5); ai.aimErrY = (Math.random() - 0.5); }
  ai.vis = bvis;
  if (best && bvis) ai.last = { x: best.pos.x, z: best.pos.z };
}

const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export function thinkBot(m, b, dt) {
  const ai = b.ai, w = b.weapon, world = m.world, D = m.diff;
  ai.think -= dt; ai.react = Math.max(0, ai.react - dt); ai.avoid = Math.max(0, ai.avoid - dt);
  ai.strafeT -= dt; ai.burstT -= dt; ai.atk -= dt; ai.snd -= dt;
  if (ai.think <= 0) { ai.think = 0.16 + Math.random() * 0.12; retarget(m, b); }
  let t = ai.target;
  if (t && !t.alive) { ai.target = t = null; ai.vis = false; }
  let dx = 0, dz = 0, speed = 4.8 * b.speedMul, jump = false, dist = 99;
  const zomb = ai.kind === 'zombie';
  let goal = null;

  if (t) {
    dx = t.pos.x - b.pos.x; dz = t.pos.z - b.pos.z; dist = Math.hypot(dx, dz) || 0.001;
    const ndx = dx / dist, ndz = dz / dist;
    if (zomb) { goal = [ndx, ndz]; }
    else if (ai.vis) {
      const ideal = IDEAL[w?.id] ?? 15;
      if (ai.strafeT <= 0) { ai.strafeT = 0.8 + Math.random() * 1.8; ai.strafeDir = Math.random() < 0.5 ? -1 : 1; }
      let fwd = 0;
      if (dist > ideal + 4) fwd = 1; else if (dist < ideal - 5) fwd = -0.8;
      if (w?.id === 'knife') fwd = 1;
      const sx = -ndz * ai.strafeDir, sz = ndx * ai.strafeDir;
      const sf = w?.id === 'knife' ? 0.2 : 0.75;
      goal = [ndx * fwd + sx * sf, ndz * fwd + sz * sf];
      if (b.ai.react > 0) speed *= 0.6;
    } else if (ai.last) {
      const ldx = ai.last.x - b.pos.x, ldz = ai.last.z - b.pos.z, ld = Math.hypot(ldx, ldz);
      if (ld < 2) ai.last = null; else goal = [ldx / ld, ldz / ld];
    }
    if (!goal && !zomb) { goal = [ndx, ndz]; speed *= 0.9; } // 위치를 대충 알고 접근
  } else {
    if (!ai.goal || Math.hypot(ai.goal[0] - b.pos.x, ai.goal[1] - b.pos.z) < 2) ai.goal = [4 + Math.random() * (SX - 8), 4 + Math.random() * (SZ - 8)];
    const gx = ai.goal[0] - b.pos.x, gz = ai.goal[1] - b.pos.z, gd = Math.hypot(gx, gz) || 1;
    goal = [gx / gd, gz / gd]; speed *= 0.7;
  }

  // 조준
  if (t) {
    const ty = t.pos.y + (zomb ? 1.0 : 1.1) * t.scale + (ai.aimErrY * 0.3);
    const ex = b.pos.x, ey = b.pos.y + EYE, ez = b.pos.z;
    const tdx = t.pos.x - ex + ai.aimErrX * 0.4, tdz = t.pos.z - ez;
    const hd = Math.hypot(tdx, tdz) || 0.001;
    const wy = Math.atan2(-tdx, -tdz), wp = Math.atan2(ty - ey, hd);
    const turn = D.turn * dt;
    const dy = wrap(wy - b.yaw); b.yaw += Math.max(-turn, Math.min(turn, dy));
    const dp = wp - b.pitch; b.pitch += Math.max(-turn * 0.8, Math.min(turn * 0.8, dp));
    b.aimErr = Math.abs(dy) + Math.abs(dp);
  } else if (goal) {
    const wy = Math.atan2(-goal[0], -goal[1]); b.yaw += wrap(wy - b.yaw) * Math.min(1, dt * 6); b.pitch *= 0.9;
    b.aimErr = 1;
  }

  // 장애물 회피 / 끼임 해소
  if (goal) {
    let gx = goal[0], gz = goal[1];
    const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
    if (ai.avoid > 0) { const c = Math.cos(1.25 * ai.avoidDir), s = Math.sin(1.25 * ai.avoidDir); const nx = gx * c - gz * s, nz = gx * s + gz * c; gx = nx; gz = nz; }
    const fx = b.pos.x + gx * 0.75, fz = b.pos.z + gz * 0.75;
    const low = world.solid(Math.floor(fx), Math.floor(b.pos.y + 0.3), Math.floor(fz));
    const mid = world.solid(Math.floor(fx), Math.floor(b.pos.y + 1.3), Math.floor(fz));
    if (low && mid && ai.avoid <= 0) { ai.avoid = 0.6 + Math.random() * 0.6; ai.avoidDir = Math.random() < 0.5 ? -1 : 1; }
    // 한 칸 높이는 물리가 자동으로 올라가고, 두 칸 높이이면 점프를 시도
    if (low && b.onGround && b.hitWall) jump = true;
    // 낭떠러지 회피 (장애물 코스 제외 모드에서만 사용)
    ai.lx += 0;
    dx = gx; dz = gz;
    ai.stuckT += dt;
    if (ai.stuckT > 0.7) {
      const moved = Math.hypot(b.pos.x - ai.lx, b.pos.z - ai.lz);
      if (moved < 0.35 && speed > 0) { ai.avoid = 1.0; ai.avoidDir = Math.random() < 0.5 ? -1 : 1; jump = true; if (!t) ai.goal = null; }
      ai.stuckT = 0; ai.lx = b.pos.x; ai.lz = b.pos.z;
    }
  } else { dx = 0; dz = 0; speed = 0; }

  moveActor(world, b, dt, { wx: dx, wz: dz, speed: goal ? speed : 0, jump });

  // 공격
  if (t && b.alive) {
    if (zomb) {
      if (dist < 1.45 && Math.abs(t.pos.y - b.pos.y) < 2 && ai.atk <= 0) { ai.atk = 0.9; m.zombieHit(b, t); }
      if (ai.snd <= 0) { ai.snd = 3 + Math.random() * 5; m.soundAt('zombie', b.pos); }
    } else if (w) {
      if (w.type === 'melee') { if (dist < 2.3 && ai.vis && ai.react <= 0) m.fire(b); }
      else {
        if (b.ammo[b.cur] <= 0 && b.reloadT <= 0) m.reload(b);
        if (ai.vis && ai.react <= 0 && b.reloadT <= 0 && b.aimErr < 0.1 + 0.6 / Math.max(5, dist) && dist < w.range) {
          let can = true;
          if (w.auto) { if (ai.burstT > 0) can = false; else if (ai.burstN <= 0) { ai.burstN = 3 + Math.floor(Math.random() * 7); } }
          if (can && b.cool <= 0) {
            b.spreadAdd = D.err * (1 + dist / 28) * (b.ai.react > 0 ? 2 : 1);
            if (m.fire(b) && w.auto) { ai.burstN--; if (ai.burstN <= 0) ai.burstT = 0.25 + Math.random() * 0.6 / D.rate; }
            else if (!w.auto) b.cool += 0.15 + Math.random() * 0.5 / D.rate + (w.id === 'sniper' ? 0.8 : 0);
            b.spreadAdd = 0;
          }
        }
      }
    }
  }
}
