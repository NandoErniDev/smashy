/* =========================================================
   Police, traffic, projectiles, endgame threats
   ========================================================= */
import * as THREE from 'three';
import { buildVehicleMesh, buildCharacter, animateCharacter } from './vehicles.js';
import { clamp, angleDiff, pick } from './config.js';

const dummy = new THREE.Object3D();

function chaseInput(car, tx, tz, o = {}) {
  const dx = tx - car.x, dz = tz - car.z;
  const dist = Math.hypot(dx, dz);
  const desired = Math.atan2(dx, dz);
  const diff = angleDiff(car.heading, desired);
  let steer = clamp(diff * 2.4, -1, 1);
  let throttle = dist > (o.stopDist || 6) ? 1 : 0.15;
  let handbrake = false;
  if (Math.abs(diff) > 1.25 && car.speed > 18) { throttle = 0.15; handbrake = car.speed > 26; }
  if (dist < 14 && car.speed > 22) throttle = -0.4;
  return { steer, throttle, handbrake };
}

function randomAround(game, cx, cz, minD, maxD, waterOk = false, solidCheck = true) {
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * Math.PI * 2;
    const d = minD + Math.random() * (maxD - minD);
    const x = clamp(cx + Math.cos(a) * d, -game.world.half + 40, game.world.half - 40);
    const z = clamp(cz + Math.sin(a) * d, -game.world.half + 40, game.world.half - 40);
    if (!waterOk && game.world.isWater(x, z)) continue;
    if (solidCheck) {
      let bad = false;
      for (const s of game.world.nearestSolids(x, z, 5)) {
        if (Math.abs(x - s.x) < s.hw + 4 && Math.abs(z - s.z) < s.hd + 4) { bad = true; break; }
      }
      if (bad) continue;
      if (!game.world.isWater(x, z)) {
        // avoid landing inside props
        const props = game.world.nearestProps(x, z, 3.5);
        if (props.length) continue;
      }
    }
    return { x, z };
  }
  return { x: cx + 100, z: cz + 100 };
}

/* =========================================================
   Police manager
   ========================================================= */
