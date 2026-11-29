// The match: two fighters, best-of-3 rounds, a 60-second clock.
// Phases: intro -> fight -> roundEnd -> (next round | matchEnd).
// Hit resolution lives here: one swing lands once, a block eats the blow
// for 1 chip damage, a KO freezes the action in slow motion.
import {
  ARENA, INTRO_TIME, KO_SLOWMO_TIME, MATCH_END_TIME, MAX_HP, ROUND_END_TIME,
  ROUND_TIME, ROUNDS_TO_WIN, STEP,
} from './config.js';
import {
  applyHit, attackBox, bodyBox, createFighter, isBlocking, isDown,
  resetFighterForRound, STATE_KO, STATE_WIN, stepFighter,
} from './fighter.js';
import { FIGHTERS } from './config.js';
import { randInt } from './random.js';

export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

const SPAWN = [430, 850];

export function createWorld(random) {
  const world = {
    random,
    fighters: [
      createFighter(FIGHTERS[0], 0, SPAWN[0]),
      createFighter(FIGHTERS[1], 1, SPAWN[1]),
    ],
    round: 1,
    timer: ROUND_TIME,
    phase: PHASE_INTRO,
    phaseTime: 0,
    hitstop: 0,
    slowmo: 0,
    shake: 0,
    timeScale: 1,
    particles: [],
    floaters: [],
    events: [],
    banner: 'ROUND 1',
    bannerSub: 'FIRST TO 2 ROUNDS WINS',
    winner: null,
    roundWinner: null,
    koTick: -1,
    tick: 0,
    // Ambient embers drifting over the rooftop.
    embers: [],
  };
  for (let i = 0; i < 42; i += 1) {
    world.embers.push({
      x: random() * 1280, y: random() * 720,
      size: 1 + random() * 2.4, speed: 12 + random() * 30,
      drift: (random() - 0.5) * 18, twinkle: random() * Math.PI * 2,
    });
  }
  return world;
}

function addEvent(world, text, tone) {
  world.events.unshift({ text, tone: tone || 'info', age: 0 });
  if (world.events.length > 5) world.events.pop();
}

function spawnSparks(world, x, y, color, count, power) {
  for (let i = 0; i < count; i += 1) {
    const angle = world.random() * Math.PI * 2;
    const speed = (40 + world.random() * 260) * (power || 1);
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 60,
      life: 0.28 + world.random() * 0.3, age: 0,
      size: 2 + world.random() * 4, color,
      gravity: 700, kind: 'spark',
    });
  }
}

function spawnRing(world, x, y, color) {
  world.particles.push({
    x, y, vx: 0, vy: 0, life: 0.35, age: 0,
    size: 8, color, gravity: 0, kind: 'ring',
  });
}

function addFloater(world, x, y, text, color, big) {
  // One combo counter at a time: a newer "N HITS!" replaces the old one.
  if (text.endsWith('HITS!')) {
    world.floaters = world.floaters.filter((f) => !f.text.endsWith('HITS!'));
  }
  // One damage number at a time: a newer "-N" (or BLOCKED) replaces the
  // old one, so no half-faded ghost number ever lingers over a fighter.
  if (text.startsWith('-') || text === 'BLOCKED') {
    world.floaters = world.floaters.filter((f) => !(f.text.startsWith('-') || f.text === 'BLOCKED'));
  }
  // Keep the whole label inside the frame, whatever the fighter's spot.
  const cx = Math.max(big ? 125 : 70, Math.min(big ? 1155 : 1210, x));
  world.floaters.push({ x: cx, y, text, color, age: 0, life: big ? 1.1 : 0.8, big: !!big });
}

// Damage numbers pop above the victim's head, offset away from the
// attacker, so they never sit on a sprite or hide behind the combo count.
function floaterX(victim) {
  return victim.x - victim.facing * 55;
}

function stepParticles(world, dt) {
  for (const p of world.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    if (p.kind === 'ring') p.size += 420 * dt;
  }
  world.particles = world.particles.filter((p) => p.age < p.life);
  for (const f of world.floaters) {
    f.age += dt;
    f.y -= 46 * dt;
  }
  world.floaters = world.floaters.filter((f) => f.age < f.life);
  for (const e of world.events) e.age += dt;
  for (const e of world.embers) {
    e.y -= e.speed * dt;
    e.x += e.drift * dt + Math.sin(world.tick * 0.02 + e.twinkle) * 0.4;
    if (e.y < -8) { e.y = 728; e.x = world.random() * 1280; }
    if (e.x < -8) e.x = 1288;
    if (e.x > 1288) e.x = -8;
  }
}

