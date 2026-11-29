// Emberfall Arena — all tuning numbers in one place.
// One arena, two fighters, three attacks plus a meter-powered burst.
export const VIEW = { width: 1280, height: 720 };
export const FLOOR_Y = 612;
export const ARENA = { left: 70, right: 1210 };
export const STEP = 1 / 60;
export const ROUND_TIME = 60;
export const ROUNDS_TO_WIN = 2;
export const MAX_HP = 100;
export const MAX_METER = 100;

export const GRAVITY = 2600;
export const WALK_SPEED = 300;
export const JUMP_SPEED = 980;
export const FIGHTER_WIDTH = 74;
export const FIGHTER_HEIGHT = 196;

// Fighters: original characters, distinct silhouettes and palettes.
export const FIGHTERS = [
  {
    id: 'raka', name: 'RAKA', title: 'Ember Fist',
    body: '#ff5a3c', dark: '#7c1d0c', trim: '#ffc53d', skin: '#e8b48a',
    build: 'heavy', // broad shoulders, short scarf, headband
  },
  {
    id: 'sora', name: 'SORA', title: 'Gale Blade',
    body: '#2dd4d4', dark: '#0b5560', trim: '#e8fbff', skin: '#f0c8a0',
    build: 'slim', // narrow frame, long scarf, ponytail
  },
];

// Every move: distinct reach, speed, recovery and damage. Frames at 60 fps.
export const MOVES = {
  jab: {
    key: 'jab', label: 'JAB', startup: 5, active: 4, recovery: 9,
    range: 82, damage: 6, hitstun: 14, blockstun: 8,
    push: 46, meter: 9, height: 148,
  },
  kick: {
    key: 'kick', label: 'ROUND KICK', startup: 9, active: 5, recovery: 15,
    range: 122, damage: 10, hitstun: 18, blockstun: 10,
    push: 96, meter: 13, height: 108,
  },
  heavy: {
    key: 'heavy', label: 'EMBER SMASH', startup: 17, active: 6, recovery: 25,
    range: 162, damage: 16, hitstun: 24, blockstun: 14,
    push: 180, meter: 19, height: 132,
  },
  burst: {
    key: 'burst', label: 'EMBER BURST', startup: 11, active: 9, recovery: 30,
    range: 214, damage: 24, hitstun: 30, blockstun: 18,
    push: 280, meter: -100, height: 150,
  },
};

export const MOVE_ORDER = ['jab', 'kick', 'heavy', 'burst'];

// Round flow timings (seconds).
export const INTRO_TIME = 1.6;
export const ROUND_END_TIME = 2.6;
export const MATCH_END_TIME = 3.2;
export const KO_SLOWMO_TIME = 1.1;
