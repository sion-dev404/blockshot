import * as THREE from 'three';

export const SX = 64, SY = 32, SZ = 64;
export const LAVA = 20;
// id → 색
export const PALETTE = {
  1: 0x6bbf59, 2: 0x8a6a4a, 3: 0x9aa0a8, 4: 0xc0583f, 5: 0xc89b5e, 6: 0xe8d9a0, 7: 0xf2f2f2, 8: 0x3b3f4a,
  9: 0x4a8fe0, 10: 0xe05252, 11: 0xf2c744, 12: 0x3fa65a, 13: 0x8c5ad6, 14: 0xf08a3c, 15: 0x4fd0d0, 16: 0xf08ab8,
  17: 0x5a3d26, 18: 0x2f7d3a, 19: 0x6b7280, 20: 0xff5a1f,
};
export const BUILD_COLORS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const SHADE = [0.86, 0.86, 1.0, 0.55, 0.78, 0.78]; // +x -x +y -y +z -z
const AO = [0.52, 0.7, 0.86, 1.0];
const CH = 16;

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class World {
  constructor() {
    this.data = new Uint8Array(SX * SY * SZ);
    this.meta = { spawns: [[], []], checkpoints: [], finish: null, name: '' };
    this.chunks = [];
    this.dirty = new Set();
    this.group = new THREE.Group();
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  }
  idx(x, y, z) { return (y * SZ + z) * SX + x; }
  inb(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ; }
  get(x, y, z) { return this.inb(x, y, z) ? this.data[(y * SZ + z) * SX + x] : 0; }
  // 충돌용: 가로 바깥은 벽, 아래·위는 빈 공간
  solid(x, y, z) {
    if (x < 0 || z < 0 || x >= SX || z >= SZ) return true;
    if (y < 0 || y >= SY) return false;
    return this.data[(y * SZ + z) * SX + x] !== 0;
  }
  set(x, y, z, id) {
    if (!this.inb(x, y, z)) return;
    this.data[(y * SZ + z) * SX + x] = id;
    const cx = x >> 4, cz = z >> 4;
    this.dirty.add(cx + cz * (SX / CH));
    if ((x & 15) === 0 && cx > 0) this.dirty.add(cx - 1 + cz * (SX / CH));
    if ((x & 15) === 15 && cx < SX / CH - 1) this.dirty.add(cx + 1 + cz * (SX / CH));
    if ((z & 15) === 0 && cz > 0) this.dirty.add(cx + (cz - 1) * (SX / CH));
    if ((z & 15) === 15 && cz < SZ / CH - 1) this.dirty.add(cx + (cz + 1) * (SX / CH));
  }
  fill(x1, y1, z1, x2, y2, z2, id) {
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
      for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++)
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) this.set(x, y, z, id);
  }
  hollow(x1, y1, z1, x2, y2, z2, id) {
    this.fill(x1, y1, z1, x2, y2, z2, id);
    this.fill(x1 + 1, y1 + 1, z1 + 1, x2 - 1, y2 - 1, z2 - 1, 0);
  }
  // 위에서 내려다본 가장 높은 블록의 윗면 y(블록 위 서는 높이)
  groundY(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    for (let y = SY - 1; y >= 0; y--) if (this.solid(x, y, z)) return y + 1;
    return 0;
  }
  // 머리 위가 비어 있는 서있기 좋은 높이 (지붕 아래도 허용: 위에서부터 찾지 않고 가장 가까운 바닥)
  standY(x, z, fromY = SY - 1) {
    x = Math.floor(x); z = Math.floor(z);
    for (let y = Math.min(fromY, SY - 3); y >= 0; y--) {
      if (this.solid(x, y, z) && !this.solid(x, y + 1, z) && !this.solid(x, y + 2, z)) return y + 1;
    }
    return 0;
  }

  // ---------- 메싱 ----------
  buildAll(scene) {
    const n = (SX / CH) * (SZ / CH);
    for (let i = 0; i < n; i++) this.dirty.add(i);
    scene.add(this.group);
    this.flush();
  }
  flush() {
    for (const ci of this.dirty) this.buildChunk(ci);
    this.dirty.clear();
  }
  buildChunk(ci) {
    const cw = SX / CH;
    const cx = ci % cw, cz = (ci / cw) | 0;
    const pos = [], col = [], ind = [];
    const x0 = cx * CH, z0 = cz * CH;
    const c = new THREE.Color();
    const cell = [0, 0, 0];
    for (let y = 0; y < SY; y++) for (let z = z0; z < z0 + CH; z++) for (let x = x0; x < x0 + CH; x++) {
      const id = this.data[(y * SZ + z) * SX + x];
      if (!id) continue;
      c.setHex(PALETTE[id] || 0xff00ff);
      const nz = 0.93 + hash3(x, y, z) * 0.07;
      cell[0] = x; cell[1] = y; cell[2] = z;
      for (let f = 0; f < 6; f++) {
        const ax = f >> 1, s = (f & 1) ? -1 : 1;
        const nb = [x, y, z]; nb[ax] += s;
        if (!this.inb(nb[0], nb[1], nb[2])) { if (!(ax === 1 && s > 0)) continue; }
        else if (this.data[(nb[1] * SZ + nb[2]) * SX + nb[0]]) continue;
        const u = (ax + 1) % 3, v = (ax + 2) % 3;
        const base = pos.length / 3;
        const aos = [];
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
        for (const [a, b] of corners) {
          const p = [x, y, z];
          p[ax] += s > 0 ? 1 : 0; p[u] += a; p[v] += b;
          pos.push(p[0], p[1], p[2]);
          const du = a ? 1 : -1, dv = b ? 1 : -1;
          const q = [x, y, z]; q[ax] += s;
          const s1 = [...q]; s1[u] += du;
          const s2 = [...q]; s2[v] += dv;
          const cr = [...q]; cr[u] += du; cr[v] += dv;
          const o1 = this.solid2(s1), o2 = this.solid2(s2), oc = this.solid2(cr);
          const ao = (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
          aos.push(ao);
          const k = SHADE[f] * AO[ao] * nz;
          col.push(c.r * k, c.g * k, c.b * k);
        }
        const flip = aos[0] + aos[2] < aos[1] + aos[3];
        const tri = flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
        if (s > 0) for (const t of tri) ind.push(base + t);
        else for (let i = 0; i < 6; i += 3) ind.push(base + tri[i], base + tri[i + 2], base + tri[i + 1]);
      }
    }
    let m = this.chunks[ci];
    if (!m) { m = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); m.frustumCulled = true; this.chunks[ci] = m; this.group.add(m); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(ind);
    g.computeBoundingSphere();
    m.geometry.dispose();
    m.geometry = g;
  }
  solid2(p) { return this.inb(p[0], p[1], p[2]) && this.data[(p[1] * SZ + p[2]) * SX + p[0]] !== 0 ? 1 : 0; }

  // ---------- 광선 (DDA) ----------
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
  // 두 점 사이 시야가 트여 있는가
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    const r = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d);
    return !r || r.dist >= d - 0.05;
  }

  // ---------- 저장/불러오기 ----------
  encode() {
    const out = []; let prev = this.data[0], n = 0;
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] === prev && n < 65535) n++;
      else { out.push(prev, n); prev = this.data[i]; n = 1; }
    }
    out.push(prev, n);
    // 바이트열(id 1바이트 + 길이 2바이트)로 만든 뒤 base64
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

  // 위에서 본 지도(썸네일)
  topView(canvas) {
    const ctx = canvas.getContext('2d');
    canvas.width = SX; canvas.height = SZ;
    const img = ctx.createImageData(SX, SZ);
    const c = new THREE.Color();
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
      let y = SY - 1, id = 0;
      for (; y >= 0; y--) { id = this.data[(y * SZ + z) * SX + x]; if (id) break; }
      const k = 0.55 + 0.45 * (Math.max(0, y) / 14 > 1 ? 1 : Math.max(0, y) / 14 + 0.3);
      c.setHex(id ? PALETTE[id] : 0xb8d8f0);
      const i = (z * SX + x) * 4;
      img.data[i] = Math.min(255, c.r * 255 * Math.min(1.1, k)); img.data[i + 1] = Math.min(255, c.g * 255 * Math.min(1.1, k)); img.data[i + 2] = Math.min(255, c.b * 255 * Math.min(1.1, k)); img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  dispose() {
    for (const m of this.chunks) if (m) m.geometry.dispose();
    this.mat.dispose();
  }
}

