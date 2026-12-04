'use strict';

const HeadlightsSimulation = (() => {
  const playerRadius = 0.34;
  const walkSpeed = 4.6;
  const sprintSpeed = 7.6;
  const carLength = 4.18;
  const carWidth = 1.84;
  const wheelbase = 2.63;
  const maxSteering = 0.60;
  const carClearance = 2.31;
  const driveSpeed = { patrol: 5.2, chase: 10.1, search: 4.8 };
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
    const chasing = car.mode === 'chase';
    if (range > (chasing ? 37 : 31)) return false;
    const front = -Math.sin(car.yaw) * dx - Math.cos(car.yaw) * dz;
    if (range > 5.5 && front < range * (chasing ? 0.04 : 0.44)) return false;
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
        travel: 0, mode: 'patrol', patrolIndex: 1,
        route: [], repathIn: 0, unseen: 0, lastSeen: null, searchLeft: 0,
        searchTargets: [], searchIndex: 0, progress: null, maneuver: null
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

  function chooseSteer(car, target, gear, reach) {
    const error = headingError(car, target, gear);
    const aim = clamp(error * 1.55 * gear, -maxSteering, maxSteering);
    const gap = distance(car, target);
    let best;
    for (const steer of [aim, 0, -0.3, 0.3, -maxSteering, maxSteering]) {
      const { pose, clear } = probeDrive(car, steer, gear, reach);
      const remaining = distance(pose, target);
      const alignment = remaining < 1.1 ? 0 : Math.abs(headingError(pose, target, gear));
      const score = Math.min(clear, 2.4) * 1.25 + 0.7 * (gap - remaining)
        - 0.8 * alignment - 0.7 * Math.abs(steer - aim);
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

    const speed = brakeAtEnd ? Math.min(2.6, Math.sqrt(2 * 5 * remaining)) : 2.6;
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

  function updateIntent(car, player, dt) {
    car.repathIn -= dt;
    if (hasLineOfSight(car, player)) {
      if (car.mode !== 'chase') car.repathIn = 0;
      car.mode = 'chase';
      car.lastSeen = { x: player.x, z: player.z };
      car.unseen = 0;
    } else if (car.mode === 'chase') {
      car.unseen += dt;
      if (car.unseen >= 1.45) {
        car.mode = 'search';
        car.searchLeft = Infinity;
        car.searchIndex = 0;
        const nearby = [...nodes].sort((a, b) => distance(a, car.lastSeen) - distance(b, car.lastSeen));
        car.searchTargets = [car.lastSeen, ...nearby.slice(0, 4)];
        car.repathIn = 0;
      }
    } else if (car.mode === 'search') {
      car.searchLeft -= dt;
      if (car.searchLeft <= 0) {
        car.mode = 'patrol';
        car.repathIn = 0;
        const closest = patrol.reduce((best, index, i) => (
          distance(car, nodes[index]) < distance(car, nodes[patrol[best]]) ? i : best
        ), 0);
        car.patrolIndex = (closest + 1) % patrol.length;
      }
    }

    if (car.repathIn <= 0) {
      let target = nodes[patrol[car.patrolIndex]];
      if (car.mode === 'chase') target = car.lastSeen;
      if (car.mode === 'search') target = car.searchTargets[car.searchIndex];
      car.route = planRoute(car, target);
      car.repathIn = car.mode === 'chase' ? 0.24 : Infinity;
    }
  }

  function moveCar(car, player, dt) {
    updateIntent(car, player, dt);
    if (car.maneuver) {
      followManeuver(car, dt);
      return;
    }
    while (car.route.length && distance(car, car.route[0]) < (car.route.length > 1 ? 1.25 : 0.85)) {
      car.route.shift();
    }
    let target = car.route[0];
    if (!target) {
      car.progress = null;
      if (car.mode === 'patrol') car.patrolIndex = (car.patrolIndex + 1) % patrol.length;
      if (car.mode === 'search') {
        if (car.searchLeft === Infinity) car.searchLeft = 10;
        car.searchIndex = (car.searchIndex + 1) % car.searchTargets.length;
      }
      if (car.mode !== 'chase') car.repathIn = 0;
      applyDrive(car, 0, 0, dt);
      return;
    }

    if (car.route.length > 1 && distance(car, target) < 2.8 && isDriveClear(car, car.route[1])) {
      car.route.shift();
      target = car.route[0];
    }
    car.shiftIn -= dt;
    const angle = Math.abs(headingError(car, target, 1));
    const gap = distance(car, target);
    const progress = car.progress;
    if (!progress || distance(progress.target, target) > 2.2 || gap < progress.gap - 0.6) {
      car.progress = { target, gap, time: 0 };
    } else if (progress.time > 2.15 && gap > 1.2) {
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

    const reach = 2.45 + car.speed ** 2 / 15;
    let drive = chooseSteer(car, target, car.gear, reach);
    if (car.shiftIn <= 0) {
      const wantsReverse = car.gear === 1 && angle > 2.2 && gap < 7 && Math.abs(car.speed) < 3;
      const wantsForward = car.gear === -1 && angle < 1.36;
      if (wantsReverse || wantsForward || drive.clear < 0.55) {
        const other = chooseSteer(car, target, -car.gear, reach);
        if (other.clear > 0.85) {
          car.gear *= -1;
          car.shiftIn = 0.72;
          drive = other;
        }
      }
    }

    const topSpeed = car.gear === 1 ? driveSpeed[car.mode] : 2.75;
    const curveLimit = Math.sqrt(5.1 * wheelbase / Math.max(0.06, Math.abs(Math.tan(drive.steer))));
    const clearanceLimit = Math.sqrt(2 * 7 * Math.max(0, drive.clear - 0.32));
    const goalLimit = Math.sqrt(2 * 4.8 * Math.max(0, gap - 0.55));
    applyDrive(car, drive.steer, car.gear * Math.min(topSpeed, curveLimit, clearanceLimit, goalLimit), dt);
  }

  function applyDrive(car, steer, speed, dt, limit = Infinity) {
    car.steer += clamp(steer - car.steer, -2.8 * dt, 2.8 * dt);
    if (car.speed * speed < 0) speed = 0;
    const braking = Math.abs(speed) < Math.abs(car.speed);
    const rate = (braking ? 8.6 : car.mode === 'chase' ? 5.05 : 3.2) * dt;
    car.speed += clamp(speed - car.speed, -rate, rate);
    const travel = clamp(car.speed * dt, -limit, limit);
    const next = drivenPose(car, car.steer, travel);
    if (isCarPoseClear(next)) {
      Object.assign(car, next);
      car.travel += travel;
    } else {
      car.speed = 0;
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
