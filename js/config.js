/* SMASH RUSH: WANTED — game data & save handling */
export const SAVE_KEY = 'smashrush_save_v1';
export const PAINT_COLORS = [0xe94f37, 0x1d6ff2, 0xffc300, 0x2f9e44, 0xff6b35, 0x8a2be2, 0xf2f2f2, 0x38bdf8, 0x1b1f2a, 0xff8fb1, 0x00c2a8, 0xffd9a0];

export const VEHICLES = {
  sedan: { id: 'sedan', name: 'Street Sedan', kind: 'car', price: 0, type: 'CAR', desc: 'Ausgewogen und zuverlässig. Der Klassiker für den ersten Run.', color: 0xe94f37, stats: { speed: 44, accel: 25, handling: 2.05, health: 110 }, size: { w: 2.0, l: 4.1, h: 1.25 } },
  hotrod: { id: 'hotrod', name: 'Blaze Rod', kind: 'car', price: 450, type: 'CAR', desc: 'Rohrrahmen, offener Motor, null Vernunft. Extrem schnell, wenig Panzerung.', color: 0xffc300, stats: { speed: 58, accel: 37, handling: 1.95, health: 85 }, size: { w: 2.0, l: 4.2, h: 1.2 } },
  pickup: { id: 'pickup', name: 'Ranch Pickup', kind: 'car', price: 800, type: 'CAR', desc: 'Robuster Allrad-Pickup. Zäh, breit und ideal für Rammattacken.', color: 0x2f9e44, stats: { speed: 47, accel: 27, handling: 1.85, health: 165 }, size: { w: 2.15, l: 4.4, h: 1.4 } },
  coupe: { id: 'coupe', name: 'Blaze Coupe', kind: 'car', price: 1600, type: 'CAR', desc: 'Flacher Flitzer mit klebrigen Reifen. Perfekt für lange Drifts.', color: 0x1d6ff2, stats: { speed: 63, accel: 33, handling: 2.35, health: 95 }, size: { w: 1.95, l: 4.2, h: 1.05 } },
  cruiser: { id: 'cruiser', name: 'Rogue Cruiser', kind: 'car', price: 2800, type: 'CAR', desc: 'Gekaperte Streifenwagen-Technik. Sirene inklusive, Haftung ausgeschlossen.', color: 0xf2f2f2, stats: { speed: 59, accel: 31, handling: 2.25, health: 135 }, size: { w: 2.05, l: 4.3, h: 1.3 } },
  monster: { id: 'monster', name: 'Monster Truck', kind: 'car', price: 4600, type: 'CAR', desc: 'Riesenräder, Stahlrahmen. Fährt über Zäune wie über Laub.', color: 0x8a2be2, stats: { speed: 51, accel: 32, handling: 1.7, health: 230 }, size: { w: 2.5, l: 4.8, h: 1.9 } },
  tank: { id: 'tank', name: 'Mini Tank', kind: 'tank', price: 9500, type: 'TANK', desc: 'Endgame auf Ketten. Langsam, unaufhaltsam, mit Kanone (F).', color: 0x5b6b3a, stats: { speed: 31, accel: 17, handling: 1.35, health: 520 }, size: { w: 2.9, l: 5.0, h: 1.8 } },
};
export const VEHICLE_ORDER = ['sedan', 'hotrod', 'pickup', 'coupe', 'cruiser', 'monster', 'tank'];

export const VEHICLE_DEFS = {
  patrol: { id: 'patrol', name: 'Police Patrol', kind: 'car', type: 'POLICE', color: 0xf2f2f2, stats: { speed: 50, accel: 29, handling: 2.15, health: 120 }, size: { w: 2.05, l: 4.3, h: 1.3 }, siren: true },
  swat: { id: 'swat', name: 'SWAT Van', kind: 'car', type: 'SWAT', color: 0x24324a, stats: { speed: 54, accel: 31, handling: 1.95, health: 260 }, size: { w: 2.25, l: 4.9, h: 1.85 }, siren: true },
  humvee: { id: 'humvee', name: 'Humvee', kind: 'car', type: 'MILITARY', color: 0x5f6b3f, stats: { speed: 52, accel: 30, handling: 1.9, health: 300 }, size: { w: 2.2, l: 4.5, h: 1.6 }, siren: true },
  policeboat: { id: 'policeboat', name: 'Police Boat', kind: 'boat', type: 'BOAT', color: 0xf2f2f2, stats: { speed: 38, accel: 20, handling: 1.55, health: 150 }, size: { w: 2.2, l: 4.8, h: 1.2 }, siren: true },
  heli: { id: 'heli', name: 'Chopper', kind: 'heli', type: 'HELI', color: 0x2a3550, stats: { speed: 52, accel: 22, handling: 1.7, health: 120 }, size: { w: 2.4, l: 5.2, h: 1.5 }, siren: true },
  plane: { id: 'plane', name: 'Sky Plane', kind: 'plane', type: 'PLANE', color: 0xf3e9d2, stats: { speed: 74, accel: 30, handling: 1.15, health: 110 }, size: { w: 2.0, l: 5.4, h: 1.3 } },
  boat: { id: 'boat', name: 'Speedboat', kind: 'boat', type: 'BOAT', color: 0xeb4d3d, stats: { speed: 42, accel: 22, handling: 1.6, health: 130 }, size: { w: 2.1, l: 4.6, h: 1.1 } },
  racecar: { id: 'racecar', name: 'Track Racer', kind: 'car', type: 'CAR', color: 0xff3b30, stats: { speed: 66, accel: 36, handling: 2.3, health: 100 }, size: { w: 2.0, l: 4.2, h: 1.0 } },
  traffic: { id: 'traffic', name: 'Civilian', kind: 'car', type: 'CAR', color: 0x9aa5b1, stats: { speed: 40, accel: 22, handling: 1.9, health: 90 }, size: { w: 2.0, l: 4.0, h: 1.25 } },
};
export function getVehicleDef(id) { return VEHICLES[id] || VEHICLE_DEFS[id] || VEHICLE_DEFS.traffic; }

