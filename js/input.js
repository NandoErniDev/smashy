export class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.touch = { left: false, right: false, up: false, down: false, brake: false };
    window.addEventListener('keydown', (e) => this.onKeyDown(e), { passive: false });
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());
    const pad = document.getElementById('touchPad');
    if (pad && window.matchMedia('(pointer: coarse)').matches) pad.classList.remove('hidden');
    pad?.querySelectorAll('[data-steer]').forEach((btn) => {
      const dir = Number(btn.dataset.steer);
      const on = (e) => { e.preventDefault(); if (dir < 0) this.touch.left = true; else this.touch.right = true; try { btn.setPointerCapture(e.pointerId); } catch (err) {} };
      const off = () => { if (dir < 0) this.touch.left = false; else this.touch.right = false; };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    });
    const bindHold = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (e) => { e.preventDefault(); this.touch[key] = true; };
      const off = () => { this.touch[key] = false; };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };
    bindHold('tup', 'up');
    bindHold('tdown', 'down');
    bindHold('tbrake', 'brake');
  }
  onKeyDown(e) {
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    this.keys.add(k);
    if (e.repeat) return;
    const g = this.game;
    if (k === 'e') g.toggleVehicle();
    else if (k === 'q') g.useItem();
    else if (k === 'f') g.fire();
    else if (k === 'm') g.toggleMap();
    else if (k === 'escape') g.escapeAction();
    else if (k === 'p') g.pause();
  }
  onKeyUp(e) { this.keys.delete(e.key.toLowerCase()); }
  getState() {
    const k = this.keys;
    const left = k.has('a') || k.has('arrowleft') || this.touch.left;
    const right = k.has('d') || k.has('arrowright') || this.touch.right;
    const up = k.has('w') || k.has('arrowup') || this.touch.up;
    const down = k.has('s') || k.has('arrowdown') || this.touch.down || this.touch.brake;
    return { left, right, up, down, space: k.has(' ') || this.touch.brake, steer: (right ? 1 : 0) - (left ? 1 : 0) };
  }
}