// ======================= 맵 생성 =======================
function baseGround(w, top = 3) {
  w.fill(0, 0, 0, SX - 1, 1, SZ - 1, 3);
  w.fill(0, 2, 0, SX - 1, top - 1, SZ - 1, 2);
  w.fill(0, top, 0, SX - 1, top, SZ - 1, 1);
  // 잔디 무늬
  const r = rng(7);
  for (let i = 0; i < 260; i++) w.set((r() * SX) | 0, top, (r() * SZ) | 0, 12);
}
function outerWall(w, h, id = 19) {
  w.fill(0, 4, 0, SX - 1, 3 + h, 0, id); w.fill(0, 4, SZ - 1, SX - 1, 3 + h, SZ - 1, id);
  w.fill(0, 4, 0, 0, 3 + h, SZ - 1, id); w.fill(SX - 1, 4, 0, SX - 1, 3 + h, SZ - 1, id);
  for (let i = 0; i < SX; i += 2) { w.set(i, 4 + h, 0, 7); w.set(i, 4 + h, SZ - 1, 7); w.set(0, 4 + h, i, 7); w.set(SX - 1, 4 + h, i, 7); }
}

export function mapArena() {
  const w = new World(); w.meta.name = '크로스 아레나';
  baseGround(w); outerWall(w, 8);
  const r = rng(2024);
  const mirror = (fn) => { fn(false); fn(true); };
  // 스폰 구역 바닥
  w.fill(2, 3, 20, 11, 3, 43, 9); w.fill(SX - 12, 3, 20, SX - 3, 3, 43, 10);
  for (let z = 20; z <= 43; z++) for (let x = 2; x <= 11; x++) if ((x + z) % 2) { w.set(x, 3, z, 7); w.set(SX - 1 - x, 3, z, 7); }
  // 스폰 앞 낮은 벽
  w.fill(12, 4, 22, 12, 5, 28, 19); w.fill(12, 4, 35, 12, 5, 41, 19);
  w.fill(SX - 13, 4, 22, SX - 13, 5, 28, 19); w.fill(SX - 13, 4, 35, SX - 13, 5, 41, 19);
  // 중앙 타워(계단 포함)
  w.fill(26, 4, 26, 37, 4, 37, 8);
  w.hollow(27, 4, 27, 36, 11, 36, 3);
  w.fill(27, 11, 27, 36, 11, 36, 3);
  w.fill(29, 4, 27, 34, 8, 27, 0); // 남북 문
  w.fill(29, 4, 36, 34, 8, 36, 0);
  w.fill(27, 4, 29, 27, 8, 34, 0); w.fill(36, 4, 29, 36, 8, 34, 0);
  // 지붕 위 난간과 계단(남/북)
  for (let i = 0; i < 6; i++) { w.fill(29, 5 + i, 22 + i, 34, 5 + i, 22 + i, 5); }
  w.fill(29, 5, 22, 34, 5, 25, 5);
  for (let i = 0; i < 6; i++) { w.fill(29, 5 + i, 41 - i, 34, 5 + i, 41 - i, 5); }
  w.fill(27, 12, 27, 36, 12, 27, 7); w.fill(27, 12, 36, 36, 12, 36, 7);
  w.fill(27, 12, 27, 27, 12, 36, 7); w.fill(36, 12, 27, 36, 12, 36, 7);
  w.fill(29, 12, 27, 34, 12, 27, 0); w.fill(29, 12, 36, 34, 12, 36, 0);
  // 양쪽 건물(대칭)
  mirror((m) => {
    const X = (x) => m ? SX - 1 - x : x;
    const box = (x1, y1, z1, x2, y2, z2, id) => w.fill(X(x1), y1, z1, X(x2), y2, z2, id);
    // 건물
    box(15, 4, 8, 24, 4, 17, 8);
    w.hollow(X(15), 4, 8, X(24), 9, 17, 4);
    w.fill(X(24), 5, 11, X(24), 7, 14, 0); // 중앙 쪽 문
    w.fill(X(15), 5, 11, X(15), 7, 14, 0);
    w.fill(X(18), 6, 8, X(21), 7, 8, 0); w.fill(X(18), 6, 17, X(21), 7, 17, 0);
    w.fill(X(15), 10, 8, X(24), 10, 17, 3);
    w.fill(X(16), 5, 9, X(16), 5, 16, 5); // 내부 상자
    // 반대쪽 건물
    w.hollow(X(15), 4, 46, X(24), 9, 55, 4);
    w.fill(X(24), 5, 49, X(24), 7, 52, 0); w.fill(X(15), 5, 49, X(15), 7, 52, 0);
    w.fill(X(18), 6, 46, X(21), 7, 46, 0); w.fill(X(18), 6, 55, X(21), 7, 55, 0);
    w.fill(X(15), 10, 46, X(24), 10, 55, 3);
    // 엄폐물 상자들
    for (let i = 0; i < 9; i++) {
      const cx = 14 + ((r() * 14) | 0), cz = 4 + ((r() * 56) | 0);
      const sx = 1 + ((r() * 3) | 0), sz = 1 + ((r() * 3) | 0), h = 1 + ((r() * 2) | 0);
      if (cz > 7 && cz < 18 && cx > 14) continue; if (cz > 45 && cz < 56 && cx > 14) continue;
      box(cx, 4, cz, cx + sx, 3 + h, cz + sz, [5, 4, 17, 13][(r() * 4) | 0]);
    }
    // 긴 벽 엄폐
    box(30, 4, 14, 30, 6, 21, 3); box(30, 4, 42, 30, 6, 49, 3);
    box(20, 4, 28, 22, 5, 28, 5); box(20, 4, 35, 22, 5, 35, 5);
  });
  w.meta.spawns = [[3, 20, 11, 43], [SX - 12, 20, SX - 4, 43]];
  return w;
}