export class PoliceManager {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.cops = [];
    this.helis = [];
    this.projectiles = [];
    this.mines = [];
    this.ufos = [];
    this.bombers = [];
    this.bombs = [];
    this.spawnTimer = 0.5;
    this.roadblockTimer = 6;
    this.dropTimer = 4;
    this.mineTimer = 2;
    this.bomberTimer = 8;
    this.alienTimer = 5;
    this.nearestSiren = 999;
    this.copPressure = 0;
    this.maxCops = 8;
    this.tmpVec = new THREE.Vector3();
  }

  get targetCounts() {
    const s = this.game.stars;
    const onWater = this.game.playerOnWater;
    return {
      cars: Math.min(8, 1 + Math.ceil(s * 0.85)),
      swat: s >= 3 ? Math.min(2, Math.floor((s - 1) / 2)) : 0,
      humvee: s >= 5 ? Math.min(2, s - 4) : 0,
      tanks: s >= 7 ? (s >= 9 ? 2 : 1) : 0,
      boats: onWater ? (s >= 2 ? 2 : 1) : 0,
      helis: s >= 4 ? 1 : 0,
      ufos: s >= 10 ? (this.game.alienWaves > 2 ? 2 : 1) : 0,
    };
  }

  aliveCount(types) {
    return this.cars.filter((c) => c.alive && types.includes(c.defId)).length;
  }

  update(dt) {
    const game = this.game;
    if (!game.running) return;
    const p = game.getPlayerPos();
    this.nearestSiren = 999;
    this.spawnTimer -= dt;
    this.roadblockTimer -= dt;
    this.dropTimer -= dt;
    this.mineTimer -= dt;
    this.bomberTimer -= dt;
    this.alienTimer -= dt;

    const counts = this.targetCounts;

    // spawn wanted forces
    if (this.spawnTimer <= 0) {
      this.spawnTimer = Math.max(0.7, 2.4 - game.stars * 0.12);
      this.fillForces(counts, p);
    }
    this.cleanup();

    // police cars drive & sirens
    for (const car of this.cars) {
      if (!car.alive) continue;
      if (car.driver === 'player') continue;
      const d = Math.hypot(car.x - p.x, car.z - p.z);
      this.nearestSiren = Math.min(this.nearestSiren, d);
      if (car.copDropped) {
        car.aiInput = { steer: 0, throttle: 0, handbrake: true };
        continue;
      }
      const stop = car.defId === 'tank' ? 42 : car.kind === 'boat' ? 8 : 5;
      car.aiInput = chaseInput(car, p.x, p.z, { stopDist: stop });
      // avoid driving into deep water
      if (car.kind !== 'boat' && game.world.isWater(car.x + Math.sin(car.heading) * 8, car.z + Math.cos(car.heading) * 8)) {
        car.aiInput = { steer: car.aiInput.steer, throttle: -0.6, handbrake: true };
      }
      if (car.defId === 'tank') {
        car.tankFire = (car.tankFire || 2.5) - dt;
        const dd = Math.hypot(car.x - p.x, car.z - p.z);
        if (car.tankFire <= 0 && dd < 80 && dd > 10) {
          car.tankFire = 4.2 - Math.min(1.6, game.stars * 0.12);
          this.fireTankShell(car, p);
        }
      }
    }

    // cops on foot
    this.copPressure = 0;
    for (const cop of this.cops) {
      if (!cop.alive) continue;
      cop.update(dt);
      const cd = Math.hypot(cop.x - p.x, cop.z - p.z);
      if (cd < 3.4) this.copPressure += 1;
    }
    this.cops = this.cops.filter((c) => c.alive);

    // helicopters
    for (const heli of this.helis) this.updateHeli(heli, dt, p);
    this.helis = this.helis.filter((h) => h.alive);

    // tanks & custom vehicles shoot; handled above

    // drop cops from heli
    if (this.helis.length && this.dropTimer <= 0) {
      this.dropTimer = Math.max(4.5, 9 - game.stars * 0.4);
      if (game.stars >= 3 && this.cops.length < this.maxCops) {
        const heli = this.helis[0];
        this.spawnCop(heli.x, heli.z, true, heli.y);
      }
    }

    // roadblocks
    if (game.stars >= 2 && this.roadblockTimer <= 0) {
      this.roadblockTimer = Math.max(9, 20 - game.stars);
      this.spawnRoadblock(p);
    }

    // mines
    if (game.stars >= 6 && this.mineTimer <= 0) {
      this.mineTimer = 4.5;
      this.spawnMine(p);
    }
    for (const m of this.mines) {
      m.phase += dt * 4;
      m.light.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(m.phase)) * 1.4;
      const md = Math.hypot(m.x - p.x, m.z - p.z);
      if (md < 4.2) this.explodeMine(m);
    }

    // UFOs
    if (game.stars >= 10 && this.alienTimer <= 0) {
      this.alienTimer = Math.max(9, 20 - game.alienWaves * 2);
      game.alienWaves++;
      game.audio?.alien();
      game.toast('👽 ALIEN-WELLE ' + game.alienWaves, 'bad');
      this.spawnUfo(p);
      if (game.alienWaves > 2) this.spawnUfo(p);
    }
    for (const u of this.ufos) this.updateUfo(u, dt, p);

    // bombers
    if (game.stars >= 9 && this.bomberTimer <= 0) {
      this.bomberTimer = Math.max(14, 26 - game.stars);
      this.spawnBomber(p);
    }
    this.updateBombers(dt, p);

    // projectiles
    this.updateProjectiles(dt, p);

    // audio siren
    game.audio?.setSiren(game.stars > 0, this.nearestSiren);
  }

  fillForces(counts, p) {
    const game = this.game;
    const police = this.cars.filter((c) => c.alive && c.defId === 'patrol').length;
    const swat = this.cars.filter((c) => c.alive && c.defId === 'swat').length;
    const hum = this.cars.filter((c) => c.alive && c.defId === 'humvee').length;
    const tanks = this.cars.filter((c) => c.alive && c.defId === 'tank').length;
    const boats = this.cars.filter((c) => c.alive && c.defId === 'policeboat').length;

    const spawnCar = (defId, waterOk = false) => {
      const pos = randomAround(game, p.x, p.z, 100, 160, waterOk);
      const dx = p.x - pos.x, dz = p.z - pos.z;
      const heading = Math.atan2(dx, dz);
      const car = game.spawnAICar(defId, pos.x, pos.z, heading, { police: true });
      if (car) this.cars.push(car);
    };

    if (police < counts.cars) spawnCar('patrol');
    else if (swat < counts.swat) spawnCar('swat');
    else if (hum < counts.humvee) spawnCar('humvee');
    else if (tanks < counts.tanks) spawnCar('tank');
    else if (boats < counts.boats) {
      const cell = this.pickWaterSpot(p);
      if (cell) {
        const dx = p.x - cell.x, dz = p.z - cell.z;
        const car = game.spawnAICar('policeboat', cell.x, cell.z, Math.atan2(dx, dz), { police: true });
        if (car) this.cars.push(car);
      }
    } else if (this.helis.length < counts.helis) {
      this.spawnHeli(p);
    }
  }

  pickWaterSpot(p) {
    const game = this.game;
    const keys = [...game.world.waterCells];
    for (let k = 0; k < 20; k++) {
      const key = pick(keys);
      if (!key) return null;
      const [i, j] = key.split(',').map(Number);
      const c = game.world.cellCenter(i, j);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > 70 && d < 260) return c;
    }
    return null;
  }

  spawnCop(x, z, fromAir = false, airY = 25) {
    if (this.cops.length >= this.maxCops) return;
    const cop = new Cop(this.game, x, z, fromAir, airY);
    this.cops.push(cop);
  }

  spawnHeli(p) {
    const game = this.game;
    const mesh = buildVehicleMesh('heli', 0x28334a);
    const h = {
      mesh, x: p.x - 120, z: p.z - 60, y: 30, health: 170, maxHealth: 170,
      alive: true, phase: Math.random() * 6, fireTimer: 2, attack: game.stars >= 8,
      spotlight: null,
    };
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(8, 30, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })
    );
    const circle = new THREE.Mesh(
      new THREE.CircleGeometry(7, 20),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.22, depthWrite: false })
    );
    circle.rotation.x = -Math.PI / 2;
    h.spotlight = { cone, circle };
    game.scene.add(cone, circle);
    mesh.position.set(h.x, h.y, h.z);
    game.scene.add(mesh);
    this.helis.push(h);
    game.audio?.heli();
  }

  updateHeli(h, dt, p) {
    const game = this.game;
    h.phase += dt * 0.4;
    const targetY = 24;
    const radius = 26;
    const tx = p.x + Math.cos(h.phase) * radius;
    const tz = p.z + Math.sin(h.phase) * radius;
    const dx = tx - h.x, dz = tz - h.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1) {
      h.x += (dx / dist) * Math.min(dist, 34 * dt);
      h.z += (dz / dist) * Math.min(dist, 34 * dt);
    }
    h.y += (targetY - h.y) * Math.min(1, dt * 1.5);
    h.mesh.position.set(h.x, h.y, h.z);
    h.mesh.rotation.y = Math.atan2(p.x - h.x, p.z - h.z);
    if (h.mesh.userData.rotor) h.mesh.userData.rotor.rotation.y += dt * 30;
    if (h.mesh.userData.tailRotor) h.mesh.userData.tailRotor.rotation.x += dt * 30;

    // spotlight
    const groundY = 0.4;
    h.spotlight.cone.position.set(h.x, h.y / 2, h.z);
    h.spotlight.cone.scale.y = h.y / 30;
    h.spotlight.circle.position.set(h.x, groundY, h.z);
    h.spotlight.circle.scale.setScalar(1 + Math.sin(game.time * 3) * 0.08);

    // attack helicopter fires at high stars
    if (h.attack) {
      h.fireTimer -= dt;
      if (h.fireTimer <= 0) {
        h.fireTimer = 2.4 - Math.min(1, game.stars * 0.05);
        const from = new THREE.Vector3(h.x, h.y - 1, h.z);
        const to = new THREE.Vector3(p.x, 1, p.z);
        this.spawnProjectile(from, to, { speed: 70, damage: 11, team: 'enemy', color: 0xffe066, size: 0.16 });
        game.audio?.shoot();
      }
    }
    if (Math.random() < dt * 10) {
      game.fx.dust(h.x + (Math.random() - 0.5) * 8, 0.2, h.z + (Math.random() - 0.5) * 8, 0.6);
    }
  }

  spawnRoadblock(p) {
    const game = this.game;
    const heading = game.playerCar ? game.playerCar.heading : 0;
    const dist = 62 + Math.random() * 30;
    const x = p.x + Math.sin(heading) * dist;
    const z = p.z + Math.cos(heading) * dist;
    if (game.world.isWater(x, z)) return;
    let bad = false;
    for (const s of game.world.nearestSolids(x, z, 12)) {
      if (Math.abs(x - s.x) < s.hw + 8 && Math.abs(z - s.z) < s.hd + 8) bad = true;
    }
    if (bad) return;
    const px = Math.cos(heading), pz = -Math.sin(heading);
    game.audio?.sirenBlip();
    game.toast('🚧 STRASSENSPERRE', 'bad');
    const n = game.stars >= 4 ? 3 : 2;
    for (let k = -(n - 1); k <= (n - 1); k++) {
      if (k === 0 && Math.random() < 0.35) continue;
      const car = game.spawnAICar('patrol', x + px * k * 4.4, z + pz * k * 4.4, heading + Math.PI / 2, { police: true, parked: true });
      if (car) {
        car.aiInput = { steer: 0, throttle: 0, handbrake: true };
        car.copDropped = game.stars >= 3 && Math.random() < 0.5;
        this.cars.push(car);
        if (car.copDropped) this.spawnCop(car.x + (Math.random() - 0.5) * 6, car.z + (Math.random() - 0.5) * 6);
      }
    }
    if (game.stars >= 4) {
      const van = game.spawnAICar('swat', x, z + 10, heading + Math.PI / 2, { police: true });
      if (van) this.cars.push(van);
    }
  }

  spawnMine(p) {
    if (this.mines.length >= 8) return;
    const heading = gameHeading(this.game) + (Math.random() - 0.5) * 0.8;
    const dist = 30 + Math.random() * 45;
    const x = p.x + Math.sin(heading) * dist;
    const z = p.z + Math.cos(heading) * dist;
    if (this.game.world.isWater(x, z)) return;
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.35, 10), new THREE.MeshLambertMaterial({ color: 0x30363f, flatShading: true }));
    const lightMat = new THREE.MeshLambertMaterial({ color: 0xff3b30, emissive: 0xff1a10 });
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), lightMat);
    light.position.y = 0.32;
    g.add(base, light);
    g.position.set(x, 0.25, z);
    this.game.scene.add(g);
    this.mines.push({ x, z, light, mesh: g, phase: Math.random() * 6 });
  }

  explodeMine(m) {
    if (m.dead) return;
    m.dead = true;
    this.game.fx.explode(m.x, 0.5, m.z, 1.2);
    this.game.audio?.explosion(0.7);
    this.game.shake(0.35);
    this.game.damagePlayer(34, 'mine');
    this.game.scene.remove(m.mesh);
    this.mines = this.mines.filter((x) => x !== m);
  }

  spawnBomber(p) {
    const game = this.game;
    const mesh = buildVehicleMesh('plane', 0x394152);
    mesh.scale.setScalar(1.4);
    const fromLeft = Math.random() < 0.5;
    const y = 62;
    const startX = p.x + (fromLeft ? -320 : 320);
    const b = {
      mesh, x: startX, z: p.z + (Math.random() - 0.5) * 120, y,
      vx: (fromLeft ? 1 : -1) * 42, alive: true, drops: 3, dropTimer: 0,
    };
    mesh.position.set(b.x, b.y, b.z);
    mesh.rotation.y = b.vx > 0 ? Math.PI / 2 : -Math.PI / 2;
    game.scene.add(mesh);
    this.bombers.push(b);
    game.toast('✈️ BOMBER IM ANFLUG', 'bad');
    game.audio?.plane();
  }

  updateBombers(dt, p) {
    const game = this.game;
    for (const b of this.bombers) {
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      if (b.mesh.userData.rotor) b.mesh.userData.rotor.rotation.z += dt * 40;
      b.dropTimer -= dt;
      if (b.drops > 0 && Math.abs(b.x - p.x) < 55 && b.dropTimer <= 0) {
        b.dropTimer = 0.55;
        b.drops--;
        this.dropBomb(b.x, b.z + 6, p);
      }
      if (Math.abs(b.x - p.x) > 420) {
        b.alive = false;
        game.scene.remove(b.mesh);
      }
    }
    this.bombers = this.bombers.filter((b) => b.alive);

    for (const bomb of this.bombs) {
      if (bomb.dead) continue;
      bomb.fuse -= dt;
      bomb.mesh.position.y = bomb.y;
      bomb.marker.rotation.z += dt * 3;
      const s = 1 + Math.sin(bomb.fuse * 16) * 0.1;
      bomb.marker.scale.setScalar(s);
      if (bomb.fuse <= 0) {
        bomb.dead = true;
        game.fx.explode(bomb.x, 0.7, bomb.z, 2.2);
        game.audio?.explosion(1.2);
        game.shake(0.6);
        game.scene.remove(bomb.mesh, bomb.marker);
        const d = Math.hypot(bomb.x - p.x, bomb.z - p.z);
        if (d < 15) game.damagePlayer(58 * (1 - d / 20) + 12, 'bomb');
      }
    }
    this.bombs = this.bombs.filter((b) => !b.dead);
  }

  dropBomb(x, z, p) {
    const game = this.game;
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 1.6), new THREE.MeshLambertMaterial({ color: 0x30363d, flatShading: true }));
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.5), new THREE.MeshLambertMaterial({ color: 0x1d232b }));
    fin.position.z = -0.7;
    mesh.add(body, fin);
    mesh.position.set(x, 55, z);
    const marker = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.8, 20), new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(x, 0.3, z);
    game.scene.add(mesh, marker);
    this.bombs.push({ mesh, marker, x, z, y: 55, fuse: 2.1, dead: false });
    game.audio?.whistle();
  }

  spawnUfo(p) {
    const game = this.game;
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 3.4, 1.1, 12), new THREE.MeshLambertMaterial({ color: 0x59417c, flatShading: true }));
    disc.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8ef7ff, emissive: 0x1b5f6f, transparent: true, opacity: 0.9, flatShading: true }));
    dome.position.y = 0.7;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.22, 12), new THREE.MeshBasicMaterial({ color: 0x8b5cf6 }));
    ring.position.y = -0.4;
    g.add(disc, dome, ring);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.5), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xb06bff : 0x7ff7ff }));
      l.position.set(Math.cos(a) * 3.9, -0.25, Math.sin(a) * 3.9);
      g.add(l);
    }
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 18, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.y = -9;
    g.add(beam);
    const u = {
      mesh: g, x: p.x + 40, z: p.z + 40, y: 20, health: 300, maxHealth: 300,
      alive: true, phase: Math.random() * 6.28, beamTimer: 3, beamOn: 0, beam,
    };
    g.position.set(u.x, u.y, u.z);
    game.scene.add(g);
    this.ufos.push(u);
  }

  updateUfo(u, dt, p) {
    const game = this.game;
    u.phase += dt * 0.55;
    const tx = p.x + Math.cos(u.phase) * 24;
    const tz = p.z + Math.sin(u.phase) * 24;
    u.x += (tx - u.x) * Math.min(1, dt * 1.4);
    u.z += (tz - u.z) * Math.min(1, dt * 1.4);
    u.y = 19 + Math.sin(game.time * 1.5) * 1.6;
    u.mesh.position.set(u.x, u.y, u.z);
    u.mesh.rotation.y += dt * 0.7;
    u.beamTimer -= dt;
    if (u.beamTimer <= 0) {
      u.beamTimer = 4.2;
      u.beamOn = 2.2;
      game.audio?.ufo();
    }
    if (u.beamOn > 0) {
      u.beamOn -= dt;
      u.beam.material.opacity = 0.35 + Math.sin(game.time * 20) * 0.1;
      const d = Math.hypot(u.x - p.x, u.z - p.z);
      if (d < 9) game.damagePlayer(30 * dt, 'alien');
      if (Math.random() < dt * 8) game.fx.ember(u.x + (Math.random() - 0.5) * 4, u.y - 14, u.z + (Math.random() - 0.5) * 4);
    } else {
      u.beam.material.opacity = 0;
    }
    if (Math.random() < dt * 3) {
      const to = new THREE.Vector3(p.x, 1, p.z);
      this.spawnProjectile(new THREE.Vector3(u.x, u.y - 1, u.z), to, { speed: 34, damage: 13, team: 'enemy', color: 0x9b5cff, size: 0.35 });
    }
    if (u.health <= 0 && !u.dead) {
      u.dead = true; u.alive = false;
      game.fx.explode(u.x, u.y, u.z, 2.6);
      game.audio?.explosion(1.4);
      game.scene.remove(u.mesh);
      game.score += 750;
      game.money += 120;
      game.addHeat(0.25);
      game.toast('🛸 UFO ZERSTÖRT +$120', 'gold');
    }
  }

  fireTankShell(tank, p) {
    const game = this.game;
    const from = new THREE.Vector3(tank.x + Math.sin(tank.heading) * 3, 1.3, tank.z + Math.cos(tank.heading) * 3);
    const to = new THREE.Vector3(p.x, 1, p.z);
    this.spawnProjectile(from, to, { speed: 44, damage: 46, team: 'enemy', color: 0xffa33b, size: 0.4, blast: 7 });
    game.audio?.cannon();
    game.fx.muzzle(from.x, from.y, from.z);
    game.shake(0.14);
  }

  spawnProjectile(from, to, opts = {}) {
    const color = opts.color || 0xffe066;
    const size = opts.size || 0.2;
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 5), mat);
    mesh.position.copy(from);
    this.game.scene.add(mesh);
    const dir = to.clone().sub(from).normalize();
    const speed = opts.speed || 60;
    this.projectiles.push({
      mesh, x: from.x, y: from.y, z: from.z,
      vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed,
      life: opts.life || 4, damage: opts.damage || 10,
      team: opts.team || 'enemy', blast: opts.blast || 0, color,
    });
    if (opts.sound) this.game.audio?.shoot();
  }

  updateProjectiles(dt, p) {
    const game = this.game;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      if (pr.team !== 'player') pr.vy -= 6 * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      if (pr.life <= 0 || pr.y < -1) {
        pr.dead = true;
        game.scene.remove(pr.mesh);
        continue;
      }
      // hit buildings / props
      let hitWorld = false;
      for (const s of game.world.nearestSolids(pr.x, pr.z, 2)) {
        if (Math.abs(pr.x - s.x) < s.hw && Math.abs(pr.z - s.z) < s.hd && pr.y < 20) { hitWorld = true; break; }
      }
      if (hitWorld) {
        pr.dead = true;
        game.scene.remove(pr.mesh);
        game.fx.sparks(pr.x, pr.y, pr.z, 6);
        if (pr.blast) this.blastAt(pr.x, pr.z, pr.blast, pr.damage * 0.6);
        continue;
      }
      // hit player
      if (pr.team !== 'player') {
        const d = Math.hypot(pr.x - p.x, pr.z - p.z);
        if (d < 2.6 && Math.abs(pr.y - 1) < 3) {
          pr.dead = true;
          game.scene.remove(pr.mesh);
          game.fx.sparks(pr.x, pr.y, pr.z, 8);
          if (pr.blast) this.blastAt(pr.x, pr.z, pr.blast, pr.damage);
          else game.damagePlayer(pr.damage, 'shot');
          game.shake(0.2);
          continue;
        }
      } else {
        // player shell hits police
        for (const car of game.cars) {
          if (!car.alive || !car.isPolice || car.driver === 'player') continue;
          const d = Math.hypot(pr.x - car.x, pr.z - car.z);
          if (d < 2.8) {
            pr.dead = true;
            game.scene.remove(pr.mesh);
            car.damage(pr.damage, 'shell');
            this.blastAt(pr.x, pr.z, pr.blast || 6, pr.damage * 0.7);
            break;
          }
        }
        if (!pr.dead) {
          for (const h of this.helis) {
            if (!h.alive) continue;
            if (Math.hypot(pr.x - h.x, pr.z - h.z) < 4 && Math.abs(pr.y - h.y) < 4) {
              pr.dead = true;
              game.scene.remove(pr.mesh);
              h.health -= pr.damage;
              game.fx.explode(pr.x, pr.y, pr.z, 1.2);
              if (h.health <= 0) {
                h.alive = false;
                game.fx.explode(h.x, h.y, h.z, 2.4);
                game.scene.remove(h.mesh, h.spotlight.cone, h.spotlight.circle);
                game.score += 500;
                game.money += 80;
                game.toast('🚁 HUBSCHRAUBER ABGESCHOSSEN +$80', 'gold');
              }
              break;
            }
          }
        }
        if (!pr.dead) {
          for (const u of this.ufos) {
            if (!u.alive) continue;
            if (Math.hypot(pr.x - u.x, pr.z - u.z) < 5 && Math.abs(pr.y - u.y) < 5) {
              pr.dead = true;
              game.scene.remove(pr.mesh);
              u.health -= pr.damage;
              game.fx.sparks(pr.x, pr.y, pr.z, 10);
              break;
            }
          }
        }
      }
      if (pr.team === 'enemy' && Math.random() < dt * 30) game.fx.smoke(pr.x, pr.y, pr.z, 0.25, 0x8a8a8a, 0.4);
    }
    this.projectiles = this.projectiles.filter((x) => !x.dead);
  }

  blastAt(x, z, radius, damage) {
    const game = this.game;
    game.fx.explode(x, 0.6, z, Math.min(2, radius / 4));
    game.audio?.explosion(0.8);
    game.shake(0.3);
    const p = game.getPlayerPos();
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < radius) game.damagePlayer(damage * (1 - d / radius), 'blast');
    for (const s of game.world.nearestProps(x, z, radius)) {
      if (Math.random() < 0.6) game.world.breakProp(s, (pp, colors) => game.onSmash(pp, colors, true));
    }
  }

  cleanup() {
    const game = this.game;
    for (const car of this.cars) {
      if (!car.alive) continue;
      const d = Math.hypot(car.x - game.getPlayerPos().x, car.z - game.getPlayerPos().z);
      if (d > 430) {
        car.alive = false;
        game.despawnCar(car);
      }
    }
    this.cars = this.cars.filter((c) => c.alive);
    this.helis = this.helis.filter((h) => h.alive);
    this.ufos = this.ufos.filter((u) => u.alive);
  }

  dispose() {
    for (const c of this.cars) if (c.alive) this.game.despawnCar(c);
    for (const cop of this.cops) cop.dispose();
    for (const h of this.helis) this.game.scene.remove(h.mesh, h.spotlight.cone, h.spotlight.circle);
    for (const u of this.ufos) this.game.scene.remove(u.mesh);
    for (const b of this.bombers) this.game.scene.remove(b.mesh);
    for (const b of this.bombs) this.game.scene.remove(b.mesh, b.marker);
    for (const m of this.mines) this.game.scene.remove(m.mesh);
    for (const p of this.projectiles) this.game.scene.remove(p.mesh);
    this.cars = []; this.cops = []; this.helis = []; this.ufos = [];
    this.bombers = []; this.bombs = []; this.mines = []; this.projectiles = [];
  }
}

