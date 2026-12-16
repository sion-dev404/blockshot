// parts: [w,h,d,x,y,z,색] — 총구는 -z 방향, 손잡이 위치가 원점
export const WEAPONS = {
  knife: { id: 'knife', name: '블록 검', type: 'melee', dmg: 55, rpm: 130, range: 2.7, price: 0, desc: '근접 무기. 한 방에 크게 베어요.',
    parts: [[0.04, 0.05, 0.5, 0, 0, -0.32, 0xd7dde5], [0.07, 0.07, 0.14, 0, 0, -0.02, 0x6b4a2b], [0.12, 0.03, 0.03, 0, 0, -0.08, 0x8a8f98]], muzzle: -0.6 },
  pistol: { id: 'pistol', name: '블록 권총', type: 'gun', dmg: 24, rpm: 400, auto: false, mag: 12, reload: 1.1, spread: 0.008, move: 0.02, range: 70, pellets: 1, kick: 0.012, zoom: 1.3, price: 0, desc: '기본 보조 무기. 정확하고 가벼워요.',
    parts: [[0.06, 0.08, 0.3, 0, 0.04, -0.14, 0x59626f], [0.055, 0.14, 0.07, 0, -0.06, 0.0, 0x3a3f48], [0.04, 0.03, 0.04, 0, 0.0, -0.08, 0x3a3f48]], muzzle: -0.32 },
  smg: { id: 'smg', name: '스피너 SMG', type: 'gun', dmg: 13, rpm: 850, auto: true, mag: 32, reload: 1.5, spread: 0.022, move: 0.035, range: 45, pellets: 1, kick: 0.007, zoom: 1.25, price: 0, desc: '가까운 거리에서 빗발치는 연사.',
    parts: [[0.07, 0.1, 0.42, 0, 0.03, -0.18, 0x3b82f6], [0.03, 0.03, 0.18, 0, 0.04, -0.5, 0x2b2f38], [0.05, 0.2, 0.07, 0, -0.14, -0.18, 0x2b2f38], [0.055, 0.12, 0.07, 0, -0.07, 0.02, 0x2b2f38], [0.05, 0.08, 0.14, 0, 0.0, 0.15, 0x2b2f38]], muzzle: -0.6 },
  rifle: { id: 'rifle', name: '블록 돌격소총', type: 'gun', dmg: 25, rpm: 620, auto: true, mag: 30, reload: 1.9, spread: 0.012, move: 0.03, range: 90, pellets: 1, kick: 0.011, zoom: 1.5, price: 700, desc: '어디서나 믿음직한 주력 소총.',
    parts: [[0.07, 0.11, 0.6, 0, 0.03, -0.22, 0x4b5563], [0.03, 0.03, 0.32, 0, 0.05, -0.68, 0x2b2f38], [0.055, 0.2, 0.08, 0, -0.14, -0.2, 0x2b2f38], [0.06, 0.12, 0.07, 0, -0.07, 0.02, 0x2b2f38], [0.06, 0.13, 0.24, 0, -0.01, 0.2, 0x4b5563], [0.04, 0.04, 0.1, 0, 0.11, -0.2, 0x2b2f38]], muzzle: -0.85 },
  shotgun: { id: 'shotgun', name: '스캐터건', type: 'gun', dmg: 11, rpm: 75, auto: false, mag: 6, reload: 2.3, spread: 0.055, move: 0.03, range: 28, pellets: 9, kick: 0.05, zoom: 1.2, price: 600, desc: '가까이서는 한 방. 탄이 넓게 퍼져요.',
    parts: [[0.07, 0.08, 0.7, 0, 0.03, -0.28, 0x8a5a2b], [0.05, 0.05, 0.5, 0, -0.03, -0.35, 0x2b2f38], [0.06, 0.12, 0.07, 0, -0.07, 0.02, 0x5a3d26], [0.06, 0.12, 0.2, 0, -0.01, 0.17, 0x8a5a2b]], muzzle: -0.65 },
  sniper: { id: 'sniper', name: '롱샷 저격총', type: 'gun', dmg: 110, rpm: 48, auto: false, mag: 5, reload: 2.6, spread: 0.002, move: 0.08, range: 200, pellets: 1, kick: 0.07, zoom: 4, price: 1200, desc: '머리는 즉사. 스코프로 멀리 쏘세요.',
    parts: [[0.06, 0.1, 0.8, 0, 0.03, -0.3, 0x3f6b4f], [0.03, 0.03, 0.5, 0, 0.04, -0.95, 0x2b2f38], [0.05, 0.05, 0.22, 0, 0.14, -0.25, 0x2b2f38], [0.055, 0.12, 0.07, 0, -0.07, 0.02, 0x2b2f38], [0.06, 0.13, 0.26, 0, -0.01, 0.22, 0x3f6b4f]], muzzle: -1.2 },
  lmg: { id: 'lmg', name: '헤비 경기관총', type: 'gun', dmg: 21, rpm: 720, auto: true, mag: 80, reload: 3.6, spread: 0.02, move: 0.04, range: 80, pellets: 1, kick: 0.012, zoom: 1.35, price: 1500, desc: '탄이 넉넉한 제압 사격 무기.',
    parts: [[0.09, 0.12, 0.62, 0, 0.03, -0.22, 0x7c2d2d], [0.035, 0.035, 0.3, 0, 0.05, -0.7, 0x2b2f38], [0.14, 0.14, 0.14, 0, -0.14, -0.15, 0x3a3f48], [0.06, 0.12, 0.07, 0, -0.07, 0.02, 0x2b2f38], [0.06, 0.13, 0.24, 0, -0.01, 0.2, 0x7c2d2d]], muzzle: -0.87 },
};
WEAPONS.revolver = { id: 'revolver', name: '리볼버', type: 'gun', dmg: 58, rpm: 150, auto: false, mag: 6, reload: 1.9, spread: 0.004, move: 0.03, range: 90, pellets: 1, kick: 0.045, zoom: 1.4, price: 0, desc: '한 발 한 발이 묵직한 보조 무기.',
  parts: [[0.06, 0.09, 0.34, 0, 0.04, -0.16, 0x9ca3af], [0.055, 0.14, 0.07, 0, -0.06, 0.02, 0x5a3d26], [0.07, 0.07, 0.07, 0, 0.0, -0.02, 0x6b7280]], muzzle: -0.36 };
