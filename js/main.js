/* =========================================================
   SMASH RUSH: WANTED — game core
   ========================================================= */
import * as THREE from 'three';
import { World } from './world.js';
import { Car, Character, MoneyPickup, SupplyCrate } from './entities.js';
import { buildVehicleMesh } from './vehicles.js';
import { PoliceManager, TrafficManager, SupplyHeli } from './ai.js';
import { Effects } from './fx.js';
import { SoundEngine } from './audio.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import {
  loadSave, saveGame, getVehicleDef, tunedStats, VEHICLES, MISSION_POOL,
  TIER_LABELS, clamp, lerp, pick, formatMoney, UPGRADE_MAX, upgradePrice,
} from './config.js';

const ITEMS = [
  { id: 'repair', name: 'REPARATUR', icon: '🔧', weight: 22 },
  { id: 'boost', name: 'TURBO', icon: '⚡', weight: 20 },
  { id: 'gravity', name: 'GRAVITY GUN', icon: '🌀', weight: 18 },
  { id: 'jetpack', name: 'JETPACK', icon: '🚀', weight: 18 },
  { id: 'shield', name: 'SCHILD', icon: '🛡', weight: 14 },
];

const REACH_TARGETS = { plain: 'airport', base: 'base', track: 'track', air: 'helipad' };

class Game {
  constructor() {
    this.save = loadSave();
    this.state = 'loading';
    this.running = false;
    this.time = 0;
    this.cars = [];
    this.pickups = [];
    this.crates = [];
    this.supplies = [];
    this.SupplyCrateClass = SupplyCrate;
    this.score = 0;
    this.runMoney = 0;
    this.heat = 1.4;
    this.stars = 1;
    this.maxStars = 1;
    this.stats = { smash: 0, cashPickups: 0, jumps: 0, policeKills: 0, drift: 0, items: 0 };
    this.completedMissions = 0;
    this.mission = null;
    this.lastMissionId = '';
    this.missionDelay = 0;
    this.supplyTimer = 20;
    this.moneyTimer = 18;
    this.playerCar = null;
    this.playerChar = null;
    this.playerPos = { x: 0, z: 0 };
    this.playerHealth = 100;
    this.nearCar = null;
    this.inventory = null;
    this.playerInvuln = 0;
    this.playerFireCd = 0;
    this.bustProgress = 0;
    this.bustLimit = 2.5;
    this.garageFrom = 'menu';
    this.overData = null;
    this.runBanked = false;
    this.alienWaves = 0;
    this.alienLook = 0;
    this.shakeAmt = 0;
    this.runTime = 0;
    this.distance = 0;
    this.cameraSnapped = false;
    this.menuAngle = 0.4;
    this.garageAngle = 0.2;
    this.showcaseGroup = null;
    this.camDesired = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camLookSmoothed = new THREE.Vector3(0, 0, 0);
    this.tmpV = new THREE.Vector3();
    this.fogNormal = new THREE.Color(0xc4e8ff);
    this.fogAlien = new THREE.Color(0x4a2f68);
    this.bgNormal = new THREE.Color(0xa9dcff);
    this.bgAlien = new THREE.Color(0x6b4a8f);

    /* --- renderer --- */
    this.scene = new THREE.Scene();
    this.scene.background = this.bgNormal.clone();
    this.scene.fog = new THREE.Fog(this.fogNormal.getHex(), 210, 640);
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 1800);
    this.camera.position.set(50, 60, 90);
    const canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.6 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene.add(new THREE.HemisphereLight(0xdff1ff, 0x6b7050, 0.95));
    this.sun = new THREE.DirectionalLight(0xfff3d9, 1.45);
    this.sun.position.set(80, 120, 50);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -95;
    this.sun.shadow.camera.right = 95;
    this.sun.shadow.camera.top = 95;
    this.sun.shadow.camera.bottom = -95;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 320;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.makeClouds();
    this.makeShield();

    this.audio = new SoundEngine();
    this.audio.muted = this.save.muted;
    this.fx = new Effects(this);
    this.ui = new UI(this);
    this.input = new Input(this);

    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    this.lastT = performance.now();
    const loop = () => {
      this.rafId = requestAnimationFrame(loop);
      this.tick();
    };
    loop();

