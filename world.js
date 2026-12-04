'use strict';

function buildWorld(scene) {
  const { bounds, obstacles, extraction, cans, carWidth, carLength, wheelbase } = HeadlightsSimulation;
  let seed = 11743;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function texture(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const map = new THREE.CanvasTexture(canvas);
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestMipmapLinearFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }

  function speckle(ctx, w, h, count, alpha) {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = random() > 0.48 ? 'rgba(0,0,0,' + (random() * alpha) + ')'
        : 'rgba(220,211,188,' + (random() * alpha * 0.65) + ')';
      ctx.fillRect(Math.floor(random() * w), Math.floor(random() * h), random() > 0.9 ? 3 : 1, 1);
    }
  }

  const asphaltMap = texture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#424947';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 13500, 0.27);
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = '#1a252538';
      ctx.fillRect(random() * w, random() * h, 2 + random() * 15, 1);
    }
  });
  asphaltMap.wrapS = asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(11, 9);

  const concreteMap = texture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#7a7970';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 4800, 0.35);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = '#31261c24';
      ctx.fillRect(random() * w, random() * h, 1, random() * 15);
    }
  });
  const wallMap = texture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#555047';
    ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 16; row++) {
      for (let col = -1; col < 16; col++) {
        const shade = Math.floor(102 + random() * 29);
        ctx.fillStyle = 'rgb(' + shade + ',' + (shade - 12) + ',' + (shade - 25) + ')';
        ctx.fillRect(col * 16 + (row % 2) * 8, row * 6, 15, 5);
      }
    }
    speckle(ctx, w, h, 11200, 0.35);
  });
  const roofMap = texture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#49504d';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 5200, 0.4);
    ctx.fillStyle = '#272e2f88';
    for (let y = 5; y < h; y += 12) ctx.fillRect(0, y, w, 2);
  });

  const lit = (color, map = null) => new THREE.MeshLambertMaterial({ color, map });
  const flat = color => new THREE.MeshBasicMaterial({ color });
  const asphalt = lit(0xffffff, asphaltMap);
  const concrete = lit(0xced1c9, concreteMap);
  const brick = lit(0xded8cd, wallMap);
  const roof = lit(0xb2bdaf, roofMap);
  const steel = lit(0x354046);
  const trim = lit(0x3b4747);
  const shutter = lit(0x89918b, roofMap);
  const rubber = lit(0x181d1d);
  const paint = lit(0xa29a70);
  const curbPaint = lit(0x927147);
  const yellow = lit(0xd4a544, concreteMap);
  const hazard = lit(0x3b3428);
  const warmTube = flat(0xffd896);
  const coldTube = flat(0x87ffde);
  const bluePaint = flat(0x386158);
  const black = lit(0x242d2d);

  function box(parent, width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function panel(parent, width, height, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function ground(width, depth, x, z, material, angle = 0, y = 0.015, parent = scene) {
    const mesh = panel(parent, width, depth, x, y, z, material);
    mesh.rotation.set(-Math.PI / 2, 0, angle);
    return mesh;
  }

  function sign(content, color, backing = null, accent = null) {
    const map = texture(256, 48, (ctx, w, h) => {
      if (backing) {
        ctx.fillStyle = backing;
        ctx.fillRect(0, 0, w, h);
      }
      if (accent) {
        ctx.fillStyle = accent;
        ctx.fillRect(4, 4, w - 8, 1);
        ctx.fillRect(4, h - 5, w - 8, 1);
      }
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px monospace';
      ctx.fillText(content, w / 2, h / 2 + 2, w - 16);
    });
    return new THREE.MeshBasicMaterial({ map, transparent: !backing, alphaTest: backing ? 0 : 0.2 });
  }

  const glow = texture(64, 64, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, '#ffffffdf');
    gradient.addColorStop(0.25, '#ffffff80');
    gradient.addColorStop(0.55, '#ffffff33');
    gradient.addColorStop(1, '#ffffff00');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
  function glowMaterial(color, opacity) {
    return new THREE.MeshBasicMaterial({
      map: glow, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
  }

  scene.background = new THREE.Color(0x162229);
  scene.fog = new THREE.FogExp2(0x152128, 0.028);
  scene.add(new THREE.HemisphereLight(0xa6bdc0, 0x5c5148, 1.02));
  const skyLight = new THREE.DirectionalLight(0x9cbbb8, 0.56);
  skyLight.position.set(-14, 23, -10);
  scene.add(skyLight);

  ground(74, 63, 0, 0, asphalt, 0, 0);
  ground(57, 2, -2, -8.0, concrete, 0, 0.026);
  ground(55, 3.7, -2.5, -25.6, lit(0x87918b, concreteMap), 0, 0.026);
  for (let x = -30; x < 25; x += 2.5) ground(0.025, 1.98, x, -8, steel, 0, 0.03);
  for (let x = -29; x < 26; x += 1.1) ground(0.83, 0.085, x, -7, curbPaint, 0, 0.032);

  const patches = [0x3a4340, 0x343d3c, 0x474e49].map(color => lit(color, concreteMap));
  for (let i = 0; i < 48; i++) {
    const x = random() * 64 - 32;
    const z = random() * 33 - 6;
    ground(0.08 + random() * 0.3, 0.3 + random() * 2.4, x, z, patches[i % 3],
      random() * Math.PI, 0.004);
  }

  for (const row of [-1.6, 7.8, 24.7]) {
    for (let x = -27.8; x < 25; x += 2.85) {
      if (Math.abs(x + 2.35) < 2.9) continue;
      ground(0.07, 3.9, x, row, paint);
      ground(1.05, 0.075, x + 0.6, row + 1.91, paint);
    }
  }
  for (const x of [-30, 0.5, 23.8, 29.5]) {
    for (let i = 0; i < 5; i++) ground(0.10, 1.25, x, 10 + i * 3, paint);
  }

  const storeGlass = texture(64, 48, (ctx, w, h) => {
    ctx.fillStyle = '#293a3b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 3 ? '#374c49' : '#506460';
      ctx.fillRect(i * 9, 4, 3 + (i % 3), 36);
    }
    ctx.fillStyle = '#172528';
    ctx.fillRect(0, 37, w, 11);
    ctx.fillStyle = '#1a292b';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, 18, w, 2);
    speckle(ctx, w, h, 1800, 0.29);
  });
  const glass = lit(0xbec9bd, storeGlass);

  function storefront(block, labels) {
    const { minX, maxX, minZ, maxZ, height } = block;
    const width = maxX - minX;
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const depth = maxZ - minZ;
    box(scene, width, height, depth, centerX, height / 2, centerZ, brick);
    box(scene, width, 0.22, depth, centerX, height - 0.05, centerZ, roof);
    box(scene, width - 0.26, 0.24, 0.17, centerX, 3.33, maxZ + 0.045, trim);
    box(scene, width - 0.25, 0.13, 0.14, centerX, 4.78, maxZ + 0.05, trim);
    const bay = width / labels.length;
    labels.forEach(([name, color], i) => {
      const x = minX + bay * (i + 0.5);
      const shopWidth = bay - 0.95;
      box(scene, shopWidth, 2.52, 0.04, x, 1.56, maxZ + 0.028, trim);
      panel(scene, shopWidth - 0.2, 2.28, x, 1.57, maxZ + 0.055, i === 2 ? shutter : glass);
      box(scene, shopWidth, 0.12, 0.065, x, 1.94, maxZ + 0.08, steel);
      for (const offset of [-0.32, 0.08, 0.31]) {
        box(scene, 0.078, 2.43, 0.08, x + shopWidth * offset, 1.55, maxZ + 0.083, steel);
      }
      box(scene, 0.065, 0.23, 0.035, x + shopWidth * 0.24, 1.19, maxZ + 0.142, concrete);
      panel(scene, shopWidth * 0.91, 0.98, x, 4.08, maxZ + 0.09,
        sign(name, color, '#252e2c', '#44483c'));
      if (i === 0 || i === 2) {
        box(scene, shopWidth + 0.16, 0.115, 0.43, x, 3.15, maxZ + 0.18, roof);
        box(scene, 2.02, 0.052, 0.085, x, 3.08, maxZ + 0.27, i === 0 ? warmTube : coldTube);
        ground(8.3, 5.2, x, maxZ + 2.1, glowMaterial(i === 0 ? 0xdd9049 : 0x55938d, 0.16), 0, 0.038);
      }
      box(scene, 2.4, 1.1, 2.06, x - 0.7, height + 0.52, centerZ - 2.7, roof);
      box(scene, 2.48, 0.08, 2.13, x - 0.7, height + 1.12, centerZ - 2.7, trim);
    });

    for (const x of [minX + 4.3, maxX - 4.5]) {
      box(scene, 1.38, 2.48, 0.035, x, 1.24, minZ - 0.02, steel);
      box(scene, 1.61, 0.18, 0.19, x, 2.58, minZ - 0.10, roof);
    }
  }

  const [westShops, eastShops] = obstacles;
  storefront(westShops, [['FOOD MART', '#c58d5c'], ['PHARMACY', '#a6bbb2'], ['VIDEO', '#8abbb0']]);
  storefront(eastShops, [['LAUNDROMAT', '#dfb17f'], ['DOLLAR PLUS', '#b1bd92'], ['VACANT', '#9caab0']]);

  function point(color, intensity, reach, x, y, z) {
    const light = new THREE.PointLight(color, intensity, reach, 1.5);
    light.position.set(x, y, z);
    scene.add(light);
    return light;
  }

  function barrier(block) {
    const length = block.maxX - block.minX;
    const x = (block.minX + block.maxX) / 2;
    const z = (block.minZ + block.maxZ) / 2;
    const depth = block.maxZ - block.minZ;
    const profile = [[-0.5, 0], [0.5, 0], [0.5, 0.22], [0.19, 0.62], [0.16, 1],
      [-0.16, 1], [-0.19, 0.62], [-0.5, 0.22]];
    const shape = new THREE.Shape(profile.map(([u, v]) => new THREE.Vector2(u * depth, v * block.height)));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }), concrete);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(block.minX, 0, z);
    scene.add(mesh);
    box(scene, length - 0.16, 0.12, depth * 0.37, x, 0.95, z, yellow);
    for (let stripe = block.minX + 0.32; stripe < block.maxX - 0.12; stripe += 0.52) {
      box(scene, 0.18, 0.13, depth * 0.38, stripe, 0.951, z, hazard);
    }
  }

  function dumpster(block, color) {
    const { minX, maxX, minZ, maxZ, height } = block;
    const x = (minX + maxX) / 2;
    const z = (minZ + maxZ) / 2;
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const enamel = lit(color, concreteMap);
    box(scene, width, height - 0.27, depth, x, 0.79, z, enamel);
    box(scene, width - 0.04, 0.19, depth - 0.03, x, height - 0.095, z, rubber);
    for (let offset = -width / 2 + 0.3; offset < width / 2 - 0.09; offset += 0.47) {
      box(scene, 0.075, 0.07, depth - 0.15, x + offset, height - 0.02, z, steel);
    }
    for (const offset of [-0.33, 0.33]) {
      box(scene, 0.18, 0.24, depth * 0.81, x + width * offset, 0.12, z, rubber);
    }
    panel(scene, 0.9, 0.25, x, 1.03, maxZ + 0.006, sign('WASTE', '#a99e7d', '#45483c'));
  }

  function pole(block, arm) {
    const { minX, maxX, minZ, maxZ, height } = block;
    const x = (minX + maxX) / 2;
    const z = (minZ + maxZ) / 2;
    box(scene, maxX - minX, 0.65, maxZ - minZ, x, 0.325, z, concrete);
    box(scene, 0.14, height - 0.34, 0.14, x, height / 2 + 0.12, z, steel);
    box(scene, 1.35, 0.14, 0.15, x + arm * 0.65, height, z, steel);
    box(scene, 0.82, 0.15, 0.41, x + arm * 1.12, height - 0.07, z, steel);
    box(scene, 0.64, 0.065, 0.28, x + arm * 1.12, height - 0.161, z, warmTube);
    point(0xffc180, height > 6 ? 43 : 27, 17, x + arm, height - 0.42, z);
    ground(15, 15, x + arm, z, glowMaterial(0xfbc37d, 0.20), 0, 0.04);
  }

  for (const block of obstacles.slice(2)) {
    if (block.id.endsWith('Barrier')) barrier(block);
    else if (block.id.endsWith('Dumpster')) dumpster(block, block.id === 'eastDumpster' ? 0x455753 : 0x5f6650);
    else if (block.id.endsWith('Pole')) pole(block, block.id === 'westPole' ? 1 : -1);
    else {
      const x = (block.minX + block.maxX) / 2;
      const z = (block.minZ + block.maxZ) / 2;
      box(scene, 0.3, block.height, 0.3, x, block.height / 2, z, yellow);
      box(scene, 0.306, 0.13, 0.306, x, 0.85, z, hazard);
    }
  }

  const fenceMaterial = new THREE.LineBasicMaterial({ color: 0x42504e, transparent: true, opacity: 0.65 });
  function fence(x, z, length, alongX) {
    const vertices = [];
    const add = (u, y, v, h) => {
      vertices.push(alongX ? x + u : x, y, alongX ? z : z + u,
        alongX ? x + v : x, h, alongX ? z : z + v);
    };
    for (let u = 0; u <= length; u += 0.44) {
      add(u, 0.35, Math.min(u + 1.9, length), 2);
      add(u, 2, Math.min(u + 1.9, length), 0.35);
    }
    for (const y of [0.37, 2.03]) add(0, y, length, y);
    for (let u = 0; u <= length; u += 4) {
      box(scene, 0.095, 2.21, 0.095, alongX ? x + u : x, 1.1, alongX ? z : z + u, steel);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    scene.add(new THREE.LineSegments(geometry, fenceMaterial));
    box(scene, alongX ? length : 0.19, 0.27, alongX ? 0.19 : length,
      alongX ? x + length / 2 : x, 0.135, alongX ? z : z + length / 2, concrete);
  }

  fence(bounds.minX - 0.03, bounds.maxZ + 0.03, 68, true);
  fence(bounds.minX - 0.03, bounds.minZ, 57, false);
  fence(bounds.maxX + 0.03, bounds.minZ, 57, false);
  box(scene, 68, 2.65, 0.28, 0, 1.325, bounds.minZ - 0.16, brick);
  box(scene, 68, 0.12, 0.34, 0, 2.67, bounds.minZ - 0.16, concrete);

  for (let i = 0; i < 22; i++) {
    const x = i < 12 ? -47 + i * 8.5 : (i % 2 ? -42 : 44);
    const z = i < 12 ? -39 - random() * 8 : -26 + (i - 12) * 7;
    const height = 1.8 + random() * 5.2;
    box(scene, 3 + random() * 8, height, 4.4, x, height / 2, z, black);
  }

  const exitX = (extraction.minX + extraction.maxX) / 2;
  const exitZ = (extraction.minZ + extraction.maxZ) / 2;
  box(scene, 4.54, 2.6, 0.15, exitX, 1.31, -28.38, steel);
  box(scene, 4.6, 0.12, 0.3, exitX, 2.62, -28.23, coldTube);
  box(scene, 0.095, 2.52, 0.22, exitX - 2.26, 1.28, -28.22, coldTube);
  box(scene, 0.095, 2.52, 0.22, exitX + 2.26, 1.28, -28.22, coldTube);
  panel(scene, 3.8, 0.83, exitX, 1.94, -28.285, sign('EXIT', '#a4ffe4', '#173833', '#426d5d'));
  ground(4.7, 3.8, exitX, exitZ, lit(0x42655a, concreteMap), 0, 0.041);
  for (const x of [extraction.minX, extraction.maxX]) ground(0.085, 3.8, x, exitZ, bluePaint, 0, 0.044);
  ground(4.7, 0.11, exitX, extraction.maxZ, bluePaint, 0, 0.044);
  ground(8, 8, exitX, exitZ, glowMaterial(0x7affcf, 0.48), 0, 0.048);
  point(0x72ffcd, 31, 11, exitX, 2.25, -27.75);

  box(scene, 3.3, 0.72, 0.22, -2.35, 3.15, -8.79, steel);
  panel(scene, 3.18, 0.65, -2.35, 3.15, -8.668, sign('EXIT', '#b8ffe0', '#1c4e42', '#5a9c82'));
  box(scene, 0.13, 2.42, 0.12, -3.28, 1.43, -8.89, coldTube);
  box(scene, 0.13, 2.42, 0.12, -1.42, 1.43, -8.89, coldTube);
  ground(4.6, 8, -2.35, -9.8, glowMaterial(0x5affbe, 0.25), 0, 0.046);
  panel(scene, 3.2, 0.50, -2.3, 2.1, -28.30, sign('<  EXIT', '#b8ffe0', '#1c4e42'));

  const zinc = lit(0xa6ad9e, concreteMap);
  const canRim = lit(0xb6b8a8);
  const trashCans = cans.map(({ x, z }) => {
    const root = new THREE.Group();
    const tilt = new THREE.Group();
    const shell = new THREE.Group();
    root.position.set(x, 0.37, z);
    scene.add(root);
    root.add(tilt);
    tilt.add(shell);
    shell.add(new THREE.Mesh(new THREE.CylinderGeometry(0.274, 0.225, 0.64, 10), zinc));
    for (const [radius, y] of [[0.287, 0.33], [0.238, -0.29]]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.055, 10), canRim);
      rim.position.y = y;
      shell.add(rim);
    }
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5;
      const rib = box(shell, 0.035, 0.47, 0.038, Math.sin(angle) * 0.254, 0, Math.cos(angle) * 0.254, zinc);
      rib.rotation.y = angle;
      rib.rotation.x = 0.07;
    }
    box(shell, 0.16, 0.04, 0.052, 0, 0.373, 0, trim);
    return { root, tilt, shell };
  });

  const car = new THREE.Group();
  scene.add(car);
  const body = lit(0x552c25, concreteMap);
  const bumper = lit(0x818c89);
  const cabinMaterial = lit(0x1c2e30);
  const headlampMaterial = flat(0xfff4ca);
  const tailMaterial = flat(0xa52923);
  box(car, carWidth, 0.53, carLength - 0.10, 0, 0.61, 0, body);
  box(car, 1.72, 0.15, carLength, 0, 0.43, 0, bumper);
  box(car, 1.05, 0.24, 0.045, 0, 0.68, -2.06, trim);
  box(car, 1.55, 0.09, 1.38, 0, 0.91, -1.29, body);
  box(car, 1.6, 0.09, 0.86, 0, 0.89, 1.53, body);

  const profile = new THREE.Shape([
    new THREE.Vector2(-1.09, 0), new THREE.Vector2(-0.72, 0.54),
    new THREE.Vector2(0.68, 0.54), new THREE.Vector2(1.13, 0)
  ]);
  const cabin = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 1.51, bevelEnabled: false }),
    cabinMaterial);
  cabin.rotation.y = -Math.PI / 2;
  cabin.position.set(0.755, 0.87, 0);
  car.add(cabin);
  box(car, 1.53, 0.105, 1.43, 0, 1.43, -0.02, body);

  const wheels = [];
  for (const x of [-0.83, 0.83]) {
    box(car, 0.036, 0.52, 0.09, x * 0.93, 1.15, 0.07, body);
    for (const z of [-wheelbase / 2, wheelbase / 2]) {
      const pivot = new THREE.Group();
      const wheel = new THREE.Group();
      pivot.position.set(x, 0.36, z);
      car.add(pivot);
      pivot.add(wheel);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.23, 9), rubber);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8), bumper);
      tire.rotation.z = hub.rotation.z = Math.PI / 2;
      wheel.add(tire, hub);
      wheels.push({ pivot, wheel, front: z < 0 });
    }
    box(car, 0.35, 0.22, 0.065, x * 0.88, 0.72, -2.068, headlampMaterial);
    box(car, 0.35, 0.15, 0.06, x * 0.88, 0.72, 2.08, tailMaterial);
    const light = new THREE.SpotLight(0xffedbd, 110, 30, 0.33, 0.54, 1.12);
    light.position.set(x * 0.88, 0.72, -2.08);
    light.target.position.set(x * 1.58, 0.30, -15);
    car.add(light, light.target);
    ground(4.8, 13, x * 1.2, -8.3, glowMaterial(0xffebbd, 0.37), 0, 0.054, car);
    const halo = panel(car, 1.45, 1.45, x * 0.88, 0.73, -2.11, glowMaterial(0xffd998, 0.53));
    halo.rotation.y = Math.PI;
  }
  ground(4.0, 5.0, 0, 0, new THREE.MeshBasicMaterial({
    map: glow, color: 0x000000, transparent: true, opacity: 0.70, depthWrite: false
  }), 0, 0.058, car);

  const sparkLimit = 72;
  const particles = [];
  const sparkGeometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(sparkLimit * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(sparkLimit * 3), 3).setUsage(THREE.DynamicDrawUsage);
  sparkGeometry.setAttribute('position', positions);
  sparkGeometry.setAttribute('color', colors);
  sparkGeometry.setDrawRange(0, 0);
  const sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({
    size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);

  function throwSparks({ x, z, nx, nz, strength, scrape }) {
    const count = Math.min(scrape ? 9 : 20, Math.ceil(strength * 2.3));
    for (let i = 0; i < count && particles.length < sparkLimit; i++) {
      const outward = 0.45 + random() * 2.4;
      const across = (random() - 0.5) * (scrape ? 7 : 4.5);
      const life = 0.15 + random() * 0.28;
      particles.push({
        x: x + nx * 0.07, y: 0.46 + random() * 0.28, z: z + nz * 0.07,
        vx: nx * outward - nz * across, vy: 0.5 + random() * 2.8, vz: nz * outward + nx * across,
        life, duration: life
      });
    }
  }

  function updateSparks(dt) {
    if (particles.length === 0) return;
    let active = 0;
    for (const spark of particles) {
      spark.life -= dt;
      if (spark.life <= 0 || spark.y < 0) continue;
      spark.vy -= 9.8 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.z += spark.vz * dt;
      const heat = spark.life / spark.duration;
      positions.setXYZ(active, spark.x, spark.y, spark.z);
      colors.setXYZ(active, heat, heat * heat * 0.68, heat ** 3 * 0.28);
      particles[active++] = spark;
    }
    particles.length = active;
    sparkGeometry.setDrawRange(0, active);
    positions.needsUpdate = colors.needsUpdate = true;
  }

  function clearSparks() {
    particles.length = 0;
    sparkGeometry.setDrawRange(0, 0);
  }

  return { car, wheels, trashCans, throwSparks, updateSparks, clearSparks };
}
