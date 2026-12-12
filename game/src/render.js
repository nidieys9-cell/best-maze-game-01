// Drawing Lantern Labyrinth: a lantern-lit stone maze, a parchment map that fills in
// as you explore, and a HUD that keeps the run timed and counted at all times.
// Everything is painted with canvas shapes — no image files, no fonts to fetch.

import { VIEW, objectiveText, exploredShare, liveScore, formatTime } from "./game.js";
import { LEVELS, tileKey } from "./maze.js";
import { tileHash } from "./rng.js";
import { isMuted } from "./audio.js";

const TILE = 46;
const INK = "#f3e5c3";
const GOLD = "#ffd34d";
const TEAL = "#7ef0d4";
const VIOLET = "#b18cff";

export function buttonRects(game) {
  const rects = [];
  const add = (id, label, x, y, w, h, enabled = true) => rects.push({ id, label, x, y, w, h, enabled });
  if (game.screen === "menu") {
    add("start", "▶  Enter the labyrinth", 440, 452, 400, 58);
    for (let i = 0; i < LEVELS.length; i++) {
      add("level:" + i, String(i + 1), 470 + i * 72, 536, 56, 48, i < game.unlocked);
    }
  } else if (game.screen === "playing") {
    add("pause", "❚❚ Pause", VIEW.panelX + 18, 636, 100, 40);
    add("restart", "↻ Restart", VIEW.panelX + 126, 636, 104, 40);
    add("mute", isMuted() ? "🔇 Muted" : "🔊 Sound", VIEW.panelX + 238, 636, 96, 40);
  } else if (game.screen === "paused") {
    add("resume", "▶  Keep exploring", 490, 360, 300, 54);
    add("restart", "↻  Restart level", 490, 428, 300, 54);
    add("menu", "⌂  Main menu", 490, 496, 300, 54);
  } else if (game.screen === "complete") {
    if (game.levelIndex < LEVELS.length - 1) add("next", "▶  Next labyrinth", 490, 492, 300, 54);
    add("restart", "↻  Replay for a better time", 490, 492 + (game.levelIndex < LEVELS.length - 1 ? 66 : 0), 300, 54);
    add("menu", "⌂  Main menu", 490, 492 + (game.levelIndex < LEVELS.length - 1 ? 132 : 66), 300, 54);
  } else if (game.screen === "gameover") {
    add("restart", "↻  Try again", 490, 470, 300, 54);
    add("menu", "⌂  Main menu", 490, 538, 300, 54);
  }
  return rects;
}

export function drawGame(ctx, game) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawBackdrop(ctx, game);
  if (game.maze) {
    drawWorld(ctx, game);
    drawPanel(ctx, game);
  }
  drawHud(ctx, game);
  if (game.screen === "menu") drawMenu(ctx, game);
  if (game.screen === "paused") drawOverlayCard(ctx, game, "Paused", "The lantern waits, patient as stone.");
  if (game.screen === "complete") drawComplete(ctx, game);
  if (game.screen === "gameover") drawGameOver(ctx, game);
  drawButtons(ctx, game);
}

function drawBackdrop(ctx, game) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, "#101b30");
  g.addColorStop(1, "#070c17");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Faint stars / dust in the page background.
  ctx.fillStyle = "rgba(243,229,195,0.5)";
  for (let i = 0; i < 70; i++) {
    const x = tileHash(i, 3) * VIEW.width;
    const y = tileHash(i, 9) * VIEW.height;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 0.7 + i));
    ctx.globalAlpha = 0.16 * tw;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}

// --- the maze viewport -------------------------------------------------------

function cameraFor(game) {
  const m = game.maze;
  const viewTilesX = VIEW.playW / TILE;
  const viewTilesY = VIEW.playH / TILE;
  const clampAxis = (centre, view, size) =>
    size <= view ? (size - view) / 2 : Math.max(0, Math.min(size - view, centre - view / 2));
  let camX = clampAxis(game.player.x, viewTilesX, m.w);
  let camY = clampAxis(game.player.y, viewTilesY, m.h);
  if (game.shake > 0) {
    camX += (Math.random() - 0.5) * 0.22 * game.shake;
    camY += (Math.random() - 0.5) * 0.22 * game.shake;
  }
  return { camX, camY };
}

export function screenToTile(game, px, py) {
  if (!game.maze) return null;
  const { camX, camY } = cameraFor(game);
  return {
    x: Math.floor(camX + (px - VIEW.playX) / TILE),
    y: Math.floor(camY + (py - VIEW.playY) / TILE),
  };
}

