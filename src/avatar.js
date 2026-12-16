import * as THREE from 'three';
import { WEAPONS } from './weapons.js';

const geoCache = new Map();
function box(w, h, d) { const k = w + ',' + h + ',' + d; let g = geoCache.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); } return g; }
const matCache = new Map();
export function lam(c) { let m = matCache.get(c); if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); } return m; }
const faceCache = new Map();
function faceMat(skin, mood) {
  const k = skin + ':' + mood; let m = faceCache.get(k); if (m) return m;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#' + skin.toString(16).padStart(6, '0'); g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1f2937';
  if (mood === 'zombie') {
    g.fillStyle = '#7f1d1d'; g.fillRect(14, 22, 12, 10); g.fillRect(38, 22, 12, 10);
    g.fillStyle = '#111'; g.fillRect(18, 25, 5, 5); g.fillRect(42, 25, 5, 5);
    g.fillStyle = '#111'; g.fillRect(18, 44, 28, 5); g.fillStyle = '#e5e7eb'; for (let i = 0; i < 4; i++) g.fillRect(20 + i * 7, 44, 3, 3);
  } else {
    g.fillRect(17, 22, 7, 11); g.fillRect(40, 22, 7, 11);
    g.fillRect(16, 42, 3, 3); g.fillRect(45, 42, 3, 3); g.fillRect(19, 45, 26, 3);
  }
  const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshLambertMaterial({ map: t });
  faceCache.set(k, m); return m;
}

export function weaponModel(id, scale = 1) {
  const def = WEAPONS[id]; const g = new THREE.Group();
  for (const [w, h, d, x, y, z, c] of def.parts) {
    const m = new THREE.Mesh(box(w, h, d), lam(c)); m.position.set(x, y, z); g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

function part(w, h, d, c, x, y, z) { const m = new THREE.Mesh(box(w, h, d), lam(c)); m.position.set(x, y, z); return m; }

export function makeHat(kind) {
  const g = new THREE.Group();
  if (kind === 'cap') { g.add(part(0.52, 0.14, 0.52, 0xdc2626, 0, 0.0, 0)); g.add(part(0.4, 0.04, 0.26, 0xb91c1c, 0, -0.04, -0.36)); }
  else if (kind === 'helmet') { g.add(part(0.56, 0.22, 0.56, 0x4b5320, 0, 0.0, 0)); g.add(part(0.58, 0.06, 0.58, 0x3a4018, 0, -0.1, 0)); }
  else if (kind === 'crown') { g.add(part(0.5, 0.1, 0.5, 0xfacc15, 0, 0, 0)); for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2], [0, 0]]) g.add(part(0.1, 0.16, 0.1, 0xfacc15, x, 0.12, z)); g.add(part(0.08, 0.08, 0.04, 0xef4444, 0, 0.0, -0.26)); }
  else if (kind === 'tophat') { g.add(part(0.7, 0.05, 0.7, 0x111827, 0, -0.04, 0)); g.add(part(0.44, 0.4, 0.44, 0x111827, 0, 0.2, 0)); g.add(part(0.45, 0.07, 0.45, 0xdc2626, 0, 0.06, 0)); }
  else if (kind === 'ears') { g.add(part(0.14, 0.2, 0.1, 0x6b7280, -0.16, 0.08, 0)); g.add(part(0.14, 0.2, 0.1, 0x6b7280, 0.16, 0.08, 0)); }
  return g;
}

