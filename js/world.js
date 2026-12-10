import * as THREE from 'three';
import { box, quad, mergeAll, flatMaterial, circleGeo, ringGeo, rampGeo, makeTextTexture } from './geo.js';
import { COLORS } from './config.js';

const CELL = 96;
const GRID = 22;
const ROAD_HALF = 10;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LAND_COLORS = { city: 0x9aa08e, suburb: 0x7cc16a, park: 0x6cb85c, desert: 0xe2c98d, beach: 0xe7cf92, airport: 0x8d9a7c, base: 0x8f9474, track: 0x78b05c, water: 0x1c6f9e };
const PROP_RADIUS = { tree: 1.15, palm: 1.0, cactus: 0.85, bush: 1.0, hydrant: 0.35, sign: 0.45, fence: 2.0, lamp: 0.45, rock: 1.1, crate: 0.8, tire: 0.8 };
const PROP_DEBRIS = {
  tree: [0x4f9c43, 0x3d8437, 0x6e4a2c], palm: [0x53a84a, 0x6b4a2b], cactus: [0x3f9143, 0x2f7a36], bush: [0x4f9c43, 0x3c7a33],
  hydrant: [0xff3b30, 0xc81e1e], sign: [0xffc61a, 0x2d6bff, 0x6c7480], fence: [0xd9c8a3, 0xb9a47c], lamp: [0x6f7684, 0xfff3c4],
  rock: [0x9a938a, 0x7e7870], crate: [0xb98a4e, 0x9a6f3c], tire: [0x1b1f26, 0x2f3540],
};

