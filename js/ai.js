import * as THREE from 'three';
import { angleDiff, clamp, lerp, pick } from './config.js';
import { Car } from './entities.js';

const tmpV = new THREE.Vector3();

function dist2(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }

export class PoliceManager {
  constructor(game) {
    this.game = game;
    this.stars = 0;
    this.units = [];
    this.cops = [];
    this.shells = [];
    this.bombs = [];
    this.ufos = [];
    this.mines = [];
    this.spawnTimer = 1.5;
    this.blockTimer = 9;
    this.airTimer = 8;
    this.ufoTimer = 22;
    this.mineTimer = 10;
    this.killScore = 0;
  }

  setStars(s) { this.stars = Math.max(1, Math.min(9, s)); }

  get playerPos() {
    const g = this.game;
    if (g.playerCar) return g.playerCar;
    if (g.player) return g.player;
    return { x: 0, z: 0 };
  }
  get playerInWater() {
    const p = this.playerPos;
    return this.game.world.isWater(p.x, p.z);
  }

  spawnDirection(dist = 170) {
    const p = this.playerPos;
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2;
      const x = p.x + Math.cos(a) * dist, z = p.z + Math.sin(a) * dist;
      if (!this.game.world.isWater(x, z)) return { x, z, a };
    }
    return { x: p.x + dist, z: p.z, a: 0 };
  }

  spawnUnit(defId, opts = {}) {
    const p = this.spawnDirection(opts.dist || 180);
    return this.game.makeCar(defId, {
      x: opts.x ?? p.x, z: opts.z ?? p.z, heading: opts.heading ?? p.a,
      police: true, ai: opts.ai || 'police', enterable: true,
      healthMul: 1 + Math.max(0, this.stars - 3) * 0.16,
    });
  }

  update(dt, time) {
    const p = this.playerPos;
    const stars = this.stars;
    this.spawnTimer -= dt;
    this.blockTimer -= dt;
    this.airTimer -= dt;
    this.ufoTimer -= dt;
    this.mineTimer -= dt;
    const maxUnits = 2 + Math.floor(stars * 1.5);
    const groundUnits = this.units.filter((u) => !u.destroyed && u.kind !== 'heli' && !u.inWater && u.defId !== 'policeboat');
    if (this.spawnTimer <= 0 && groundUnits.length < maxUnits) {
      this.spawnTimer = Math.max(0.7, 2.6 - stars * 0.2);
      const roll = Math.random();
      if (this.playerInWater) {
        if (stars >= 2) this.spawnBoat();
      } else if (stars >= 7 && roll < 0.22) this.spawnUnit('humvee');
      else if (stars >= 6 && roll < 0.42) this.spawnUnit('tank');
      else if (stars >= 4 && roll < 0.55) this.spawnUnit('swat');
      else if (stars >= 3 && roll < 0.8) this.spawnUnit('interceptor');
      else this.spawnUnit('patrol');
    }
    if (stars >= 2 && this.playerInWater && groundUnits.length < maxUnits && Math.random() < dt * 0.5) this.spawnBoat();
    if (stars >= 3 && this.blockTimer <= 0) {
      this.blockTimer = Math.max(5, 14 - stars);
      this.roadblock();
    }
    if (stars >= 4 && this.airTimer <= 0) {
      this.airTimer = Math.max(9, 20 - stars * 1.4);
      const heli = this.spawnUnit('heli', { dist: 210 });
      heli.altitude = 30;
      heli.y = 30;
      heli.drops = 0;
      this.units.push(heli);
    }
    if (stars >= 6 && this.mineTimer <= 0) {
      this.mineTimer = Math.max(6, 14 - stars);
      this.dropMine();
    }
    if (stars >= 7 && this.ufoTimer <= 0) {
      this.ufoTimer = Math.max(10, 24 - stars * 1.5);
      this.spawnUfo();
    }
    if (stars >= 7 && Math.random() < dt * 0.06 * (stars - 5)) this.spawnBomber();
    this.updateUnits(dt, time, p);
    this.updateCops(dt, p);
    this.updateShells(dt);
    this.updateBombs(dt);
    this.updateUfos(dt, time);
    this.updateMines(dt, p);
    this.units = this.units.filter((u) => !u.destroyed);
  }

  updateUnits(dt, time, p) {
    for (const car of this.units) {
      if (car.destroyed) continue;
      if (car.kind === 'heli') { this.pilotHeli(car, dt, p); continue; }
      if (car.kind === 'boat') { this.pilotBoat(car, dt, p); continue; }
      this.pilotGround(car, dt, p);
    }
  }

  steerTo(car, tx, tz) {
    const desired = Math.atan2(tx - car.x, tz - car.z);
    return clamp(angleDiff(desired, car.heading) * 2.2, -1, 1);
  }

  pilotGround(car, dt, p) {
    const d = dist2(car.x, car.z, p.x, p.z);
    car.aiStuck = car.aiStuck || 0;
    if (car.speed < 2.5) car.aiStuck += dt; else car.aiStuck = Math.max(0, car.aiStuck - dt * 2);
    let input = { throttle: 1, steer: 0 };
    if (car.speed > (car.stats.speed * 0.92)) input.throttle = 0.25;
    const tx = p.x, tz = p.z;
    if (car.aiStuck > 0.9) {
      input.throttle = -1; input.steer = car.aiStuck % 2 < 1 ? -1 : 1;
      if (car.aiStuck > 2.4) car.aiStuck = 0;
    } else {
      input.steer = this.steerTo(car, tx, tz);
      const lookAheadX = car.x + Math.sin(car.heading) * 12, lookAheadZ = car.z + Math.cos(car.heading) * 12;
      if (this.game.world.isWater(lookAheadX, lookAheadZ) && d < 60) { input.throttle = -1; input.steer *= -1; }
      if (d < 26 && car.def.type === 'SWAT') {
        input.throttle = 0.2;
        if (Math.random() < dt * 1.4) this.game.spawnCop({ x: car.x + (Math.random() - 0.5) * 2, z: car.z + (Math.random() - 0.5) * 2 });
      }
    }
    car.update(dt, input, performance.now() / 1000);
    if (car.defId === 'tank' && d < 120 && Math.random() < dt * 0.65) this.fireShell(car, p);
    if (car.enterable && d < 24 && this.game.player && !this.game.playerCar) {
      if (Math.random() < dt * 0.4) this.game.spawnCop({ x: car.x, z: car.z });
    }
  }

  pilotBoat(car, dt, p) {
    const d = dist2(car.x, car.z, p.x, p.z);
    let input = { throttle: 1, steer: this.steerTo(car, p.x, p.z) };
    if (car.speed > car.stats.speed * 0.9) input.throttle = 0.4;
    const nx = car.x + Math.sin(car.heading) * 16, nz = car.z + Math.cos(car.heading) * 16;
    if (!this.game.world.isWater(nx, nz) && d < 120) input.steer = -input.steer;
    car.update(dt, input, performance.now() / 1000);
  }

  pilotHeli(car, dt, p) {
    const d = dist2(car.x, car.z, p.x, p.z);
    car.heading = lerp(car.heading, Math.atan2(p.x - car.x, p.z - car.z), Math.min(1, dt * 1.2));
    const desiredAlt = this.playerInWater ? 22 : 26;
    car.y = lerp(car.y, desiredAlt, Math.min(1, dt * 0.6));
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    let fwd = car.forwardSpeed;
    if (d > 70) fwd = Math.min(car.stats.speed, fwd + 26 * dt);
    else if (d < 40) fwd = Math.max(-8, fwd - 34 * dt);
    car.vx = fx * fwd; car.vz = fz * fwd;
    car.x += car.vx * dt; car.z += car.vz * dt;
    car.airborne = true;
    car.steerVisual = lerp(car.steerVisual, 0, dt);
    car.group.position.set(car.x, car.y + 0.05, car.z);
    car.group.rotation.y = car.heading;
    if (car.group.userData.rotor) car.group.userData.rotor.rotation.y += dt * 26;
    if (car.group.userData.tailRotor) car.group.userData.tailRotor.rotation.x += dt * 30;
    car.drops = car.drops || 0;
    car.dropTimer = (car.dropTimer || 4) - dt;
    if (d < 60 && car.dropTimer <= 0 && car.drops < 3 && !this.playerInWater) {
      car.dropTimer = 6.5; car.drops++;
      this.game.spawnCop({ x: car.x + (Math.random() - 0.5) * 8, z: car.z + (Math.random() - 0.5) * 8 });
      this.game.toast('SWAT wird abgesetzt!', 'warn');
    }
    if (this.stars >= 6 && d < 50 && Math.random() < dt * 1.2) this.fireShell(car, p, true);
    const limit = this.game.world.half - 20;
    car.x = clamp(car.x, -limit, limit); car.z = clamp(car.z, -limit, limit);
  }

  spawnBoat() {
    const p = this.playerPos;
    const options = [];
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 120;
      if (this.game.world.isWater(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d)) options.push({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, a });
    }
    if (!options.length) return null;
    const o = pick(options);
    const boat = this.game.makeCar('policeboat', { x: o.x, z: o.z, heading: o.a, police: true, ai: 'police', enterable: true });
    this.units.push(boat);
    return boat;
  }

  roadblock() {
    const p = this.playerPos;
    const car = this.game.playerCar;
    if (!car) return;
    const dirX = Math.sin(car.heading), dirZ = Math.cos(car.heading);
    const dist = 160 + Math.random() * 60;
    const cx = p.x + dirX * dist, cz = p.z + dirZ * dist;
    if (this.game.world.isWater(cx, cz)) return;
    const heading = car.heading + Math.PI / 2;
    for (let k = -1; k <= 1; k++) {
      const x = cx + Math.cos(heading) * k * 13, z = cz - Math.sin(heading) * k * 13;
      if (this.game.world.isWater(x, z)) continue;
      const unit = this.game.makeCar(k === 0 ? 'swat' : 'patrol', { x, z, heading: car.heading + (k === 0 ? 0 : 0.5), police: true, ai: 'police', parked: k === 0 });
      this.units.push(unit);
    }
    this.game.toast('Straßensperre!', 'warn');
    setTimeout(() => {
      for (let k = 0; k < 2; k++) this.game.spawnCop({ x: cx + (Math.random() - 0.5) * 16, z: cz + (Math.random() - 0.5) * 16 });
    }, 500);
  }

  spawnCop(pos, opts = {}) {
    return this.game.spawnCop(pos, opts);
  }

  updateCops(dt, p) {
    for (const cop of this.game.cops) {
      if (!cop.alive) continue;
      const d = dist2(cop.x, cop.z, p.x, p.z);
      const target = this.game.player || p;
      if (this.game.player) {
        const dx = target.x - cop.x, dz = target.z - cop.z;
        const len = Math.hypot(dx, dz) || 1;
        const sp = cop.speed = d > 26 ? 7.4 : 5;
        cop.x += (dx / len) * sp * dt; cop.z += (dz / len) * sp * dt;
        cop.heading = Math.atan2(dx, dz);
        cop.stride += dt * 11;
        cop.group.position.set(cop.x, 0, cop.z);
        cop.group.rotation.y = cop.heading;
        cop.updateWalk?.(dt);
        if (d < 2.6) {
          cop.attackTimer = (cop.attackTimer || 0) - dt;
          if (cop.attackTimer <= 0) { cop.attackTimer = 0.8; this.game.player.damage(9); this.game.audio?.hit(); this.game.shake(0.16); }
        }
      } else if (this.game.playerCar) {
        cop.shootTimer = (cop.shootTimer || 2) - dt;
        if (d < 38) {
          cop.heading = Math.atan2(p.x - cop.x, p.z - cop.z);
          cop.group.rotation.y = cop.heading;
          if (cop.shootTimer <= 0) {
            cop.shootTimer = 1.1 + Math.random() * 0.7;
            this.game.audio?.shoot();
            this.game.fx.muzzle(cop.x, 1.1, cop.z);
            this.game.playerCar.damage(2.5 + this.stars * 0.4, 'cop');
            this.game.fx.sparks(p.x + (Math.random() - 0.5) * 1.5, 0.9, p.z + (Math.random() - 0.5) * 1.5, 4);
          }
        } else if (d < 160) {
          const dx = p.x - cop.x, dz = p.z - cop.z, len = Math.hypot(dx, dz) || 1;
          cop.x += (dx / len) * 5.6 * dt; cop.z += (dz / len) * 5.6 * dt;
          cop.heading = Math.atan2(dx, dz); cop.stride += dt * 9;
          cop.group.position.set(cop.x, 0, cop.z); cop.group.rotation.y = cop.heading;
        }
      }
      if (d > 320) this.game.removeCop(cop);
    }
  }

  carryCop(cop) { this.cops.push(cop); }

  fireShell(car, p, air = false) {
    const from = new THREE.Vector3(car.x, car.y + (air ? 1 : 1.3), car.z);
    const to = new THREE.Vector3(p.x + (Math.random() - 0.5) * 6, 0.8, p.z + (Math.random() - 0.5) * 6);
    const dir = to.clone().sub(from).normalize();
    const shell = { mesh: null, x: from.x, y: from.y, z: from.z, vx: dir.x * 96, vy: air ? dir.y * 96 : 12, vz: dir.z * 96, life: 4, tank: car };
    shell.mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 1.1), new THREE.MeshLambertMaterial({ color: 0xffcf40, emissive: 0xff6a00, emissiveIntensity: 0.6 }));
    shell.mesh.position.copy(from); this.game.scene.add(shell.mesh);
    this.shells.push(shell);
    this.game.audio?.shoot();
    this.game.fx.muzzle(from.x, from.y, from.z);
  }

  updateShells(dt) {
    const target = this.game.playerCar || this.game.player;
    for (const s of this.shells) {
      s.life -= dt;
      if (!s.vy) { s.vy = -2; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.vy -= 1.5 * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      if (target && dist2(s.x, s.z, target.x, target.z) < 3.2 && Math.abs(s.y - 0.7) < 2.5) {
        target.damage ? target.damage(24, 'shell') : this.game.playerCar?.damage(24, 'shell');
        this.game.fx.explode(s.x, s.y, s.z, 0.9); this.game.audio?.explosion(0.7);
        this.game.shake(0.35); s.life = 0;
      }
      if (s.y < 0.1) { this.game.fx.explode(s.x, 0.2, s.z, 0.55); s.life = 0; }
    }
    for (const s of this.shells) if (s.life <= 0) { this.game.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); }
    this.shells = this.shells.filter((s) => s.life > 0);
  }

  spawnBomber() {
    const p = this.playerPos;
    const a = Math.random() * Math.PI * 2;
    const start = { x: p.x + Math.cos(a) * 500, z: p.z + Math.sin(a) * 500 };
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 14), new THREE.MeshLambertMaterial({ color: 0x5b6470, flatShading: true }));
    const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 1, 5), new THREE.MeshLambertMaterial({ color: 0x6c7683, flatShading: true }));
    const tail = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 1.4), new THREE.MeshLambertMaterial({ color: 0x5b6470, flatShading: true }));
    tail.position.set(0, 1.4, 6.4); body.add(wing); body.add(tail); mesh.add(body);
    mesh.position.set(start.x, 70, start.z); this.game.scene.add(mesh);
    const dir = { x: p.x - start.x, z: p.z - start.z };
    const len = Math.hypot(dir.x, dir.z) || 1;
    const bomber = { mesh, x: start.x, z: start.z, y: 70, dirX: dir.x / len, dirZ: dir.z / len, life: 16, dropped: 0, dropTimer: 1.2 };
    mesh.lookAt(start.x + dir.x, 70, start.z + dir.z);
    this.bombers = this.bombers || []; this.bombers.push(bomber);
    this.game.toast('BOMBER IM ANFLUG!', 'warn');
  }

  updateBombs(dt) {
    for (const b of this.bombs) {
      b.vy -= 24 * dt; b.y += b.vy * dt; b.mesh.position.y = b.y;
      if (b.y <= 0.4 && !b.done) {
        b.done = true;
        this.game.fx.explode(b.x, 0.3, b.z, 3);
        this.game.audio?.explosion(1.1); this.game.shake(0.5);
        const target = this.game.playerCar || this.game.player;
        if (target && dist2(b.x, b.z, target.x, target.z) < 15) {
          this.game.playerCar ? this.game.playerCar.damage(34, 'bomb') : target.damage?.(26);
        }
      }
    }
    this.bombs = this.bombs.filter((b) => !b.done);
    this.bombers = this.bombers || [];
    for (const bm of this.bombers) {
      bm.life -= dt; bm.x += bm.dirX * 38 * dt; bm.z += bm.dirZ * 38 * dt;
      bm.dropTimer -= dt;
      bm.mesh.position.set(bm.x, bm.y, bm.z);
      if (bm.dropTimer <= 0 && bm.life > 1) {
        bm.dropTimer = 0.9; bm.dropped++;
        const target = this.game.playerCar || this.game.player;
        const bx = target ? lerp(bm.x, target.x, 0.55) : bm.x, bz = target ? lerp(bm.z, target.z, 0.55) : bm.z;
        const bomb = { x: bx, y: bm.y - 4, z: bz, vy: -2, mesh: new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 1.1), new THREE.MeshLambertMaterial({ color: 0x30363f, emissive: 0xff2200, emissiveIntensity: 0.4 })), done: false };
        bomb.mesh.position.set(bx, bomb.y, bz); this.game.scene.add(bomb.mesh); this.bombs.push(bomb);
      }
    }
    for (const bm of this.bombers) if (bm.life <= 0) this.game.scene.remove(bm.mesh);
    this.bombers = this.bombers.filter((bm) => bm.life > 0);
  }

  spawnUfo() {
    const p = this.playerPos;
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(7, 1.4, 7), new THREE.MeshLambertMaterial({ color: 0x7be05a, emissive: 0x2a7a1e, emissiveIntensity: 0.5, flatShading: true }));
    const dome = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 3.6), new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.75 }));
    dome.position.y = 1.2; group.add(body); group.add(dome);
    const lights = [];
    for (let k = 0; k < 4; k++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 1), new THREE.MeshBasicMaterial({ color: 0xff4bd8 }));
      const a = (k / 4) * Math.PI * 2; l.position.set(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2); group.add(l); lights.push(l);
    }
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.4, 24, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x6bff6b, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = -12; group.add(beam);
    group.position.set(p.x + 40, 26, p.z + 40); this.game.scene.add(group);
    this.ufos.push({ group, beam, lights, x: group.position.x, z: group.position.z, y: 26, life: 26, fire: 1.5, phase: 0 });
    this.game.toast('ALIEN-SCHIFF GEORTET!', 'alien');
  }

  updateUfos(dt, time) {
    const target = this.game.playerCar || this.game.player;
    for (const u of this.ufos) {
      u.life -= dt; u.phase += dt;
      const tx = target ? target.x : u.x, tz = target ? target.z : u.z;
      u.x = lerp(u.x, tx + Math.sin(time * 0.7) * 16, Math.min(1, dt * 0.9));
      u.z = lerp(u.z, tz + Math.cos(time * 0.6) * 16, Math.min(1, dt * 0.9));
      u.group.position.set(u.x, u.y + Math.sin(time * 1.4) * 0.6, u.z);
      u.group.rotation.y += dt * 0.9;
      u.beam.material.opacity = 0.12 + Math.abs(Math.sin(time * 4)) * 0.16;
      for (let k = 0; k < u.lights.length; k++) u.lights[k].material.color.setHex((Math.floor(time * 6) + k) % 2 ? 0xff4bd8 : 0x4bffee);
      u.fire -= dt;
      if (u.fire <= 0 && target) {
        u.fire = 1.6;
        this.game.audio?.zap();
        if (dist2(u.x, u.z, target.x, target.z) < 10 && !this.game.playerCar?.airborne) {
          this.game.playerCar?.damage(8, 'alien'); this.game.player?.damage?.(6);
          this.game.shake(0.2); this.game.fx.sparks(target.x, 1, target.z, 8);
        }
      }
    }
    for (const u of this.ufos) if (u.life <= 0) this.game.scene.remove(u.group);
    this.ufos = this.ufos.filter((u) => u.life > 0);
  }

  dropMine() {
    const p = this.playerPos;
    const car = this.game.playerCar;
    const ahead = car ? 60 : 0;
    const dirX = car ? Math.sin(car.heading) : 1, dirZ = car ? Math.cos(car.heading) : 1;
    for (let k = 0; k < 3; k++) {
      const x = p.x + dirX * (ahead + k * 22) + (Math.random() - 0.5) * 12;
      const z = p.z + dirZ * (ahead + k * 22) + (Math.random() - 0.5) * 12;
      if (this.game.world.isWater(x, z)) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 1.4), new THREE.MeshLambertMaterial({ color: 0x3c434d, flatShading: true }));
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
      dot.position.y = 0.28; mesh.add(dot);
      mesh.position.set(x, 0.16, z); this.game.scene.add(mesh);
      this.mines.push({ mesh, x, z, life: 40, blink: Math.random() * 6 });
    }
  }

  updateMines(dt, p) {
    const car = this.game.playerCar;
    for (const m of this.mines) {
      m.life -= dt; m.blink += dt;
      m.mesh.children[0].material.color.setHex(Math.sin(m.blink * 6) > 0 ? 0xff2b2b : 0x551111);
      if (car && dist2(car.x, car.z, m.x, m.z) < 3.2) {
        m.life = 0; car.damage(30, 'mine');
        this.game.fx.explode(m.x, 0.4, m.z, 1.5); this.game.audio?.explosion(1); this.game.shake(0.5);
      }
    }
    for (const m of this.mines) if (m.life <= 0) this.game.scene.remove(m.mesh);
    this.mines = this.mines.filter((m) => m.life > 0);
  }

  clear() {
    for (const u of this.units) { if (!u.destroyed) this.game.removeCar(u); }
    for (const s of this.shells) this.game.scene.remove(s.mesh);
    for (const b of this.bombs) this.game.scene.remove(b.mesh);
    for (const bm of this.bombers || []) this.game.scene.remove(bm.mesh);
    for (const u of this.ufos) this.game.scene.remove(u.group);
    for (const m of this.mines) this.game.scene.remove(m.mesh);
    this.units = []; this.shells = []; this.bombs = []; this.bombers = []; this.ufos = []; this.mines = [];
    this.stars = 0; this.spawnTimer = 1.5; this.blockTimer = 9; this.airTimer = 8; this.ufoTimer = 22; this.mineTimer = 10;
  }
}

