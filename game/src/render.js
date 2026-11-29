// Canvas renderer: the Emberfall rooftop at dusk, two fighters drawn as
// procedural vector characters, and a HUD that proves the whole match at
// a glance — health, meter, round pips, timer, move ranges, event feed.
import {
  ARENA, FLOOR_Y, MAX_HP, MOVES, ROUND_TIME, VIEW,
} from './config.js';
import { hpFraction, meterFraction } from './world.js';
import { STATE_KO, STATE_WIN } from './fighter.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const SKY_TOP = '#1b1038';
const SKY_MID = '#7a2b5e';
const SKY_LOW = '#ff7a3d';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  // Deterministic 0..1 hash of (tick, salt): the hit-shake offset below
  // used Math.random(), so two ?shot= runs of the same seed landed a few
  // pixels apart. A tick hash shakes exactly the same in live play (the
  // tick advances every step) and paints the identical frame for a staged
  // shot, where the tick is frozen.
  function shake01(tick, salt) {
    let h = (Math.imul(tick, 374761393) + Math.imul(salt, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
  }

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(str, x, y, size, color, align, weight, font) {
    ctx.font = `${weight || 800} ${size}px ${font || 'Arial, sans-serif'}`;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function outlinedText(str, x, y, size, color, outline, align, weight) {
    ctx.font = `${weight || 900} ${size}px Arial, sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, size / 8);
    ctx.strokeStyle = outline;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  // ---- background -------------------------------------------------------

  function drawSky(time) {
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    g.addColorStop(0, SKY_TOP);
    g.addColorStop(0.55, SKY_MID);
    g.addColorStop(1, SKY_LOW);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, FLOOR_Y + 4);
    // Low ember sun.
    const sunX = 640;
    const sunY = 470;
    const sg = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 190);
    sg.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
    sg.addColorStop(0.35, 'rgba(255, 140, 70, 0.55)');
    sg.addColorStop(1, 'rgba(255, 120, 60, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 52, 0, Math.PI * 2);
    ctx.fill();
    // Stars fading in up high.
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 40; i += 1) {
      const sx = (i * 173) % 1280;
      const sy = (i * 97) % 180;
      const tw = 0.3 + 0.4 * Math.abs(Math.sin(time * 0.7 + i));
      ctx.globalAlpha = tw;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    drawSkyFill(time);
  }

  // Upper-sky fill: the top corners and the band above the skyline were
  // bare gradient, so this adds two short strings of small, dim, far
  // lanterns on the flanks, a few thin clouds drifting slowly, and faint
  // embers rising through the upper half. Everything here is a pure
  // function of `time` and its index — no randomness, no world state —
  // so a ?shot= frame (fixed time) paints identically every run.
  // The lanterns hang low enough to clear the HUD (which ends at y ~158)
  // and high enough to clear the skyline (which starts at y ~390);
  // clouds and embers sit behind the HUD and the fighters.
  function drawSkyFill(time) {
    // Thin clouds, drifting slowly across the upper sky.
    const clouds = [
      { x: 150, y: 64, rx: 120, ry: 13, a: 0.09 },
      { x: 1130, y: 96, rx: 140, ry: 15, a: 0.08 },
      { x: 320, y: 210, rx: 110, ry: 11, a: 0.07 },
      { x: 980, y: 240, rx: 130, ry: 12, a: 0.08 },
      { x: 640, y: 36, rx: 100, ry: 9, a: 0.06 },
    ];
    for (let i = 0; i < clouds.length; i += 1) {
      const c = clouds[i];
      const cx = c.x + Math.sin(time * 0.05 + i * 2.1) * 26;
      ctx.fillStyle = `rgba(255, 190, 215, ${c.a})`;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + c.rx * 0.45, c.y - c.ry * 0.7, c.rx * 0.55, c.ry * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint embers rising through the upper half (y 0..380).
    for (let i = 0; i < 22; i += 1) {
      const ex = (i * 211 + 37) % 1280;
      const rise = (i * 137) % 380;
      const ey = (((rise - time * 9) % 380) + 380) % 380;
      const tw = 0.25 + 0.3 * Math.abs(Math.sin(time * 0.6 + i * 1.7));
      ctx.globalAlpha = tw;
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(ex, ey, 2, 2);
    }
    ctx.globalAlpha = 1;
    // Far lantern strings on the flanks, smaller and dimmer than the
    // main string: they fill the empty band y 210..270 without touching
    // the HUD above or the skyline below.
    drawFarLanterns(70, 400, 212, time, 0);
    drawFarLanterns(880, 1210, 212, time, 3);
  }

  function drawFarLanterns(x0, x1, y, time, phase) {
    ctx.strokeStyle = 'rgba(40, 16, 40, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, y - 18);
    ctx.quadraticCurveTo((x0 + x1) / 2, y + 22, x1, y - 18);
    ctx.stroke();
    const count = 3;
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.5) / count;
      const lx = x0 + (x1 - x0) * t;
      const ly = y - 16 + Math.sin(t * Math.PI) * 34 + Math.sin(time * 1.1 + phase + i) * 2;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 20);
      glow.addColorStop(0, 'rgba(255, 170, 80, 0.28)');
      glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 20, ly - 20, 40, 40);
      ctx.fillStyle = i % 2 === 0 ? '#d4552e' : '#d9a83d';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 8, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(lx - 8, ly - 2, 16, 2);
    }
  }

  function drawSkyline(layer, color, baseY, seed) {
    ctx.fillStyle = color;
    let x = -20;
    let i = 0;
    while (x < VIEW.width + 40) {
      const w = 60 + ((seed + i * 37) % 90);
      const h = 60 + ((seed + i * 53) % 150) * layer;
      ctx.fillRect(x, baseY - h, w, h + 4);
      // Lit windows.
      ctx.fillStyle = 'rgba(255, 190, 90, 0.75)';
      for (let wy = baseY - h + 12; wy < baseY - 14; wy += 22) {
        for (let wx = x + 10; wx < x + w - 10; wx += 20) {
          if (((wx * 7 + wy * 13 + seed) % 5) < 2) ctx.fillRect(wx, wy, 7, 10);
        }
      }
      ctx.fillStyle = color;
      x += w + 8;
      i += 1;
    }
  }

  function drawLanterns(time) {
    // One string of paper lanterns across the top centre, framing the
    // timer — it fills the middle of the frame without touching the HUD.
    const x0 = 470;
    const x1 = 810;
    const y = 128;
    ctx.strokeStyle = 'rgba(40, 16, 40, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, 96);
    ctx.quadraticCurveTo((x0 + x1) / 2, y + 30, x1, 96);
    ctx.stroke();
    const count = 5;
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.5) / count;
      const lx = x0 + (x1 - x0) * t;
      const ly = y - 6 + Math.sin(t * Math.PI) * 26 + Math.sin(time * 1.3 + i) * 3;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 30);
      glow.addColorStop(0, 'rgba(255, 170, 80, 0.45)');
      glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 30, ly - 30, 60, 60);
      ctx.fillStyle = i % 2 === 0 ? '#ff6a3d' : '#ffc53d';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(lx - 11, ly - 3, 22, 2);
      ctx.fillRect(lx - 11, ly + 3, 22, 2);
    }
  }

  function drawRoof() {
    // Rooftop floor: dark tiles with a warm edge where the sun hits.
    const g = ctx.createLinearGradient(0, FLOOR_Y, 0, VIEW.height);
    g.addColorStop(0, '#3a2333');
    g.addColorStop(0.12, '#2c1a2b');
    g.addColorStop(1, '#160d18');
    ctx.fillStyle = g;
    ctx.fillRect(0, FLOOR_Y, VIEW.width, VIEW.height - FLOOR_Y);
    ctx.strokeStyle = 'rgba(255, 150, 80, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i += 1) {
      const y = FLOOR_Y + 8 + i * 9;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VIEW.width, y);
      ctx.stroke();
    }
    for (let i = 0; i <= 16; i += 1) {
      const x = (i / 16) * VIEW.width;
      ctx.beginPath();
      ctx.moveTo(x, FLOOR_Y);
      ctx.lineTo(x + (x - 640) * 0.12, VIEW.height);
      ctx.stroke();
    }
    // Parapet lip catching the sunset.
    ctx.fillStyle = '#ff8a4d';
    ctx.fillRect(0, FLOOR_Y - 3, VIEW.width, 3);
    ctx.fillStyle = 'rgba(255, 138, 77, 0.25)';
    ctx.fillRect(0, FLOOR_Y, VIEW.width, 5);
  }

  // ---- fighters ---------------------------------------------------------

  function limb(x1, y1, x2, y2, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function drawFighter(f, time) {
    const def = f.def;
    const dir = f.facing;
    const heavy = def.build === 'heavy';
    const SCALE = 1.62; // fighters read big on a 1280-wide frame
    const hipY = -96;
    const shoulderY = -158;
    const headY = -182;
    const bob = f.state === 'idle' ? Math.sin(time * 2.4 + f.index * 2) * 3 : 0;
    const crouch = f.state === 'block' ? 14 : 0;
    const lean = f.state === 'hit' ? -14 * dir : f.state === 'attack' && f.attack && f.attack.key === 'heavy' ? 8 * dir : 0;

    ctx.save();
    // A KO'd fighter is drawn clamped inside the frame, so the lying body
    // can never be cut off at an edge whatever the logic position is.
    const drawX = f.state === STATE_KO
      ? Math.max(140, Math.min(VIEW.width - 140, f.x)) : f.x;
    ctx.translate(drawX, f.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 80, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    if (f.state === STATE_KO) {
      // Lying flat, head toward the foe.
      ctx.rotate(dir * 0.06);
      ctx.translate(0, -16);
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = def.dark;
      rr(-58, -26, 116, 30, 14);
      ctx.fill();
      ctx.fillStyle = def.body;
      rr(-30, -30, 62, 34, 14);
      ctx.fill();
      ctx.fillStyle = def.skin;
      ctx.beginPath();
      ctx.arc(dir * 66, -8, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = def.trim;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(dir * 58, -18);
      ctx.lineTo(dir * 84, -24);
      ctx.stroke();
      // Dizzy stars.
      ctx.fillStyle = '#ffd94d';
      for (let i = 0; i < 3; i += 1) {
        const a = time * 2 + i * 2.1;
        ctx.beginPath();
        ctx.arc(dir * 66 + Math.cos(a) * 30, -34 + Math.sin(a) * 8, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.translate(lean, -crouch + bob);
    ctx.scale(dir * SCALE, SCALE);
    const W = heavy ? 1.18 : 1; // broad vs slim silhouette

    // Legs.
    const walkSwing = f.state === 'walk' ? Math.sin(f.walkPhase) * 16 : 0;
    const airBend = f.y < FLOOR_Y ? 18 : 0;
    limb(-8 * W, hipY, -22 * W + walkSwing, -2 - airBend, 15, def.dark);
    limb(8 * W, hipY, 24 * W - walkSwing, -2 - airBend, 15, def.dark);
    // Feet.
    ctx.fillStyle = '#241423';
    ctx.beginPath();
    ctx.ellipse(-22 * W + walkSwing, -2 - airBend, 13, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(24 * W - walkSwing, -2 - airBend, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Torso (gi top, belt, trim).
    ctx.fillStyle = def.body;
    ctx.beginPath();
    ctx.moveTo(-26 * W, hipY + 4);
    ctx.lineTo(-30 * W, shoulderY + 8);
    ctx.quadraticCurveTo(0, shoulderY - 6, 30 * W, shoulderY + 8);
    ctx.lineTo(26 * W, hipY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.fillRect(-26 * W, hipY - 2, 52 * W, 7);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-30 * W, shoulderY + 8, 8, 52);

    // Head + face.
    ctx.fillStyle = def.skin;
    ctx.beginPath();
    ctx.arc(4, headY, 17, 0, Math.PI * 2);
    ctx.fill();
    // Headband / hair.
    if (def.id === 'raka') {
      ctx.fillStyle = def.trim;
      ctx.fillRect(-13, headY - 14, 34, 7);
      ctx.strokeStyle = def.trim;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, headY - 10);
      ctx.quadraticCurveTo(-30, headY - 2 + Math.sin(time * 3) * 4, -38, headY + 12);
      ctx.stroke();
      ctx.fillStyle = '#241423';
      ctx.fillRect(-12, headY - 18, 32, 6);
    } else {
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.arc(0, headY - 6, 16, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = def.dark;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-12, headY - 8);
      ctx.quadraticCurveTo(-34, headY + 10 + Math.sin(time * 2.6) * 5, -30, headY + 44);
      ctx.stroke();
      ctx.fillStyle = def.trim;
      ctx.beginPath();
      ctx.arc(2, headY - 20, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Eye.
    ctx.fillStyle = '#1a0e1a';
    ctx.beginPath();
    ctx.arc(12, headY - 2, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Scarf flowing behind.
    ctx.strokeStyle = def.id === 'raka' ? '#c22e12' : '#7de3e3';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, shoulderY + 6);
    ctx.quadraticCurveTo(-34, shoulderY + 2 + Math.sin(time * 3 + 1) * 5, -52, shoulderY - 6 + Math.sin(time * 2.2) * 7);
    ctx.stroke();

    // Arms by state.
    const guardY = shoulderY + 22;
    const burstReady = f.meter >= 100;
    if (f.state === 'attack' && f.attack) {
      const move = f.attack;
      const t = f.attackTime * 60;
      const total = move.startup + move.active + move.recovery;
      const extend = t < move.startup
        ? (t / move.startup) * 0.25
        : t < move.startup + move.active ? 1 : 1 - ((t - move.startup - move.active) / move.recovery) * 0.8;
      if (move.key === 'jab') {
        limb(10, guardY, 10 + 58 * extend, guardY - 6, 13, def.skin);
        ctx.fillStyle = def.skin;
        ctx.beginPath();
        ctx.arc(10 + 58 * extend, guardY - 6, 9, 0, Math.PI * 2);
        ctx.fill();
        limb(-8, guardY, 6, guardY - 16, 12, def.skin);
      } else if (move.key === 'kick') {
        // Front leg extends, body leans back, arms counter-balance.
        limb(6, hipY, 10 + 92 * extend, hipY - 46, 16, def.dark);
        ctx.fillStyle = '#241423';
        ctx.beginPath();
        ctx.ellipse(10 + 92 * extend, hipY - 46, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        limb(10, guardY, -14, guardY - 22, 12, def.skin);
        limb(-10, guardY, 4, guardY + 6, 12, def.skin);
      } else if (move.key === 'heavy') {
        // Overhead smash: both fists together, arcing down-forward.
        const hx = 26 + 44 * extend;
        const hy = shoulderY - 34 + 58 * extend;
        limb(12, guardY, hx - 8, hy, 14, def.skin);
        limb(-6, guardY, hx + 4, hy + 4, 14, def.skin);
        ctx.fillStyle = def.trim;
        ctx.beginPath();
        ctx.arc(hx, hy, 13, 0, Math.PI * 2);
        ctx.fill();
        if (t >= move.startup && t < move.startup + move.active) {
          ctx.strokeStyle = 'rgba(255, 210, 80, 0.8)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(hx, hy, 24, -1.2, 0.6);
          ctx.stroke();
        }
      } else {
        // Burst: both palms forward, flame glow.
        const hx = 30 + 40 * extend;
        const glow = ctx.createRadialGradient(hx, guardY, 4, hx, guardY, 46);
        glow.addColorStop(0, 'rgba(255, 207, 61, 0.9)');
        glow.addColorStop(0.5, 'rgba(255, 110, 40, 0.45)');
        glow.addColorStop(1, 'rgba(255, 110, 40, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(hx - 46, guardY - 46, 92, 92);
        limb(12, guardY - 8, hx, guardY - 8, 13, def.skin);
        limb(12, guardY + 10, hx, guardY + 10, 13, def.skin);
        ctx.fillStyle = '#ffcf3d';
        ctx.beginPath();
        ctx.arc(hx, guardY, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (f.state === 'block') {
      limb(10, guardY, 26, guardY - 26, 13, def.skin);
      limb(-8, guardY, 20, guardY - 8, 13, def.skin);
      ctx.strokeStyle = 'rgba(159, 216, 255, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(30, guardY - 14, 26, -1.4, 1.4);
      ctx.stroke();
    } else if (f.state === 'hit') {
      limb(10, guardY, 34, guardY - 30, 12, def.skin);
      limb(-8, guardY, -26, guardY - 18, 12, def.skin);
    } else if (f.state === STATE_WIN) {
      const wave = Math.sin(time * 5) * 6;
      limb(10, guardY, 30, guardY - 62 + wave, 13, def.skin);
      ctx.fillStyle = def.trim;
      ctx.beginPath();
      ctx.arc(30, guardY - 62 + wave, 9, 0, Math.PI * 2);
      ctx.fill();
      limb(-8, guardY, 4, guardY - 14, 12, def.skin);
    } else if (f.y < FLOOR_Y) {
      limb(10, guardY, 26, guardY - 34, 12, def.skin);
      limb(-8, guardY, -24, guardY - 30, 12, def.skin);
    } else {
      // Guard stance.
      const sway = Math.sin(time * 2.4 + f.index * 2) * 3;
      limb(10, guardY, 26, guardY - 20 + sway, 12, def.skin);
      limb(-8, guardY, 8, guardY - 18 - sway, 12, def.skin);
      ctx.fillStyle = def.skin;
      ctx.beginPath();
      ctx.arc(26, guardY - 20 + sway, 8, 0, Math.PI * 2);
      ctx.arc(8, guardY - 18 - sway, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Meter-full aura.
    if (burstReady && f.state !== STATE_KO) {
      const pulse = 0.35 + 0.2 * Math.sin(time * 6);
      ctx.strokeStyle = `rgba(255, 207, 61, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -100, 56, 104, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- particles, floaters ----------------------------------------------

  function drawParticles(world) {
    for (const e of world.embers) {
      const tw = 0.35 + 0.35 * Math.sin(world.tick * 0.05 + e.twinkle);
      ctx.globalAlpha = tw;
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(e.x, e.y, e.size, e.size);
    }
    ctx.globalAlpha = 1;
    for (const p of world.particles) {
      const alpha = 1 - p.age / p.life;
      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 1.6);
        ctx.globalAlpha = 1;
      }
    }
    for (const f of world.floaters) {
      const alpha = 1 - f.age / f.life;
      if (alpha <= 0) continue;
      // A dark pill behind the label, so the number reads fully over any
      // sprite, building or burst glow behind it.
      const size = f.big ? 44 : 24;
      ctx.font = `900 ${size}px Arial, sans-serif`;
      const w = ctx.measureText(f.text).width;
      ctx.globalAlpha = Math.max(0, alpha) * 0.85;
      ctx.fillStyle = 'rgba(10, 6, 16, 0.72)';
      rr(f.x - w / 2 - 12, f.y - size * 0.62, w + 24, size * 1.24, 10);
      ctx.fill();
      ctx.globalAlpha = Math.max(0, alpha);
      outlinedText(f.text, f.x, f.y, size, f.color, '#1a0e1a');
      ctx.globalAlpha = 1;
    }
  }

  // ---- HUD ----------------------------------------------------------------

  function drawHealthBar(f, x, y, w, flip) {
    const frac = hpFraction(f);
    ctx.fillStyle = 'rgba(10, 6, 16, 0.72)';
    rr(x - 4, y - 4, w + 8, 30, 6);
    ctx.fill();
    // Empty track: dark, so the filled portion reads at a glance.
    ctx.fillStyle = '#33141f';
    rr(x, y, w, 22, 4);
    ctx.fill();
    const barW = w * frac;
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    if (flip) {
      grad.addColorStop(0, '#ff2e4d');
      grad.addColorStop(1, '#ff7a3d');
    } else {
      grad.addColorStop(0, '#ff7a3d');
      grad.addColorStop(1, '#ff2e4d');
    }
    ctx.fillStyle = grad;
    if (frac > 0) {
      if (flip) { rr(x + w - barW, y, barW, 22, 4); } else { rr(x, y, barW, 22, 4); }
      ctx.fill();
    }
    // Segment ticks every 25 HP.
    ctx.fillStyle = 'rgba(10, 6, 16, 0.55)';
    for (let i = 1; i < 4; i += 1) ctx.fillRect(x + (w / 4) * i - 1, y, 2, 22);
    text(`${Math.ceil(f.hp)}`, flip ? x + w - 8 : x + 8, y + 11, 15, '#ffffff', flip ? 'right' : 'left');
  }

  function drawMeter(f, x, y, w, flip) {
    const frac = meterFraction(f);
    const ready = frac >= 1;
    ctx.fillStyle = 'rgba(10, 6, 16, 0.72)';
    rr(x - 3, y - 3, w + 6, 14, 5);
    ctx.fill();
    if (frac > 0) {
      const mw = w * frac;
      ctx.fillStyle = ready ? '#ffcf3d' : '#ff9a3d';
      if (flip) { rr(x + w - mw, y, mw, 8, 3); } else { rr(x, y, mw, 8, 3); }
      ctx.fill();
    }
    text(ready ? 'EMBER BURST READY' : 'EMBER', flip ? x + w : x, y + 22, 11, ready ? '#ffcf3d' : '#ffb37a', flip ? 'right' : 'left');
  }

  function drawPips(f, x, y, flip) {
    for (let i = 0; i < 2; i += 1) {
      const px = flip ? x - i * 26 : x + i * 26;
      ctx.beginPath();
      ctx.arc(px, y, 9, 0, Math.PI * 2);
      ctx.fillStyle = i < f.roundsWon ? '#ffcf3d' : 'rgba(255,255,255,0.25)';
      ctx.fill();
      ctx.strokeStyle = '#1a0e1a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawHud(world, time) {
    const [a, b] = world.fighters;
    // Names.
    text(a.def.name, 44, 30, 26, a.def.body, 'left');
    text(a.def.title.toUpperCase(), 44, 54, 12, '#ffd9c2', 'left');
    text(b.def.name, 1236, 30, 26, b.def.body, 'right');
    text(b.def.title.toUpperCase(), 1236, 54, 12, '#bfeeee', 'right');
    // Health bars.
    drawHealthBar(a, 44, 66, 470, false);
    drawHealthBar(b, 766, 66, 470, true);
    // Meters.
    drawMeter(a, 44, 102, 300, false);
    drawMeter(b, 936, 102, 300, true);
    // Round pips.
    drawPips(a, 60, 140, false);
    drawPips(b, 1220, 140, true);
    // Move ranges — the proof of distinct reach, printed once, on P1's
    // side. P2's side carries the win condition instead, next to the
    // round pips it explains — no info is printed twice.
    text('RANGE · JAB 82 · KICK 122 · SMASH 162 · BURST 214', 44, 158, 12, '#e8d8c8', 'left');
    text('FIRST TO 2 ROUNDS WINS', 1236, 158, 12, '#ffd9c2', 'right');
    // Timer badge.
    const seconds = Math.max(0, Math.ceil(world.timer));
    const urgent = seconds <= 10 && world.phase === 'fight';
    ctx.fillStyle = urgent && Math.floor(time * 4) % 2 === 0 ? '#ff2e4d' : 'rgba(10, 6, 16, 0.78)';
    ctx.beginPath();
    ctx.moveTo(640, 22);
    ctx.lineTo(688, 22);
    ctx.lineTo(700, 58);
    ctx.lineTo(688, 94);
    ctx.lineTo(640, 94);
    ctx.lineTo(592, 94);
    ctx.lineTo(580, 58);
    ctx.lineTo(592, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffcf3d';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(String(seconds), 640, 60, 40, '#ffffff');
    text(`ROUND ${world.round} / 3`, 640, 112, 12, '#ffd9c2');
    // Event feed (bottom-left, last 4 events).
    let fy = VIEW.height - 96;
    ctx.fillStyle = 'rgba(10, 6, 16, 0.55)';
    rr(16, fy - 14, 430, 96, 8);
    ctx.fill();
    const shown = world.events.slice(0, 4);
    shown.forEach((e, i) => {
      const color = e.tone === 'hit' ? '#ffb37a' : e.tone === 'win' ? '#ffcf3d' : e.tone === 'block' ? '#9fd8ff' : '#e8d8c8';
      ctx.globalAlpha = Math.max(0.55, 1 - i * 0.15 - Math.min(0.3, e.age * 0.08));
      text(e.text, 30, fy + 8 + i * 20, 13, color, 'left');
      ctx.globalAlpha = 1;
    });
    // Controls reminder (bottom-right).
    text('P1  A/D MOVE · W JUMP · S BLOCK · F/G/H STRIKES · R BURST', 1264, VIEW.height - 46, 12, '#d8c8d8', 'right');
    text('P2  ←/→ MOVE · ↑ JUMP · ↓ BLOCK · ,/.// STRIKES · SHIFT BURST', 1264, VIEW.height - 24, 12, '#d8c8d8', 'right');
  }

  function drawBanner(world, time) {
    const show = world.phase === 'intro' || world.phase === 'roundEnd' || world.phase === 'matchEnd'
      || (world.phase === 'fight' && world.phaseTime < 0.7);
    if (!show) return;
    const scale = world.phase === 'fight' ? 1 + (0.7 - world.phaseTime) * 0.25 : 1;
    ctx.save();
    ctx.translate(640, 300);
    ctx.scale(scale, scale);
    if (world.banner === 'K.O.!' || world.banner.endsWith('WINS!')) {
      ctx.fillStyle = 'rgba(10, 6, 16, 0.45)';
      ctx.fillRect(-640, -90, 1280, 180);
    }
    outlinedText(world.banner, 0, 0, world.banner === 'K.O.!' ? 110 : 72,
      world.banner === 'K.O.!' ? '#ffcf3d' : '#ffffff', '#1a0e1a');
    if (world.bannerSub) text(world.bannerSub, 0, 62, 20, '#ffd9c2');
    ctx.restore();
    if (world.phase === 'matchEnd' && world.phaseTime > 0.8) {
      text('PRESS ENTER FOR A REMATCH · ESC FOR THE MENU', 640, 420, 18, '#ffffff');
    }
  }

  // ---- screens ------------------------------------------------------------

  function drawTitle(world, time) {
    drawSky(time);
    drawSkyline(0.6, '#241433', 560, 7);
    drawSkyline(1, '#170d24', 600, 21);
    drawLanterns(time);
    drawRoof();
    // The two fighters facing off under the title.
    const [a, b] = world.fighters;
    const aSaved = { x: a.x, y: a.y, facing: a.facing, state: a.state };
    const bSaved = { x: b.x, y: b.y, facing: b.facing, state: b.state };
    a.x = 430; a.y = FLOOR_Y; a.facing = 1; a.state = 'idle';
    b.x = 850; b.y = FLOOR_Y; b.facing = -1; b.state = 'idle';
    drawFighter(a, time);
    drawFighter(b, time);
    a.x = aSaved.x; a.y = aSaved.y; a.facing = aSaved.facing; a.state = aSaved.state;
    b.x = bSaved.x; b.y = bSaved.y; b.facing = bSaved.facing; b.state = bSaved.state;
    drawParticles(world);

    ctx.fillStyle = 'rgba(10, 6, 16, 0.45)';
    ctx.fillRect(0, 0, VIEW.width, 210);
    outlinedText('EMBERFALL ARENA', 640, 84, 76, '#ffcf3d', '#1a0e1a');
    text('4 STRIKES · 3 ROUNDS · 1 CHAMPION', 640, 138, 22, '#ffffff');
    text('RAKA, THE EMBER FIST  —  VS  —  SORA, THE GALE BLADE', 640, 176, 16, '#ffd9c2');

    // Control cards.
    ctx.fillStyle = 'rgba(10, 6, 16, 0.72)';
    rr(300, 470, 320, 132, 10);
    ctx.fill();
    rr(660, 470, 320, 132, 10);
    ctx.fill();
    text('PLAYER 1 — RAKA', 460, 492, 16, '#ff5a3c');
    text('A / D  move      W  jump', 460, 520, 14, '#ffffff');
    text('S  block      F jab   G kick', 460, 544, 14, '#ffffff');
    text('H  Ember Smash      R  Burst', 460, 568, 14, '#ffffff');
    text('PLAYER 2 — SORA', 820, 492, 16, '#2dd4d4');
    text('← / →  move      ↑  jump', 820, 520, 14, '#ffffff');
    text('↓  block      , jab   . kick', 820, 544, 14, '#ffffff');
    text('/  Gale Smash    SHIFT  Burst', 820, 568, 14, '#ffffff');

    const blink = Math.floor(time * 1.6) % 2 === 0;
    if (blink) text('PRESS ENTER OR CLICK TO FIGHT', 640, 640, 20, '#ffcf3d');
    text('FIRST TO 2 ROUNDS · 60-SECOND ROUNDS · BLOCK CHIPS 1 · BURST AT FULL EMBER', 640, 676, 13, '#d8c8d8');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10, 6, 16, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    outlinedText('PAUSED', 640, 300, 72, '#ffffff', '#1a0e1a');
    text('P TO RESUME · ESC FOR THE MENU', 640, 380, 18, '#ffd9c2');
  }

  function draw(world, screen, time) {
    ctx.save();
    if (world.shake > 0) {
      ctx.translate((shake01(world.tick, 0) - 0.5) * world.shake, (shake01(world.tick, 1) - 0.5) * world.shake);
    }
    if (screen === SCREEN_TITLE) {
      drawTitle(world, time);
      ctx.restore();
      return;
    }
    drawSky(time);
    drawSkyline(0.6, '#241433', 560, 7);
    drawSkyline(1, '#170d24', 600, 21);
    drawLanterns(time);
    drawRoof();
    for (const f of world.fighters) drawFighter(f, time);
    drawParticles(world);
    drawHud(world, time);
    drawBanner(world, time);
    if (screen === SCREEN_PAUSED) drawPaused();
    ctx.restore();
  }

  return { draw };
}
