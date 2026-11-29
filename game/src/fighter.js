// One fighter: position, facing, health, meter and the state machine.
// States: idle, walk, jump, attack, block, hit, blockstun, ko, win.
// An attack runs startup -> active (hitbox live) -> recovery; only the
// active frames can land, and only once per swing.
import {
  ARENA, FIGHTER_HEIGHT, FIGHTER_WIDTH, FLOOR_Y, GRAVITY, JUMP_SPEED,
  MAX_HP, MAX_METER, MOVES, WALK_SPEED,
} from './config.js';

export const STATE_IDLE = 'idle';
export const STATE_WALK = 'walk';
export const STATE_JUMP = 'jump';
export const STATE_ATTACK = 'attack';
export const STATE_BLOCK = 'block';
export const STATE_HIT = 'hit';
export const STATE_BLOCKSTUN = 'blockstun';
export const STATE_KO = 'ko';
export const STATE_WIN = 'win';

export function createFighter(def, index, x) {
  return {
    def, index,
    x, y: FLOOR_Y, vx: 0, vy: 0,
    facing: index === 0 ? 1 : -1,
    width: FIGHTER_WIDTH, height: FIGHTER_HEIGHT,
    hp: MAX_HP, meter: 0,
    state: STATE_IDLE, stateTime: 0,
    attack: null, attackTime: 0, attackHasHit: false,
    roundsWon: 0, combo: 0, comboTimer: 0,
    blocking: false, walkPhase: 0,
  };
}

export function resetFighterForRound(f, x) {
  f.x = x;
  f.y = FLOOR_Y;
  f.vx = 0;
  f.vy = 0;
  f.facing = f.index === 0 ? 1 : -1;
  f.hp = MAX_HP;
  f.meter = 0;
  f.state = STATE_IDLE;
  f.stateTime = 0;
  f.attack = null;
  f.attackTime = 0;
  f.attackHasHit = false;
  f.combo = 0;
  f.comboTimer = 0;
  f.blocking = false;
}

function setState(f, state) {
  f.state = state;
  f.stateTime = 0;
}

function startAttack(f, moveKey) {
  f.attack = MOVES[moveKey];
  f.attackTime = 0;
  f.attackHasHit = false;
  setState(f, STATE_ATTACK);
}

/** Feet position: the point the fighter stands on. */
export function feet(f) {
  return { x: f.x, y: f.y };
}

/** Body box used for being hit (slightly narrower than the sprite). */
export function bodyBox(f) {
  return {
    x: f.x - f.width / 2 + 8, y: f.y - f.height,
    width: f.width - 16, height: f.height,
  };
}

/** Attack hitbox while the active frames run, or null. */
export function attackBox(f) {
  if (f.state !== STATE_ATTACK || !f.attack) return null;
  const move = f.attack;
  const t = f.attackTime * 60;
  if (t < move.startup || t >= move.startup + move.active) return null;
  const reach = move.range;
  const x = f.facing === 1 ? f.x + f.width / 2 - 6 : f.x - f.width / 2 + 6 - reach;
  return {
    x, y: f.y - move.height - 6, width: reach, height: 64,
  };
}

export function isAttacking(f) {
  return f.state === STATE_ATTACK;
}

export function isBlocking(f) {
  return f.state === STATE_BLOCK;
}

export function isDown(f) {
  return f.state === STATE_KO;
}

export function isBusy(f) {
  return f.state === STATE_ATTACK || f.state === STATE_HIT
    || f.state === STATE_BLOCKSTUN || f.state === STATE_KO;
}

/**
 * Advance one fighter one fixed step. `input` is this fighter's snapshot,
 * `foe` the other fighter (for facing). Returns 'jump' when a jump starts.
 */