// 얼굴은 -z 방향
export function makeAvatar(o = {}) {
  const skin = o.skin ?? 0xf1c9a5, shirt = o.shirt ?? 0x3b82f6, pants = o.pants ?? 0x1f2937;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.15, 0.66, 0); legR.position.set(0.15, 0.66, 0);
  legL.add(part(0.29, 0.66, 0.3, pants, 0, -0.33, 0)); legR.add(part(0.29, 0.66, 0.3, pants, 0, -0.33, 0));
  body.add(legL, legR);
  body.add(part(0.62, 0.7, 0.32, shirt, 0, 1.01, 0));
  if (o.accent) body.add(part(0.62, 0.1, 0.33, o.accent, 0, 1.25, 0));
  const mkArm = (sx) => {
    const a = new THREE.Group(); a.position.set(sx * 0.46, 1.32, 0);
    a.add(part(0.28, 0.46, 0.28, shirt, 0, -0.23, 0)); a.add(part(0.26, 0.24, 0.26, skin, 0, -0.58, 0));
    return a;
  };
  const armL = mkArm(-1), armR = mkArm(1); body.add(armL, armR);
  const headG = new THREE.Group(); headG.position.set(0, 1.6, 0);
  const faceM = faceMat(skin, o.mood || 'happy'), sk = lam(skin);
  const head = new THREE.Mesh(box(0.48, 0.48, 0.48), [sk, sk, sk, sk, sk, faceM]);
  // BoxGeometry 재질 순서: +x,-x,+y,-y,+z,-z → 얼굴은 -z(index 5)
  headG.add(head);
  if (o.hat && o.hat !== 'none') { const h = makeHat(o.hat); h.position.set(0, 0.26, 0); headG.add(h); }
  body.add(headG);
  const gunMount = new THREE.Group(); gunMount.position.set(0, -0.62, 0); gunMount.rotation.x = -Math.PI / 2; armR.add(gunMount);
  const flash = new THREE.Mesh(box(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: 0xffd36b })); flash.visible = false; gunMount.add(flash);
  const av = { root, body, legL, legR, armL, armR, head: headG, gunMount, flash, gun: null, gunId: null, walk: 0, swing: 0, flashT: 0, zombie: !!o.zombie };
  av.setGun = (id) => {
    if (av.gunId === id) return;
    if (av.gun) gunMount.remove(av.gun);
    av.gun = null; av.gunId = id;
    if (id) { av.gun = weaponModel(id); gunMount.add(av.gun); flash.position.set(0, 0.04, WEAPONS[id].muzzle); }
  };
  av.doFlash = () => { flash.visible = true; av.flashT = 0.05; };
  av.animate = (dt, speed, pitch, alive = true) => {
    if (av.flashT > 0) { av.flashT -= dt; if (av.flashT <= 0) flash.visible = false; }
    if (!alive) return;
    av.walk += speed * dt * 1.7;
    const s = Math.sin(av.walk) * Math.min(1, speed / 4) * 0.9;
    legL.rotation.x = s; legR.rotation.x = -s;
    if (av.zombie) {
      armL.rotation.x = Math.PI / 2 + Math.sin(av.walk * 0.5) * 0.15; armR.rotation.x = Math.PI / 2 - Math.sin(av.walk * 0.5) * 0.15;
      body.rotation.z = Math.sin(av.walk * 0.5) * 0.04;
    } else if (av.gunId) {
      const melee = WEAPONS[av.gunId].type === 'melee';
      const up = Math.PI / 2 + pitch * 0.9;
      if (melee) {
        armR.rotation.x = av.swing > 0 ? 1.0 + (av.swing / 0.25) * 1.4 - 1.4 + 0.6 : 0.5 + Math.sin(av.walk) * 0.2;
        armL.rotation.x = -s * 0.8; armL.rotation.z = 0; armR.rotation.z = 0;
      } else {
        armR.rotation.x = up - av.swing * 3; armL.rotation.x = up; armL.rotation.z = 0.35; armR.rotation.z = -0.1;
      }
    } else { armL.rotation.x = -s * 0.8; armR.rotation.x = s * 0.8; armL.rotation.z = 0; armR.rotation.z = 0; }
    if (av.swing > 0) av.swing = Math.max(0, av.swing - dt);
    headG.rotation.x = pitch * 0.6;
  };
  return av;
}
