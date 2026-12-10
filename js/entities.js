import * as THREE from 'three';
import { buildVehicleMesh, buildCharacter, animateCharacter } from './vehicles.js';
import { getVehicleDef, clamp, lerp, angleDiff, pick } from './config.js';

const FORWARD = new THREE.Vector2(0, 1);

export class Car {
  constructor(game, defId, opts = {}) {
    this.game = game;
    this.world = game.world;
    const def = getVehicleDef(defId);
    this.def = def; this.id = def.id; this.kind = def.kind; this.defId = defId;
    this.stats = opts.stats || def.stats;
    this.color = opts.color != null ? opts.color : def.color;
    this.isPolice = !!opts.police || def.siren === true;
    this.isPlayer = !!opts.isPlayer;
    this.ai = opts.ai || null;
    this.enterable = opts.enterable !== false;
    this.parked = !!opts.parked;
    this.heading = opts.heading || 0;
    this.x = opts.x || 0; this.z = opts.z || 0;
    this.y = 0; this.vy = 0; this.vx = 0; this.vz = 0;
    this.health = this.maxHealth = Math.round(this.stats.health * (opts.healthMul || 1));
    this.alive = true; this.destroyed = false; this.airborne = false;
    this.onRamp = false; this.rampT = 0;
    this.sirenPhase = Math.random() * 10;
    this.wheelSpin = 0; this.steerVisual = 0; this.skidAcc = 0;
    this.inWater = false;
    this.radius = Math.max(def.size.w, def.size.l) * 0.36;
    this.mass = this.kind === 'tank' ? 6 : this.defId === 'monster' ? 2.4 : def.type === 'SWAT' ? 2 : this.kind === 'boat' ? 1.4 : 1;
    this.group = buildVehicleMesh(this.defId, this.color);
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.heading;
    this.group.userData.car = this;
    this.baseY = 0.05;
    game.scene.add(this.group);
    this.lightbar = this.group.userData.lightbar || null;
    this.wheels = [];
    this.group.traverse((o) => { if (o.isMesh && o.userData.isWheel) this.wheels.push(o); });
    this.wheelRadius = this.group.userData.wheelRadius || 0.43;
    this.hitCooldown = 0;
    this.enterHint = 0;
  }
  get forward() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) }; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  setPos(x, z) { this.x = x; this.z = z; this.group.position.set(x, this.y, z); }

  update(dt, input = {}, time = 0) {
    if (!this.alive) return;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    this.sirenPhase += dt;
    if (this.lightbar) {
      const on = Math.sin(this.sirenPhase * 7) > 0;
      this.lightbar.redMat.emissive.setHex(on ? 0xff2200 : 0x330800);
      this.lightbar.blueMat.emissive.setHex(on ? 0x0f2244 : 0x2f6bff);
      this.lightbar.redMat.emissiveIntensity = on ? 1.6 : 0.2;
      this.lightbar.blueMat.emissiveIntensity = on ? 0.2 : 1.6;
    }
    if (this.kind === 'heli') this.updateHeli(dt, input, time);
    else if (this.kind === 'plane') this.updatePlane(dt, input, time);
    else this.updateGround(dt, input, time);
    if (!this.alive) return;
    const sp = this.speed;
    let targetRoll = -this.steerVisual * Math.min(1, sp / 26) * (this.kind === 'boat' ? 0.16 : 0.07);
    let targetPitch = 0;
    if (this.airborne) targetPitch = -Math.min(0.35, this.vy * 0.02);
    if (this.kind === 'boat') {
      this.group.position.y = this.y + 0.18 + Math.sin(time * 2.2 + this.x * 0.1) * 0.06;
      targetPitch = Math.sin(time * 1.7) * 0.03;
    } else {
      this.group.position.y = this.y + this.baseY;
    }
    this.group.rotation.z = lerp(this.group.rotation.z, targetRoll, Math.min(1, dt * 6));
    this.group.rotation.x = lerp(this.group.rotation.x, targetPitch, Math.min(1, dt * 5));
    this.group.rotation.y = this.heading;
    this.group.position.x = this.x;
    this.group.position.z = this.z;
    if (this.wheels.length) {
      this.wheelSpin += this.forwardSpeed * dt / Math.max(0.2, this.wheelRadius);
      for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    }
    if (this.health < this.maxHealth * 0.22) {
      if (Math.random() < dt * 8) {
        this.game.fx.smoke(this.x + this.forward.x * 1.2, this.y + 0.9, this.z + this.forward.z * 1.2, 0.8, 0x2c2c2c);
        this.game.fx.ember(this.x, this.y + 0.8, this.z);
      }
    }
  }

  updateGround(dt, input, time) {
    const stats = this.stats;
    const isBoat = this.kind === 'boat';
    const water = this.world.isWater(this.x, this.z);
    this.inWater = water;
    const sp = Math.hypot(this.vx, this.vz);
    const jet = (this.jetpackTime || 0) > 0;
    if (jet) this.jetpackTime -= dt;
    const speedFactor = Math.min(1, Math.abs(this.forwardSpeed) / 16);
    let turn = (input.steer || 0) * stats.handling * 0.62 * (0.25 + 0.75 * speedFactor);
    if (input.handbrake && Math.abs(this.forwardSpeed) > 8) turn *= 1.35;
    if (this.kind === 'tank') turn *= 0.85;
    this.heading += turn * dt;
    this.steerVisual = lerp(this.steerVisual, input.steer || 0, Math.min(1, dt * 8));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    let fwd = this.vx * fx + this.vz * fz;
    let latX = this.vx - fx * fwd;
    let latZ = this.vz - fz * fwd;
    const throttle = input.throttle || 0;
    const surface = water ? (isBoat ? 1 : 0.35) : 1;
    if (this.airborne) {
    } else if (throttle > 0) {
      const boost = this.boostTime > 0 ? 1.55 : 1;
      fwd += stats.accel * boost * throttle * surface * dt;
    } else if (throttle < 0) {
      if (fwd > 0.5) fwd += stats.accel * 1.8 * throttle * dt;
      else fwd += stats.accel * 0.75 * throttle * surface * dt;
    }
    if (!this.airborne) {
      let drag = throttle === 0 ? 0.7 : 0.16;
      if (water && !isBoat) drag = 3.4;
      if (!water && isBoat) drag = 4.2;
      fwd -= fwd * drag * dt;
      if (input.handbrake) fwd -= fwd * 1.2 * dt;
    }
    let maxSpeed = stats.speed * (this.boostTime > 0 ? 1.45 : 1) * (water ? (isBoat ? 1 : 0.55) : 1);
    if (!water && isBoat) maxSpeed *= 0.28;
    fwd = clamp(fwd, -stats.speed * 0.38, maxSpeed);
    let grip = 9.5;
    if (isBoat) grip = water ? 3 : 6;
    if (input.handbrake) grip = 1.5;
    if (this.kind === 'tank') grip = 12;
    if (this.airborne) grip = 0.05;
    const latFade = Math.exp(-grip * dt);
    latX *= latFade; latZ *= latFade;
    this.vx = fx * fwd + latX;
    this.vz = fz * fwd + latZ;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const limit = this.world.half - 16;
    if (this.x < -limit) { this.x = -limit; this.vx *= -0.2; }
    if (this.x > limit) { this.x = limit; this.vx *= -0.2; }
    if (this.z < -limit) { this.z = -limit; this.vz *= -0.2; }
    if (this.z > limit) { this.z = limit; this.vz *= -0.2; }
    const rh = this.world.rampHeightAt(this.x, this.z);
    const prevOnRamp = this.onRamp;
    const prevT = this.rampT;
    if (jet) {
      this.airborne = false; this.onRamp = false; this.vy = 0;
      this.y = 3.8 + Math.sin(time * 6) * 0.35;
      this.game.fx.ember(this.x - Math.sin(this.heading) * 2, this.y, this.z - Math.cos(this.heading) * 2);
    } else if (this.airborne) {
      this.vy -= 32 * dt; this.y += this.vy * dt;
      const groundH = rh ? rh.h : 0;
      if (this.y <= groundH) {
        const impact = -this.vy;
        this.y = groundH; this.vy = 0; this.airborne = false;
        if (impact > 13) {
          this.game.fx.dust(this.x, 0.2, this.z, 1.6);
          this.game.shake(Math.min(0.5, impact * 0.02));
          this.damage(impact * 0.8, 'landing');
        }
      }
    } else if (rh) {
      this.onRamp = true; this.rampT = rh.t; this.y = rh.h;
    } else {
      this.onRamp = false;
      if (prevOnRamp && prevT > 0.55 && Math.abs(fwd) > 10) {
        this.airborne = true;
        this.vy = 6 + Math.abs(fwd) * 0.24;
        this.y = Math.max(this.y, 0.4);
        this.game.onJump?.(this);
        this.game.audio?.whoosh();
      } else if (this.y > 0.05) {
        this.vy -= 32 * dt;
        this.y = Math.max(0, this.y + this.vy * dt);
        if (this.y <= 0) { this.vy = 0; this.y = 0; }
      } else { this.y = 0; }
    }
    if (water && !isBoat && !jet) {
      if (!this.wasInWater) { this.game.fx.splash(this.x, 0.4, this.z, 2); this.game.audio?.splash(); }
      this.damage(dt * 7, 'water');
      if (sp > 4) this.game.fx.splash(this.x + (Math.random() - 0.5) * 3, 0.4, this.z + (Math.random() - 0.5) * 3, 0.8);
      if (Math.random() < dt * 5) this.game.fx.smoke(this.x, 0.6, this.z, 0.9, 0xcfd8e0);
    }
    if (!water && isBoat && this.speed > 2) this.game.fx.dust(this.x, 0.2, this.z, 0.8);
    this.wasInWater = water;
    const slip = Math.hypot(latX, latZ);
    if (!this.airborne && !water && (slip > 3.4 || (input.handbrake && Math.abs(fwd) > 6))) {
      this.skidAcc += Math.abs(fwd) * dt;
      if (this.skidAcc > 1.1) {
        this.skidAcc = 0;
        const bx = this.x - fx * 1.1, bz = this.z - fz * 1.1;
        this.game.fx.skid(bx, bz, this.heading);
        if (Math.random() < 0.7) this.game.fx.smoke(bx + (Math.random() - 0.5) * 2, 0.25, bz + (Math.random() - 0.5) * 2, 0.55, 0xd8d8d8, 0.55);
      }
      this.game.onDrift?.(Math.abs(fwd) * dt * 0.55, this);
    }
    if (isBoat && water && this.speed > 5 && Math.random() < dt * 20) this.game.fx.wake(this.x - fx * 2.2, 0.35, this.z - fz * 2.2);
    if (!jet) { this.resolveSolids(dt); this.hitProps(); }
  }

  resolveSolids(dt) {
    const solids = this.world.nearestSolids(this.x, this.z, this.radius + 6);
    for (const s of solids) {
      const cx = clamp(this.x, s.x - s.hw, s.x + s.hw);
      const cz = clamp(this.z, s.z - s.hd, s.z + s.hd);
      let dx = this.x - cx, dz = this.z - cz;
      let d = Math.hypot(dx, dz);
      if (d < 0.0001) {
        const left = this.x - (s.x - s.hw), right = (s.x + s.hw) - this.x;
        const up = this.z - (s.z - s.hd), down = (s.z + s.hd) - this.z;
        const m = Math.min(left, right, up, down);
        if (m === left) { dx = -1; dz = 0; } else if (m === right) { dx = 1; dz = 0; }
        else if (m === up) { dx = 0; dz = -1; } else { dx = 0; dz = 1; }
        d = 0.0001;
      }
      if (d < this.radius) {
        const nx = dx / d, nz = dz / d;
        const pen = this.radius - d;
        this.x += nx * pen; this.z += nz * pen;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          const impact = -vn;
          this.vx -= nx * vn * 1.4; this.vz -= nz * vn * 1.4;
          this.vx *= 0.72; this.vz *= 0.72;
          if (impact > 4) {
            this.game.fx.sparks(this.x - nx * this.radius, 0.8, this.z - nz * this.radius, Math.min(10, impact));
            this.game.audio?.crash(Math.min(1, impact / 30));
            this.game.shake(Math.min(0.45, impact * 0.012));
            this.damage(impact * 1.3, 'wall');
          }
        }
      }
    }
  }

  hitProps() {
    const props = this.world.nearestProps(this.x, this.z, this.radius + 2.6);
    for (const p of props) {
      const d = Math.hypot(this.x - p.x, this.z - p.z);
      if (d > this.radius + p.radius + 0.4) continue;
      const hard = p.kind === 'tree' || p.kind === 'palm' || p.kind === 'rock';
      const dmg = hard ? 7 : (p.kind === 'sign' || p.kind === 'hydrant' || p.kind === 'lamp') ? 3 : 1.2;
      this.world.breakProp(p, (pp, colors) => { this.game.onSmash?.(pp, colors); });
      if (this.speed > 3) {
        const slow = hard ? 0.72 : 0.94;
        this.vx *= slow; this.vz *= slow;
        this.game.audio?.crash(0.25);
        if (hard) this.game.shake(0.12);
        this.damage(dmg, 'prop');
      }
    }
  }

  updateHeli(dt, input, time) {
    const stats = this.stats;
    const fwdTarget = (input.throttle || 0) > 0 ? stats.speed : 0;
    const cur = this.forwardSpeed;
    const acc = stats.accel * 0.8;
    const newFwd = cur + clamp(fwdTarget - cur, -acc * dt * 2, acc * dt);
    this.heading += (input.steer || 0) * stats.handling * 0.65 * dt;
    this.steerVisual = lerp(this.steerVisual, input.steer || 0, Math.min(1, dt * 6));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.vx = fx * newFwd; this.vz = fz * newFwd;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.vy = ((input.ascend ? 1 : 0) - (input.descend ? 1 : 0)) * 14;
    this.y = clamp(this.y + this.vy * dt, 0, 68);
    this.airborne = this.y > 0.2;
    const limit = this.world.half - 16;
    this.x = clamp(this.x, -limit, limit); this.z = clamp(this.z, -limit, limit);
    if (this.group.userData.rotor) this.group.userData.rotor.rotation.y += dt * 26;
    if (this.group.userData.tailRotor) this.group.userData.tailRotor.rotation.x += dt * 30;
    if (this.y < 14 && Math.random() < dt * 12) this.game.fx.dust(this.x + (Math.random() - 0.5) * 4, 0.2, this.z + (Math.random() - 0.5) * 4, 0.9);
    if (this.y < 16) { this.resolveSolids(dt); this.damage(0, 'none'); }
  }

  updatePlane(dt, input, time) {
    const stats = this.stats;
    const water = this.world.isWater(this.x, this.z);
    const ground = this.y <= 0.2;
    let fwd = this.forwardSpeed;
    if (ground) { fwd += stats.accel * 0.85 * dt; fwd -= fwd * 0.08 * dt; }
    else { fwd += stats.accel * 0.3 * dt; fwd -= fwd * 0.06 * dt; }
    fwd = clamp(fwd, 0, stats.speed);
    this.heading += (input.steer || 0) * stats.handling * (0.35 + fwd / stats.speed) * dt;
    this.steerVisual = lerp(this.steerVisual, input.steer || 0, Math.min(1, dt * 6));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.vx = fx * fwd; this.vz = fz * fwd;
    this.x += this.vx * dt; this.z += this.vz * dt;
    if (ground && input.ascend && fwd > stats.speed * 0.42) this.vy = 7;
    else if (!ground) this.vy = input.ascend ? 9 : input.descend ? -12 : 0;
    else this.vy = 0;
    this.y = clamp(this.y + this.vy * dt, 0, 90);
    if (this.y > 0.5) { this.airborne = true; this.onRamp = false; }
    if (this.y <= 0.5 && this.airborne) { if (this.vy < -7) this.damage(30, 'landing'); this.airborne = false; this.y = 0; this.game.fx.dust(this.x, 0.2, this.z, 1.4); }
    if (ground && water) { this.damage(dt * 12, 'water'); this.game.fx.splash(this.x, 0.3, this.z, 1); }
    if (this.group.userData.rotor) this.group.userData.rotor.rotation.z += dt * 40;
    const limit = this.world.half - 16;
    this.x = clamp(this.x, -limit, limit); this.z = clamp(this.z, -limit, limit);
    if (this.y < 20) this.resolveSolids(dt);
  }

  damage(amount, source) {
    if (!this.alive || amount <= 0) return;
    if (this.isPlayer && this.game.playerInvuln > 0) return;
    this.health -= amount;
    if (this.isPlayer) this.game.onPlayerDamage?.(amount, source);
    if (this.health <= 0) { this.health = 0; this.destroy(source); }
  }
  destroy(source) {
    if (this.destroyed) return;
    this.destroyed = true; this.alive = false;
    const big = this.kind === 'tank' || this.def.type === 'SWAT' || this.defId === 'heli' || this.defId === 'plane';
    this.game.fx.explode(this.x, this.y + 0.9, this.z, big ? 2.2 : 1.3);
    this.game.audio?.explosion(big ? 1.2 : 0.8);
    this.game.removeCar(this);
    this.game.onCarDestroyed?.(this, source);
  }
  heal(amount) { this.health = Math.min(this.maxHealth, this.health + amount); }
  dispose() { this.game.scene.remove(this.group); this.game.fx?.smoke?.(this.x, this.y + 1, this.z, 1.4, 0x333333); }
}