export function stepFighter(f, foe, input, dt) {
  f.stateTime += dt;
  if (f.comboTimer > 0) {
    f.comboTimer -= dt;
    if (f.comboTimer <= 0) f.combo = 0;
  }

  // Always face the foe while standing.
  if (f.state !== STATE_KO && f.state !== STATE_WIN) {
    f.facing = foe.x >= f.x ? 1 : -1;
  }

  switch (f.state) {
    case STATE_IDLE:
    case STATE_WALK: {
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (input.block && f.y >= FLOOR_Y) {
        setState(f, STATE_BLOCK);
        f.vx = 0;
        break;
      }
      if (input.jump && f.y >= FLOOR_Y) {
        f.vy = -JUMP_SPEED;
        setState(f, STATE_JUMP);
        return 'jump';
      }
      if (input.jab) { startAttack(f, 'jab'); break; }
      if (input.kick) { startAttack(f, 'kick'); break; }
      if (input.heavy) { startAttack(f, 'heavy'); break; }
      if (input.burst && f.meter >= MAX_METER) { startAttack(f, 'burst'); break; }
      if (dir !== 0) {
        f.vx = dir * WALK_SPEED;
        if (f.state !== STATE_WALK) setState(f, STATE_WALK);
        f.walkPhase += dt * 10;
      } else {
        f.vx = 0;
        if (f.state !== STATE_IDLE) setState(f, STATE_IDLE);
      }
      break;
    }
    case STATE_JUMP: {
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      f.vx = dir * WALK_SPEED * 0.85;
      // Air attacks: jab and kick only, quick and short.
      if (input.jab) { startAttack(f, 'jab'); break; }
      if (input.kick) { startAttack(f, 'kick'); break; }
      break;
    }
    case STATE_ATTACK: {
      const move = f.attack;
      f.attackTime += dt;
      const total = (move.startup + move.active + move.recovery) / 60;
      // A grounded attacker plants their feet; an air attacker keeps drifting.
      if (f.y >= FLOOR_Y) f.vx = 0;
      if (f.attackTime >= total) {
        f.attack = null;
        setState(f, f.y >= FLOOR_Y ? STATE_IDLE : STATE_JUMP);
      }
      break;
    }
    case STATE_BLOCK: {
      f.vx = 0;
      if (!input.block) setState(f, STATE_IDLE);
      else if (input.jump && f.y >= FLOOR_Y) {
        f.vy = -JUMP_SPEED;
        setState(f, STATE_JUMP);
        return 'jump';
      }
      break;
    }
    case STATE_HIT: {
      if (f.stateTime * 60 >= f.hitstunFrames) setState(f, STATE_IDLE);
      break;
    }
    case STATE_BLOCKSTUN: {
      if (f.stateTime * 60 >= f.hitstunFrames) setState(f, STATE_IDLE);
      break;
    }
    case STATE_KO:
    case STATE_WIN:
      f.vx = 0;
      break;
    default:
      break;
  }

  // Gravity and floor.
  if (f.y < FLOOR_Y || f.vy !== 0) {
    f.vy += GRAVITY * dt;
    f.y += f.vy * dt;
    if (f.y >= FLOOR_Y) {
      f.y = FLOOR_Y;
      f.vy = 0;
      if (f.state === STATE_JUMP) setState(f, STATE_IDLE);
    }
  }

  // Move, then clamp to the arena and stop bodies overlapping.
  f.x += f.vx * dt;
  if (f.x < ARENA.left + f.width / 2) f.x = ARENA.left + f.width / 2;
  if (f.x > ARENA.right - f.width / 2) f.x = ARENA.right - f.width / 2;
  const gap = (f.width + foe.width) / 2 - 6;
  if (Math.abs(f.x - foe.x) < gap && f.y >= FLOOR_Y - 4 && foe.y >= FLOOR_Y - 4) {
    f.x = foe.x + (f.x < foe.x ? -gap : gap);
    if (f.x < ARENA.left + f.width / 2) f.x = ARENA.left + f.width / 2;
    if (f.x > ARENA.right - f.width / 2) f.x = ARENA.right - f.width / 2;
  }
  return null;
}

/** Apply a landed hit: damage, hitstun, knockback, meter for the attacker. */
export function applyHit(victim, attacker, move, blocked) {
  if (blocked) {
    victim.hp = Math.max(1, victim.hp - 1); // chip damage, never a chip KO
    victim.hitstunFrames = move.blockstun;
    setState(victim, STATE_BLOCKSTUN);
    victim.vx = attacker.facing * 130;
    victim.x += victim.vx * 0.09;
    attacker.meter = Math.min(MAX_METER, attacker.meter + Math.floor(move.meter / 2));
    return { damage: 1, blocked: true };
  }
  victim.hp = Math.max(0, victim.hp - move.damage);
  victim.hitstunFrames = move.hitstun;
  setState(victim, STATE_HIT);
  victim.vx = attacker.facing * move.push;
  victim.x += victim.vx * 0.09;
  attacker.meter = Math.min(MAX_METER, attacker.meter + move.meter);
  attacker.combo += 1;
  attacker.comboTimer = 1.4;
  if (victim.hp <= 0) {
    setState(victim, STATE_KO);
    victim.vx = 0;
  }
  return { damage: move.damage, blocked: false };
}
