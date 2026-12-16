import * as THREE from 'three';
import { World, mapDuel, mapArena, mapZombie, mapObby, mapFlat, PALETTE, BUILD_COLORS, SX, SY, SZ } from './world.js';
import { Actor, moveActor, collides, rayActor, EYE } from './actor.js';
import { makeAvatar, weaponModel, lam } from './avatar.js';
import { WEAPONS, GG_ORDER } from './weapons.js';
import { thinkBot, newAI } from './bots.js';
import { FX } from './fx.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const DIFFS = {
  easy: { react: 0.8, err: 0.07, turn: 3.2, dmg: 0.6, rate: 0.6 },
  normal: { react: 0.45, err: 0.04, turn: 5, dmg: 0.8, rate: 1 },
  hard: { react: 0.22, err: 0.022, turn: 8, dmg: 1, rate: 1.5 },
};
const NAMES = ['블럭왕', '루나', '쿠키런', '타코', '민트', '바둑이', '제이든', '핑퐁', '아이언', '새벽', '코난', '하늘', '두부', '번개', '솔라', '마루'];
const TEAM_COL = [0x3b82f6, 0xef4444];
const FFA_COL = [0x3b82f6, 0xef4444, 0x22c55e, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x14b8a6, 0x6b7280];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export class Match {
  constructor(app, mode, opts = {}) {
    this.app = app; this.mode = mode; this.opts = opts;
    this.settings = app.save.settings; this.diff = DIFFS[this.settings.diff] || DIFFS.normal;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd3ff);
    this.scene.fog = new THREE.Fog(0x9fd3ff, 55, 140);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(0.5, 1, 0.3); this.scene.add(sun);
    this.makeSky();
    this.fx = new FX(this.scene);
    this.cam = app.camera; this.scene.add(this.cam);
    this.actors = []; this.t = 0; this.over = false; this.paused = false; this.frozen = 0;
    this.tps = !!this.settings.tps; this.kick = 0; this.vmSwing = 0; this.adsT = 0; this.bob = 0;
    this.prevLeft = false; this.recoilAcc = 0; this.shake = 0; this.hurtT = 0;
    this.stats = { shots: 0, hits: 0, heads: 0 };
    this.makeViewmodel();
    this.selColor = 0; this.sel = null;
    this.setupMode();
    this.world.buildAll(this.scene);
    this.finishSetup();
  }

  // ---------------- 준비 ----------------
  makeSky() {
    const g = new THREE.Group();
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    const bg = new THREE.BoxGeometry(1, 1, 1);
    const r = (a) => Math.random() * a;
    this.clouds = [];
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Group(); const n = 3 + ((r(3)) | 0);
      for (let k = 0; k < n; k++) { const m = new THREE.Mesh(bg, cm); m.scale.set(6 + r(8), 2 + r(2), 5 + r(5)); m.position.set(k * 5 - n * 2.5, r(1.5), r(4) - 2); c.add(m); }
      c.position.set(r(220) - 78, 50 + r(14), r(220) - 78); g.add(c); this.clouds.push(c);
    }
    const sunM = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff1a8 })); sunM.scale.set(14, 14, 3); sunM.position.set(-80, 120, -120); sunM.lookAt(0, 0, 0); g.add(sunM);
    this.scene.add(g); this.sky = g;
  }
  makeViewmodel() {
    const vm = new THREE.Group(); this.vm = vm; this.cam.add(vm);
    this.vmGun = new THREE.Group(); vm.add(this.vmGun);
    this.vmFlash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffd36b })); this.vmFlash.visible = false;
    this.vmFlashT = 0;
    const look = this.app.save.avatar;
    this.vmArmR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), lam(look.shirt)); this.vmArmR.position.set(0.02, -0.1, 0.3);
    this.vmHandR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.1), lam(look.skin)); this.vmHandR.position.set(0.0, -0.05, 0.03);
    this.vmHandL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.1), lam(look.skin)); this.vmHandL.position.set(-0.1, -0.05, -0.32);
    this.vmArmL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.6), lam(look.shirt)); this.vmArmL.position.set(-0.14, -0.1, -0.03);
    this.vmArmL.rotation.y = -0.2;
    vm.add(this.vmArmR, this.vmHandR);
    vm.position.set(0.27, -0.25, -0.5);
  }
  setViewmodel(id) {
    if (this.vmId === id) return; this.vmId = id;
    this.vmGun.clear(); this.vm.remove(this.vmHandL, this.vmArmL);
    if (!id) { this.vmHandR.visible = this.vmArmR.visible = false; return; }
    this.vmHandR.visible = this.vmArmR.visible = true;
    const w = WEAPONS[id];
    this.vmGun.add(weaponModel(id));
    this.vmFlash.position.set(0, 0.04, w.muzzle); this.vmGun.add(this.vmFlash);
    if (w.type === 'gun' && id !== 'pistol') this.vm.add(this.vmHandL, this.vmArmL);
  }
  look(extra = {}) {
    const a = this.app.save.avatar;
    return { skin: a.skin, shirt: a.shirt, pants: a.pants, hat: a.hat, ...extra };
  }
  makeActor(o, lookOpts) {
    const a = new Actor(o);
    a.av = makeAvatar(lookOpts); a.av.root.rotation.order = 'YXZ';
    if (a.scale !== 1) a.av.root.scale.setScalar(a.scale);
    this.scene.add(a.av.root); this.actors.push(a);
    return a;
  }
  giveLoadout(a, ids) {
    a.inv = ids.map((id) => WEAPONS[id]); a.ammo = a.inv.map((w) => w.mag || 0); a.cur = 0; a.reloadT = 0; a.cool = 0.3;
    this.syncWeaponVisual(a);
  }
  syncWeaponVisual(a) {
    const w = a.weapon; a.av.setGun(w ? w.id : null);
    if (a.isPlayer) this.setViewmodel(w ? w.id : null);
  }
  equip(a, i) {
    if (i < 0 || i >= a.inv.length || i === a.cur || !a.alive) return;
    a.cur = i; a.reloadT = 0; a.cool = Math.max(a.cool, 0.35); a.ads = false; this.syncWeaponVisual(a);
    if (a.isPlayer) { sfx('click'); this.vmDip = 0.25; }
  }
  playerLoadout() {
    const s = this.app.save, ids = [];
    ids.push(s.primary && s.owned.includes(s.primary) ? s.primary : 'smg');
    ids.push('pistol', 'knife');
    return ids;
  }
  botLoadout() {
    const pool = ['smg', 'rifle', 'rifle', 'shotgun', 'lmg', 'sniper'];
    const wt = this.diff === DIFFS.easy ? pool.filter((x) => x !== 'sniper') : pool;
    return [wt[(Math.random() * wt.length) | 0], 'pistol', 'knife'];
  }
  newBot(team, name, col, ids) {
    const b = this.makeActor({ name, team, isBot: true, ai: newAI('soldier'), dmgMul: this.diff.dmg, color: col },
      { skin: [0xf1c9a5, 0xe0ac7c, 0xc68642, 0x8d5524][(Math.random() * 4) | 0], shirt: col, pants: 0x374151, hat: ['none', 'cap', 'helmet', 'none', 'ears'][(Math.random() * 5) | 0], accent: 0xffffff });
    this.giveLoadout(b, ids || this.botLoadout());
    return b;
  }
  randomName(used) { let n; do { n = NAMES[(Math.random() * NAMES.length) | 0]; } while (used.has(n)); used.add(n); return n; }

  spawnAt(a, x, z, fromY = 8) {
    const y = this.world.standY(x, z, fromY);
    a.pos.set(x, y, z); a.vel.set(0, 0, 0); a.onGround = true; a.eyeOff = 0;
  }
  teamSpawn(a) {
    const r = this.world.meta.spawns[a.team] || this.world.meta.spawns[0];
    for (let i = 0; i < 30; i++) {
      const x = r[0] + Math.random() * (r[2] - r[0]) + 0.5, z = r[1] + Math.random() * (r[3] - r[1]) + 0.5;
      const y = this.world.standY(x, z, 8);
      if (y > 0 && !collides(this.world, x, y, z)) { this.spawnAt(a, x, z); a.yaw = a.team === 0 ? -Math.PI / 2 : Math.PI / 2; a.pitch = 0; return; }
    }
    this.spawnAt(a, 32, 32);
  }
  farSpawn(a) {
    let best = null, bd = -1;
    for (let i = 0; i < 14; i++) {
      const x = 4 + Math.random() * (SX - 8), z = 4 + Math.random() * (SZ - 8), y = this.world.standY(x, z, 8);
      if (y <= 0 || collides(this.world, x, y, z)) continue;
      let md = 1e9; for (const e of this.actors) if (e.alive && e !== a) md = Math.min(md, Math.hypot(e.pos.x - x, e.pos.z - z));
      if (md > bd) { bd = md; best = [x, z]; }
    }
    best = best || [32, 32];
    this.spawnAt(a, best[0], best[1]); a.yaw = Math.random() * 6.28; a.pitch = 0;
  }

  setupMode() {
    const app = this.app, save = app.save, mode = this.mode;
    const used = new Set();
    this.hud = { top: true };
    if (mode === 'tdm') {
      this.world = mapArena(); this.scoreLimit = 30; this.timeLeft = 480; this.score = [0, 0];
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true }, this.look({ accent: TEAM_COL[0] }));
      this.giveLoadout(this.player, this.playerLoadout());
      for (let i = 0; i < 4; i++) this.newBot(0, this.randomName(used), TEAM_COL[0]);
      for (let i = 0; i < 5; i++) this.newBot(1, this.randomName(used), TEAM_COL[1]);
      this.frozen = 2.2;
    } else if (mode === 'custom') {
      this.world = this.app.loadCustomWorld() || mapFlat(); this.scoreLimit = 20; this.timeLeft = 420; this.score = [0, 0];
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true }, this.look({ accent: TEAM_COL[0] }));
      this.giveLoadout(this.player, this.playerLoadout());
      for (let i = 0; i < 3; i++) this.newBot(0, this.randomName(used), TEAM_COL[0]);
      for (let i = 0; i < 4; i++) this.newBot(1, this.randomName(used), TEAM_COL[1]);
      this.frozen = 2.2; this.mode = 'tdm'; this.customPlay = true;
    } else if (mode === 'gungame') {
      this.world = mapArena(); this.timeLeft = 600;
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true }, this.look({ accent: 0xffffff }));
      for (let i = 1; i < 8; i++) this.newBot(i, this.randomName(used), FFA_COL[i], ['pistol']);
      for (const a of this.actors) { a.level = 0; this.giveLoadout(a, [GG_ORDER[0]]); }
      this.frozen = 2.2;
    } else if (mode === 'zombie') {
      this.world = mapZombie(); this.wave = 0; this.toSpawn = 0; this.spawnT = 0; this.interT = 5; this.zKills = 0; this.waveActive = false;
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true, hp: 100 }, this.look({ accent: TEAM_COL[0] }));
      this.giveLoadout(this.player, this.playerLoadout());
      for (let i = 0; i < 2; i++) { const b = this.newBot(0, '경비병 ' + (i + 1), TEAM_COL[0], ['rifle', 'pistol', 'knife']); b.maxHp = b.hp = 150; b.ally = true; }
    } else if (mode === 'obby') {
      this.world = mapObby(); this.cpIdx = 0; this.runT = 0; this.falls = 0;
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true }, this.look());
      this.giveLoadout(this.player, []);
    } else if (mode === 'build') {
      this.world = this.app.loadCustomWorld() || mapFlat();
      this.player = this.makeActor({ name: '나', team: 0, isPlayer: true }, this.look());
      this.giveLoadout(this.player, []);
      this.selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: 0x111827 }));
      this.selBox.visible = false; this.scene.add(this.selBox);
      this.player.fly = true;
    }
    else if (mode === 'duel') {
      const { net, init } = this.opts; this.net = net;
      this.duel = { init, score: [0, 0], round: 0, live: false, time: 90, wins: init.wins };
      this.world = mapDuel(); this.byId = new Map(); this.frozen = 999; this.stSend = 0;
      for (const pi of init.players) {
        const mine = pi.id === init.you, ally = pi.team === init.team, col = ally ? TEAM_COL[0] : TEAM_COL[1];
        const look = { skin: pi.look.skin || 0xf1c9a5, shirt: col, pants: pi.look.pants || 0x374151, hat: pi.look.hat || 'none', accent: 0xffffff };
        const a = this.makeActor({ id: pi.id, name: mine ? '나' : pi.name, realName: pi.name, lo: pi.lo, team: pi.team, isPlayer: mine, isBot: !!pi.bot && !mine, remote: !pi.bot && !mine, ai: pi.bot ? newAI('soldier') : null, dmgMul: pi.bot ? this.diff.dmg : 1, color: col }, look);
        this.giveLoadout(a, pi.lo); this.byId.set(pi.id, a); if (mine) this.player = a;
      }
      this.net.onmessage = (m) => this.netMsg(m);
    }
    this.player.av.root.visible = false;
  }
  finishSetup() {
    const m = this.mode, P = this.player;
    for (const a of this.actors) {
      if (m === 'tdm') this.teamSpawn(a);
      else if (m === 'gungame') this.farSpawn(a);
      else if (m === 'zombie') { if (a.isPlayer) { this.spawnAt(P, 32.5, 32.5, 8); } else { this.spawnAt(a, 29 + Math.random() * 6, 29 + Math.random() * 6); } }
      else if (m === 'obby') { const c = this.world.meta.checkpoints[0]; this.spawnAt(a, c[0] + 0.5, c[2] + 0.5, c[1] + 2); a.pos.y = c[1]; a.yaw = -Math.PI / 2; }
      else if (m === 'build') { this.spawnAt(a, 32.5, 32.5, 20); a.pos.y += 3; a.yaw = 0; a.pitch = -0.3; }
    }
    // 시작 시 한 번 월드 건물 높이 보정
    this.syncModels(0);
    this.bannerShow(this.modeTitle(), this.modeHint(), 2800);
    this.updateHudStatic();
  }
  modeTitle() { return { duel: '랭크 대전', tdm: this.customPlay ? '내 월드 팀전' : '팀 데스매치', gungame: '총기 진급전', zombie: '좀비 서바이벌', obby: '스카이 장애물 코스', build: '만들기 모드' }[this.mode]; }
  modeHint() {
    return { duel: `${this.duel ? this.duel.wins : 3}라운드를 먼저 이기면 승리`, tdm: `먼저 ${this.scoreLimit}킬을 올리는 팀이 승리`, gungame: '킬할 때마다 다음 무기로 진급 · 마지막은 검', zombie: '밀려오는 좀비를 막아내세요', obby: '용암에 빠지면 체크포인트에서 다시 시작', build: '좌클릭 부수기 · 우클릭 놓기 · 휠 색상' }[this.mode];
  }

  // ---------------- 유틸 ----------------
  fwd(a) {
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), sp = Math.sin(a.pitch), cp = Math.cos(a.pitch);
    return [-sy * cp, sp, -cy * cp];
  }
  soundAt(name, pos, mul = 1) {
    const d = Math.hypot(pos.x - this.player.pos.x, pos.y - this.player.pos.y, pos.z - this.player.pos.z);
    const v = Math.pow(clamp(1 - d / 75, 0, 1), 1.4) * mul;
    if (v > 0.03) sfx(name, v);
  }
  feed(html) {
    const f = $('feed'); const d = document.createElement('div'); d.className = 'fi'; d.innerHTML = html; f.prepend(d);
    setTimeout(() => d.remove(), 5500); while (f.children.length > 6) f.lastChild.remove();
  }
  bannerShow(t, s = '', ms = 2000) {
    $('bannerT').textContent = t; $('bannerS').textContent = s; const b = $('banner'); b.classList.add('on');
    clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), ms);
  }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => e.classList.remove('on'), 1800); }

  // ---------------- 전투 ----------------
  reload(a) {
    const w = a.weapon; if (!w || w.type !== 'gun' || a.reloadT > 0 || a.ammo[a.cur] >= w.mag || !a.alive) return;
    a.reloadT = w.reload; if (this.mode === 'duel') this.net.send({ t: 'reload' }, a.id); this.soundAt('reload', a.pos, a.isPlayer ? 1 : 0.6); if (a.isPlayer) this.vmDip = w.reload;
  }
  fire(a, extra = 0) {
    const w = a.weapon; if (!w || !a.alive || a.cool > 0 || a.reloadT > 0 || this.frozen > 0 || this.over) return false;
    const isP = a.isPlayer; const ox = a.pos.x, oy = a.pos.y + EYE, oz = a.pos.z;
    const f = this.fwd(a);
    if (w.type === 'melee') {
      a.cool = 60 / w.rpm; a.av.swing = 0.25; if (isP) this.vmSwing = 0.25; this.soundAt('knife', a.pos);
      if (this.mode === 'duel') { a.sid = (a.sid || 0) + 1; this.net.send({ t: 'shot', sid: a.sid, w: w.id }, a.id); }
      let best = null;
      for (const e of this.actors) {
        if (!e.alive || e === a || e.team === a.team) continue;
        const dx = e.pos.x - ox, dz = e.pos.z - oz, dy = (e.pos.y + 1.0 * e.scale) - oy, d = Math.hypot(dx, dy, dz);
        if (d > w.range + 0.5 * e.scale) continue;
        if ((dx * f[0] + dy * f[1] + dz * f[2]) / d < 0.55) continue;
        if (!this.world.los(ox, oy, oz, e.pos.x, e.pos.y + 1, e.pos.z)) continue;
        if (!best || d < best.d) best = { e, d };
      }
      if (best) { this.fx.burst(new THREE.Vector3(best.e.pos.x, best.e.pos.y + 1.1, best.e.pos.z), best.e.zombie ? 0x4ade80 : 0xdc2626, 6, 4); if (this.mode === 'duel') { const tx = best.e.pos.x - ox, ty = best.e.pos.y + 1.0 * best.e.scale - oy, tz = best.e.pos.z - oz, tl = Math.hypot(tx, ty, tz) || 1; this.netHit(a, best.e, w, { rays: [[tx / tl, ty / tl, tz / tl]], o: [ox, oy, oz] }); } else this.damage(best.e, w.dmg * a.dmgMul, a, false, w); }
      return true;
    }
    if (a.ammo[a.cur] <= 0) { if (isP) { this.reload(a); } return false; }
    a.ammo[a.cur]--; a.cool = 60 / w.rpm;
    if (this.mode === 'duel') a.sid = (a.sid || 0) + 1;
    if (isP) this.stats.shots++;
    const mv = Math.min(1, a.moveSpeed / 6);
    let spr = w.spread + w.move * mv * (a.onGround ? 1 : 2.5) + (a.spreadAdd || 0) + extra;
    if (a.ads) spr *= 0.35;
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), sp = Math.sin(a.pitch), cp = Math.cos(a.pitch);
    const r = [cy, 0, -sy], u = [sy * sp, cp, cy * sp];
    const mz = new THREE.Vector3(ox + f[0] * 0.7 + r[0] * 0.28 - u[0] * 0.18, oy + f[1] * 0.7 - u[1] * 0.18, oz + f[2] * 0.7 + r[2] * 0.28 - u[2] * 0.18);
    let anyHit = false, anyHead = false; const hits = new Map();
    for (let p = 0; p < w.pellets; p++) {
      const ang = Math.random() * 6.283, rad = Math.sqrt(Math.random()) * spr;
      let dx = f[0] + r[0] * Math.cos(ang) * rad + u[0] * Math.sin(ang) * rad;
      let dy = f[1] + r[1] * Math.cos(ang) * rad + u[1] * Math.sin(ang) * rad;
      let dz = f[2] + r[2] * Math.cos(ang) * rad + u[2] * Math.sin(ang) * rad;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const wh = this.world.raycast(ox, oy, oz, dx, dy, dz, w.range);
      let tEnd = wh ? wh.dist : w.range, tgt = null;
      for (const e of this.actors) {
        if (!e.alive || e === a || e.team === a.team) continue;
        const h = rayActor(e, ox, oy, oz, dx, dy, dz);
        if (h && h.t < tEnd && h.t <= w.range) { tEnd = h.t; tgt = { e, head: h.head }; }
      }
      const end = new THREE.Vector3(ox + dx * tEnd, oy + dy * tEnd, oz + dz * tEnd);
      if (this.mode === 'duel' && p === 0) this.net.send({ t: 'shot', sid: a.sid, w: w.id, ox: +mz.x.toFixed(2), oy: +mz.y.toFixed(2), oz: +mz.z.toFixed(2), ex: +end.x.toFixed(2), ey: +end.y.toFixed(2), ez: +end.z.toFixed(2) }, a.id);
      if (p < 3 || w.pellets === 1) this.fx.tracer(mz, end, isP ? 0xfff2b0 : 0xffd9a0);
      if (tgt) {
        const fall = 1 - 0.4 * clamp(tEnd / w.range, 0, 1);
        const dmg = w.dmg * fall * (tgt.head ? (w.id === 'sniper' ? 3 : 1.9) : 1) * a.dmgMul;
        this.fx.burst(end, tgt.e.zombie ? 0x4ade80 : 0xdc2626, tgt.head ? 7 : 4, 3.5);
        anyHit = true; anyHead = anyHead || tgt.head;
        if (this.mode === 'duel') { const k = hits.get(tgt.e) || { rays: [], o: [ox, oy, oz], h: 0 }; k.rays.push([+dx.toFixed(4), +dy.toFixed(4), +dz.toFixed(4)]); if (tgt.head) k.h++; hits.set(tgt.e, k); }
        else this.damage(tgt.e, dmg, a, tgt.head, w);
      } else if (wh) {
        this.fx.burst(end, PALETTE[wh.id] || 0x999999, 3, 2.6, 1.5, 0.07, 0.45);
      }
    }
    for (const [e, k] of hits) this.netHit(a, e, w, k);
    if (isP && anyHit) { this.stats.hits++; if (anyHead) this.stats.heads++; }
    a.av.doFlash(); a.av.swing = 0.12;
    this.soundAt(w.id, a.pos, isP ? 1 : 0.85);
    if (isP) {
      this.kick = Math.min(1, this.kick + 0.5); this.vmFlashT = 0.045; this.vmFlash.visible = true;
      const kk = w.kick * (a.ads ? 0.6 : 1); a.pitch += kk * (0.7 + Math.random() * 0.6); a.yaw += (Math.random() - 0.5) * kk * 0.7; this.recoilAcc += kk; this.shake = Math.max(this.shake, w.kick * 6);
    }
    return true;
  }
  netHit(a, e, w, k) {
    this.net.send({ t: 'hit', sid: a.sid, v: e.id, w: w.id, o: k.o.map((n) => +n.toFixed(3)), rays: k.rays, m: a.dmgMul < 1 ? a.dmgMul : 1 }, a.id);
    if (a.isPlayer) { const hm = $('hitm'); hm.className = k.h ? 'head on' : 'on'; clearTimeout(this._hm); this._hm = setTimeout(() => (hm.className = ''), 130); sfx(k.h ? 'head' : 'hit'); }
  }
  netHp(m) {
    const v = this.byId.get(m.id), att = this.byId.get(m.by); if (!v || !v.alive) return;
    v.hp = m.hp;
    if (v.isPlayer) { this.hurtT = 0.45; this.shake = Math.max(this.shake, 0.4); sfx('hurt'); }
    if (m.hp <= 0) { v.hp = 0; this.kill(v, att, m.head, WEAPONS[m.w]); }
  }
  netMsg(m) {
    const D = this.duel;
    switch (m.t) {
      case 'st': { const a = this.byId.get(m.id); if (!a || a.isPlayer || !a.alive) return; if (m.hid) { a.hidden = true; a.av.root.visible = false; return; } if (a.hidden) { a.hidden = false; a.av.root.visible = true; a.pos.x = m.x; a.pos.y = m.y; a.pos.z = m.z; } a.tgt = m; if (m.w && a.weapon && a.weapon.id !== m.w) { const i = a.inv.findIndex((x) => x.id === m.w); if (i >= 0) { a.cur = i; this.syncWeaponVisual(a); } } break; }
      case 'shot': { const a = this.byId.get(m.id); if (!a || a.isPlayer) return; if (WEAPONS[m.w] && WEAPONS[m.w].type === 'melee') { a.av.swing = 0.25; this.soundAt('knife', a.pos); break; } a.av.doFlash(); a.av.swing = 0.12; this.fx.tracer(new THREE.Vector3(m.ox, m.oy, m.oz), new THREE.Vector3(m.ex, m.ey, m.ez), 0xffd9a0); this.soundAt(m.w, a.pos, 0.9); break; }
      case 'hp': this.netHp(m); break;
      case 'fix': { const P = this.player; P.pos.set(m.x, m.y, m.z); P.vel.set(0, 0, 0); break; }
      case 'kick': this.endWith({ win: false, title: '대전에서 제외됐어요', sub: '비정상적인 플레이가 감지되었습니다 (' + (m.reason || '') + ')', coins: 0, xp: 0, rows: [], mode: 'duel', practice: true }); break;
      case 'round': {
        D.round = m.n; D.score = m.score; D.live = false; this.frozen = 999; D.time = 90;
        for (const a of this.actors) {
          const sp = m.spawns[a.id]; if (!sp) continue;
          a.alive = true; a.hp = a.maxHp; a.deadT = 0; a.av.root.rotation.x = 0; a.tgt = null; a.hidden = false; a.av.root.visible = true;
          this.spawnAt(a, sp[0], sp[1]); a.yaw = sp[2]; a.pitch = 0; this.giveLoadout(a, a.lo); a.invuln = 0;
          if (a.ai) { a.ai.target = null; a.ai.last = null; }
          if (a.isPlayer) { $('deathmsg').classList.remove('on'); this.kick = 0; this.deathInfo = null; }
        }
        this.bannerShow('라운드 ' + m.n, D.wins + '라운드를 먼저 이기면 승리', m.cd * 1000 - 300); break;
      }
      case 'live': D.live = true; D.time = m.time; this.frozen = 0; this.bannerShow('시작!', '', 900); break;
      case 'rend': { D.live = false; D.score = m.score; const t = D.init.team; this.frozen = 999; this.bannerShow(m.w < 0 ? '무승부' : m.w === t ? '라운드 승리' : '라운드 패배', m.score[t] + ' : ' + m.score[1 - t], 3000); sfx(m.w === t ? 'win' : 'lose'); break; }
      case 'left': { const a = this.byId.get(m.id); if (a) { this.toast(a.realName + ' 님이 나갔습니다'); a.alive = false; a.hp = 0; a.deadT = 9; a.av.root.visible = false; } break; }
      case 'end': this.finishDuel(m); break;
      case 'abort': this.endWith({ win: false, title: '대전이 취소됐어요', sub: '상대가 입장하지 않았습니다', coins: 0, xp: 0, rows: [], mode: 'duel', practice: true }); break;
      case 'closed': if (!this.over) this.endWith({ win: false, title: '연결이 끊겼어요', sub: '서버와의 연결이 종료되었습니다', coins: 0, xp: 0, rows: [], mode: 'duel', practice: true }); break;
    }
  }
  finishDuel(m) {
    const D = this.duel, my = D.init.team, win = m.winner === my, P = this.player, prac = !!this.opts.practice;
    const r = m.rating && m.rating[D.init.you];
    const coins = prac ? (win ? 40 : 10) : (win ? 120 : 40), xp = prac ? (win ? 40 : 15) : (win ? 100 : 35);
    this.endWith({ win, title: win ? '승리' : '패배', sub: (m.forfeit ? '상대가 떠났어요 · ' : '') + m.score[my] + ' : ' + m.score[1 - my], coins, xp, rows: [['킬', P.kills], ['데스', P.deaths], ['헤드샷', this.stats.heads]], mode: 'duel', rating: r, practice: prac });
  }
  zombieHit(z, t) {
    z.av.swing = 0.25; this.damage(t, z.zdmg, z, false, null);
  }
  damage(v, dmg, att, head, w) {
    if (!v.alive || this.over || v.invuln > 0) return;
    v.hp -= dmg; v.lastHit = att;
    if (v.isPlayer) { this.hurtT = 0.45; this.shake = Math.max(this.shake, 0.4); sfx('hurt'); const el = $('dmgfx'); el.style.opacity = '1'; }
    if (att && att.isPlayer) {
      const hm = $('hitm'); hm.className = head ? 'head on' : 'on'; clearTimeout(this._hm); this._hm = setTimeout(() => (hm.className = ''), 130);
      sfx(head ? 'head' : (v.zombie ? 'zhit' : 'hit'));
    }
    if (v.hp <= 0) this.kill(v, att, head, w);
  }
  kill(v, att, head, w) {
    v.alive = false; v.hp = 0; v.deaths++; v.deadT = 0; v.ads = false;
    const bp = new THREE.Vector3(v.pos.x, v.pos.y + 1, v.pos.z);
    this.fx.burst(bp, v.zombie ? 0x4ade80 : (v.color || 0xdc2626), 14, 5, 2, 0.14, 0.9);
    if (att && att !== v && att.team !== v.team) att.kills++;
    const wn = w ? w.name : '공격';
    const col = (a) => (a.isPlayer ? '#2563eb' : (a.team === 0 && this.mode !== 'gungame' ? '#3b82f6' : '#ef4444'));
    if (att && !v.zombie) this.feed(`<b style="color:${col(att)}">${att.name}</b> <i>${head ? '◎' : '›'}</i> ${wn} <b style="color:${col(v)}">${v.name}</b>`);
    if (att && att.isPlayer) { sfx('kill'); this.flashKill(); }
    if (v.isPlayer) { this.deathInfo = att; v.respawnT = this.mode === 'tdm' ? 3 : 2.5; $('deathmsg').classList.add('on'); }
    else if (!v.zombie && !(this.mode === 'zombie')) v.respawnT = this.mode === 'gungame' ? 2.5 : 4;
    this.onKill(v, att, w);
  }
  flashKill() { const e = $('killflash'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  onKill(v, att, w) {
    if (this.mode === 'tdm') { if (att && att !== v && att.team !== v.team) this.score[att.team]++; }
    else if (this.mode === 'gungame') {
      if (att && att !== v && att.team !== v.team) {
        if (w && w.id === 'knife' && v.level > 0) { v.level--; this.gungameWeapon(v); if (v.isPlayer) this.toast('검에 당해 1단계 강등!'); }
        att.level++;
        if (att.level >= GG_ORDER.length) { this.finishGG(att); return; }
        this.gungameWeapon(att);
        if (att.isPlayer) this.toast(`진급! ${att.level + 1}/${GG_ORDER.length} · ${att.weapon.name}`);
      }
    } else if (this.mode === 'zombie') {
      if (v.zombie) { this.zKills++; if (att && att.isPlayer) { /* 점수 */ } }
      else if (v.isPlayer) this.finishZombie();
    }
  }
  gungameWeapon(a) { this.giveLoadout(a, [GG_ORDER[Math.min(a.level, GG_ORDER.length - 1)]]); a.cool = 0.4; }

  // ---------------- 업데이트 ----------------
  update(dt, input) {
    if (this.paused) return;
    dt = Math.min(dt, 0.05); this.t += dt;
    const P = this.player;
    if (this.frozen > 0) { this.frozen -= dt; }
    if (this.mode === 'tdm' || this.mode === 'gungame') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0 && !this.over) this.timeUp();
    }
    if (this.net && this.net.tick) this.net.tick(dt);
    this.updatePlayer(dt, input);
    for (const a of this.actors) {
      if (a.remote && a.tgt) { const k = Math.min(1, dt * 14), t = a.tgt, px = a.pos.x, pz = a.pos.z; a.pos.x += (t.x - a.pos.x) * k; a.pos.y += (t.y - a.pos.y) * k; a.pos.z += (t.z - a.pos.z) * k; let dy = t.yaw - a.yaw; while (dy > Math.PI) dy -= 6.2832; while (dy < -Math.PI) dy += 6.2832; a.yaw += dy * k; a.pitch += (t.pitch - a.pitch) * k; a.moveSpeed = Math.hypot(a.pos.x - px, a.pos.z - pz) / Math.max(dt, 0.001); }
      if (a.invuln > 0) a.invuln -= dt;
      if (a.cool > 0) a.cool -= dt;
      if (a.reloadT > 0) { a.reloadT -= dt; if (a.reloadT <= 0) { const w = a.weapon; if (w && w.type === 'gun') a.ammo[a.cur] = w.mag; } }
      if (a.isBot && a.alive && !this.over && this.frozen <= 0) thinkBot(this, a, dt);
      else if (a.isBot && a.alive) moveActor(this.world, a, dt, { wx: 0, wz: 0, speed: 0 });
      if (!a.alive) {
        a.deadT += dt;
        if (a.isPlayer || a.isBot) {
          moveActor(this.world, a, dt, { wx: 0, wz: 0, speed: 0 });
          if (!a.zombie) { a.respawnT -= dt; if (a.respawnT <= 0 && !this.over && this.canRespawn(a)) this.respawn(a); }
        }
      }
      // 용암·추락
      if (a.alive && (a.pos.y < -8)) this.damage(a, 999, null, false, null);
    }
    // 죽은 좀비 정리
    for (let i = this.actors.length - 1; i >= 0; i--) { const z = this.actors[i]; if (z.zombie && !z.alive && z.deadT > 1.6) { this.scene.remove(z.av.root); this.actors.splice(i, 1); } }
    this.modeUpdate(dt);
    this.syncModels(dt);
    this.fx.update(dt);
    if (this.world.dirty.size) this.world.flush();
    for (const c of this.clouds) { c.position.x += dt * 0.8; if (c.position.x > 150) c.position.x = -90; }
    this.updateCamera(dt);
    this.updateHud(dt);
  }
  canRespawn(a) { if (this.mode === 'zombie' || this.mode === 'duel') return false; return true; }
  respawn(a) {
    a.alive = true; a.hp = a.maxHp; a.deadT = 0; a.invuln = 2; a.vel.set(0, 0, 0);
    if (this.mode === 'tdm') this.teamSpawn(a); else if (this.mode === 'gungame') { this.farSpawn(a); this.gungameWeapon(a); }
    else if (this.mode === 'obby') this.respawnObby();
    if (this.mode === 'tdm') { const l = this.playerLoadout; if (a.isPlayer) this.giveLoadout(a, this.playerLoadout()); else this.giveLoadout(a, this.botLoadout()); }
    if (a.isPlayer) { $('deathmsg').classList.remove('on'); this.kick = 0; }
    a.av.root.rotation.x = 0;
    if (a.ai) { a.ai.target = null; a.ai.last = null; }
  }

  updatePlayer(dt, input) {
    const P = this.player, k = input.keys, ms = input.mouse;
    // 시점
    const fovF = this.cam.fov / this.settings.fov;
    const sens = 0.0021 * this.settings.sens * (this.adsT > 0.5 ? fovF * 1.1 : 1);
    if (P.alive || this.mode === 'build') {
      P.yaw -= input.dx * sens; P.pitch = clamp(P.pitch - input.dy * sens, -1.52, 1.52);
    }
    input.dx = input.dy = 0;
    // 반동 회복
    if (!ms.left && this.recoilAcc > 0) { const r = Math.min(this.recoilAcc, dt * 0.35); P.pitch -= r; this.recoilAcc -= r; }
    if (!P.alive) return;
    let f = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), s = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const jy = input.joy;
    if (jy && (jy.x || jy.y)) { f = clamp(f - jy.y, -1, 1); s = clamp(s + jy.x, -1, 1); }
    const joySprint = !!jy && -jy.y > 0.85 && this.mode !== 'build';
    const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    let wx = f * -sy + s * cy, wz = f * -cy + s * -sy; const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
    const w = P.weapon;
    P.ads = !!ms.right && !!w && w.type === 'gun' && this.mode !== 'build' && P.reloadT <= 0;
    let speed = 5.5;
    if (this.mode === 'build') speed = k.ControlLeft ? 18 : 9;
    else if (((k.ShiftLeft && f > 0) || joySprint) && !P.ads) speed = 7.8;
    if (P.ads) speed *= 0.6; if (w && w.id === 'knife') speed *= 1.1;
    const frozen = this.frozen > 0 || this.over;
    moveActor(this.world, P, dt, {
      wx: frozen ? 0 : wx, wz: frozen ? 0 : wz, speed, jump: !frozen && k.Space, fly: this.mode === 'build',
      vy: this.mode === 'build' ? ((k.Space ? 1 : 0) - (k.ShiftLeft ? 1 : 0)) : 0,
    });
    if (P.justJumped) { P.justJumped = false; sfx('jump'); }
    this.bob += dt * P.moveSpeed * 1.9;
    if (this.mode === 'build') { this.buildUpdate(dt, input); return; }
    if (w) {
      if (frozen) { input.mouse.pressed = false; }
      else if (w.type === 'melee') { if (ms.left || ms.pressed) this.fire(P); }
      else if (w.auto ? ms.left : ms.pressed) this.fire(P);
      if (input.pressR) this.reload(P);
    }
    ms.pressed = false; input.pressR = false;
    if (input.slot >= 0) { this.equip(P, input.slot); input.slot = -1; }
    if (input.wheel) { const n = P.inv.length; if (n > 1) this.equip(P, (P.cur + (input.wheel > 0 ? 1 : n - 1)) % n); input.wheel = 0; }
  }

  syncModels(dt) {
    for (const a of this.actors) {
      const r = a.av.root; r.position.set(a.pos.x, a.pos.y, a.pos.z); r.rotation.y = a.yaw;
      if (a.alive) {
        r.rotation.x = 0;
        a.av.animate(dt, a.moveSpeed, a.pitch, true);
        if (a.isPlayer && !this.tps) r.visible = false; else if (a.isPlayer) r.visible = true;
      } else {
        const fall = Math.min(1, a.deadT * 3.5);
        r.rotation.x = -fall * 1.45; a.av.animate(dt, 0, 0, false);
        if (a.isPlayer) r.visible = this.tps;
      }
    }
  }

  updateCamera(dt) {
    const P = this.player, cam = this.cam, w = P.weapon;
    // FOV
    const base = this.settings.fov;
    const z = w && P.ads ? (w.zoom || 1.3) : 1;
    const tf = base / z;
    cam.fov += (tf - cam.fov) * Math.min(1, dt * 14); cam.updateProjectionMatrix();
    this.adsT += ((P.ads ? 1 : 0) - this.adsT) * Math.min(1, dt * 14);
    const scoped = w && w.id === 'sniper' && this.adsT > 0.85 && !this.tps;
    $('scope').classList.toggle('on', !!scoped);
    this.vm.visible = !this.tps && P.alive && !scoped && this.mode !== 'build';
    this.shake = Math.max(0, this.shake - dt * 3);
    let ex = P.pos.x, ey = P.pos.y + EYE + P.eyeOff, ez = P.pos.z;
    let pitch = P.pitch, yaw = P.yaw, roll = 0;
    if (!P.alive) {
      const k = this.deathInfo && this.deathInfo !== P ? this.deathInfo : null;
      ey = P.pos.y + 0.5 + Math.min(1, P.deadT * 2) * -0.0; roll = Math.min(0.9, P.deadT * 3);
      if (k) { const dx = k.pos.x - P.pos.x, dz = k.pos.z - P.pos.z; yaw = Math.atan2(-dx, -dz); pitch = 0.2; }
    }
    const sh = this.shake;
    if (this.tps && P.alive) {
      const f = this.fwd(P); const d = 3.4;
      let ox = -f[0] * d, oy = -f[1] * d + 0.5, oz = -f[2] * d;
      const len = Math.hypot(ox, oy, oz);
      const hit = this.world.raycast(ex, ey, ez, ox / len, oy / len, oz / len, len + 0.3);
      const k = hit ? Math.max(0.3, (hit.dist - 0.3) / len) : 1;
      cam.position.set(ex + ox * k + Math.cos(yaw) * 0.5, ey + oy * k, ez + oz * k - Math.sin(yaw) * 0.5);
    } else cam.position.set(ex + (Math.random() - 0.5) * sh * 0.03, ey + (Math.random() - 0.5) * sh * 0.03, ez);
    cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, yaw, roll);
    // 뷰모델 움직임
    if (this.vm.visible) {
      const bobA = Math.min(1, P.moveSpeed / 5.5) * (P.onGround ? 1 : 0.2);
      this.kick = Math.max(0, this.kick - dt * 7);
      this.vmSwing = Math.max(0, this.vmSwing - dt);
      this.vmDip = Math.max(0, (this.vmDip || 0) - dt);
      const a = this.adsT;
      const bx = 0.27 * (1 - a), by = -0.25 + 0.08 * a, bz = -0.5 + 0.1 * a;
      const dip = this.vmDip > 0 ? Math.sin(Math.min(1, this.vmDip / Math.max(0.4, P.weapon ? P.weapon.reload : 1)) * Math.PI) * 0.18 : 0;
      this.vm.position.set(bx + Math.sin(this.bob) * 0.012 * bobA * (1 - a), by + Math.abs(Math.cos(this.bob)) * 0.012 * bobA * (1 - a) - dip, bz + this.kick * 0.07);
      this.vm.rotation.set(this.kick * 0.1 + dip * 1.5 + (P.weapon && P.weapon.type === 'melee' ? -this.vmSwing * 6 : 0), (P.weapon && P.weapon.type === 'melee' ? this.vmSwing * 4 : 0), 0);
      if (this.vmFlashT > 0) { this.vmFlashT -= dt; if (this.vmFlashT <= 0) this.vmFlash.visible = false; }
    }
    $('dmgfx').style.opacity = String(Math.max(0, this.hurtT * 1.8)); this.hurtT = Math.max(0, this.hurtT - dt);
  }

  // ---------------- 모드 업데이트 ----------------
  modeUpdate(dt) {
    const P = this.player, m = this.mode;
    if (m === 'tdm') {
      if (!this.over && Math.max(this.score[0], this.score[1]) >= this.scoreLimit) this.finishTDM();
    } else if (m === 'duel' && !this.over) {
      const D = this.duel; if (D.live) D.time = Math.max(0, D.time - dt);
      this.stSend -= dt;
      if (this.stSend <= 0 && P.alive) { this.stSend = 0.066; const f = (v) => +v.toFixed(2); this.net.send({ t: 'st', x: f(P.pos.x), y: f(P.pos.y), z: f(P.pos.z), yaw: f(P.yaw), pitch: f(P.pitch), w: P.weapon ? P.weapon.id : null }); }
      if (this.opts.practice && this.stSend2 === undefined) this.stSend2 = 0;
      if (this.opts.practice) { this.stSend2 -= dt; if (this.stSend2 <= 0) { this.stSend2 = 0.066; const f = (v) => +v.toFixed(2); for (const b of this.actors) if (b.isBot && b.alive) this.net.send({ t: 'st', x: f(b.pos.x), y: f(b.pos.y), z: f(b.pos.z), yaw: f(b.yaw), pitch: f(b.pitch), w: b.weapon ? b.weapon.id : null }, b.id); } }
    } else if (m === 'zombie' && !this.over) this.zombieUpdate(dt);
    else if (m === 'obby' && !this.over) {
      if (this.frozen <= 0) this.runT += dt;
      if (P.alive && (P.onLava || P.pos.y < 1)) { this.falls++; this.respawnObby(); sfx('hurt'); }
      const cps = this.world.meta.checkpoints;
      for (let i = this.cpIdx + 1; i < cps.length; i++) {
        const c = cps[i];
        if (Math.hypot(P.pos.x - c[0], P.pos.z - c[2]) < 2.6 && Math.abs(P.pos.y - c[1]) < 2.2) { this.cpIdx = i; sfx('check'); this.toast(`체크포인트 ${i}/${cps.length - 1}`); this.fx.burst(new THREE.Vector3(c[0], c[1] + 1, c[2]), 0x4ade80, 14, 5, 3); }
      }
      const f = this.world.meta.finish;
      if (f && Math.hypot(P.pos.x - f[0], P.pos.z - f[2]) < 3 && Math.abs(P.pos.y - f[1]) < 2.5) this.finishObby();
    }
  }
  respawnObby() {
    const P = this.player, c = this.world.meta.checkpoints[this.cpIdx];
    P.alive = true; P.pos.set(c[0] + 0.5, c[1], c[2] + 0.5); P.vel.set(0, 0, 0); P.onGround = true;
  }
  timeUp() {
    if (this.over) return;
    if (this.mode === 'tdm') this.finishTDM(true);
    else if (this.mode === 'gungame') { let best = this.actors[0]; for (const a of this.actors) if (a.level > best.level || (a.level === best.level && a.kills > best.kills)) best = a; this.finishGG(best); }
  }

  // 좀비
  zombieUpdate(dt) {
    const P = this.player;
    const zs = this.actors.filter((a) => a.zombie && a.alive).length;
    if (!this.waveActive) {
      this.interT -= dt;
      if (this.interT <= 0) {
        this.wave++; this.waveActive = true; this.toSpawn = 6 + this.wave * 4; this.spawnT = 0;
        this.bannerShow(`웨이브 ${this.wave}`, `좀비 ${this.toSpawn}마리가 몰려옵니다`, 2400); sfx('wave');
      }
    } else {
      this.spawnT -= dt;
      if (this.toSpawn > 0 && this.spawnT <= 0 && zs < 14) { this.spawnZombie(); this.toSpawn--; this.spawnT = Math.max(0.35, 1.1 - this.wave * 0.06); }
      if (this.toSpawn <= 0 && zs === 0) {
        this.waveActive = false; this.interT = 8;
        if (P.alive) { P.hp = P.maxHp; for (let i = 0; i < P.inv.length; i++) P.ammo[i] = P.inv[i].mag || 0; }
        for (const a of this.actors) if (a.ally && a.alive) { a.hp = a.maxHp; a.ammo[0] = a.inv[0].mag; }
        this.bannerShow(`웨이브 ${this.wave} 돌파`, '체력과 탄약을 채웠습니다', 2400); sfx('win');
      }
    }
  }
  spawnZombie() {
    const P = this.player; let x, z, y = 0;
    for (let i = 0; i < 25; i++) {
      x = 3 + Math.random() * (SX - 6); z = 3 + Math.random() * (SZ - 6);
      if (Math.hypot(x - P.pos.x, z - P.pos.z) < 24) continue;
      y = this.world.standY(x, z, 8); if (y > 0 && !collides(this.world, x, y, z)) break; y = 0;
    }
    if (!y) return;
    const wv = this.wave, r = Math.random();
    let type = 'normal', hp = 40 + wv * 9, speed = 2.7 + Math.min(wv * 0.2, 2) + Math.random() * 0.6, dmg = 9 + wv * 1.5, scale = 1, skin = 0x7ab86a;
    if (wv >= 3 && r < 0.18) { type = 'fast'; hp *= 0.55; speed *= 1.55; scale = 0.88; skin = 0xa3d977; }
    else if (wv >= 4 && r < 0.3) { type = 'tank'; hp *= 3.2; speed *= 0.75; dmg *= 1.7; scale = 1.35; skin = 0x4d7c3f; }
    const zb = this.makeActor({ name: '좀비', team: 1, isBot: true, zombie: true, ai: newAI('zombie'), hp, maxHp: hp, speedMul: speed / 4.8, scale, zdmg: dmg, color: skin },
      { skin, shirt: [0x6b7280, 0x7c5a3a, 0x475569][(Math.random() * 3) | 0], pants: 0x3f3f46, mood: 'zombie', zombie: true });
    zb.pos.set(x, y, z); zb.onGround = true; zb.yaw = Math.random() * 6.28;
  }

  // ---------------- 만들기 ----------------
  buildUpdate(dt, input) {
    const P = this.player, ms = input.mouse;
    if (input.slot >= 0) { this.selColor = Math.min(BUILD_COLORS.length - 1, input.slot); input.slot = -1; this.buildBar(); }
    if (input.wheel) { this.selColor = (this.selColor + (input.wheel > 0 ? 1 : BUILD_COLORS.length - 1)) % BUILD_COLORS.length; input.wheel = 0; this.buildBar(); }
    const f = this.fwd(P); const ox = P.pos.x, oy = P.pos.y + EYE, oz = P.pos.z;
    const h = this.world.raycast(ox, oy, oz, f[0], f[1], f[2], 9);
    this.sel = h;
    if (h) { this.selBox.visible = true; this.selBox.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5); } else this.selBox.visible = false;
    if (ms.pressed && h) {
      if (input.btn === 0) { if (h.y > 0 && this.world.get(h.x, h.y, h.z)) { this.world.set(h.x, h.y, h.z, 0); sfx('break'); this.fx.burst(new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5), PALETTE[h.id] || 0x999999, 6, 3); this.changed = true; } }
      else if (input.btn === 2) {
        const x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz;
        if (this.world.inb(x, y, z) && !this.world.get(x, y, z)) {
          const hit = Math.abs(P.pos.x - (x + 0.5)) < 0.8 && Math.abs(P.pos.z - (z + 0.5)) < 0.8 && y + 1 > P.pos.y && y < P.pos.y + 1.8;
          if (!hit) { this.world.set(x, y, z, BUILD_COLORS[this.selColor]); sfx('place'); this.changed = true; }
        }
      }
    }
    ms.pressed = false;
  }
  buildBar() {
    const el = $('buildbar'); if (!el.dataset.init) {
      el.dataset.init = '1';
      el.innerHTML = BUILD_COLORS.map((id, i) => `<div class="sw" data-i="${i}" style="background:#${PALETTE[id].toString(16).padStart(6, '0')}"><span>${i < 9 ? i + 1 : i === 9 ? 0 : ''}</span></div>`).join('');
    }
    [...el.children].forEach((c, i) => c.classList.toggle('on', i === this.selColor));
  }
  saveWorld() { this.app.saveCustomWorld(this.world); this.changed = false; this.toast('내 월드를 저장했습니다'); }
  exportCode() { return this.world.encode(); }
  importCode(code) { this.world.decode(code.trim()); this.world.flush(); for (let i = 0; i < 16; i++) this.world.dirty.add(i); this.world.flush(); this.changed = true; }
  resetFlat() { const f = mapFlat(); this.world.data.set(f.data); for (let i = 0; i < 16; i++) this.world.dirty.add(i); this.world.flush(); this.changed = true; }

  // ---------------- 종료 ----------------
  endWith(res) {
    if (this.over) return; this.over = true;
    res.stats = this.stats;
    $('deathmsg').classList.remove('on');
    sfx(res.win ? 'win' : 'lose');
    setTimeout(() => this.app.onMatchEnd(res, this), 1400);
    this.bannerShow(res.win ? '승리!' : '경기 종료', '', 1500);
  }
  finishTDM(timeUp) {
    const win = this.score[0] > this.score[1], draw = this.score[0] === this.score[1], P = this.player;
    const coins = Math.round(P.kills * 6 + (win ? 120 : draw ? 50 : 30)), xp = P.kills * 10 + (win ? 100 : 40);
    this.endWith({ win, title: win ? '승리' : draw ? '무승부' : '패배', sub: `${this.score[0]} : ${this.score[1]}`, coins, xp, rows: [['킬', P.kills], ['데스', P.deaths], ['헤드샷', this.stats.heads]], mode: this.customPlay ? 'custom' : 'tdm' });
  }
  finishGG(winner) {
    const P = this.player, win = winner === P;
    const coins = Math.round(P.level * 25 + (win ? 200 : 20)), xp = P.level * 15 + (win ? 120 : 30);
    this.endWith({ win, title: win ? '1등 달성' : `${winner.name} 우승`, sub: `내 단계 ${Math.min(P.level + 1, GG_ORDER.length)}/${GG_ORDER.length}`, coins, xp, rows: [['킬', P.kills], ['데스', P.deaths], ['도달 무기', WEAPONS[GG_ORDER[Math.min(P.level, GG_ORDER.length - 1)]].name]], mode: 'gungame' });
  }
  finishZombie() {
    const P = this.player, w = Math.max(0, this.wave - (this.waveActive ? 1 : 0));
    const coins = w * 30 + this.zKills * 2 + 10, xp = this.zKills * 8 + w * 30;
    this.endWith({ win: w >= 5, title: `웨이브 ${this.wave}에서 쓰러짐`, sub: `좀비 ${this.zKills}마리 처치`, coins, xp, rows: [['최고 웨이브', this.wave], ['처치', this.zKills]], mode: 'zombie', best: this.wave });
  }
  finishObby() {
    const t = this.runT; const first = !this.app.save.obbyBest;
    const coins = first ? 200 : 40, xp = 80;
    this.endWith({ win: true, title: '완주!', sub: `기록 ${fmtTime2(t)}`, coins, xp, rows: [['시간', fmtTime2(t)], ['추락', this.falls]], mode: 'obby', best: t });
  }

  // ---------------- HUD ----------------
  updateHudStatic() {
    const m = this.mode;
    $('hud').dataset.mode = m;
    $('topscore').style.display = (m === 'tdm' || m === 'gungame' || m === 'zombie' || m === 'obby' || m === 'duel') ? '' : 'none';
    $('buildbar').style.display = m === 'build' ? 'flex' : 'none';
    $('buildhelp').style.display = m === 'build' ? '' : 'none';
    $('vitals').style.display = (m === 'build' || m === 'obby') ? 'none' : '';
    $('ammobox').style.display = (m === 'build' || m === 'obby') ? 'none' : '';
    $('cross').style.display = m === 'build' ? 'none' : '';
    $('feed').innerHTML = ''; $('deathmsg').classList.remove('on'); $('scope').classList.remove('on');
    $('crossdot').style.display = m === 'build' ? '' : 'none';
    if (m === 'build') this.buildBar();
  }
  updateHud(dt) {
    const P = this.player, m = this.mode;
    $('hpfill').style.width = clamp(P.hp / P.maxHp * 100, 0, 100) + '%';
    $('hptext').textContent = Math.max(0, Math.ceil(P.hp));
    $('hpfill').classList.toggle('low', P.hp / P.maxHp < 0.3);
    const w = P.weapon;
    if (w) {
      $('wname').textContent = w.name;
      $('ammoCur').textContent = w.type === 'gun' ? (P.reloadT > 0 ? '재장전' : P.ammo[P.cur]) : '∞';
      $('ammoMax').textContent = w.type === 'gun' ? '/ ' + w.mag : '';
      $('ammoCur').classList.toggle('low', w.type === 'gun' && P.ammo[P.cur] <= Math.ceil(w.mag * 0.25));
    }
    $('slots').innerHTML = P.inv.length > 1 ? P.inv.map((x, i) => `<span class="${i === P.cur ? 'on' : ''}"><em>${i + 1}</em>${x.name}</span>`).join('') : '';
    const ts = $('topscore');
    if (m === 'tdm') ts.innerHTML = `<div class="sc a">${this.score[0]}</div><div class="mid"><small>${this.scoreLimit}킬 승리</small><b>${fmtTime(this.timeLeft)}</b></div><div class="sc b">${this.score[1]}</div>`;
    else if (m === 'duel') { const D = this.duel, t = D.init.team; ts.innerHTML = `<div class="sc a">${D.score[t]}</div><div class="mid"><small>라운드 ${D.round} · ${D.wins}선승</small><b>${fmtTime(D.live ? D.time : 90)}</b></div><div class="sc b">${D.score[1 - t]}</div>`; this.updateTags(); }
    else if (m === 'gungame') ts.innerHTML = `<div class="mid wide"><small>내 무기 단계</small><b>${Math.min(P.level + 1, GG_ORDER.length)} / ${GG_ORDER.length}</b><small>${fmtTime(this.timeLeft)}</small></div>`;
    else if (m === 'zombie') { const z = this.actors.filter((a) => a.zombie && a.alive).length + (this.toSpawn || 0); ts.innerHTML = `<div class="mid wide"><small>${this.waveActive ? '남은 좀비 ' + z : '다음 웨이브 ' + Math.ceil(this.interT) + '초'}</small><b>웨이브 ${this.wave}</b><small>처치 ${this.zKills}</small></div>`; }
    else if (m === 'obby') ts.innerHTML = `<div class="mid wide"><small>체크포인트 ${this.cpIdx}/${this.world.meta.checkpoints.length - 1}</small><b>${fmtTime2(this.runT)}</b><small>추락 ${this.falls}</small></div>`;
    if (!P.alive && m !== 'obby') { const sec = Math.max(0, Math.ceil(P.respawnT)); $('deathmsg').innerHTML = m === 'zombie' ? '<b>쓰러졌습니다</b>' : m === 'duel' ? '<b>처치당했습니다</b><span>다음 라운드를 기다리는 중</span>' : `<b>${this.deathInfo && this.deathInfo !== P ? this.deathInfo.name + ' 에게 처치당함' : '처치당했습니다'}</b><span>${sec}초 후 부활</span>`; }
    // 스코어보드
    if (this.app.input.keys.Tab) { this._sbT = (this._sbT || 0) - dt; if (this._sbT <= 0) { this._sbT = 0.25; this.renderScoreboard(); } $('score').classList.add('on'); } else $('score').classList.remove('on');
    // 십자선 벌어짐
    const sp = (w ? w.spread * 150 : 0) + Math.min(1, P.moveSpeed / 6) * 7 + this.kick * 8;
    $('cross').style.setProperty('--g', (4 + sp * (P.ads ? 0.3 : 1)) + 'px');
    $('cross').style.opacity = this.adsT > 0.85 && w && w.id === 'sniper' ? 0 : 1;
  }
  updateTags() {
    const box = $('tags'), v = new THREE.Vector3();
    for (const a of this.actors) {
      if (a.isPlayer) continue;
      if (!a.tag) { a.tag = document.createElement('div'); a.tag.className = 'tag ' + (a.team === this.player.team ? 'ally' : 'foe'); a.tag.innerHTML = '<span></span><i><b></b></i>'; a.tag.firstChild.textContent = a.realName || a.name; box.appendChild(a.tag); }
      v.set(a.pos.x, a.pos.y + 2.15 * a.scale, a.pos.z).project(this.cam);
      const show = !a.hidden && a.alive && v.z < 1 && Math.abs(v.x) < 1.1 && this.world.los(this.cam.position.x, this.cam.position.y, this.cam.position.z, a.pos.x, a.pos.y + 1.2, a.pos.z) || (a.alive && a.team === this.player.team && v.z < 1);
      a.tag.style.display = show ? '' : 'none';
      if (show) { a.tag.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; a.tag.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; a.tag.lastChild.firstChild.style.width = Math.max(0, a.hp / a.maxHp * 100) + '%'; }
    }
  }
  renderScoreboard() {
    const rows = this.actors.filter((a) => !a.zombie).sort((a, b) => (b.level - a.level) || (b.kills - a.kills));
    const gg = this.mode === 'gungame';
    $('score').innerHTML = `<table><tr><th>이름</th>${gg ? '<th>단계</th>' : ''}<th>킬</th><th>데스</th></tr>${rows.map((a) => `<tr class="${a.isPlayer ? 'me' : ''} t${a.team === 0 && !gg ? 0 : 1}"><td>${a.name}</td>${gg ? `<td>${a.level + 1}</td>` : ''}<td>${a.kills}</td><td>${a.deaths}</td></tr>`).join('')}</table>`;
  }

  dispose() {
    if (this.net) this.net.close(); $('tags').innerHTML = '';
    this.cam.removeFromParent(); this.cam.clear(); this.fx.clear();
    this.world.dispose();
    this.scene.traverse((o) => { if (o.geometry && o.geometry.dispose && !o.geometry.userData?.shared) { /* 공유 지오메트리라 유지 */ } });
    $('scope').classList.remove('on'); $('deathmsg').classList.remove('on'); $('banner').classList.remove('on'); $('score').classList.remove('on');
  }
}
export function fmtTime2(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(1).padStart(4, '0'); }
