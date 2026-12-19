// Lantern Run - Sky Courier. A chase-view flight game: thread the glowing
// rings in order, mind fuel, hull, wind and the clock, then land on the
// strip. Keyboard and mouse both fly the plane; ?shot= states freeze rich
// deterministic scenes for screenshots.

import { LEVELS, buildRoute } from './world.js';
import { drawScene } from './render.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280;
const H = 720;
const audio = new FlightAudio();

const keys = new Set();
const mouse = { x: W / 2, y: H / 2, active: false, lastMove: -9 };

export const game = {
  mode: 'title', // title | help | flying | paused | won | lost
  levelIndex: 0,
  level: LEVELS[0],
  route: null,
  plane: null,
  score: 0,
  ringIndex: 0,
  hull: 100,
  fuel: 100,
  timeLeft: 0,
  elapsed: 0,
  popups: [],
  particles: [],
  message: '',
  messageT: 0,
  shake: 0,
  flash: 0,
  stall: false,
  windNow: 0,
  endReason: '',
  landingGrade: '',
  shot: null,
  muted: false,
  best: [0, 0, 0],
};

function freshPlane() {
  return {
    x: 0, y: 150, z: 0, heading: 0, bank: 0, pitch: 0,
    speed: 52, throttle: 0.62, vy: 0, prop: 0, invuln: 0,
  };
}

export function startRoute(index) {
  game.levelIndex = index;
  game.level = LEVELS[index];
  game.route = buildRoute(game.level);
  game.plane = freshPlane();
  game.score = 0;
  game.ringIndex = 0;
  game.hull = 100;
  game.fuel = 100;
  game.timeLeft = game.level.time;
  game.elapsed = 0;
  game.popups = [];
  game.particles = [];
  game.message = game.level.name + ' - follow the gold ring';
  game.messageT = 4;
  game.shake = 0;
  game.flash = 0;
  game.stall = false;
  game.endReason = '';
  game.landingGrade = '';
  game.warnedFuel = false;
  game.warnedHull = false;
  game.mode = 'flying';
  audio.ensure();
}

function popup(text, colour) {
  game.popups.push({ text, colour: colour || '#ffd76b', t: 0 });
  if (game.popups.length > 4) game.popups.shift();
}

function burst(x, y, z, colour, n) {
  for (let i = 0; i < (n || 22); i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 4 + Math.random() * 16;
    game.particles.push({
      x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 4,
      vz: (Math.random() - 0.5) * 10, t: 0, life: 0.9 + Math.random() * 0.7,
      colour,
    });
  }
}

function endRoute(won, reason, grade) {
  game.mode = won ? 'won' : 'lost';
  game.endReason = reason;
  game.landingGrade = grade || '';
  if (won) {
    const bonus = Math.round(game.timeLeft) * 5 + Math.round(game.hull) * 3;
    game.score += bonus;
    game.best[game.levelIndex] = Math.max(game.best[game.levelIndex], game.score);
  }
  audio.fanfare(won);
  audio.update(0, 0, false);
}

function damage(amount, why) {
  const p = game.plane;
  if (p.invuln > 0 || game.mode !== 'flying') return;
  game.hull = Math.max(0, game.hull - amount);
  p.invuln = 1.6;
  game.shake = 14;
  game.flash = 0.55;
  popup(why + '  hull -' + amount, '#ff8a7a');
  audio.thud();
  burst(p.x, p.y, p.z + 8, '#ffb36b', 26);
  if (game.hull <= 0) endRoute(false, 'The airframe gave up. The lanterns go dark.');
}

function checkRing(prevZ) {
  const p = game.plane;
  const ring = game.route.rings[game.ringIndex];
  if (!ring) return;
  const crossed = (prevZ - ring.z) * (p.z - ring.z) <= 0 && prevZ !== p.z;
  if (!crossed) return;
  const dx = p.x - ring.x;
  const dy = p.y - ring.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= ring.r) {
    ring.done = true;
    game.ringIndex += 1;
    const centred = dist <= ring.r * 0.35;
    const edge = !centred && dist > ring.r * 0.82;
    const pts = centred ? 350 : edge ? 260 : 200;
    game.score += pts;
    game.timeLeft += 8;
    popup((centred ? 'CENTRE! +' : edge ? 'Edge of the ring! +' : 'Ring clear +')
      + pts + '   +8s', centred ? '#ffe98a' : '#ffd76b');
    burst(ring.x, ring.y, ring.z, centred ? '#ffe98a' : '#ffb36b', 34);
    audio.ringChime(centred);
    if (game.ringIndex >= game.route.rings.length) {
      game.message = 'All rings clear - line up and land on the strip';
      game.messageT = 5;
    }
  } else if (dist <= ring.r * 2.6) {
    ring.missed += 1;
    game.timeLeft = Math.max(0, game.timeLeft - 4);
    popup('Missed the ring  -4s', '#ff8a7a');
  }
}

