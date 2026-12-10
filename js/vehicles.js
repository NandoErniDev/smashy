import * as THREE from 'three';
import { box, mergeAll, flatMaterial, rampGeo } from './geo.js';
import { getVehicleDef } from './config.js';

const bodyMatCache = new Map();
const darkMat = new THREE.MeshLambertMaterial({ color: 0x232a38, flatShading: true });
const darkerMat = new THREE.MeshLambertMaterial({ color: 0x12161f, flatShading: true });
const glassMat = new THREE.MeshLambertMaterial({ color: 0x365273, flatShading: true, transparent: true, opacity: 0.92 });
const accentMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const tireMat = new THREE.MeshLambertMaterial({ color: 0x14171e, flatShading: true });
const rimMat = new THREE.MeshLambertMaterial({ color: 0xa9b3c4, flatShading: true });
[darkMat, darkerMat, glassMat, accentMat, tireMat, rimMat].forEach((m) => { m.__shared = true; });
const geoCache = new Map();
const wheelCache = new Map();

function bodyMaterial(color) {
  let m = bodyMatCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true }); m.__shared = true; bodyMatCache.set(color, m); }
  return m;
}
function wheelGeo(radius, width) {
  const key = `${radius}|${width}`;
  let g = wheelCache.get(key);
  if (!g) { g = new THREE.CylinderGeometry(radius, radius, width, 10, 1); g.rotateZ(Math.PI / 2); wheelCache.set(key, g); }
  return g;
}
function addMesh(group, geo, mat, cast = true) {
  if (!geo) return null;
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; group.add(m); return m;
}
function addWheels(group, w, l, r, positions) {
  const wheels = [];
  for (const [x, z] of positions) {
    const wheel = new THREE.Mesh(wheelGeo(r, 0.28), tireMat);
    wheel.position.set(x, r, z); wheel.castShadow = true; wheel.userData.isWheel = true; group.add(wheel);
    const hub = new THREE.Mesh(wheelGeo(r * 0.52, 0.3), rimMat);
    hub.position.copy(wheel.position); hub.castShadow = false; hub.userData.isWheel = true; group.add(hub);
    wheels.push(wheel, hub);
  }
  return wheels;
}