export class World {
  constructor(scene, seed = 1) {
    this.scene = scene; this.seed = seed; this.rng = mulberry32(seed);
    this.cell = CELL; this.grid = GRID; this.roadHalf = ROAD_HALF; this.half = (CELL * GRID) / 2;
    this.cellType = []; this.waterCells = new Set(); this.landmarks = []; this.specialLocations = [];
    this.solids = []; this.solidBuckets = new Map(); this.props = []; this.propBuckets = new Map();
    this.propKinds = []; this.ramps = []; this.moneyPoints = []; this.vehicleSpawns = [];
    this.roadSegments = []; this.trafficLinks = new Map(); this.waterMat = null; this.waterTex = null; this.ground = null;
    this.group = new THREE.Group(); this.group.name = 'world'; scene.add(this.group);
    this.buildTerrain();
    this.buildGround();
    this.buildRoads();
    this.buildSidewalks();
    this.buildBuildings();
    this.buildBoundary();
    this.buildLandmarks();
    this.scatterProps();
    this.buildProps();
    this.buildRamps();
    this.scatterMoney();
    this.buildTrafficGraph();
    this.buildSpawnVehicles();
    this.spawn = this.roadNodePos(11, 11);
    this.spawn.heading = 0;
  }
  r(a, b) { return a + this.rng() * (b - a); }
  ri(a, b) { return Math.floor(this.r(a, b + 1)); }
  chance(p) { return this.rng() < p; }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }
  cellCenter(i, j) { return { x: (i - GRID / 2 + 0.5) * CELL, z: (j - GRID / 2 + 0.5) * CELL }; }
  roadNodePos(i, j) { return { x: (i - GRID / 2) * CELL, z: (j - GRID / 2) * CELL }; }
  typeAt(i, j) { if (i < 0 || j < 0 || i >= GRID || j >= GRID) return 'none'; return this.cellType[j][i]; }
  isWater(x, z) { const i = Math.floor(x / CELL + GRID / 2); const j = Math.floor(z / CELL + GRID / 2); return this.typeAt(i, j) === 'water'; }
  isWaterCell(i, j) { return this.typeAt(i, j) === 'water'; }

  buildTerrain() {
    for (let j = 0; j < GRID; j++) {
      const row = [];
      for (let i = 0; i < GRID; i++) {
        let t;
        const dc = Math.hypot(i - 10.5, j - 10.5);
        if (dc < 4.6) t = this.chance(0.9) ? 'city' : 'park';
        else if (dc < 9.2) t = this.chance(0.78) ? 'suburb' : (this.chance(0.5) ? 'park' : 'desert');
        else t = this.chance(0.68) ? 'desert' : (this.chance(0.55) ? 'suburb' : 'park');
        if ((t === 'city' || t === 'suburb') && this.chance(0.09)) t = 'park';
        row.push(t);
      }
      this.cellType.push(row);
    }
    const reserve = (i0, i1, j0, j1, type) => { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cellType[j][i] = type; };
    reserve(2, 6, 18, 20, 'airport');
    reserve(17, 20, 17, 20, 'base');
    reserve(17, 20, 2, 5, 'track');
    for (let j = 2; j < 11; j++) {
      for (let i = 2; i < 11; i++) {
        const ex = (i - 6) / 3.4, ez = (j - 6.5) / 2.9;
        if (ex * ex + ez * ez < 1) { this.cellType[j][i] = 'water'; this.waterCells.add(`${i},${j}`); }
      }
    }
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        if (this.cellType[j][i] === 'water') continue;
        let near = false;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (this.isWaterCell(i + di, j + dj)) near = true;
        if (!near) continue;
        const t = this.cellType[j][i];
        if (t !== 'airport' && t !== 'base' && t !== 'track') this.cellType[j][i] = 'beach';
      }
    }
  }

  buildGround() {
    const geos = [];
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const t = this.cellType[j][i];
        const c = this.cellCenter(i, j);
        let color = LAND_COLORS[t] || 0x7cc16a;
        if (t !== 'water') {
          const col = new THREE.Color(color);
          col.offsetHSL(0, 0, this.r(-0.035, 0.035));
          geos.push(quad(CELL, CELL, col.getHex(), c.x, 0, c.z));
        } else geos.push(quad(CELL, CELL, 0x24526b, c.x, -0.7, c.z));
      }
    }
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; this.group.add(mesh); this.ground = mesh;
    const wg = [];
    for (const key of this.waterCells) {
      const [i, j] = key.split(',').map(Number);
      const c = this.cellCenter(i, j);
      wg.push(quad(CELL, CELL, 0xffffff, c.x, 0.3, c.z));
    }
    const tex = this.makeWaterTexture(); this.waterTex = tex;
    this.waterMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 0.88, color: 0x43a6d8, depthWrite: false });
    const water = new THREE.Mesh(mergeAll(wg), this.waterMat);
    water.receiveShadow = true; water.renderOrder = 1; this.group.add(water);
    const foam = [];
    for (const key of this.waterCells) {
      const [i, j] = key.split(',').map(Number);
      const c = this.cellCenter(i, j), e = CELL / 2;
      if (!this.isWaterCell(i, j - 1)) foam.push(quad(CELL, 2.4, 0xffffff, c.x, 0.34, c.z - e + 1.2));
      if (!this.isWaterCell(i, j + 1)) foam.push(quad(CELL, 2.4, 0xffffff, c.x, 0.34, c.z + e - 1.2));
      if (!this.isWaterCell(i - 1, j)) foam.push(quad(2.4, CELL, 0xffffff, c.x - e + 1.2, 0.34, c.z));
      if (!this.isWaterCell(i + 1, j)) foam.push(quad(2.4, CELL, 0xffffff, c.x + e - 1.2, 0.34, c.z));
    }
    const foamMesh = new THREE.Mesh(mergeAll(foam), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.45, depthWrite: false }));
    foamMesh.renderOrder = 2; this.group.add(foamMesh);
  }

  makeWaterTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2b86b4'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); const y = i * 20 + 6;
      for (let x = 0; x <= 128; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.15 + i) * 3);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    return t;
  }

  roadSegmentOk(horizontal, i, j) {
    if (horizontal) return this.typeAt(i, j - 1) !== 'water' && this.typeAt(i, j) !== 'water';
    return this.typeAt(i - 1, j) !== 'water' && this.typeAt(i, j) !== 'water';
  }

  buildRoads() {
    const geos = [], lines = [], dashes = [], crossings = [], segs = [];
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        if (!this.roadSegmentOk(true, i, j)) continue;
        const a = this.roadNodePos(i, j), b = this.roadNodePos(i + 1, j);
        const cx = (a.x + b.x) / 2, cz = a.z;
        geos.push(quad(CELL + 1, ROAD_HALF * 2, 0x3d424a, cx, 0.06, cz));
        for (let k = 0; k < 2; k++) geos.push(quad(this.r(6, 16), this.r(2, 6), this.r(0.02, 0.05) > 0 ? 0x34383f : 0x454a52, cx + this.r(-30, 30), 0.062, cz + this.r(-6, 6)));
        for (let d = -CELL / 2 + 6; d < CELL / 2 - 2; d += 10) dashes.push(quad(5, 0.42, COLORS.roadLine, cx + d, 0.075, cz));
        lines.push(quad(CELL, 0.28, 0xd7d2c0, cx, 0.072, cz - ROAD_HALF + 0.8));
        lines.push(quad(CELL, 0.28, 0xd7d2c0, cx, 0.072, cz + ROAD_HALF - 0.8));
        segs.push({ h: true, i, j, x: cx, z: cz });
      }
    }
    for (let i = 0; i <= GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        if (!this.roadSegmentOk(false, i, j)) continue;
        const a = this.roadNodePos(i, j), b = this.roadNodePos(i, j + 1);
        const cx = a.x, cz = (a.z + b.z) / 2;
        geos.push(quad(ROAD_HALF * 2, CELL + 1, 0x3d424a, cx, 0.061, cz));
        for (let d = -CELL / 2 + 6; d < CELL / 2 - 2; d += 10) dashes.push(quad(0.42, 5, COLORS.roadLine, cx, 0.075, cz + d));
        lines.push(quad(0.28, CELL, 0xd7d2c0, cx - ROAD_HALF + 0.8, 0.072, cz));
        lines.push(quad(0.28, CELL, 0xd7d2c0, cx + ROAD_HALF - 0.8, 0.072, cz));
        segs.push({ h: false, i, j, x: cx, z: cz });
      }
    }
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        if (!this.hasRoadNeighbor(i, j)) continue;
        const t = this.typeAt(i, j);
        if (t !== 'city' && t !== 'suburb' && this.chance(0.6)) continue;
        const p = this.roadNodePos(i, j);
        for (let k = -3; k <= 3; k++) {
          crossings.push(quad(1.1, 3.4, 0xe7e2d2, p.x + k * 1.9, 0.076, p.z - ROAD_HALF - 2.4));
          crossings.push(quad(1.1, 3.4, 0xe7e2d2, p.x + k * 1.9, 0.076, p.z + ROAD_HALF + 2.4));
          crossings.push(quad(3.4, 1.1, 0xe7e2d2, p.x - ROAD_HALF - 2.4, 0.076, p.z + k * 1.9));
          crossings.push(quad(3.4, 1.1, 0xe7e2d2, p.x + ROAD_HALF + 2.4, 0.076, p.z + k * 1.9));
        }
      }
    }
    const roadMesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    roadMesh.receiveShadow = true; this.group.add(roadMesh);
    const lineMesh = new THREE.Mesh(mergeAll(lines.concat(dashes, crossings)), new THREE.MeshLambertMaterial({ vertexColors: true }));
    lineMesh.receiveShadow = true; this.group.add(lineMesh);
    this.roadSegments = segs;
  }

  hasRoadNeighbor(i, j) {
    if (j < GRID && this.roadSegmentOk(true, i, j)) return true;
    if (i < GRID && this.roadSegmentOk(false, i, j)) return true;
    if (j > 0 && this.roadSegmentOk(true, i, j - 1)) return true;
    if (i > 0 && this.roadSegmentOk(false, i - 1, j)) return true;
    return false;
  }

  buildSidewalks() {
    const geos = [], curb = [];
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        if (this.cellType[j][i] === 'water') continue;
        const c = this.cellCenter(i, j), edge = CELL / 2 - ROAD_HALF, band = 4.2, y = 0.18;
        geos.push(box(edge * 2, 0.22, band, 0xb9b3a3, c.x, y, c.z - edge + band / 2));
        geos.push(box(edge * 2, 0.22, band, 0xb9b3a3, c.x, y, c.z + edge - band / 2));
        geos.push(box(band, 0.22, edge * 2 - band * 2, 0xb9b3a3, c.x - edge + band / 2, y, c.z));
        geos.push(box(band, 0.22, edge * 2 - band * 2, 0xb9b3a3, c.x + edge - band / 2, y, c.z));
        curb.push(box(edge * 2, 0.26, 0.4, 0xa8a292, c.x, y + 0.02, c.z - edge + 0.2));
        curb.push(box(edge * 2, 0.26, 0.4, 0xa8a292, c.x, y + 0.02, c.z + edge - 0.2));
        curb.push(box(0.4, 0.26, edge * 2, 0xa8a292, c.x - edge + 0.2, y + 0.02, c.z));
        curb.push(box(0.4, 0.26, edge * 2, 0xa8a292, c.x + edge - 0.2, y + 0.02, c.z));
      }
    }
    const mesh = new THREE.Mesh(mergeAll(geos.concat(curb)), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; this.group.add(mesh);
  }

  buildBuildings() {
    const walls = [], glass = [], roofs = [];
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const t = this.cellType[j][i];
        if (t !== 'city' && t !== 'suburb') continue;
        if (this.chance(0.16)) continue;
        const c = this.cellCenter(i, j), city = t === 'city', dc = Math.hypot(i - 10.5, j - 10.5);
        const lots = [];
        if (city) { lots.push([-17, -17], [17, -17], [-17, 17], [17, 17]); if (this.chance(0.25)) lots.splice(this.ri(0, 3), 1); }
        else { lots.push([this.chance(0.5) ? -15 : 15, this.r(-14, 14)]); if (this.chance(0.4)) lots.push([this.chance(0.5) ? -15 : 15, this.r(-16, 16)]); }
        for (const [lx, lz] of lots) {
          if (this.chance(0.18)) continue;
          const w = this.r(13, city ? 27 : 24), d = this.r(13, city ? 27 : 24);
          const maxH = city ? 62 : 17;
          const h = city ? this.r(12, Math.max(14, maxH - dc * 4.2)) : this.r(6.5, 16);
          const bx = c.x + lx + this.r(-2.5, 2.5), bz = c.z + lz + this.r(-2.5, 2.5);
          const color = this.pick(COLORS.building);
          walls.push(box(w, h, d, color, bx, h / 2, bz));
          roofs.push(box(w + 0.7, 0.7, d + 0.7, this.pick(COLORS.roof), bx, h + 0.35, bz));
          if (this.chance(0.7)) roofs.push(box(this.r(2, 5), this.r(1.2, 2.6), this.r(2, 5), 0x8c939e, bx + this.r(-w * 0.22, w * 0.22), h + 1.2, bz + this.r(-d * 0.22, d * 0.22)));
          if (this.chance(0.25)) roofs.push(box(0.3, this.r(4, 10), 0.3, 0x4a5160, bx, h + 4.5, bz));
          const bands = Math.min(9, Math.floor(h / 3.4));
          for (let f = 1; f <= bands; f++) {
            const wy = (f / (bands + 1)) * h;
            const glassC = this.chance(0.25) ? 0xf2d489 : COLORS.glass;
            glass.push(box(w - 3.2, 1.15, 0.18, glassC, bx, wy, bz + d / 2 + 0.02));
            glass.push(box(w - 3.2, 1.15, 0.18, glassC, bx, wy, bz - d / 2 - 0.02));
            glass.push(box(0.18, 1.15, d - 3.2, glassC, bx + w / 2 + 0.02, wy, bz));
            glass.push(box(0.18, 1.15, d - 3.2, glassC, bx - w / 2 - 0.02, wy, bz));
          }
          glass.push(box(2.2, 3, 0.22, 0x2a3548, bx, 1.5, bz + d / 2 + 0.02));
          this.addSolid(bx, bz, w / 2 + 0.25, d / 2 + 0.25);
        }
      }
    }
    if (walls.length) {
      const wallMesh = new THREE.Mesh(mergeAll(walls), new THREE.MeshLambertMaterial({ vertexColors: true }));
      wallMesh.castShadow = true; wallMesh.receiveShadow = true; this.group.add(wallMesh);
      const glassMesh = new THREE.Mesh(mergeAll(glass), new THREE.MeshLambertMaterial({ vertexColors: true }));
      glassMesh.receiveShadow = true; this.group.add(glassMesh);
      const roofMesh = new THREE.Mesh(mergeAll(roofs), new THREE.MeshLambertMaterial({ vertexColors: true }));
      roofMesh.castShadow = true; roofMesh.receiveShadow = true; this.group.add(roofMesh);
    }
  }

  buildBoundary() {
    const geos = [];
    const b = this.half - 4;
    for (let s = -b; s < b; s += 24) {
      geos.push(box(20, 2.2, 2, 0x2f3540, s + 10, 1.1, -b));
      geos.push(box(20, 2.2, 2, 0x2f3540, s + 10, 1.1, b));
      geos.push(box(2, 2.2, 20, 0x2f3540, -b, 1.1, s + 10));
      geos.push(box(2, 2.2, 20, 0x2f3540, b, 1.1, s + 10));
      geos.push(box(0.6, 3.4, 0.6, 0xffc61a, s + 10, 1.7, -b));
      geos.push(box(0.6, 3.4, 0.6, 0xffc61a, s + 10, 1.7, b));
    }
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
    this.addSolid(0, -b, b, 1.4); this.addSolid(0, b, b, 1.4);
    this.addSolid(-b, 0, 1.4, b); this.addSolid(b, 0, 1.4, b);
  }

  addSign(text, x, z, angle = 0, color = '#ffc61a') {
    const tex = makeTextTexture(text, '#111827', color, 512, 128);
    const geo = new THREE.PlaneGeometry(13, 3.25);
    geo.rotateY(angle);
    const plane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
    plane.position.set(x, 6.2, z); this.group.add(plane);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x424b5a, flatShading: true });
    for (const off of [-4.8, 4.8]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6.2, 0.35), poleMat);
      pole.position.set(x + Math.cos(angle) * off, 3.1, z - Math.sin(angle) * off);
      pole.castShadow = true; this.group.add(pole);
    }
    return plane;
  }

  buildLandmarks() { this.buildAirport(); this.buildBase(); this.buildTrack(); this.buildLakeDock(); }

  buildAirport() {
    const c = this.cellCenter(4, 19), cx = c.x, cz = c.z;
    const geos = [], dark = [];
    geos.push(quad(CELL * 4.4, 18, 0x4a515b, cx, 0.12, cz + 12));
    const runwayW = CELL * 4.6;
    geos.push(quad(runwayW, 26, 0x33383f, cx, 0.13, cz + 44));
    dark.push(quad(runwayW - 6, 0.6, 0xffffff, cx, 0.145, cz + 44));
    for (let k = -runwayW / 2 + 8; k < runwayW / 2; k += 16) dark.push(quad(8, 1.1, 0xf2f2f2, cx + k, 0.146, cz + 44));
    for (let k = -8; k <= 8; k++) {
      dark.push(quad(1.2, 6, 0xf2f2f2, cx - runwayW / 2 + 6 + k * 2.2, 0.146, cz + 44));
      dark.push(quad(1.2, 6, 0xf2f2f2, cx + runwayW / 2 - 6 + k * 2.2, 0.146, cz + 44));
    }
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; this.group.add(mesh);
    this.group.add(new THREE.Mesh(mergeAll(dark), new THREE.MeshLambertMaterial({ vertexColors: true })));
    const tx = cx + 120, tz = cz - 20;
    this.addBuilding(tx, tz, 10, 10, 26, 0xd8dfe6);
    const top = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 16), new THREE.MeshLambertMaterial({ color: 0x30435a, flatShading: true }));
    top.position.set(tx, 27.5, tz); top.castShadow = true; this.group.add(top);
    this.addSolid(tx, tz, 5.2, 5.2);
    this.addBuilding(cx - 110, cz + 10, 30, 20, 11, 0xb9c3cc);
    this.addBuilding(cx - 60, cz - 35, 26, 18, 9, 0xd0b48a);
    for (let k = 0; k < 3; k++) this.addStaticBox(cx + 40 + k * 10, cz - 45, 7, 7, 6, 0xd9dde2);
    const hx = cx + 88, hz = cz + 78;
    const pad = [];
    pad.push(circleGeo(13, 0x3c434d, hx, 0.16, hz));
    pad.push(circleGeo(11.6, 0x2b313a, hx, 0.17, hz));
    pad.push(box(2.2, 0.1, 8, 0xf2f2f2, hx - 3, 0.2, hz));
    pad.push(box(2.2, 0.1, 8, 0xf2f2f2, hx + 3, 0.2, hz));
    pad.push(box(8, 0.1, 2.2, 0xf2f2f2, hx, 0.2, hz));
    this.group.add(new THREE.Mesh(mergeAll(pad), new THREE.MeshLambertMaterial({ vertexColors: true })));
    this.addSign('FLUGPLATZ', cx - 40, cz + 90, 0, '#38bdf8');
    this.landmarks.push({ name: 'FLUGPLATZ', x: cx, z: cz, w: CELL * 5.2, h: CELL * 3.2, color: 0x38bdf8 });
    this.specialLocations.push({ id: 'airport', name: 'Flugplatz', x: cx, z: cz + 20, radius: 180 });
    this.specialLocations.push({ id: 'helipad', name: 'Helipad', x: hx, z: hz, radius: 55 });
    this.vehicleSpawns.push({ defId: 'plane', x: cx - 20, z: cz + 44, heading: Math.PI / 2, color: 0xf1e3bd });
    this.vehicleSpawns.push({ defId: 'heli', x: hx, z: hz, heading: 0, color: 0x2a3550 });
    for (let k = 0; k < 10; k++) this.addProp('bush', cx + this.r(-200, 200), cz + this.r(-60, -28));
  }

  buildBase() {
    const c = this.cellCenter(18.5, 18.5), cx = c.x, cz = c.z;
    const geos = [];
    geos.push(quad(CELL * 3.2, CELL * 3.2, 0x6e7458, cx, 0.11, cz));
    geos.push(quad(CELL * 2.4, 10, 0x4a4f3c, cx, 0.12, cz - 10));
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; this.group.add(mesh);
    for (let k = -80; k <= 80; k += 16) { this.addProp('fence', cx + k, cz - 115, 0, 1.2); this.addProp('fence', cx + k, cz + 115, 0, 1.2); }
    for (let k = -90; k <= 90; k += 16) {
      if (k > -20 && k < 20) continue;
      this.addProp('fence', cx - 115, cz + k, Math.PI / 2, 1.2);
      this.addProp('fence', cx + 115, cz + k, Math.PI / 2, 1.2);
    }
    this.addBuilding(cx - 65, cz - 55, 35, 16, 9, 0x8b8f74);
    this.addBuilding(cx + 10, cz - 65, 28, 14, 7, 0x7f8468);
    this.addBuilding(cx + 72, cz - 40, 20, 20, 12, 0x9aa083);
    const radar = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.BoxGeometry(1.2, 14, 1.2), new THREE.MeshLambertMaterial({ color: 0x4b5240, flatShading: true }));
    mast.position.y = 7; mast.castShadow = true;
    const dish = new THREE.Mesh(new THREE.BoxGeometry(7, 3, 0.6), new THREE.MeshLambertMaterial({ color: 0xd7dde4, flatShading: true }));
    dish.position.set(0, 12, 1.5); dish.rotation.x = -0.5; dish.castShadow = true;
    radar.add(mast, dish); radar.position.set(cx + 100, 0, cz + 70); this.group.add(radar);
    this.addSolid(cx + 100, cz + 70, 1.2, 1.2);
    for (let k = 0; k < 12; k++) this.addProp('crate', cx + this.r(-90, 90), cz + this.r(-80, 60));
    for (let k = 0; k < 6; k++) this.addProp('tire', cx + this.r(-60, 60), cz + this.r(-30, 80));
    this.addSign('MILITÄRBASIS', cx, cz + 128, 0, '#ff3b30');
    this.landmarks.push({ name: 'MILITÄRBASIS', x: cx, z: cz, w: CELL * 3.8, h: CELL * 3.8, color: 0xff3b30 });
    this.specialLocations.push({ id: 'base', name: 'Militärbasis', x: cx, z: cz, radius: 170 });
    this.vehicleSpawns.push({ defId: 'tank', x: cx - 30, z: cz + 30, heading: 0.4, color: 0x5b6b3a });
    this.vehicleSpawns.push({ defId: 'tank', x: cx + 20, z: cz + 55, heading: -0.6, color: 0x4d5c32 });
    this.vehicleSpawns.push({ defId: 'humvee', x: cx + 55, z: cz + 10, heading: 1.2, color: 0x5f6b3f });
  }

  buildTrack() {
    const c = this.cellCenter(18.5, 3.5), cx = c.x, cz = c.z;
    const geos = [], curbGeo = [];
    geos.push(quad(CELL * 4.4, CELL * 4.4, 0x4f8a44, cx, 0.1, cz));
    const inner = 105, outer = 150;
    const track = ringGeo(inner, outer, 0x3a3f46, 0, 0.115, 0, 72);
    track.scale(1, 1, 1.1);
    track.translate(cx, 0, cz);
    geos.push(track);
    const segs = 56;
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const color = k % 2 ? 0xf2f2f2 : 0xe23b30;
      const rr = outer + 2.5;
      curbGeo.push(box(4.2, 0.3, 6, color, cx + Math.cos(a) * rr, 0.2, cz + Math.sin(a) * rr * 1.1, 0, -a, 0));
      const r2 = inner - 2.5;
      curbGeo.push(box(4.2, 0.3, 6, color, cx + Math.cos(a) * r2, 0.2, cz + Math.sin(a) * r2 * 1.1, 0, -a, 0));
    }
    for (let k = 0; k < 12; k++) for (let m = 0; m < 3; m++) curbGeo.push(box(3.4, 0.2, 3.4, (k + m) % 2 ? 0xffffff : 0x151a22, cx - 16 + k * 3.4, 0.16, cz - 128 + m * 3.4));
    geos.push(quad(56, 120, 0x555b64, cx + 128, 0.12, cz + 40));
    const mesh = new THREE.Mesh(mergeAll(geos.concat(curbGeo)), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; this.group.add(mesh);
    const gx = cx + 148, gz = cz + 20;
    const stand = new THREE.Group();
    const steel = new THREE.MeshLambertMaterial({ color: 0x8d97a5, flatShading: true });
    for (let k = 0; k < 6; k++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(8, 1.4 + k * 1.3, 28), steel);
      step.position.set(gx + k * 2.2, (1.4 + k * 1.3) / 2, gz); step.castShadow = true; stand.add(step);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 30), new THREE.MeshLambertMaterial({ color: 0xe23b30, flatShading: true }));
    roof.position.set(gx + 5, 11, gz); roof.castShadow = true; stand.add(roof);
    for (const zz of [-13, 13]) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 11, 0.4), steel); pole.position.set(gx + 11, 5.5, gz + zz); stand.add(pole); }
    this.group.add(stand); this.addSolid(gx + 5, gz, 8, 15);
    for (let k = 0; k < 14; k++) { const a = this.r(0, Math.PI * 2); this.addProp('tire', cx + Math.cos(a) * this.r(155, 175), cz + Math.sin(a) * this.r(165, 185)); }
    this.addSign('RENNSTRECKE', cx, cz + 190, 0, '#ff8a00');
    this.landmarks.push({ name: 'RENNSTRECKE', x: cx, z: cz, w: CELL * 4.4, h: CELL * 4.4, color: 0xff8a00 });
    this.specialLocations.push({ id: 'track', name: 'Rennstrecke', x: cx, z: cz, radius: 170 });
    this.vehicleSpawns.push({ defId: 'racecar', x: cx + 128, z: cz + 20, heading: 0, color: 0xff3b30 });
  }

  buildLakeDock() {
    let dock = null;
    for (let j = 3; j < 11 && !dock; j++) for (let i = 4; i < 10; i++) if (this.isWaterCell(i, j) && !this.isWaterCell(i, j + 1)) { dock = { i, j }; break; }
    if (!dock) return;
    const c = this.cellCenter(dock.i, dock.j), x = c.x, z = c.z + CELL / 2;
    const geos = [];
    geos.push(box(10, 0.8, 34, 0x9a7b52, x, 0.75, z - 4));
    for (const dz of [-16, -4, 8]) for (const dx of [-4, 4]) geos.push(box(1, 5.5, 1, 0x6f5738, x + dx, -1.6, z + dz));
    geos.push(box(10, 0.4, 1, 0x7a6142, x, 1.3, z - 20));
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true; this.group.add(mesh); this.addSolid(x, z - 4, 5, 17);
    for (let k = 0; k < 5; k++) this.addProp('palm', x + this.r(-40, 40), z + this.r(24, 50));
    this.specialLocations.push({ id: 'dock', name: 'See-Dock', x, z, radius: 45 });
    this.vehicleSpawns.push({ defId: 'boat', x: x + 13, z: z - 16, heading: Math.PI / 2, color: 0xeb4d3d });
    this.vehicleSpawns.push({ defId: 'boat', x: x - 50, z: z - 55, heading: Math.PI / 2, color: 0x38bdf8 });
    this.vehicleSpawns.push({ defId: 'policeboat', x: x + 70, z: z - 100, heading: Math.PI / 2, color: 0xf2f2f2, police: true });
    this.dock = { x, z };
  }

  addBuilding(x, z, w, d, h, color) {
    const geos = [];
    geos.push(box(w, h, d, color, x, h / 2, z));
    geos.push(box(w + 0.8, 0.6, d + 0.8, 0x7d848e, x, h + 0.3, z));
    const bands = Math.max(1, Math.floor(h / 4));
    for (let f = 1; f <= bands; f++) {
      const y = (f / (bands + 1)) * h;
      geos.push(box(w - 3, 1, 0.16, 0x33465e, x, y, z + d / 2 + 0.02));
      geos.push(box(w - 3, 1, 0.16, 0x33465e, x, y, z - d / 2 - 0.02));
    }
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
    this.addSolid(x, z, w / 2 + 0.3, d / 2 + 0.3);
  }

  addStaticBox(x, z, w, d, h, color) {
    const geo = mergeAll([box(w, h, d, color, 0, h / 2, 0), box(w * 0.9, 0.3, d * 0.9, 0x8e949c, 0, h + 0.1, 0), box(w * 1.02, 0.5, d * 1.02, 0x646c76, 0, 0.3, 0)]);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.position.set(x, 0, z); mesh.castShadow = true; this.group.add(mesh);
    this.addSolid(x, z, w / 2, d / 2);
  }

  addProp(kind, x, z, rot = 0, scale = 1) {
    if (this.isWater(x, z)) return;
    const r = PROP_RADIUS[kind] || 1;
    this.props.push({ kind, x, z, rot, scale, radius: r * scale, alive: true, index: 0 });
  }

  scatterProps() {
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const t = this.cellType[j][i], c = this.cellCenter(i, j);
        if (t === 'water' || t === 'airport' || t === 'base' || t === 'track') continue;
        if (t === 'park') {
          const n = this.ri(8, 16);
          for (let k = 0; k < n; k++) { const a = this.r(0, Math.PI * 2), rr = this.r(0, 28); this.addProp(this.chance(0.65) ? 'tree' : (this.chance(0.5) ? 'bush' : 'rock'), c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr, this.r(0, 6.28), this.r(0.8, 1.3)); }
          continue;
        }
        if (t === 'desert') {
          const n = this.ri(3, 8);
          for (let k = 0; k < n; k++) { const a = this.r(0, Math.PI * 2), rr = this.r(14, 36); this.addProp(this.chance(0.55) ? 'cactus' : (this.chance(0.5) ? 'rock' : 'bush'), c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr, this.r(0, 6.28), this.r(0.8, 1.4)); }
          continue;
        }
        if (t === 'beach') {
          if (this.chance(0.75)) for (let k = 0; k < this.ri(2, 4); k++) this.addProp('palm', c.x + this.r(-32, 32), c.z + this.r(-32, 32), this.r(0, 6.28), this.r(0.9, 1.2));
          continue;
        }
        if (t === 'city' || t === 'suburb') {
          if (!this.chance(0.5)) continue;
          const edge = CELL / 2 - ROAD_HALF - 6;
          const count = t === 'city' ? this.ri(3, 6) : this.ri(4, 9);
          for (let k = 0; k < count; k++) {
            const side = this.ri(0, 3);
            let x = c.x, z = c.z;
            if (side === 0) { x += this.r(-edge + 4, edge - 4); z -= edge; }
            else if (side === 1) { x += this.r(-edge + 4, edge - 4); z += edge; }
            else if (side === 2) { x -= edge; z += this.r(-edge + 4, edge - 4); }
            else { x += edge; z += this.r(-edge + 4, edge - 4); }
            this.addProp(this.pick(['tree', 'bush', 'hydrant', 'sign', 'lamp', 'fence', 'lamp']), x, z, side % 2 ? Math.PI / 2 : 0, this.r(0.9, 1.1));
          }
        }
      }
    }
  }

  propGeo(kind) {
    const g = [];
    const trunk = 0x7a5a3a;
    if (kind === 'tree') {
      g.push(box(0.55, 2.4, 0.55, trunk, 0, 1.2, 0));
      g.push(box(2.6, 1.5, 2.6, 0x3f8f3a, 0, 3, 0));
      g.push(box(2, 1.4, 2, 0x4fa243, 0, 4.2, 0));
      g.push(box(1, 1, 1, 0x5cb54b, 0.6, 4.9, 0.4));
    } else if (kind === 'palm') {
      g.push(box(0.45, 5.4, 0.45, 0x8a6a44, 0, 2.7, 0, 0, 0, 0.04));
      g.push(box(3.6, 0.3, 1.1, 0x53a84a, 0, 5.5, 0));
      g.push(box(1.1, 0.3, 3.6, 0x4b9c42, 0, 5.5, 0));
      g.push(box(2.4, 0.24, 0.9, 0x63bd55, 1, 5.2, 0.9, 0, 0.7, 0));
      g.push(box(2.4, 0.24, 0.9, 0x63bd55, -1, 5.2, -0.9, 0, 0.7, 0));
    } else if (kind === 'cactus') {
      g.push(box(0.9, 3.2, 0.9, 0x3f9143, 0, 1.6, 0));
      g.push(box(1.5, 0.6, 0.6, 0x357d3a, 0.8, 2.2, 0));
      g.push(box(0.5, 1.4, 0.5, 0x357d3a, 1.2, 2.6, 0));
      g.push(box(1.3, 0.55, 0.55, 0x357d3a, -0.7, 1.5, 0));
      g.push(box(0.5, 1.2, 0.5, 0x357d3a, -1, 2, 0));
    } else if (kind === 'bush') {
      g.push(box(1.8, 1, 1.8, 0x4f9c43, 0, 0.5, 0));
      g.push(box(1.2, 0.8, 1.2, 0x3c7a33, 0.6, 1, -0.2));
    } else if (kind === 'hydrant') {
      g.push(box(0.6, 0.9, 0.6, 0xff3b30, 0, 0.45, 0));
      g.push(box(0.8, 0.2, 0.8, 0xc81e1e, 0, 0.85, 0));
      g.push(box(0.3, 0.2, 0.3, 0xffd166, 0, 1, 0));
    } else if (kind === 'sign') {
      g.push(box(0.25, 2.6, 0.25, 0x6c7480, 0, 1.3, 0));
      g.push(box(2, 1.1, 0.16, 0xffc61a, 0, 2.5, 0));
      g.push(box(0.35, 0.35, 0.2, 0x0b1020, 0, 2.5, 0.1));
    } else if (kind === 'fence') {
      g.push(box(0.3, 1.8, 0.3, 0xd9c8a3, -2, 0.9, 0));
      g.push(box(0.3, 1.8, 0.3, 0xd9c8a3, 2, 0.9, 0));
      g.push(box(4.3, 0.3, 0.16, 0xe8d9b5, 0, 1.45, 0));
      g.push(box(4.3, 0.3, 0.16, 0xe8d9b5, 0, 0.8, 0));
    } else if (kind === 'lamp') {
      g.push(box(0.32, 5.4, 0.32, 0x6f7684, 0, 2.7, 0));
      g.push(box(1.9, 0.24, 0.24, 0x6f7684, 0.8, 5.3, 0));
      g.push(box(0.9, 0.3, 0.6, 0xfff3c4, 1.6, 5.1, 0));
    } else if (kind === 'rock') {
      g.push(box(1.8, 1.1, 1.5, 0x9a938a, 0, 0.55, 0));
      g.push(box(1, 0.9, 1, 0x847d75, 0.7, 0.8, 0.4));
    } else if (kind === 'crate') {
      g.push(box(1.5, 1.5, 1.5, 0xb98a4e, 0, 0.75, 0));
      g.push(box(1.56, 0.2, 0.2, 0x7d5a2e, 0, 0.9, 0.75));
    } else if (kind === 'tire') {
      g.push(box(1.2, 0.4, 1.2, 0x1b1f26, 0, 0.2, 0));
      g.push(box(1.2, 0.4, 1.2, 0x242a33, 0, 0.6, 0, 0.1, 0.3, 0));
      g.push(box(1.2, 0.4, 1.2, 0x1b1f26, 0, 1, 0, 0, 0.6, 0));
    }
    return mergeAll(g);
  }

  buildProps() {
    const groups = new Map();
    for (const p of this.props) { if (!groups.has(p.kind)) groups.set(p.kind, []); groups.get(p.kind).push(p); }
    const mat = flatMaterial();
    const dummy = new THREE.Object3D();
    for (const [kind, list] of groups) {
      const geo = this.propGeo(kind);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.castShadow = true; mesh.frustumCulled = false;
      list.forEach((p, idx) => {
        dummy.position.set(p.x, 0.14, p.z); dummy.rotation.set(0, p.rot, 0); dummy.scale.setScalar(p.scale); dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        const tint = 0.86 + this.rng() * 0.26;
        mesh.setColorAt(idx, new THREE.Color(tint, tint, tint));
        p.mesh = mesh; p.index = idx; p.baseScale = p.scale; p.color = PROP_DEBRIS[kind]?.[0] || 0xcccccc;
        this.addPropBucket(p);
      });
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh); this.propKinds.push(mesh);
    }
  }

  addPropBucket(p) {
    const key = `${Math.floor(p.x / 32)},${Math.floor(p.z / 32)}`;
    if (!this.propBuckets.has(key)) this.propBuckets.set(key, []);
    this.propBuckets.get(key).push(p);
  }

  nearestProps(x, z, radius) {
    const list = [];
    const c0 = Math.floor((x - radius) / 32), c1 = Math.floor((x + radius) / 32);
    const r0 = Math.floor((z - radius) / 32), r1 = Math.floor((z + radius) / 32);
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
      const arr = this.propBuckets.get(`${cx},${cz}`);
      if (!arr) continue;
      for (const p of arr) { if (!p.alive) continue; if (Math.abs(p.x - x) > radius + 2 || Math.abs(p.z - z) > radius + 2) continue; list.push(p); }
    }
    return list;
  }

  breakProp(p, onBreak) {
    if (!p.alive) return;
    p.alive = false;
    const dummy = new THREE.Object3D();
    dummy.position.set(p.x, 0, p.z); dummy.scale.set(0, 0, 0); dummy.updateMatrix();
    p.mesh.setMatrixAt(p.index, dummy.matrix); p.mesh.instanceMatrix.needsUpdate = true;
    onBreak?.(p, PROP_DEBRIS[p.kind] || [p.color]);
  }

  buildRamps() {
    const chosen = []; let guard = 0;
    while (chosen.length < 11 && guard++ < 400) {
      const seg = this.pick(this.roadSegments);
      if (!seg) continue;
      const x = seg.x + (seg.h ? this.r(-28, 28) : 0), z = seg.z + (seg.h ? 0 : this.r(-28, 28));
      if (this.isWater(x, z)) continue;
      if (chosen.some((c) => Math.hypot(c.x - x, c.z - z) < 150)) continue;
      chosen.push({ x, z, h: seg.h });
    }
    for (const c of chosen) {
      const angle = c.h ? Math.PI / 2 : 0;
      const width = 11, length = 16, height = 3;
      const geos = [];
      geos.push(rampGeo(width, length, height, 0xff8a1f));
      const slope = Math.atan2(height, length);
      for (let k = 0; k < 4; k++) {
        const t = 0.18 + k * 0.21, zz = -length / 2 + t * length;
        geos.push(box(width * 0.7, 0.1, 0.7, 0x14181f, 0, t * height + 0.08, zz, -slope, 0, 0));
        geos.push(box(width * 0.45, 0.1, 0.5, 0xffc61a, 0, t * height + 0.14, zz, -slope, 0, 0));
      }
      geos.push(box(width + 1, 0.35, 0.6, 0x11151b, 0, height, length / 2));
      const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      mesh.position.set(c.x, 0.07, c.z); mesh.rotation.y = angle; mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
      this.ramps.push({ x: c.x, z: c.z, angle, width, length, height });
    }
  }

  rampHeightAt(x, z) {
    for (const r of this.ramps) {
      const dx = x - r.x, dz = z - r.z;
      const cos = Math.cos(-r.angle), sin = Math.sin(-r.angle);
      const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= r.width / 2 && lz >= -r.length / 2 && lz <= r.length / 2) {
        return { h: ((lz + r.length / 2) / r.length) * r.height, ramp: r, t: (lz + r.length / 2) / r.length };
      }
    }
    return null;
  }

  scatterMoney() {
    for (let k = 0; k < 90; k++) {
      const seg = this.pick(this.roadSegments);
      if (!seg) continue;
      const along = this.r(-CELL / 2 + 4, CELL / 2 - 4);
      const lane = this.chance(0.5) ? 4.5 : -4.5;
      const x = seg.h ? seg.x + along : seg.x + lane;
      const z = seg.h ? seg.z + lane : seg.z + along;
      if (this.isWater(x, z)) continue;
      this.moneyPoints.push({ x, z, amount: this.pick([25, 25, 50, 50, 75, 100, 150]) });
    }
  }

  buildSpawnVehicles() {
    const defs = ['sedan', 'pickup', 'coupe', 'hotrod', 'monster'];
    const colors = [0x38bdf8, 0xff8fb1, 0x00c2a8, 0xffd9a0, 0xe94f37, 0x2f9e44];
    for (let k = 0; k < 14; k++) {
      const seg = this.pick(this.roadSegments);
      if (!seg) continue;
      const along = this.r(-CELL / 2 + 12, CELL / 2 - 12), lane = this.chance(0.5) ? 5 : -5;
      const x = seg.h ? seg.x + along : seg.x + lane;
      const z = seg.h ? seg.z + lane : seg.z + along;
      if (this.isWater(x, z)) continue;
      this.vehicleSpawns.push({ defId: this.pick(defs), x, z, heading: seg.h ? Math.PI / 2 : 0, color: this.pick(colors), parked: true });
    }
    for (let k = 0; k < 2; k++) {
      const seg = this.pick(this.roadSegments);
      if (!seg) continue;
      this.vehicleSpawns.push({ defId: 'patrol', x: seg.x + (seg.h ? this.r(-30, 30) : (this.chance(0.5) ? 5 : -5)), z: seg.z + (seg.h ? (this.chance(0.5) ? 5 : -5) : this.r(-30, 30)), heading: seg.h ? Math.PI / 2 : 0, color: 0xf2f2f2, parked: true, police: true });
    }
  }

  buildTrafficGraph() {
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        const links = [];
        if (j < GRID && this.roadSegmentOk(true, i, j)) links.push({ i, j: j + 1 });
        if (i < GRID && this.roadSegmentOk(false, i, j)) links.push({ i: i + 1, j });
        if (j > 0 && this.roadSegmentOk(true, i, j - 1)) links.push({ i, j: j - 1 });
        if (i > 0 && this.roadSegmentOk(false, i - 1, j)) links.push({ i: i - 1, j });
        if (links.length) this.trafficLinks.set(`${i},${j}`, links);
      }
    }
  }

  addSolid(x, z, hw, hd) {
    const s = { x, z, hw, hd };
    this.solids.push(s);
    const c0 = Math.floor((x - hw) / 48), c1 = Math.floor((x + hw) / 48);
    const r0 = Math.floor((z - hd) / 48), r1 = Math.floor((z + hd) / 48);
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
      const key = `${cx},${cz}`;
      if (!this.solidBuckets.has(key)) this.solidBuckets.set(key, []);
      this.solidBuckets.get(key).push(s);
    }
    return s;
  }

  nearestSolids(x, z, radius) {
    const out = [];
    const c0 = Math.floor((x - radius) / 48), c1 = Math.floor((x + radius) / 48);
    const r0 = Math.floor((z - radius) / 48), r1 = Math.floor((z + radius) / 48);
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
      const arr = this.solidBuckets.get(`${cx},${cz}`);
      if (arr) for (const s of arr) if (!out.includes(s)) out.push(s);
    }
    return out;
  }

  groundHeightAt(x, z) { const r = this.rampHeightAt(x, z); return r ? r.h : 0; }

  zoneAt(x, z) {
    for (const l of this.specialLocations) if (Math.hypot(l.x - x, l.z - z) < l.radius) return l;
    for (const l of this.landmarks) if (Math.abs(x - l.x) < l.w / 2 && Math.abs(z - l.z) < l.h / 2) return l;
    const t = this.typeAt(Math.floor(x / CELL + GRID / 2), Math.floor(z / CELL + GRID / 2));
    if (t === 'water') return { id: 'water', name: 'See' };
    if (t === 'base') return { id: 'base', name: 'Militärbasis' };
    if (t === 'airport') return { id: 'airport', name: 'Flugplatz' };
    if (t === 'track') return { id: 'track', name: 'Rennstrecke' };
    if (t === 'desert') return { id: 'desert', name: 'Wüste' };
    if (t === 'park') return { id: 'park', name: 'Park' };
    if (t === 'beach') return { id: 'beach', name: 'Strand' };
    if (t === 'city') return { id: 'city', name: 'Downtown' };
    return { id: 'suburb', name: 'Vorstadt' };
  }

  update(dt, time) {
    if (this.waterTex) { this.waterTex.offset.x = Math.sin(time * 0.05) * 0.06; this.waterTex.offset.y = time * 0.012; }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.isMesh || o.isInstancedMesh) {
        o.geometry?.dispose();
        if (o.material) { if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material.dispose(); }
      }
    });
    this.waterTex?.dispose();
  }
}
