/* =========================================================
   Steering correction for the fixed top-down camera
   ---------------------------------------------------------
   The car heading is a world angle: a larger heading turns
   the car counter-clockwise on screen. The right key must
   therefore lower it. The camera looks north from behind
   the player, so every run starts facing north as well.
   This module runs after main.js and keeps the correction
   out of the AI, which already steers with the world angle.
   ========================================================= */

function applySteeringFix(game) {
  const inputProto = Object.getPrototypeOf(game.input);
  const gameProto = Object.getPrototypeOf(game);

  const baseGetState = inputProto.getState;
  inputProto.getState = function () {
    const state = baseGetState.call(this);
    // steer is only used by vehicles; walking uses left/right directly
    return { ...state, steer: -state.steer };
  };

  const baseStartRun = gameProto.startRun;
  gameProto.startRun = function (fresh = false) {
    const result = baseStartRun.call(this, fresh);
    if (this.playerCar) {
      this.playerCar.heading = Math.PI;
      this.cameraSnapped = false;
    }
    return result;
  };
}

(function waitForGame() {
  if (window.game) {
    applySteeringFix(window.game);
    return;
  }
  const timer = setInterval(() => {
    if (!window.game) return;
    clearInterval(timer);
    applySteeringFix(window.game);
  }, 30);
})();