function gameHeading(game) {
  return game.playerCar ? game.playerCar.heading : game.playerChar?.heading || 0;
}

/* =========================================================
   Cop on foot
   ========================================================= */
class Cop {
  constructor(game, x, z, fromAir = false, airY = 25) {
    this.game = game;
    this.x = x; this.z = z;
    this.y = fromAir ? airY : 0;
    this.alive = true;
    this.health = 34;
    this.phase = Math.random() * 6;
    this.stride = 0;
    this.group = buildCharacter(0x1d3f8f, 0x14264d);
    // badge
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), new THREE.MeshBasicMaterial({ color: 0xffc61a }));
    badge.position.set(0.16, 1.16, 0.2);
    this.group.add(badge);
    this.group.position.set(x, this.y, z);
    game.scene.add(this.group);

    this.chute = null;
    if (fromAir) {
      const chute = new THREE.Mesh(
        new THREE.ConeGeometry(1.8, 1.2, 8, 1, true),
        new THREE.MeshLambertMaterial({ color: 0x2d6bff, side: THREE.DoubleSide, flatShading: true })
      );
      chute.position.y = 3;
      this.group.add(chute);
      this.chute = chute;
    }
  }

  update(dt) {
    const game = this.game;
    const p = game.getPlayerPos();
    if (this.y > 0.05) {
      this.y = Math.max(0, this.y - dt * 7);
      this.group.position.set(this.x, this.y, this.z);
      if (this.y <= 0.05) {
        if (this.chute) { this.group.remove(this.chute); this.chute = null; }
        game.fx.dust(this.x, 0.2, this.z, 0.8);
      }
      // drift toward player while falling
      this.group.rotation.y = Math.atan2(p.x - this.x, p.z - this.z);
      return;
    }
    const dx = p.x - this.x, dz = p.z - this.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.5) {
      const sp = d > 30 ? 9 : 7;
      this.x += (dx / d) * sp * dt;
      this.z += (dz / d) * sp * dt;
      this.stride += dt * 13;
      this.group.rotation.y = Math.atan2(dx, dz);
      animateCharacter(this.group, this.stride, 8);
      this.group.position.set(this.x, 0, this.z);
    }
    if (Math.random() < dt * 2) game.fx.dust(this.x, 0.1, this.z, 0.3);
  }

  dispose() {
    this.game.scene.remove(this.group);
  }
}