function startRound(world) {
  resetFighterForRound(world.fighters[0], SPAWN[0]);
  resetFighterForRound(world.fighters[1], SPAWN[1]);
  world.timer = ROUND_TIME;
  world.phase = PHASE_INTRO;
  world.phaseTime = 0;
  world.hitstop = 0;
  world.slowmo = 0;
  world.timeScale = 1;
  world.particles = [];
  world.floaters = [];
  world.roundWinner = null;
  world.banner = `ROUND ${world.round}`;
  world.bannerSub = world.round === 1
    ? 'FIRST TO 2 ROUNDS WINS'
    : `${world.fighters[0].def.name} ${world.fighters[0].roundsWon} — ${world.fighters[1].roundsWon} ${world.fighters[1].def.name}`;
}

function endRound(world, winnerIndex, reason) {
  const winner = world.fighters[winnerIndex];
  const loser = world.fighters[1 - winnerIndex];
  winner.roundsWon += 1;
  world.roundWinner = winnerIndex;
  world.phase = PHASE_ROUND_END;
  world.phaseTime = 0;
  world.banner = reason === 'ko' ? 'K.O.!' : 'TIME UP!';
  world.bannerSub = `${winner.def.name} TAKES ROUND ${world.round}`;
  world.floaters = []; // the KO frame stays clean: no fading damage number left over
  // Keep the fallen fighter whole inside the frame: shift both fighters
  // together so the loser's lying body never runs off an edge.
  const halfBody = 120; // a lying fighter reaches ~110px from its feet
  let shift = 0;
  if (loser.x + halfBody > 1245) shift = 1245 - (loser.x + halfBody);
  else if (loser.x - halfBody < 35) shift = 35 - (loser.x - halfBody);
  if (shift !== 0) {
    for (const f of world.fighters) {
      f.x = Math.max(ARENA.left + f.width / 2, Math.min(ARENA.right - f.width / 2, f.x + shift));
    }
  }
  if (loser.hp > 0) {
    loser.state = STATE_KO;
    loser.stateTime = 0;
  }
  winner.state = STATE_WIN;
  winner.stateTime = 0;
  winner.vx = 0;
  addEvent(world, `${winner.def.name} wins round ${world.round} (${reason === 'ko' ? 'KO' : 'time'})`, 'win');
  if (winner.roundsWon >= ROUNDS_TO_WIN) {
    world.winner = winnerIndex;
    world.phase = PHASE_MATCH_END;
    world.phaseTime = 0;
    world.banner = `${winner.def.name} WINS!`;
    world.bannerSub = `MATCH ${winner.roundsWon} — ${loser.roundsWon} · ${winner.def.title} TAKES THE ARENA`;
    addEvent(world, `${winner.def.name} wins the match ${winner.roundsWon}–${loser.roundsWon}`, 'win');
  }
}

