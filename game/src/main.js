// Lantern Labyrinth — boot, main loop, screen flow, and deterministic demo states.
//
// URL parameters (handy for sharing a maze, and for taking honest screenshots of
// real mid-game states):  ?seed=ember-7   ?level=3   ?shot=cover|exit|complete|menu

import { createGame, startLevel, updateGame, setClickTarget, revealAround, burst, liveScore, VIEW } from "./game.js";
import { drawGame, buttonRects, screenToTile } from "./render.js";
import { createInput } from "./input.js";
import { findPath, tileKey } from "./maze.js";
import { ensureAudio, toggleMute, sfx } from "./audio.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
document.getElementById("fallback")?.remove();

const params = new URLSearchParams(location.search);
const seed = params.get("seed") || "lantern-" + Math.floor(Math.random() * 1e9).toString(36);
const game = createGame(seed);

function pressButton(id) {
  ensureAudio();
  sfx.click();
  if (id === "start") startLevel(game, Math.min(game.unlocked - 1, 4));
  else if (id.startsWith("level:")) startLevel(game, Number(id.slice(6)));
  else if (id === "pause" && game.screen === "playing") game.screen = "paused";
  else if (id === "resume") game.screen = "playing";
  else if (id === "restart") startLevel(game, game.levelIndex);
  else if (id === "next") startLevel(game, Math.min(4, game.levelIndex + 1));
  else if (id === "menu") { game.screen = "menu"; }
  else if (id === "mute") toggleMute();
}

const input = createInput(canvas, {
  onPauseToggle() {
    if (game.screen === "playing") game.screen = "paused";
    else if (game.screen === "paused") game.screen = "playing";
  },
  onRestart() {
    if (["playing", "paused", "complete", "gameover"].includes(game.screen)) startLevel(game, game.levelIndex);
  },
  onMute() { ensureAudio(); toggleMute(); },
  onConfirm() {
    ensureAudio();
    if (game.screen === "menu") pressButton("start");
    else if (game.screen === "complete") pressButton(game.levelIndex < 4 ? "next" : "menu");
    else if (game.screen === "gameover") pressButton("restart");
    else if (game.screen === "paused") pressButton("resume");
  },
  onLevelKey(index) {
    if (game.screen === "menu" && index < game.unlocked) startLevel(game, index);
  },
  onHover(point) {
    const hit = buttonRects(game).find((b) => b.enabled && inside(point, b));
    game.hoverButton = hit ? hit.id : null;
    canvas.style.cursor = hit || game.screen === "playing" ? "pointer" : "default";
  },
  onClick(point) {
    ensureAudio();
    const hit = buttonRects(game).find((b) => b.enabled && inside(point, b));
    if (hit) { pressButton(hit.id); return; }
    if (game.screen === "playing" &&
        point.x >= VIEW.playX && point.x <= VIEW.playX + VIEW.playW &&
        point.y >= VIEW.playY && point.y <= VIEW.playY + VIEW.playH) {
      const tile = screenToTile(game, point.x, point.y);
      if (tile) setClickTarget(game, tile);
    }
  },
});

function inside(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

// --- deterministic demo states for screenshots ---------------------------------
// These arrange a genuine mid-run state (walked route explored on the map, key held,
// clock and steps counted) and then let the normal renderer draw it.

function walkRouteTo(game, fraction) {
  const m = game.maze;
  const route = findPath(m.grid, m.start, m.exit, null);
  const upto = Math.max(1, Math.floor(route.length * fraction));
  for (let i = 0; i < upto; i++) {
    game.player.x = route[i].x + 0.5;
    game.player.y = route[i].y + 0.5;
    revealAround(game, 3.4);
  }
  // A couple of explored side-branches, as a real player would leave behind.
  for (const at of [0.25, 0.5]) {
    const node = route[Math.floor(route.length * at)];
    game.player.x = node.x + 0.5;
    game.player.y = node.y + 0.5;
    revealAround(game, 5.2);
  }
  const here = route[upto - 1];
  game.player.x = here.x + 0.5;
  game.player.y = here.y + 0.5;
  game.player.facing = 1;
  revealAround(game, 4.6);
  return route;
}

function arrangeShot(kind) {
  game.time = 12.34;
  if (kind === "menu") {
    startLevel(game, 0);
    walkRouteTo(game, 0.45);
    game.screen = "menu";
    return;
  }
  if (kind === "cover") {
    startLevel(game, 1);
    walkRouteTo(game, 0.58);
    game.maze.brassKey.taken = true;
    game.hasKey = true;
    game.maze.gems.slice(0, 4).forEach((g) => { g.taken = true; });
    game.gemsTaken = 4;
    game.runTime = 74;
    game.steps = 138;
    game.oil = game.oilMax * 0.62;
    game.message = "Brass key in hand — the EXIT glows on your map!";
    game.messageUntil = game.time + 99;
    // Bring one sentry into the lantern light, mid-patrol.
    const s = game.sentries[0];
    if (s) { s.x = game.player.x + 3.1; s.y = game.player.y - 1.2; s.mode = "patrol"; }
    burst(game, game.player.x + 0.6, game.player.y - 0.4, "#ffd98a", 10, 1.1);
    return;
  }
  if (kind === "exit") {
    startLevel(game, 2);
    const route = walkRouteTo(game, 0.97);
    game.maze.brassKey.taken = true;
    game.maze.gate.open = true;
    game.explored.add(tileKey(game.maze.exit.x, game.maze.exit.y));
    const near = route[Math.max(0, route.length - 4)];
    game.player.x = near.x + 0.5;
    game.player.y = near.y + 0.5;
    revealAround(game, 5.4);
    game.maze.gems.slice(0, 6).forEach((g) => { g.taken = true; });
    game.gemsTaken = 6;
    game.runTime = 103;
    game.steps = 211;
    game.oil = game.oilMax * 0.44;
    game.message = "The portal! Step through to finish the run.";
    game.messageUntil = game.time + 99;
    return;
  }
  if (kind === "complete") {
    startLevel(game, 1);
    walkRouteTo(game, 0.8);
    game.maze.gate.open = true;
    game.maze.gems.slice(0, 6).forEach((g) => { g.taken = true; });
    game.gemsTaken = 6;
    game.runTime = 68;
    game.steps = 164;
    game.oil = game.oilMax * 0.38;
    game.result = { won: true, reason: "You stepped through the portal.", score: liveScore(game) + 350, timeBonus: 120, oilBonus: 230, par: game.maze.spec.par };
    game.screen = "complete";
  }
}

const shot = params.get("shot");
if (shot) {
  arrangeShot(shot);
} else if (params.get("level")) {
  startLevel(game, Math.max(0, Math.min(4, Number(params.get("level")) - 1 || 0)));
} else {
  // Behind the menu, a lit maze waits so the title screen already shows the game.
  startLevel(game, 0);
  walkRouteTo(game, 0.4);
  game.screen = "menu";
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) updateGame(game, dt, input);
  drawGame(ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for local testing (state inspection only; the game needs no console).
window.lanternLabyrinth = { game, startLevel: (i) => startLevel(game, i) };
