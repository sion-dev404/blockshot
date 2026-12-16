// 렌더링 없이 쓸 수 있는 순수 블록 월드 (서버 검증과 클라이언트가 공유)
export const SX = 64, SY = 32, SZ = 64;
export const LAVA = 20;
export const PALETTE = {
  1: 0x6bbf59, 2: 0x8a6a4a, 3: 0x9aa0a8, 4: 0xc0583f, 5: 0xc89b5e, 6: 0xe8d9a0, 7: 0xf2f2f2, 8: 0x3b3f4a,
  9: 0x4a8fe0, 10: 0xe05252, 11: 0xf2c744, 12: 0x3fa65a, 13: 0x8c5ad6, 14: 0xf08a3c, 15: 0x4fd0d0, 16: 0xf08ab8,
  17: 0x5a3d26, 18: 0x2f7d3a, 19: 0x6b7280, 20: 0xff5a1f,
};
export const BUILD_COLORS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class VoxelWorld {
  constructor() {
    this.data = new Uint8Array(SX * SY * SZ);
    this.meta = { spawns: [[], []], checkpoints: [], finish: null, name: '' };
  }
  idx(x, y, z) { return (y * SZ + z) * SX + x; }
  inb(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ; }
  get(x, y, z) { return this.inb(x, y, z) ? this.data[(y * SZ + z) * SX + x] : 0; }
  solid(x, y, z) {
    if (x < 0 || z < 0 || x >= SX || z >= SZ) return true;
    if (y < 0 || y >= SY) return false;
    return this.data[(y * SZ + z) * SX + x] !== 0;
  }
  set(x, y, z, id) { if (this.inb(x, y, z)) this.data[(y * SZ + z) * SX + x] = id; }
  fill(x1, y1, z1, x2, y2, z2, id) {
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
      for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++)
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) this.set(x, y, z, id);
  }
  hollow(x1, y1, z1, x2, y2, z2, id) {
    this.fill(x1, y1, z1, x2, y2, z2, id);
    this.fill(x1 + 1, y1 + 1, z1 + 1, x2 - 1, y2 - 1, z2 - 1, 0);
  }
  groundY(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    for (let y = SY - 1; y >= 0; y--) if (this.solid(x, y, z)) return y + 1;
    return 0;
  }
  standY(x, z, fromY = SY - 1) {
    x = Math.floor(x); z = Math.floor(z);
    for (let y = Math.min(fromY, SY - 3); y >= 0; y--) {
      if (this.solid(x, y, z) && !this.solid(x, y + 1, z) && !this.solid(x, y + 2, z)) return y + 1;
    }
    return 0;
  }
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? x + 1 - ox : ox - x)) * tdx : Infinity;
    let tmy = dy !== 0 ? ((dy > 0 ? y + 1 - oy : oy - y)) * tdy : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? z + 1 - oz : oz - z)) * tdz : Infinity;
    let t = 0, nx = 0, ny = 0, nz = 0;
    if (this.solid(x, y, z)) return { dist: 0, x, y, z, nx: 0, ny: 0, nz: 0, id: this.get(x, y, z) };
    for (let i = 0; i < 400; i++) {
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
      if (t > maxDist) return null;
      if (y < -2 || y > SY + 2) { if ((y < 0 && dy < 0) || (y >= SY && dy > 0)) return null; }
      if (this.solid(x, y, z)) return { dist: t, x, y, z, nx, ny, nz, id: this.get(x, y, z) };
    }
    return null;
  }
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    const r = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d);
    return !r || r.dist >= d - 0.05;
  }
  encode() {
    const out = []; let prev = this.data[0], n = 0;
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] === prev && n < 65535) n++;
      else { out.push(prev, n); prev = this.data[i]; n = 1; }
    }
    out.push(prev, n);
    const bytes = new Uint8Array(out.length / 2 * 3);
    for (let i = 0, j = 0; i < out.length; i += 2) { bytes[j++] = out[i]; bytes[j++] = out[i + 1] >> 8; bytes[j++] = out[i + 1] & 255; }
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return 'BS1:' + btoa(s);
  }
  decode(str) {
    if (!str || !str.startsWith('BS1:')) throw new Error('코드가 올바르지 않습니다');
    const bin = atob(str.slice(4));
    this.data.fill(0);
    let p = 0;
    for (let i = 0; i + 2 < bin.length; i += 3) {
      const id = bin.charCodeAt(i), n = (bin.charCodeAt(i + 1) << 8) | bin.charCodeAt(i + 2);
      if (p + n > this.data.length) throw new Error('코드가 올바르지 않습니다');
      this.data.fill(id, p, p + n); p += n;
    }
    if (p !== this.data.length) throw new Error('코드가 올바르지 않습니다');
  }
}

export function baseGround(w, top = 3) {
  w.fill(0, 0, 0, SX - 1, 1, SZ - 1, 3);
  w.fill(0, 2, 0, SX - 1, top - 1, SZ - 1, 2);
  w.fill(0, top, 0, SX - 1, top, SZ - 1, 1);
  const r = rng(7);
  for (let i = 0; i < 260; i++) w.set((r() * SX) | 0, top, (r() * SZ) | 0, 12);
}

// 듀얼 코트: 서버와 클라이언트가 똑같은 맵을 만듭니다.
export function buildDuel(w) {
  w.meta.name = '듀얼 코트';
  baseGround(w);
  const m = (x1, y1, z1, x2, y2, z2, id) => { w.fill(x1, y1, z1, x2, y2, z2, id); w.fill(63 - x1, y1, z1, 63 - x2, y2, z2, id); };
  w.fill(12, 4, 12, 51, 11, 12, 19); w.fill(12, 4, 51, 51, 11, 51, 19); w.fill(12, 4, 12, 12, 11, 51, 19); w.fill(51, 4, 12, 51, 11, 51, 19);
  for (let x = 13; x < 51; x++) for (let z = 13; z < 51; z++) w.set(x, 3, z, (x + z) % 2 ? 7 : 6);
  m(14, 3, 24, 20, 3, 39, 9);
  m(23, 4, 19, 24, 6, 23, 3); m(23, 4, 40, 24, 6, 44, 3);
  m(27, 4, 26, 28, 5, 27, 5); m(27, 4, 36, 28, 5, 37, 5);
  m(17, 4, 15, 20, 5, 16, 4); m(17, 4, 47, 20, 5, 48, 4);
  m(33, 4, 15, 38, 5, 18, 17); m(33, 4, 45, 38, 5, 48, 17);
  w.fill(29, 4, 28, 34, 4, 35, 8); w.fill(30, 5, 30, 33, 6, 33, 3);
  w.meta.spawns = [[15, 26, 19, 38], [44, 26, 48, 38]];
  return w;
}