export function mapZombie() {
  const w = new World(); w.meta.name = '폐허 마을';
  baseGround(w);
  const r = rng(99);
  // 길
  w.fill(28, 3, 0, 35, 3, SZ - 1, 6); w.fill(0, 3, 28, SX - 1, 3, 35, 6);
  w.fill(26, 3, 26, 37, 3, 37, 3);
  // 광장 우물
  w.hollow(30, 4, 30, 33, 5, 33, 3); w.fill(31, 4, 31, 32, 4, 32, 9);
  // 집들
  const houses = [[6, 6], [18, 8], [42, 6], [52, 10], [8, 40], [20, 46], [42, 42], [52, 48], [8, 54], [44, 56]];
  for (const [hx, hz] of houses) {
    const wd = 7 + ((r() * 3) | 0), dp = 7 + ((r() * 3) | 0), h = 4;
    const wall = [5, 4, 3, 7][(r() * 4) | 0];
    if (hx + wd >= SX - 1 || hz + dp >= SZ - 1) continue;
    w.fill(hx, 3, hz, hx + wd, 3, hz + dp, 5);
    w.hollow(hx, 4, hz, hx + wd, 4 + h, hz + dp, wall);
    w.fill(hx, 4 + h, hz, hx + wd, 4 + h, hz + dp, 17); // 지붕
    // 문 (길 쪽)
    const toZ = hz < 32 ? 1 : -1;
    const dz = toZ > 0 ? hz + dp : hz;
    w.fill(hx + 2, 4, dz, hx + 3, 5, dz, 0);
    // 창문
    w.fill(hx, 5, hz + 3, hx, 6, hz + 4, 0); w.fill(hx + wd, 5, hz + 3, hx + wd, 6, hz + 4, 0);
    w.fill(hx + 4, 5, toZ > 0 ? hz : hz + dp, hx + 5, 6, toZ > 0 ? hz : hz + dp, 0);
    // 내부 가구
    w.fill(hx + 1, 4, hz + 1, hx + 2, 4, hz + 1, 17);
  }
  // 나무와 바위
  for (let i = 0; i < 40; i++) {
    const x = 2 + ((r() * (SX - 4)) | 0), z = 2 + ((r() * (SZ - 4)) | 0);
    if (w.get(x, 4, z) || w.get(x, 3, z) !== 1) continue;
    if (Math.abs(x - 31.5) < 5 || Math.abs(z - 31.5) < 5) continue;
    if (r() < 0.75) {
      const th = 3 + ((r() * 2) | 0);
      w.fill(x, 4, z, x, 3 + th, z, 17);
      w.fill(x - 2, 4 + th - 1, z - 2, x + 2, 4 + th, z + 2, 18);
      w.fill(x - 1, 5 + th, z - 1, x + 1, 5 + th, z + 1, 18);
    } else w.fill(x, 4, z, x + 1, 4 + ((r() * 2) | 0), z + 1, 3);
  }
  // 외벽 + 철조망 느낌 (낮은 담)
  outerWall(w, 5, 17);
  w.meta.spawns = [[30, 28, 34, 35], [0, 0, 0, 0]];
  return w;
}