function carParts(def, color) {
  const { w, l, h } = def.size;
  const shell = [], dark = [], lights = [];
  const isTruck = def.id === 'pickup';
  const isMonster = def.id === 'monster';
  const isRod = def.id === 'hotrod';
  const isPolice = def.type === 'POLICE' || def.siren;
  const isCoupe = def.id === 'coupe' || def.id === 'racecar';
  const isVan = def.type === 'SWAT';
  const isHumvee = def.type === 'MILITARY';
  const lift = isMonster ? 0.62 : 0;
  const r = isMonster ? 0.78 : (isHumvee ? 0.55 : 0.43);
  const base = lift + r + 0.16;
  const bodyH = isVan ? 0.95 : (isHumvee ? 0.72 : 0.55);
  const bodyY = base + bodyH / 2;
  dark.push(box(w * 0.96, 0.3, l * 0.98, 0x2b3342, 0, base - 0.06, 0));
  shell.push(box(w, bodyH, l, color, 0, bodyY, 0));
  shell.push(box(w * 0.92, bodyH * 0.55, 0.38, color, 0, bodyY - 0.02, l * 0.5));
  dark.push(box(w * 0.88, 0.16, 0.16, 0x20262f, 0, base + 0.1, l * 0.52));
  dark.push(box(w * 0.88, 0.18, 0.16, 0x20262f, 0, base + 0.12, -l * 0.52));
  if (isVan) {
    shell.push(box(w, 1.15, l * 0.68, color, 0, bodyY + 0.62, -l * 0.1));
    dark.push(box(w * 0.86, 0.62, 0.06, 0x1a2230, 0, bodyY + 0.58, -l * 0.44));
    dark.push(box(w * 0.8, 0.42, 0.06, 0x2f4a66, 0, bodyY + 0.52, l * 0.3));
  } else if (isTruck) {
    shell.push(box(w * 0.92, 0.62, l * 0.34, color, 0, bodyY + 0.52, l * 0.1));
    dark.push(box(w * 0.82, 0.4, 0.05, 0x2f4a66, 0, bodyY + 0.58, l * 0.28));
    shell.push(box(w * 0.98, 0.34, l * 0.42, color, 0, bodyY + 0.22, -l * 0.27));
    dark.push(box(w * 0.9, 0.08, l * 0.38, 0x2a303a, 0, bodyY + 0.36, -l * 0.27));
    shell.push(box(w * 0.98, 0.26, 0.1, color, 0, bodyY + 0.4, -l * 0.48));
  } else if (isMonster) {
    shell.push(box(w * 0.82, 0.5, l * 0.62, color, 0, bodyY + 0.55, 0));
    dark.push(box(w * 0.74, 0.42, 0.06, 0x2f4a66, 0, bodyY + 0.6, l * 0.24));
    dark.push(box(w * 0.8, 0.16, 0.16, 0x1a1f28, 0, bodyY + 0.86, -l * 0.2));
    shell.push(box(w * 0.94, 0.16, 0.3, 0xd9d0b8, 0, bodyY + 0.5, -l * 0.3));
  } else if (isRod) {
    shell.push(box(w * 0.72, 0.34, l * 0.26, color, 0, bodyY + 0.42, -l * 0.12));
    dark.push(box(w * 0.62, 0.34, 0.05, 0x2f4a66, 0, bodyY + 0.46, l * 0.06));
    dark.push(box(w * 0.6, 0.42, 0.55, 0x333a46, 0, bodyY + 0.35, l * 0.28));
    for (let i = 0; i < 3; i++) shell.push(box(0.09, 0.25, 0.09, 0xc8d3e0, -w * 0.18 + i * w * 0.18, bodyY + 0.63, l * 0.3));
    shell.push(box(w * 0.98, 0.1, 0.24, 0x2a2f3a, 0, bodyY + 0.5, -l * 0.45));
    dark.push(box(w * 0.9, 0.08, l * 0.5, 0x1a1f28, 0, bodyY + 0.09, 0));
  } else {
    const cabH = isCoupe ? 0.38 : 0.46;
    const cabL = isCoupe ? 0.4 : (isHumvee ? 0.5 : 0.44);
    const cabZ = isHumvee ? -l * 0.02 : -l * 0.08;
    shell.push(box(w * (isCoupe ? 0.78 : 0.84), cabH, l * cabL, color, 0, bodyY + bodyH / 2 + cabH / 2 - 0.02, cabZ));
    dark.push(box(w * 0.72, cabH * 0.78, 0.05, 0x33506e, 0, bodyY + bodyH / 2 + cabH * 0.45, cabZ + l * cabL * 0.5 - 0.02));
    dark.push(box(w * 0.72, cabH * 0.7, 0.05, 0x2b425c, 0, bodyY + bodyH / 2 + cabH * 0.45, cabZ - l * cabL * 0.5 + 0.02));
    dark.push(box(w * 0.86, cabH * 0.62, l * cabL * 0.86, 0x2c435e, 0, bodyY + bodyH / 2 + cabH * 0.48, cabZ));
    shell.push(box(w * (isCoupe ? 0.8 : 0.86), 0.1, l * cabL * 0.96, color, 0, bodyY + bodyH / 2 + cabH, cabZ));
  }
  if (isPolice) {
    const stripeColor = def.type === 'MILITARY' ? 0x2c3320 : (def.type === 'SWAT' ? 0x3d5c86 : 0x2d6bff);
    shell.push(box(w * 1.01, 0.16, l * 0.72, stripeColor, 0, bodyY + 0.05, -l * 0.02));
    if (def.type === 'POLICE' || def.type === 'SWAT') shell.push(box(w * 0.99, 0.3, 0.05, stripeColor, 0, bodyY + 0.12, -l * 0.2));
    dark.push(box(0.5, 0.16, 0.04, 0xffffff, 0, bodyY + 0.42, -l * 0.02));
  }
  if (isHumvee) {
    dark.push(box(w * 1.02, 0.16, l * 0.9, 0x474f2d, 0, base + 0.22, 0));
    dark.push(box(0.1, 0.1, l * 0.9, 0x2f3520, w * 0.5, base + 0.32, 0));
  }
  if (isCoupe && !isPolice) {
    shell.push(box(0.22, 0.36, 0.18, 0x2a2f3a, -w * 0.34, bodyY + bodyH / 2 + 0.32, -l * 0.44));
    shell.push(box(0.22, 0.36, 0.18, 0x2a2f3a, w * 0.34, bodyY + bodyH / 2 + 0.32, -l * 0.44));
    dark.push(box(w * 0.94, 0.06, 0.3, 0x1a1f28, 0, bodyY + 0.72, -l * 0.46));
  }
  lights.push(box(0.32, 0.13, 0.07, 0xfff3c4, -w * 0.31, bodyY + 0.1, l * 0.505));
  lights.push(box(0.32, 0.13, 0.07, 0xfff3c4, w * 0.31, bodyY + 0.1, l * 0.505));
  lights.push(box(0.3, 0.12, 0.06, 0xff3b30, -w * 0.3, bodyY + 0.14, -l * 0.505));
  lights.push(box(0.3, 0.12, 0.06, 0xff3b30, w * 0.3, bodyY + 0.14, -l * 0.505));
  const wheelPositions = isMonster
    ? [[-w / 2 - 0.1, l * 0.32], [w / 2 + 0.1, l * 0.32], [-w / 2 - 0.1, -l * 0.34], [w / 2 + 0.1, -l * 0.34]]
    : [[-w / 2 + 0.03, l * 0.31], [w / 2 - 0.03, l * 0.31], [-w / 2 + 0.03, -l * 0.32], [w / 2 - 0.03, -l * 0.32]];
  return { shell, dark, lights, r, wheelPositions, w, l, h, base, bodyY, isMonster };
}

