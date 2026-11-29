// Deterministic screenshot scenes behind ?shot=climax|fight|ko|burst.
// Each one plays the real rules forward from a fresh world, steered by a
// small scripted autopilot (walk into range, throw the next queued move),
// and freezes on the exact frame the chosen blow lands — so every shot
// is a real render of the game's own code, and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { emptyInput } from './input.js';
import { PHASE_FIGHT, PHASE_MATCH_END, PHASE_ROUND_END, stepWorld } from './world.js';

const SAMPLE_LIMIT = 60 * 90; // at most 90 simulated seconds per scene

function noInput() {
  return emptyInput();
}

/**
 * Autopilot for one fighter: walk into range of the next queued move,
 * throw it, wait for recovery, then take the next move in the queue.
 * `victim` makes the other fighter shuffle toward the fight and throw
 * the occasional jab so the scene reads as a real exchange.
 * `warmupTicks` first: both fighters size each other up at mid-range,
 * so the round clock has run down before the exchange starts.
 */
function makeAutopilot(world, attackerIndex, moveQueue, victimActive, warmupTicks) {
  let queueIndex = 0;
  let warmupLeft = warmupTicks || 0;
  return function plan(tick) {
    const inputs = [noInput(), noInput()];
    if (world.phase !== PHASE_FIGHT) return inputs;
    const attacker = world.fighters[attackerIndex];
    const victim = world.fighters[1 - attackerIndex];
    const distance = Math.abs(attacker.x - victim.x);

    if (warmupLeft > 0) {
      warmupLeft -= 1;
      // Close to mid-range, then hold and feint.
      if (distance > 300) {
        inputs[attackerIndex][attacker.x < victim.x ? 'right' : 'left'] = true;
        inputs[1 - attackerIndex][victim.x < attacker.x ? 'right' : 'left'] = true;
      } else if (warmupLeft % 90 < 30) {
        inputs[attackerIndex][attacker.x < victim.x ? 'left' : 'right'] = true;
      }
      return inputs;
    }

    // Victim: drift toward the attacker, jab when close.
    if (victimActive) {
      const v = victim;
      if (v.state === 'idle' || v.state === 'walk') {
        if (distance > 130) {
          inputs[1 - attackerIndex][v.x < attacker.x ? 'right' : 'left'] = true;
        } else if (tick % 97 === 0) {
          inputs[1 - attackerIndex].jab = true;
        }
      }
    }

    // Attacker: only act when idle or walking.
    if (attacker.state !== 'idle' && attacker.state !== 'walk') return inputs;
    const move = moveQueue[queueIndex % moveQueue.length];
    // Building meter with jabs means approaching to jab range, not burst range.
    const throwMove = move === 'burst' && attacker.meter < 100 ? 'jab' : move;
    const range = { jab: 82, kick: 122, heavy: 162, burst: 214 }[throwMove] || 100;
    if (distance > range + 36) {
      inputs[attackerIndex][attacker.x < victim.x ? 'right' : 'left'] = true;
      return inputs;
    }
    if (move === 'burst' && attacker.meter < 100) {
      // Not charged yet: build meter with jabs instead.
      inputs[attackerIndex].jab = true;
      return inputs;
    }
    inputs[attackerIndex][move] = true;
    queueIndex += 1;
    return inputs;
  };
}

/** Run the world forward until `stop(world, hit, tick)` says so. */
function runUntil(world, plan, stop) {
  for (let tick = 0; tick < SAMPLE_LIMIT; tick += 1) {
    const hit = stepWorld(world, plan(tick), STEP);
    if (stop(world, hit, tick)) return { tick, hit };
  }
  return { tick: SAMPLE_LIMIT, hit: null };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * climax: round 2, RAKA up 1–0, SORA low on health, a heavy smash landing.
 * fight:  round 1, mid-exchange, a round kick landing.
 * ko:     the KO frame — loser down, winner posing, K.O.! banner up.
 * burst:  round 1, RAKA's full-meter Ember Burst landing.
 */
export function stageShot(name, world) {
  if (name === 'ko') {
    const plan = makeAutopilot(world, 0, ['heavy', 'heavy', 'kick', 'heavy'], false);
    runUntil(world, plan, (w) => w.phase === PHASE_ROUND_END && w.banner === 'K.O.!' && w.phaseTime < 0.12);
    return { screen: 'play' };
  }
  if (name === 'burst') {
    const plan = makeAutopilot(world, 0, ['burst'], false);
    runUntil(world, plan, (w, hit) => !!hit && hit.move === 'burst' && !hit.blocked);
    return { screen: 'play' };
  }
  if (name === 'fight') {
    const plan = makeAutopilot(world, 0, ['kick', 'jab', 'heavy', 'kick'], true, 60 * 8);
    runUntil(world, plan, (w, hit, tick) => tick > 60 * 3 && !!hit && hit.move === 'kick' && !hit.blocked && w.events.length >= 3);
    return { screen: 'play' };
  }
  // climax (default): win round 1, then carve SORA down in round 2 and
  // freeze on the heavy smash that leaves her at low health.
  const round1 = makeAutopilot(world, 0, ['heavy', 'kick', 'heavy'], false);
  runUntil(world, round1, (w) => w.round === 2 && w.phase === PHASE_FIGHT);
  // 12 seconds of sizing each other up, then a long light exchange before
  // the heavy smash: the clock reads ~40s when it lands.
  const round2 = makeAutopilot(world, 0,
    ['jab', 'jab', 'kick', 'jab', 'kick', 'jab', 'jab', 'kick', 'heavy', 'kick', 'heavy', 'heavy'],
    true, 60 * 12);
  runUntil(world, round2, (w, hit) => {
    if (!hit || hit.move !== 'heavy' || hit.blocked) return false;
    return w.fighters[1].hp <= 40;
  });
  return { screen: 'play' };
}
