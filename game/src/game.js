// Lantern Labyrinth — game state and rules.
//
// You carry a lantern through five seeded labyrinths. The flame drinks oil, so dawdling
// and wrong turns cost light; ember sentries patrol the halls and a touch costs a heart
// plus eight seconds. Find the brass key, open the barred gate, gather gems from the dead
// ends, and step through the glowing exit portal. Every run is timed and counted:
// elapsed time, steps taken, gems, explored share of the map and score.

import { LEVELS, generateMaze, findPath, tileKey, isFloor } from "./maze.js";
import { makeRng } from "./rng.js";
import { sfx } from "./audio.js";

export const VIEW = { width: 1280, height: 720, playX: 24, playY: 92, playW: 856, playH: 604, panelX: 904, panelW: 352 };

export function createGame(seed) {
  return {
    seed,
    screen: "menu",           // menu | playing | paused | complete | gameover
    levelIndex: 0,
    unlocked: loadUnlocked(),
    totalScore: 0,
    maze: null,
    player: null,
    sentries: [],
    explored: new Set(),
    particles: [],
    floaters: [],
    message: "",
    messageUntil: 0,
    shake: 0,
    flash: 0,
    time: 0,                  // animation clock, always running
    runTime: 0,               // the timed run
    steps: 0,
    gemsTaken: 0,
    gemCombo: 0,
    hearts: 3,
    oil: 0,
    oilMax: 1,
    hasKey: false,
    clickPath: [],
    clickMarker: null,
    lastTile: "",
    stepClock: 0,
    lowOilWarned: false,
    result: null,
    hoverButton: null,
  };
}

function loadUnlocked() {
  try { return Math.max(1, Math.min(LEVELS.length, Number(localStorage.getItem("lantern-labyrinth-unlocked")) || 1)); }
  catch { return 1; }
}
function saveUnlocked(n) {
  try { localStorage.setItem("lantern-labyrinth-unlocked", String(n)); } catch { /* private mode */ }
}

export function startLevel(game, levelIndex) {
  game.levelIndex = levelIndex;
  game.maze = generateMaze(levelIndex, game.seed);
  const m = game.maze;
  game.player = {
    x: m.start.x + 0.5, y: m.start.y + 0.5,
    vx: 0, vy: 0, facing: 1, walkPhase: 0, moving: false, invuln: 0, radius: 0.32,
  };
  game.sentries = m.sentryPosts.map((post, i) => makeSentry(game, post, i));
  game.explored = new Set();
  game.particles = [];
  game.floaters = [];
  game.runTime = 0;
  game.steps = 0;
  game.gemsTaken = 0;
  game.gemCombo = 0;
  game.hearts = 3;
  game.oilMax = m.spec.oil;
  game.oil = m.spec.oil;
  game.hasKey = false;
  game.clickPath = [];
  game.clickMarker = null;
  game.lastTile = tileKey(m.start.x, m.start.y);
  game.lowOilWarned = false;
  game.result = null;
  game.screen = "playing";
  revealAround(game, 4.6);
  say(game, "Find the brass key — the gate bars the way out.", 4.5);
}

function makeSentry(game, post, index) {
  const rng = makeRng(game.seed + ":sentry:" + game.levelIndex + ":" + index);
  return {
    x: post.x + 0.5, y: post.y + 0.5, home: post, path: [], pathAt: 0,
    speed: 1.55 + game.levelIndex * 0.18, phase: rng.range(0, Math.PI * 2),
    mode: "patrol", repathAt: rng.range(0, 2), rng,
  };
}

export function objectiveText(game) {
  const m = game.maze;
  if (!m) return "";
  if (!game.hasKey && !m.gate.open) return "Objective: find the brass key";
  if (!m.gate.open) return "Objective: unlock the barred gate";
  return "Objective: reach the glowing EXIT portal";
}

export function exploredShare(game) {
  if (!game.maze) return 0;
  let floors = 0;
  for (const k of game.explored) {
    const [x, y] = k.split(",").map(Number);
    if (isFloor(game.maze.grid, x, y)) floors++;
  }
  return Math.min(1, floors / game.maze.floorCount);
}

export function liveScore(game) {
  return game.gemsTaken * 150 + Math.round(exploredShare(game) * 300) + game.hearts * 100;
}

function say(game, text, seconds = 3) {
  game.message = text;
  game.messageUntil = game.time + seconds;
}