export class Character {
  constructor(game, x, z, jacketColor = 0x2d6bff) {
    this.game = game;
    this.x = x; this.z = z; this.y = 0;
    this.heading = 0; this.stride = 0; this.speed = 0;
    this.health = 100; this.maxHealth = 100; this.alive = true; this.radius = 0.6; this.swimming = false;
    this.group = buildCharacter(jacketColor);
    this.group.position.set(x, 0, z);
    game.scene.add(this.group);
  }
  update(dt, input) {
    if (!this.alive) return;
    let ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let iz = (input.back ? 1 : 0) - (input.forward ? 1 : 0);
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const water = this.game.world.isWater(this.x, this.z);
    this.swimming = water;
    const speed = water ? 4 : 8.6;
    this.speed = Math.hypot(ix, iz) * speed;
    this.x += ix * speed * dt; this.z += iz * speed * dt;
    if (len > 0.1) this.heading = Math.atan2(ix, iz);
    this.stride += dt * (water ? 5 : 12) * Math.min(1, Math.hypot(ix, iz));
    this.group.position.set(this.x, water ? 0.1 + Math.sin(this.stride * 2) * 0.08 : 0, this.z);
    this.group.rotation.y = this.heading;
    animateCharacter(this.group, this.stride, this.speed);
    if (water && Math.random() < dt * 6) this.game.fx.splash(this.x + (Math.random() - 0.5), 0.25, this.z + (Math.random() - 0.5), 0.5);
    const solids = this.game.world.nearestSolids(this.x, this.z, 2);
    for (const s of solids) {
      const cx = clamp(this.x, s.x - s.hw, s.x + s.hw);
      const cz = clamp(this.z, s.z - s.hd, s.z + s.hd);
      const dx = this.x - cx, dz = this.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < this.radius && d > 0.0001) { this.x = cx + (dx / d) * this.radius; this.z = cz + (dz / d) * this.radius; }
    }
    const limit = this.game.world.half - 16;
    this.x = clamp(this.x, -limit, limit); this.z = clamp(this.z, -limit, limit);
  }
  r(a, b) { return a + Math.random() * (b - a); }
  damage(n) {
    if (!this.alive) return;
    this.health -= n;
    this.game.onPlayerDamage?.(n, 'foot');
    if (this.health <= 0) { this.health = 0; this.alive = false; this.game.onFootDeath?.(); }
  }
  dispose() { this.game.scene.remove(this.group); }
}

