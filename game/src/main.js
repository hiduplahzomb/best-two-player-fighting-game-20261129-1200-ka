// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. Screens:
// title, play, paused, match over.
// ?seed=N fixes the ember pattern. ?shot=climax|fight|ko|burst (with
// &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createWorld, PHASE_FIGHT, PHASE_MATCH_END, resetMatch, stepWorld } from './world.js';
import { ACTION_CONFIRM, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
// Debug handle for automated play-tests (read-only state inspection).
window.__emberfall = { world };

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, 4.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(window);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let time = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    resetMatch(world);
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.bell();
    announce('Round 1. Raka versus Sora. First to two rounds wins.');
  }

  function onHit(hit) {
    if (!hit) return;
    if (hit.blocked) audio.block();
    else if (hit.move === 'burst') audio.burst();
    else if (hit.move === 'heavy') audio.heavy();
    else if (hit.move === 'kick') audio.kick();
    else audio.jab();
    if (hit.ko) audio.ko();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    time += elapsed;
    const { players, global } = input.consume();

    if (global.menu) {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER) {
        resetMatch(world);
        screen = SCREEN_TITLE;
        announce('Title screen.');
      }
    }
    if (global.confirm) {
      audio.unlock();
      if (screen === SCREEN_TITLE) startMatch();
      else if (screen === SCREEN_OVER) startMatch();
    }
    if (global.pause && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
    }
    if (screen === SCREEN_TITLE && input.isDown('Enter')) {
      // Holding Enter also starts: covered by confirm above.
    }

    if (screen === SCREEN_PLAY) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const hit = stepWorld(world, players, STEP);
        onHit(hit);
        if (world.phase === PHASE_MATCH_END && world.phaseTime >= 0.2 && !world.winAnnounced) {
          world.winAnnounced = true;
          audio.win();
          const winner = world.fighters[world.winner];
          announce(`${winner.def.name} wins the match. Press Enter for a rematch.`);
        }
        if (world.phase !== PHASE_MATCH_END) world.winAnnounced = false;
      }
    } else if (screen === SCREEN_OVER) {
      // Match-over screen keeps the frozen frame; Enter rematches.
    }

    const drawScreen = screen === SCREEN_TITLE ? SCREEN_TITLE
      : screen === SCREEN_PAUSED ? SCREEN_PAUSED
      : screen === SCREEN_OVER ? SCREEN_OVER : SCREEN_PLAY;
    renderer.draw(world, drawScreen, time);
    if (world.phase === PHASE_MATCH_END && screen === SCREEN_PLAY) {
      screen = SCREEN_OVER;
    }
  }

  // Mouse: click anywhere on the title or match-over screen to start.
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startMatch();
  });

  announce('Emberfall Arena. Two players, one keyboard. Press Enter to fight.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