function floater(game, x, y, text, colour) {
  game.floaters.push({ x, y, text, colour, born: game.time });
}

export function burst(game, x, y, colour, count = 16, speed = 2.2) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6,
      born: game.time, life: 0.5 + Math.random() * 0.7,
      size: 0.05 + Math.random() * 0.09, colour,
    });
  }
}

// --- movement ---------------------------------------------------------------

function solidAt(game, tx, ty) {
  const m = game.maze;
  if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return true;
  if (m.grid[ty][tx] === 1) return true;
  if (!m.gate.open && tx === m.gate.x && ty === m.gate.y) return true;
  return false;
}

function moveCircle(game, body, dx, dy) {
  const r = body.radius ?? 0.32;
  const tryAxis = (nx, ny) => {
    const minX = Math.floor(nx - r), maxX = Math.floor(nx + r);
    const minY = Math.floor(ny - r), maxY = Math.floor(ny + r);
    for (let ty = minY; ty <= maxY; ty++) for (let tx = minX; tx <= maxX; tx++) {
      if (!solidAt(game, tx, ty)) continue;
      const cx = Math.max(tx, Math.min(nx, tx + 1));
      const cy = Math.max(ty, Math.min(ny, ty + 1));
      if ((nx - cx) ** 2 + (ny - cy) ** 2 < r * r) return false;
    }
    body.x = nx; body.y = ny;
    return true;
  };
  const movedX = dx !== 0 && tryAxis(body.x + dx, body.y);
  const movedY = dy !== 0 && tryAxis(body.x, body.y + dy);
  return movedX || movedY;
}

// Click-to-move: pathfind over floor tiles (the closed gate blocks, unless we hold the key).
export function setClickTarget(game, tile) {
  const m = game.maze;
  if (!m || game.screen !== "playing") return false;
  if (!isFloor(m.grid, tile.x, tile.y)) return false;
  const blocked = new Set();
  if (!m.gate.open && !game.hasKey) blocked.add(tileKey(m.gate.x, m.gate.y));
  const from = { x: Math.floor(game.player.x), y: Math.floor(game.player.y) };
  const path = findPath(m.grid, from, tile, blocked);
  if (!path || path.length < 2) return false;
  game.clickPath = path.slice(1);
  game.clickMarker = { x: tile.x + 0.5, y: tile.y + 0.5, born: game.time };
  return true;
}

export function revealAround(game, radius) {
  const p = game.player;
  const x0 = Math.floor(p.x - radius), x1 = Math.floor(p.x + radius);
  const y0 = Math.floor(p.y - radius), y1 = Math.floor(p.y + radius);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || ty < 0 || tx >= game.maze.w || ty >= game.maze.h) continue;
    const d = Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y);
    if (d <= radius && hasLineOfSight(game, p.x, p.y, tx + 0.5, ty + 0.5)) {
      game.explored.add(tileKey(tx, ty));
    }
  }
}

export function hasLineOfSight(game, x0, y0, x1, y1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor(x0 + (x1 - x0) * t);
    const ty = Math.floor(y0 + (y1 - y0) * t);
    if (game.maze.grid[ty]?.[tx] === 1) return false;
  }
  return true;
}

// --- per-frame update ---------------------------------------------------------

export function updateGame(game, dt, input) {
  game.time += dt;
  game.shake = Math.max(0, game.shake - dt * 2.4);
  game.flash = Math.max(0, game.flash - dt * 2);
  game.particles = game.particles.filter((p) => game.time - p.born < p.life);
  for (const p of game.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1.4 * dt; p.vx *= 0.96; }
  game.floaters = game.floaters.filter((f) => game.time - f.born < 1.6);
  if (game.screen !== "playing") return;

  game.runTime += dt;
  const p = game.player;
  p.invuln = Math.max(0, p.invuln - dt);

  const running = input.keys.has("shift");
  game.oil -= dt * (running && p.moving ? 1.7 : 1);
  if (game.oil < 20 && !game.lowOilWarned) {
    game.lowOilWarned = true;
    say(game, "The lantern is guttering — find oil, or hurry!", 3.5);
    sfx.lowOil();
  }
  if (game.oil <= 0) { game.oil = 0; return endRun(game, false, "The lantern went out in the dark."); }

  updatePlayerMovement(game, dt, input, running);
  revealAround(game, 4.6);
  collectPickups(game);
  updateSentries(game, dt);
  checkGateAndExit(game);

  // Ambient dust motes drifting in the lantern light.
  if (Math.random() < dt * 6) {
    game.particles.push({
      x: p.x + (Math.random() - 0.5) * 5, y: p.y + (Math.random() - 0.5) * 5,
      vx: (Math.random() - 0.5) * 0.25, vy: -0.12 - Math.random() * 0.2,
      born: game.time, life: 1.6 + Math.random(), size: 0.03 + Math.random() * 0.04, colour: "#ffd98a",
    });
  }
}

