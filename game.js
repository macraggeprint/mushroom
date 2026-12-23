(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const healthBar = document.getElementById('health-bar');
  const healthText = document.getElementById('health-text');
  const enemyStatus = document.getElementById('enemy-status');
  const message = document.getElementById('message');
  const restartButton = document.getElementById('restart');

  if (!window.THREE) {
    message.hidden = false;
    message.textContent = 'Three.js n’a pas pu être chargé. Vérifie ta connexion puis recharge la page.';
    return;
  }

  const THREE = window.THREE;
  const TAU = Math.PI * 2;
  const MAP_SIZE = 32;
  const MAP_LIMIT = MAP_SIZE / 2 - 0.9;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x182a38);
  scene.fog = new THREE.Fog(0x35505a, 18, 48);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    message.hidden = false;
    message.textContent = 'WebGL est indisponible dans ce navigateur.';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const clock = new THREE.Clock();
  const keys = Object.create(null);
  const boxes = [];
  const projectiles = [];

  scene.add(new THREE.HemisphereLight(0xc5e5ff, 0x26332d, 0.85));
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.05);
  sun.position.set(-8, 16, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x34473f, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(MAP_SIZE, 16, 0xa4c49d, 0x52705a);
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
    addBox(-5, -2, 2.6, 1.8, 1.15, 0x68717a);
    addBox(5, 2, 1.9, 1.9, 2.35, 0x59636e);
    addBox(6, -7, 3.1, 1.5, 1.25, 0x707780);
    addBox(-7, 7, 2.1, 2.1, 2.1, 0x59636e);
    addBox(0, 11, 4.2, 1.3, 1.05, 0x68717a);
    addBox(-9, -8, 1.5, 3.2, 1.5, 0x626d75);
  }

  function makePlayer() {
    return {
      position: new THREE.Vector3(0, 0, -10),
      spawn: new THREE.Vector3(0, 0, -10),
      radius: 0.45,
      height: 1.8,
      speed: 4.2,
      health: 100,
      maxHealth: 100,
      facing: 0,
      moving: false,
      attackTimer: 0,
      attackDuration: 0.32,
      attackCooldown: 0,
      attackId: 0,
      invulnerable: 0,
      model: null,
      modelInner: null,
      mixer: null,
      idleAction: null,
      runAction: null,
      runWeight: 0,
      hitbox: null
    };
  }

  function makeEnemy(id, name, type, x, z, radius, height, speed, health, damage) {
    return {
      id,
      name,
      type,
      position: new THREE.Vector3(x, 0, z),
      spawn: new THREE.Vector3(x, 0, z),
      radius,
      height,
      speed,
      health,
      maxHealth: health,
      damage,
      facing: Math.PI,
      attackCooldown: type === 'watcher' ? 1.2 : 0,
      lastHitAttack: -1,
      moving: false,
      dead: false,
      deathTimer: 0,
      hover: 0,
      hoverPhase: type === 'watcher' ? 1.7 : 0,
      loaded: false,
      model: null,
      modelInner: null,
      mixer: null,
      idleAction: null,
      runAction: null,
      runWeight: 0,
      hitbox: null
    };
  }

  const player = makePlayer();
  const truffle = makeEnemy('truffle', 'Truffle Man', 'truffle', 0, 5, 0.55, 1.65, 1.55, 60, 10);
  const watcher = makeEnemy('watcher', 'Sea Keep Lonely Watcher', 'watcher', 8, 8, 0.62, 2.1, 1.25, 80, 8);
  const enemies = [truffle, watcher];

  let cameraYaw = 0;
  let cameraPitch = 0.48;
  const cameraDistance = 8;
  let showHitboxes = false;
  let gameOver = false;
  let victory = false;
  let time = 0;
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
  for (const enemy of enemies) {
    enemy.hitbox = makeCircleHitbox(enemy.radius, 0xff6f61);
  }

  const attackArc = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: 0xffc65c,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  attackArc.visible = false;
  scene.add(attackArc);

  function updateHud() {
    const healthPercentage = clamp((player.health / player.maxHealth) * 100, 0, 100);
    healthBar.style.width = `${healthPercentage}%`;
    healthText.textContent = `${Math.ceil(player.health)} PV`;
    enemyStatus.textContent = enemies
      .map((enemy) => {
        if (!enemy.loaded) {
          return `${enemy.name} · chargement…`;
        }
        return `${enemy.name} · ${enemy.dead ? 'vaincu' : `${Math.ceil(enemy.health)} PV`}`;
      })
      .join(' · ');
  }

  function showMessage(title, subtitle) {
    message.replaceChildren();
    message.append(document.createTextNode(title));
    const small = document.createElement('small');
    small.textContent = subtitle;
    message.append(small);
    message.hidden = false;
  }

  function removeEntityModel(entity) {
    if (entity.model) {
      scene.remove(entity.model);
    }
    entity.model = null;
    entity.modelInner = null;
    entity.mixer = null;
    entity.idleAction = null;
    entity.runAction = null;
  }

  function attachFallback(entity, kind) {
    removeEntityModel(entity);
    const group = new THREE.Group();
    if (kind === 'watcher') {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x4dbeb8, transparent: true, opacity: 0.9, roughness: 0.5 })
      );
      body.position.y = 1.25;
      body.scale.y = 0.8;
      group.add(body);
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd58a })
      );
      light.position.y = 2;
      group.add(light);
      for (let index = -2; index <= 2; index += 1) {
        const tentacle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.055, 0.85, 6),
          new THREE.MeshStandardMaterial({ color: 0x76dacd })
        );
        tentacle.position.set(index * 0.18, 0.48, 0);
        group.add(tentacle);
      }
    } else {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.36, 0.85, 12),
        new THREE.MeshStandardMaterial({ color: kind === 'truffle' ? 0xb99a72 : 0xf3ddba, roughness: 0.8 })
      );
      stem.position.y = 0.45;
      group.add(stem);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.75, 16, 12),
        new THREE.MeshStandardMaterial({ color: kind === 'truffle' ? 0x715238 : 0xb84e3f, roughness: 0.75 })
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
    entity.modelInner = group;
    entity.loaded = true;
  }

  function setupMixer(entity, model, clips) {
    const animations = clips && clips.length ? clips : model.animations || [];
    if (!animations.length) {
      return;
    }
    entity.mixer = new THREE.AnimationMixer(model);
    const idleClip = animations.find((clip) => /idle/i.test(clip.name)) || animations[0];
    const runClip = animations.find((clip) => /run|walk/i.test(clip.name)) || idleClip;
    entity.idleAction = entity.mixer.clipAction(idleClip);
    entity.idleAction.play();
    if (runClip !== idleClip) {
      entity.runAction = entity.mixer.clipAction(runClip);
      entity.runAction.play();
      entity.runAction.setEffectiveWeight(0);
    }
  }

  function prepareModel(entity, model, kind, clips = null) {
    removeEntityModel(entity);
    const container = new THREE.Group();
    container.add(model);
    scene.add(container);
    entity.model = container;
    entity.modelInner = model;

    model.traverse((object) => {
      if (!object.isMesh) {
        return;
      }
      object.castShadow = true;
      object.receiveShadow = true;
      object.frustumCulled = false;
      const original = object.material;
      const materials = Array.isArray(original) ? original : [original];
      const prepared = materials.map((material) => {
        if (!material) {
          return material;
        }
        const copy = kind === 'truffle' ? material.clone() : material;
        if (copy.map) {
          copy.map.encoding = THREE.sRGBEncoding;
        }
        if (kind === 'truffle' && copy.color) {
          copy.color.lerp(new THREE.Color(0x8a5a3a), 0.35);
        }
        return copy;
      });
      object.material = Array.isArray(original) ? prepared : prepared[0];
    });

    model.updateMatrixWorld(true);
    let bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = entity.height / Math.max(size.y, 0.001);
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(model);
    model.position.y -= bounds.min.y;
    entity.loaded = true;
    setupMixer(entity, model, clips);
  }

  function loadModels() {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const file = url.split(/[\\/]/).pop();
      if (file && /\.png$/i.test(file)) {
        return `assets/truffle-man/textures/${file}`;
      }
      return url;
    });
    if (!THREE.FBXLoader || !THREE.GLTFLoader) {
      attachFallback(player, 'player');
      attachFallback(truffle, 'truffle');
      attachFallback(watcher, 'watcher');
      updateHud();
      return;
    }
    const fbxLoader = new THREE.FBXLoader(manager);
    fbxLoader.load(
      'assets/truffle-man/source/Shroom.fbx',
      (model) => {
        const enemyModel = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(model) : null;
        prepareModel(player, model, 'player');
        if (enemyModel) {
          prepareModel(truffle, enemyModel, 'truffle', model.animations);
        } else {
          attachFallback(truffle, 'truffle');
        }
        updateHud();
      },
      undefined,
      (error) => {
        console.warn('Chargement du champignon FBX impossible', error);
        attachFallback(player, 'player');
        attachFallback(truffle, 'truffle');
        updateHud();
      }
    );
    new THREE.GLTFLoader().load(
      'assets/sea_keep_lonely_watcher.glb',
      (gltf) => {
        prepareModel(watcher, gltf.scene, 'watcher', gltf.animations);
        updateHud();
      },
      undefined,
      (error) => {
        console.warn('Chargement du Watcher GLB impossible', error);
        attachFallback(watcher, 'watcher');
        updateHud();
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
    entity.position.x = clamp(entity.position.x, -MAP_LIMIT, MAP_LIMIT);
    entity.position.z = clamp(entity.position.z, -MAP_LIMIT, MAP_LIMIT);
  }

  function damagePlayer(amount) {
    if (player.invulnerable > 0 || gameOver) {
      return;
    }
    player.health = Math.max(0, player.health - amount);
    player.invulnerable = 0.65;
    updateHud();
    if (player.health === 0) {
      gameOver = true;
      showMessage('Le champignon est tombé', 'Appuie sur R ou clique sur Recommencer.');
    }
  }

  function performAttack() {
    if (gameOver || player.attackCooldown > 0) {
      return;
    }
    player.attackCooldown = 0.46;
    player.attackTimer = player.attackDuration;
    player.attackId += 1;
    if (!player.moving) {
      player.facing = cameraYaw;
    }
    const range = 2.25;
    const halfAngle = Math.PI * 0.42;
    for (const enemy of enemies) {
      if (enemy.dead || enemy.lastHitAttack === player.attackId) {
        continue;
      }
      const dx = enemy.position.x - player.position.x;
      const dz = enemy.position.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > range + enemy.radius) {
        continue;
      }
      const attackAngle = Math.atan2(dx, dz);
      if (Math.abs(angleDelta(attackAngle, player.facing)) > halfAngle) {
        continue;
      }
      enemy.health = Math.max(0, enemy.health - 20);
      enemy.lastHitAttack = player.attackId;
      if (distance > 0.001) {
        moveEntity(enemy, (dx / distance) * 0.35, (dz / distance) * 0.35);
      }
      if (enemy.health === 0) {
        enemy.dead = true;
        enemy.deathTimer = 0;
      }
    }
    updateHud();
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

  function updateTruffle(enemy, dt, dx, dz, distance) {
    enemy.moving = distance > 1.25;
    if (distance > 1.25) {
      moveEntity(enemy, (dx / distance) * enemy.speed * dt, (dz / distance) * enemy.speed * dt);
    } else if (enemy.attackCooldown === 0) {
      damagePlayer(enemy.damage);
      enemy.attackCooldown = 1.15;
    }
    if (distance < 0.95) {
      moveEntity(enemy, (-dx / distance) * 0.04, (-dz / distance) * 0.04);
    }
  }

  function shootWatcherProjectile(enemy, dx, dz, distance) {
    const directionX = dx / Math.max(distance, 0.001);
    const directionZ = dz / Math.max(distance, 0.001);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x8defff })
    );
    mesh.position.set(
      enemy.position.x + directionX * 0.7,
      1.15 + enemy.hover,
      enemy.position.z + directionZ * 0.7
    );
    const hitbox = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x8defff, wireframe: true, transparent: true, opacity: 0.8 })
    );
    hitbox.visible = showHitboxes;
    mesh.add(hitbox);
    scene.add(mesh);
    projectiles.push({
      mesh,
      hitbox,
      vx: directionX * 5.4,
      vz: directionZ * 5.4,
      radius: 0.18,
      damage: enemy.damage,
      life: 4
    });
  }

  function updateWatcher(enemy, dt, dx, dz, distance) {
    enemy.hover = Math.sin(time * 2.4 + enemy.hoverPhase) * 0.18;
    let moveX = 0;
    let moveZ = 0;
    if (distance < 4) {
      moveX = -dx / distance;
      moveZ = -dz / distance;
    } else if (distance > 7) {
      moveX = dx / distance;
      moveZ = dz / distance;
    } else {
      const direction = Math.sin(time * 0.7 + enemy.hoverPhase) > 0 ? 1 : -1;
      moveX = (dz / distance) * direction;
      moveZ = (-dx / distance) * direction;
    }
    enemy.moving = Math.hypot(moveX, moveZ) > 0.01;
    if (enemy.moving) {
      moveEntity(enemy, moveX * enemy.speed * dt, moveZ * enemy.speed * dt);
    }
    if (enemy.attackCooldown === 0 && distance < 13) {
      shootWatcherProjectile(enemy, dx, dz, distance);
      enemy.attackCooldown = 1.65;
    }
  }

  function updateProjectiles(dt) {
    for (let index = projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = projectiles[index];
      projectile.life -= dt;
      let dead = projectile.life <= 0;
      const position = projectile.mesh.position;
      const travel = Math.hypot(projectile.vx, projectile.vz) * dt;
      const steps = Math.max(1, Math.ceil(travel / 0.12));
      const stepDt = dt / steps;
      for (let step = 0; step < steps && !dead; step += 1) {
        position.x += projectile.vx * stepDt;
        position.z += projectile.vz * stepDt;
        if (Math.abs(position.x) > MAP_LIMIT || Math.abs(position.z) > MAP_LIMIT) {
          dead = true;
          break;
        }
        for (const box of boxes) {
          if (position.y > box.h) {
            continue;
          }
          const nearestX = clamp(position.x, box.x - box.w / 2, box.x + box.w / 2);
          const nearestZ = clamp(position.z, box.z - box.d / 2, box.z + box.d / 2);
          const dx = position.x - nearestX;
          const dz = position.z - nearestZ;
          if (dx * dx + dz * dz < projectile.radius * projectile.radius) {
            dead = true;
            break;
          }
        }
        if (dead) {
          break;
        }
        const playerDistance = Math.hypot(player.position.x - position.x, player.position.z - position.z);
        if (playerDistance < player.radius + projectile.radius) {
          damagePlayer(projectile.damage);
          dead = true;
        }
      }
      if (dead) {
        scene.remove(projectile.mesh);
        projectiles.splice(index, 1);
      }
    }
  }

  function separateEnemies() {
    for (let firstIndex = 0; firstIndex < enemies.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < enemies.length; secondIndex += 1) {
        const first = enemies[firstIndex];
        const second = enemies[secondIndex];
        if (first.dead || second.dead) {
          continue;
        }
        const dx = second.position.x - first.position.x;
        const dz = second.position.z - first.position.z;
        const distance = Math.hypot(dx, dz);
        const minimumDistance = first.radius + second.radius;
        if (distance > 0.001 && distance < minimumDistance) {
          const push = (minimumDistance - distance) * 0.5;
          moveEntity(first, (-dx / distance) * push, (-dz / distance) * push);
          moveEntity(second, (dx / distance) * push, (dz / distance) * push);
        }
      }
    }
  }

  function updateEnemies(dt) {
    for (const enemy of enemies) {
      if (enemy.dead) {
        enemy.deathTimer += dt;
        continue;
      }
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      let dx = player.position.x - enemy.position.x;
      let dz = player.position.z - enemy.position.z;
      let distance = Math.hypot(dx, dz);
      if (distance < 0.001) {
        dx = 0;
        dz = 1;
        distance = 0.001;
      }
      const targetFacing = Math.atan2(dx, dz);
      enemy.facing += angleDelta(targetFacing, enemy.facing) * Math.min(1, dt * 8);
      if (enemy.type === 'watcher') {
        updateWatcher(enemy, dt, dx, dz, distance);
      } else {
        updateTruffle(enemy, dt, dx, dz, distance);
      }
    }
    separateEnemies();
    updateProjectiles(dt);
    if (!victory && enemies.length > 0 && enemies.every((enemy) => enemy.dead)) {
      victory = true;
      showMessage('Zone nettoyée', 'Truffle Man et Sea Keep Lonely Watcher ont été vaincus. Tu peux explorer ou recommencer.');
    }
  }

  function update(dt) {
    time += dt;
    player.attackTimer = Math.max(0, player.attackTimer - dt);
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    updatePlayer(dt);
    updateEnemies(dt);
  }

  function updateMixer(entity, dt) {
    if (!entity.mixer) {
      return;
    }
    const target = entity.moving ? 1 : 0;
    entity.runWeight += (target - entity.runWeight) * Math.min(1, dt * 8);
    if (entity.runAction) {
      if (entity.idleAction) {
        entity.idleAction.setEffectiveWeight(1 - entity.runWeight);
      }
      entity.runAction.setEffectiveWeight(entity.runWeight);
    } else if (entity.idleAction) {
      entity.idleAction.setEffectiveWeight(1);
      entity.idleAction.timeScale = entity.moving ? 1.35 : player.attackTimer > 0 && entity === player ? 1.8 : 0.8;
    }
    entity.mixer.update(dt);
  }

  function updateVisuals(dt) {
    const playerSwing = player.attackTimer > 0 ? Math.sin((1 - player.attackTimer / player.attackDuration) * Math.PI) : 0;
    if (player.model) {
      const bob = player.moving ? Math.sin(time * 12) * 0.055 : Math.sin(time * 3) * 0.018;
      player.model.position.copy(player.position);
      player.model.position.y = bob;
      player.model.position.x += Math.sin(player.facing) * playerSwing * 0.14;
      player.model.position.z += Math.cos(player.facing) * playerSwing * 0.14;
      player.model.rotation.set(0, player.facing, playerSwing * 0.08);
      if (player.invulnerable > 0 && Math.floor(time * 18) % 2 === 0) {
        player.model.visible = false;
      } else {
        player.model.visible = true;
      }
    }
    updateMixer(player, dt);

    for (const enemy of enemies) {
      if (!enemy.model) {
        continue;
      }
      const bob = enemy.type === 'watcher' ? enemy.hover : enemy.moving && !enemy.dead ? Math.sin(time * 9 + 1) * 0.05 : 0;
      enemy.model.position.copy(enemy.position);
      enemy.model.position.y = bob;
      enemy.model.rotation.set(0, enemy.facing, enemy.dead ? clamp(enemy.deathTimer * 2, 0, 1) * 1.2 : 0);
      if (enemy.type === 'watcher' && !enemy.dead) {
        enemy.model.rotation.y += Math.sin(time * 0.8 + enemy.hoverPhase) * 0.12;
      }
      updateMixer(enemy, dt);
    }
  }

  function updateAttackArc() {
    const active = player.attackTimer > 0;
    if (!active && !showHitboxes) {
      attackArc.visible = false;
      return;
    }
    const center = new THREE.Vector3(player.position.x, 0.08, player.position.z);
    const range = 2.25;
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
      vertices.push(center.x, center.y, center.z);
      vertices.push(arc[index].x, arc[index].y, arc[index].z);
      vertices.push(arc[index + 1].x, arc[index + 1].y, arc[index + 1].z);
    }
    attackArc.geometry.dispose();
    attackArc.geometry = new THREE.BufferGeometry();
    attackArc.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    attackArc.material.opacity = active ? 0.12 + Math.sin((1 - player.attackTimer / player.attackDuration) * Math.PI) * 0.18 : 0.07;
    attackArc.visible = true;
  }

  function updateHitboxes() {
    player.hitbox.visible = showHitboxes;
    player.hitbox.position.set(player.position.x, 0.09, player.position.z);
    for (const enemy of enemies) {
      enemy.hitbox.visible = showHitboxes && !enemy.dead;
      enemy.hitbox.position.set(enemy.position.x, 0.09, enemy.position.z);
    }
    for (const box of boxes) {
      box.helper.visible = showHitboxes;
      if (showHitboxes) {
        box.helper.update();
      }
    }
    for (const projectile of projectiles) {
      projectile.hitbox.visible = showHitboxes;
    }
    updateAttackArc();
  }

  function updateCamera(dt) {
    const forward = new THREE.Vector3(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    const target = player.position.clone()
      .add(new THREE.Vector3(0, 1.15, 0))
      .addScaledVector(forward, 1.15);
    const desired = target.clone().addScaledVector(forward, -cameraDistance * Math.cos(cameraPitch));
    desired.y = target.y + cameraDistance * Math.sin(cameraPitch);
    camera.position.lerp(desired, 1 - Math.pow(0.0001, dt));
    camera.lookAt(target);
  }

  function resetGame() {
    player.position.copy(player.spawn);
    player.health = player.maxHealth;
    player.facing = 0;
    player.moving = false;
    player.attackTimer = 0;
    player.attackCooldown = 0;
    player.attackId = 0;
    player.invulnerable = 0;
    for (const enemy of enemies) {
      enemy.position.copy(enemy.spawn);
      enemy.health = enemy.maxHealth;
      enemy.facing = Math.PI;
      enemy.attackCooldown = enemy.type === 'watcher' ? 1.2 : 0;
      enemy.lastHitAttack = -1;
      enemy.moving = false;
      enemy.dead = false;
      enemy.deathTimer = 0;
      enemy.hover = 0;
      if (enemy.model) {
        enemy.model.visible = true;
      }
    }
    for (const projectile of projectiles) {
      scene.remove(projectile.mesh);
    }
    projectiles.length = 0;
    cameraYaw = 0;
    cameraPitch = 0.48;
    showHitboxes = false;
    gameOver = false;
    victory = false;
    time = 0;
    message.hidden = true;
    updateHud();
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
    if (!gameOver) {
      update(dt);
    }
    updateVisuals(dt);
    updateHitboxes();
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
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
    console.error('Initialisation des modèles impossible', error);
    attachFallback(player, 'player');
    attachFallback(truffle, 'truffle');
    attachFallback(watcher, 'watcher');
    updateHud();
  }
})();
