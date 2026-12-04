'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'simulation.js'), 'utf8');
const sim = runInNewContext(source + '\nHeadlightsSimulation');
const hz = 60;
const dt = 1 / hz;
const timeout = 42;
const still = { forward: false, back: false, left: false, right: false, sprint: false, jump: false };
const initialSeed = Number(process.argv[2] ?? 61177);
assert(Number.isInteger(initialSeed) && initialSeed >= 0 && initialSeed <= 0xffffffff, 'Use an unsigned 32-bit seed.');
let seed = initialSeed;

function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x100000000;
}

function roadPoint() {
  while (true) {
    const point = { x: -31.2 + random() * 62.4, z: -26 + random() * 52 };
    if (sim.isDriveClear(point, point) && sim.planRoute(sim.nodes[0], point).at(-1) === point) return point;
  }
}

function seededScenarios() {
  return Array.from({ length: 42 }, (_, i) => {
    const player = roadPoint();
    const car = i % 3 === 0 ? { ...roadPoint(), yaw: random() * Math.PI * 2 } : null;
    const relocation = i % 6 === 5 ? roadPoint() : null;
    return { name: 'Placement ' + i, car, player, relocation };
  });
}

const scenarios = [...seededScenarios(),
  { name: 'Back alley to lot', car: { x: -18, z: -25.65, yaw: Math.PI / 2 }, player: { x: 6, z: 17 } },
  { name: 'Front to back alley', car: { x: -2.35, z: -6, yaw: 0 }, player: { x: -15, z: -25.65 } },
  { name: 'Pinned at storefront', car: { x: -19, z: -6.85, yaw: 0 }, player: { x: -13, z: 5 } },
  { name: 'Player behind car', car: { x: -4, z: 16, yaw: 0 }, player: { x: -3, z: 23.5 } },
  { name: 'Facing boundary', car: { x: 31.85, z: 10, yaw: -Math.PI / 2 }, player: { x: 20, z: 20 } },
  { name: 'Player relocates across mall', car: { x: 28, z: -21, yaw: 0 },
    player: { x: -18, z: -25.65 }, relocation: { x: 8, z: 8 } }
];

function replay({ name, car, player, relocation }) {
  const run = sim.newRun();
  Object.assign(run.car, car, { mode: 'chase', pressure: 1 });
  Object.assign(run.player, player);
  let steps = 0;
  let reverse = 0;
  let recovery = 0;
  let stationary = 0;
  let longestStop = 0;
  let shifts = 0;
  assert(sim.isCarPoseClear(run.car), name + ' starts inside an obstacle.');
  while (steps < timeout * hz && run.result === 'playing') {
    if (steps === 4 * hz && relocation) Object.assign(run.player, relocation);
    const { x, z, yaw, gear } = run.car;
    sim.step(run, still, dt);
    assert.equal(run.car.mode, 'chase', name + ' dropped the active pursuit.');
    assert(sim.isCarPoseClear(run.car), name + ' entered an obstacle.');
    if (run.car.x === x && run.car.z === z) assert.equal(run.car.yaw, yaw, name + ' pivoted while stationary.');
    if (run.car.gear !== gear) shifts++;
    if (run.car.speed < -0.35) reverse++;
    if (run.car.maneuver || run.car.backOut > 0) recovery++;
    stationary = Math.abs(run.car.speed) < 0.35 ? stationary + 1 : 0;
    longestStop = Math.max(longestStop, stationary);
    steps++;
  }
  return { name, result: run.result, seconds: steps / hz, reverse: reverse / hz,
    recovery: recovery / hz, longestStop: longestStop / hz, shifts };
}

const results = scenarios.map(replay);
const hits = results.filter(result => result.result === 'dead').length;
const average = key => (results.reduce((sum, result) => sum + result[key], 0) / results.length).toFixed(2);
console.log('Seed %d. Caught %d/%d. Mean time %ss, reverse %ss, recovery %ss.',
  initialSeed, hits, results.length, average('seconds'), average('reverse'), average('recovery'));
const stalled = results.filter(result => result.result !== 'dead' || result.longestStop > 3 || result.shifts > 16);
if (stalled.length) console.table(stalled);
assert.equal(stalled.length, 0, 'A pursuit stalled or repeatedly changed gear.');

const escape = sim.newRun();
for (let frame = 0; frame < 20 * hz && escape.result === 'playing'; frame++) {
  const forward = escape.player.z > -25.33;
  sim.step(escape, { ...still, forward, left: !forward, sprint: frame < 210 }, dt);
}
assert.equal(escape.result, 'won', 'The foot-only extraction route became impassable.');
console.log('The foot-only extraction route is still playable.');