function updatePlayerMovement(game, dt, input, running) {
  const p = game.player;
  let dx = (input.keys.has("right") ? 1 : 0) - (input.keys.has("left") ? 1 : 0);
  let dy = (input.keys.has("down") ? 1 : 0) - (input.keys.has("up") ? 1 : 0);
  if (dx || dy) game.clickPath = [];               // keyboard always takes over
  if (!dx && !dy && game.clickPath.length) {
    const target = game.clickPath[0];
    const tx = target.x + 0.5 - p.x, ty = target.y + 0.5 - p.y;
    if (Math.hypot(tx, ty) < 0.09) game.clickPath.shift();
    else { dx = tx; dy = ty; }
  }
  const len = Math.hypot(dx, dy);
  p.moving = len > 0.01;
  if (!p.moving) return;
  dx /= len; dy /= len;
  if (Math.abs(dx) > 0.1) p.facing = Math.sign(dx);
  const speed = running ? 6.1 : 4.55;
  const beforeX = p.x, beforeY = p.y;
  const moved = moveCircle(game, p, dx * speed * dt, dy * speed * dt);
  if (!moved && game.time - (p.lastBump || 0) > 0.35) { p.lastBump = game.time; sfx.bump(); }
  p.walkPhase += dt * (running ? 13 : 10);
  game.stepClock += Math.hypot(p.x - beforeX, p.y - beforeY);
  if (game.stepClock > 0.85) { game.stepClock = 0; sfx.step(); }

  const tile = tileKey(Math.floor(p.x), Math.floor(p.y));
  if (tile !== game.lastTile) { game.lastTile = tile; game.steps++; }
}

function collectPickups(game) {
  const p = game.player;
  const m = game.maze;
  const near = (item) => !item.taken && Math.hypot(item.x + 0.5 - p.x, item.y + 0.5 - p.y) < 0.55;
  for (const gem of m.gems) if (near(gem)) {
    gem.taken = true;
    game.gemsTaken++;
    game.gemCombo++;
    game.oil = Math.min(game.oilMax, game.oil + 2);
    burst(game, gem.x + 0.5, gem.y + 0.5, "#7ef0d4", 14, 1.8);
    floater(game, gem.x + 0.5, gem.y, "+150", "#7ef0d4");
    sfx.gem(game.gemCombo);
  }
  for (const flask of m.oilFlasks) if (near(flask)) {
    flask.taken = true;
    game.oil = Math.min(game.oilMax, game.oil + 28);
    game.lowOilWarned = game.oil < 20;
    burst(game, flask.x + 0.5, flask.y + 0.5, "#ffb347", 16, 1.6);
    floater(game, flask.x + 0.5, flask.y, "+OIL", "#ffb347");
    say(game, "Lantern oil topped up.", 2);
    sfx.oil();
  }
  if (near(m.brassKey)) {
    m.brassKey.taken = true;
    game.hasKey = true;
    burst(game, m.brassKey.x + 0.5, m.brassKey.y + 0.5, "#ffd34d", 26, 2.6);
    floater(game, m.brassKey.x + 0.5, m.brassKey.y, "BRASS KEY!", "#ffd34d");
    say(game, "Brass key found — the exit now glows on your map.", 4);
    sfx.key();
  }
}