function buildCar(def, color) {
  const key = `car:${def.id}`;
  let parts = geoCache.get(key);
  if (!parts) { parts = carParts(def, 0xffffff); geoCache.set(key, parts); }
  const group = new THREE.Group();
  addMesh(group, mergeAll(parts.shell.map((g) => g.clone())), bodyMaterial(color));
  addMesh(group, mergeAll(parts.dark.map((g) => g.clone())), darkMat);
  addMesh(group, mergeAll(parts.lights.map((g) => g.clone())), accentMat, false);
  const wheels = addWheels(group, parts.w, parts.l, parts.r, parts.wheelPositions);
  group.userData.wheelRadius = parts.r;
  group.userData.height = parts.base + 1.0;
  if (def.siren || def.type === 'POLICE') {
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(parts.w * 0.62, 0.09, 0.28), darkerMat); bar.add(base);
    const redMat = new THREE.MeshLambertMaterial({ color: 0xff2b2b, emissive: 0x661111 });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x3b7bff, emissive: 0x112266 });
    const red = new THREE.Mesh(new THREE.BoxGeometry(parts.w * 0.28, 0.14, 0.24), redMat); red.position.set(-parts.w * 0.16, 0.1, 0);
    const blue = new THREE.Mesh(new THREE.BoxGeometry(parts.w * 0.28, 0.14, 0.24), blueMat); blue.position.set(parts.w * 0.16, 0.1, 0);
    bar.add(red, blue);
    bar.position.set(0, parts.base + (def.type === 'SWAT' ? 2.05 : 1.42), -0.1);
    group.add(bar);
    group.userData.lightbar = { redMat, blueMat, group: bar };
  }
  return group;
}