function checkPickupsAndHazards(dt) {
  const p = game.plane;
  const route = game.route;
  for (const lamp of route.lanterns) {
    if (lamp.taken) continue;
    const d = Math.hypot(p.x - lamp.x, p.y - lamp.y, p.z - lamp.z);
    if (d < 30) {
      lamp.taken = true;
      game.fuel = Math.min(100, game.fuel + 34);
      game.score += 120;
      popup('Fuel lantern +34   +120', '#9fe8a8');
      burst(lamp.x, lamp.y, lamp.z, '#9fe8a8', 24);
      audio.lanternPickup();
    }
  }
  for (const b of route.balloons) {
    const bx = b.x + Math.sin(game.elapsed * 0.24 + b.drift) * 26;
    if (Math.hypot(p.x - bx, p.y - b.y, p.z - b.z) < b.r + 7) {
      damage(18, 'Balloon strike!');
      p.y += 14;
    }
  }
  for (const t of route.towers) {
    if (Math.hypot(p.x - t.x, p.z - t.z) < 13 && p.y < t.h) {
      damage(24, 'Mast strike!');
      p.x += p.x < t.x ? -26 : 26;
    }
  }
  for (const f of route.flocks) {
    const fx = f.x + Math.sin(game.elapsed * 0.5 + f.phase) * 60;
    if (Math.hypot(p.x - fx, p.y - f.y, p.z - f.z) < 20) {
      damage(10, 'Bird strike!');
    }
  }
  void dt;
}

function checkGroundAndLanding() {
  const p = game.plane;
  if (p.y > 3) return;
  const rw = game.route.runway;
  const onStrip = Math.abs(p.x - rw.x) <= rw.width / 2 + 4 &&
    p.z >= rw.z - 30 && p.z <= rw.z + rw.length;
  const aligned = Math.abs(Math.sin(p.heading)) < 0.34 && Math.cos(p.heading) > 0;
  const gentle = p.vy > -15 && p.speed < 64;
  if (game.ringIndex >= game.route.rings.length && onStrip && aligned && gentle) {
    const grade = p.vy > -6 && p.speed < 50 ? 'Greaser - barely a bump'
      : p.vy > -10 ? 'Firm and tidy' : 'Heavy, but home';
    game.score += p.vy > -6 ? 600 : 400;
    endRoute(true, 'Touchdown on the home strip. The mail is delivered.', grade);
  } else if (onStrip && game.ringIndex < game.route.rings.length) {
    endRoute(false, 'You landed with rings still lit. The route is unfinished.');
  } else if (onStrip && !aligned) {
    endRoute(false, 'Sideways onto the strip. The gear folds.');
  } else if (onStrip && !gentle) {
    endRoute(false, 'Too fast, too steep. The strip runs out.');
  } else {
    endRoute(false, game.fuel <= 0
      ? 'Out of fuel, down in the fields.'
      : 'Into the terrain. Watch the altimeter.');
  }
}

