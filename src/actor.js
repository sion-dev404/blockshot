import * as THREE from 'three';
import { LAVA, SX, SZ } from './world.js';

export const R = 0.3, H = 1.8, EYE = 1.62, GRAV = 27, JUMP = 9.0;

export class Actor {
  constructor(o) {
    this.name = ''; this.team = 0; this.isPlayer = false; this.isBot = false; this.zombie = false;
    this.hp = 100; this.maxHp = 100; this.alive = true; this.kills = 0; this.deaths = 0; this.level = 0;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.onGround = false; this.eyeOff = 0;
    this.inv = []; this.cur = 0; this.ammo = []; this.reloadT = 0; this.cool = 0;
    this.spreadAdd = 0; this.respawnT = 0; this.deadT = 0; this.ads = false;
    this.speedMul = 1; this.ai = null; this.av = null; this.moveSpeed = 0; this.dmgMul = 1; this.scale = 1;
    this.lastHitBy = null; this.color = 0xffffff;
    Object.assign(this, o);
  }
  get weapon() { return this.inv[this.cur]; }
}

export function collides(world, x, y, z, h = H) {
  const x0 = Math.floor(x - R), x1 = Math.floor(x + R - 1e-4);
  const z0 = Math.floor(z - R), z1 = Math.floor(z + R - 1e-4);
  const y0 = Math.floor(y + 1e-4), y1 = Math.floor(y + h - 1e-4);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (world.solid(xx, yy, zz)) return true;
  return false;
}

// input: {wx,wz: 월드 이동 방향(정규화), jump, speed, fly, vy}
export function moveActor(world, a, dt, inp) {
  const p = a.pos, v = a.vel;
  const speed = inp.speed;
  const tx = (inp.wx || 0) * speed, tz = (inp.wz || 0) * speed;
  const k = Math.min(1, dt * (a.onGround ? 14 : 3.2));
  v.x += (tx - v.x) * k; v.z += (tz - v.z) * k;
  if (inp.fly) {
    v.y += ((inp.vy || 0) * speed * 0.9 - v.y) * Math.min(1, dt * 12);
  } else {
    if (inp.jump && a.onGround) { v.y = JUMP; a.onGround = false; a.justJumped = true; }
    v.y -= GRAV * dt; if (v.y < -55) v.y = -55;
  }
  const maxMove = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt;
  const n = Math.max(1, Math.ceil(maxMove / 0.35));
  const h = dt / n;
  let hitWall = false;
  for (let i = 0; i < n; i++) {
    let nx = p.x + v.x * h;
    if (!collides(world, nx, p.y, p.z)) p.x = nx;
    else {
      const up = Math.floor(p.y + 1e-3) + 1;
      if (a.onGround && !inp.fly && !collides(world, nx, up, p.z)) { a.eyeOff -= up - p.y; p.x = nx; p.y = up; }
      else { v.x = 0; hitWall = true; }
    }
    let nz = p.z + v.z * h;
    if (!collides(world, p.x, p.y, nz)) p.z = nz;
    else {
      const up = Math.floor(p.y + 1e-3) + 1;
      if (a.onGround && !inp.fly && !collides(world, p.x, up, nz)) { a.eyeOff -= up - p.y; p.z = nz; p.y = up; }
      else { v.z = 0; hitWall = true; }
    }
    const ny = p.y + v.y * h;
    if (collides(world, p.x, ny, p.z)) {
      if (v.y < 0) { p.y = Math.floor(ny) + 1; a.onGround = true; a.fallSpeed = -v.y; }
      else p.y = Math.floor(ny + H) - H - 0.001;
      v.y = 0;
    } else { p.y = ny; if (v.y !== 0) a.onGround = false; }
  }
  if (!inp.fly && v.y === 0 && !collides(world, p.x, p.y - 0.06, p.z)) a.onGround = false;
  p.x = Math.min(SX - R - 0.01, Math.max(R + 0.01, p.x)); p.z = Math.min(SZ - R - 0.01, Math.max(R + 0.01, p.z));
  a.eyeOff *= Math.max(0, 1 - dt * 12);
  a.hitWall = hitWall;
  a.moveSpeed = Math.hypot(v.x, v.z);
  // 용암
  a.onLava = world.get(Math.floor(p.x), Math.floor(p.y - 0.1), Math.floor(p.z)) === LAVA;
}

// 광선-상자 교차 (slab)
export function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return -1; }
    else {
      let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
// 배우 명중 판정: {t, head}
export function rayActor(a, ox, oy, oz, dx, dy, dz) {
  const s = a.scale, p = a.pos, hw = 0.32 * s;
  const tb = rayBox(ox, oy, oz, dx, dy, dz, p.x - hw, p.y, p.z - hw, p.x + hw, p.y + 1.35 * s, p.z + hw);
  const th = rayBox(ox, oy, oz, dx, dy, dz, p.x - 0.27 * s, p.y + 1.35 * s, p.z - 0.27 * s, p.x + 0.27 * s, p.y + 1.88 * s, p.z + 0.27 * s);
  if (tb < 0 && th < 0) return null;
  if (th >= 0 && (tb < 0 || th <= tb + 0.001)) return { t: th, head: true };
  return { t: tb, head: false };
}
