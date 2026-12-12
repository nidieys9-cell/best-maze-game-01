// Maze generation and route-finding for Lantern Labyrinth.
//
// A level is a tile grid (1 = wall, 0 = floor) carved by a recursive-backtracker over
// cells, then lightly "braided" (a few dead ends opened into loops) so a wrong turn is
// a detour rather than a trap. Placement is proof-driven: the brass key is put somewhere
// reachable WITHOUT passing the locked gate, and the gate sits on the start-to-exit route,
// so every generated level is solvable by construction — and the tests re-prove it by BFS.

import { makeRng } from "./rng.js";

export const LEVELS = [
  { name: "The Mossy Threshold", cellsX: 13, cellsY: 9,  sentries: 1, gems: 5, oil: 95,  par: 55 },
  { name: "Halls of Still Water", cellsX: 16, cellsY: 11, sentries: 2, gems: 7, oil: 120, par: 80 },
  { name: "The Ember Galleries", cellsX: 19, cellsY: 12, sentries: 3, gems: 9, oil: 150, par: 110 },
  { name: "Vaults of the Ninth Bell", cellsX: 22, cellsY: 14, sentries: 4, gems: 11, oil: 185, par: 145 },
  { name: "The Sunken Crown", cellsX: 25, cellsY: 16, sentries: 5, gems: 13, oil: 225, par: 185 },
];

const key = (x, y) => x + "," + y;
export const tileKey = key;

export function generateMaze(levelIndex, seed) {
  const spec = LEVELS[Math.min(levelIndex, LEVELS.length - 1)];
  const rng = makeRng(seed + ":level:" + levelIndex);
  const w = spec.cellsX * 2 + 1;
  const h = spec.cellsY * 2 + 1;
  const grid = Array.from({ length: h }, () => new Array(w).fill(1));

  carvePassages(grid, spec, rng);
  braidDeadEnds(grid, rng, 0.16 + levelIndex * 0.02);

  const start = { x: 1, y: 1 };
  const exit = farthestFloor(grid, start);
  const route = findPath(grid, start, exit, null) || [start, exit];

  // The locked gate stands on the route, roughly two-thirds of the way to the exit.
  const gateAt = route[Math.floor(route.length * 0.68)];
  const gate = { x: gateAt.x, y: gateAt.y, open: false };

  // The key hides in a far dead end that is reachable without crossing the gate.
  const beforeGate = reachableSet(grid, start, new Set([key(gate.x, gate.y)]));
  const keySpot = pickTreasureSpot(grid, beforeGate, start, rng, new Set([key(exit.x, exit.y)]));
  const brassKey = { x: keySpot.x, y: keySpot.y, taken: false };

  const used = new Set([key(start.x, start.y), key(exit.x, exit.y), key(gate.x, gate.y), key(brassKey.x, brassKey.y)]);
  const gems = scatterPickups(grid, rng, spec.gems, used, start);
  const oilFlasks = scatterPickups(grid, rng, 2 + Math.floor(levelIndex / 2), used, start);
  const sentryPosts = scatterPickups(grid, rng, spec.sentries, used, start, 9);

  return {
    spec, grid, w, h, start, exit, gate, brassKey, gems, oilFlasks, sentryPosts,
    routeLength: route.length,
    floorCount: countFloors(grid),
  };
}

function carvePassages(grid, spec, rng) {
  const visited = new Set([key(0, 0)]);
  const stack = [{ cx: 0, cy: 0 }];
  grid[1][1] = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (stack.length) {
    const cell = stack[stack.length - 1];
    const options = dirs
      .map(([dx, dy]) => ({ cx: cell.cx + dx, cy: cell.cy + dy, dx, dy }))
      .filter((n) => n.cx >= 0 && n.cy >= 0 && n.cx < spec.cellsX && n.cy < spec.cellsY && !visited.has(key(n.cx, n.cy)));
    if (!options.length) { stack.pop(); continue; }
    const next = rng.pick(options);
    grid[cell.cy * 2 + 1 + next.dy][cell.cx * 2 + 1 + next.dx] = 0; // wall between cells
    grid[next.cy * 2 + 1][next.cx * 2 + 1] = 0;                     // the cell itself
    visited.add(key(next.cx, next.cy));
    stack.push(next);
  }
}

function braidDeadEnds(grid, rng, fraction) {
  const h = grid.length, w = grid[0].length;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (grid[y][x] !== 0) continue;
    const walls = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => grid[y + dy][x + dx] === 1);
    if (walls.length !== 3 || rng.next() > fraction) continue;
    const [dx, dy] = rng.pick(walls.filter(([wx, wy]) => grid[y + wy * 2]?.[x + wx * 2] === 0));
    if (dx !== undefined) grid[y + dy][x + dx] = 0;
  }
}