function drawWorld(ctx, game) {
  const m = game.maze;
  const { camX, camY } = cameraFor(game);
  const toX = (tx) => VIEW.playX + (tx - camX) * TILE;
  const toY = (ty) => VIEW.playY + (ty - camY) * TILE;

  ctx.save();
  roundRect(ctx, VIEW.playX, VIEW.playY, VIEW.playW, VIEW.playH, 14);
  ctx.clip();
  ctx.fillStyle = "#141e33";
  ctx.fillRect(VIEW.playX, VIEW.playY, VIEW.playW, VIEW.playH);

  const x0 = Math.max(0, Math.floor(camX)), x1 = Math.min(m.w - 1, Math.ceil(camX + VIEW.playW / TILE));
  const y0 = Math.max(0, Math.floor(camY)), y1 = Math.min(m.h - 1, Math.ceil(camY + VIEW.playH / TILE));

  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const seen = game.explored.has(tileKey(tx, ty));
    const dist = Math.hypot(tx + 0.5 - game.player.x, ty + 0.5 - game.player.y);
    const lit = Math.max(0, 1 - dist / 6.2);
    // Unexplored stone is a faint silhouette; explored halls stay readable in the gloom;
    // the lantern's circle is bright. The map, not the fog, is the record of progress.
    const alpha = seen ? 0.78 + 0.22 * lit : 0.34 + 0.18 * lit;
    if (m.grid[ty][tx] === 1) drawWallTile(ctx, tx, ty, toX(tx), toY(ty), alpha, game);
    else drawFloorTile(ctx, tx, ty, toX(tx), toY(ty), alpha);
  }

  drawExitPortal(ctx, game, toX(m.exit.x + 0.5), toY(m.exit.y + 0.5));
  drawGate(ctx, game, toX(m.gate.x), toY(m.gate.y));
  for (const gem of m.gems) if (!gem.taken) drawGem(ctx, game, toX(gem.x + 0.5), toY(gem.y + 0.5));
  for (const flask of m.oilFlasks) if (!flask.taken) drawOilFlask(ctx, game, toX(flask.x + 0.5), toY(flask.y + 0.5));
  if (!m.brassKey.taken) drawBrassKey(ctx, game, toX(m.brassKey.x + 0.5), toY(m.brassKey.y + 0.5));
  if (game.clickMarker && game.time - game.clickMarker.born < 1.1) {
    drawClickMarker(ctx, game, toX(game.clickMarker.x), toY(game.clickMarker.y));
  }
  for (const sentry of game.sentries) drawSentry(ctx, game, toX(sentry.x), toY(sentry.y), sentry);
  drawPlayer(ctx, game, toX(game.player.x), toY(game.player.y));
  drawParticles(ctx, game, toX, toY);
  drawFloaters(ctx, game, toX, toY);
  drawLanternLight(ctx, game, toX(game.player.x), toY(game.player.y));
  drawExitCompass(ctx, game, toX, toY);

  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,84,54,${0.22 * game.flash})`;
    ctx.fillRect(VIEW.playX, VIEW.playY, VIEW.playW, VIEW.playH);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(243,201,105,0.4)";
  ctx.lineWidth = 2;
  roundRect(ctx, VIEW.playX, VIEW.playY, VIEW.playW, VIEW.playH, 14);
  ctx.stroke();

  if (game.message && game.time < game.messageUntil && game.screen === "playing") {
    drawMessageBanner(ctx, game.message);
  }
}

function drawFloorTile(ctx, tx, ty, px, py, alpha) {
  const checker = (tx + ty) % 2 === 0;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = checker ? "#5a4c3a" : "#504336";
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = "rgba(10,14,24,0.55)";
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  const h = tileHash(tx, ty, 4);
  if (h > 0.82) { // a crack or a fallen leaf, for texture
    ctx.strokeStyle = h > 0.92 ? "rgba(126,240,212,0.35)" : "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.moveTo(px + TILE * tileHash(tx, ty, 5), py + 6);
    ctx.lineTo(px + TILE * tileHash(tx, ty, 6), py + TILE - 6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawWallTile(ctx, tx, ty, px, py, alpha, game) {
  const h = tileHash(tx, ty, 1);
  ctx.globalAlpha = alpha;
  // Side face, then a lighter top face: walls read as raised stone at a glance.
  ctx.fillStyle = "#46587e";
  ctx.fillRect(px, py, TILE, TILE);
  const top = ctx.createLinearGradient(px, py, px, py + TILE);
  top.addColorStop(0, h > 0.5 ? "#8198bd" : "#748cb2");
  top.addColorStop(1, "#576e96");
  ctx.fillStyle = top;
  ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 10);
  ctx.fillStyle = "rgba(255,220,150,0.20)";
  ctx.fillRect(px + 2, py + 2, TILE - 4, 3);
  // Brick seams, offset per tile.
  ctx.strokeStyle = "rgba(12,18,32,0.5)";
  ctx.lineWidth = 1.4;
  const seamY = py + TILE * (0.34 + h * 0.2);
  ctx.beginPath(); ctx.moveTo(px + 3, seamY); ctx.lineTo(px + TILE - 3, seamY); ctx.stroke();
  const seamX = px + TILE * (0.3 + tileHash(tx, ty, 2) * 0.4);
  ctx.beginPath(); ctx.moveTo(seamX, py + 3); ctx.lineTo(seamX, seamY); ctx.stroke();
  if (h > 0.78) { // moss in the mortar
    ctx.fillStyle = "rgba(94,196,140,0.55)";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(px + 6 + tileHash(tx, ty, 10 + i) * (TILE - 12), py + 6 + tileHash(tx, ty, 20 + i) * (TILE - 18), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (tileHash(tx, ty, 7) > 0.965) { // a rare wall sconce, purely for atmosphere
    const flicker = 0.75 + 0.25 * Math.sin(game.time * 9 + tx * 3 + ty);
    glow(ctx, px + TILE / 2, py + TILE / 2, 30 * flicker, "rgba(255,176,66,0.35)");
    ctx.fillStyle = "#ffcf7a";
    ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function glow(ctx, x, y, radius, colour) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, colour);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}

function drawExitPortal(ctx, game, cx, cy) {
  const t = game.time;
  const pulse = 1 + 0.08 * Math.sin(t * 3.2);
  glow(ctx, cx, cy, 58 * pulse, "rgba(150,110,255,0.5)");
  glow(ctx, cx, cy, 34 * pulse, "rgba(126,240,212,0.45)");
  // Stone arch.
  ctx.strokeStyle = "#8d7bb8";
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(cx, cy + 8, 21, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = "#6d5b99";
  ctx.fillRect(cx - 24, cy + 4, 7, 20);
  ctx.fillRect(cx + 17, cy + 4, 7, 20);
  // Swirling doorway.
  const swirl = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  swirl.addColorStop(0, "#eafff8");
  swirl.addColorStop(0.45, TEAL);
  swirl.addColorStop(0.8, VIOLET);
  swirl.addColorStop(1, "rgba(80,50,160,0.15)");
  ctx.fillStyle = swirl;
  ctx.beginPath(); ctx.ellipse(cx, cy + 2, 16 * pulse, 21 * pulse, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const a = t * 2.4 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 6 + i * 4.5, a, a + 1.7);
    ctx.stroke();
  }
  label(ctx, "EXIT", cx, cy - 34, 17, "#e6dcff");
}

function drawGate(ctx, game, px, py) {
  const m = game.maze;
  ctx.fillStyle = "#1a2338";
  ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
  if (m.gate.open) {
    ctx.fillStyle = "rgba(255,211,77,0.16)";
    ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
    label(ctx, "OPEN", px + TILE / 2, py + TILE / 2 + 5, 13, GOLD);
    return;
  }
  glow(ctx, px + TILE / 2, py + TILE / 2, 34, "rgba(255,211,77,0.22)");
  ctx.strokeStyle = "#c9a24d";
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const x = px + 8 + i * ((TILE - 16) / 3);
    ctx.beginPath(); ctx.moveTo(x, py + 4); ctx.lineTo(x, py + TILE - 4); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(px + 4, py + 12); ctx.lineTo(px + TILE - 4, py + 12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px + 4, py + TILE - 12); ctx.lineTo(px + TILE - 4, py + TILE - 12); ctx.stroke();
  // Padlock.
  ctx.fillStyle = GOLD;
  roundRect(ctx, px + TILE / 2 - 8, py + TILE / 2 - 3, 16, 14, 3); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2 - 3, 6, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = "#5c4300";
  ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2 + 4, 2.6, 0, Math.PI * 2); ctx.fill();
}

function drawGem(ctx, game, cx, cy) {
  const bob = Math.sin(game.time * 3 + cx * 0.05) * 3;
  glow(ctx, cx, cy + bob, 22, "rgba(126,240,212,0.4)");
  ctx.fillStyle = TEAL;
  ctx.strokeStyle = "#d9fff4";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11 + bob); ctx.lineTo(cx + 8, cy + bob);
  ctx.lineTo(cx, cy + 12 + bob); ctx.lineTo(cx - 8, cy + bob);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath(); ctx.arc(cx - 2.5, cy - 4 + bob, 2, 0, Math.PI * 2); ctx.fill();
}

function drawOilFlask(ctx, game, cx, cy) {
  const bob = Math.sin(game.time * 2.6 + cy * 0.04) * 2;
  glow(ctx, cx, cy + bob, 20, "rgba(255,179,71,0.4)");
  ctx.fillStyle = "#8a5a1e";
  roundRect(ctx, cx - 7, cy - 4 + bob, 14, 16, 5); ctx.fill();
  ctx.fillStyle = "#ffb347";
  roundRect(ctx, cx - 5, cy + 1 + bob, 10, 9, 4); ctx.fill();
  ctx.fillStyle = "#5c3a10";
  ctx.fillRect(cx - 3, cy - 10 + bob, 6, 7);
}

function drawBrassKey(ctx, game, cx, cy) {
  const bob = Math.sin(game.time * 3.4) * 3;
  glow(ctx, cx, cy + bob, 30, "rgba(255,211,77,0.55)");
  ctx.strokeStyle = GOLD;
  ctx.fillStyle = GOLD;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx - 8, cy + bob, 7, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - 2, cy + bob); ctx.lineTo(cx + 15, cy + bob); ctx.stroke();
  ctx.fillRect(cx + 9, cy + bob, 3.5, 8);
  ctx.fillRect(cx + 14, cy + bob, 3.5, 10);
  label(ctx, "KEY", cx, cy - 20 + bob, 13, GOLD);
}

function drawClickMarker(ctx, game, cx, cy) {
  const age = game.time - game.clickMarker.born;
  ctx.strokeStyle = `rgba(255,211,77,${1 - age})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, 6 + age * 16, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
}