function buildBoat(def, color) {
  const group = new THREE.Group();
  const w = def.size.w, l = def.size.l;
  const shell = [], dark = [], lights = [];
  shell.push(box(w, 0.5, l * 0.82, color, 0, 0.36, -0.1));
  shell.push(box(w * 0.82, 0.42, l * 0.32, color, 0, 0.4, l * 0.34));
  shell.push(box(w * 0.55, 0.38, l * 0.22, color, 0, 0.34, l * 0.46));
  dark.push(box(w * 1.02, 0.12, l * 0.94, 0x20262f, 0, 0.16, -0.02));
  dark.push(box(w * 0.9, 0.09, l * 0.7, 0x1b212b, 0, 0.6, -0.15));
  dark.push(box(w * 0.72, 0.34, l * 0.2, 0x2f4a66, 0, 0.72, -l * 0.06));
  shell.push(box(w * 0.86, 0.08, l * 0.26, color, 0, 0.9, -l * 0.08));
  dark.push(box(0.3, 0.26, 0.3, 0x1f2733, -0.35, 0.64, -l * 0.26));
  dark.push(box(0.3, 0.26, 0.3, 0x1f2733, 0.35, 0.64, -l * 0.26));
  dark.push(box(0.55, 0.55, 0.35, 0x303844, 0, 0.5, -l * 0.46));
  shell.push(box(0.5, 0.12, 0.28, 0xc8d3e0, 0, 0.22, -l * 0.52));
  if (def.type === 'POLICE') shell.push(box(w * 0.7, 0.14, l * 0.9, 0x2d6bff, 0, 0.56, 0));
  lights.push(box(0.16, 0.12, 0.06, 0xff3b30, -0.4, 0.55, l * 0.56));
  lights.push(box(0.16, 0.12, 0.06, 0x4dff88, 0.4, 0.55, l * 0.56));
  addMesh(group, mergeAll(shell), bodyMaterial(color));
  addMesh(group, mergeAll(dark), darkMat);
  addMesh(group, mergeAll(lights), accentMat, false);
  group.userData.height = 1.4; group.userData.wheelRadius = 0;
  if (def.siren || def.type === 'POLICE') {
    const bar = new THREE.Group();
    const redMat = new THREE.MeshLambertMaterial({ color: 0xff2b2b, emissive: 0x661111 });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x3b7bff, emissive: 0x112266 });
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.24), redMat); red.position.set(-0.28, 0.08, 0);
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.24), blueMat); blue.position.set(0.28, 0.08, 0);
    bar.add(red, blue); bar.position.set(0, 1.15, -0.1); group.add(bar);
    group.userData.lightbar = { redMat, blueMat, group: bar };
  }
  return group;
}

function buildHeli(def, color) {
  const group = new THREE.Group();
  const w = def.size.w, l = def.size.l;
  const shell = [], dark = [], lights = [];
  shell.push(box(w * 0.9, 0.9, l * 0.46, color, 0, 0.9, 0.2));
  shell.push(box(w * 0.62, 0.66, 0.7, color, 0, 1.22, 1.2));
  dark.push(box(w * 0.7, 0.44, 0.08, 0x2f4a66, 0, 1.24, 1.55));
  dark.push(box(w * 0.62, 0.4, 0.08, 0x2f4a66, 0, 1.22, 0.82));
  shell.push(box(0.34, 0.3, l * 0.55, color, 0, 0.95, -l * 0.4));
  shell.push(box(0.12, 0.85, 0.5, color, 0, 1.25, -l * 0.64));
  shell.push(box(0.1, 0.1, 1.0, 0x2a303a, 0, 0.98, -l * 0.62));
  dark.push(box(0.16, 0.14, l * 0.6, 0x20262f, -w * 0.35, 0.14, 0.15));
  dark.push(box(0.16, 0.14, l * 0.6, 0x20262f, w * 0.35, 0.14, 0.15));
  dark.push(box(w * 0.72, 0.1, 0.1, 0x20262f, 0, 0.24, 0.5));
  dark.push(box(w * 0.72, 0.1, 0.1, 0x20262f, 0, 0.24, -0.5));
  dark.push(box(0.16, 0.4, 0.16, 0x2a303a, 0, 1.72, 0.2));
  lights.push(box(0.14, 0.12, 0.14, 0xff3b30, -0.34, 1.3, -0.4));
  lights.push(box(0.14, 0.12, 0.14, 0x4dff88, 0.34, 1.3, -0.4));
  addMesh(group, mergeAll(shell), bodyMaterial(color));
  addMesh(group, mergeAll(dark), darkMat);
  addMesh(group, mergeAll(lights), accentMat, false);
  const rotor = new THREE.Group();
  for (let i = 0; i < 2; i++) { const blade = new THREE.Mesh(new THREE.BoxGeometry(w * 3.4, 0.06, 0.3), darkerMat); blade.rotation.y = (i * Math.PI) / 2; blade.castShadow = true; rotor.add(blade); }
  rotor.position.set(0, 1.96, 0.2); group.add(rotor);
  const tailRotor = new THREE.Group();
  for (let i = 0; i < 2; i++) { const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.12), darkerMat); blade.rotation.x = (i * Math.PI) / 2; tailRotor.add(blade); }
  tailRotor.position.set(0.2, 1.25, -l * 0.64); group.add(tailRotor);
  group.userData.rotor = rotor; group.userData.tailRotor = tailRotor; group.userData.height = 2.1;
  return group;
}