export function mapObby() {
  const w = new World(); w.meta.name = '스카이 장애물 코스';
  w.fill(0, 0, 0, SX - 1, 1, SZ - 1, LAVA);
  const r = rng(555);
  const cps = [];
  let x = 6, y = 6, z = 6, dir = 1, count = 0, ci = 0;
  const cols = [9, 10, 11, 12, 13, 14, 15, 16];
  const plat = (px, py, pz, s, id) => { w.fill(px, py, pz, px + s - 1, py, pz + s - 1, id); };
  plat(3, 5, 3, 7, 7); // 시작
  cps.push([6, 6, 6]);
  const rows = 5;
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < 7; k++) {
      const g = 1 + ((r() * 3) | 0); // 빈 칸 수
      const s = 2 + ((r() * 2) | 0);
      const rise = (g <= 2 && r() < 0.25) ? 1 : 0;
      x += dir * (s + g); y += rise;
      if (x > SX - 8 || x < 6) { x -= dir * (s + g); y -= rise; break; }
      plat(x, y - 1, z, s, cols[(count++) % cols.length]);
      if (r() < 0.2) { // 장애물 기둥
        w.fill(x + (s >> 1), y, z + (s >> 1), x + (s >> 1), y + 1, z + (s >> 1), 8);
      }
    }
    // 체크포인트
    const cx = x, cy = y;
    plat(cx - 1, cy - 1, z - 1, 4, 12); w.fill(cx, cy - 1, z, cx + 1, cy - 1, z + 1, 7);
    cps.push([cx + 1, cy, z + 1]);
    if (row < rows - 1) {
      // 다음 줄로 이동: z 방향 징검다리
      for (let k = 0; k < 2; k++) {
        const g = 1 + ((r() * 2) | 0), s = 2;
        z += s + g; y += (g <= 2 && r() < 0.6) ? 1 : 0;
        plat(x, y - 1, z, s + 1, cols[(count++) % cols.length]);
      }
      z += 3; y += 1;
      plat(x - 1, y - 1, z, 4, 8);
      dir = -dir;
    }
  }
  // 결승 플랫폼
  for (let k = 0; k < 2; k++) { z += 4; y += 1; plat(x, y - 1, z, 3, cols[(count++) % cols.length]); }
  z += 4;
  plat(x - 1, y - 1, z, 6, 11);
  w.fill(x + 1, y, z + 2, x + 1, y + 3, z + 2, 7); w.fill(x + 2, y + 2, z + 2, x + 3, y + 3, z + 2, 10);
  w.meta.checkpoints = cps;
  w.meta.finish = [x + 2.5, y, z + 3.5];
  w.meta.spawns = [[3, 5, 9, 9], [0, 0, 0, 0]];
  return w;
}

export function mapFlat() {
  const w = new World(); w.meta.name = '내 월드';
  baseGround(w);
  w.fill(0, 4, 0, SX - 1, 4, 0, 19); w.fill(0, 4, SZ - 1, SX - 1, 4, SZ - 1, 19); w.fill(0, 4, 0, 0, 4, SZ - 1, 19); w.fill(SX - 1, 4, 0, SX - 1, 4, SZ - 1, 19);
  w.fill(30, 4, 30, 33, 4, 33, 6);
  w.meta.spawns = [[3, 20, 11, 43], [SX - 12, 20, SX - 4, 43]];
  return w;
}

export function mapDuel() {
  const w = new World(); w.meta.name = '듀얼 코트';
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