/* =========================================================
   Traffic
   ========================================================= */
export class TrafficManager {
  constructor(game, count = 12) {
    this.game = game;
    this.cars = [];
    this.count = count;
    this.spawnTimer = 0;
    for (let i = 0; i < count; i++) this.spawnOne(true);
  }

  randomNode() {
    const keys = [...this.game.world.trafficLinks.keys()];
    const key = pick(keys);
    if (!key) return null;
    const [i, j] = key.split(',').map(Number);
    return { i, j };
  }

  spawnOne(anywhere = false) {
    const game = this.game;
    const node = this.randomNode();
    if (!node) return;
    let links = game.world.trafficLinks.get(`${node.i},${node.j}`);
    if (!links || !links.length) return;
    const next = pick(links);
    const a = game.world.roadNodePos(node.i, node.j);
    const b = game.world.roadNodePos(next.i, next.j);
    if (game.world.isWater(a.x, a.z)) return;
    // spawn near player if the road is far away
    if (!anywhere) {
      const p = game.getPlayerPos();
      if (Math.hypot(a.x - p.x, a.z - p.z) > 300) return;
    }
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const car = game.spawnAICar('traffic', a.x, a.z, heading, {
      color: pick([0x9aa5b1, 0x6b7280, 0xd1c7b0, 0x5b7fa6, 0xb46b5a, 0x4d8b6f, 0xd6a35c, 0x8a8fa3, 0xe8e2d4]),
    });
    if (!car) return;
    car.traffic = { target: next, node: { ...node } };
    // initial lane offset
    car.x += Math.cos(heading) * 4.2 * (Math.random() < 2 ? 1 : 1);
    car.z -= Math.sin(heading) * 4.2;
    this.cars.push(car);
  }