/** Resolve one swing against the other fighter. Returns a hit record or null. */
function resolveHits(world) {
  const [a, b] = world.fighters;
  for (const [attacker, victim] of [[a, b], [b, a]]) {
    if (!attacker.attack || attacker.attackHasHit) continue;
    const box = attackBox(attacker);
    if (!box) continue;
    const body = bodyBox(victim);
    const overlaps = box.x < body.x + body.width && box.x + box.width > body.x
      && box.y < body.y + body.height && box.y + box.height > body.y;
    if (!overlaps) continue;
    attacker.attackHasHit = true;
    const blocked = isBlocking(victim) && victim.facing === -attacker.facing;
    const result = applyHit(victim, attacker, attacker.attack, blocked);
    const hitX = attacker.facing === 1 ? box.x + box.width : box.x;
    const hitY = box.y + box.height / 2;
    const move = attacker.attack;
    if (blocked) {
      spawnSparks(world, hitX, hitY, '#9fd8ff', 8, 0.6);
      addFloater(world, floaterX(victim), victim.y - 330, 'BLOCKED', '#9fd8ff', false);
      addEvent(world, `${victim.def.name} blocks ${move.label}`, 'block');
      world.hitstop = 0.03;
      world.shake = 3;
      return { attacker: attacker.index, move: move.key, blocked: true, damage: 1 };
    }
    const color = move.key === 'burst' ? '#ffcf3d' : attacker.def.body;
    spawnSparks(world, hitX, hitY, color, move.key === 'heavy' ? 22 : 14, move.key === 'heavy' ? 1.5 : 1);
    if (move.key === 'burst') {
      spawnRing(world, hitX, hitY, '#ffcf3d');
      spawnSparks(world, hitX, hitY, '#ff8a3d', 18, 1.8);
    }
    spawnRing(world, hitX, hitY, '#ffffff');
    addFloater(world, floaterX(victim), victim.y - 330, `-${result.damage}`, color, move.key !== 'jab');
    if (attacker.combo >= 2) {
      // Higher than the damage number, so the two labels never stack.
      addFloater(world, attacker.x, attacker.y - 395, `${attacker.combo} HITS!`, '#ffffff', true);
    }
    addEvent(world, `${attacker.def.name} lands ${move.label} −${result.damage}`, 'hit');
    world.hitstop = move.key === 'jab' ? 0.05 : move.key === 'kick' ? 0.07 : 0.11;
    world.shake = move.key === 'jab' ? 4 : move.key === 'kick' ? 6 : 10;
    if (victim.hp <= 0) {
      world.slowmo = KO_SLOWMO_TIME;
      world.koTick = world.tick;
      spawnSparks(world, victim.x, victim.y - 120, '#ffcf3d', 40, 2);
      spawnRing(world, victim.x, victim.y - 120, '#ffcf3d');
    }
    return {
      attacker: attacker.index, move: move.key, blocked: false,
      damage: result.damage, ko: victim.hp <= 0,
    };
  }
  return null;
}

/**
 * Advance the world one fixed step. `inputs` is [p1, p2] snapshots.
 * Returns the hit record when a blow lands this step, else null.
 */
export function stepWorld(world, inputs, dt) {
  world.tick += 1;
  const scaledDt = dt * world.timeScale;
  world.phaseTime += dt;

  // Hit-stop freezes the fighters but not the particles.
  if (world.hitstop > 0) {
    world.hitstop -= dt;
    stepParticles(world, scaledDt);
    return null;
  }

  // Slow motion after a KO.
  if (world.slowmo > 0) {
    world.slowmo -= dt;
    world.timeScale = 0.3;
    if (world.slowmo <= 0) world.timeScale = 1;
  }

  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);

  switch (world.phase) {
    case PHASE_INTRO: {
      stepParticles(world, scaledDt);
      if (world.phaseTime >= INTRO_TIME) {
        world.phase = PHASE_FIGHT;
        world.phaseTime = 0;
        world.banner = 'FIGHT!';
        world.bannerSub = '';
      }
      break;
    }
    case PHASE_FIGHT: {
      world.timer -= scaledDt;
      const [a, b] = world.fighters;
      stepFighter(a, b, inputs[0], scaledDt);
      stepFighter(b, a, inputs[1], scaledDt);
      const hit = resolveHits(world);
      stepParticles(world, scaledDt);
      if (hit && hit.ko) {
        endRound(world, hit.attacker, 'ko');
        return hit;
      }
      if (world.timer <= 0) {
        world.timer = 0;
        const winnerIndex = a.hp === b.hp ? randInt(world.random, 0, 1) : (a.hp > b.hp ? 0 : 1);
        endRound(world, winnerIndex, 'time');
      }
      return hit;
    }
    case PHASE_ROUND_END: {
      stepParticles(world, scaledDt);
      const [a, b] = world.fighters;
      stepFighter(a, b, { left: false, right: false }, scaledDt);
      stepFighter(b, a, { left: false, right: false }, scaledDt);
      if (world.phaseTime >= ROUND_END_TIME && world.winner === null) {
        world.round += 1;
        startRound(world);
      }
      break;
    }
    case PHASE_MATCH_END: {
      stepParticles(world, scaledDt);
      break;
    }
    default:
      break;
  }
  return null;
}

/** Back to the title screen state: fresh fighters, round 1. */
export function resetMatch(world) {
  world.fighters[0].roundsWon = 0;
  world.fighters[1].roundsWon = 0;
  world.winner = null;
  world.round = 1;
  world.events = [];
  startRound(world);
}

export function hpFraction(f) {
  return Math.max(0, f.hp) / MAX_HP;
}

export function meterFraction(f) {
  return Math.max(0, Math.min(1, f.meter / 100));
}
