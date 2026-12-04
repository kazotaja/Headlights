'use strict';

const game = document.querySelector('#game');
const frame = document.querySelector('#frame');
const overlay = document.querySelector('#overlay');
const title = document.querySelector('#title');
const capture = document.querySelector('#capture');
const controls = document.querySelector('#controls');
const status = document.querySelector('#status');
const restartButton = document.querySelector('#restart');
const staminaLevel = document.querySelector('#stamina-level');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'low-power' });
} catch (error) {
  game.dataset.mode = 'unavailable';
  capture.hidden = controls.hidden = true;
  status.hidden = false;
  status.textContent = 'WebGL is required to play.';
  throw error;
}

renderer.outputColorSpace = THREE.SRGBColorSpace;
frame.appendChild(renderer.domElement);
const canvas = renderer.domElement;
const camera = new THREE.PerspectiveCamera(68, 1, 0.09, 97);
camera.rotation.order = 'YXZ';
const scene = new THREE.Scene();
const world = buildWorld(scene);
const keys = new Set();
const stepTime = 1 / 60;
const movementKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];

let run = HeadlightsSimulation.newRun();
let started = false;
let lastTime = null;
let accumulator = 0;
let jumpQueued = false;
let audio;

function createEngineSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  const context = new Audio();
  const synth = context.createOscillator();
  const harmonic = context.createOscillator();
  const raspLevel = context.createGain();
  const filter = context.createBiquadFilter();
  const motorLevel = context.createGain();
  const panner = context.createStereoPanner();
  synth.type = 'triangle';
  harmonic.type = 'sawtooth';
  raspLevel.gain.value = 0.23;
  filter.type = 'lowpass';
  filter.Q.value = 1.1;
  motorLevel.gain.value = 0;
  synth.connect(filter);
  harmonic.connect(raspLevel).connect(filter);
  filter.connect(motorLevel).connect(panner).connect(context.destination);
  synth.start();
  harmonic.start();

  function update(car, player, audible) {
    const dx = car.x - player.x;
    const dz = car.z - player.z;
    const distance = Math.hypot(dx, dz);
    const speed = Math.abs(car.speed);
    const rate = 31 + speed * 3.8 + car.pressure * 13 + car.load * (7 + car.pressure * 21);
    const time = context.currentTime;
    const level = audible ? (0.40 + car.load * car.pressure * 0.13) / (1 + (distance / 8) ** 1.7) : 0;
    synth.frequency.setTargetAtTime(rate, time, 0.13);
    harmonic.frequency.setTargetAtTime(rate * 2.04, time, 0.13);
    filter.frequency.setTargetAtTime(115 + speed * 22 + car.pressure * 55 + car.load * 65, time, 0.15);
    motorLevel.gain.setTargetAtTime(level, time, 0.08);
    const lateral = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(distance, 1);
    panner.pan.setTargetAtTime(lateral * 0.91, time, 0.11);
  }

  function impact(duration, frequency, level, pan = 0) {
    const noise = context.createBuffer(1, Math.floor(context.sampleRate * duration), context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
    }
    const crash = context.createBufferSource();
    const darken = context.createBiquadFilter();
    const volume = context.createGain();
    crash.buffer = noise;
    darken.type = 'bandpass';
    darken.frequency.value = frequency;
    volume.gain.value = level;
    const position = context.createStereoPanner();
    position.pan.value = pan;
    crash.connect(darken).connect(volume).connect(position).connect(context.destination);
    crash.start();
  }

  function soundAt(point, player) {
    const dx = point.x - player.x;
    const dz = point.z - player.z;
    const distance = Math.hypot(dx, dz);
    return {
      pan: (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(distance, 1),
      gain: 1 / (1 + distance / 8)
    };
  }

  function canHit(car, player, impactSpeed) {
    const { pan, gain } = soundAt(car, player);
    impact(0.25, 2310, Math.min(impactSpeed / 14, 0.62) * gain, pan);
  }

  function wallHit(contact, player) {
    const { pan, gain } = soundAt(contact, player);
    const volume = Math.min(0.95, 0.16 + contact.strength * 0.092) * gain;
    if (contact.scrape) {
      impact(0.22, 1850, volume * 0.73, pan);
    } else {
      impact(0.38, 410, volume, pan);
      impact(0.15, 1350, volume * 0.55, pan);
    }
  }

  return { context, update, canHit, wallHit, hit: () => impact(0.39, 650, 0.83) };
}

function syncScreen() {
  const active = document.pointerLockElement === canvas;
  const ended = run.result !== 'playing';
  game.dataset.mode = ended ? run.result : active ? 'playing' : started ? 'paused' : 'ready';
  overlay.hidden = active && !ended;
  capture.hidden = controls.hidden = ended;
  status.hidden = restartButton.hidden = !ended;
  title.textContent = run.result === 'dead' ? 'Run down'
    : run.result === 'won' ? 'Escaped' : started ? 'Paused' : 'Headlights';
  capture.textContent = started ? 'Click to resume' : 'Click to play';
  if (ended) {
    status.textContent = run.result === 'won' ? 'You reached the exit.' : 'The car caught you.';
    if (!active) restartButton.focus({ preventScroll: true });
  }
}

