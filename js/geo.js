import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const boxCache = new Map();
export function unitBox(w, h, d) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = boxCache.get(key);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); boxCache.set(key, g); }
  return g;
}
export function box(w, h, d, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = unitBox(w, h, d).clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  paint(g, color);
  return g;
}
export function paint(geo, color) {
  const c = new THREE.Color(color);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return geo;
}
export function mergeAll(geos) {
  const clean = geos.filter(Boolean);
  if (!clean.length) return null;
  for (const g of clean) {
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) { const n = g.attributes.position.count; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
    if (!g.attributes.color) paint(g, 0xffffff);
  }
  const merged = mergeGeometries(clean, false);
  if (!merged) {
    // Fallback: merge only compatible indexed geometries
    const indexed = clean.filter((g) => g.index);
    if (indexed.length) return mergeGeometries(indexed, false);
  }
  return merged;
}
export function quad(w, d, color, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  paint(g, color);
  return g;
}
export function circleGeo(radius, color, x = 0, y = 0, z = 0, segments = 20) {
  const g = new THREE.CircleGeometry(radius, segments);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  paint(g, color);
  return g;
}
export function ringGeo(rInner, rOuter, color, x = 0, y = 0, z = 0, seg = 64) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rInner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ShapeGeometry(shape, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  paint(g, color);
  return g;
}
export function rampGeo(width, length, height, color) {
  const hw = width / 2, hl = length / 2;
  const verts = [];
  const push = (ax, ay, az, bx, by, bz, cx, cy, cz) => { verts.push(ax, ay, az, bx, by, bz, cx, cy, cz); };
  push(-hw, 0.02, -hl, -hw, height, hl, hw, height, hl);
  push(-hw, 0.02, -hl, hw, height, hl, hw, 0.02, -hl);
  push(-hw, 0, -hl, -hw, height, hl, -hw, 0, hl);
  push(hw, 0, -hl, hw, 0, hl, hw, height, hl);
  push(-hw, 0, hl, hw, height, hl, -hw, height, hl);
  push(-hw, 0, -hl, hw, 0, -hl, hw, 0, hl);
  push(-hw, 0, -hl, hw, 0, hl, -hw, 0, hl);
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i++) pos[i] = verts[i];
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(Array.from({ length: verts.length / 3 }, (_, i) => i));
  g.computeVertexNormals();
  paint(g, color);
  return g;
}
export function flatMaterial(opts = {}) { return new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...opts }); }
export function makeTextTexture(text, bg = '#0b1020', fg = '#ffc61a', w = 256, h = 128) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = fg;
  ctx.font = `bold ${Math.floor(h * 0.34)}px "Arial Black", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