  update(dt) {
    const game = this.game;
    if (!game.running) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 2.5;
      if (this.cars.filter((c) => c.alive).length < this.count) this.spawnOne(false);
    }
    for (const car of this.cars) {
      if (!car.alive) continue;
      if (car.driver === 'player') continue;
      if (!car.traffic) continue;
      const node = car.traffic.target;
      const pos = game.world.roadNodePos(node.i, node.j);
      const dx = pos.x - car.x, dz = pos.z - car.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 9) {
        // choose next
        const links = game.world.trafficLinks.get(`${node.i},${node.j}`);
        if (links && links.length) {
          const options = links.filter((l) => !(l.i === car.traffic.node.i && l.j === car.traffic.node.j));
          const next = pick(options.length ? options : links);
          car.traffic.node = node;
          car.traffic.target = next;
        }
      }
      const t = car.traffic.target;
      const tp = game.world.roadNodePos(t.i, t.j);
      const desired = Math.atan2(tp.x - car.x, tp.z - car.z);
      const diff = angleDiff(car.heading, desired);
      // lane offset to the right
      const laneX = -Math.cos(desired) * 4.2;
      const laneZ = Math.sin(desired) * 4.2;
      const targetDist = Math.hypot(tp.x + laneX - car.x, tp.z + laneZ - car.z);
      const steer = clamp(diff * 2.5, -1, 1);
      car.aiInput = {
        steer,
        throttle: targetDist < 30 ? 0.45 : 0.8,
        handbrake: Math.abs(diff) > 1.0 && car.speed > 14,
      };
      // brake for obstacles ahead
      const p = game.getPlayerPos();
      const pd = Math.hypot(p.x - car.x, p.z - car.z);
      if (pd < 7) car.aiInput.throttle = -0.4;
    }
    this.cars = this.cars.filter((c) => c.alive);
    this.cars = this.cars.filter((c) => Math.hypot(c.x - game.getPlayerPos().x, c.z - game.getPlayerPos().z) < 380);
  }

  dispose() {
    for (const c of this.cars) if (c.alive) this.game.despawnCar(c);
    this.cars = [];
  }
}