WEAPONS.dmr = { id: 'dmr', name: '정밀 소총', type: 'gun', dmg: 46, rpm: 260, auto: false, mag: 10, reload: 2.1, spread: 0.003, move: 0.05, range: 140, pellets: 1, kick: 0.03, zoom: 2.2, price: 900, desc: '중거리에서 정확하게 끊어 쏘는 단발 소총.',
  parts: [[0.07, 0.1, 0.7, 0, 0.03, -0.26, 0x6d28d9], [0.03, 0.03, 0.4, 0, 0.04, -0.8, 0x2b2f38], [0.05, 0.14, 0.08, 0, -0.1, -0.2, 0x2b2f38], [0.055, 0.12, 0.07, 0, -0.07, 0.02, 0x2b2f38], [0.06, 0.13, 0.24, 0, -0.01, 0.2, 0x6d28d9], [0.045, 0.05, 0.2, 0, 0.12, -0.25, 0x2b2f38]], muzzle: -1.0 };
WEAPONS.fists = { id: 'fists', name: '맨주먹', type: 'melee', dmg: 24, rpm: 280, range: 2.2, price: 0, desc: '빠르게 연타하는 근접 공격.',
  parts: [[0.13, 0.13, 0.16, 0, 0, -0.06, 0xf1c9a5]], muzzle: -0.2 };
WEAPONS.axe = { id: 'axe', name: '블록 도끼', type: 'melee', dmg: 80, rpm: 75, range: 2.9, price: 0, desc: '느리지만 한 방이 강한 근접 무기.',
  parts: [[0.05, 0.05, 0.62, 0, 0, -0.28, 0x6b4a2b], [0.05, 0.22, 0.16, 0, 0.08, -0.5, 0x9ca3af]], muzzle: -0.6 };
for (const w of Object.values(WEAPONS)) w.slot = w.type === 'melee' ? 'melee' : (w.id === 'pistol' || w.id === 'revolver') ? 'secondary' : 'primary';
export const GUN_ORDER = ['pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'sniper'];
export const GG_ORDER = ['pistol', 'shotgun', 'smg', 'rifle', 'lmg', 'sniper', 'knife'];

export const HATS = {
  none: { name: '없음', price: 0 },
  cap: { name: '야구 모자', price: 150 },
  helmet: { name: '철모', price: 250 },
  crown: { name: '황금 왕관', price: 900 },
  tophat: { name: '실크햇', price: 400 },
  ears: { name: '고양이 귀', price: 300 },
};
export const SKINS = [0xf1c9a5, 0xe0ac7c, 0xc68642, 0x8d5524, 0xf6e3b4, 0xa8d5ba];
export const COLORS = [0x3b82f6, 0xef4444, 0x22c55e, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x14b8a6, 0x1f2937, 0xf3f4f6, 0xfb923c];