function updateFlying(dt) {
  const p = game.plane;
  game.elapsed += dt;
  game.timeLeft -= dt;
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    endRoute(false, 'Dusk wins. The route timer ran out.');
    return;
  }

  // Controls: arrows / WASD pitch and roll, Shift/Ctrl or +/- throttle,
  // Space boost, mouse position steers when it has moved recently.
  let rollIn = 0;
  let pitchIn = 0;
  if (keys.has('arrowleft') || keys.has('a')) rollIn -= 1;
  if (keys.has('arrowright') || keys.has('d')) rollIn += 1;
  if (keys.has('arrowup') || keys.has('w')) pitchIn += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitchIn -= 1;
  const mouseFresh = game.elapsed - mouse.lastMove < 4 && mouse.active;
  if (mouseFresh && rollIn === 0 && pitchIn === 0) {
    rollIn = Math.max(-1, Math.min(1, (mouse.x - W / 2) / 330));
    pitchIn = Math.max(-1, Math.min(1, (H / 2 - mouse.y) / 240));
  }
  if (keys.has('shift') || keys.has('+') || keys.has('=')) p.throttle += dt * 0.55;
  if (keys.has('control') || keys.has('-') || keys.has('_')) p.throttle -= dt * 0.55;
  p.throttle = Math.max(0, Math.min(1, p.throttle));
  const boost = keys.has(' ') && game.fuel > 0;

  const targetBank = rollIn * 0.95;
  p.bank += (targetBank - p.bank) * Math.min(1, dt * 3.4);
  const targetPitch = pitchIn * 0.5;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6);

  // Wind: steady crosswind plus, on later routes, slow gusts.
  const gust = Math.sin(game.elapsed * 0.45 + p.z * 0.001) * game.level.gusts;
  game.windNow = game.level.wind + gust;

  // Speed chases throttle; climbing bleeds it, diving feeds it.
  const engine = game.fuel > 0 ? p.throttle : 0;
  const targetSpeed = 24 + engine * 52 + (boost ? 14 : 0);
  p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 0.55);
  p.speed -= Math.sin(p.pitch) * dt * 13;
  p.speed = Math.max(14, Math.min(92, p.speed));

  // Stall: slow and nose-high, the wing lets go and the nose drops.
  game.stall = p.speed < 31 && p.pitch > 0.12;
  if (game.stall) {
    p.pitch -= dt * 1.5;
    if (Math.floor(game.elapsed * 2) !== Math.floor((game.elapsed - dt) * 2)) {
      audio.stallWarn();
    }
  }

  p.heading += Math.sin(p.bank) * dt * (0.55 + p.speed / 160);
  p.vy = Math.sin(p.pitch) * p.speed * 0.62 - (game.stall ? 13 : 0)
    - (game.fuel <= 0 ? 5 : 0);
  const prevZ = p.z;
  p.x += Math.sin(p.heading) * p.speed * dt + game.windNow * dt * 0.55;
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 420);
  p.prop += dt * (6 + p.throttle * 46);
  p.invuln = Math.max(0, p.invuln - dt);

  game.fuel = Math.max(0, game.fuel - dt * (0.55 + p.throttle * 1.15 + (boost ? 1.6 : 0)));
  if (game.fuel <= 0 && !game.message.includes('fuel')) {
    game.message = 'Out of fuel - glide for a lantern or the strip';
    game.messageT = 4;
  }
  if (game.fuel < 22 && game.fuel > 0 && !game.warnedFuel) {
    game.warnedFuel = true;
    popup('Low fuel - hunt a green lantern', '#ffb36b');
  }
  if (game.hull < 30 && !game.warnedHull) {
    game.warnedHull = true;
    popup('Hull critical - fly gentle', '#ff8a7a');
  }
  // Exhaust puffs stream behind the cowling, denser under boost.
  if (Math.random() < dt * (boost ? 46 : 22)) {
    game.particles.push({
      x: p.x - Math.sin(p.heading) * 9, y: p.y - 1,
      z: p.z - Math.cos(p.heading) * 9,
      vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2,
      vz: (Math.random() - 0.5) * 3, t: 0, life: 0.8,
      colour: boost ? '#ffd76b' : '#e8e2d4',
    });
  }
  // Gusty routes buffet the airframe: small shakes the pilot must ride out.
  if (game.level.gusts > 0 && Math.abs(gust) > game.level.gusts * 0.82
      && Math.random() < dt * 2.2) {
    game.shake = Math.max(game.shake, 3.5);
    p.bank += (Math.random() - 0.5) * 0.05;
  }

  checkRing(prevZ);
  checkPickupsAndHazards(dt);
  checkGroundAndLanding();
  audio.update(p.throttle, p.speed * 1.94, true);
}

function updateFx(dt) {
  game.messageT = Math.max(0, game.messageT - dt);
  game.shake = Math.max(0, game.shake - dt * 26);
  game.flash = Math.max(0, game.flash - dt * 1.4);
  for (const pop of game.popups) pop.t += dt;
  game.popups = game.popups.filter((pop) => pop.t < 2.4);
  for (const pt of game.particles) {
    pt.t += dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 9 * dt;
  }
  game.particles = game.particles.filter((pt) => pt.t < pt.life);
}

