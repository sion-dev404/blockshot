import * as THREE from 'three';
const boxG = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();
function mat(c) { let m = matCache.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); matCache.set(c, m); } return m; }
const trMats = new Map();
function trMat(c) { let m = trMats.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9 }); trMats.set(c, m); } return m; }

export class FX {
  constructor(scene) {
    this.scene = scene; this.parts = []; this.tracers = [];
  }
  tracer(a, b, color = 0xffe9a0) {
    const d = a.distanceTo(b); if (d < 0.5) return;
    const m = new THREE.Mesh(boxG, trMat(color));
    m.scale.set(0.025, 0.025, d);
    m.position.copy(a).lerp(b, 0.5); m.lookAt(b);
    this.scene.add(m); this.tracers.push({ m, t: 0.07 });
  }
  burst(p, color, n = 6, speed = 4, up = 0, size = 0.09, life = 0.6) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 320) break;
      const m = new THREE.Mesh(boxG, mat(color));
      const s = size * (0.6 + Math.random() * 0.8);
      m.scale.set(s, s, s); m.position.copy(p);
      this.scene.add(m);
      this.parts.push({ m, vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.8 + up, vz: (Math.random() - 0.5) * speed, t: life * (0.6 + Math.random() * 0.6) });
    }
  }
  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.t -= dt;
      p.vy -= 14 * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
      p.m.rotation.x += dt * 6; p.m.rotation.y += dt * 5;
      if (p.t <= 0) { this.scene.remove(p.m); this.parts.splice(i, 1); }
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]; t.t -= dt;
      if (t.t <= 0) { this.scene.remove(t.m); this.tracers.splice(i, 1); }
    }
  }
  clear() { for (const p of this.parts) this.scene.remove(p.m); for (const t of this.tracers) this.scene.remove(t.m); this.parts = []; this.tracers = []; }
}
