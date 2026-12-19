// Lantern Run - renderer. Canvas 2D pseudo-3D chase view: layered sky and
// mountains, patchwork fields with a winding river, villages and woodland,
// glowing target rings, a lit runway, a detailed propeller plane, and a
// cockpit panel of round instruments under a big ALT / SPD / HDG readout.

import { cellHash, terrainCell, fieldColour, riverX, roadX } from './world.js';

const FOCAL = 640;

function projector(g, W, H) {
  const p = g.plane;
  const sinH = Math.sin(p.heading);
  const cosH = Math.cos(p.heading);
  const horizon = H * 0.40 + p.pitch * 190;
  const roll = -p.bank * 0.5;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  return function project(x, y, z) {
    const dx = x - p.x;
    const dz = z - p.z;
    const fwd = dx * sinH + dz * cosH;
    if (fwd < 6) return null;
    const right = dx * cosH - dz * sinH;
    let sx = W / 2 + (right / fwd) * FOCAL;
    let sy = horizon + ((p.y + 13 - y) / fwd) * FOCAL;
    const ox = sx - W / 2;
    const oy = sy - H / 2;
    sx = W / 2 + ox * cosR - oy * sinR;
    sy = H / 2 + ox * sinR + oy * cosR;
    return { x: sx, y: sy, s: FOCAL / fwd, fwd };
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, g, W, H) {
  const lv = g.level;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, lv.sky[0]);
  grad.addColorStop(0.45, lv.sky[1]);
  grad.addColorStop(0.78, lv.sky[2]);
  grad.addColorStop(1, lv.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Sun, fixed azimuth per route, with a soft halo.
  const p = g.plane;
  let diff = 0.55 - p.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const sx = W / 2 + diff * FOCAL;
  const sy = H * 0.30 + p.pitch * 190;
  if (sx > -160 && sx < W + 160) {
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
    halo.addColorStop(0, 'rgba(255,240,200,0.95)');
    halo.addColorStop(0.25, 'rgba(255,214,150,0.45)');
    halo.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.beginPath();
    ctx.arc(sx, sy, 34, 0, Math.PI * 2);
    ctx.fillStyle = lv.sun;
    ctx.fill();
  }
}

function mountainHeight(bearing, seed) {
  return Math.abs(Math.sin(bearing * 2.3 + seed)) * 0.55
    + Math.abs(Math.sin(bearing * 5.1 + seed * 2.7)) * 0.3
    + Math.abs(Math.sin(bearing * 11.3 + seed * 5.1)) * 0.15;
}

function drawMountains(ctx, g, W, H) {
  const lv = g.level;
  const p = g.plane;
  const horizon = H * 0.40 + p.pitch * 190;
  const layers = [
    { seed: 1.3, amp: 150 * lv.mountainH, colour: lv.mountain, alpha: 0.55, snow: true },
    { seed: 4.1, amp: 96 * lv.mountainH, colour: lv.mountain, alpha: 0.9, snow: true },
  ];
  for (const layer of layers) {
    ctx.beginPath();
    ctx.moveTo(-20, horizon + 4);
    const tops = [];
    for (let sx = -20; sx <= W + 20; sx += 16) {
      const bearing = p.heading + (sx - W / 2) / FOCAL;
      const hgt = 18 + mountainHeight(bearing, layer.seed) * layer.amp;
      tops.push({ x: sx, y: horizon + 4 - hgt, h: hgt });
      ctx.lineTo(sx, horizon + 4 - hgt);
    }
    ctx.lineTo(W + 20, horizon + 4);
    ctx.closePath();
    ctx.globalAlpha = layer.alpha;
    ctx.fillStyle = layer.colour;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (layer.snow) {
      ctx.fillStyle = lv.snow;
      ctx.globalAlpha = layer.alpha;
      for (let i = 1; i < tops.length - 1; i++) {
        const t = tops[i];
        if (t.h > layer.amp * 0.78 && t.y < tops[i - 1].y && t.y <= tops[i + 1].y) {
          ctx.beginPath();
          ctx.moveTo(t.x - 17, t.y + 20);
          ctx.lineTo(t.x, t.y);
          ctx.lineTo(t.x + 17, t.y + 20);
          ctx.lineTo(t.x + 6, t.y + 14);
          ctx.lineTo(t.x, t.y + 21);
          ctx.lineTo(t.x - 7, t.y + 13);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawClouds(ctx, g, project) {
  const p = g.plane;
  const baseIx = Math.floor(p.x / 520);
  const baseIz = Math.floor(p.z / 520);
  const clouds = [];
  for (let iz = baseIz - 1; iz < baseIz + 5; iz++) {
    for (let ix = baseIx - 3; ix < baseIx + 4; ix++) {
      const h = cellHash(ix * 7 + 31, iz * 13 + 7);
      if (h < 0.42) continue;
      const cx = ix * 520 + h * 380;
      const cz = iz * 520 + cellHash(ix, iz * 3) * 380;
      const cy = 300 + h * 130;
      const pt = project(cx, cy, cz);
      if (pt && pt.fwd > 120) clouds.push({ pt, h });
    }
  }
  clouds.sort((a, b) => b.pt.fwd - a.pt.fwd);
  for (const { pt, h } of clouds) {
    const wdt = 150 * pt.s * (0.7 + h);
    if (wdt < 6) continue;
    const warm = g.level.id === 2 ? '255,255,255' : '255,226,196';
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * wdt * 0.34;
      const oy = Math.sin(i * 1.7 + h * 9) * wdt * 0.08;
      const r = wdt * (0.30 - Math.abs(i - 2) * 0.045);
      const grad = ctx.createRadialGradient(pt.x + ox, pt.y + oy, 1, pt.x + ox, pt.y + oy, r);
      grad.addColorStop(0, 'rgba(' + warm + ',0.88)');
      grad.addColorStop(1, 'rgba(' + warm + ',0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x + ox, pt.y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTerrain(ctx, g, project) {
  const lv = g.level;
  const p = g.plane;
  const cell = 120;
  const iz0 = Math.floor((p.z - 160) / cell);
  const ix0 = Math.floor((p.x - 1250) / cell);
  // Far rows first so nearer fields paint over them.
  for (let iz = iz0 + 17; iz >= iz0; iz--) {
    for (let ix = ix0; ix < ix0 + 21; ix++) {
      const x0 = ix * cell;
      const z0 = iz * cell;
      const corners = [
        project(x0, 0, z0), project(x0 + cell, 0, z0),
        project(x0 + cell, 0, z0 + cell), project(x0, 0, z0 + cell),
      ];
      if (corners.some((c) => !c)) continue;
      const info = terrainCell(lv, ix, iz);
      let colour;
      if (info.kind === 'sea') colour = lv.water;
      else if (info.kind === 'river') colour = lv.water;
      else if (info.kind === 'sand') colour = '#e3cd96';
      else if (info.kind === 'bank') colour = '#8aa860';
      else if (info.kind === 'wood') colour = '#3f6b3a';
      else if (info.kind === 'village') colour = '#9a9a72';
      else colour = fieldColour(lv, info.h);
      poly(ctx, corners, colour);
      // Plough stripes on some fields, sparkle on water.
      const mid = corners[0];
      if (info.kind === 'field' && info.h > 0.45 && mid.fwd < 900) {
        ctx.strokeStyle = 'rgba(0,0,0,0.10)';
        ctx.lineWidth = Math.max(1, 3 * mid.s);
        for (let k = 1; k < 4; k++) {
          const a = project(x0 + cell * k / 4, 0, z0);
          const b = project(x0 + cell * k / 4, 0, z0 + cell);
          if (a && b) {
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      if ((info.kind === 'river' || info.kind === 'sea') && info.h > 0.35) {
        ctx.strokeStyle = lv.waterHi;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = Math.max(1, 2.4 * mid.s);
        const a = project(x0 + cell * info.h, 0, z0 + 18);
        const b = project(x0 + cell * info.h + 26, 0, z0 + cell - 18);
        if (a && b) {
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // Distance haze.
      const fogA = Math.min(0.62, Math.max(0, (mid.fwd - 500) / 2200));
      if (fogA > 0.02) {
        ctx.globalAlpha = fogA;
        poly(ctx, corners, lv.sky[2]);
        ctx.globalAlpha = 1;
      }
    }
  }
  drawRoad(ctx, g, project);
  drawSettlements(ctx, g, project);
}

function drawRoad(ctx, g, project) {
  const p = g.plane;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    let started = false;
    for (let dz = -60; dz <= 1700; dz += 85) {
      const z = p.z + dz;
      const pt = project(roadX(z), 0, z);
      if (!pt) { started = false; continue; }
      if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle = pass === 0 ? '#5c5648' : '#e8e0c8';
    ctx.lineWidth = pass === 0 ? 7 : 1.6;
    ctx.setLineDash(pass === 0 ? [] : [14, 18]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawSettlements(ctx, g, project) {
  const lv = g.level;
  const p = g.plane;
  const cell = 120;
  const iz0 = Math.floor((p.z - 60) / cell);
  const ix0 = Math.floor((p.x - 900) / cell);
  const items = [];
  for (let iz = iz0 + 10; iz >= iz0; iz--) {
    for (let ix = ix0; ix < ix0 + 16; ix++) {
      const info = terrainCell(lv, ix, iz);
      if (info.kind !== 'village' && info.kind !== 'wood') continue;
      const n = info.kind === 'village' ? 5 : 7;
      for (let i = 0; i < n; i++) {
        const hx = cellHash(ix * 31 + i, iz * 17);
        const hz = cellHash(ix * 13, iz * 29 + i);
        const wx = ix * cell + 14 + hx * (cell - 28);
        const wz = iz * cell + 14 + hz * (cell - 28);
        const pt = project(wx, 0, wz);
        if (pt && pt.fwd < 1150) items.push({ pt, kind: info.kind, h: hx });
      }
    }
  }
  items.sort((a, b) => b.pt.fwd - a.pt.fwd);
  for (const { pt, kind, h } of items) {
    const s = pt.s;
    if (kind === 'wood') {
      const th = 15 * s;
      if (th < 2) continue;
      ctx.strokeStyle = '#4a3826';
      ctx.lineWidth = Math.max(1, 1.6 * s);
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x, pt.y - th * 0.4); ctx.stroke();
      ctx.fillStyle = h > 0.5 ? '#2f5c33' : '#3c7038';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - th * 0.72, th * 0.42, 0, Math.PI * 2);
      ctx.arc(pt.x - th * 0.3, pt.y - th * 0.5, th * 0.3, 0, Math.PI * 2);
      ctx.arc(pt.x + th * 0.3, pt.y - th * 0.52, th * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const wdt = 17 * s;
      const hgt = 10 * s;
      if (wdt < 3) continue;
      ctx.fillStyle = h > 0.5 ? '#e8dcc4' : '#d8c8ac';
      ctx.fillRect(pt.x - wdt / 2, pt.y - hgt, wdt, hgt);
      ctx.fillStyle = h > 0.4 ? '#a34a38' : '#7a4a3a';
      ctx.beginPath();
      ctx.moveTo(pt.x - wdt * 0.62, pt.y - hgt);
      ctx.lineTo(pt.x, pt.y - hgt - wdt * 0.42);
      ctx.lineTo(pt.x + wdt * 0.62, pt.y - hgt);
      ctx.closePath();
      ctx.fill();
      if (wdt > 9) {
        ctx.fillStyle = '#ffd76b';
        ctx.fillRect(pt.x - wdt * 0.28, pt.y - hgt * 0.66, wdt * 0.16, hgt * 0.3);
        ctx.fillRect(pt.x + wdt * 0.14, pt.y - hgt * 0.66, wdt * 0.16, hgt * 0.3);
      }
    }
  }
}

function drawRunway(ctx, g, project) {
  const rw = g.route.runway;
  const hw = rw.width / 2;
  const corners = [
    project(rw.x - hw, 0, rw.z), project(rw.x + hw, 0, rw.z),
    project(rw.x + hw, 0, rw.z + rw.length), project(rw.x - hw, 0, rw.z + rw.length),
  ];
  if (corners.some((c) => !c)) return;
  poly(ctx, corners, '#3c4048');
  // Threshold piano keys.
  ctx.fillStyle = '#f2f2ea';
  for (let i = 0; i < 6; i++) {
    const x0 = rw.x - hw + 4 + i * (rw.width - 8) / 6;
    const quad = [
      project(x0, 0, rw.z + 6), project(x0 + 4.4, 0, rw.z + 6),
      project(x0 + 4.4, 0, rw.z + 44), project(x0, 0, rw.z + 44),
    ];
    if (quad.every(Boolean)) poly(ctx, quad, '#f2f2ea');
  }
  // Centreline dashes and edge lines.
  for (let z = rw.z + 70; z < rw.z + rw.length - 30; z += 62) {
    const quad = [
      project(rw.x - 1.1, 0, z), project(rw.x + 1.1, 0, z),
      project(rw.x + 1.1, 0, z + 32), project(rw.x - 1.1, 0, z + 32),
    ];
    if (quad.every(Boolean)) poly(ctx, quad, '#f2f2ea');
  }
  // Approach light gantry row leading to the threshold, plus edge lights.
  const blink = Math.floor(g.elapsed * 2) % 5;
  for (let i = 0; i < 6; i++) {
    const z = rw.z - 40 - i * 55;
    const pt = project(rw.x, 3, z);
    if (!pt) continue;
    const r = Math.max(1.6, 3.2 * pt.s);
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r * 2.6, 0, Math.PI * 2);
    ctx.fillStyle = i === blink ? 'rgba(255,255,255,0.85)' : 'rgba(255,240,200,0.35)';
    ctx.fill();
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8'; ctx.fill();
  }
  for (let z = rw.z; z <= rw.z + rw.length; z += 58) {
    for (const side of [-1, 1]) {
      const pt = project(rw.x + side * (hw + 3), 1.5, z);
      if (!pt) continue;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1.2, 2.2 * pt.s), 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a8';
      ctx.fill();
    }
  }
  // PAPI lights beside the threshold.
  for (let i = 0; i < 4; i++) {
    const pt = project(rw.x - hw - 12 - i * 5, 2, rw.z + 90);
    if (!pt) continue;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.6, 3 * pt.s), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? '#ff5a4a' : '#ffffff';
    ctx.fill();
  }
}

const BALLOON_COLOURS = [
  ['#d94f4f', '#f6e3c5'], ['#3e7fb8', '#f6e3c5'], ['#e8a13a', '#7a3a5c'],
  ['#4da364', '#f6e3c5'], ['#7a5fb0', '#ffd76b'],
];

function drawHazards(ctx, g, project) {
  const route = g.route;
  const items = [];
  for (const b of route.balloons) {
    const bx = b.x + Math.sin(g.elapsed * 0.24 + b.drift) * 26;
    const pt = project(bx, b.y, b.z);
    if (pt) items.push({ kind: 'balloon', pt, b });
  }
  for (const t of route.towers) {
    const pt = project(t.x, 0, t.z);
    if (pt) items.push({ kind: 'tower', pt, t });
  }
  for (const f of route.flocks) {
    const fx = f.x + Math.sin(g.elapsed * 0.5 + f.phase) * 60;
    const pt = project(fx, f.y, f.z);
    if (pt) items.push({ kind: 'flock', pt, f });
  }
  for (const lamp of route.lanterns) {
    if (lamp.taken) continue;
    const pt = project(lamp.x, lamp.y, lamp.z);
    if (pt) items.push({ kind: 'lantern', pt, lamp });
  }
  items.sort((a, b) => b.pt.fwd - a.pt.fwd);
  for (const item of items) {
    const { pt } = item;
    if (item.kind === 'balloon') {
      const r = item.b.r * pt.s;
      if (r < 2) continue;
      const [c1, c2] = BALLOON_COLOURS[item.b.hue];
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, r * Math.abs(Math.cos(i * Math.PI / 6)) + r * 0.12,
          r * 1.12, 0, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 ? c1 : c2;
        ctx.globalAlpha = i === 0 ? 1 : 0.85;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(40,30,20,0.8)';
      ctx.lineWidth = Math.max(1, 1.2 * pt.s);
      ctx.beginPath();
      ctx.moveTo(pt.x - r * 0.4, pt.y + r * 0.95);
      ctx.lineTo(pt.x - r * 0.22, pt.y + r * 1.5);
      ctx.moveTo(pt.x + r * 0.4, pt.y + r * 0.95);
      ctx.lineTo(pt.x + r * 0.22, pt.y + r * 1.5);
      ctx.stroke();
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(pt.x - r * 0.26, pt.y + r * 1.48, r * 0.52, r * 0.4);
    } else if (item.kind === 'tower') {
      const top = project(item.t.x, item.t.h, item.t.z);
      if (!top) continue;
      const wBase = 9 * pt.s;
      const wTop = 2.4 * pt.s;
      ctx.strokeStyle = '#4c4c55';
      ctx.lineWidth = Math.max(1, 1.8 * pt.s);
      ctx.beginPath();
      ctx.moveTo(pt.x - wBase, pt.y); ctx.lineTo(top.x - wTop, top.y);
      ctx.moveTo(pt.x + wBase, pt.y); ctx.lineTo(top.x + wTop, top.y);
      const segs = 6;
      for (let i = 0; i <= segs; i++) {
        const yy = pt.y + (top.y - pt.y) * i / segs;
        const ww = wBase + (wTop - wBase) * i / segs;
        ctx.moveTo(pt.x - ww, yy); ctx.lineTo(pt.x + ww, yy);
        if (i < segs) {
          const y2 = pt.y + (top.y - pt.y) * (i + 1) / segs;
          const w2 = wBase + (wTop - wBase) * (i + 1) / segs;
          ctx.moveTo(pt.x - ww, yy); ctx.lineTo(pt.x + w2, y2);
          ctx.moveTo(pt.x + ww, yy); ctx.lineTo(pt.x - w2, y2);
        }
      }
      ctx.stroke();
      const on = Math.sin(g.elapsed * 3.2) > 0;
      ctx.beginPath();
      ctx.arc(top.x, top.y - 3 * pt.s, Math.max(1.8, 3.4 * pt.s), 0, Math.PI * 2);
      ctx.fillStyle = on ? '#ff4a3a' : '#7a2a24';
      ctx.fill();
      if (on) {
        ctx.beginPath();
        ctx.arc(top.x, top.y - 3 * pt.s, Math.max(4, 9 * pt.s), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,74,58,0.25)';
        ctx.fill();
      }
    } else if (item.kind === 'flock') {
      const s = pt.s;
      ctx.strokeStyle = '#26303c';
      ctx.lineWidth = Math.max(1, 1.7 * s);
      ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const ox = (i - 3) * 13 * s;
        const oy = Math.abs(i - 3) * 6 * s;
        const flap = Math.sin(g.elapsed * 9 + i * 1.3 + item.f.phase) * 4.5 * s;
        const bx = pt.x + ox;
        const by = pt.y + oy;
        ctx.beginPath();
        ctx.moveTo(bx - 7 * s, by - flap);
        ctx.quadraticCurveTo(bx, by + 2.4 * s, bx + 7 * s, by - flap);
        ctx.stroke();
      }
    } else {
      const bob = Math.sin(g.elapsed * 2 + item.lamp.z) * 3;
      const r = Math.max(2.4, 6.5 * pt.s);
      const halo = ctx.createRadialGradient(pt.x, pt.y + bob, 1, pt.x, pt.y + bob, r * 4.4);
      halo.addColorStop(0, 'rgba(159,232,168,0.85)');
      halo.addColorStop(1, 'rgba(159,232,168,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(pt.x, pt.y + bob, r * 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c9ffd2';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y + bob, r * 0.72, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f7a4a';
      ctx.fillRect(pt.x - r * 0.5, pt.y + bob - r * 1.18, r, r * 0.24);
      ctx.fillRect(pt.x - r * 0.5, pt.y + bob + r * 0.94, r, r * 0.24);
    }
  }
}

function drawRings(ctx, g, project) {
  const rings = g.route.rings;
  const order = rings.map((r, i) => i).reverse();
  for (const i of order) {
    const ring = rings[i];
    if (ring.done) continue;
    const pt = project(ring.x, ring.y, ring.z);
    if (!pt) continue;
    const isNext = i === g.ringIndex;
    const squash = Math.max(0.22, Math.abs(Math.cos(g.plane.heading)));
    const rx = ring.r * pt.s * squash;
    const ry = ring.r * pt.s;
    if (rx < 2) continue;
    const pulse = isNext ? 1 + Math.sin(g.elapsed * 4) * 0.03 : 1;
    // Light pillar so the next ring reads from far away.
    if (isNext) {
      const grad = ctx.createLinearGradient(0, pt.y - ry * 2.6, 0, pt.y + ry);
      grad.addColorStop(0, 'rgba(255,215,107,0)');
      grad.addColorStop(1, 'rgba(255,215,107,0.20)');
      ctx.fillStyle = grad;
      ctx.fillRect(pt.x - rx * 0.16, pt.y - ry * 2.6, rx * 0.32, ry * 3.6);
    }
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
    ctx.fillStyle = isNext ? 'rgba(255,215,107,0.10)' : 'rgba(110,220,220,0.05)';
    ctx.fill();
    const passes = [
      [Math.max(5, 13 * pt.s), isNext ? 'rgba(255,170,60,0.35)' : 'rgba(80,180,190,0.22)'],
      [Math.max(2.4, 6.5 * pt.s), isNext ? '#ffb84a' : '#5fb8c4'],
      [Math.max(1.2, 2.6 * pt.s), isNext ? '#fff0bc' : '#c8f2f2'],
    ];
    for (const [width, colour] of passes) {
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    // Chevrons marching around the next ring.
    if (isNext && rx > 26) {
      ctx.fillStyle = '#ffe98a';
      for (let k = 0; k < 8; k++) {
        const a = g.elapsed * 1.4 + k * Math.PI / 4;
        const cxp = pt.x + Math.cos(a) * rx * pulse;
        const cyp = pt.y + Math.sin(a) * ry * pulse;
        ctx.beginPath();
        ctx.arc(cxp, cyp, Math.max(2, 3.6 * pt.s), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = '700 ' + Math.max(13, Math.min(30, 17 * pt.s)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff3c4';
      ctx.fillText(String(i + 1), pt.x, pt.y - ry * pulse - 12);
    }
  }
}

function drawParticles(ctx, g, project) {
  for (const pt of g.particles) {
    const sp = project(pt.x, pt.y, pt.z);
    if (!sp) continue;
    ctx.globalAlpha = Math.max(0, 1 - pt.t / pt.life);
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, Math.max(1.4, 3.4 * sp.s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The hero: a detailed little mail plane seen from behind and above.
function drawPlane(ctx, g, W, H) {
  const p = g.plane;
  const cx = W / 2;
  const cy = H * 0.66 + Math.sin(g.elapsed * 2.1) * 3;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank * 0.82);
  const blink = Math.sin(g.elapsed * 6) > 0.55;
  // Tailplane and fin first, behind the fuselage.
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath();
  ctx.moveTo(-58, 26); ctx.lineTo(-14, 12); ctx.lineTo(14, 12); ctx.lineTo(58, 26);
  ctx.lineTo(52, 36); ctx.lineTo(-52, 36); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.moveTo(-4, 14); ctx.lineTo(0, -34); ctx.lineTo(10, -30); ctx.lineTo(8, 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath();
  ctx.moveTo(0, -34); ctx.lineTo(10, -30); ctx.lineTo(9, -14); ctx.lineTo(1, -16);
  ctx.closePath(); ctx.fill();
  // Main wings with slight dihedral, cream tops, red tips, roundels.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, side * 190, 0);
    grad.addColorStop(0, '#f2ead8');
    grad.addColorStop(0.78, '#e3d5b8');
    grad.addColorStop(1, '#c94f3d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 12, -6);
    ctx.lineTo(side * 196, 16);
    ctx.quadraticCurveTo(side * 208, 20, side * 202, 30);
    ctx.lineTo(side * 16, 26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,50,0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 60, 2); ctx.lineTo(side * 62, 25);
    ctx.moveTo(side * 118, 9); ctx.lineTo(side * 118, 27);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 152, 20, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#2e5f8a'; ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 152, 20, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#f2ead8'; ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 152, 20, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#c94f3d'; ctx.fill();
    // Nav light: red port, green starboard.
    ctx.beginPath();
    ctx.arc(side * 202, 25, blink ? 5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff4a3a' : '#3aff7a';
    ctx.fill();
    if (blink) {
      ctx.beginPath();
      ctx.arc(side * 202, 25, 12, 0, Math.PI * 2);
      ctx.fillStyle = side < 0 ? 'rgba(255,74,58,0.28)' : 'rgba(58,255,122,0.28)';
      ctx.fill();
    }
    // Wing struts down to the fuselage.
    ctx.strokeStyle = '#8a7a5c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 96, 22); ctx.lineTo(side * 14, 44);
    ctx.stroke();
  }
  // Fuselage: tapered body, cream with a red cheatline.
  const body = ctx.createLinearGradient(-26, 0, 26, 0);
  body.addColorStop(0, '#c9b995');
  body.addColorStop(0.5, '#f6efdd');
  body.addColorStop(1, '#b8a67f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(24, -40, 25, 2);
  ctx.quadraticCurveTo(24, 38, 10, 52);
  ctx.lineTo(-10, 52);
  ctx.quadraticCurveTo(-24, 38, -25, 2);
  ctx.quadraticCurveTo(-24, -40, 0, -64);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath();
  ctx.moveTo(-24, 20); ctx.lineTo(24, 20); ctx.lineTo(19, 34); ctx.lineTo(-19, 34);
  ctx.closePath(); ctx.fill();
  // Lit canopy with the pilot's head and a glass highlight.
  const glass = ctx.createLinearGradient(-14, -46, 14, -8);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.55, '#4a7a96');
  glass.addColorStop(1, '#2c4a63');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -26, 15, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(0, -22, 6.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a4a2c';
  ctx.beginPath(); ctx.arc(0, -25, 6.6, Math.PI, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-9, -42); ctx.quadraticCurveTo(-13, -26, -8, -12);
  ctx.stroke();
  // Engine cowling and spinning propeller blur.
  ctx.fillStyle = '#8a3a2e';
  ctx.beginPath();
  ctx.ellipse(0, -60, 17, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -66);
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,36,32,0.20)';
  ctx.fill();
  ctx.rotate(p.prop);
  ctx.fillStyle = 'rgba(52,44,38,0.85)';
  for (const a of [0, Math.PI]) {
    ctx.save(); ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(34, 0, 34, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd76b';
    ctx.beginPath();
    ctx.ellipse(63, 0, 6, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(52,44,38,0.85)';
  }
  ctx.restore();
  ctx.fillStyle = '#3c3630';
  ctx.beginPath(); ctx.arc(0, -66, 6, 0, Math.PI * 2); ctx.fill();
  // Fixed gear legs and spats.
  ctx.strokeStyle = '#5c5648';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12, 34); ctx.lineTo(side * 34, 58);
    ctx.stroke();
    ctx.fillStyle = '#c94f3d';
    ctx.beginPath();
    ctx.ellipse(side * 36, 62, 9, 13, side * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(12,20,32,' + (alpha || 0.72) + ')';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,107,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function gauge(ctx, cx, cy, r, label) {
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#2c3440'; ctx.fill();
  ctx.strokeStyle = '#8a94a4'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10161f'; ctx.fill();
  ctx.fillStyle = '#c8d4e2';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r - 9);
}

function needle(ctx, cx, cy, r, angle, colour) {
  ctx.strokeStyle = colour || '#ffd76b';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.82, cy + Math.sin(angle) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath(); ctx.arc(cx, cy, 4.4, 0, Math.PI * 2); ctx.fill();
}

function drawInstruments(ctx, g, W, H) {
  const p = g.plane;
  const knots = p.speed * 1.94;
  const feet = Math.max(0, p.y * 3.281);
  panel(ctx, W / 2 - 252, H - 118, 504, 108, 0.78);
  // Airspeed indicator with green arc and red line.
  const ax = W / 2 - 168;
  const ay = H - 64;
  gauge(ctx, ax, ay, 44, 'KNOTS');
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#4da364';
  ctx.beginPath(); ctx.arc(ax, ay, 37, Math.PI * 0.95, Math.PI * 1.95); ctx.stroke();
  ctx.strokeStyle = '#d94f4f';
  ctx.beginPath(); ctx.arc(ax, ay, 37, Math.PI * 1.95, Math.PI * 2.08); ctx.stroke();
  ctx.fillStyle = '#e8eef4';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let v = 0; v <= 160; v += 40) {
    const a = Math.PI * 0.75 + (v / 180) * Math.PI * 1.5;
    ctx.fillText(String(v), ax + Math.cos(a) * 28, ay + Math.sin(a) * 28 + 4);
  }
  needle(ctx, ax, ay, 40, Math.PI * 0.75 + Math.min(180, knots) / 180 * Math.PI * 1.5);
  // Attitude indicator: horizon ball rolls and pitches with the plane.
  const tx = W / 2;
  const ty = H - 64;
  gauge(ctx, tx, ty, 44, 'ATTITUDE');
  ctx.save();
  ctx.beginPath(); ctx.arc(tx, ty, 41, 0, Math.PI * 2); ctx.clip();
  ctx.translate(tx, ty);
  ctx.rotate(-p.bank);
  const pitchPx = p.pitch * 52;
  ctx.fillStyle = '#3e7fb8';
  ctx.fillRect(-60, -60 + pitchPx, 120, 60);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(-60, pitchPx, 120, 60);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-60, pitchPx); ctx.lineTo(60, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(tx - 26, ty); ctx.lineTo(tx - 9, ty); ctx.lineTo(tx, ty + 6);
  ctx.lineTo(tx + 9, ty); ctx.lineTo(tx + 26, ty);
  ctx.stroke();
  // Altimeter: long needle hundreds, short needle thousands.
  const lx = W / 2 + 168;
  const ly = H - 64;
  gauge(ctx, lx, ly, 44, 'ALT FT');
  ctx.fillStyle = '#e8eef4';
  ctx.font = '700 13px system-ui, sans-serif';
  for (let v = 0; v < 10; v++) {
    const a = -Math.PI / 2 + v * Math.PI / 5;
    ctx.fillText(String(v), lx + Math.cos(a) * 30, ly + Math.sin(a) * 30 + 4);
  }
  needle(ctx, lx, ly, 40, -Math.PI / 2 + (feet % 1000) / 1000 * Math.PI * 2);
  needle(ctx, lx, ly, 26, -Math.PI / 2 + (feet % 10000) / 10000 * Math.PI * 2, '#9fd8ff');
  // Throttle lever and vertical-speed readout at the panel edges.
  ctx.fillStyle = '#c8d4e2';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THR', W / 2 - 232, H - 96);
  ctx.fillStyle = '#26303c';
  ctx.fillRect(W / 2 - 238, H - 90, 12, 62);
  ctx.fillStyle = '#ffb84a';
  ctx.fillRect(W / 2 - 238, H - 28 - p.throttle * 62, 12, p.throttle * 62);
  const fpm = Math.round(p.vy * 197);
  ctx.fillStyle = fpm >= 0 ? '#9fe8a8' : '#ffb36b';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText((fpm >= 0 ? '+' : '') + fpm, W / 2 + 232, H - 70);
  ctx.fillStyle = '#c8d4e2';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('FT/MIN', W / 2 + 232, H - 52);
}

function bar(ctx, x, y, w, frac, colour, label, value) {
  ctx.fillStyle = 'rgba(12,20,32,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 26, 8); ctx.fill();
  ctx.fillStyle = '#26303c';
  ctx.beginPath(); ctx.roundRect(x + 62, y + 7, w - 118, 12, 6); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x + 62, y + 7, Math.max(0, (w - 118) * Math.min(1, frac)), 12, 6);
  ctx.fill();
  ctx.fillStyle = '#e8eef4';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 10, y + 18);
  ctx.textAlign = 'right';
  ctx.fillText(value, x + w - 10, y + 18);
}

function drawHud(ctx, g, W, H, project) {
  const p = g.plane;
  const knots = Math.round(p.speed * 1.94);
  const feet = Math.round(Math.max(0, p.y * 3.281));
  let hdg = Math.round(((p.heading * 180 / Math.PI) % 360 + 360) % 360);
  if (hdg === 0) hdg = 360;
  // Big flight readout, top left.
  panel(ctx, 18, 16, 252, 104, 0.72);
  ctx.textAlign = 'left';
  const rows = [
    ['ALT', feet.toLocaleString('en-US') + ' ft'],
    ['SPD', knots + ' kt'],
    ['HDG', String(hdg).padStart(3, '0') + ' deg'],
  ];
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(label, 34, 48 + i * 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 27px system-ui, sans-serif';
    ctx.fillText(value, 92, 50 + i * 32);
  });
  // Compass strip, top centre.
  panel(ctx, W / 2 - 190, 14, 380, 44, 0.66);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(W / 2 - 182, 18, 364, 36, 8); ctx.clip();
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const x = W / 2 + d * 3.1;
    const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    ctx.fillStyle = names[deg] ? '#ffd76b' : '#c8d4e2';
    ctx.fillText(names[deg] || String(deg / 10), x, 42);
    ctx.fillRect(x - 1, 46, 2, 6);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 14); ctx.lineTo(W / 2 + 8, 14); ctx.lineTo(W / 2, 26);
  ctx.closePath(); ctx.fill();
  // Score block, top right.
  panel(ctx, W - 270, 16, 252, 104, 0.72);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('SCORE', W - 150, 40);
  ctx.fillText('RINGS', W - 150, 70);
  ctx.fillText('TIME', W - 150, 100);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(g.score.toLocaleString('en-US'), W - 36, 42);
  ctx.fillText(g.ringIndex + ' / ' + g.route.rings.length, W - 36, 72);
  const t = Math.max(0, Math.ceil(g.timeLeft));
  ctx.fillStyle = t < 25 ? '#ff8a7a' : '#ffffff';
  ctx.fillText(Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), W - 36, 102);
  // Hull and fuel bars, lower left; wind and target, lower right.
  bar(ctx, 18, H - 92, 252, g.hull / 100, g.hull > 35 ? '#4da364' : '#d94f4f',
    'HULL', Math.round(g.hull) + '%');
  bar(ctx, 18, H - 58, 252, g.fuel / 100, g.fuel > 25 ? '#e8a13a' : '#d94f4f',
    'FUEL', Math.round(g.fuel) + '%');
  panel(ctx, W - 270, H - 92, 252, 66, 0.72);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('WIND', W - 254, H - 66);
  ctx.fillText('NEXT', W - 254, H - 40);
  const target = g.ringIndex < g.route.rings.length
    ? g.route.rings[g.ringIndex] : g.route.runway;
  const dist = Math.round(Math.hypot(target.x - p.x, target.z - p.z));
  const bearing = Math.atan2(target.x - p.x, target.z - p.z);
  let rel = bearing - p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  ctx.save();
  ctx.translate(W - 196, H - 70);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 3); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(Math.abs(Math.round(g.windNow)) + ' kt ' + (g.windNow >= 0 ? 'E' : 'W'),
    W - 172, H - 64);
  ctx.fillText((g.ringIndex < g.route.rings.length ? 'Ring ' + (g.ringIndex + 1) : 'Runway')
    + '  ' + dist + ' m', W - 172, H - 38);
  drawInstruments(ctx, g, W, H);
  if (g.ringIndex >= g.route.rings.length && g.mode === 'flying') {
    drawLandingGuidance(ctx, g, W, H);
  }
  // Centre messages, warnings and score popups.
  ctx.textAlign = 'center';
  if (g.messageT > 0 && g.message) {
    panel(ctx, W / 2 - 330, 72, 660, 42, 0.62);
    ctx.fillStyle = '#fff3c4';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(g.message, W / 2, 100);
  }
  if (g.stall && g.mode === 'flying') {
    ctx.fillStyle = Math.sin(g.elapsed * 10) > 0 ? '#ff5a4a' : '#ffb36b';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('STALL - NOSE DOWN, ADD POWER', W / 2, 168);
  }
  g.popups.forEach((pop, i) => {
    const rise = pop.t * 34;
    ctx.globalAlpha = Math.max(0, 1 - pop.t / 2.4);
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillStyle = pop.colour;
    ctx.strokeStyle = 'rgba(20,16,8,0.8)';
    ctx.lineWidth = 5;
    const y = H * 0.34 - rise - i * 6;
    ctx.strokeText(pop.text, W / 2, y);
    ctx.fillText(pop.text, W / 2, y);
    ctx.globalAlpha = 1;
  });
  void project;
}

// Final-approach guidance once the rings are done: a localiser needle for
// strip alignment, a glidepath needle for height, and a speed gate call.
function drawLandingGuidance(ctx, g, W, H) {
  const p = g.plane;
  const rw = g.route.runway;
  const range = Math.max(1, rw.z + 120 - p.z);
  const idealY = Math.max(4, range * 0.13);
  const glideErr = Math.max(-1, Math.min(1, (p.y - idealY) / 55));
  const localErr = Math.max(-1, Math.min(1, (p.x - rw.x) / 90));
  const knots = p.speed * 1.94;
  ctx.save();
  ctx.translate(-W / 2 + 196, -330); // seat the panel left, clear of the plane
  panel(ctx, W / 2 - 170, H - 218, 340, 86, 0.72);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76b';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('LANDING GUIDANCE', W / 2, H - 192);
  // Localiser: needle right means the strip is to your right.
  ctx.strokeStyle = '#5c6a7a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 120, H - 166); ctx.lineTo(W / 2 + 120, H - 166);
  ctx.moveTo(W / 2, H - 176); ctx.lineTo(W / 2, H - 156);
  ctx.stroke();
  ctx.fillStyle = Math.abs(localErr) < 0.18 ? '#9fe8a8' : '#ffb36b';
  ctx.beginPath();
  ctx.arc(W / 2 - localErr * 105, H - 166, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c8d4e2';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('ALIGN', W / 2 - 140, H - 162);
  // Glidepath: needle up means you are high.
  ctx.strokeStyle = '#5c6a7a';
  ctx.beginPath();
  ctx.moveTo(W / 2 + 140, H - 206); ctx.lineTo(W / 2 + 140, H - 146);
  ctx.moveTo(W / 2 + 130, H - 176); ctx.lineTo(W / 2 + 150, H - 176);
  ctx.stroke();
  ctx.fillStyle = Math.abs(glideErr) < 0.25 ? '#9fe8a8' : '#ffb36b';
  ctx.beginPath();
  ctx.arc(W / 2 + 140, H - 176 - glideErr * 26, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = knots < 124 ? '#9fe8a8' : '#ff8a7a';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(knots < 124 ? 'SPEED OK ' + Math.round(knots) + ' kt'
    : 'TOO FAST ' + Math.round(knots) + ' kt - throttle back', W / 2 - 12, H - 140);
  ctx.restore();
}

function centredPanel(ctx, W, H, w, h) {
  ctx.fillStyle = 'rgba(8,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - w / 2, H / 2 - h / 2, w, h, 0.9);
}

function drawTitle(ctx, g, W, H) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  grad.addColorStop(0, 'rgba(10,18,36,0.72)');
  grad.addColorStop(1, 'rgba(10,18,36,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H * 0.55);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76b';
  ctx.font = '900 84px Georgia, serif';
  ctx.strokeStyle = 'rgba(40,24,8,0.85)';
  ctx.lineWidth = 8;
  ctx.strokeText('LANTERN RUN', W / 2, 118);
  ctx.fillText('LANTERN RUN', W / 2, 118);
  ctx.fillStyle = '#fff3c4';
  ctx.font = '700 27px system-ui, sans-serif';
  ctx.fillText('S K Y   C O U R I E R', W / 2, 160);
  ctx.fillStyle = '#e8eef4';
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillText('Thread every gold ring, guard your fuel and hull, then land on the strip.',
    W / 2, 198);
  const names = ['1  DAWN COAST', '2  RIVER VALLEY', '3  DUSK MOUNTAINS'];
  const details = ['6 rings - gentle wind', '8 rings - balloons low', '10 rings - gusting dusk'];
  for (let i = 0; i < 3; i++) {
    const x = 190 + i * 300;
    panel(ctx, x, 470, 280, 140, 0.82);
    ctx.fillStyle = '#ffd76b';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(names[i], x + 140, 516);
    ctx.fillStyle = '#e8eef4';
    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillText(details[i], x + 140, 550);
    if (g.best[i] > 0) {
      ctx.fillStyle = '#9fe8a8';
      ctx.fillText('Best ' + g.best[i].toLocaleString('en-US'), x + 140, 582);
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('Click a route or press 1 / 2 / 3     H = help     M = mute', W / 2, 664);
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillStyle = '#c8d4e2';
  ctx.fillText('Arrows / WASD fly - mouse steers - Shift / Ctrl throttle - Space boost',
    W / 2, 692);
}

function drawHelp(ctx, g, W, H) {
  centredPanel(ctx, W, H, 760, 520);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76b';
  ctx.font = '900 40px Georgia, serif';
  ctx.fillText('HOW TO FLY', W / 2, H / 2 - 196);
  const lines = [
    'Arrows or WASD: pitch and roll        Mouse: steer by position',
    'Shift / Ctrl or + / -: throttle          Space: boost (burns fuel)',
    'P: pause     R: restart route     H: help     M: mute',
    '',
    'Fly through the gold rings in order. Dead centre pays 350,',
    'a clean pass 200, and every ring adds 8 seconds.',
    'Green fuel lanterns refill the tank. Balloons, masts and',
    'bird flocks cost hull. Slow plus nose-high means a stall:',
    'drop the nose and add power before the ground arrives.',
    '',
    'After the last ring, land on the lit strip: lined up,',
    'under 124 kt, sinking gently. Smooth landings pay best.',
    'Wind pushes you sideways, harder on later routes.',
  ];
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillStyle = '#e8eef4';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 138 + i * 33));
  ctx.fillStyle = '#ffd76b';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('Press H or click to go back', W / 2, H / 2 + 224);
  void g;
}

function drawEnd(ctx, g, W, H) {
  centredPanel(ctx, W, H, 700, 400);
  const won = g.mode === 'won';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#9fe8a8' : '#ff8a7a';
  ctx.font = '900 56px Georgia, serif';
  ctx.fillText(won ? 'DELIVERED!' : 'DOWN', W / 2, H / 2 - 108);
  ctx.fillStyle = '#e8eef4';
  ctx.font = '500 21px system-ui, sans-serif';
  ctx.fillText(g.endReason, W / 2, H / 2 - 58);
  if (g.landingGrade) {
    ctx.fillStyle = '#ffd76b';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('Landing: ' + g.landingGrade, W / 2, H / 2 - 16);
  }
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Score ' + g.score.toLocaleString('en-US')
    + '    Rings ' + g.ringIndex + '/' + g.route.rings.length
    + '    Hull ' + Math.round(g.hull) + '%', W / 2, H / 2 + 44);
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffd76b';
  ctx.fillText('Press 1 / 2 / 3 for a route, Enter to refly, or click for the title',
    W / 2, H / 2 + 118);
}

export function drawScene(ctx, g, W, H) {
  ctx.save();
  if (g.shake > 0) {
    ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  }
  const project = projector(g, W, H);
  drawSky(ctx, g, W, H);
  drawMountains(ctx, g, W, H);
  drawTerrain(ctx, g, project);
  drawRunway(ctx, g, project);
  drawHazards(ctx, g, project);
  drawRings(ctx, g, project);
  drawClouds(ctx, g, project);
  // Ground shadow sells the altitude.
  const shadow = project(g.plane.x, 0, g.plane.z + 30);
  if (shadow) {
    ctx.globalAlpha = Math.max(0.06, 0.34 - g.plane.y / 700);
    ctx.fillStyle = '#14202c';
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, 90 * shadow.s * 2.2, 16 * shadow.s * 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  drawParticles(ctx, g, project);
  drawPlane(ctx, g, W, H);
  if (g.flash > 0) {
    ctx.fillStyle = 'rgba(255,60,40,' + (g.flash * 0.4) + ')';
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }
  if (g.mode === 'title') drawTitle(ctx, g, W, H);
  else if (g.mode === 'help') { drawHud(ctx, g, W, H, project); drawHelp(ctx, g, W, H); }
  else {
    drawHud(ctx, g, W, H, project);
    if (g.mode === 'paused') {
      centredPanel(ctx, W, H, 460, 220);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd76b';
      ctx.font = '900 48px Georgia, serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 14);
      ctx.fillStyle = '#e8eef4';
      ctx.font = '500 19px system-ui, sans-serif';
      ctx.fillText('P or Enter to fly on - R to restart', W / 2, H / 2 + 40);
    }
    if (g.mode === 'won' || g.mode === 'lost') drawEnd(ctx, g, W, H);
  }
  // Vignette to seat the scene.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(6,10,18,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