    setTimeout(() => this.boot(), 80);
    window.game = this;
  }

  /* =========================================================
     Boot & world
     ========================================================= */
  async boot() {
    try {
      this.ui.setLoad(0.15, 'Straßen werden gezogen…');
      await frameDelay(30);
      this.loadWorld((Date.now() ^ 0x51ed) & 0x7fffffff);
      this.ui.setLoad(0.72, 'Gebäude stapeln sich…');
      await frameDelay(30);
      this.createShowcase();
      this.ui.setLoad(0.95, 'Sirenen werden gestimmt…');
      await frameDelay(120);
      this.ui.hideLoading();
      this.enterMenu();
      this.ui.toast('Willkommen in Smash City', 'gold');
    } catch (err) {
      console.error('Boot failed', err);
      this.ui.setLoad(1, 'Fehler beim Laden — Konsole prüfen');
    }
  }

  loadWorld(seed) {
    this.world = new World(this.scene, seed);
    this.spawnWorldEntities();
    this.ui.buildMinimap(this.world);
  }

  spawnWorldEntities() {
    this.police = new PoliceManager(this);
    this.traffic = new TrafficManager(this, 10);
    this.spawnParkedCars();
    this.resetPickups();
    this.playerPos = { x: this.world.spawn.x, z: this.world.spawn.z };
  }

  spawnParkedCars() {
    for (const sp of this.world.vehicleSpawns) {
      const car = new Car(this, sp.defId, {
        x: sp.x, z: sp.z, heading: sp.heading, color: sp.color,
        police: !!sp.police, parked: true, enterable: true,
      });
      car.driver = null;
      car.isPolice = !!sp.police || !!getVehicleDef(sp.defId).siren;
      car.aiInput = { steer: 0, throttle: 0, handbrake: true };
      this.cars.push(car);
    }
  }

  resetPickups() {
    for (const p of this.pickups) this.scene.remove(p.group);
    this.pickups = this.world.moneyPoints.map((p) => new MoneyPickup(this, p.x, p.z, p.amount));
  }

  createShowcase() {
    if (this.showcaseGroup) {
      this.scene.remove(this.showcaseGroup);
      this.showcaseGroup = null;
    }
    if (!this.world) return;
    const id = this.save.selected;
    const def = getVehicleDef(id);
    const color = this.save.paints[id] ?? def.color;
    const group = new THREE.Group();
    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.5, 0.35, 24),
      new THREE.MeshLambertMaterial({ color: 0x1a2233, flatShading: true })
    );
    platform.position.y = 0.17;
    platform.receiveShadow = true;
    platform.castShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.9, 0.09, 5, 32),
      new THREE.MeshBasicMaterial({ color: 0xffc61a })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.4;
    const car = buildVehicleMesh(id, color);
    car.position.y = 0.35;
    car.rotation.y = Math.PI;
    group.add(platform, ring, car);
    const sp = this.world.spawn;
    group.position.set(sp.x, 0.02, sp.z + 18);
    group.visible = false;
    this.scene.add(group);
    this.showcaseGroup = group;
    this.showcaseCar = car;
  }

  showShowcase(id) {
    this.createShowcase();
    const def = getVehicleDef(id);
    if (this.showcaseCar) {
      // rebuild with the requested preview even if it is not owned
      this.scene.remove(this.showcaseGroup);
      const group = new THREE.Group();
      const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.35, 24), new THREE.MeshLambertMaterial({ color: 0x1a2233, flatShading: true }));
      platform.position.y = 0.17;
      platform.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.09, 5, 32), new THREE.MeshBasicMaterial({ color: 0xffc61a }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.4;
      const color = this.save.paints[id] ?? def.color;
      const car = buildVehicleMesh(id, color);
      car.position.y = 0.35;
      car.rotation.y = Math.PI;
      group.add(platform, ring, car);
      const sp = this.world.spawn;
      group.position.set(sp.x, 0.02, sp.z + 18);
      this.scene.add(group);
      this.showcaseGroup = group;
      this.showcaseCar = car;
    }
    this.showcaseGroup.visible = this.state === 'garage';
  }

  setShowcaseVisible(v) {
    if (this.showcaseGroup) this.showcaseGroup.visible = v;
  }

  rebuildWorld() {
    this.disposeWorld();
    const seed = (Date.now() ^ 0x2f7a) & 0x7fffffff;
    this.world = new World(this.scene, seed);
    this.spawnWorldEntities();
    this.ui.buildMinimap(this.world);
    this.createShowcase();
    this.cameraSnapped = false;
  }

  disposeWorld() {
    this.cleanupRun();
    if (this.traffic) { this.traffic.dispose(); this.traffic = null; }
    if (this.police) { this.police.dispose(); this.police = null; }
    for (const c of this.cars) this.scene.remove(c.group);
    this.cars = [];
    for (const p of this.pickups) this.scene.remove(p.group);
    this.pickups = [];
    if (this.showcaseGroup) { this.scene.remove(this.showcaseGroup); this.showcaseGroup = null; }
    this.fx.clear();
    if (this.world) { this.world.dispose(); this.world = null; }
  }

  /* =========================================================
     Run lifecycle
     ========================================================= */
  enterMenu() {
    this.state = 'menu';
    this.running = false;
    this.audio.setEngine(0, 0, false);
    this.audio.setSiren(false, 999);
    if (!this.showcaseGroup) this.createShowcase();
    else this.setShowcaseVisible(false);
    this.ui.showMenu();
    this.ui.refreshMenus();
    this.cameraSnapped = false;
  }

  startRun(fresh = false) {
    if (!this.world) return;
    this.audio.init();
    this.audio.uiBig();
    this.resetRunEntities();

    const id = this.save.selected;
    const def = getVehicleDef(id);
    const stats = tunedStats(this.save, id);
    const color = this.save.paints[id] ?? def.color;
    const sp = this.world.spawn;
    this.playerCar = new Car(this, id, {
      x: sp.x, z: sp.z, heading: Math.PI, color, stats,
      isPlayer: true, enterable: false,
    });
    this.playerCar.driver = 'player';
    this.playerCar.isPlayer = true;
    this.cars.push(this.playerCar);
    this.playerPos = { x: this.playerCar.x, z: this.playerCar.z };

    this.score = 0;
    this.runMoney = 0;
    this.heat = 1.4;
    this.stars = 1;
    this.maxStars = 1;
    this.runTime = 0;
    this.distance = 0;
    this.stats = { smash: 0, cashPickups: 0, jumps: 0, policeKills: 0, drift: 0, items: 0 };
    this.completedMissions = 0;
    this.mission = null;
    this.lastMissionId = '';
    this.missionDelay = 0.4;
    this.supplyTimer = 18;
    this.moneyTimer = 16;
    this.inventory = null;
    this.playerInvuln = 0;
    this.playerFireCd = 0;
    this.bustProgress = 0;
    this.alienWaves = 0;
    this.footHealth = 100;
    this.playerHealth = 100;
    this.playerChar = null;
    this.nearCar = null;
    this.runBanked = false;
    this.shakeAmt = 0;
    this.state = 'playing';
    this.running = true;
    this.cameraSnapped = false;
    this.setShowcaseVisible(false);
    this.ui.last = {};
    this.ui.lastStars = 0;
    this.ui.lastWanted = -1;
    this.ui.setWanted(1);
    this.ui.showScreen('hud');
    this.ui.showHUD(true);
    this.ui.refreshMenus();
    this.audio.setSiren(true, 60);
    this.ui.toast('★ FAHNDUNG 1 — STREIFENWAGEN UNTERWEGS', 'bad');
    if (!fresh) this.ui.toast('Sammle Cash. Halte die Jagd am Laufen.', 'gold');
  }

  resetRunEntities() {
    if (this.playerChar) { this.playerChar.dispose(); this.playerChar = null; }
    if (this.playerCar) {
      this.scene.remove(this.playerCar.group);
      this.playerCar = null;
    }
    if (this.police) this.police.dispose();
    if (this.traffic) this.traffic.dispose();
    for (const c of this.cars) this.scene.remove(c.group);
    this.cars = [];
    for (const c of this.crates) this.scene.remove(c.group);
    this.crates = [];
    for (const s of this.supplies) s.dispose();
    this.supplies = [];
    this.fx.clear();
    this.audio.setEngine(0, 0, false);
    this.police = new PoliceManager(this);
    this.traffic = new TrafficManager(this, 10);
    this.spawnParkedCars();
    this.resetPickups();
  }

  cleanupRun() {
    if (this.playerChar) { this.playerChar.dispose(); this.playerChar = null; }
    if (this.playerCar) {
      this.scene.remove(this.playerCar.group);
      this.cars = this.cars.filter((c) => c !== this.playerCar);
      this.playerCar = null;
    }
    if (this.police) { this.police.dispose(); this.police = new PoliceManager(this); }
    for (const c of this.crates) this.scene.remove(c.group);
    this.crates = [];
    for (const s of this.supplies) s.dispose();
    this.supplies = [];
    this.inventory = null;
    this.nearCar = null;
    this.bustProgress = 0;
    this.audio.setEngine(0, 0, false);
    this.audio.setSiren(false, 999);
    this.running = false;
  }

  bankRun() {
    if (this.runBanked) return;
    this.runBanked = true;
    this.save.money += Math.floor(this.runMoney);
    if (this.score > this.save.best) this.save.best = Math.floor(this.score);
    this.save.runs += 1;
    saveGame(this.save);
    this.ui.refreshMenus();
  }

  gameOver(type) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.running = false;
    this.playerInvuln = 0;
    this.bustProgress = 0;
    this.ui.setBust(false);
    this.audio.setEngine(0, 0, false);
    this.audio.setSiren(false, 999);
    if (type === 'busted') {
      this.audio.busted();
      if (this.playerCar) { this.playerCar.vx = 0; this.playerCar.vz = 0; }
    } else {
      this.audio.wasted();
    }
    const earned = Math.floor(this.runMoney);
    const score = Math.floor(this.score);
    const isBest = score > this.save.best;
    this.overData = {
      type, score, isBest, cash: earned, stars: this.maxStars,
      dist: Math.floor(this.distance), smashes: this.stats.smash,
    };
    this.bankRun();
    this.ui.refreshMenus();
    this.ui.flashDamage();
    this.shake(0.5);
    setTimeout(() => {
      if (this.state === 'over') this.ui.showGameOver(this.overData);
    }, type === 'busted' ? 650 : 950);
  }

  restart() {
    if (this.state === 'loading') return;
    this.audio.ui();
    this.bankRun();
    this.ui.showLoading('Neue Stadt, neue Jagd…');
    this.ui.setLoad(0.1);
    this.ui.showHUD(false);
    for (const id of ['over', 'pause', 'garage', 'menu']) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    }
    this.state = 'loading';
    this.running = false;
    setTimeout(() => {
      try {
        this.ui.setLoad(0.35, 'Straßen werden gezogen…');
        this.rebuildWorld();
        this.ui.setLoad(0.9, 'Motor an…');
        setTimeout(() => {
          this.ui.hideLoading();
          this.startRun(true);
        }, 120);
      } catch (err) {
        console.error(err);
        this.ui.setLoad(1, 'Fehler beim Neustart');
      }
    }, 80);
  }

  quitToMenu() {
    this.audio.ui();
    this.bankRun();
    this.cleanupRun();
    this.state = 'menu';
    this.ui.showScreen('menu');
    this.ui.showHUD(false);
    this.enterMenu();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.running = false;
    this.audio.setEngine(0, 0, false);
    this.audio.setSiren(false, 999);
    this.ui.showPause();
    this.audio.ui();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.running = true;
    this.ui.hidePause();
    this.audio.ui();
    this.cameraSnapped = false;
    this.lastT = performance.now();
  }

  escapeAction() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
    else if (this.state === 'map') this.closeMap();
    else if (this.state === 'garage') this.closeGarage();
  }

  toggleMute() {
    this.audio.init();
    this.save.muted = !this.save.muted;
    this.audio.setMuted(this.save.muted);
    this.ui.setMuted(this.save.muted);
    saveGame(this.save);
    if (!this.save.muted) this.audio.ui();
  }

  /* =========================================================
     Garage
     ========================================================= */
  openGarage(from) {
    if (this.state === 'playing' || this.state === 'paused') return;
    this.garageFrom = from || (this.state === 'over' ? 'over' : 'menu');
    this.state = 'garage';
    this.running = false;
    this.audio.ui();
    this.createShowcase();
    if (this.showcaseGroup) this.showcaseGroup.visible = true;
    this.ui.openGarage();
    this.cameraSnapped = false;
  }

  closeGarage() {
    this.audio.ui();
    if (this.garageFrom === 'over' && this.overData) {
      this.state = 'over';
      this.setShowcaseVisible(false);
      this.ui.showGameOver(this.overData);
      return;
    }
    this.setShowcaseVisible(false);
    this.enterMenu();
  }

  garagePrimaryAction(id) {
    const def = VEHICLES[id];
    if (!def) return;
    const save = this.save;
    if (!save.unlocked.includes(id)) {
      if (save.money < def.price) {
        this.audio.denied();
        this.ui.toast('Nicht genug Cash für ' + def.name, 'bad');
        return;
      }
      save.money -= def.price;
      save.unlocked.push(id);
      save.selected = id;
      saveGame(save);
      this.audio.purchase();
      this.ui.toast('🔓 ' + def.name + ' freigeschaltet!', 'gold');
      this.createShowcase();
      this.showcaseGroup.visible = true;
      this.ui.renderGarage();
      this.ui.refreshMenus();
    } else {
      save.selected = id;
      saveGame(save);
      this.audio.uiBig();
      this.ui.toast(def.name + ' ausgewählt', 'good');
      this.ui.renderGarage();
      this.createShowcase();
      this.showcaseGroup.visible = true;
    }
  }

  buyUpgrade(id, type) {
    if (!this.save.unlocked.includes(id)) {
      this.audio.denied();
      this.ui.toast('Fahrzeug zuerst kaufen', 'bad');
      return;
    }
    const up = this.save.upgrades[id] || { engine: 0, handling: 0, armor: 0 };
    const level = up[type] || 0;
    if (level >= UPGRADE_MAX) return;
    const cost = upgradePrice(level);
    if (this.save.money < cost) {
      this.audio.denied();
      this.ui.toast(`Upgrade braucht $${formatMoney(cost)}`, 'bad');
      return;
    }
    this.save.money -= cost;
    up[type] = level + 1;
    this.save.upgrades[id] = up;
    saveGame(this.save);
    this.audio.purchase();
    this.ui.toast('🔧 ' + type.toUpperCase() + ' Level ' + (level + 1), 'good');
    this.ui.renderGarage();
    this.ui.refreshMenus();
  }

  setPaint(id, color) {
    if (!this.save.unlocked.includes(id)) {
      this.audio.denied();
      return;
    }
    this.save.paints[id] = color;
    saveGame(this.save);
    this.audio.ui();
    this.ui.renderGarage();
    this.createShowcase();
    this.showcaseGroup.visible = true;
  }

  /* =========================================================
     Map
     ========================================================= */
  toggleMap() {
    if (this.state === 'map') this.closeMap();
    else this.openMap();
  }

  openMap() {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    this.mapFrom = this.state;
    this.state = 'map';
    this.running = false;
    this.audio.ui();
    this.ui.showMap();
  }

  closeMap() {
    if (this.state !== 'map') return;
    this.audio.ui();
    this.ui.hideMap();
    if (this.mapFrom === 'paused') {
      this.state = 'paused';
      this.ui.showPause();
    } else {
      this.state = 'playing';
      this.running = true;
      this.ui.showHUD(true);
      this.cameraSnapped = false;
      this.lastT = performance.now();
    }
  }

  /* =========================================================
     Player actions
     ========================================================= */
  toggleVehicle() {
    if (this.state !== 'playing') return;
    if (this.playerCar) this.exitVehicle();
    else this.enterVehicle();
  }

  exitVehicle() {
    const car = this.playerCar;
    if (!car) return;
    if (car.y > 8) {
      this.ui.toast('Zu hoch zum Aussteigen', 'bad');
      this.audio.denied();
      return;
    }
    let x = car.x + Math.cos(car.heading) * (car.def.size.w * 0.6 + 1.4);
    let z = car.z - Math.sin(car.heading) * (car.def.size.w * 0.6 + 1.4);
    const check = this.world.nearestSolids(x, z, 1.4);
    for (const s of check) {
      if (Math.abs(x - s.x) < s.hw + 1 && Math.abs(z - s.z) < s.hd + 1) {
        x = car.x - Math.cos(car.heading) * (car.def.size.w * 0.6 + 1.4);
        z = car.z + Math.sin(car.heading) * (car.def.size.w * 0.6 + 1.4);
        break;
      }
    }
    car.isPlayer = false;
    car.driver = null;
    car.parked = true;
    car.vx = 0; car.vz = 0;
    car.aiInput = { steer: 0, throttle: 0, handbrake: true };
    this.playerCar = null;
    this.playerChar = new Character(this, x, z, 0x2d6bff);
    this.playerChar.health = this.footHealth;
    this.playerPos = { x, z };
    this.cameraSnapped = false;
    this.audio.whoosh();
    this.ui.toast('ZU FUSS — E zum Einsteigen', '');
    this.ui.setBust(false);
    this.bustProgress = 0;
  }

  enterVehicle() {
    const car = this.nearCar;
    if (!car) return;
    if (car.y > 6) {
      this.ui.toast('Zu hoch — erst landen', 'bad');
      return;
    }
    if (car.speed > 9) {
      this.ui.toast('Zu schnell zum Einsteigen', 'bad');
      return;
    }
    this.footHealth = this.playerChar ? this.playerChar.health : this.footHealth;
    if (this.playerChar) { this.playerChar.dispose(); this.playerChar = null; }
    car.driver = 'player';
    car.isPlayer = true;
    car.parked = false;
    car.aiInput = { steer: 0, throttle: 0, handbrake: false };
    this.playerCar = car;
    this.playerPos = { x: car.x, z: car.z };
    this.playerInvuln = Math.max(this.playerInvuln, 0.6);
    this.bustProgress = 0;
    this.ui.setBust(false);
    this.cameraSnapped = false;
    this.audio.uiBig();
    if (car.isPolice) {
      this.addHeat(0.3);
      this.ui.toast('🚔 POLIZEIFAHRZEUG GEKAPERT', 'bad');
    } else {
      this.ui.toast('Eingestiegen: ' + car.def.name, 'good');
    }
  }

  /* =========================================================
     Items & combat
     ========================================================= */
  grantItem(item) {
    this.stats.items++;
    this.audio.item();
    if (item.id === 'repair') {
      if (this.playerCar) this.playerCar.heal(this.playerCar.maxHealth * 0.6);
      this.footHealth = 100;
      if (this.playerChar) this.playerChar.health = 100;
      this.ui.showItemBanner('🔧 REPARATUR EINGESAMMELT');
      this.ui.toast('Fahrzeug repariert', 'good');
      return;
    }
    this.inventory = item;
    this.ui.showItemBanner(`${item.icon} ${item.name} — Q zum Einsetzen`);
    this.ui.toast(`${item.name} im Slot`, 'good');
  }

  useItem() {
    if (this.state !== 'playing' || !this.inventory) return;
    const item = this.inventory;
    this.inventory = null;
    this.audio.item();
    if (item.id === 'boost') {
      if (this.playerCar) this.playerCar.boostTime = 8;
      this.ui.toast('⚡ TURBO AKTIV', 'gold');
      this.shake(0.12);
    } else if (item.id === 'gravity') {
      this.gravityBlast();
    } else if (item.id === 'jetpack') {
      if (this.playerCar) {
        this.playerCar.jetpackTime = 6;
        this.playerCar.airborne = false;
        this.ui.toast('🚀 JETPACK — du schwebst', 'gold');
      }
    } else if (item.id === 'shield') {
      this.playerInvuln = 9;
      this.ui.toast('🛡 SCHILD AKTIV für 9s', 'gold');
    }
  }

  gravityBlast() {
    const p = this.getPlayerPos();
    this.shake(0.55);
    this.audio.explosion(0.7);
    this.audio.ufo();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.fx.smoke(p.x + Math.cos(a) * 6, 1.2, p.z + Math.sin(a) * 6, 1.6, 0x9b5cff, 0.5, 1.1);
    }
    this.fx.explode(p.x, 1, p.z, 1.2);
    this.ui.showItemBanner('🌀 GRAVITY PULSE');
    for (const car of this.cars) {
      if (!car.alive || !car.isPolice || car.driver === 'player') continue;
      const dx = car.x - p.x, dz = car.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 34 && d > 0.1) {
        const f = (1 - d / 34) * 60;
        car.vx += (dx / d) * f;
        car.vz += (dz / d) * f;
        car.damage(65, 'gravity');
        this.fx.sparks(car.x, 1, car.z, 4);
      }
    }
    for (const h of this.police?.helis || []) {
      const d = Math.hypot(h.x - p.x, h.z - p.z);
      if (d < 40) h.health -= 80;
    }
    for (const u of this.police?.ufos || []) {
      const d = Math.hypot(u.x - p.x, u.z - p.z);
      if (d < 40) u.health -= 80;
    }
  }

  fire() {
    if (this.state !== 'playing') return;
    const car = this.playerCar;
    if (!car || car.defId !== 'tank') return;
    if (this.playerFireCd > 0) return;
    this.playerFireCd = 1.15;
    const h = car.heading;
    const from = new THREE.Vector3(car.x + Math.sin(h) * 3.4, 1.45, car.z + Math.cos(h) * 3.4);
    const to = new THREE.Vector3(car.x + Math.sin(h) * 90, 1.0, car.z + Math.cos(h) * 90);
    this.police.spawnProjectile(from, to, {
      speed: 110, damage: 240, team: 'player', color: 0xffd166, size: 0.36, blast: 9, life: 3,
    });
    this.fx.muzzle(from.x, from.y, from.z);
    this.audio.cannon();
    this.shake(0.3);
    car.vx -= Math.sin(h) * 3.2;
    car.vz -= Math.cos(h) * 3.2;
  }

  /* =========================================================
     Damage / scoring
     ========================================================= */
  damagePlayer(amount, source) {
    if (this.state !== 'playing' || this.playerInvuln > 0) return;
    if (this.playerCar) this.playerCar.damage(amount, source);
    else if (this.playerChar) {
      this.playerChar.damage(amount);
      this.footHealth = this.playerChar.health;
    }
  }

  onPlayerDamage(amount) {
    this.ui.flashDamage();
    this.audio.crash(Math.min(1, amount / 25));
    this.shake(Math.min(0.35, amount * 0.01));
  }

  onFootDeath() {
    this.gameOver('wasted');
  }

  onSmash(prop, colors) {
    if (this.state !== 'playing') return;
    this.stats.smash++;
    const big = prop.kind === 'tree' || prop.kind === 'palm' || prop.kind === 'rock';
    this.score += big ? 25 : 12;
    this.addHeat(big ? 0.02 : 0.008);
    this.fx.debris(prop.x, 1.1, prop.z, colors, big ? 12 : 7, big ? 9 : 6);
    if (big) this.audio.crash(0.35);
    if (Math.random() < 0.18) this.runMoney += 5;
  }

  onCarDestroyed(car, source) {
    if (car === this.playerCar) {
      this.playerCar = null;
      this.gameOver('wasted');
      return;
    }
    if (car.isPolice) {
      this.stats.policeKills++;
      this.score += 180;
      this.runMoney += 30;
      this.addHeat(0.16);
      this.ui.toast('🚔 POLIZEIFAHRZEUG ZERSTÖRT +$30', 'gold');
    } else {
      this.score += 60;
      this.runMoney += 10;
    }
  }

  addHeat(n) {
    this.heat = clamp(this.heat + n, 0, 14);
  }

  get money() { return this.runMoney; }
  set money(v) { this.runMoney = v; }

  toast(msg, type = '') { this.ui.toast(msg, type); }

  spawnAICar(defId, x, z, heading, opts = {}) {
    const def = getVehicleDef(defId);
    const car = new Car(this, defId, {
      x, z, heading,
      color: opts.color ?? def.color,
      police: opts.police ?? def.siren,
      parked: !!opts.parked,
      enterable: true,
    });
    car.driver = 'ai';
    car.isPolice = !!(opts.police ?? def.siren);
    car.aiInput = { steer: 0, throttle: 0.6, handbrake: false };
    this.cars.push(car);
    return car;
  }

  despawnCar(car) {
    car.alive = false;
    this.scene.remove(car.group);
    this.cars = this.cars.filter((c) => c !== car);
  }

  removeCar(car) {
    this.scene.remove(car.group);
    this.cars = this.cars.filter((c) => c !== car);
  }

  getPlayerPos() {
    if (this.playerCar) return { x: this.playerCar.x, z: this.playerCar.z };
    if (this.playerChar) return { x: this.playerChar.x, z: this.playerChar.z };
    return this.playerPos;
  }

  get playerOnWater() {
    const p = this.getPlayerPos();
    if (!this.world) return false;
    if (this.playerCar) return this.world.isWater(this.playerCar.x, this.playerCar.z);
    return this.world.isWater(p.x, p.z);
  }

  shake(n) {
    this.shakeAmt = Math.max(this.shakeAmt, n);
  }

  /* =========================================================
     Missions
     ========================================================= */
  startMission() {
    const pool = MISSION_POOL.filter((m) => m.id !== this.lastMissionId);
    const m = pick(pool.length ? pool : MISSION_POOL);
    this.lastMissionId = m.id;
    if (REACH_TARGETS[m.id]) {
      const loc = this.world.specialLocations.find((l) => l.id === REACH_TARGETS[m.id]);
      if (!loc) { this.startMission(); return; }
      this.mission = {
        id: m.id, type: 'reach', goal: 1, progress: 0,
        text: m.text.replace('{place}', m.place),
        reward: m.reward + this.completedMissions * 70,
        target: loc, icon: m.icon,
      };
      return;
    }
    const n = m.base + Math.min(6, this.completedMissions) * m.step;
    this.mission = {
      id: m.id, type: 'stat', stat: m.stat, goal: n, progress: 0,
      start: this.stats[m.stat] || 0,
      text: m.text.replace('{n}', n),
      reward: m.reward + this.completedMissions * 70,
      icon: m.icon,
    };
  }

  updateMission(dt) {
    if (!this.mission) {
      this.missionDelay -= dt;
      if (this.missionDelay <= 0 && this.world) this.startMission();
      return;
    }
    const m = this.mission;
    if (m.type === 'reach') {
      const p = this.getPlayerPos();
      const d = Math.hypot(p.x - m.target.x, p.z - m.target.z);
      m.distance = d;
      if (d < m.target.radius * 0.7) m.progress = 1;
    } else {
      m.progress = (this.stats[m.stat] || 0) - m.start;
    }
    if (m.progress >= m.goal) {
      this.runMoney += m.reward;
      this.score += 300;
      this.completedMissions++;
      this.audio.mission();
      this.ui.toast(`✅ MISSION COMPLETE · +$${formatMoney(m.reward)}`, 'good');
      this.ui.showItemBanner('✅ ' + m.text);
      this.mission = null;
      this.missionDelay = 2.2;
    }
  }

  /* =========================================================
     Supply drops
     ========================================================= */
  spawnSupply() {
    const p = this.getPlayerPos();
    let x = p.x, z = p.z;
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = 90 + Math.random() * 70;
      x = p.x + Math.cos(a) * d;
      z = p.z + Math.sin(a) * d;
      if (!this.world.isWater(x, z)) break;
    }
    const limit = this.world.half - 50;
    x = clamp(x, -limit, limit);
    z = clamp(z, -limit, limit);
    const total = ITEMS.reduce((s, i) => s + i.weight, 0);
    let r = Math.random() * total;
    let item = ITEMS[0];
    for (const i of ITEMS) { r -= i.weight; if (r <= 0) { item = i; break; } }
    this.supplies.push(new SupplyHeli(this, x, z, item));
    this.ui.toast('📦 SUPPLY-HELI IM ANFLUG', 'good');
    this.audio.heli();
  }

  updateSupplies(dt) {
    for (const s of this.supplies) s.update(dt, this.time);
    this.supplies = this.supplies.filter((s) => s.alive);
    for (const c of this.crates) {
      c.update(dt, this.time);
      if (c.collected) continue;
      const p = this.getPlayerPos();
      if (Math.hypot(c.x - p.x, c.z - p.z) < 4.2) {
        c.collect();
        this.grantItem(c.item);
      }
    }
    this.crates = this.crates.filter((c) => !c.collected);
  }

  /* =========================================================
     Update loop pieces
     ========================================================= */
  tick() {
    const now = performance.now();
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (!isFinite(dt) || dt <= 0) dt = 0.016;
    dt = Math.min(dt, 0.05);

    if (this.state === 'playing') {
      this.time += dt;
      this.updateGame(dt);
    } else if (this.state === 'menu' || this.state === 'garage') {
      this.time += dt;
      this.updateAmbient(dt);
    } else if (this.state === 'over') {
      this.time += dt * 0.6;
      this.updateAmbient(dt * 0.6);
    }

    const frozen = this.state === 'paused' || this.state === 'map';
    if (!frozen) this.fx.update(dt);
    this.updateCamera(dt);
    this.ui.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateAmbient(dt) {
    if (this.world) this.world.update(dt, this.time);
    if (this.showcaseGroup && this.showcaseGroup.visible) {
      this.showcaseGroup.rotation.y += dt * 0.45;
    }
    for (const m of this.pickups) if (!m.collected) m.update(dt, this.time);
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 1300) c.group.position.x = -1300;
    }
    for (const car of this.cars) {
      if (car.alive && car.parked) car.update(dt, { steer: 0, throttle: 0, handbrake: true }, this.time);
    }
    if (this.audio) this.audio.setEngine(0, 0, false);
    this.audio.setSiren(false, 999);
  }

  updateGame(dt) {
    const input = this.input.getState();
    this.playerFireCd = Math.max(0, this.playerFireCd - dt);
    this.playerInvuln = Math.max(0, this.playerInvuln - dt);

    // player
    if (this.playerCar) {
      const car = this.playerCar;
      // positive heading turns counter-clockwise on screen, so the right key
      // must lower it; the AI keeps the unmodified world-angle input
      const steer = -input.steer;
      let inp;
      if (car.kind === 'heli') {
        inp = { steer, throttle: 1, ascend: input.up, descend: input.down };
      } else if (car.kind === 'plane') {
        inp = { steer, throttle: 1, ascend: input.up, descend: input.down };
      } else {
        const braking = input.down || (input.left && input.right);
        inp = { steer, throttle: braking ? -1 : 1, handbrake: input.space && !input.down };
      }
      car.update(dt, inp, this.time);
      this.playerPos = { x: car.x, z: car.z };
      if (car.alive) {
        const ratio = clamp(car.speed / Math.max(1, car.stats.speed), 0, 1);
        this.audio.setEngine(ratio, car.kind === 'heli' || car.kind === 'plane' ? 1 : 0.7, true);
        this.distance += car.speed * dt;
      }
    } else if (this.playerChar) {
      this.playerChar.update(dt, { left: input.left, right: input.right, forward: input.up, back: input.down });
      this.playerPos = { x: this.playerChar.x, z: this.playerChar.z };
      this.footHealth = this.playerChar.health;
      this.audio.setEngine(0, 0, false);
      this.distance += this.playerChar.speed * dt;
    }

    // ai
    if (this.police) this.police.update(dt);
    if (this.traffic) this.traffic.update(dt);
    for (const car of this.cars) {
      if (!car.alive || car === this.playerCar) continue;
      car.update(dt, car.aiInput || { steer: 0, throttle: 0, handbrake: true }, this.time);
    }
    this.collideCars();
    this.handleFootCollisions();
    this.updatePickups(dt);
    this.updateSupplies(dt);
    this.updateProgression(dt);
    this.updateMission(dt);
    this.checkBust(dt);
    this.checkNearCar();
    this.updateShield(dt);

    if (this.world) this.world.update(dt, this.time);
    for (const m of this.pickups) if (!m.collected) m.update(dt, this.time);

    if (this.playerCar && this.playerCar.jetpackTime > 0) {
      if (Math.random() < dt * 30) {
        this.fx.ember(this.playerCar.x - Math.sin(this.playerCar.heading) * 2, this.playerCar.y + 0.4, this.playerCar.z - Math.cos(this.playerCar.heading) * 2);
      }
    }

    // engines remain audible in other states? no.
    this.updateSunFor(this.getPlayerPos());
  }

  updateProgression(dt) {
    this.runTime += dt;
    this.heat = clamp(this.heat + (0.026 + this.heat * 0.0052) * dt, 0, 14);
    const ns = clamp(Math.floor(this.heat), 1, 10);
    if (ns > this.stars) {
      this.stars = ns;
      this.maxStars = Math.max(this.maxStars, ns);
      this.ui.toast(`★ FAHNDUNGSSTUFE ${ns} · ${TIER_LABELS[ns]}`, 'bad');
      this.audio.levelUp();
      this.shake(0.16);
      if (ns === 10 && this.alienWaves === 0) {
        this.ui.toast('👽 DIE ALIENS SIND HIER', 'bad');
        this.audio.alien();
      }
    }
    this.score += (10 + this.stars * 7) * dt;

    this.supplyTimer -= dt;
    if (this.supplyTimer <= 0) {
      this.supplyTimer = 36 + Math.random() * 14;
      this.spawnSupply();
    }
    this.moneyTimer -= dt;
    if (this.moneyTimer <= 0) {
      this.moneyTimer = 22;
      this.spawnMoneyNearPlayer();
    }
  }

  spawnMoneyNearPlayer() {
    const p = this.getPlayerPos();
    for (let k = 0; k < 2; k++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const a = Math.random() * Math.PI * 2;
        const d = 40 + Math.random() * 140;
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (this.world.isWater(x, z)) continue;
        this.pickups.push(new MoneyPickup(this, x, z, pick([25, 50, 75, 100])));
        break;
      }
    }
  }

  updatePickups(dt) {
    const p = this.getPlayerPos();
    for (const m of this.pickups) {
      if (m.collected) continue;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < 3.4) {
        m.collect();
        this.runMoney += m.amount;
        this.stats.cashPickups++;
        this.score += 8;
        this.audio.coin();
        this.fx.debris(m.x, 1.1, m.z, [0x2f9e44, 0x8bd99c, 0xffffff], 5, 4);
        this.fx.smoke(m.x, 1.4, m.z, 0.5, 0xd6ffe0, 0.35, 0.5);
      }
    }
  }

  collideCars() {
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const minD = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > minD * minD || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        const overlap = minD - d;
        const total = a.mass + b.mass;
        a.x -= nx * overlap * (b.mass / total);
        a.z -= nz * overlap * (b.mass / total);
        b.x += nx * overlap * (a.mass / total);
        b.z += nz * overlap * (a.mass / total);
        const rvn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rvn < 0) {
          const imp = -rvn;
          const jimp = (1.35 * imp) / (1 / a.mass + 1 / b.mass);
          a.vx -= (jimp / a.mass) * nx; a.vz -= (jimp / a.mass) * nz;
          b.vx += (jimp / b.mass) * nx; b.vz += (jimp / b.mass) * nz;
          if (imp > 3.2 && a.hitCooldown <= 0 && b.hitCooldown <= 0) {
            a.hitCooldown = 0.28;
            b.hitCooldown = 0.28;
            const dmgA = Math.min(38, imp * 1.15 * (b.mass / Math.max(1, a.mass)));
            const dmgB = Math.min(38, imp * 1.15 * (a.mass / Math.max(1, b.mass)));
            if (a.isPlayer || b.isPlayer) {
              this.audio.crash(Math.min(1, imp / 30));
              this.shake(Math.min(0.4, imp * 0.012));
              this.fx.sparks((a.x + b.x) / 2, 1, (a.z + b.z) / 2, 8);
            }
            if (dmgA > 2) a.damage(dmgA, 'car');
            if (dmgB > 2) b.damage(dmgB, 'car');
          }
        }
      }
    }
  }

  handleFootCollisions() {
    const car = this.playerCar;
    if (car && car.speed > 7 && this.police) {
      for (const cop of this.police.cops) {
        if (!cop.alive) continue;
        if (Math.hypot(cop.x - car.x, cop.z - car.z) < 2.3 && car.y < 3) {
          cop.alive = false;
          cop.dispose();
          this.fx.debris(cop.x, 1, cop.z, [0x1d3f8f, 0xe0a878, 0x0b1020], 8, 6);
          this.score += 140;
          this.runMoney += 15;
          this.audio.crash(0.4);
        }
      }
    }
    if (this.playerChar) {
      const p = this.playerChar;
      for (const c of this.cars) {
        if (!c.alive || c === this.playerCar) continue;
        if (c.speed > 7 && Math.hypot(c.x - p.x, c.z - p.z) < c.radius + 0.7 && c.y < 2.5) {
          p.damage(28);
          const dx = p.x - c.x, dz = p.z - c.z;
          const d = Math.hypot(dx, dz) || 1;
          p.x += (dx / d) * 1.6;
          p.z += (dz / d) * 1.6;
          this.fx.sparks(p.x, 1, p.z, 5);
          this.audio.crash(0.6);
        }
      }
    }
  }

  checkBust(dt) {
    let pressure = 0;
    const p = this.getPlayerPos();
    if (this.playerChar && this.police) {
      pressure = this.police.copPressure;
    } else if (this.playerCar && this.police) {
      if (this.playerCar.speed < 4) {
        let near = 0;
        for (const c of this.police.cars) {
          if (!c.alive || c.driver === 'player') continue;
          if (Math.hypot(c.x - p.x, c.z - p.z) < 12) near++;
        }
        if (near >= 2) pressure = 1;
      }
    }
    if (pressure > 0) this.bustProgress += dt * (0.75 + pressure * 0.35);
    else this.bustProgress = Math.max(0, this.bustProgress - dt * 1.4);
    if (this.bustProgress >= this.bustLimit) {
      this.gameOver('busted');
    }
  }

  checkNearCar() {
    this.nearCar = null;
    if (this.playerCar || !this.playerChar) return;
    const p = this.playerChar;
    let best = null, bd = 49;
    for (const c of this.cars) {
      if (!c.alive || c === this.playerCar) continue;
      if (c.y > 6) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = c; }
    }
    this.nearCar = best;
  }

  updateShield(dt) {
    if (!this.shieldMesh) return;
    if (this.playerInvuln > 0) {
      this.shieldMesh.visible = true;
      const p = this.getPlayerPos();
      this.shieldMesh.position.set(p.x, this.playerCar ? this.playerCar.y + 1.2 : 1.1, p.z);
      this.shieldMesh.scale.setScalar(1 + Math.sin(this.time * 8) * 0.06);
      this.shieldMesh.material.opacity = 0.18 + Math.sin(this.time * 12) * 0.05;
    } else {
      this.shieldMesh.visible = false;
    }
  }

  /* =========================================================
     Camera, sky, clouds
     ========================================================= */
  updateCamera(dt) {
    if (!this.world) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    let targetPos, look;

    if (this.state === 'garage') {
      this.garageAngle += dt * 0.28;
      const center = this.showcaseGroup ? this.showcaseGroup.position : (this.world.spawn || { x: 0, z: 0 });
      const r = 12.5, h = 5.6;
      targetPos = new THREE.Vector3(
        center.x + Math.cos(this.garageAngle) * r,
        h,
        center.z + Math.sin(this.garageAngle) * r
      );
      look = new THREE.Vector3(center.x, 1.2, center.z);
      this.camera.position.lerp(targetPos, 1 - Math.exp(-dt * 4));
      this.camLookSmoothed.lerp(look, 1 - Math.exp(-dt * 4));
      this.camera.lookAt(this.camLookSmoothed);
      this.updateSunFor(center);
      return;
    }

    if (this.state === 'menu') {
      this.menuAngle += dt * 0.055;
      const sp = this.world.spawn;
      const r = 48, h = 40;
      targetPos = new THREE.Vector3(sp.x + Math.cos(this.menuAngle) * r, h, sp.z + Math.sin(this.menuAngle) * r);
      look = new THREE.Vector3(sp.x, 4, sp.z + 14);
      if (!this.cameraSnapped) {
        this.camera.position.copy(targetPos);
        this.camLookSmoothed.copy(look);
        this.cameraSnapped = true;
      } else {
        this.camera.position.lerp(targetPos, 1 - Math.exp(-dt * 1.2));
        this.camLookSmoothed.lerp(look, 1 - Math.exp(-dt * 1.2));
      }
      this.camera.lookAt(this.camLookSmoothed);
      this.ui.showHUD(false);
      this.updateSunFor(sp);
      return;
    }

    const p = this.getPlayerPos();
    const car = this.playerCar;
    const speed = car ? car.speed : (this.playerChar ? this.playerChar.speed : 0);
    const baseH = car ? 42 : 28;
    const baseB = car ? 28 : 19;
    const h = baseH + Math.min(26, speed * 0.36);
    const back = baseB + Math.min(20, speed * 0.28);
    targetPos = this.tmpV.set(p.x, h + (car ? car.y * 0.55 : 0), p.z + back);
    look = this.camLook.set(p.x, 1.2 + (car ? car.y * 0.5 : 0), p.z - 4);
    const k = this.cameraSnapped ? 1 - Math.exp(-dt * 3.4) : 1;
    this.camera.position.lerp(targetPos, k);
    this.camLookSmoothed.lerp(look, k);
    if (!this.cameraSnapped) this.cameraSnapped = true;
    this.camera.lookAt(this.camLookSmoothed);

    if (this.shakeAmt > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt * 5;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt * 4;
      this.camera.position.z += (Math.random() - 0.5) * this.shakeAmt * 5;
      this.camLookSmoothed.x += (Math.random() - 0.5) * this.shakeAmt * 2;
      this.camLookSmoothed.z += (Math.random() - 0.5) * this.shakeAmt * 2;
      this.camera.lookAt(this.camLookSmoothed);
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.6);
    }
    this.updateSunFor(p);

    // alien atmosphere
    const alienTarget = this.stars >= 10 && (this.state === 'playing' || this.state === 'over') ? 1 : 0;
    this.alienLook = lerp(this.alienLook, alienTarget, Math.min(1, dt * 0.7));
    this.scene.fog.color.copy(this.fogNormal).lerp(this.fogAlien, this.alienLook);
    this.scene.background.copy(this.bgNormal).lerp(this.bgAlien, this.alienLook);
    this.scene.fog.near = lerp(210, 140, this.alienLook);
    this.scene.fog.far = lerp(640, 480, this.alienLook);
    this.sun.intensity = lerp(1.45, 0.95, this.alienLook);
  }

  updateSunFor(p) {
    this.sun.position.set(p.x + 75, 120, p.z + 45);
    this.sun.target.position.set(p.x, 0, p.z);
    this.sun.target.updateMatrixWorld();
  }

  makeClouds() {
    this.clouds = [];
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      const n = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(8 + Math.random() * 12, 3 + Math.random() * 2, 6 + Math.random() * 8), mat);
        b.position.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 8);
        group.add(b);
      }
      group.position.set((Math.random() - 0.5) * 2400, 80 + Math.random() * 55, (Math.random() - 0.5) * 2400);
      this.scene.add(group);
      this.clouds.push({ group, speed: 1.2 + Math.random() * 2.2 });
    }
  }

  makeShield() {
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x65e0ff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
    );
    this.shieldMesh.visible = false;
    this.scene.add(this.shieldMesh);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.6 : 2));
  }
}

function frameDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

window.addEventListener('error', (e) => {
  console.error('Runtime error:', e.message);
});

new Game();