export class TrafficManager {
  constructor(game) {
    this.game = game; this.cars = []; this.spawnTimer = 0.6; this.max = 16;
  }
  nodePos(node) { return this.game.world.roadNodePos(node.i, node.j); }
  update(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.cars.length < this.max) {
      this.spawnTimer = 0.9;
      this.spawn();
    }
    const p = this.game.playerCar || this.game.player || { x: 0, z: 0 };
    for (const car of this.cars) {
      if (car.destroyed) continue;
      const d = Math.hypot(car.x - p.x, car.z - p.z);
      if (d > 360) { this.removeCar(car); continue; }
      this.drive(car, dt);
    }
    this.cars = this.cars.filter((c) => !c.destroyed);
  }
  spawn() {
    const g = this.game.world;
    const p = this.game.playerCar || this.game.player || { x: 0, z: 0 };
    const keys = [...g.trafficLinks.keys()];
    for (let k = 0; k < 20; k++) {
      const key = pick(keys);
      const [i, j] = key.split(',').map(Number);
      const pos = g.roadNodePos(i, j);
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < 120 || d > 280) continue;
      const links = g.trafficLinks.get(key);
      const target = pick(links);
      const heading = this.headingFor(i, j, target.i, target.j);
      const car = this.game.makeCar(pick(['sedan', 'pickup', 'coupe', 'hotrod', 'van']), { x: pos.x, z: pos.z, heading, ai: 'traffic', enterable: true, parked: false });
      car.aiNode = { i, j };
      car.aiTarget = target;
      car.aiWander = 0;
      this.cars.push(car);
      return car;
    }
    return null;
  }
  headingFor(i, j, ti, tj) {
    if (ti > i) return Math.PI / 2;
    if (ti < i) return -Math.PI / 2;
    if (tj > j) return 0;
    return Math.PI;
  }
  drive(car, dt) {
    const g = this.game.world;
    const target = g.roadNodePos(car.aiTarget.i, car.aiTarget.j);
    car.aiWander = (car.aiWander || 0) + dt;
    const desired = Math.atan2(target.x - car.x, target.z - car.z);
    let steer = clamp(angleDiff(desired, car.heading) * 2, -1, 1);
    let throttle = 0.75;
    if (Math.hypot(target.x - car.x, target.z - car.z) < 14 || car.aiWander > 20) {
      const links = g.trafficLinks.get(`${car.aiTarget.i},${car.aiTarget.j}`);
      if (links?.length) {
        car.aiNode = car.aiTarget;
        car.aiTarget = pick(links);
        car.aiWander = 0;
      }
    }
    car.update(dt, { throttle, steer }, performance.now() / 1000);
    if (car.speed < 2) car.aiStuck = (car.aiStuck || 0) + dt; else car.aiStuck = 0;
    if (car.aiStuck > 1.2) { car.aiStuck = 0; car.aiWander = 21; }
  }
  removeCar(car) { this.game.removeCar(car); this.cars = this.cars.filter((c) => c !== car); }
  clear() { for (const c of this.cars) this.game.removeCar(c); this.cars = []; }
}