function buildPlane(def, color) {
  const group = new THREE.Group();
  const l = def.size.l;
  const shell = [], dark = [], lights = [];
  shell.push(box(0.92, 0.95, l, color, 0, 1.1, 0));
  shell.push(box(0.7, 0.7, 1.1, color, 0, 1.05, l * 0.52));
  shell.push(box(9.6, 0.16, 1.5, color, 0, 1.05, 0.2));
  shell.push(box(3.2, 0.14, 0.8, color, 0, 1.13, -l * 0.45));
  shell.push(box(0.16, 1.5, 0.8, color, 0, 1.75, -l * 0.46));
  dark.push(box(0.85, 0.38, 0.06, 0x2f4a66, 0, 1.3, l * 0.28));
  dark.push(box(0.14, 0.5, 0.3, 0x2a303a, 0, 1.62, l * 0.3));
  dark.push(box(0.22, 0.5, 0.22, 0x20262f, -1.9, 0.5, 0.5));
  dark.push(box(0.22, 0.5, 0.22, 0x20262f, 1.9, 0.5, 0.5));
  lights.push(box(0.14, 0.12, 0.14, 0x4dff88, -4.8, 1.05, 0.2));
  lights.push(box(0.14, 0.12, 0.14, 0xff3b30, 4.8, 1.05, 0.2));
  addMesh(group, mergeAll(shell), bodyMaterial(color));
  addMesh(group, mergeAll(dark), darkMat);
  addMesh(group, mergeAll(lights), accentMat, false);
  const prop = new THREE.Group();
  prop.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.1), darkerMat));
  prop.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.1), darkerMat));
  prop.position.set(0, 1.05, l * 0.57); group.add(prop);
  group.userData.rotor = prop; group.userData.height = 1.8;
  return group;
}

function buildTank(def, color) {
  const group = new THREE.Group();
  const w = def.size.w, l = def.size.l;
  const shell = [], dark = [], lights = [];
  dark.push(box(w * 0.3, 0.62, l * 1.02, 0x22262d, -w * 0.37, 0.42, 0));
  dark.push(box(w * 0.3, 0.62, l * 1.02, 0x22262d, w * 0.37, 0.42, 0));
  for (let i = 0; i < 6; i++) {
    shell.push(box(w * 0.34, 0.12, 0.16, 0x3a3f48, -w * 0.37, 0.1, -l * 0.42 + i * (l * 0.17)));
    shell.push(box(w * 0.34, 0.12, 0.16, 0x3a3f48, w * 0.37, 0.1, -l * 0.42 + i * (l * 0.17)));
  }
  shell.push(box(w * 0.76, 0.62, l * 0.92, color, 0, 0.78, 0));
  shell.push(box(w * 0.5, 0.42, l * 0.4, color, 0, 1.18, -l * 0.05));
  const barrel = new THREE.Group();
  const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 2.7, 8), darkMat);
  barrelMesh.rotation.x = Math.PI / 2; barrelMesh.position.z = 1.35; barrelMesh.castShadow = true; barrel.add(barrelMesh);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), darkerMat);
  muzzle.rotation.x = Math.PI / 2; muzzle.position.z = 2.7; barrel.add(muzzle);
  barrel.position.set(0, 1.28, 0.4); group.add(barrel);
  dark.push(box(0.66, 0.16, 0.66, 0x2a3038, 0, 1.42, -0.35));
  dark.push(box(0.06, 1.1, 0.06, 0x2a3038, w * 0.2, 1.9, -0.6));
  lights.push(box(0.18, 0.1, 0.08, 0xfff3c4, -0.6, 1.0, l * 0.47));
  lights.push(box(0.18, 0.1, 0.08, 0xfff3c4, 0.6, 1.0, l * 0.47));
  addMesh(group, mergeAll(shell), bodyMaterial(color));
  addMesh(group, mergeAll(dark), darkMat);
  addMesh(group, mergeAll(lights), accentMat, false);
  group.userData.barrel = barrel; group.userData.height = 2.2; group.userData.wheelRadius = 0;
  return group;
}