/* =========================================================
   Supply helicopter
   ========================================================= */
export class SupplyHeli {
  constructor(game, x, z, item) {
    this.game = game;
    this.item = item;
    this.x = x - 240;
    this.z = z + 120;
    this.y = 42;
    this.tx = x;
    this.tz = z;
    this.state = 'incoming';
    this.mesh = buildVehicleMesh('heli', 0xffc61a);
    this.mesh.scale.setScalar(0.9);
    this.mesh.position.set(this.x, this.y, this.z);
    game.scene.add(this.mesh);
    this.crate = null;
    this.signal = 0;
    this.alive = true;
  }

  update(dt, t) {
    if (!this.alive) return;
    this.signal += dt;
    if (this.mesh.userData.rotor) this.mesh.userData.rotor.rotation.y += dt * 24;
    if (this.mesh.userData.tailRotor) this.mesh.userData.tailRotor.rotation.x += dt * 26;
    if (this.state === 'incoming') {
      const dx = this.tx - this.x, dz = this.tz - this.z;
      const d = Math.hypot(dx, dz);
      if (d > 4) {
        this.x += (dx / d) * 52 * dt;
        this.z += (dz / d) * 52 * dt;
      } else {
        this.state = 'drop';
        this.crate = new (this.game.SupplyCrateClass)(this.game, this.tx, this.tz, this.item);
        this.game.crates.push(this.crate);
        this.game.audio?.land();
        this.game.toast('📦 SUPPLY-DROP ABGEWORFEN', 'good');
      }
    } else {
      this.state = 'leaving';
      this.z -= 46 * dt;
      this.y += 8 * dt;
      if (this.y > 90) {
        this.alive = false;
        this.game.scene.remove(this.mesh);
      }
    }
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = Math.atan2(this.tx - this.x, this.tz - this.z);
    this.mesh.rotation.z = Math.sin(t * 2) * 0.03;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
  }
}
