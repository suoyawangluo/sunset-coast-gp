// input.js — keyboard plus on-screen touch/mouse buttons for Sunset Coast GP.
// Arrow keys / WASD drive, Space is the handbrake, R restarts, M mutes,
// Enter confirms. The buttons exist so the game is playable with a mouse
// alone, and so a screenshot can show a complete control scheme.

export function makeInput() {
  const keys = new Set();
  const buttons = { up: false, down: false, left: false, right: false, drift: false };

  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
  };
  const up = (e) => keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => keys.clear());

  return {
    keys,
    buttons,
    /** Current driving input, keyboard or buttons, as car.js expects. */
    drive() {
      return {
        up: keys.has('ArrowUp') || keys.has('KeyW') || buttons.up,
        down: keys.has('ArrowDown') || keys.has('KeyS') || buttons.down,
        left: keys.has('ArrowLeft') || keys.has('KeyA') || buttons.left,
        right: keys.has('ArrowRight') || keys.has('KeyD') || buttons.right,
        drift: keys.has('Space') || keys.has('ShiftLeft') || buttons.drift,
      };
    },
    pressed(code) {
      if (keys.has(code)) { keys.delete(code); return true; }
      return false;
    },
    anyKey() {
      return keys.size > 0;
    },
  };
}

/** Hit regions of the on-screen buttons, drawn by render.js; shared so a
 *  click in the same spot the button is drawn actually presses it. */
export function buttonRects(w, h) {
  const y = h - 108;
  const s = 64;
  return {
    left: { x: 24, y, w: s, h: s },
    right: { x: 100, y, w: s, h: s },
    up: { x: w - 176, y, w: s, h: s },
    down: { x: w - 100, y, w: s, h: s },
    drift: { x: w - 252, y, w: s, h: s },
  };
}

export function hitButton(rects, x, y) {
  for (const [name, r] of Object.entries(rects)) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return name;
  }
  return null;
}