// Deterministic frozen scenes for screenshots: rich, legible, no timing.
function applyShot(name) {
  game.shot = name;
  if (name === 'title') {
    startRoute(0);
    game.mode = 'title';
    const p = game.plane;
    p.x = -40; p.y = 168; p.z = 260; p.heading = 0.12; p.bank = -0.3;
    p.pitch = 0.06; p.speed = 57; p.throttle = 0.66; p.prop = 2.1;
    game.elapsed = 18;
    return;
  }
  if (name === 'rings') {
    startRoute(1);
    const ring = game.route.rings[2];
    game.ringIndex = 2;
    game.route.rings[0].done = true;
    game.route.rings[1].done = true;
    const p = game.plane;
    p.x = ring.x - 26; p.y = ring.y + 9; p.z = ring.z - 150;
    p.heading = 0.1; p.bank = 0.42; p.pitch = 0.04;
    p.speed = 61; p.throttle = 0.72; p.prop = 4.4;
    game.score = 1150; game.hull = 82; game.fuel = 57;
    game.timeLeft = 121; game.elapsed = 54;
    game.popups = [{ text: 'CENTRE! +350   +8s', colour: '#ffe98a', t: 0.5 }];
    game.message = '';
    game.mode = 'flying';
    return;
  }
  if (name === 'landing') {
    startRoute(2);
    for (const r of game.route.rings) r.done = true;
    game.ringIndex = game.route.rings.length;
    const rw = game.route.runway;
    const p = game.plane;
    p.x = rw.x + 14; p.y = 74; p.z = rw.z - 520;
    p.heading = -0.03; p.bank = 0.08; p.pitch = -0.14;
    p.speed = 41; p.throttle = 0.3; p.vy = -6; p.prop = 1.2;
    game.score = 3980; game.hull = 74; game.fuel = 31;
    game.timeLeft = 64; game.elapsed = 136;
    game.message = 'All rings clear - line up and land on the strip';
    game.messageT = 9;
    game.mode = 'flying';
    return;
  }
  // Default cover: dusk, banked, gold ring dead ahead, river below.
  startRoute(2);
  const ring = game.route.rings[4];
  for (let i = 0; i < 4; i++) game.route.rings[i].done = true;
  game.ringIndex = 4;
  const p = game.plane;
  p.x = ring.x - 34; p.y = ring.y + 14; p.z = ring.z - 300;
  p.heading = 0.16; p.bank = -0.38; p.pitch = 0.05;
  p.speed = 60; p.throttle = 0.74; p.prop = 3.3;
  game.score = 2450; game.hull = 86; game.fuel = 64;
  game.timeLeft = 98; game.elapsed = 102;
  game.message = '';
  game.mode = 'flying';
}

function onKey(e, down) {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
    e.preventDefault();
  }
  if (down) keys.add(k); else keys.delete(k);
  if (!down || game.shot) return;
  audio.ensure();
  if (k === 'm') game.muted = audio.toggleMute();
  if (game.mode === 'title' || game.mode === 'won' || game.mode === 'lost') {
    if (k === '1' || k === '2' || k === '3') startRoute(Number(k) - 1);
    else if (k === 'enter') startRoute(game.levelIndex);
    else if (k === 'h') game.mode = 'help';
  } else if (game.mode === 'help') {
    if (k === 'h' || k === 'enter' || k === 'escape') game.mode = 'title';
  } else if (game.mode === 'flying') {
    if (k === 'p' || k === 'escape') { game.mode = 'paused'; audio.update(0, 0, false); }
    else if (k === 'r') startRoute(game.levelIndex);
    else if (k === 'h') game.mode = 'help';
  } else if (game.mode === 'paused') {
    if (k === 'p' || k === 'enter' || k === 'escape') game.mode = 'flying';
    else if (k === 'r') startRoute(game.levelIndex);
  }
}

window.addEventListener('keydown', (e) => onKey(e, true));
window.addEventListener('keyup', (e) => onKey(e, false));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - rect.left) / rect.width * W;
  mouse.y = (e.clientY - rect.top) / rect.height * H;
  mouse.active = true;
  mouse.lastMove = game.elapsed;
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (game.shot) return;
  if (game.mode === 'title') {
    // Three route cards across the lower third.
    if (mouse.y > 470 && mouse.y < 610) {
      const idx = Math.floor((mouse.x - 190) / 300);
      if (idx >= 0 && idx < 3) { startRoute(idx); return; }
    }
    startRoute(game.levelIndex);
  } else if (game.mode === 'won' || game.mode === 'lost') {
    game.mode = 'title';
  } else if (game.mode === 'help') {
    game.mode = 'title';
  }
});

const params = new URLSearchParams(location.search);
const shotParam = params.get('shot');
if (shotParam) {
  applyShot(shotParam);
} else {
  game.level = LEVELS[0];
  game.route = buildRoute(game.level);
  game.plane = freshPlane();
  game.plane.y = 168; game.plane.z = 260; game.plane.bank = -0.3;
  game.elapsed = 18;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.shot) {
    if (game.mode === 'flying') updateFlying(dt);
    else if (game.mode === 'title' || game.mode === 'help') {
      game.elapsed += dt;
      game.plane.prop += dt * 22;
      game.plane.bank = Math.sin(game.elapsed * 0.4) * 0.32;
      game.plane.z += dt * 26;
      if (game.plane.z > 2400) game.plane.z = 200;
    }
    updateFx(dt);
  }
  drawScene(ctx, game, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