export function buildVehicleMesh(id, paintColor) {
  const def = getVehicleDef(id);
  const color = paintColor != null ? paintColor : def.color;
  let group;
  switch (def.kind) {
    case 'boat': group = buildBoat(def, color); break;
    case 'heli': group = buildHeli(def, color); break;
    case 'plane': group = buildPlane(def, color); break;
    case 'tank': group = buildTank(def, color); break;
    default: group = buildCar(def, color);
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.userData.def = def;
  return group;
}

export function buildCharacter(jacket = 0x2d6bff, hat = 0x0b1020) {
  const group = new THREE.Group();
  const skin = 0xe0a878;
  const shell = [], dark = [];
  shell.push(box(0.62, 0.72, 0.38, jacket, 0, 1.02, 0));
  shell.push(box(0.2, 0.2, 0.2, skin, 0, 1.5, 0));
  shell.push(box(0.28, 0.12, 0.3, hat, 0, 1.63, 0));
  shell.push(box(0.34, 0.06, 0.14, hat, 0, 1.6, 0.2));
  dark.push(box(0.2, 0.62, 0.22, 0x252b3a, -0.22, 0.38, 0));
  dark.push(box(0.2, 0.62, 0.22, 0x252b3a, 0.22, 0.38, 0));
  dark.push(box(0.2, 0.12, 0.32, 0x10141c, -0.22, 0.08, 0.06));
  dark.push(box(0.2, 0.12, 0.32, 0x10141c, 0.22, 0.08, 0.06));
  addMesh(group, mergeAll(shell), flatMaterial({ vertexColors: true }));
  addMesh(group, mergeAll(dark), darkMat);
  const armGeo = new THREE.BoxGeometry(0.16, 0.58, 0.2);
  const armMat = new THREE.MeshLambertMaterial({ color: jacket, flatShading: true });
  const armL = new THREE.Mesh(armGeo, armMat); armL.position.set(-0.39, 1.08, 0); armL.castShadow = true;
  const armR = armL.clone(); armR.position.x = 0.39;
  const legMat = new THREE.MeshLambertMaterial({ color: 0x252b3a, flatShading: true });
  const legGeo = new THREE.BoxGeometry(0.2, 0.62, 0.24);
  const legL = new THREE.Mesh(legGeo, legMat); legL.position.set(-0.16, 0.38, 0); legL.castShadow = true;
  const legR = legL.clone(); legR.position.x = 0.16;
  group.add(armL, armR, legL, legR);
  group.userData.limbs = { armL, armR, legL, legR };
  group.userData.height = 1.7;
  return group;
}
export function animateCharacter(group, stride, speed) {
  const L = group.userData.limbs;
  if (!L) return;
  const amp = Math.min(0.9, speed * 0.17);
  L.legL.rotation.x = Math.sin(stride) * amp;
  L.legR.rotation.x = -Math.sin(stride) * amp;
  L.armL.rotation.x = -Math.sin(stride) * amp * 0.8;
  L.armR.rotation.x = Math.sin(stride) * amp * 0.8;
}