export class MoneyPickup {
  constructor(game, x, z, amount) {
    this.game = game; this.x = x; this.z = z; this.amount = amount; this.collected = false;
    this.phase = Math.random() * 6.28;
    const g = new THREE.Group();
    const colors = [0x2f9e44, 0x3fbf57, 0x8bd99c];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.62), new THREE.MeshLambertMaterial({ color: colors[i], flatShading: true }));
      m.position.y = i * 0.11; m.rotation.y = i * 0.22; m.castShadow = true; g.add(m);
    }
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.4), new THREE.MeshLambertMaterial({ color: 0xe9ffe9 }));
    mark.position.y = 0.36; g.add(mark);
    g.position.set(x, 1.1, z); this.group = g; game.scene.add(g);
  }
  update(dt, t) { this.group.rotation.y = t * 2 + this.phase; this.group.position.y = 1.05 + Math.sin(t * 2.4 + this.phase) * 0.16; }
  collect() { if (this.collected) return; this.collected = true; this.game.scene.remove(this.group); }
}

export class SupplyCrate {
  constructor(game, x, z, item) {
    this.game = game; this.x = x; this.z = z; this.y = 60; this.vy = -3; this.item = item;
    this.collected = false; this.landed = false;
    const g = new THREE.Group();
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), new THREE.MeshLambertMaterial({ color: 0x9a6a32, flatShading: true }));
    crate.castShadow = true; g.add(crate);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.25, 1.86), new THREE.MeshLambertMaterial({ color: 0xffc61a, flatShading: true })); g.add(band);
    const chute = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.8, 8), new THREE.MeshLambertMaterial({ color: 0xff5a4d, flatShading: true, side: THREE.DoubleSide }));
    chute.position.y = 4.2; chute.castShadow = true; g.add(chute);
    const ropeMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.06), ropeMat); rope.position.set(ox * 0.75, 2, oz * 0.75); g.add(rope);
    }
    this.chute = chute; g.position.set(x, this.y, z); this.group = g; game.scene.add(g);
  }
  update(dt, t) {
    if (this.collected) return;
    if (!this.landed) {
      this.vy = Math.max(-4.5, this.vy - dt * 2.4); this.y += this.vy * dt;
      this.group.position.y = this.y; this.group.rotation.y = t * 0.4;
      if (this.y <= 0.9) {
        this.y = 0.9; this.landed = true; this.chute.visible = false;
        this.game.fx.dust(this.x, 0.2, this.z, 1.2); this.game.audio?.land(); this.group.position.y = 0.9;
      }
    } else { this.group.rotation.y = Math.sin(t) * 0.1; this.group.position.y = 0.9 + Math.sin(t * 2) * 0.04; }
  }
  collect() { if (this.collected) return; this.collected = true; this.game.scene.remove(this.group); }
}