function drawSentry(ctx, game, cx, cy, sentry) {
  const hover = Math.sin(game.time * 3.4 + sentry.phase) * 3.5;
  const chasing = sentry.mode === "chase";
  glow(ctx, cx, cy + hover, chasing ? 40 : 30, chasing ? "rgba(255,90,54,0.55)" : "rgba(255,122,54,0.4)");
  const body = ctx.createRadialGradient(cx - 4, cy - 6 + hover, 2, cx, cy + hover, 17);
  body.addColorStop(0, "#ffd9a0");
  body.addColorStop(0.5, "#ff8a3d");
  body.addColorStop(1, "rgba(200,60,20,0.25)");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 17 + hover);
  ctx.quadraticCurveTo(cx + 13, cy - 2 + hover, cx + 9, cy + 10 + hover);
  ctx.quadraticCurveTo(cx + 4, cy + 5 + hover, cx, cy + 14 + hover);
  ctx.quadraticCurveTo(cx - 4, cy + 5 + hover, cx - 9, cy + 10 + hover);
  ctx.quadraticCurveTo(cx - 13, cy - 2 + hover, cx, cy - 17 + hover);
  ctx.fill();
  // Eyes: calm dots, angry slashes when chasing.
  ctx.fillStyle = "#33100a";
  if (chasing) {
    ctx.strokeStyle = "#33100a"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx - 8, cy - 6 + hover); ctx.lineTo(cx - 2, cy - 2 + hover); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 8, cy - 6 + hover); ctx.lineTo(cx + 2, cy - 2 + hover); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(cx - 4.5, cy - 3 + hover, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 4.5, cy - 3 + hover, 2.2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlayer(ctx, game, cx, cy) {
  const p = game.player;
  if (p.invuln > 0 && Math.floor(game.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3 : Math.sin(game.time * 2) * 1.2;
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(cx, cy + 17, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak.
  const cloak = ctx.createLinearGradient(cx, cy - 20, cx, cy + 18);
  cloak.addColorStop(0, "#3f7d8c");
  cloak.addColorStop(1, "#234e63");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 21 - bob);
  ctx.quadraticCurveTo(cx + 15, cy - 8 - bob, cx + 12, cy + 16 - bob * 0.4);
  ctx.quadraticCurveTo(cx, cy + 20 - bob * 0.4, cx - 12, cy + 16 - bob * 0.4);
  ctx.quadraticCurveTo(cx - 15, cy - 8 - bob, cx, cy - 21 - bob);
  ctx.fill();
  ctx.strokeStyle = "rgba(126,240,212,0.5)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Face in the hood.
  ctx.fillStyle = "#f2c99a";
  ctx.beginPath(); ctx.arc(cx, cy - 11 - bob, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#2b2118";
  ctx.beginPath(); ctx.arc(cx - 2.6 + p.facing * 1.4, cy - 11 - bob, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 2.6 + p.facing * 1.4, cy - 11 - bob, 1.4, 0, Math.PI * 2); ctx.fill();
  // Scarf.
  ctx.fillStyle = "#e8b64c";
  roundRect(ctx, cx - 8, cy - 4 - bob, 16, 5, 2.5); ctx.fill();
  // The lantern, held out to one side.
  const lx = cx + p.facing * 16;
  const ly = cy + 4 - bob + Math.sin(game.time * 5) * 1.4;
  glow(ctx, lx, ly, 34, "rgba(255,190,80,0.55)");
  ctx.strokeStyle = "#8a6a2a"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(cx + p.facing * 8, cy + 1 - bob); ctx.lineTo(lx, ly - 8); ctx.stroke();
  ctx.fillStyle = "#3a2c12";
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3); ctx.fill();
  ctx.fillStyle = "#ffd98a";
  roundRect(ctx, lx - 3.5, ly - 5, 7, 10, 2); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, game, toX, toY) {
  for (const p of game.particles) {
    const age = (game.time - p.born) / p.life;
    ctx.globalAlpha = Math.max(0, 1 - age);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(toX(p.x), toY(p.y), Math.max(1, p.size * TILE * (1 - age * 0.5)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, game, toX, toY) {
  ctx.textAlign = "center";
  for (const f of game.floaters) {
    const age = game.time - f.born;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.6);
    ctx.font = "bold 17px Georgia, serif";
    ctx.fillStyle = f.colour;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.lineWidth = 3;
    const x = toX(f.x), y = toY(f.y) - age * 34;
    ctx.strokeText(f.text, x, y);
    ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1;
}

function drawLanternLight(ctx, game, cx, cy) {
  const flicker = 1 + 0.03 * Math.sin(game.time * 11) + 0.02 * Math.sin(game.time * 23 + 1);
  const oilFrac = game.oilMax ? game.oil / game.oilMax : 1;
  const radius = TILE * (4.4 + 1.7 * Math.min(1, oilFrac * 2.2)) * flicker;
  const g = ctx.createRadialGradient(cx, cy, radius * 0.25, cx, cy, radius);
  g.addColorStop(0, "rgba(255,205,110,0.13)");
  g.addColorStop(0.55, "rgba(4,6,14,0.04)");
  g.addColorStop(1, "rgba(2,4,10,0.34)");
  ctx.fillStyle = g;
  ctx.fillRect(VIEW.playX, VIEW.playY, VIEW.playW, VIEW.playH);
}

// Once the key is held (or the gate open) a compass arrow at the viewport edge
// points toward the portal, so the way out is always findable but never free.
function drawExitCompass(ctx, game, toX, toY) {
  const m = game.maze;
  if (!game.hasKey && !m.gate.open) return;
  const ex = toX(m.exit.x + 0.5), ey = toY(m.exit.y + 0.5);
  const inside = ex > VIEW.playX + 30 && ex < VIEW.playX + VIEW.playW - 30 &&
                 ey > VIEW.playY + 30 && ey < VIEW.playY + VIEW.playH - 30;
  if (inside) return;
  const cx = VIEW.playX + VIEW.playW / 2, cy = VIEW.playY + VIEW.playH / 2;
  const angle = Math.atan2(ey - cy, ex - cx);
  const ax = cx + Math.cos(angle) * (VIEW.playW / 2 - 44);
  const ay = cy + Math.sin(angle) * (VIEW.playH / 2 - 44);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  glow(ctx, 0, 0, 30, "rgba(177,140,255,0.5)");
  ctx.fillStyle = VIOLET;
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  label(ctx, "EXIT", ax, ay - 22, 13, "#e6dcff");
}

function drawMessageBanner(ctx, text) {
  ctx.font = "600 19px Georgia, serif";
  const w = Math.min(VIEW.playW - 60, ctx.measureText(text).width + 44);
  const x = VIEW.playX + (VIEW.playW - w) / 2;
  const y = VIEW.playY + VIEW.playH - 54;
  ctx.fillStyle = "rgba(10,15,28,0.86)";
  roundRect(ctx, x, y, w, 40, 20); ctx.fill();
  ctx.strokeStyle = "rgba(255,211,77,0.55)";
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, 40, 20); ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.fillText(text, VIEW.playX + VIEW.playW / 2, y + 27);
}

// --- side panel: the map that fills as you go --------------------------------

function drawPanel(ctx, game) {
  const x = VIEW.panelX, y = VIEW.playY, w = VIEW.panelW, h = VIEW.playH;
  const panel = ctx.createLinearGradient(x, y, x, y + h);
  panel.addColorStop(0, "#18243e");
  panel.addColorStop(1, "#101a2e");
  ctx.fillStyle = panel;
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = "rgba(243,201,105,0.4)";
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = GOLD;
  ctx.font = "bold 21px Georgia, serif";
  ctx.fillText("MAP — fills as you explore", x + 18, y + 34);
  ctx.fillStyle = "#cdbb8d";
  ctx.font = "15px Georgia, serif";
  ctx.fillText(`Explored ${Math.round(exploredShare(game) * 100)}% of ${game.maze.spec.name}`, x + 18, y + 58);

  drawMinimap(ctx, game, x + 18, y + 72, w - 36, 288);
  ctx.textAlign = "left";

  let ly = y + 72 + 288 + 30;
  ctx.font = "bold 17px Georgia, serif";
  ctx.fillStyle = TEAL;
  ctx.fillText(objectiveText(game), x + 18, ly);
  ly += 28;
  ctx.font = "15.5px Georgia, serif";
  ctx.fillStyle = "#e8dcbb";
  const lines = [
    game.hasKey ? "Brass key: in hand — gate + EXIT marked" :
      game.maze.gate.open ? "Gate open — follow the EXIT arrow" : "Brass key: still hidden in a dead end",
    `◆ Gems ${game.gemsTaken}/${game.maze.gems.length}   ·   Par time ${formatTime(game.maze.spec.par)}`,
    "WASD / arrows move · click a corridor to walk there",
    "Shift runs (burns oil) · P pause · R restart · M mute",
  ];
  for (const line of lines) { ctx.fillText(line, x + 18, ly); ly += 25; }

  // Legend.
  ly += 2;
  const legend = [
    ["#ffd34d", "you"], ["#b18cff", "EXIT"], ["#7ef0d4", "gem"],
    ["#ff8a3d", "sentry"], ["#e8b64c", "gate / key"],
  ];
  ctx.font = "14px Georgia, serif";
  let lx = x + 18;
  for (const [colour, text] of legend) {
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(lx + 6, ly - 5, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#cdbb8d";
    ctx.fillText(text, lx + 16, ly);
    lx += 16 + ctx.measureText(text).width + 14;
    if (lx > x + w - 80) { lx = x + 18; ly += 24; }
  }
}

function drawMinimap(ctx, game, x, y, w, h) {
  const m = game.maze;
  ctx.fillStyle = "#0a101f";
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = "rgba(243,201,105,0.35)";
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();

  const cell = Math.min((w - 16) / m.w, (h - 16) / m.h);
  const ox = x + (w - cell * m.w) / 2;
  const oy = y + (h - cell * m.h) / 2;

  for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
    if (!game.explored.has(tileKey(tx, ty))) continue;
    ctx.fillStyle = m.grid[ty][tx] === 1 ? "#5d74a3" : "#e3d3a3";
    ctx.fillRect(ox + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
  }

  const dot = (tx, ty, colour, r = 4) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (tx + 0.5) * cell, oy + (ty + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of m.gems) if (!gem.taken && game.explored.has(tileKey(gem.x, gem.y))) dot(gem.x, gem.y, TEAL, 3.4);
  for (const flask of m.oilFlasks) if (!flask.taken && game.explored.has(tileKey(flask.x, flask.y))) dot(flask.x, flask.y, "#ffb347", 3.4);
  if (!m.brassKey.taken && game.explored.has(tileKey(m.brassKey.x, m.brassKey.y))) dot(m.brassKey.x, m.brassKey.y, GOLD, 5);
  dot(m.gate.x, m.gate.y, m.gate.open ? "#8fe3a8" : "#e8b64c", 4.6);
  for (const s of game.sentries) {
    if (game.explored.has(tileKey(Math.floor(s.x), Math.floor(s.y)))) dot(s.x - 0.5, s.y - 0.5, "#ff8a3d", 4);
  }

  // The exit is marked once the key is yours (or the gate stands open, or you have seen it).
  const exitKnown = game.hasKey || m.gate.open || game.explored.has(tileKey(m.exit.x, m.exit.y));
  if (exitKnown) {
    const ex = ox + (m.exit.x + 0.5) * cell;
    const ey = oy + (m.exit.y + 0.5) * cell;
    const pulse = 1 + 0.25 * Math.sin(game.time * 4);
    glow(ctx, ex, ey, 20 * pulse, "rgba(177,140,255,0.65)");
    drawStar(ctx, ex, ey, 9 * pulse, VIOLET);
    label(ctx, "EXIT", ex, ey - 15, 14, "#e6dcff");
  }

  // Player arrow.
  const px = ox + game.player.x * cell;
  const py = oy + game.player.y * cell;
  glow(ctx, px, py, 16, "rgba(255,211,77,0.6)");
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = "#5c4300";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#5c4300";
  ctx.beginPath(); ctx.arc(px + game.player.facing * 2, py, 2, 0, Math.PI * 2); ctx.fill();
}

function drawStar(ctx, cx, cy, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
}

// --- top HUD: the timed, counted run -------------------------------------------

function drawHud(ctx, game) {
  ctx.fillStyle = "rgba(13,20,36,0.92)";
  roundRect(ctx, 24, 16, VIEW.width - 48, 62, 14); ctx.fill();
  ctx.strokeStyle = "rgba(243,201,105,0.4)";
  ctx.lineWidth = 2;
  roundRect(ctx, 24, 16, VIEW.width - 48, 62, 14); ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = GOLD;
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText("🏮 Lantern Labyrinth", 44, 57);
  ctx.fillStyle = "#cdbb8d";
  ctx.font = "15px Georgia, serif";
  const levelLabel = game.maze ? `Level ${game.levelIndex + 1} · ${game.maze.spec.name}` : "Five seeded labyrinths";
  ctx.fillText(levelLabel, 330, 56);

  const stat = (labelText, value, x, colour = INK) => {
    ctx.fillStyle = "#9fb2d8";
    ctx.font = "bold 12.5px Georgia, serif";
    ctx.fillText(labelText, x, 38);
    ctx.fillStyle = colour;
    ctx.font = "bold 25px Georgia, serif";
    ctx.fillText(value, x, 66);
  };
  stat("TIME", formatTime(game.runTime), 600);
  stat("STEPS", String(game.steps), 722);
  stat("SCORE ★", String(liveScore(game) + (game.screen === "complete" ? (game.result?.timeBonus || 0) + (game.result?.oilBonus || 0) : 0)), 838, GOLD);
  stat("GEMS ◆", game.maze ? `${game.gemsTaken}/${game.maze.gems.length}` : "0", 962, TEAL);

  // Hearts.
  ctx.font = "21px Georgia, serif";
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < game.hearts ? "#ff7a8a" : "rgba(255,122,138,0.25)";
    ctx.fillText("♥", 1046 + i * 25, 62);
  }
  // Lantern oil bar.
  const oilFrac = game.oilMax ? Math.max(0, game.oil / game.oilMax) : 1;
  ctx.fillStyle = "#9fb2d8";
  ctx.font = "bold 12.5px Georgia, serif";
  ctx.fillText("LANTERN OIL", 1136, 38);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  roundRect(ctx, 1136, 46, 104, 13, 6); ctx.fill();
  ctx.fillStyle = oilFrac < 0.22 ? "#ff7a59" : "#ffb347";
  if (oilFrac > 0) { roundRect(ctx, 1136, 46, Math.max(8, 104 * oilFrac), 13, 6); ctx.fill(); }
}

// --- screens -------------------------------------------------------------------

function drawMenu(ctx, game) {
  ctx.fillStyle = "rgba(5,8,16,0.62)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cx = VIEW.width / 2;
  glow(ctx, cx, 208, 190, "rgba(255,190,80,0.30)");
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.font = "bold 63px Georgia, serif";
  ctx.fillText("Lantern Labyrinth", cx, 212);
  ctx.fillStyle = INK;
  ctx.font = "italic 24px Georgia, serif";
  ctx.fillText("Five seeded mazes. One guttering lantern. A glowing way out.", cx, 256);

  ctx.font = "20px Georgia, serif";
  ctx.fillStyle = "#e8dcbb";
  const how = [
    "Your map fills in as you explore — dead ends hide gems and oil.",
    "Find the brass key, open the barred gate, reach the EXIT portal.",
    "Ember sentries patrol: a touch costs a heart and +8 seconds.",
    "Every run is timed and counted: time, steps, gems and score.",
    "WASD / arrow keys move · click a corridor to walk there · Shift runs.",
  ];
  how.forEach((line, i) => ctx.fillText(line, cx, 312 + i * 31));

  ctx.fillStyle = "#9fb2d8";
  ctx.font = "16px Georgia, serif";
  ctx.fillText("Choose a labyrinth (finish one to unlock the next):", cx, 528);
  if (game.totalScore > 0) {
    ctx.fillStyle = GOLD;
    ctx.font = "bold 19px Georgia, serif";
    ctx.fillText(`Total score so far: ${game.totalScore}`, cx, 624);
  }
}

function drawOverlayCard(ctx, game, title, subtitle) {
  ctx.fillStyle = "rgba(5,8,16,0.66)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = "rgba(18,28,50,0.97)";
  roundRect(ctx, 430, 196, 420, 392, 20); ctx.fill();
  ctx.strokeStyle = "rgba(243,201,105,0.55)";
  ctx.lineWidth = 2;
  roundRect(ctx, 430, 196, 420, 392, 20); ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText(title, 640, 272);
  ctx.fillStyle = "#e8dcbb";
  ctx.font = "18px Georgia, serif";
  ctx.fillText(subtitle, 640, 308);
}

function resultLines(ctx, game, y) {
  const r = game.result;
  ctx.font = "21px Georgia, serif";
  ctx.fillStyle = "#e8dcbb";
  const rows = [
    `Time ${formatTime(game.runTime)}   (par ${formatTime(r.par)})`,
    `Steps ${game.steps}    ◆ Gems ${game.gemsTaken}/${game.maze.gems.length}    Explored ${Math.round(exploredShare(game) * 100)}%`,
  ];
  if (r.won) rows.push(`Time bonus +${r.timeBonus} · Oil bonus +${r.oilBonus} · Hearts ${game.hearts}`);
  rows.forEach((row, i) => ctx.fillText(row, 640, y + i * 34));
  ctx.fillStyle = GOLD;
  ctx.font = "bold 34px Georgia, serif";
  ctx.fillText(`★ Score ${r.score}`, 640, y + rows.length * 34 + 22);
}

function drawComplete(ctx, game) {
  ctx.fillStyle = "rgba(5,8,16,0.58)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  glow(ctx, 640, 250, 220, "rgba(126,240,212,0.28)");
  ctx.textAlign = "center";
  ctx.fillStyle = TEAL;
  ctx.font = "bold 58px Georgia, serif";
  ctx.fillText("✦ Portal reached! ✦", 640, 238);
  ctx.fillStyle = INK;
  ctx.font = "italic 21px Georgia, serif";
  ctx.fillText(`${game.maze.spec.name} — cleared. The next labyrinth is larger, and hungrier.`, 640, 278);
  resultLines(ctx, game, 336);
}

function drawGameOver(ctx, game) {
  ctx.fillStyle = "rgba(10,5,8,0.66)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff9d7a";
  ctx.font = "bold 58px Georgia, serif";
  ctx.fillText("The dark wins… this time", 640, 238);
  ctx.fillStyle = INK;
  ctx.font = "italic 21px Georgia, serif";
  ctx.fillText(game.result?.reason || "", 640, 280);
  resultLines(ctx, game, 336);
}

function drawButtons(ctx, game) {
  for (const b of buttonRects(game)) {
    const hovered = game.hoverButton === b.id && b.enabled;
    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (!b.enabled) { grad.addColorStop(0, "#2a3348"); grad.addColorStop(1, "#1c2436"); }
    else if (hovered) { grad.addColorStop(0, "#f0c35c"); grad.addColorStop(1, "#c9932e"); }
    else { grad.addColorStop(0, "#31456e"); grad.addColorStop(1, "#22335a"); }
    ctx.fillStyle = grad;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = b.enabled ? "rgba(255,211,77,0.75)" : "rgba(160,170,200,0.3)";
    ctx.lineWidth = 2;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
    ctx.fillStyle = !b.enabled ? "#7d8aa8" : hovered ? "#2b1d00" : INK;
    ctx.font = `bold ${b.h > 50 ? 21 : 17}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.fillText(b.enabled ? b.label : "🔒", b.x + b.w / 2, b.y + b.h / 2 + 7);
  }
}

function label(ctx, text, x, y, size, colour) {
  ctx.font = `bold ${size}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(5,8,16,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
