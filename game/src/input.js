// Keyboard input for two players on one keyboard, plus the menu keys.
// P1: A/D move, W jump, S block, F jab, G kick, H heavy, R burst.
// P2: arrows move/jump/block, , jab, . kick, / heavy, Right Shift burst.
export const ACTION_LEFT = 'left';
export const ACTION_RIGHT = 'right';
export const ACTION_JUMP = 'jump';
export const ACTION_BLOCK = 'block';
export const ACTION_JAB = 'jab';
export const ACTION_KICK = 'kick';
export const ACTION_HEAVY = 'heavy';
export const ACTION_BURST = 'burst';
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MENU = 'menu';

const PLAYER_KEYS = [
  {
    left: 'KeyA', right: 'KeyD', jump: 'KeyW', block: 'KeyS',
    jab: 'KeyF', kick: 'KeyG', heavy: 'KeyH', burst: 'KeyR',
  },
  {
    left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', block: 'ArrowDown',
    jab: 'Comma', kick: 'Period', heavy: 'Slash', burst: 'ShiftRight',
  },
];

const GLOBAL_KEYS = {
  confirm: ['Enter', 'Space'],
  pause: ['KeyP'],
  menu: ['Escape'],
};

/** An input snapshot for one fighter: held directions plus fresh presses. */
export function emptyInput() {
  return {
    left: false, right: false, jump: false, block: false,
    jab: false, kick: false, heavy: false, burst: false,
  };
}

/**
 * Live keyboard reader. `held[i]` is the current held state per player,
 * `pressed[i]` holds keys tapped since the last frame (cleared by consume).
 */
export function createInput(target) {
  const held = [emptyInput(), emptyInput()];
  const pressed = [emptyInput(), emptyInput()];
  let confirmPressed = false;
  let pausePressed = false;
  let menuPressed = false;
  const down = new Set();

  function setAction(code, value, isPress) {
    for (let p = 0; p < 2; p += 1) {
      const map = PLAYER_KEYS[p];
      for (const action of Object.keys(map)) {
        if (map[action] === code) {
          held[p][action] = value;
          if (isPress) pressed[p][action] = true;
          return true;
        }
      }
    }
    return false;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const code = event.code;
    if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
    if (down.has(code)) return;
    down.add(code);
    if (setAction(code, true, true)) return;
    if (GLOBAL_KEYS.confirm.includes(code)) confirmPressed = true;
    else if (GLOBAL_KEYS.pause.includes(code)) pausePressed = true;
    else if (GLOBAL_KEYS.menu.includes(code)) menuPressed = true;
  }

  function onKeyUp(event) {
    down.delete(event.code);
    setAction(event.code, false, false);
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);

  return {
    /** Snapshot of held + freshly pressed keys for both players, then clear presses. */
    consume() {
      // Held OR freshly pressed per action: a held key must survive the
      // per-frame clearing of the pressed set (a plain spread of the
      // pressed object would overwrite every held `true` with `false`).
      const merge = (heldState, pressedState) => {
        const out = {};
        for (const action of Object.keys(heldState)) {
          out[action] = heldState[action] || pressedState[action];
        }
        return out;
      };
      const snap = [merge(held[0], pressed[0]), merge(held[1], pressed[1])];
      pressed[0] = emptyInput();
      pressed[1] = emptyInput();
      const global = {
        confirm: confirmPressed, pause: pausePressed, menu: menuPressed,
      };
      confirmPressed = false;
      pausePressed = false;
      menuPressed = false;
      return { players: snap, global };
    },
    /** True while the key is physically held (for menus that poll). */
    isDown(code) {
      return down.has(code);
    },
  };
}

/** Build a scripted input (for ?shot= staging) from a per-tick plan function. */
export function scriptedInput(plan) {
  return plan;
}
