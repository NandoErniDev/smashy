/* =========================================================
   HUD, menus, garage, maps
   ========================================================= */
import {
  VEHICLES, VEHICLE_ORDER, getVehicleDef, tunedStats, upgradesFor, UPGRADE_MAX,
  upgradePrice, formatMoney, PAINT_COLORS, TIER_LABELS,
} from './config.js';

const $ = (id) => document.getElementById(id);

const ZONE_COLORS = {
  city: '#9aa08e', suburb: '#7cc16a', park: '#6cb85c', desert: '#e2c98d',
  beach: '#e7cf92', water: '#2f9fd6', airport: '#8d9a7c', base: '#8f9474', track: '#78b05c',
};

export class UI {
  constructor(game) {
    this.game = game;
    this.last = {};
    this.lastStars = 0;
    this.selectedVehicle = game.save.selected;
    this.miniCtx = $('minimap').getContext('2d');
    this.bigCtx = $('bigMap').getContext('2d');
    this.miniTimer = 0;
    this.stars = [];
    this.buildStars();
    this.buildGarageList();
    this.bind();
    this.refreshMenus();
    this.setMuted(game.save.muted);
    this.mapOpen = false;
  }

  /* ---------------- static UI ---------------- */
  buildStars() {
    const wrap = $('wantedStars');
    wrap.innerHTML = '';
    this.stars = [];
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('i');
      s.className = 'star';
      wrap.appendChild(s);
      this.stars.push(s);
    }
  }

  bind() {
    const g = this.game;
    $('btnPlay').addEventListener('click', () => { g.audio.init(); g.audio.uiBig(); g.startRun(); });
    $('btnGarage').addEventListener('click', () => { g.audio.init(); g.audio.ui(); g.openGarage('menu'); });
    $('btnMuteMenu').addEventListener('click', () => g.toggleMute());
    $('btnGarageBack').addEventListener('click', () => { g.audio.ui(); g.closeGarage(); });
    $('btnSelect').addEventListener('click', () => g.garagePrimaryAction(this.selectedVehicle));
    document.querySelectorAll('[data-upgrade]').forEach((b) => {
      b.addEventListener('click', () => g.buyUpgrade(this.selectedVehicle, b.dataset.upgrade));
    });
    $('btnResume').addEventListener('click', () => g.resume());
    $('btnPauseMap').addEventListener('click', () => g.openMap());
    $('btnPauseMute').addEventListener('click', () => g.toggleMute());
    $('btnRestart').addEventListener('click', () => g.restart());
    $('btnQuit').addEventListener('click', () => g.quitToMenu());
    $('btnRetry').addEventListener('click', () => g.restart());
    $('btnOverGarage').addEventListener('click', () => g.openGarage(g.garageFrom || 'over'));
    $('btnOverMenu').addEventListener('click', () => g.quitToMenu());
    $('btnMap').addEventListener('click', () => g.toggleMap());
    $('btnMapClose').addEventListener('click', () => g.closeMap());
    $('btnPause').addEventListener('click', () => g.pause());
    $('btnExit').addEventListener('click', () => g.toggleVehicle());
    $('btnItem').addEventListener('click', () => g.useItem());
    $('titem').addEventListener('click', () => g.useItem());
    $('bigMap').addEventListener('click', () => g.closeMap());
    document.querySelectorAll('.hud-btn, .pill-btn, .big-btn, .icon-btn').forEach((b) => {
      b.addEventListener('pointerenter', () => { if (window.matchMedia('(hover:hover)').matches) g.audio.ui(); });
    });
  }

  /* ---------------- menu ---------------- */
  refreshMenus() {
    const s = this.game.save;
    $('menuMoney').textContent = '$' + formatMoney(s.money);
    $('menuBest').textContent = formatMoney(s.best);
    $('menuRuns').textContent = s.runs;
    $('garageMoney').textContent = formatMoney(s.money);
    $('hudBest').textContent = formatMoney(s.best);
    $('btnPauseMute').textContent = s.muted ? 'SOUND: AUS' : 'SOUND: AN';
    $('pauseScore').textContent = formatMoney(this.game.score || 0);
    $('pauseMoney').textContent = '$' + formatMoney(this.game.runMoney || 0);
    $('pauseStars').textContent = '★ ' + Math.min(10, this.game.stars || 0);
    this.setMuted(s.muted);
  }

  setMuted(muted) {
    $('btnMuteMenu').classList.toggle('muted', muted);
    $('btnMuteMenu').querySelector('.sound-ico').textContent = muted ? '✕' : '♪';
    const pm = $('btnPauseMute');
    if (pm) pm.textContent = muted ? 'SOUND: AUS' : 'SOUND: AN';
  }

  showScreen(id) {
    for (const s of ['menu', 'garage', 'pause', 'over', 'mapScreen']) {
      const el = $(s);
      if (el) el.classList.toggle('hidden', s !== id);
    }
    if (id === 'hud') $('hud').classList.remove('hidden');
  }

  showHUD(show) {
    $('hud').classList.toggle('hidden', !show);
  }

  showMenu() {
    this.showHUD(false);
    this.showScreen('menu');
    this.refreshMenus();
  }

  showLoading(text = 'Lade…') {
    $('loading').classList.remove('done', 'hidden');
    $('loadFill').style.width = '35%';
    $('loadText').textContent = text;
  }
  setLoad(p, text) {
    $('loadFill').style.width = Math.round(p * 100) + '%';
    if (text) $('loadText').textContent = text;
  }
  hideLoading() {
    $('loading').classList.add('done');
    setTimeout(() => $('loading').classList.add('hidden'), 500);
  }

  /* ---------------- HUD ---------------- */
  update(dt) {
    const g = this.game;
    if (g.state !== 'playing' && g.state !== 'paused' && g.state !== 'over') return;
    const score = Math.floor(g.score);
    if (this.last.score !== score) { $('hudScore').textContent = formatMoney(score); this.last.score = score; }
    const money = Math.floor(g.runMoney);
    if (this.last.money !== money) { $('hudMoney').textContent = formatMoney(money); this.last.money = money; }
    const spd = Math.round((g.playerCar ? g.playerCar.speed : (g.playerChar?.speed || 0)) * 3.6);
    if (this.last.speed !== spd) { $('hudSpeed').textContent = spd; this.last.speed = spd; }

    const veh = g.playerCar;
    const vh = veh ? Math.max(0, veh.health / veh.maxHealth) : 0;
    const ph = g.playerChar ? Math.max(0, g.playerChar.health / g.playerChar.maxHealth) : Math.max(0, g.playerHealth / 100);
    if (this.last.vh !== vh) {
      const bar = $('barVehicle');
      bar.style.width = Math.round(vh * 100) + '%';
      bar.classList.toggle('low', vh < 0.35);
      this.last.vh = vh;
    }
    if (this.last.ph !== ph) {
      const bar = $('barPlayer');
      bar.style.width = Math.round(ph * 100) + '%';
      bar.classList.toggle('low', ph < 0.35);
      this.last.ph = ph;
    }

    this.setWanted(g.stars);

    // mission
    const m = g.mission;
    if (m && this.last.mission !== m.id + m.goal + m.reward) {
      $('missionText').textContent = m.text;
      $('missionReward').textContent = '+$' + formatMoney(m.reward);
      this.last.mission = m.id + m.goal + m.reward;
      this.last.progress = -1;
    }
    if (m) {
      const p = Math.min(1, m.progress / m.goal);
      const prog = Math.floor(m.progress);
      if (this.last.progress !== prog) {
        $('missionFill').style.width = Math.round(p * 100) + '%';
        $('missionProg').textContent = m.type === 'reach'
          ? 'ZIEL ERREICHEN'
          : `${Math.min(prog, m.goal)} / ${m.goal}`;
        this.last.progress = prog;
      }
    }

    // item
    const inv = g.inventory;
    const invEl = $('inventory');
    invEl.classList.toggle('hidden', !inv);
    if (inv) {
      $('invIcon').textContent = inv.icon;
      $('invName').textContent = inv.name;
      $('btnItem').classList.remove('hidden');
    } else {
      $('btnItem').classList.add('hidden');
    }

    // exit button label
    const mode = g.playerCar ? 'AUSSTEIGEN' : (g.nearCar ? 'EINSTEIGEN' : 'ZU FUSS');
    if (this.last.mode !== mode) {
      $('btnExit').innerHTML = `${mode} <kbd>E</kbd>`;
      this.last.mode = mode;
    }

    // bust warning
    const bust = g.bustProgress / g.bustLimit;
    const showBust = bust > 0.18 && g.state === 'playing';
    $('bustWarning').classList.toggle('hidden', !showBust);
    if (showBust) {
      const remain = Math.max(0, g.bustLimit - g.bustProgress).toFixed(1);
      $('bustWarning').innerHTML = `BUSTED IN <b>${remain}</b>s`;
    }

    // zone
    if (g.world && g.playerPos) {
      this.miniTimer -= dt;
      if (this.miniTimer <= 0) {
        this.miniTimer = 0.1;
        const zone = g.world.zoneAt(g.playerPos.x, g.playerPos.z);
        if (zone && this.last.zone !== zone.name) {
          $('minimapZone').textContent = (zone.name || 'CITY').toUpperCase();
          this.last.zone = zone.name;
        }
        this.drawMinimap();
      }
    }
  }

  setWanted(stars) {
    if (this.lastWanted === stars) return;
    this.lastWanted = stars;
    this.stars.forEach((el, i) => {
      const on = i < stars;
      el.classList.toggle('on', on);
      if (on && i >= this.lastStars) {
        el.classList.add('new');
        setTimeout(() => el.classList.remove('new'), 400);
      }
    });
    if (stars > this.lastStars) {
      const burst = $('starBurst');
      burst.classList.remove('show');
      void burst.offsetWidth;
      burst.classList.add('show');
    }
    this.lastStars = stars;
    const label = TIER_LABELS[Math.min(TIER_LABELS.length - 1, stars)] || TIER_LABELS[0];
    $('wantedSub').textContent = label;
  }

  flashDamage() {
    const el = $('damageFlash');
    el.classList.add('on');
    clearTimeout(this._dmgT);
    this._dmgT = setTimeout(() => el.classList.remove('on'), 90);
  }

  toast(msg, type = '') {
    const wrap = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3200);
    while (wrap.children.length > 4) wrap.firstChild.remove();
  }

  showItemBanner(text) {
    const el = $('itemBanner');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._itemT);
    this._itemT = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  /* ---------------- garage ---------------- */
  buildGarageList() {
    const list = $('carList');
    list.innerHTML = '';
    for (const id of VEHICLE_ORDER) {
      const def = VEHICLES[id];
      const card = document.createElement('button');
      card.className = 'car-card';
      card.dataset.id = id;
      card.innerHTML = `
        <span class="car-swatch" style="background:${'#' + (this.game.save.paints[id] ?? def.color).toString(16).padStart(6, '0')}"></span>
        <span class="car-name">${def.name}</span>
        <span class="car-type">${def.type}</span>
        <span class="car-tag"></span>
        <span class="car-price"></span>`;
      card.addEventListener('click', () => {
        this.selectedVehicle = id;
        this.game.audio.init();
        this.game.audio.ui();
        this.renderGarage();
        this.game.showShowcase(id);
      });
      list.appendChild(card);
    }
  }

  openGarage() {
    this.showHUD(false);
    this.showScreen('garage');
    this.selectedVehicle = this.game.save.selected;
    this.renderGarage();
    $('garageMoney').textContent = formatMoney(this.game.save.money);
  }

  renderGarage() {
    const save = this.game.save;
    const def = VEHICLES[this.selectedVehicle] || VEHICLES.sedan;
    for (const card of document.querySelectorAll('.car-card')) {
      const id = card.dataset.id;
      const d = VEHICLES[id];
      const owned = save.unlocked.includes(id);
      const equipped = save.selected === id;
      const paint = '#' + (save.paints[id] ?? d.color).toString(16).padStart(6, '0');
      card.classList.toggle('active', id === this.selectedVehicle);
      card.classList.toggle('owned', owned);
      card.querySelector('.car-swatch').style.background = paint;
      const tag = card.querySelector('.car-tag');
      tag.textContent = equipped ? 'AKTIV' : owned ? 'GEKAUFT' : '';
      tag.className = 'car-tag ' + (equipped ? 'equipped' : owned ? 'owned' : '');
      const price = card.querySelector('.car-price');
      price.textContent = owned ? '' : '$' + formatMoney(d.price);
    }

    const stats = tunedStats(save, this.selectedVehicle);
    $('detailType').textContent = def.type;
    $('detailName').textContent = def.name;
    $('detailDesc').textContent = def.desc;
    $('statSpeed').style.width = Math.min(100, (stats.speed / 75) * 100) + '%';
    $('statAccel').style.width = Math.min(100, (stats.accel / 42) * 100) + '%';
    $('statHandling').style.width = Math.min(100, (stats.handling / 2.5) * 100) + '%';
    $('statHealth').style.width = Math.min(100, (stats.health / 550) * 100) + '%';

    const up = upgradesFor(save, this.selectedVehicle);
    this.renderPips('upgEngine', up.engine, 'engine');
    this.renderPips('upgHandling', up.handling, 'handling');
    this.renderPips('upgArmor', up.armor, 'armor');

    const sw = $('colorSwatches');
    sw.innerHTML = '';
    for (const c of PAINT_COLORS) {
      const b = document.createElement('button');
      b.className = 'swatch' + ((save.paints[this.selectedVehicle] ?? def.color) === c ? ' active' : '');
      b.style.background = '#' + c.toString(16).padStart(6, '0');
      b.addEventListener('click', () => this.game.setPaint(this.selectedVehicle, c));
      sw.appendChild(b);
    }

    const owned = save.unlocked.includes(this.selectedVehicle);
    const equipped = save.selected === this.selectedVehicle;
    const priceEl = $('detailPrice');
    const btn = $('btnSelect');
    if (!owned) {
      priceEl.textContent = '$' + formatMoney(def.price);
      priceEl.className = 'price-tag' + (save.money < def.price ? ' insufficient' : '');
      btn.innerHTML = `<span class="bb-main">KAUFEN</span>`;
      btn.disabled = false;
      btn.classList.remove('owned');
    } else if (equipped) {
      priceEl.textContent = 'AKTIVES FAHRZEUG';
      priceEl.className = 'price-tag';
      btn.innerHTML = `<span class="bb-main">AUSGEWÄHLT</span>`;
      btn.disabled = true;
      btn.classList.add('owned');
    } else {
      priceEl.textContent = 'BEREITS GEKAUFT';
      priceEl.className = 'price-tag';
      btn.innerHTML = `<span class="bb-main">AUSWÄHLEN</span>`;
      btn.disabled = false;
      btn.classList.add('owned');
    }
    $('garageMoney').textContent = formatMoney(save.money);
  }

  renderPips(id, value, type) {
    const el = $(id);
    el.innerHTML = '';
    for (let i = 0; i < UPGRADE_MAX; i++) {
      const pip = document.createElement('i');
      pip.className = 'pip' + (i < value ? ' on' : '');
      el.appendChild(pip);
    }
    const btn = document.querySelector(`[data-upgrade="${type}"]`);
    if (btn) {
      const maxed = value >= UPGRADE_MAX;
      btn.textContent = maxed ? '✓' : '+';
      btn.disabled = maxed;
      btn.title = maxed ? 'Maximal' : `Upgrade: $${formatMoney(upgradePrice(value))}`;
      btn.style.opacity = maxed ? 0.5 : 1;
    }
  }

  /* ---------------- screens ---------------- */
  showPause() {
    $('pauseScore').textContent = formatMoney(Math.floor(this.game.score));
    $('pauseMoney').textContent = '$' + formatMoney(Math.floor(this.game.runMoney));
    $('pauseStars').textContent = '★ ' + this.game.stars;
    this.showScreen('pause');
    this.showHUD(false);
  }

  hidePause() {
    $('pause').classList.add('hidden');
    this.showHUD(true);
  }

  showGameOver({ type, score, best, isBest, cash, stars, dist, smashes }) {
    this.showHUD(false);
    this.showScreen('over');
    $('overKicker').textContent = type === 'busted' ? 'FESTGENOMMEN' : 'RUN BEENDET';
    $('overTitle').textContent = type === 'busted' ? 'BUSTED' : 'WASTED';
    $('overCopy').textContent = type === 'busted'
      ? 'Die Polizei hat dich eingekesselt. Nächstes Mal früher aussteigen oder Gas geben.'
      : 'Dein Fahrzeug ist explodiert. Die Jagd war zu viel.';
    $('overScore').textContent = formatMoney(score);
    $('overBest').classList.toggle('show', isBest);
    $('overCash').textContent = '+$' + formatMoney(cash);
    $('overStars').textContent = stars;
    $('overDist').textContent = (dist / 1000).toFixed(1) + ' km';
    $('overSmashes').textContent = smashes;
    $('btnOverGarage').onclick = () => this.game.openGarage('over');
  }

  showMap() {
    this.showScreen('mapScreen');
    this.showHUD(false);
    this.drawBigMap();
  }
  hideMap() {
    $('mapScreen').classList.add('hidden');
  }

  /* ---------------- minimap ---------------- */
  buildMinimap(world) {
    this.world = world;
    const size = 1100;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const worldSize = world.grid * world.cell;
    const s = size / worldSize;
    const X = (x) => (x + worldSize / 2) * s;
    const Z = (z) => (z + worldSize / 2) * s;
    ctx.fillStyle = '#17251f';
    ctx.fillRect(0, 0, size, size);
    for (let j = 0; j < world.grid; j++) {
      for (let i = 0; i < world.grid; i++) {
        const t = world.cellType[j][i];
        ctx.fillStyle = ZONE_COLORS[t] || '#7cc16a';
        const cx = world.cellCenter(i, j);
        ctx.fillRect(X(cx.x - world.cell / 2), Z(cx.z - world.cell / 2), world.cell * s + 0.6, world.cell * s + 0.6);
      }
    }
    // roads
    ctx.strokeStyle = '#3b4047';
    ctx.lineWidth = world.roadHalf * 2 * s;
    ctx.lineCap = 'butt';
    for (const seg of world.roadSegments) {
      if (seg.h) {
        ctx.beginPath();
        ctx.moveTo(X(seg.x - world.cell / 2), Z(seg.z));
        ctx.lineTo(X(seg.x + world.cell / 2), Z(seg.z));
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(X(seg.x), Z(seg.z - world.cell / 2));
        ctx.lineTo(X(seg.x), Z(seg.z + world.cell / 2));
        ctx.stroke();
      }
    }
    // landmarks
    for (const l of world.landmarks) {
      ctx.fillStyle = 'rgba(255,198,26,.16)';
      ctx.strokeStyle = 'rgba(255,198,26,.65)';
      ctx.lineWidth = 2;
      ctx.fillRect(X(l.x - l.w / 2), Z(l.z - l.h / 2), l.w * s, l.h * s);
      ctx.strokeRect(X(l.x - l.w / 2), Z(l.z - l.h / 2), l.w * s, l.h * s);
    }
    // ramps
    ctx.fillStyle = '#ff8a00';
    for (const r of world.ramps) {
      ctx.beginPath();
      ctx.arc(X(r.x), Z(r.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    this.baseMap = c;
    this.baseMapSize = size;
    this.mapGeo = { worldSize, s };
  }

  drawMiniArrow(ctx, px, py, heading, size, color = '#ffc61a') {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI - heading);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.72, size * 0.8);
    ctx.lineTo(0, size * 0.38);
    ctx.lineTo(-size * 0.72, size * 0.8);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#0b1020';
    ctx.stroke();
    ctx.restore();
  }

  drawMinimap() {
    const g = this.game;
    if (!this.world || !this.baseMap || !g.playerPos) return;
    const ctx = this.miniCtx;
    const size = 320;
    const p = g.playerPos;
    const viewWorld = 560;
    const { worldSize } = this.mapGeo;
    const scaleBase = this.baseMapSize / worldSize;
    const sw = viewWorld * scaleBase;
    const sx = (p.x + worldSize / 2) * scaleBase - sw / 2;
    const sy = (p.z + worldSize / 2) * scaleBase - sw / 2;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#17251f';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.baseMap, sx, sy, sw, sw, 0, 0, size, size);
    const toMini = (x, z) => ({
      x: ((x - p.x) / viewWorld + 0.5) * size,
      y: ((z - p.z) / viewWorld + 0.5) * size,
    });
    // pickups
    for (const m of g.pickups) {
      if (m.collected) continue;
      const q = toMini(m.x, m.z);
      if (q.x < -4 || q.y < -4 || q.x > size + 4 || q.y > size + 4) continue;
      ctx.fillStyle = '#30d158';
      ctx.fillRect(q.x - 2, q.y - 2, 4, 4);
    }
    // police
    const police = g.police;
    if (police) {
      ctx.fillStyle = '#ff3b30';
      const all = [...police.cars];
      for (const c of all) {
        if (!c.alive) continue;
        const q = toMini(c.x, c.z);
        if (q.x < 0 || q.y < 0 || q.x > size || q.y > size) continue;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const h of police.helis) {
        if (!h.alive) continue;
        const q = toMini(h.x, h.z);
        if (q.x < 0 || q.y < 0 || q.x > size || q.y > size) continue;
        ctx.fillStyle = '#ff8a00';
        ctx.beginPath(); ctx.arc(q.x, q.y, 4.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff3b30';
      }
      ctx.fillStyle = '#ff3b30';
    }
    // landmarks near
    for (const l of this.world.specialLocations || []) {
      const q = toMini(l.x, l.z);
      if (q.x < 10 || q.y < 10 || q.x > size - 10 || q.y > size - 10) continue;
      ctx.fillStyle = 'rgba(255,198,26,.9)';
      ctx.beginPath();
      ctx.moveTo(q.x, q.y - 6); ctx.lineTo(q.x + 6, q.y); ctx.lineTo(q.x, q.y + 6); ctx.lineTo(q.x - 6, q.y);
      ctx.closePath(); ctx.fill();
    }
    this.drawMiniArrow(ctx, size / 2, size / 2, g.playerCar ? g.playerCar.heading : (g.playerChar?.heading || 0), 9);
  }

  drawBigMap() {
    const g = this.game;
    if (!this.baseMap) return;
    const ctx = this.bigCtx;
    const S = 1200;
    this.bigCtx.canvas.width = S;
    this.bigCtx.canvas.height = S;
    ctx.clearRect(0, 0, S, S);
    ctx.drawImage(this.baseMap, 0, 0, this.baseMapSize, this.baseMapSize, 0, 0, S, S);
    const { worldSize } = this.mapGeo;
    const to = (x, z) => ({ x: (x + worldSize / 2) / worldSize * S, y: (z + worldSize / 2) / worldSize * S });
    // pickups
    ctx.fillStyle = '#30d158';
    for (const m of g.pickups) {
      if (m.collected) continue;
      const q = to(m.x, m.z);
      ctx.fillRect(q.x - 2.5, q.y - 2.5, 5, 5);
    }
    // police
    if (g.police) {
      for (const c of g.police.cars) {
        if (!c.alive) continue;
        const q = to(c.x, c.z);
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      for (const h of g.police.helis) {
        if (!h.alive) continue;
        const q = to(h.x, h.z);
        ctx.fillStyle = '#ff8a00';
        ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2); ctx.fill();
      }
    }
    // landmark labels
    ctx.font = '700 20px Rubik, sans-serif';
    ctx.textAlign = 'center';
    for (const l of this.world.specialLocations || []) {
      const q = to(l.x, l.z);
      ctx.fillStyle = 'rgba(11,16,32,.75)';
      const w = ctx.measureText(l.name.toUpperCase()).width + 18;
      ctx.fillRect(q.x - w / 2, q.y - 30, w, 24);
      ctx.fillStyle = '#ffc61a';
      ctx.fillText(l.name.toUpperCase(), q.x, q.y - 12);
    }
    // player
    if (g.playerPos) {
      const q = to(g.playerPos.x, g.playerPos.z);
      this.drawMiniArrow(ctx, q.x, q.y, g.playerCar ? g.playerCar.heading : (g.playerChar?.heading || 0), 15);
    }
    ctx.font = '700 16px Rubik, sans-serif';
    ctx.fillStyle = 'rgba(255,248,230,.55)';
    ctx.textAlign = 'left';
    ctx.fillText('SMASH CITY · 2.1 km²', 22, S - 22);
  }

  setBust(show, seconds) {
    $('bustWarning').classList.toggle('hidden', !show);
    if (show) $('bustWarning').innerHTML = `BUSTED IN <b>${seconds}</b>s`;
  }

  hideHud() { this.showHUD(false); }
}