export class SupplyHeli {
  constructor(game) {
    this.game = game; this.active = null; this.timer = 22; this.audioTimer = 0;
  }
  update(dt) {
    this.timer -= dt;
    if (!this.active && this.timer <= 0) { this.timer = 42; this.spawn(); }
    if (!this.active) return;
    const s = this.active;
    s.life += dt;
    const target = this.game.player;
    const tx = target ? target.x : (this.game.playerCar?.x || 0);
    const tz = target ? target.z : (this.game.playerCar?.z || 0);
    s.x = lerp(s.x, tx + Math.sin(s.life * 0.5) * 26, Math.min(1, dt * 0.55));
    s.z = lerp(s.z, tz + 34, Math.min(1, dt * 0.55));
    s.group.position.set(s.x, s.y + Math.sin(s.life * 2) * 0.4, s.z);
    s.group.rotation.y = Math.atan2(tx - s.x, tz - s.z);
    if (s.group.userData.rotor) s.group.userData.rotor.rotation.y += dt * 24;
    if (s.life > 2.5 && !s.dropped) {
      s.dropped = true;
      this.game.dropCrate(tx + (Math.random() - 0.5) * 26, tz + (Math.random() - 0.5) * 26);
    }
    if (s.life > 8) { this.game.scene.remove(s.group); this.active = null; }
    this.audioTimer -= dt;
    if (this.audioTimer <= 0 && this.game.audio && !this.game.audio.muted) { this.audioTimer = 1.4; this.game.audio.siren(0.15); }
  }
  spawn() {
    const p = this.game.playerCar || this.game.player || { x: 0, z: 0 };
    const { buildVehicleMesh } = window.__smashy_vehicles || {};
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 6), new THREE.MeshLambertMaterial({ color: 0xe9c46a, flatShading: true }));
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 2.6), new THREE.MeshLambertMaterial({ color: 0x33465e, flatShading: true }));
    cabin.position.set(0, 1.1, 1); body.add(cabin);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 4), new THREE.MeshLambertMaterial({ color: 0xd9b45a })); tail.position.set(0, 0.6, -4.6); body.add(tail);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.18, 0.9), new THREE.MeshLambertMaterial({ color: 0x2b313a }));
    rotor.position.y = 2.6; body.add(rotor);
    group.add(body); group.userData.rotor = rotor;
    group.position.set(p.x + 90, 34, p.z + 90); this.game.scene.add(group);
    this.active = { group, x: p.x + 90, z: p.z + 90, y: 34, life: 0, dropped: false };
    this.game.toast('Supply-Helikopter im Anflug!', 'good');
  }
  clear() { if (this.active) this.game.scene.remove(this.active.group); this.active = null; this.timer = 22; }
}

function dummy() {}
