// 공유 미리보기 이미지(og.png)를 외부 도구 없이 직접 그립니다.
import fs from 'node:fs'; import zlib from 'node:zlib';
const W = 1200, H = 630, px = new Uint8Array(W * H * 3);
const rect = (x, y, w, h, c) => { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) { const o = (j * W + i) * 3; px[o] = c >> 16; px[o + 1] = (c >> 8) & 255; px[o + 2] = c & 255; } };
rect(0, 0, W, H, 0x9fd3ff);
for (let i = 0; i < 2; i++) rect(760 + i * 230, 40 + i * 60, 150 + i * 40, 30, 0xffffff);
rect(0, 470, W, 160, 0x6bbf59); rect(0, 500, W, 130, 0x8a6a4a); rect(0, 560, W, 70, 0x9aa0a8);
for (let i = 0; i < 40; i++) rect(i * 30 + ((i * 7) % 13), 470, 14, 10, 0x3fa65a);
// 블록 더미
const cube = (x, y, s, c) => { rect(x, y, s, s, c); rect(x, y, s, s / 8, 0xffffff33 & 0 || lighten(c, 30)); rect(x + s - s / 8, y, s / 8, s, darken(c, 25)); };
const lighten = (c, a) => ((Math.min(255, (c >> 16) + a) << 16) | (Math.min(255, ((c >> 8) & 255) + a) << 8) | Math.min(255, (c & 255) + a));
const darken = (c, a) => lighten(c, -a);
cube(900, 400, 70, 0xc89b5e); cube(970, 400, 70, 0xc0583f); cube(935, 330, 70, 0x4a8fe0); cube(1060, 400, 70, 0x3b3f4a);
// 아바타 (파랑) 와 상대 (빨강)
const avatar = (x, y, shirt, flip) => { rect(x + 14, y, 44, 44, 0xe0ac7c); rect(x + 24, y + 16, 6, 8, 0x1f2937); rect(x + 42, y + 16, 6, 8, 0x1f2937); rect(x, y + 44, 72, 70, shirt); rect(x + 10, y + 114, 24, 66, 0x1f2937); rect(x + 38, y + 114, 24, 66, 0x1f2937); const gx = flip ? x - 70 : x + 60; rect(gx, y + 62, 90, 16, 0x3a3f48); rect(gx + (flip ? 0 : 20), y + 54, 30, 12, 0x4b5563); };
avatar(700, 290, 0x3b82f6, false); avatar(1040, 290, 0xef4444, true);
// 픽셀 글자
const F = { B: '11110 10001 10001 11110 10001 10001 11110', L: '10000 10000 10000 10000 10000 10000 11111', O: '01110 10001 10001 10001 10001 10001 01110', C: '01110 10001 10000 10000 10000 10001 01110', K: '10001 10010 10100 11000 10100 10010 10001', S: '01111 10000 10000 01110 00001 00001 11110', H: '10001 10001 10001 11111 10001 10001 10001', T: '11111 00100 00100 00100 00100 00100 00100', N: '10001 11001 10101 10011 10001 10001 10001', I: '11111 00100 00100 00100 00100 00100 11111', E: '11111 10000 10000 11110 10000 10000 11111', D: '11110 10001 10001 10001 10001 10001 11110', U: '10001 10001 10001 10001 10001 10001 01110', ' ': '00000 00000 00000 00000 00000 00000 00000' };
const text = (s, x, y, sz, c, sh) => { for (const ch of s) { const rows = F[ch].split(' '); for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (rows[r][k] === '1') { if (sh) rect(x + k * sz + sz / 4, y + r * sz + sz / 4, sz, sz, sh); rect(x + k * sz, y + r * sz, sz, sz, c); } x += 6 * sz; } };
text('BLOCKSHOT', 60, 120, 18, 0xffffff, 0x1d4ed8);
text('ONLINE DUEL', 64, 300, 9, 0x1f2937);
rect(64, 400, 360, 14, 0x2563eb);
// PNG 인코딩
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1); }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync('public/og.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('public/og.png');
