import * as THREE from 'three';
const colorCache = new Map();
function lambert(color) {
  let m = colorCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true }); colorCache.set(color, m); }
  return m;
}
export class Effects {
  constructor(game) {
    this.game = game; this.scene = game.scene;
    this.parts = []; this.maxParts = 300;
    this.cubeGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.sparkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    this.smokeGeo = new THREE.IcosahedronGeometry(0.7, 0);
    this.debrisPool = []; this.smokePool = [];
    this.skidGeo = new THREE.PlaneGeometry(0.9, 2.6); this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({ color: 0x16191f, transparent: true, opacity: 0.5, depthWrite: false });
    this.wakeMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.45, depthWrite: false });
    this.marks = []; this.maxMarks = 230;
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.visible = false; this.flashLife = 0; this.scene.add(this.flash);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.35, 24), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ringLife = 0; this.scene.add(this.ring);
  }
  addPart(kind, mesh, opts) {
    if (this.parts.length >= this.maxParts) {
      const old = this.parts.shift();
      this.scene.remove(old.mesh);
      if (old.kind === 'smoke') this.smokePool.push(old.mesh); else this.debrisPool.push(old.mesh);
    }
    const p = { kind, mesh, vx: opts.vx || 0, vy: opts.vy || 0, vz: opts.vz || 0, grav: opts.grav ?? 22, life: opts.life || 1, maxLife: opts.life || 1, spin: opts.spin || 0, drag: opts.drag ?? 0.4, grow: opts.grow || 0, baseOpacity: opts.baseOpacity ?? 1, fade: opts.fade || 'shrink' };
    this.parts.push(p); return p;
  }
  debris(x, y, z, colors, count = 10, power = 8) {
    for (let i = 0; i < count; i++) {
      let mesh = this.debrisPool.pop();
      if (!mesh) { mesh = new THREE.Mesh(this.cubeGeo, lambert(0xffffff)); mesh.castShadow = true; }
      mesh.geometry = this.cubeGeo;
      mesh.material = lambert(colors[i % colors.length]);
      mesh.visible = true; mesh.scale.setScalar(0.4 + Math.random() * 0.9);
      mesh.position.set(x + (Math.random() - 0.5) * 1.2, y + Math.random() * 1.2, z + (Math.random() - 0.5) * 1.2);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.scene.add(mesh);
      this.addPart('debris', mesh, { vx: (Math.random() - 0.5) * power, vy: Math.random() * power * 0.9 + 2, vz: (Math.random() - 0.5) * power, grav: 26, life: 1.1 + Math.random() * 1.2, spin: 8 });
    }
  }
  smoke(x, y, z, scale = 1, color = 0x555555, opacity = 0.6, life = 1.3) {
    let mesh = this.smokePool.pop();
    if (!mesh) { mesh = new THREE.Mesh(this.smokeGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); }
    mesh.material.color.setHex(color); mesh.material.opacity = opacity; mesh.visible = true;
    mesh.scale.setScalar(scale * (0.8 + Math.random() * 0.5));
    mesh.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.3) * 0.5, z + (Math.random() - 0.5) * 0.6);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.scene.add(mesh);
    this.addPart('smoke', mesh, { vx: (Math.random() - 0.5) * 1.4, vy: 1.4 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 1.4, grav: -1.1, life, spin: 1.2, grow: 1.5, baseOpacity: opacity, fade: 'fade' });
  }
  sparks(x, y, z, count = 6) {
    for (let i = 0; i < count; i++) {
      let mesh = this.debrisPool.pop();
      if (!mesh) mesh = new THREE.Mesh(this.sparkGeo, lambert(0xffffff));
      mesh.geometry = this.sparkGeo; mesh.material = lambert(Math.random() < 0.5 ? 0xffd166 : 0xfff3c4);
      mesh.visible = true; mesh.scale.setScalar(1); mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.addPart('spark', mesh, { vx: (Math.random() - 0.5) * 14, vy: Math.random() * 9 + 2, vz: (Math.random() - 0.5) * 14, grav: 28, life: 0.45 + Math.random() * 0.3 });
    }
  }
  dust(x, y, z, scale = 1) { this.smoke(x, y, z, 0.6 * scale, 0xd8c9a8, 0.4, 0.8); }
  splash(x, y, z, scale = 1) {
    for (let i = 0; i < 6 * scale; i++) {
      let mesh = this.debrisPool.pop();
      if (!mesh) mesh = new THREE.Mesh(this.cubeGeo, lambert(0xffffff));
      mesh.geometry = this.cubeGeo; mesh.material = lambert(0xd8f6ff); mesh.visible = true;
      mesh.scale.set(0.25, 0.6, 0.25); mesh.position.set(x + (Math.random() - 0.5) * 1.4, y, z + (Math.random() - 0.5) * 1.4);
      this.scene.add(mesh);
      this.addPart('spark', mesh, { vx: (Math.random() - 0.5) * 4, vy: 4 + Math.random() * 5, vz: (Math.random() - 0.5) * 4, grav: 24, life: 0.5 + Math.random() * 0.3 });
    }
  }
  wake(x, y, z) {
    const mesh = new THREE.Mesh(this.skidGeo, this.wakeMat);
    mesh.position.set(x, y, z); mesh.scale.set(1.4, 1, 1.8);
    this.scene.add(mesh); this.addMark(mesh, 2.4);
  }
  ember(x, y, z) {
    let mesh = this.debrisPool.pop();
    if (!mesh) mesh = new THREE.Mesh(this.sparkGeo, lambert(0xffffff));
    mesh.geometry = this.sparkGeo; mesh.material = lambert(Math.random() < 0.5 ? 0xff7a1a : 0xffc61a); mesh.visible = true;
    mesh.scale.setScalar(0.8); mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.addPart('spark', mesh, { vx: (Math.random() - 0.5) * 2.4, vy: 2.6 + Math.random() * 2.6, vz: (Math.random() - 0.5) * 2.4, grav: -2, life: 0.7 + Math.random() * 0.4 });
  }
  muzzle(x, y, z) { for (let i = 0; i < 5; i++) this.sparks(x, y, z, 1); this.smoke(x, y, z, 0.6, 0x9a9a9a, 0.5, 0.5); }
  explode(x, y, z, scale = 1) {
    this.flash.position.set(x, y + 0.5, z); this.flash.scale.setScalar(2 * scale); this.flash.material.opacity = 0.95;
    this.flash.visible = true; this.flashLife = 0.32;
    this.ring.position.set(x, 0.2, z); this.ring.scale.setScalar(1); this.ring.material.opacity = 0.9; this.ring.visible = true; this.ringLife = 0.55;
    this.debris(x, y + 0.3, z, [0xff7a1a, 0xffb703, 0xff3b30, 0x2b2b2b], Math.round(14 * scale), 10 * scale);
    for (let i = 0; i < 5 * scale; i++) this.smoke(x + (Math.random() - 0.5) * 3 * scale, y + 0.5, z + (Math.random() - 0.5) * 3 * scale, 1.6 * scale, 0x3a3a3a, 0.6, 1.6);
    for (let i = 0; i < 3; i++) this.smoke(x + (Math.random() - 0.5) * 2, y + 1.2, z + (Math.random() - 0.5) * 2, 1.1, 0xffa733, 0.5, 0.6);
    this.sparks(x, y + 0.5, z, Math.round(10 * scale));
  }
  skid(x, z, angle) {
    const mesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    mesh.position.set(x, 0.1, z); mesh.rotation.y = angle; mesh.scale.set(1, 1, 1.2);
    this.scene.add(mesh); this.addMark(mesh, 14);
  }
  addMark(mesh, life) {
    this.marks.push({ mesh, life, max: life });
    if (this.marks.length > this.maxMarks) this.scene.remove(this.marks.shift().mesh);
  }
  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        if (p.kind === 'smoke') { p.mesh.visible = false; this.smokePool.push(p.mesh); }
        else { p.mesh.visible = false; this.debrisPool.push(p.mesh); }
        this.parts.splice(i, 1); continue;
      }
      p.vy -= p.grav * dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
      const damp = Math.exp(-p.drag * dt); p.vx *= damp; p.vz *= damp;
      if (p.mesh.position.y < 0.15) { p.mesh.position.y = 0.15; p.vy *= -0.25; p.vx *= 0.7; p.vz *= 0.7; }
      p.mesh.rotation.x += p.spin * dt; p.mesh.rotation.z += p.spin * 0.8 * dt;
      const t = 1 - p.life / p.maxLife;
      if (p.kind === 'smoke') {
        p.mesh.material.opacity = Math.max(0, p.baseOpacity * (1 - t));
        p.mesh.scale.multiplyScalar(1 + dt * 0.9);
      } else if (p.fade === 'shrink' && p.life < 0.3) p.mesh.scale.multiplyScalar(0.9);
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]; m.life -= dt;
      if (m.life <= 0) { this.scene.remove(m.mesh); this.marks.splice(i, 1); }
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flash.material.opacity = Math.max(0, this.flashLife * 3);
      this.flash.scale.multiplyScalar(1 + dt * 5);
      if (this.flashLife <= 0) this.flash.visible = false;
    }
    if (this.ringLife > 0) {
      this.ringLife -= dt; const t = 1 - this.ringLife / 0.55;
      this.ring.scale.setScalar(1 + t * 9); this.ring.material.opacity = 0.9 * (1 - t);
      if (this.ringLife <= 0) this.ring.visible = false;
    }
  }
  clear() {
    for (const p of this.parts) this.scene.remove(p.mesh);
    for (const m of this.marks) this.scene.remove(m.mesh);
    this.parts = []; this.marks = []; this.smokePool = []; this.debrisPool = [];
    this.flash.visible = false; this.ring.visible = false;
  }
}