export const TIER_LABELS = [
  'KEINE FAHNDUNG', 'STREIFENWAGEN UNTERWEGS', 'VERSTÄRKUNG ANGEFORDERT', 'SWAT IM ANMARSCH',
  'POLIZEI-HUBSCHRAUBER', 'MILITÄR WIRD AKTIV', 'LANDMINEN & HUMMVEES', 'PANZER IM EINSATZ',
  'ANGRIFFS-HUBSCHRAUBER', 'BOMBER-ALARM', 'ALIEN-INVASION',
];

export const MISSION_POOL = [
  { id: 'smash', stat: 'smash', text: 'Zerstöre {n} Objekte', base: 8, step: 4, reward: 260, icon: '🧱' },
  { id: 'cash', stat: 'cashPickups', text: 'Sammle {n} Geldbündel', base: 4, step: 1, reward: 320, icon: '💵' },
  { id: 'jump', stat: 'jumps', text: 'Springe {n}-mal über eine Rampe', base: 2, step: 1, reward: 400, icon: '🛫' },
  { id: 'police', stat: 'policeKills', text: 'Schrotte {n} Polizeifahrzeuge', base: 2, step: 1, reward: 520, icon: '🚔' },
  { id: 'drift', stat: 'drift', text: 'Drifte {n} Meter', base: 180, step: 60, reward: 300, icon: '💨' },
  { id: 'item', stat: 'items', text: 'Sammle {n} Supply-Drops', base: 1, step: 1, reward: 420, icon: '📦' },
  { id: 'plain', stat: 'plain', text: 'Erreiche {place}', place: 'den Flugplatz', reward: 650, icon: '🛩' },
  { id: 'base', stat: 'base', text: 'Erreiche {place}', place: 'die Militärbasis', reward: 700, icon: '🪖' },
  { id: 'track', stat: 'track', text: 'Erreiche {place}', place: 'die Rennstrecke', reward: 550, icon: '🏁' },
  { id: 'air', stat: 'air', text: 'Erreiche {place}', place: 'den Helipad', reward: 500, icon: '🚁' },
];

export const COLORS = {
  ink: 0x0b1020, road: 0x3b4048, roadLine: 0xf2e9c9, sidewalk: 0xcfc8b4,
  grass: 0x7cc16a, grassDark: 0x5da84f, sand: 0xe7cf92, sandDark: 0xd3b878,
  water: 0x2f9fd6, waterDeep: 0x1c6f9e,
  building: [0xe8d9be, 0xd9b8a3, 0xc7d4dd, 0xf0c6a8, 0xb8cbbd, 0xe4cf8f, 0xcbb6d8, 0xd8dfe6, 0xf2b8b0, 0xa9c5cf],
  roof: [0x8f9aa8, 0xa97d6b, 0x7d8b7a, 0xb0a189], glass: 0x2d3f56,
};

export function defaultSave() {
  return { money: 300, best: 0, runs: 0, totalScore: 0, unlocked: ['sedan'], selected: 'sedan', upgrades: {}, paints: {}, muted: false, seenIntro: false };
}
export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const s = JSON.parse(raw);
    const merged = { ...defaultSave(), ...s };
    merged.unlocked = Array.isArray(s.unlocked) && s.unlocked.length ? s.unlocked : ['sedan'];
    if (!merged.unlocked.includes('sedan')) merged.unlocked.unshift('sedan');
    if (!merged.unlocked.includes(merged.selected)) merged.selected = 'sedan';
    return merged;
  } catch (e) { return defaultSave(); }
}
export function saveGame(save) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
export function upgradesFor(save, id) { const up = save.upgrades[id] || {}; return { engine: up.engine || 0, handling: up.handling || 0, armor: up.armor || 0 }; }
export const UPGRADE_MAX = 5;
export function upgradePrice(level) { return 250 + level * 250; }
export function tunedStats(save, id) {
  const def = getVehicleDef(id);
  const up = upgradesFor(save, id);
  return {
    speed: def.stats.speed * (1 + up.engine * 0.055),
    accel: def.stats.accel * (1 + up.engine * 0.07),
    handling: def.stats.handling * (1 + up.handling * 0.05),
    health: Math.round(def.stats.health * (1 + up.armor * 0.13)),
  };
}
export function formatMoney(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function rand(a, b) { return a + Math.random() * (b - a); }
export function chance(p) { return Math.random() < p; }
export function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
export function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