function showCaptureError() {
  if (document.pointerLockElement !== canvas && run.result === 'playing') {
    status.textContent = 'Mouse capture failed. Click again to retry.';
    status.hidden = false;
  }
}

function takeControl() {
  try {
    audio ??= createEngineSound();
    audio?.context.resume().catch(() => {});
  } catch (error) {
    console.warn('Engine audio could not start.', error);
  }
  if (document.pointerLockElement === canvas) return;
  try {
    const request = canvas.requestPointerLock();
    request?.catch(showCaptureError);
  } catch {
    showCaptureError();
  }
}

function restart() {
  if (run.result === 'playing') return;
  run = HeadlightsSimulation.newRun();
  world.clearSparks();
  keys.clear();
  accumulator = 0;
  jumpQueued = false;
  syncScreen();
  takeControl();
}

capture.addEventListener('click', takeControl);
restartButton.addEventListener('click', restart);

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) started = true;
  keys.clear();
  jumpQueued = false;
  accumulator = 0;
  syncScreen();
});
document.addEventListener('pointerlockerror', showCaptureError);

document.addEventListener('mousemove', event => {
  if (document.pointerLockElement !== canvas || run.result !== 'playing') return;
  const { player } = run;
  player.yaw -= event.movementX * 0.0024;
  player.pitch = Math.max(-1.32, Math.min(1.32, player.pitch - event.movementY * 0.0024));
});

document.addEventListener('keydown', event => {
  if (event.code === 'KeyR' && !event.repeat && run.result !== 'playing') {
    event.preventDefault();
    restart();
  }
  if (event.code === 'Space' && document.pointerLockElement === canvas && run.result === 'playing') {
    event.preventDefault();
    if (!event.repeat) jumpQueued = true;
  }
  if (movementKeys.includes(event.code) && document.pointerLockElement === canvas) {
    event.preventDefault();
    keys.add(event.code);
  }
});
document.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear();
  jumpQueued = false;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
});

function resize() {
  const { innerWidth: width, innerHeight: height } = window;
  const scale = Math.min(1, 372 / height, 690 / width);
  renderer.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), false);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

function animate(time) {
  const elapsed = lastTime === null ? 0 : Math.min((time - lastTime) / 1000, 0.09);
  lastTime = time;
  const active = document.pointerLockElement === canvas && run.result === 'playing';

  if (active) {
    const input = {
      forward: keys.has('KeyW'), back: keys.has('KeyS'),
      left: keys.has('KeyA'), right: keys.has('KeyD'),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      jump: jumpQueued
    };
    accumulator += elapsed;
    while (accumulator >= stepTime && run.result === 'playing') {
      HeadlightsSimulation.step(run, input, stepTime);
      jumpQueued = input.jump = false;
      if (run.canImpact > 0) audio?.canHit(run.car, run.player, run.canImpact);
      if (run.car.impact) {
        world.throwSparks(run.car.impact);
        audio?.wallHit(run.car.impact, run.player);
      }
      accumulator -= stepTime;
    }
    if (run.result !== 'playing') {
      if (run.result === 'dead') audio?.hit();
      syncScreen();
    }
  }

  const { car, player } = run;
  const bob = Math.sin(player.travel * 4.5) * player.gait;
  camera.position.set(player.x, 1.64 + player.y + bob * 0.043, player.z);
  camera.rotation.set(player.pitch, player.yaw, bob * 0.008, 'YXZ');
  world.car.position.set(car.x, 0, car.z);
  world.car.rotation.y = car.yaw;
  for (const { pivot, wheel, front } of world.wheels) {
    if (front) {
      const curvature = Math.tan(car.steer) / HeadlightsSimulation.wheelbase;
      pivot.rotation.y = Math.atan2(HeadlightsSimulation.wheelbase * curvature, 1 + pivot.position.x * curvature);
    }
    wheel.rotation.x = -car.travel / 0.36;
  }
  run.cans.forEach((can, i) => {
    const { root, tilt, shell } = world.trashCans[i];
    root.position.set(can.x, 0.37 * Math.cos(can.tip) + 0.287 * Math.sin(can.tip), can.z);
    root.rotation.y = can.yaw;
    tilt.rotation.z = -can.tip;
    shell.rotation.y = can.roll;
  });
  if (staminaLevel.value !== player.stamina) staminaLevel.value = player.stamina;
  world.updateSparks(active || run.result === 'dead' ? elapsed : 0);
  audio?.update(car, player, active && run.result === 'playing');
  renderer.render(scene, camera);
  window.requestAnimationFrame(animate);
}

window.addEventListener('resize', resize);
resize();
syncScreen();
window.requestAnimationFrame(animate);
