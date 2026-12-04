'use strict';

const HeadlightsSimulation = (() => {
  const playerRadius = 0.34;
  const walkSpeed = 4.6;
  const sprintSpeed = 7.6;
  const carLength = 4.18;
  const carWidth = 1.84;
  const wheelbase = 2.63;
  const maxSteering = 0.60;
  const attackSteering = 0.73;
  const carClearance = 2.31;
  const attackThreshold = 0.48;
  const ramThreshold = 0.74;
  const cans = [
    { x: 18.4, z: 12.0 }, { x: 19.1, z: 13.05 },
    { x: -18.4, z: 7.9 }, { x: -17.25, z: 7.7 },
    { x: 13.15, z: -6.1 }, { x: 27.1, z: -7.5 }
  ];
  const spawn = { x: -2.35, z: 24 };
  const extraction = { minX: -27.5, maxX: -22.8, minZ: -27.8, maxZ: -24.0 };
  const obstacles = [
    { id: 'westShops', minX: -30, maxX: -3.2, minZ: -22.8, maxZ: -9, height: 5.6 },
    { id: 'eastShops', minX: -1.5, maxX: 24, minZ: -22.8, maxZ: -9, height: 5.6 },
    { id: 'westBarrier', minX: -11.4, maxX: -7.1, minZ: 5.2, maxZ: 6.35, height: 1.08 },
    { id: 'eastBarrier', minX: 5.6, maxX: 11.7, minZ: -0.6, maxZ: 0.55, height: 1.08 },
    { id: 'westDumpster', minX: -25.1, maxX: -21.9, minZ: -6.4, maxZ: -4.7, height: 1.65 },
    { id: 'eastDumpster', minX: 14.1, maxX: 17.3, minZ: -6.3, maxZ: -4.6, height: 1.65 },
    { id: 'rearDumpster', minX: 12.1, maxX: 16.8, minZ: -22.8, maxZ: -21.2, height: 1.65 },
    { id: 'westPole', minX: -15.26, maxX: -14.74, minZ: 14.74, maxZ: 15.26, height: 7.2 },
    { id: 'eastPole', minX: 14.74, maxX: 15.26, minZ: 16.74, maxZ: 17.26, height: 7.2 },
    { id: 'shopPole', minX: 6.74, maxX: 7.26, minZ: -4.26, maxZ: -3.74, height: 5 },
    ...[-26.55, -24.75].map((z, index) => ({
      id: 'bollard' + index, minX: -21.85, maxX: -21.55, minZ: z - 0.15, maxZ: z + 0.15, height: 1.07
    }))
  ];
  const bounds = { minX: -34, maxX: 34, minZ: -28.5, maxZ: 28.5 };
  const nodeCoordinates = [
    [27.5, 10.5], [1, 13], [-10, 13], [-22, 17], [-30, 10], [-28, 0],
    [-17, 0], [-5, 1.5], [1, 5], [9, 5], [18.5, 4.5], [27.5, 6],
    [28.5, -5], [28.5, -18], [28.5, -25.65], [21, -25.65], [14, -25.65],
    [5, -25.65], [-3, -25.65], [-13, -25.65], [-19, -25.65],
    [-29, 23], [-17, 23], [0, 24], [13, 24], [29, 23],
    [2, -5.8], [-8, -5.8], [-16.5, -5.8], [21, -5.4], [-14.5, 20]
  ];
  const patrol = [0, 1, 30, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 19, 20, 17, 15, 14, 13, 12, 11];
  const nodes = nodeCoordinates.map(([x, z]) => ({ x, z }));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const mix = (from, to, amount) => from + (to - from) * amount;

  function inBounds(point, margin) {
    return point.x >= bounds.minX + margin && point.x <= bounds.maxX - margin
      && point.z >= bounds.minZ + margin && point.z <= bounds.maxZ - margin;
  }

  function segmentIntersects(a, b, box, margin = 0) {
    let entry = 0;
    let exit = 1;
    for (const [axis, min, max] of [
      ['x', box.minX - margin, box.maxX + margin],
      ['z', box.minZ - margin, box.maxZ + margin]
    ]) {
      const delta = b[axis] - a[axis];
      if (Math.abs(delta) < 1e-9) {
        if (a[axis] < min || a[axis] > max) return false;
        continue;
      }
      const t1 = (min - a[axis]) / delta;
      const t2 = (max - a[axis]) / delta;
      entry = Math.max(entry, Math.min(t1, t2));
      exit = Math.min(exit, Math.max(t1, t2));
      if (entry > exit) return false;
    }
    return true;
  }

  function isDriveClear(a, b) {
    return inBounds(a, carClearance) && inBounds(b, carClearance)
      && obstacles.every(box => !segmentIntersects(a, b, box, carClearance));
  }

  function circleOverlapsBox(x, z, radius, box) {
    const dx = x - clamp(x, box.minX, box.maxX);
    const dz = z - clamp(z, box.minZ, box.maxZ);
    return dx * dx + dz * dz < radius * radius;
  }

  function canPlayerStand(x, z, y = 0) {
    return inBounds({ x, z }, playerRadius)
      && obstacles.every(box => y >= box.height || !circleOverlapsBox(x, z, playerRadius, box));
  }

  const edges = nodes.map((node, from) => nodes.flatMap((other, to) => {
    const length = distance(node, other);
    return from !== to && length <= 23 && isDriveClear(node, other) ? [{ to, length }] : [];
  }));

  function projectToRoad(target) {
    let closest = nodes[0];
    let gap = Infinity;
    for (let from = 0; from < nodes.length; from++) {
      const a = nodes[from];
      for (const { to } of edges[from]) {
        if (to < from) continue;
        const b = nodes[to];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = clamp(((target.x - a.x) * dx + (target.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
        const point = { x: a.x + dx * t, z: a.z + dz * t };
        const d = distance(point, target);
        if (d < gap) {
          closest = point;
          gap = d;
        }
      }
    }
    return closest;
  }

  function planRoute(start, target) {
    const goal = isDriveClear(target, target) && nodes.some(node => isDriveClear(node, target))
      ? target : projectToRoad(target);
    const onRoad = isDriveClear(start, start);
    const connects = node => onRoad ? isDriveClear(start, node) : canReenterRoad(start, node);
    if (connects(goal)) return [goal];

    const costs = nodes.map(node => connects(node) ? distance(start, node) : Infinity);
    const previous = nodes.map(() => -1);
    const visited = new Set();
    let bestCost = Infinity;
    let bestNode = -1;

    while (visited.size < nodes.length) {
      let current = -1;
      for (let i = 0; i < nodes.length; i++) {
        if (!visited.has(i) && costs[i] < (current === -1 ? bestCost : costs[current])) current = i;
      }
      if (current === -1) break;
      visited.add(current);
      const node = nodes[current];
      const total = costs[current] + distance(node, goal);
      if (total < bestCost && isDriveClear(node, goal)) {
        bestCost = total;
        bestNode = current;
      }
      for (const { to, length } of edges[current]) {
        const next = costs[current] + length;
        if (next < costs[to]) {
          costs[to] = next;
          previous[to] = current;
        }
      }
    }

    if (bestNode === -1) return [];
    const route = [goal];
    for (let i = bestNode; i !== -1; i = previous[i]) route.push(nodes[i]);
    return route.reverse().filter((point, i, all) => i === 0 || distance(point, all[i - 1]) > 0.01);
  }

  function hasLineOfSight(car, player) {
    const dx = player.x - car.x;
    const dz = player.z - car.z;
    const range = Math.hypot(dx, dz);
    const tracking = car.mode === 'follow' || car.mode === 'chase';
    if (range > (tracking ? 38 : 32)) return false;
    const front = -Math.sin(car.yaw) * dx - Math.cos(car.yaw) * dz;
    if (range > 5.5 && front < range * (tracking ? 0.03 : 0.44)) return false;
    return obstacles.every(box => box.height < 1.2 || !segmentIntersects(car, player, box));
  }

  function newRun() {
    return {
      result: 'playing',
      player: {
        ...spawn, y: 0, verticalSpeed: 0, grounded: true, yaw: 0, pitch: -0.025,
        travel: 0, gait: 0, stamina: 1, recovery: 0, winded: false
      },
      car: {
        ...nodes[patrol[0]], yaw: Math.PI / 2, speed: 0, steer: 0, gear: 1, shiftIn: 0,
        travel: 0, mode: 'patrol', patrolIndex: 1, pressure: 0, load: 0,
        route: [], routeGoal: null, directRam: false, repathIn: 0, unseen: 0, lastKnown: null, searchLeft: 0,
        searchTargets: [], searchIndex: 0, progress: null, maneuver: null,
        lunge: null, lungeCooldown: 0, backOut: 0, recoverySide: 0, recoveryTarget: null, reverseCommit: 0,
        impact: null, impactCooldown: 0
      },
      cans: cans.map(({ x, z }) => ({ x, z, vx: 0, vz: 0, yaw: 0, roll: 0, tip: 0, tipped: false })),
      canImpact: 0
    };
  }

  function canPlayerStep(run, x, z, y) {
    if (!canPlayerStand(x, z, y)) return false;
    const shifts = [];
    for (const can of run.cans) {
      const gap = Math.hypot(can.x - x, can.z - z);
      const radius = can.tipped ? 0.38 : 0.29;
      const separation = playerRadius + radius;
      if (y >= canTop(can) || gap >= separation || gap >= distance(can, run.player)) continue;
      const dx = can.x - run.player.x;
      const dz = can.z - run.player.z;
      const length = Math.hypot(dx, dz) || 1;
      const nextX = x + dx / length * separation;
      const nextZ = z + dz / length * separation;
      if (!canRoll(nextX, nextZ, radius)) return false;
      shifts.push({ can, x: nextX, z: nextZ });
    }
    for (const shift of shifts) Object.assign(shift.can, { x: shift.x, z: shift.z });
    return true;
  }

  function canTop(can) {
    return can.tipped ? 0.57 : 0.76;
  }

  function movePlayer(run, input, dt) {
    const { player } = run;
    const forward = Number(input.forward) - Number(input.back);
    const side = Number(input.right) - Number(input.left);
    const magnitude = Math.hypot(forward, side);
    if (!input.sprint && player.stamina >= 0.22) player.winded = false;
    const sprinting = magnitude > 0 && input.sprint && !player.winded;
    if (input.jump && player.grounded) {
      player.verticalSpeed = 6.85;
      player.grounded = false;
    }

    const previousY = player.y;
    if (!player.grounded) player.verticalSpeed -= 17.8 * dt;
    player.y += player.verticalSpeed * dt;
    let moved = 0;
    if (magnitude) {
      const step = (sprinting ? sprintSpeed : walkSpeed) * dt / magnitude;
      const dx = (Math.cos(player.yaw) * side - Math.sin(player.yaw) * forward) * step;
      const dz = (-Math.sin(player.yaw) * side - Math.cos(player.yaw) * forward) * step;
      const x = player.x;
      const z = player.z;
      const clearance = Math.max(previousY, player.y);
      if (dx && canPlayerStep(run, x + dx, z, clearance)) player.x += dx;
      if (dz && canPlayerStep(run, player.x, z + dz, clearance)) player.z += dz;
      moved = Math.hypot(player.x - x, player.z - z);
      player.travel += moved;
    }

    if (player.verticalSpeed <= 0) {
      let floor = 0;
      for (const box of obstacles) {
        if (previousY >= box.height && circleOverlapsBox(player.x, player.z, playerRadius, box)) {
          floor = Math.max(floor, box.height);
        }
      }
      for (const can of run.cans) {
        const top = canTop(can);
        if (previousY >= top && distance(player, can) < playerRadius + (can.tipped ? 0.38 : 0.29)) {
          floor = Math.max(floor, top);
        }
      }
      player.grounded = player.y <= floor;
      if (player.grounded) {
        player.y = floor;
        player.verticalSpeed = 0;
      }
    }

    if (sprinting && moved > 0) {
      player.stamina = Math.max(0, player.stamina - dt / 3.5);
      player.recovery = 0.55;
      if (player.stamina === 0) player.winded = true;
    } else {
      player.recovery = Math.max(0, player.recovery - dt);
      if (player.recovery === 0 && !input.sprint) player.stamina = Math.min(1, player.stamina + dt / 2.5);
    }
    const target = player.grounded ? Math.min(1, moved / (walkSpeed * dt)) : 0;
    player.gait += (target - player.gait) * Math.min(1, 12 * dt);
  }

  function bodyOverlapsBox(car, box) {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const halfWidth = carWidth / 2 + 0.045;
    const halfLength = carLength / 2 + 0.045;
    const boxWidth = (box.maxX - box.minX) / 2;
    const boxLength = (box.maxZ - box.minZ) / 2;
    const x = (box.minX + box.maxX) / 2 - car.x;
    const z = (box.minZ + box.maxZ) / 2 - car.z;
    const cx = Math.abs(c);
    const sz = Math.abs(s);
    return Math.abs(x) < boxWidth + halfWidth * cx + halfLength * sz
      && Math.abs(z) < boxLength + halfWidth * sz + halfLength * cx
      && Math.abs(x * c - z * s) < halfWidth + boxWidth * cx + boxLength * sz
      && Math.abs(x * s + z * c) < halfLength + boxWidth * sz + boxLength * cx;
  }

  function isCarPoseClear(car) {
    const c = Math.abs(Math.cos(car.yaw));
    const s = Math.abs(Math.sin(car.yaw));
    const halfWidth = (carWidth / 2 + 0.045) * c + (carLength / 2 + 0.045) * s;
    const halfLength = (carWidth / 2 + 0.045) * s + (carLength / 2 + 0.045) * c;
    return car.x >= bounds.minX + halfWidth && car.x <= bounds.maxX - halfWidth
      && car.z >= bounds.minZ + halfLength && car.z <= bounds.maxZ - halfLength
      && obstacles.every(box => !bodyOverlapsBox(car, box));
  }

  function collisionNormal(car) {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const width = carWidth / 2 + 0.045;
    const length = carLength / 2 + 0.045;
    const extentX = width * Math.abs(c) + length * Math.abs(s);
    const extentZ = width * Math.abs(s) + length * Math.abs(c);
    if (car.x < bounds.minX + extentX) return { x: 1, z: 0 };
    if (car.x > bounds.maxX - extentX) return { x: -1, z: 0 };
    if (car.z < bounds.minZ + extentZ) return { x: 0, z: 1 };
    if (car.z > bounds.maxZ - extentZ) return { x: 0, z: -1 };

    const box = obstacles.find(obstacle => bodyOverlapsBox(car, obstacle));
    const dx = car.x - (box.minX + box.maxX) / 2;
    const dz = car.z - (box.minZ + box.maxZ) / 2;
    const boxWidth = (box.maxX - box.minX) / 2;
    const boxLength = (box.maxZ - box.minZ) / 2;
    let shallowest = Infinity;
    let normal;
    for (const [x, z] of [[1, 0], [0, 1], [c, -s], [s, c]]) {
      const offset = dx * x + dz * z;
      const depth = boxWidth * Math.abs(x) + boxLength * Math.abs(z)
        + width * Math.abs(x * c - z * s) + length * Math.abs(x * s + z * c) - Math.abs(offset);
      if (depth < shallowest) {
        shallowest = depth;
        const sign = offset < 0 ? -1 : 1;
        normal = { x: x * sign, z: z * sign, box };
      }
    }
    return normal;
  }

  function canReenterRoad(start, node) {
    const dx = node.x - start.x;
    const dz = node.z - start.z;
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.44));
    const yaw = Math.atan2(-dx, -dz);
    for (let i = 0; i <= count; i++) {
      if (!isCarPoseClear({ x: start.x + dx * i / count, z: start.z + dz * i / count, yaw })) return false;
    }
    return true;
  }

  function canRamFrom(start, target) {
    const gap = distance(start, target);
    if (gap < 0.1) return true;
    const approach = Math.max(0.01, gap - carLength / 2 - 0.12) / gap;
    return canReenterRoad(start, {
      x: mix(start.x, target.x, approach), z: mix(start.z, target.z, approach)
    });
  }

  function drivenPose(car, steer, travel) {
    const turn = travel * Math.tan(steer) / wheelbase;
    const yaw = car.yaw + turn;
    const middle = car.yaw + turn / 2;
    const chord = turn === 0 ? travel : travel * Math.sin(turn / 2) / (turn / 2);
    return {
      x: car.x - Math.sin(middle) * chord + wheelbase / 2 * (Math.sin(car.yaw) - Math.sin(yaw)),
      z: car.z - Math.cos(middle) * chord + wheelbase / 2 * (Math.cos(car.yaw) - Math.cos(yaw)),
      yaw
    };
  }

  function headingError(car, point, gear) {
    const target = Math.atan2(car.x - point.x, car.z - point.z);
    const angle = target - car.yaw - (gear === -1 ? Math.PI : 0);
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }

  function probeDrive(car, steer, gear, reach) {
    const steps = Math.ceil(reach / 0.28);
    let pose = car;
    let clear = 0;
    for (let i = 1; i <= steps; i++) {
      const gap = reach * i / steps;
      const next = drivenPose(car, steer, gear * gap);
      if (!isCarPoseClear(next)) break;
      pose = next;
      clear = gap;
    }
    return { pose, clear };
  }

  function chooseSteer(car, target, gear, reach, urgency = 0) {
    const error = headingError(car, target, gear);
    const lock = car.mode === 'chase' ? attackSteering : maxSteering;
    const aim = clamp(error * 1.55 * gear, -lock, lock);
    const gap = distance(car, target);
    let best;
    for (const steer of [aim, 0, -0.3, 0.3, -lock, lock]) {
      const { pose, clear } = probeDrive(car, steer, gear, reach);
      const remaining = distance(pose, target);
      const alignment = remaining < 1.1 ? 0 : Math.abs(headingError(pose, target, gear));
      const score = Math.min(clear, 2.4) * mix(1.25, 0.72, urgency)
        + mix(0.7, 1.12, urgency) * (gap - remaining)
        - mix(0.8, 1.05, urgency) * alignment - 0.7 * Math.abs(steer - aim);
      if (!best || score > best.score) best = { steer, clear, score };
    }
    return best;
  }

  function planManeuver(car, target) {
    // Search poses with short forward and reverse arcs that fit the actual body.
    const first = { pose: car, cost: 0, rank: distance(car, target), gear: car.gear, steer: car.steer };
    const queue = [first];
    const visited = new Map();
    const arc = 0.88;
    for (let count = 0; count < 3200 && queue.length; count++) {
      const current = queue.pop();
      const gap = distance(current.pose, target);
      if (gap < 0.86) {
        const path = [];
        for (let item = current; item.previous; item = item.previous) {
          path.push({ steer: item.steer, gear: item.gear, remaining: arc });
        }
        return path.reverse();
      }

      for (const gear of [1, -1]) {
        for (const steer of [0, -0.3, 0.3, -maxSteering, maxSteering]) {
          const { pose, clear } = probeDrive(current.pose, steer, gear, arc);
          if (clear < arc) continue;
          const angle = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
          const key = [Math.round(pose.x * 2.2), Math.round(pose.z * 2.2), Math.round(angle * 6), gear].join();
          const cost = current.cost + arc * (gear === -1 ? 1.18 : 1)
            + (gear === current.gear ? 0 : 0.7) + Math.abs(steer - current.steer) * 0.18;
          if (visited.has(key) && visited.get(key) <= cost) continue;
          visited.set(key, cost);
          const rank = cost + distance(pose, target) * 1.58;
          const next = { pose, cost, rank, gear, steer, previous: current };
          let min = 0;
          let max = queue.length;
          while (min < max) {
            const middle = (min + max) >>> 1;
            if (queue[middle].rank > rank) min = middle + 1;
            else max = middle;
          }
          queue.splice(min, 0, next);
        }
      }
    }
    return [];
  }

  function followManeuver(car, dt) {
    const action = car.maneuver[0];
    if (!action) {
      car.maneuver = null;
      car.repathIn = 0;
      return;
    }
    const { steer, gear, remaining } = action;
    const next = car.maneuver[1];
    const changesDirection = next && next.gear !== gear;
    const changesSteer = next && Math.abs(next.steer - steer) > 0.001;
    const brakeAtEnd = !next || changesDirection || changesSteer;
    car.gear = gear;
    if (Math.abs(car.steer - steer) > 0.001) {
      car.speed = 0;
      applyDrive(car, steer, 0, dt);
      return;
    }

    const topSpeed = mix(2.6, 4.7, drivingUrgency(car));
    const speed = brakeAtEnd ? Math.min(topSpeed, Math.sqrt(2 * 7 * remaining)) : topSpeed;
    const previousTravel = car.travel;
    applyDrive(car, steer, gear * speed, dt, remaining);
    action.remaining -= Math.abs(car.travel - previousTravel);
    if (action.remaining < 1e-6) {
      if (brakeAtEnd) car.speed = 0;
      car.maneuver.shift();
    } else if (car.speed === 0) {
      car.maneuver = null;
      car.repathIn = 0;
    }
  }

  function drivingUrgency(car) {
    if (car.mode === 'chase') return clamp((car.pressure - attackThreshold) / (1 - attackThreshold), 0, 1);
    if (car.mode === 'search') return car.pressure * 0.48;
    return 0;
  }

  function pointAhead(car) {
    const lead = Math.min(0.52, distance(car, car.lastKnown) / 30) * drivingUrgency(car);
    const { x, z, vx, vz } = car.lastKnown;
    const point = { x: x + vx * lead, z: z + vz * lead };
    if (canPlayerStand(point.x, point.z) && obstacles.every(box => !segmentIntersects(car.lastKnown, point, box))) {
      return point;
    }
    return car.lastKnown;
  }

  function updateIntent(car, player, dt) {
    car.repathIn -= dt;
    const seen = hasLineOfSight(car, player);
    const pursuing = car.mode === 'chase';
    if (seen || pursuing) {
      car.pressure = Math.min(1, car.pressure + dt * (distance(car, player) < 20 ? 0.205 : 0.15));
      const mode = pursuing || car.pressure >= attackThreshold ? 'chase' : 'follow';
      if (car.mode !== mode) {
        car.mode = mode;
        car.repathIn = 0;
        if (mode === 'chase') {
          car.maneuver = null;
          car.progress = null;
          car.gear = 1;
        }
      }
      const prior = car.lastKnown;
      const continuous = prior && (pursuing || car.unseen === 0);
      car.lastKnown = {
        x: player.x, z: player.z,
        vx: continuous ? mix(prior.vx ?? 0, clamp((player.x - prior.x) / dt, -sprintSpeed, sprintSpeed), 0.2) : 0,
        vz: continuous ? mix(prior.vz ?? 0, clamp((player.z - prior.z) / dt, -sprintSpeed, sprintSpeed), 0.2) : 0
      };
      car.unseen = seen ? 0 : car.unseen + dt;
    } else if (car.mode === 'follow') {
      car.unseen += dt;
      if (car.unseen >= 1.45) {
        car.mode = 'search';
        car.searchLeft = Infinity;
        car.searchIndex = 0;
        const nearby = [...nodes].sort((a, b) => distance(a, car.lastKnown) - distance(b, car.lastKnown));
        car.searchTargets = [car.lastKnown, ...nearby.slice(0, 4)];
        car.repathIn = 0;
      }
    } else if (car.mode === 'search') {
      car.pressure = Math.max(0, car.pressure - 0.018 * dt);
      car.searchLeft -= dt;
      if (car.searchLeft <= 0) {
        car.mode = 'patrol';
        car.repathIn = 0;
        const closest = patrol.reduce((best, index, i) => (
          distance(car, nodes[index]) < distance(car, nodes[patrol[best]]) ? i : best
        ), 0);
        car.patrolIndex = (closest + 1) % patrol.length;
      }
    } else {
      car.pressure = Math.max(0, car.pressure - 0.07 * dt);
    }

    if (car.repathIn <= 0) {
      let target = nodes[patrol[car.patrolIndex]];
      if (car.mode === 'follow') target = car.lastKnown;
      if (car.mode === 'chase') target = pointAhead(car);
      if (car.mode === 'search') target = car.searchTargets[car.searchIndex];
      const directRam = car.mode === 'chase' && Math.abs(headingError(car, target, 1)) < 1.15
        && canRamFrom(car, target);
      if (directRam) {
        car.route = [target];
        car.routeGoal = target;
        car.directRam = true;
      } else if (car.mode !== 'chase' || !car.route.length || !car.routeGoal
        || distance(car.routeGoal, target) > 1.2 || (car.directRam && car.progress?.time > 0.8)) {
        car.route = planRoute(car, target);
        car.routeGoal = target;
        car.directRam = false;
      }
      car.repathIn = car.mode === 'chase' ? 0.22 : car.mode === 'follow' ? 0.24 : Infinity;
    }
  }

  function tryLunge(car, dt) {
    if (!car.lunge && car.mode === 'chase' && car.pressure >= ramThreshold && car.lungeCooldown <= 0
      && car.unseen === 0 && car.speed > -0.5 && distance(car, car.lastKnown) < 16
      && Math.abs(headingError(car, car.lastKnown, 1)) < 0.42) {
      // Commit to the visible player's line, even when the route planner would stop short.
      const target = pointAhead(car);
      const heading = Math.atan2(car.x - target.x, car.z - target.z);
      car.lunge = { x: target.x - Math.sin(heading) * 2.8, z: target.z - Math.cos(heading) * 2.8, left: 1.12 };
      car.lungeCooldown = 2.4;
    }
    if (!car.lunge) return false;
    car.lunge.left -= dt;
    if (car.unseen === 0) {
      const target = pointAhead(car);
      if (Math.abs(headingError(car, target, 1)) < 0.82) {
        const heading = Math.atan2(car.x - target.x, car.z - target.z);
        car.lunge.x = target.x - Math.sin(heading) * 2.8;
        car.lunge.z = target.z - Math.cos(heading) * 2.8;
      }
    }
    if (car.lunge.left <= 0 || distance(car, car.lunge) < 1.1) {
      car.lunge = null;
      car.repathIn = 0;
      return false;
    }
    const steer = clamp(headingError(car, car.lunge, 1) * 1.45, -0.48, 0.48);
    const curveLimit = Math.sqrt(9.4 * wheelbase / Math.max(0.08, Math.abs(Math.tan(steer))));
    car.gear = 1;
    applyDrive(car, steer, Math.min(15.8, curveLimit), dt);
    return true;
  }

  function recoverySteer(car) {
    const reach = 1.4;
    const options = [0, -0.38, 0.38];
    return options.reduce((result, steer) => {
      const { clear, pose } = probeDrive(car, steer, car.gear, reach);
      const alignment = Math.abs(headingError(pose, car.route[0] ?? car.lastKnown, 1));
      const score = clear - alignment * 0.28 + steer * car.recoverySide * 0.3;
      return score > result.score ? { clear, steer, score } : result;
    }, { clear: 0, steer: 0, score: -Infinity });
  }

  function followBackOut(car, dt) {
    car.backOut -= dt;
    const best = recoverySteer(car);
    if (best.clear < 0.18 || car.backOut <= 0) {
      car.backOut = 0;
      car.gear = 1;
      car.repathIn = 0;
      car.routeGoal = null;
      applyDrive(car, 0, 0, dt);
      return;
    }
    applyDrive(car, best.steer, car.gear * Math.min(4.8, Math.sqrt(best.clear * 12)), dt);
  }

  function startBackOut(car, time, direction = -1) {
    car.gear = direction;
    car.backOut = time;
    car.reverseCommit = 0;
    car.recoveryTarget = car.lastKnown;
    car.recoverySide = Math.sign(car.steer) || -car.recoverySide || 1;
  }

  function lacksTurningRoom(car, reach) {
    return [-attackSteering, attackSteering].every(steer => probeDrive(car, steer, 1, reach).clear < reach);
  }

  function canSwingForward(car, target, angle, steerDirection) {
    const steer = steerDirection * attackSteering;
    const reach = (angle - 0.6) * wheelbase / Math.tan(attackSteering);
    const { pose, clear } = probeDrive(car, steer, 1, reach);
    return clear >= reach && Math.abs(headingError(pose, target, 1)) < angle - 0.3;
  }

  function planChaseRecovery(car, target) {
    const gap = distance(car, target);
    const fraction = Math.min(1, 4 / Math.max(gap, 0.01));
    const localTarget = { x: mix(car.x, target.x, fraction), z: mix(car.z, target.z, fraction) };
    const path = planManeuver(car, localTarget).slice(0, 3);
    if (path.length) {
      car.maneuver = path;
      car.recoveryTarget = car.lastKnown;
    }
    car.routeGoal = null;
    car.repathIn = 0;
    car.progress = null;
  }

  function moveCar(car, player, dt) {
    car.impact = null;
    car.impactCooldown -= dt;
    car.lungeCooldown -= dt;
    car.reverseCommit = Math.max(0, car.reverseCommit - dt);
    updateIntent(car, player, dt);
    const pursuing = car.mode === 'chase';
    const recovering = car.backOut > 0 || car.maneuver;
    if (pursuing && recovering && car.recoveryTarget && distance(car.recoveryTarget, car.lastKnown) > 2.4
      && Math.abs(headingError(car, car.lastKnown, 1)) < 0.55 && canRamFrom(car, car.lastKnown)) {
      car.backOut = 0;
      car.maneuver = null;
      car.gear = 1;
      car.route = [car.lastKnown];
      car.routeGoal = car.lastKnown;
      car.repathIn = 0;
    }
    if (car.backOut > 0) {
      followBackOut(car, dt);
      return;
    }
    if (car.maneuver) {
      followManeuver(car, dt);
      return;
    }
    if (tryLunge(car, dt)) return;
    while (car.route.length && distance(car, car.route[0]) < (car.route.length > 1 ? 1.25 : 0.85)) {
      car.route.shift();
    }
    let target = car.route[0];
    if (!target && pursuing) {
      const road = projectToRoad(car);
      target = distance(car, road) > 1.4 ? road : car.lastKnown;
    }
    if (!target) {
      car.progress = null;
      if (car.mode === 'patrol') car.patrolIndex = (car.patrolIndex + 1) % patrol.length;
      if (car.mode === 'search') {
        if (car.searchLeft === Infinity) car.searchLeft = 10;
        car.searchIndex = (car.searchIndex + 1) % car.searchTargets.length;
      }
      if (car.mode !== 'chase' && car.mode !== 'follow') car.repathIn = 0;
      applyDrive(car, 0, 0, dt);
      return;
    }

    if (car.route.length > 1 && distance(car, target) < 2.8 && isDriveClear(car, car.route[1])) {
      car.route.shift();
      target = car.route[0];
    }
    car.shiftIn -= dt;
    const bearing = headingError(car, target, 1);
    const angle = Math.abs(bearing);
    const gap = distance(car, target);
    const urgency = drivingUrgency(car);
    const progress = car.progress;
    if (!progress || distance(progress.target, target) > 2.2 || gap < progress.gap - 0.6) {
      car.progress = { target, gap, time: 0 };
    } else if (!pursuing && progress.time > 2.15 && gap > 1.2) {
      // Stop before planning so the first arc starts at the same pose it was checked against.
      applyDrive(car, car.steer, 0, dt);
      if (car.speed === 0) {
        const recoveryTarget = car.route.length > 1 && gap < 3.1 ? car.route[1] : target;
        const path = planManeuver(car, recoveryTarget);
        if (path.length) car.maneuver = path;
        car.progress = null;
        car.repathIn = 0;
      }
      return;
    } else {
      progress.time += dt;
    }

    const reach = 2.45 + car.speed ** 2 / mix(15, 30, urgency);
    if (pursuing) {
      // Start backing only in a confined approach, and clear the bend before shifting forward.
      if (angle > 2.52 && lacksTurningRoom(car, 3.2)) car.reverseCommit = 0.6;
      const roomToTurn = angle <= 1.58 || (car.reverseCommit === 0
        && (car.gear === 1 || canSwingForward(car, target, angle, Math.sign(bearing))));
      car.gear = roomToTurn ? 1 : -1;
    }
    let drive = chooseSteer(car, target, car.gear, reach, urgency);
    if (pursuing) {
      if (car.gear === -1 && drive.clear < 0.6) {
        car.gear = 1;
        car.reverseCommit = 0;
        drive = chooseSteer(car, target, 1, reach, urgency);
      }
      const stalled = Math.abs(car.speed) < 1.5 && drive.clear < 1.05 && car.gear === 1;
      const circling = car.progress.time > 2.1 && gap < 6.5 && angle > 1.3;
      if ((stalled || circling) && car.shiftIn <= 0) {
        car.gear = -1;
        if (recoverySteer(car).clear >= 0.45) {
          startBackOut(car, stalled ? 0.85 : 0.7);
          car.shiftIn = 0.6;
          return;
        }
        car.gear = 1;
        car.shiftIn = 0.35;
      }
      if (car.progress.time > 1.4 && Math.abs(car.speed) < 1.5 && drive.clear < 1.1) {
        applyDrive(car, car.steer, 0, dt);
        if (car.speed === 0) planChaseRecovery(car, target);
        return;
      }
    } else if (car.shiftIn <= 0) {
      const wantsReverse = car.gear === 1 && angle > mix(2.2, 1.98, urgency) && gap < mix(7, 11, urgency)
        && Math.abs(car.speed) < mix(3, 5.2, urgency);
      const wantsForward = car.gear === -1 && angle < mix(1.36, 1.57, urgency);
      if (wantsReverse || wantsForward || drive.clear < 0.55) {
        const other = chooseSteer(car, target, -car.gear, reach, urgency);
        if (other.clear > 0.85) {
          car.gear *= -1;
          car.shiftIn = mix(0.72, 0.24, urgency);
          drive = other;
        }
      }
    }

    const following = clamp(car.pressure / attackThreshold, 0, 1);
    const speedByMode = {
      patrol: 5.2, follow: mix(6.6, 8.7, following),
      chase: mix(10.6, 15.8, urgency), search: mix(4.8, 8.5, urgency)
    };
    const topSpeed = car.gear === 1 ? speedByMode[car.mode] : mix(2.75, 5.6, urgency);
    const curveLimit = Math.sqrt(mix(5.1, 8.9, urgency) * wheelbase / Math.max(0.06, Math.abs(Math.tan(drive.steer))));
    const clearanceLimit = Math.sqrt(2 * mix(7, 13, urgency) * Math.max(0, drive.clear - mix(0.32, 0.05, urgency)));
    const tailGap = car.mode === 'follow' ? distance(car, car.lastKnown) - mix(14, 6, following) : Infinity;
    const contactGap = pursuing && distance(target, car.lastKnown) < 2.65 ? gap + 3.2 : gap - mix(0.55, 0.03, urgency);
    const brakingGap = Math.max(0, Math.min(contactGap, tailGap));
    const goalLimit = Math.sqrt(2 * mix(4.8, 8.5, urgency) * brakingGap);
    applyDrive(car, drive.steer, car.gear * Math.min(topSpeed, curveLimit, clearanceLimit, goalLimit), dt);
  }

  function applyDrive(car, steer, speed, dt, limit = Infinity) {
    const urgency = drivingUrgency(car);
    const steeringRate = mix(2.8, 5.2, urgency) * dt;
    car.steer += clamp(steer - car.steer, -steeringRate, steeringRate);
    if (car.speed * speed < 0) speed = 0;
    const braking = Math.abs(speed) < Math.abs(car.speed);
    const acceleration = car.mode === 'chase' ? mix(5.2, 9.0, urgency) : mix(3.2, 7.0, urgency);
    const rate = (braking ? mix(8.6, 14, urgency) : acceleration) * dt;
    const load = clamp((Math.abs(speed) - Math.abs(car.speed)) / 5.5, 0, 1);
    car.load = mix(car.load, load, Math.min(1, dt * 10));
    car.speed += clamp(speed - car.speed, -rate, rate);
    const travel = clamp(car.speed * dt, -limit, limit);
    if (travel === 0) return;
    const next = drivenPose(car, car.steer, travel);
    if (isCarPoseClear(next)) {
      Object.assign(car, next);
      car.travel += travel;
      return;
    }

    // Keep the last clear pose on the arc before resolving the body contact.
    let safe = 0;
    let blocked = 1;
    for (let i = 0; i < 7; i++) {
      const fraction = (safe + blocked) / 2;
      if (isCarPoseClear(drivenPose(car, car.steer, travel * fraction))) safe = fraction;
      else blocked = fraction;
    }
    const normal = collisionNormal(drivenPose(car, car.steer, travel * blocked));
    const contact = drivenPose(car, car.steer, travel * safe);
    const dx = next.x - car.x;
    const dz = next.z - car.z;
    const intoWall = dx * normal.x + dz * normal.z;
    const speedAlongWall = Math.hypot(dx - intoWall * normal.x, dz - intoWall * normal.z) / dt;
    const speedIntoWall = Math.max(0, -intoWall / dt);
    const scrape = speedAlongWall > 1.1 && speedIntoWall < speedAlongWall * 0.68;
    Object.assign(car, contact);
    car.travel += travel * safe;

    if (car.impactCooldown <= 0 && Math.abs(car.speed) > (scrape ? 1.5 : 1.9)) {
      const side = Math.cos(car.yaw) * normal.x - Math.sin(car.yaw) * normal.z;
      const end = Math.sin(car.yaw) * normal.x + Math.cos(car.yaw) * normal.z;
      const lateral = Math.abs(side) > 0.01 ? Math.sign(side) * carWidth / 2 : 0;
      const longitudinal = Math.abs(end) > 0.01 ? Math.sign(end) * carLength / 2 : 0;
      const x = car.x - Math.cos(car.yaw) * lateral - Math.sin(car.yaw) * longitudinal;
      const z = car.z + Math.sin(car.yaw) * lateral - Math.cos(car.yaw) * longitudinal;
      const box = normal.box;
      car.impact = {
        x: box ? clamp(x, box.minX, box.maxX) : x,
        z: box ? clamp(z, box.minZ, box.maxZ) : z,
        nx: normal.x, nz: normal.z, scrape,
        strength: scrape ? speedAlongWall : Math.max(speedIntoWall, Math.abs(car.speed) * 0.5)
      };
      car.impactCooldown = scrape ? 0.15 : 0.32;
    }

    if (scrape) {
      const slide = {
        x: car.x + (dx - intoWall * normal.x) * (1 - safe) * 0.88,
        z: car.z + (dz - intoWall * normal.z) * (1 - safe) * 0.88,
        yaw: car.yaw
      };
      if (isCarPoseClear(slide)) {
        car.travel += Math.sign(travel) * distance(car, slide);
        Object.assign(car, slide);
        car.speed = Math.sign(travel) * Math.min(Math.abs(car.speed), speedAlongWall * 0.88);
        return;
      }
    }
    car.speed = 0;
    if (car.lunge || (car.mode === 'chase' && speedIntoWall > 1.9)) {
      car.lunge = null;
      car.lungeCooldown = Math.max(car.lungeCooldown, 3.2);
      startBackOut(car, mix(0.62, 0.86, urgency), travel > 0 ? -1 : 1);
      car.routeGoal = null;
      car.repathIn = 0;
    }
  }

  function touchesBody(point, radius, car, width = carWidth, length = carLength) {
    const dx = point.x - car.x;
    const dz = point.z - car.z;
    const cosine = Math.cos(car.yaw);
    const sine = Math.sin(car.yaw);
    const side = Math.max(0, Math.abs(dx * cosine - dz * sine) - width / 2);
    const front = Math.max(0, Math.abs(dx * sine + dz * cosine) - length / 2);
    return side * side + front * front <= radius * radius;
  }

  function canRoll(x, z, radius) {
    return inBounds({ x, z }, radius) && obstacles.every(box => !circleOverlapsBox(x, z, radius, box));
  }

  function moveCans(run, dt) {
    const { car } = run;
    run.canImpact = 0;
    for (const can of run.cans) {
      const radius = can.tipped ? 0.38 : 0.29;
      if (touchesBody(can, radius, car) && Math.abs(car.speed) > 0.25) {
        const dx = can.x - car.x;
        const dz = can.z - car.z;
        const gap = Math.max(0.01, Math.hypot(dx, dz));
        const forwardX = -Math.sin(car.yaw);
        const forwardZ = -Math.cos(car.yaw);
        const kick = Math.max(1.1, Math.abs(car.speed) * 0.8);
        can.vx = forwardX * car.speed * 0.64 + dx / gap * kick;
        can.vz = forwardZ * car.speed * 0.64 + dz / gap * kick;
        if (!can.tipped) run.canImpact = Math.max(run.canImpact, Math.abs(car.speed));
        can.tipped = true;
      }
      if (can.tipped) can.tip = Math.min(Math.PI / 2, can.tip + dt * 6.6);

      const speed = Math.hypot(can.vx, can.vz);
      if (speed < 0.045) {
        can.vx = can.vz = 0;
        continue;
      }
      const x = can.x + can.vx * dt;
      const z = can.z + can.vz * dt;
      if (canRoll(x, can.z, radius)) can.x = x;
      else can.vx *= -0.42;
      if (canRoll(can.x, z, radius)) can.z = z;
      else can.vz *= -0.42;
      can.yaw = Math.atan2(-can.vx, -can.vz);
      can.roll += speed * dt / 0.3;
      const drag = Math.exp(-1.85 * dt);
      can.vx *= drag;
      can.vz *= drag;
    }
  }

  function step(run, input, dt) {
    if (run.result !== 'playing') return;
    movePlayer(run, input, dt);
    moveCar(run.car, run.player, dt);
    moveCans(run, dt);
    const { x, y, z } = run.player;
    const hit = y < 0.96 ? touchesBody(run.player, playerRadius, run.car)
      : touchesBody(run.player, playerRadius, run.car, 1.62, 2.26);
    if (hit) run.result = 'dead';
    else if (x >= extraction.minX && x <= extraction.maxX && z >= extraction.minZ && z <= extraction.maxZ) {
      run.result = 'won';
    }
  }

  return { bounds, obstacles, extraction, nodes, edges, cans, carLength, carWidth, wheelbase,
    newRun, step, canPlayerStand, isDriveClear, isCarPoseClear, hasLineOfSight, planRoute };
})();