function checkGateAndExit(game) {
  const p = game.player;
  const m = game.maze;
  const gateDist = Math.hypot(m.gate.x + 0.5 - p.x, m.gate.y + 0.5 - p.y);
  if (!m.gate.open && gateDist < 1.15) {
    if (game.hasKey) {
      m.gate.open = true;
      game.hasKey = false;
      burst(game, m.gate.x + 0.5, m.gate.y + 0.5, "#ffd34d", 30, 2.8);
      floater(game, m.gate.x + 0.5, m.gate.y, "GATE OPEN", "#ffd34d");
      say(game, "The gate swings open. The portal is near!", 3.5);
      sfx.gate();
    } else if (game.time - (game.lastLocked || 0) > 2.5) {
      game.lastLocked = game.time;
      say(game, "Locked fast. The brass key is somewhere behind you.", 3);
      sfx.locked();
    }
  }
  if (Math.floor(p.x) === m.exit.x && Math.floor(p.y) === m.exit.y) {
    burst(game, p.x, p.y, "#b18cff", 60, 3.4);
    burst(game, p.x, p.y, "#7ef0d4", 40, 2.4);
    sfx.portal();
    endRun(game, true, "You stepped through the portal.");
  }
}

function updateSentries(game, dt) {
  const p = game.player;
  const m = game.maze;
  for (const s of game.sentries) {
    const distToPlayer = Math.hypot(p.x - s.x, p.y - s.y);
    const seesPlayer = distToPlayer < 3.6 && hasLineOfSight(game, s.x, s.y, p.x, p.y);
    s.mode = seesPlayer ? "chase" : "patrol";
    s.repathAt -= dt;
    if (s.repathAt <= 0 || !s.path.length) {
      s.repathAt = seesPlayer ? 0.45 : 2.5;
      const from = { x: Math.floor(s.x), y: Math.floor(s.y) };
      const blocked = new Set(m.gate.open ? [] : [tileKey(m.gate.x, m.gate.y)]);
      let goal;
      if (seesPlayer) goal = { x: Math.floor(p.x), y: Math.floor(p.y) };
      else {
        // Patrol: wander to a floor tile a few steps from home.
        const options = [];
        for (let y = Math.max(1, s.home.y - 6); y < Math.min(m.h - 1, s.home.y + 7); y++)
          for (let x = Math.max(1, s.home.x - 6); x < Math.min(m.w - 1, s.home.x + 7); x++)
            if (isFloor(m.grid, x, y)) options.push({ x, y });
        goal = s.rng.pick(options.length ? options : [s.home]);
      }
      const path = findPath(m.grid, from, goal, blocked);
      s.path = path ? path.slice(1) : [];
    }
    if (s.path.length) {
      const target = s.path[0];
      const dx = target.x + 0.5 - s.x, dy = target.y + 0.5 - s.y;
      const len = Math.hypot(dx, dy);
      const speed = s.speed * (s.mode === "chase" ? 1.45 : 1);
      if (len < 0.08) s.path.shift();
      else { s.x += (dx / len) * speed * dt; s.y += (dy / len) * speed * dt; }
    }
    if (distToPlayer < 0.58 && p.invuln <= 0) hurtPlayer(game, s);
  }
}

function hurtPlayer(game, sentry) {
  const p = game.player;
  game.hearts--;
  game.runTime += 8;                       // a wrong turn, paid in seconds
  game.gemCombo = 0;
  p.invuln = 1.7;
  game.shake = 1;
  game.flash = 0.8;
  const dx = p.x - sentry.x, dy = p.y - sentry.y;
  const len = Math.hypot(dx, dy) || 1;
  moveCircle(game, p, (dx / len) * 1.1, (dy / len) * 1.1);
  burst(game, p.x, p.y, "#ff7a59", 24, 2.6);
  floater(game, p.x, p.y - 0.6, "-1 HEART  +8s", "#ff9d7a");
  say(game, "An ember sentry singed you! +8 seconds.", 3);
  sfx.hurt();
  if (game.hearts <= 0) endRun(game, false, "The sentries drove you back into the dark.");
}

function endRun(game, won, reason) {
  const m = game.maze;
  const timeBonus = won ? Math.max(0, Math.round(m.spec.par - game.runTime)) * 10 : 0;
  const oilBonus = won ? Math.round(game.oil) * 5 : 0;
  const score = liveScore(game) + timeBonus + oilBonus;
  game.result = { won, reason, score, timeBonus, oilBonus, par: m.spec.par };
  if (won) {
    game.totalScore += score;
    game.unlocked = Math.max(game.unlocked, Math.min(LEVELS.length, game.levelIndex + 2));
    saveUnlocked(game.unlocked);
    game.screen = "complete";
  } else {
    sfx.lose();
    game.screen = "gameover";
  }
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
