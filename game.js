(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const healthBar = document.getElementById('health-bar');
  const healthText = document.getElementById('health-text');
  const enemyStatus = document.getElementById('enemy-status');
  const message = document.getElementById('message');
  const restartButton = document.getElementById('restart');

  const TAU = Math.PI * 2;
  const MAP_SIZE = 32;
  const MAP_LIMIT = MAP_SIZE / 2 - 0.9;
  const NEAR = 0.08;
  const view = { width: 1, height: 1, focal: 1 };
  const camera = { yaw: 0, pitch: 0.48, distance: 8 };
  const keys = Object.create(null);
  const boxes = [];
  const enemies = [];
  const projectiles = [];

  let player;
  let cameraPosition;
  let cameraForward;
  let cameraRight;
  let cameraUp;
  let showHitboxes = false;
  let gameOver = false;
  let victory = false;
  let time = 0;
  let lastFrame = performance.now();
  let drag = null;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  });
  const normalize = (vector) => {
    const length = Math.hypot(vector.x, vector.y, vector.z) || 1;
    return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
  };
  const angleDelta = (target, current) => Math.atan2(Math.sin(target - current), Math.cos(target - current));

  function shadeColor(hex, amount) {
    const value = Number.parseInt(hex.slice(1), 16);
    const red = clamp((value >> 16) + amount, 0, 255);
    const green = clamp(((value >> 8) & 0xff) + amount, 0, 255);
    const blue = clamp((value & 0xff) + amount, 0, 255);
    return `rgb(${red}, ${green}, ${blue})`;
  }

  function addBox(x, y, w, d, h, color, kind = 'rock') {
    boxes.push({ x, y, w, d, h, color, kind });
  }

  function createMap() {
    boxes.length = 0;
    addBox(0, -MAP_SIZE / 2, MAP_SIZE + 1, 0.7, 1.25, '#53616b', 'wall');
    addBox(0, MAP_SIZE / 2, MAP_SIZE + 1, 0.7, 1.25, '#53616b', 'wall');
    addBox(-MAP_SIZE / 2, 0, 0.7, MAP_SIZE + 1, 1.25, '#53616b', 'wall');
    addBox(MAP_SIZE / 2, 0, 0.7, MAP_SIZE + 1, 1.25, '#53616b', 'wall');
    addBox(-5, -2, 2.6, 1.8, 1.15, '#68717a');
    addBox(5, 2, 1.9, 1.9, 2.35, '#59636e', 'pillar');
    addBox(6, -7, 3.1, 1.5, 1.25, '#707780');
    addBox(-7, 7, 2.1, 2.1, 2.1, '#59636e', 'pillar');
    addBox(0, 11, 4.2, 1.3, 1.05, '#68717a');
    addBox(-9, -8, 1.5, 3.2, 1.5, '#626d75', 'pillar');
  }

  function createEnemies() {
    return [
      {
        id: 'truffle',
        name: 'Truffle Man',
        type: 'truffle',
        x: 0,
        y: 5,
        radius: 0.55,
        height: 1.65,
        speed: 1.55,
        health: 60,
        maxHealth: 60,
        damage: 10,
        facing: Math.PI,
        attackCooldown: 0,
        lastHitAttack: -1,
        moving: false,
        dead: false,
        deathTimer: 0
      }
    ];
  }

  function resetGame() {
    player = {
      x: 0,
      y: -10,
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
      invulnerable: 0
    };
    enemies.splice(0, enemies.length, ...createEnemies());
    projectiles.length = 0;
    camera.yaw = 0;
    camera.pitch = 0.48;
    showHitboxes = false;
    gameOver = false;
    victory = false;
    time = 0;
    message.hidden = true;
    updateHud();
  }

  function resolveCircleBox(entity, box) {
    const minX = box.x - box.w / 2;
    const maxX = box.x + box.w / 2;
    const minY = box.y - box.d / 2;
    const maxY = box.y + box.d / 2;
    const nearestX = clamp(entity.x, minX, maxX);
    const nearestY = clamp(entity.y, minY, maxY);
    let dx = entity.x - nearestX;
    let dy = entity.y - nearestY;
    const distanceSquared = dx * dx + dy * dy;

    if (distanceSquared >= entity.radius * entity.radius) {
      return;
    }

    if (distanceSquared > 0.000001) {
      const distance = Math.sqrt(distanceSquared);
      const push = entity.radius - distance;
      entity.x += (dx / distance) * push;
      entity.y += (dy / distance) * push;
      return;
    }

    const left = entity.x - minX;
    const right = maxX - entity.x;
    const bottom = entity.y - minY;
    const top = maxY - entity.y;
    const smallest = Math.min(left, right, bottom, top);

    if (smallest === left) {
      entity.x = minX - entity.radius;
    } else if (smallest === right) {
      entity.x = maxX + entity.radius;
    } else if (smallest === bottom) {
      entity.y = minY - entity.radius;
    } else {
      entity.y = maxY + entity.radius;
    }
  }

  function moveEntity(entity, dx, dy) {
    entity.x = clamp(entity.x + dx, -MAP_LIMIT, MAP_LIMIT);
    for (const box of boxes) {
      resolveCircleBox(entity, box);
    }
    entity.y = clamp(entity.y + dy, -MAP_LIMIT, MAP_LIMIT);
    for (const box of boxes) {
      resolveCircleBox(entity, box);
    }
    entity.x = clamp(entity.x, -MAP_LIMIT, MAP_LIMIT);
    entity.y = clamp(entity.y, -MAP_LIMIT, MAP_LIMIT);
  }

  function updateHud() {
    const healthPercentage = clamp((player.health / player.maxHealth) * 100, 0, 100);
    healthBar.style.width = `${healthPercentage}%`;
    healthText.textContent = `${Math.ceil(player.health)} PV`;
    enemyStatus.textContent = enemies
      .map((enemy) => `${enemy.name} · ${enemy.dead ? 'vaincu' : `${Math.ceil(enemy.health)} PV`}`)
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
      player.facing = camera.yaw;
    }

    const range = 2.25;
    const halfAngle = Math.PI * 0.42;
    for (const enemy of enemies) {
      if (enemy.dead || enemy.lastHitAttack === player.attackId) {
        continue;
      }
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > range + enemy.radius) {
        continue;
      }
      const attackAngle = Math.atan2(dx, dy);
      if (Math.abs(angleDelta(attackAngle, player.facing)) > halfAngle) {
        continue;
      }
      enemy.health = Math.max(0, enemy.health - 20);
      enemy.lastHitAttack = player.attackId;
      if (distance > 0.001) {
        moveEntity(enemy, (dx / distance) * 0.35, (dy / distance) * 0.35);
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
    const forward = { x: Math.sin(camera.yaw), y: Math.cos(camera.yaw) };
    const right = { x: Math.cos(camera.yaw), y: -Math.sin(camera.yaw) };
    let dx = forward.x * forwardInput + right.x * sideInput;
    let dy = forward.y * forwardInput + right.y * sideInput;
    const length = Math.hypot(dx, dy);
    player.moving = length > 0.001;

    if (player.moving) {
      dx /= length;
      dy /= length;
      moveEntity(player, dx * player.speed * dt, dy * player.speed * dt);
      const targetFacing = Math.atan2(dx, dy);
      player.facing += angleDelta(targetFacing, player.facing) * Math.min(1, dt * 14);
    }

    if (keys.KeyQ) {
      camera.yaw -= dt * 1.8;
    }
    if (keys.KeyE) {
      camera.yaw += dt * 1.8;
    }
  }

  function updateEnemies(dt) {
    for (const enemy of enemies) {
      if (enemy.dead) {
        enemy.deathTimer += dt;
        continue;
      }
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const distance = Math.hypot(dx, dy) || 0.001;
      const targetFacing = Math.atan2(dx, dy);
      enemy.facing += angleDelta(targetFacing, enemy.facing) * Math.min(1, dt * 8);
      enemy.moving = distance > 1.25;

      if (distance > 1.25) {
        moveEntity(enemy, (dx / distance) * enemy.speed * dt, (dy / distance) * enemy.speed * dt);
      } else if (enemy.attackCooldown === 0) {
        damagePlayer(enemy.damage);
        enemy.attackCooldown = 1.15;
      }

      if (distance < 0.95) {
        moveEntity(enemy, (-dx / distance) * 0.04, (-dy / distance) * 0.04);
      }
    }

    if (!victory && enemies.length > 0 && enemies.every((enemy) => enemy.dead)) {
      victory = true;
      showMessage('Zone nettoyée', 'Le Truffle Man a été vaincu. Tu peux explorer ou recommencer.');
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

  function updateCamera() {
    const target = {
      x: player.x + Math.sin(camera.yaw) * 1.15,
      y: player.y + Math.cos(camera.yaw) * 1.15,
      z: 1.15
    };
    const cosPitch = Math.cos(camera.pitch);
    const forward = {
      x: Math.sin(camera.yaw) * cosPitch,
      y: Math.cos(camera.yaw) * cosPitch,
      z: -Math.sin(camera.pitch)
    };
    cameraPosition = {
      x: target.x - forward.x * camera.distance,
      y: target.y - forward.y * camera.distance,
      z: target.z - forward.z * camera.distance
    };
    cameraForward = forward;
    cameraRight = normalize({ x: forward.y, y: -forward.x, z: 0 });
    cameraUp = normalize(cross(cameraRight, cameraForward));
    view.focal = view.height / (2 * Math.tan(Math.PI / 6));
  }

  function toCamera(point) {
    const relative = {
      x: point.x - cameraPosition.x,
      y: point.y - cameraPosition.y,
      z: point.z - cameraPosition.z
    };
    return {
      x: dot(relative, cameraRight),
      y: dot(relative, cameraUp),
      z: dot(relative, cameraForward)
    };
  }

  function projectCamera(point) {
    return {
      x: view.width / 2 + (point.x / point.z) * view.focal,
      y: view.height / 2 - (point.y / point.z) * view.focal,
      scale: view.focal / point.z,
      depth: point.z
    };
  }

  function projectWorld(point) {
    const cameraPoint = toCamera(point);
    if (cameraPoint.z <= NEAR) {
      return null;
    }
    return projectCamera(cameraPoint);
  }

  function worldDepth(point) {
    return toCamera(point).z;
  }

  function clipPolygonNear(points) {
    const result = [];
    for (let index = 0; index < points.length; index += 1) {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      const currentInside = current.z >= NEAR;
      const nextInside = next.z >= NEAR;
      if (currentInside) {
        result.push(current);
      }
      if (currentInside !== nextInside) {
        const amount = (NEAR - current.z) / (next.z - current.z);
        result.push({
          x: current.x + (next.x - current.x) * amount,
          y: current.y + (next.y - current.y) * amount,
          z: NEAR
        });
      }
    }
    return result;
  }

  function traceCameraPolygon(points) {
    const clipped = clipPolygonNear(points);
    if (clipped.length < 3) {
      return false;
    }
    ctx.beginPath();
    clipped.forEach((point, index) => {
      const projected = projectCamera(point);
      if (index === 0) {
        ctx.moveTo(projected.x, projected.y);
      } else {
        ctx.lineTo(projected.x, projected.y);
      }
    });
    ctx.closePath();
    return true;
  }

  function drawWorldPolygon(points, fill, stroke = null, lineWidth = 1) {
    if (!traceCameraPolygon(points.map(toCamera))) {
      return;
    }
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawWorldLine(start, end, color, lineWidth = 1) {
    let first = toCamera(start);
    let second = toCamera(end);
    if (first.z < NEAR && second.z < NEAR) {
      return;
    }
    if (first.z < NEAR) {
      const amount = (NEAR - first.z) / (second.z - first.z);
      first = {
        x: first.x + (second.x - first.x) * amount,
        y: first.y + (second.y - first.y) * amount,
        z: NEAR
      };
    } else if (second.z < NEAR) {
      const amount = (NEAR - second.z) / (first.z - second.z);
      second = {
        x: second.x + (first.x - second.x) * amount,
        y: second.y + (first.y - second.y) * amount,
        z: NEAR
      };
    }
    const projectedFirst = projectCamera(first);
    const projectedSecond = projectCamera(second);
    ctx.beginPath();
    ctx.moveTo(projectedFirst.x, projectedFirst.y);
    ctx.lineTo(projectedSecond.x, projectedSecond.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  function drawGround() {
    const edge = MAP_SIZE / 2 + 12;
    drawWorldPolygon([
      { x: -edge, y: -edge, z: -0.03 },
      { x: edge, y: -edge, z: -0.03 },
      { x: edge, y: edge, z: -0.03 },
      { x: -edge, y: edge, z: -0.03 }
    ], '#34473f');

    for (let coordinate = -MAP_SIZE / 2; coordinate <= MAP_SIZE / 2; coordinate += 2) {
      drawWorldLine(
        { x: coordinate, y: -MAP_SIZE / 2, z: 0 },
        { x: coordinate, y: MAP_SIZE / 2, z: 0 },
        'rgba(196, 220, 185, 0.09)',
        1
      );
      drawWorldLine(
        { x: -MAP_SIZE / 2, y: coordinate, z: 0 },
        { x: MAP_SIZE / 2, y: coordinate, z: 0 },
        'rgba(196, 220, 185, 0.09)',
        1
      );
    }
  }

  function drawBox(box) {
    const x1 = box.x - box.w / 2;
    const x2 = box.x + box.w / 2;
    const y1 = box.y - box.d / 2;
    const y2 = box.y + box.d / 2;
    const p000 = { x: x1, y: y1, z: 0 };
    const p100 = { x: x2, y: y1, z: 0 };
    const p110 = { x: x2, y: y2, z: 0 };
    const p010 = { x: x1, y: y2, z: 0 };
    const p001 = { x: x1, y: y1, z: box.h };
    const p101 = { x: x2, y: y1, z: box.h };
    const p111 = { x: x2, y: y2, z: box.h };
    const p011 = { x: x1, y: y2, z: box.h };
    const faces = [
      { points: [p001, p101, p111, p011], color: shadeColor(box.color, 35) },
      { points: [p000, p100, p101, p001], color: shadeColor(box.color, -18) },
      { points: [p010, p011, p111, p110], color: shadeColor(box.color, -5) },
      { points: [p000, p001, p011, p010], color: shadeColor(box.color, -28) },
      { points: [p100, p110, p111, p101], color: shadeColor(box.color, -12) }
    ];
    const prepared = faces
      .map((face) => {
        const cameraPoints = face.points.map(toCamera);
        return {
          points: cameraPoints,
          depth: cameraPoints.reduce((sum, point) => sum + point.z, 0) / cameraPoints.length,
          color: face.color
        };
      })
      .sort((a, b) => b.depth - a.depth);

    for (const face of prepared) {
      if (traceCameraPolygon(face.points)) {
        ctx.fillStyle = face.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 28, 32, 0.28)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawShadow(entity, radius) {
    const projected = projectWorld({ x: entity.x, y: entity.y, z: 0.025 });
    if (!projected) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#071008';
    ctx.beginPath();
    ctx.ellipse(projected.x, projected.y, radius * projected.scale, radius * projected.scale * 0.34, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const projected = projectWorld({ x: player.x, y: player.y, z: 0 });
    if (!projected) {
      return;
    }
    drawShadow(player, 0.52);
    const bob = player.moving ? Math.sin(time * 12) * 0.055 : Math.sin(time * 3) * 0.018;
    const step = player.moving ? Math.sin(time * 12) * 0.12 : 0;
    const attackProgress = player.attackTimer > 0 ? 1 - player.attackTimer / player.attackDuration : 0;
    const swing = Math.sin(attackProgress * Math.PI);
    const relativeFacing = player.facing - (camera.yaw + Math.PI);
    const frontAmount = Math.cos(relativeFacing);
    const eyeShift = Math.sin(relativeFacing) * 0.16;

    ctx.save();
    ctx.translate(projected.x, projected.y);
    ctx.scale(projected.scale, projected.scale);
    if (player.invulnerable > 0 && Math.floor(time * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    ctx.fillStyle = '#392d2a';
    ctx.beginPath();
    ctx.ellipse(-0.18 + step, -0.08, 0.17, 0.1, 0, 0, TAU);
    ctx.ellipse(0.18 - step, -0.08, 0.17, 0.1, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#f0d3a7';
    ctx.lineWidth = 0.12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.28, -0.72 + bob);
    ctx.lineTo(-0.5 - step * 0.25, -0.42 + bob);
    ctx.moveTo(0.28, -0.72 + bob);
    ctx.lineTo(0.48 + swing * 0.38, -0.42 - swing * 0.28 + bob);
    ctx.stroke();

    ctx.fillStyle = '#f3ddba';
    ctx.beginPath();
    ctx.ellipse(0, -0.67 + bob, 0.32, 0.55, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#b84e3f';
    ctx.beginPath();
    ctx.ellipse(0, -1.18 + bob - swing * 0.04, 0.78, 0.43, swing * 0.08, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#d96a4f';
    ctx.beginPath();
    ctx.ellipse(-0.08, -1.3 + bob - swing * 0.04, 0.58, 0.25, swing * 0.08, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#f7d9b8';
    const spots = [
      [-0.42, -1.28, 0.11],
      [0.28, -1.42, 0.1],
      [0.5, -1.12, 0.08]
    ];
    for (const [x, y, radius] of spots) {
      ctx.beginPath();
      ctx.ellipse(x, y + bob, radius, radius * 0.55, 0, 0, TAU);
      ctx.fill();
    }

    if (frontAmount > -0.25) {
      ctx.globalAlpha = clamp((frontAmount + 0.25) / 0.65, 0, 1);
      ctx.fillStyle = '#26332d';
      ctx.beginPath();
      ctx.ellipse(-0.13 + eyeShift, -0.72 + bob, 0.045, 0.065, 0, 0, TAU);
      ctx.ellipse(0.13 + eyeShift, -0.72 + bob, 0.045, 0.065, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTruffle(enemy) {
    const projected = projectWorld({ x: enemy.x, y: enemy.y, z: 0 });
    if (!projected) {
      return;
    }
    ctx.save();
    if (enemy.dead) {
      ctx.globalAlpha = clamp(1 - enemy.deathTimer, 0, 1);
    }
    drawShadow(enemy, 0.58);
    const bob = enemy.moving && !enemy.dead ? Math.sin(time * 9 + 1) * 0.05 : 0;
    ctx.translate(projected.x, projected.y);
    ctx.scale(projected.scale, projected.scale);
    if (enemy.dead) {
      ctx.rotate(clamp(enemy.deathTimer * 2, 0, 1) * 1.2);
    }

    ctx.fillStyle = '#3b2d25';
    ctx.beginPath();
    ctx.ellipse(-0.2, -0.08, 0.18, 0.1, 0, 0, TAU);
    ctx.ellipse(0.2, -0.08, 0.18, 0.1, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#b99a72';
    ctx.beginPath();
    ctx.ellipse(0, -0.62 + bob, 0.36, 0.52, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#715238';
    ctx.beginPath();
    ctx.ellipse(0, -1.12 + bob, 0.72, 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#96704a';
    ctx.beginPath();
    ctx.ellipse(-0.08, -1.23 + bob, 0.5, 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b241f';
    ctx.beginPath();
    ctx.ellipse(-0.14, -0.68 + bob, 0.05, 0.06, 0, 0, TAU);
    ctx.ellipse(0.14, -0.68 + bob, 0.05, 0.06, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawEnemyLabel(enemy) {
    if (enemy.dead) {
      return;
    }
    const projected = projectWorld({ x: enemy.x, y: enemy.y, z: enemy.height + 0.45 });
    if (!projected) {
      return;
    }
    const width = 64;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = '#fff4e2';
    ctx.fillText(enemy.name, projected.x, projected.y - 10);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(projected.x - width / 2, projected.y, width, 6);
    ctx.fillStyle = '#ef8c68';
    ctx.fillRect(projected.x - width / 2, projected.y, width * (enemy.health / enemy.maxHealth), 6);
    ctx.restore();
  }

  function drawAttackArc() {
    if (player.attackTimer <= 0) {
      return;
    }
    const progress = 1 - player.attackTimer / player.attackDuration;
    const alpha = Math.sin(progress * Math.PI) * 0.24;
    const range = 2.25;
    const halfAngle = Math.PI * 0.42;
    const points = [{ x: player.x, y: player.y, z: 0.07 }];
    for (let index = 0; index <= 18; index += 1) {
      const angle = player.facing - halfAngle + (index / 18) * halfAngle * 2;
      points.push({
        x: player.x + Math.sin(angle) * range,
        y: player.y + Math.cos(angle) * range,
        z: 0.07
      });
    }
    drawWorldPolygon(points, `rgba(255, 198, 92, ${alpha})`, `rgba(255, 220, 145, ${alpha + 0.2})`, 2);
  }

  function drawCircleHitbox(entity, color) {
    const points = [];
    for (let index = 0; index < 28; index += 1) {
      const angle = (index / 28) * TAU;
      points.push({
        x: entity.x + Math.sin(angle) * entity.radius,
        y: entity.y + Math.cos(angle) * entity.radius,
        z: 0.09
      });
    }
    drawWorldPolygon(points, null, color, 2);
  }

  function drawHitboxes() {
    if (!showHitboxes) {
      return;
    }
    for (const box of boxes) {
      const x1 = box.x - box.w / 2;
      const x2 = box.x + box.w / 2;
      const y1 = box.y - box.d / 2;
      const y2 = box.y + box.d / 2;
      const z = box.h + 0.04;
      drawWorldPolygon([
        { x: x1, y: y1, z },
        { x: x2, y: y1, z },
        { x: x2, y: y2, z },
        { x: x1, y: y2, z }
      ], 'rgba(255, 210, 90, 0.06)', 'rgba(255, 210, 90, 0.85)', 2);
    }
    drawCircleHitbox(player, 'rgba(104, 231, 255, 0.95)');
    for (const enemy of enemies) {
      if (!enemy.dead) {
        drawCircleHitbox(enemy, 'rgba(255, 111, 97, 0.95)');
      }
    }
    if (player.attackTimer > 0) {
      const range = 2.25;
      const halfAngle = Math.PI * 0.42;
      const start = { x: player.x, y: player.y, z: 0.12 };
      const end = {
        x: player.x + Math.sin(player.facing) * range,
        y: player.y + Math.cos(player.facing) * range,
        z: 0.12
      };
      drawWorldLine(start, end, 'rgba(255, 198, 92, 0.95)', 2);
      for (const side of [-1, 1]) {
        const angle = player.facing + side * halfAngle;
        drawWorldLine(start, {
          x: player.x + Math.sin(angle) * range,
          y: player.y + Math.cos(angle) * range,
          z: 0.12
        }, 'rgba(255, 198, 92, 0.95)', 2);
      }
    }
  }

  function render() {
    updateCamera();
    const sky = ctx.createLinearGradient(0, 0, 0, view.height);
    sky.addColorStop(0, '#182a38');
    sky.addColorStop(0.55, '#35505a');
    sky.addColorStop(1, '#72877b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, view.width, view.height);
    drawGround();
    drawAttackArc();

    const renderables = boxes.map((box) => ({
      depth: worldDepth({ x: box.x, y: box.y, z: box.h / 2 }),
      draw: () => drawBox(box)
    }));
    for (const enemy of enemies) {
      if (!enemy.dead || enemy.deathTimer < 1) {
        renderables.push({
          depth: worldDepth({ x: enemy.x, y: enemy.y, z: enemy.height / 2 }),
          draw: () => drawTruffle(enemy)
        });
      }
    }
    renderables.push({
      depth: worldDepth({ x: player.x, y: player.y, z: player.height / 2 }),
      draw: drawPlayer
    });
    renderables.sort((a, b) => b.depth - a.depth);
    for (const renderable of renderables) {
      renderable.draw();
    }
    for (const enemy of enemies) {
      drawEnemyLabel(enemy);
    }
    drawHitboxes();
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    view.width = window.innerWidth;
    view.height = window.innerHeight;
    canvas.width = Math.round(view.width * ratio);
    canvas.height = Math.round(view.height * ratio);
    canvas.style.width = `${view.width}px`;
    canvas.style.height = `${view.height}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function frame(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    if (!gameOver) {
      update(dt);
    }
    render();
    requestAnimationFrame(frame);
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
    camera.yaw -= dx * 0.005;
    camera.pitch = clamp(camera.pitch + dy * 0.003, 0.2, 0.85);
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
  requestAnimationFrame(frame);
})();
