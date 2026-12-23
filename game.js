(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const message = document.getElementById('message');
  const restartButton = document.getElementById('restart');

  function showError(text) {
    status.textContent = text;
    message.hidden = false;
    message.textContent = text;
  }

  if (!window.THREE) {
    showError('Three.js est introuvable. Vérifie le dossier vendor/.');
    return;
  }

  const THREE = window.THREE;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    showError('WebGL est indisponible dans ce navigateur.');
    return;
  }

  const TAU = Math.PI * 2;
  const MAP_SIZE = 24;
  const MAP_LIMIT = MAP_SIZE / 2 - 0.9;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x182a38);
  scene.fog = new THREE.Fog(0x35505a, 16, 42);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const clock = new THREE.Clock();
  const keys = Object.create(null);
  const boxes = [];

  scene.add(new THREE.HemisphereLight(0xc5e5ff, 0x26332d, 0.85));
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.05);
  sun.position.set(-8, 16, -6);
  sun.castShadow = false;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    new THREE.MeshStandardMaterial({ color: 0x34473f, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(MAP_SIZE, 12, 0xa4c49d, 0x52705a);
  grid.position.y = 0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  scene.add(grid);

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const angleDelta = (target, current) => Math.atan2(Math.sin(target - current), Math.cos(target - current));

  function addBox(x, z, w, d, h, color) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.88 })
    );
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    const helper = new THREE.BoxHelper(mesh, 0xffd25a);
    helper.visible = false;
    scene.add(helper);
    boxes.push({ x, z, w, d, h, mesh, helper });
  }

  function createMap() {
    addBox(0, -MAP_SIZE / 2, MAP_SIZE + 1, 0.7, 1.25, 0x53616b);
    addBox(0, MAP_SIZE / 2, MAP_SIZE + 1, 0.7, 1.25, 0x53616b);
    addBox(-MAP_SIZE / 2, 0, 0.7, MAP_SIZE + 1, 1.25, 0x53616b);
    addBox(MAP_SIZE / 2, 0, 0.7, MAP_SIZE + 1, 1.25, 0x53616b);
    addBox(-4, -1, 2.4, 1.6, 1.15, 0x68717a);
    addBox(4, 2, 1.8, 1.8, 2.1, 0x59636e);
    addBox(5, -5, 2.8, 1.4, 1.2, 0x707780);
    addBox(-6, 6, 2, 2, 2, 0x59636e);
  }

  const player = {
    position: new THREE.Vector3(0, 0, -4),
    spawn: new THREE.Vector3(0, 0, -4),
    radius: 0.45,
    height: 1.8,
    speed: 4,
    facing: 0,
    moving: false,
    attackTimer: 0,
    attackDuration: 0.32,
    attackCooldown: 0,
    model: null,
    mixer: null,
    action: null,
    loaded: false,
    hitbox: null
  };

  const targets = [
    {
      name: 'Sea Keep Lonely Watcher',
      type: 'watcher',
      position: new THREE.Vector3(0, 0, 1),
      spawn: new THREE.Vector3(0, 0, 1),
      radius: 1,
      height: 2.1,
      facing: Math.PI,
      model: null,
      mixer: null,
      action: null,
      loaded: false,
      hitFlash: 0,
      hoverPhase: 1.7,
      hitbox: null
    }
  ];

  let cameraYaw = 0;
  let cameraPitch = 0.48;
  const cameraDistance = 7;
  let showHitboxes = false;
  let time = 0;
  let statusTimer = 0;
  let drag = null;

  function makeCircleHitbox(radius, color) {
    const points = [];
    for (let index = 0; index < 32; index += 1) {
      const angle = (index / 32) * TAU;
      points.push(new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius));
    }
    const line = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    line.visible = false;
    scene.add(line);
    return line;
  }

  player.hitbox = makeCircleHitbox(player.radius, 0x68e7ff);
  for (const target of targets) {
    target.hitbox = makeCircleHitbox(target.radius, 0xff6f61);
  }

  const attackArc = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: 0xffc65c, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
  );
  attackArc.visible = false;
  scene.add(attackArc);

  function updateStatus(text = null) {
    if (text) {
      status.textContent = text;
      return;
    }
    const ready = player.loaded && targets.every((target) => target.loaded);
    status.textContent = ready ? 'Modèles 3D prêts — WASD pour bouger, clic pour attaquer' : 'Chargement des modèles 3D…';
  }

  function removeModel(entity) {
    if (entity.model) {
      scene.remove(entity.model);
    }
    entity.model = null;
    entity.mixer = null;
    entity.action = null;
  }

  function attachFallback(entity) {
    removeModel(entity);
    const group = new THREE.Group();
    if (entity.type === 'watcher') {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x4dbeb8, transparent: true, opacity: 0.9 })
      );
      body.position.y = 1.25;
      group.add(body);
    } else {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.36, 0.85, 12),
        new THREE.MeshStandardMaterial({ color: entity === player ? 0xf3ddba : 0xb99a72 })
      );
      stem.position.y = 0.45;
      group.add(stem);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.75, 16, 12),
        new THREE.MeshStandardMaterial({ color: entity === player ? 0xb84e3f : 0x715238 })
      );
      cap.position.y = 1.25;
      cap.scale.y = 0.55;
      group.add(cap);
    }
    group.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    scene.add(group);
    entity.model = group;
    entity.loaded = true;
  }

  function setupMixer(entity, model, clips) {
    const animations = clips && clips.length ? clips : model.animations || [];
    if (!animations.length) {
      return;
    }
    const clip = animations.reduce((longest, current) => current.duration > longest.duration ? current : longest, animations[0]);
    entity.mixer = new THREE.AnimationMixer(model);
    entity.action = entity.mixer.clipAction(clip);
    entity.action.play();
  }

  function prepareModel(entity, model, clips = null) {
    removeModel(entity);
    const container = new THREE.Group();
    container.add(model);
    scene.add(container);
    entity.model = container;
    model.traverse((object) => {
      if (!object.isMesh) {
        return;
      }
      object.castShadow = true;
      object.receiveShadow = true;
      object.frustumCulled = false;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material && material.map) {
          material.map.encoding = THREE.sRGBEncoding;
        }
      }
    });
    model.updateMatrixWorld(true);
    let bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = entity.type === 'watcher'
      ? entity.height / Math.max(size.x, size.y, size.z, 0.001)
      : entity.height / Math.max(size.y, 0.001);
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(model);
    model.position.y -= bounds.min.y;
    entity.loaded = true;
    setupMixer(entity, model, clips);
  }

  function loadModels() {
    if (!THREE.FBXLoader || !THREE.GLTFLoader) {
      attachFallback(player);
      for (const target of targets) {
        attachFallback(target);
      }
      updateStatus('Loaders 3D absents — modèles de repli affichés');
      return;
    }
    const data = window.MUSHROOM_DATA || {};
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const file = url.split(/[\\/]/).pop();
      if (data.textures && data.textures[file]) {
        return data.textures[file];
      }
      return file && /\.png$/i.test(file) ? `assets/truffle-man/textures/${file}` : url;
    });
    new THREE.FBXLoader(manager).load(
      data.fbx || 'assets/truffle-man/source/Shroom.fbx',
      (model) => {
        prepareModel(player, model);
        updateStatus();
      },
      undefined,
      () => {
        attachFallback(player);
        updateStatus('FBX indisponible — modèle de repli affiché');
      }
    );
    new THREE.GLTFLoader().load(
      data.watcher || 'assets/sea_keep_lonely_watcher.glb',
      (gltf) => {
        prepareModel(targets[0], gltf.scene, gltf.animations);
        updateStatus();
      },
      undefined,
      () => {
        attachFallback(targets[0]);
        updateStatus('GLB indisponible — modèle de repli affiché');
      }
    );
  }

  function resolveCircleBox(entity, box) {
    const minX = box.x - box.w / 2;
    const maxX = box.x + box.w / 2;
    const minZ = box.z - box.d / 2;
    const maxZ = box.z + box.d / 2;
    const nearestX = clamp(entity.position.x, minX, maxX);
    const nearestZ = clamp(entity.position.z, minZ, maxZ);
    const dx = entity.position.x - nearestX;
    const dz = entity.position.z - nearestZ;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared >= entity.radius * entity.radius) {
      return;
    }
    if (distanceSquared > 0.000001) {
      const distance = Math.sqrt(distanceSquared);
      const push = entity.radius - distance;
      entity.position.x += (dx / distance) * push;
      entity.position.z += (dz / distance) * push;
      return;
    }
    const left = entity.position.x - minX;
    const right = maxX - entity.position.x;
    const bottom = entity.position.z - minZ;
    const top = maxZ - entity.position.z;
    const smallest = Math.min(left, right, bottom, top);
    if (smallest === left) {
      entity.position.x = minX - entity.radius;
    } else if (smallest === right) {
      entity.position.x = maxX + entity.radius;
    } else if (smallest === bottom) {
      entity.position.z = minZ - entity.radius;
    } else {
      entity.position.z = maxZ + entity.radius;
    }
  }

  function moveEntity(entity, dx, dz) {
    entity.position.x = clamp(entity.position.x + dx, -MAP_LIMIT, MAP_LIMIT);
    for (const box of boxes) {
      resolveCircleBox(entity, box);
    }
    entity.position.z = clamp(entity.position.z + dz, -MAP_LIMIT, MAP_LIMIT);
    for (const box of boxes) {
      resolveCircleBox(entity, box);
    }
  }

  function performAttack() {
    if (player.attackCooldown > 0) {
      return;
    }
    player.attackCooldown = 0.46;
    player.attackTimer = player.attackDuration;
    if (!player.moving) {
      player.facing = cameraYaw;
    }
    const range = 3;
    const halfAngle = Math.PI * 0.42;
    for (const target of targets) {
      const dx = target.position.x - player.position.x;
      const dz = target.position.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > range + target.radius || Math.abs(angleDelta(Math.atan2(dx, dz), player.facing)) > halfAngle) {
        continue;
      }
      target.hitFlash = 0.3;
      if (distance > 0.001) {
        moveEntity(target, (dx / distance) * 0.3, (dz / distance) * 0.3);
      }
      updateStatus(`Attaque : ${target.name} touché`);
      statusTimer = 0.8;
    }
  }

  function updatePlayer(dt) {
    const forwardInput = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const sideInput = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const forwardX = Math.sin(cameraYaw);
    const forwardZ = Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);
    let dx = forwardX * forwardInput + rightX * sideInput;
    let dz = forwardZ * forwardInput + rightZ * sideInput;
    const length = Math.hypot(dx, dz);
    player.moving = length > 0.001;
    if (player.moving) {
      dx /= length;
      dz /= length;
      moveEntity(player, dx * player.speed * dt, dz * player.speed * dt);
      const targetFacing = Math.atan2(dx, dz);
      player.facing += angleDelta(targetFacing, player.facing) * Math.min(1, dt * 14);
    }
    if (keys.KeyQ) {
      cameraYaw -= dt * 1.8;
    }
    if (keys.KeyE) {
      cameraYaw += dt * 1.8;
    }
  }

  function update(dt) {
    time += dt;
    player.attackTimer = Math.max(0, player.attackTimer - dt);
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    for (const target of targets) {
      target.hitFlash = Math.max(0, target.hitFlash - dt);
    }
    if (statusTimer > 0) {
      statusTimer -= dt;
      if (statusTimer === 0) {
        updateStatus();
      }
    }
    updatePlayer(dt);
  }

  function updateMixer(entity, dt) {
    if (!entity.mixer || !entity.action) {
      return;
    }
    entity.action.timeScale = entity === player && entity.moving ? 1.35 : 0.9;
    entity.mixer.update(dt);
  }

  function updateVisuals(dt) {
    const swing = player.attackTimer > 0 ? Math.sin((1 - player.attackTimer / player.attackDuration) * Math.PI) : 0;
    if (player.model) {
      const bob = player.moving ? Math.sin(time * 12) * 0.05 : Math.sin(time * 3) * 0.018;
      player.model.position.copy(player.position);
      player.model.position.y = bob;
      player.model.position.x += Math.sin(player.facing) * swing * 0.14;
      player.model.position.z += Math.cos(player.facing) * swing * 0.14;
      player.model.rotation.set(0, player.facing, swing * 0.08);
    }
    updateMixer(player, dt);

    for (const target of targets) {
      if (!target.model) {
        continue;
      }
      const hover = target.type === 'watcher' ? Math.sin(time * 2.4 + target.hoverPhase) * 0.18 : 0;
      target.model.position.copy(target.position);
      target.model.position.y = hover + (target.type === 'truffle' ? Math.sin(time * 3) * 0.025 : 0);
      target.model.rotation.set(0, target.facing, target.hitFlash > 0 ? Math.sin(time * 35) * 0.12 : 0);
      updateMixer(target, dt);
    }
  }

  function updateAttackArc() {
    const active = player.attackTimer > 0;
    if (!active && !showHitboxes) {
      attackArc.visible = false;
      return;
    }
    const center = new THREE.Vector3(player.position.x, 0.08, player.position.z);
    const range = 3;
    const halfAngle = Math.PI * 0.42;
    const arc = [];
    for (let index = 0; index <= 20; index += 1) {
      const angle = player.facing - halfAngle + (index / 20) * halfAngle * 2;
      arc.push(new THREE.Vector3(
        player.position.x + Math.sin(angle) * range,
        0.08,
        player.position.z + Math.cos(angle) * range
      ));
    }
    const vertices = [];
    for (let index = 0; index < arc.length - 1; index += 1) {
      vertices.push(center.x, center.y, center.z, arc[index].x, arc[index].y, arc[index].z, arc[index + 1].x, arc[index + 1].y, arc[index + 1].z);
    }
    attackArc.geometry.dispose();
    attackArc.geometry = new THREE.BufferGeometry();
    attackArc.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    attackArc.material.opacity = active ? 0.3 : 0.07;
    attackArc.visible = true;
  }

  function updateHitboxes() {
    player.hitbox.visible = showHitboxes;
    player.hitbox.position.set(player.position.x, 0.09, player.position.z);
    for (const target of targets) {
      target.hitbox.visible = showHitboxes;
      target.hitbox.position.set(target.position.x, 0.09, target.position.z);
    }
    for (const box of boxes) {
      box.helper.visible = showHitboxes;
      if (showHitboxes) {
        box.helper.update();
      }
    }
    updateAttackArc();
  }

  function updateCamera(dt) {
    const forward = new THREE.Vector3(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    const target = player.position.clone().add(new THREE.Vector3(0, 1.15, 0)).addScaledVector(forward, 1.15);
    const desired = target.clone().addScaledVector(forward, -cameraDistance * Math.cos(cameraPitch));
    desired.y = target.y + cameraDistance * Math.sin(cameraPitch);
    camera.position.lerp(desired, 1 - Math.pow(0.0001, dt));
    camera.lookAt(target);
  }

  function resetGame() {
    player.position.copy(player.spawn);
    player.facing = 0;
    player.moving = false;
    player.attackTimer = 0;
    player.attackCooldown = 0;
    for (const target of targets) {
      target.position.copy(target.spawn);
      target.facing = Math.PI;
      target.hitFlash = 0;
    }
    cameraYaw = 0;
    cameraPitch = 0.48;
    showHitboxes = false;
    statusTimer = 0;
    time = 0;
    message.hidden = true;
    updateStatus();
    updateCamera(1);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt);
    updateVisuals(dt);
    updateHitboxes();
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('error', (event) => {
    console.error(event.error || event.message);
    status.textContent = `Erreur : ${event.message}`;
  });
  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
    keys[event.code] = true;
    if (event.code === 'Space' && !event.repeat) {
      performAttack();
    }
    if (event.code === 'KeyH' && !event.repeat) {
      showHitboxes = !showHitboxes;
    }
    if (event.code === 'KeyR' && !event.repeat) {
      resetGame();
    }
  });
  window.addEventListener('keyup', (event) => {
    keys[event.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const key of Object.keys(keys)) {
      keys[key] = false;
    }
  });

  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) {
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      drag.moved = true;
    }
    cameraYaw -= dx * 0.005;
    cameraPitch = clamp(cameraPitch + dy * 0.003, 0.2, 0.85);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (drag && !drag.moved) {
      performAttack();
    }
    drag = null;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener('pointercancel', () => {
    drag = null;
  });
  restartButton.addEventListener('click', resetGame);

  createMap();
  resetGame();
  resize();
  animate();
  try {
    loadModels();
  } catch (error) {
    console.error(error);
    attachFallback(player);
    for (const target of targets) {
      attachFallback(target);
    }
    updateStatus('Modèles de repli affichés');
  }
})();