export function isFloor(grid, x, y) {
  return y >= 0 && y < grid.length && x >= 0 && x < grid[0].length && grid[y][x] === 0;
}

export function neighbours(grid, x, y, blocked) {
  const out = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (isFloor(grid, nx, ny) && !(blocked && blocked.has(key(nx, ny)))) out.push({ x: nx, y: ny });
  }
  return out;
}

// Breadth-first shortest path; `blocked` is an optional Set of "x,y" tiles to avoid.
export function findPath(grid, from, to, blocked) {
  if (from.x === to.x && from.y === to.y) return [{ ...from }];
  const cameFrom = new Map([[key(from.x, from.y), null]]);
  const queue = [{ ...from }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of neighbours(grid, cur.x, cur.y, blocked)) {
      const k = key(n.x, n.y);
      if (cameFrom.has(k)) continue;
      cameFrom.set(k, cur);
      if (n.x === to.x && n.y === to.y) {
        const path = [n];
        let step = cur;
        while (step) { path.push(step); step = cameFrom.get(key(step.x, step.y)); }
        return path.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}

export function reachableSet(grid, from, blocked) {
  const seen = new Set([key(from.x, from.y)]);
  const queue = [{ ...from }];
  for (let head = 0; head < queue.length; head++) {
    for (const n of neighbours(grid, queue[head].x, queue[head].y, blocked)) {
      const k = key(n.x, n.y);
      if (!seen.has(k)) { seen.add(k); queue.push(n); }
    }
  }
  return seen;
}

export function distanceField(grid, from, blocked) {
  const dist = new Map([[key(from.x, from.y), 0]]);
  const queue = [{ ...from }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of neighbours(grid, cur.x, cur.y, blocked)) {
      const k = key(n.x, n.y);
      if (!dist.has(k)) { dist.set(k, dist.get(key(cur.x, cur.y)) + 1); queue.push(n); }
    }
  }
  return dist;
}

function farthestFloor(grid, from) {
  const dist = distanceField(grid, from, null);
  let best = from, bestD = -1;
  for (const [k, d] of dist) {
    if (d > bestD) { bestD = d; const [x, y] = k.split(",").map(Number); best = { x, y }; }
  }
  return best;
}

function deadEnds(grid) {
  const ends = [];
  for (let y = 1; y < grid.length - 1; y++) for (let x = 1; x < grid[0].length - 1; x++) {
    if (grid[y][x] === 0 && neighbours(grid, x, y, null).length === 1) ends.push({ x, y });
  }
  return ends;
}

function pickTreasureSpot(grid, allowed, from, rng, avoid) {
  const dist = distanceField(grid, from, null);
  const ends = deadEnds(grid).filter((p) => allowed.has(key(p.x, p.y)) && !avoid.has(key(p.x, p.y)));
  const pool = ends.length ? ends : [...allowed].map((k) => { const [x, y] = k.split(",").map(Number); return { x, y }; })
    .filter((p) => !avoid.has(key(p.x, p.y)));
  pool.sort((a, b) => (dist.get(key(b.x, b.y)) || 0) - (dist.get(key(a.x, a.y)) || 0));
  return rng.pick(pool.slice(0, Math.max(1, Math.ceil(pool.length / 3))));
}

// Scatter pickups on dead ends first (rewarding detours), then anywhere far from start.
function scatterPickups(grid, rng, count, used, start, minDist = 5) {
  const dist = distanceField(grid, start, null);
  const ends = rng.shuffle(deadEnds(grid));
  const rest = [];
  for (let y = 1; y < grid.length - 1; y++) for (let x = 1; x < grid[0].length - 1; x++) {
    if (grid[y][x] === 0) rest.push({ x, y });
  }
  const pool = [...ends, ...rng.shuffle(rest)];
  const placed = [];
  for (const spot of pool) {
    if (placed.length >= count) break;
    const k = key(spot.x, spot.y);
    if (used.has(k) || (dist.get(k) || 0) < minDist) continue;
    if (placed.some((p) => Math.abs(p.x - spot.x) + Math.abs(p.y - spot.y) < 4)) continue;
    used.add(k);
    placed.push({ x: spot.x, y: spot.y, taken: false });
  }
  return placed;
}

function countFloors(grid) {
  let n = 0;
  for (const row of grid) for (const cell of row) if (cell === 0) n++;
  return n;
}
