(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

  function turnToward(a, b, maxStep) {
    let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    if (d > Math.PI) d -= TAU;
    return a + clamp(d, -maxStep, maxStep);
  }

  function hash(x, y, s) {
    let h =
      Math.imul(x | 0, 0x27d4eb2d) ^
      Math.imul(y | 0, 0x165667b1) ^
      Math.imul(s | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  const rand = (x, y, s) => hash(x, y, s) / 4294967296;

  function rngFor(x, y, s) {
    let a = hash(x, y, s) | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function noise2(x, y, s) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = rand(xi, yi, s);
    const b = rand(xi + 1, yi, s);
    const c = rand(xi, yi + 1, s);
    const d = rand(xi + 1, yi + 1, s);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  const PALETTES = [
    { tile: ['#3b3320', '#6d6237', '#8b7d49', '#a79760'], rock: '#6a6152' },
    { tile: ['#22301e', '#33452a', '#3e5532', '#4c663f'], rock: '#4d5647' },
    { tile: ['#2a2a2f', '#393941', '#45454e', '#54545e'], rock: '#5e5e68' },
    { tile: ['#1b2a25', '#25453a', '#2e5944', '#396d51'], rock: '#3d5c4b' }
  ];

  function heightAt(x, y) {
    const n1 = noise2(x * 0.0017, y * 0.0017, 11);
    const n2 = noise2(x * 0.0061, y * 0.0061, 23);
    return clamp(n1 * 0.7 + n2 * 0.3, 0, 1);
  }

  function biomeIndex(x, y) {
    return clamp(Math.floor(noise2(x * 0.00042, y * 0.00042, 77) * 4), 0, 3);
  }

  const CHUNK = 512;
  const TILES = 8;
  const TILE = CHUNK / TILES;
  const CHUNK_CACHE_MAX = 72;
  const chunkCache = new Map();

  function makeChunk(cx, cy) {
    const rng = rngFor(cx, cy, 99);
    const baseX = cx * CHUNK;
    const baseY = cy * CHUNK;
    const rocks = [];
    const richness = noise2(baseX * 0.0021, baseY * 0.0021, 131);
    const count = Math.round(richness * 4 + rng() * 2.4);
    for (let i = 0; i < count; i++) {
      const r = 15 + rng() * 26;
      const span = CHUNK - 2 * (r + 10);
      const x = baseX + r + 10 + rng() * span;
      const y = baseY + r + 10 + rng() * span;
      if (Math.hypot(x, y) < 470) continue;
      rocks.push({ x, y, r, tone: rng() });
    }
    return { cx, cy, rocks, canvas: null };
  }

  function getChunk(cx, cy) {
    const key = cx + ':' + cy;
    const cached = chunkCache.get(key);
    if (cached) return cached;
    const ch = makeChunk(cx, cy);
    chunkCache.set(key, ch);
    if (chunkCache.size > CHUNK_CACHE_MAX) {
      const oldest = chunkCache.keys().next().value;
      if (oldest !== key) chunkCache.delete(oldest);
    }
    return ch;
  }

  function rockAt(x, y, r) {
    const c0x = Math.floor((x - r) / CHUNK);
    const c1x = Math.floor((x + r) / CHUNK);
    const c0y = Math.floor((y - r) / CHUNK);
    const c1y = Math.floor((y + r) / CHUNK);
    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const rocks = getChunk(cx, cy).rocks;
        for (let i = 0; i < rocks.length; i++) {
          const k = rocks[i];
          const rr = k.r + r;
          const dx = k.x - x;
          const dy = k.y - y;
          if (dx * dx + dy * dy < rr * rr) return k;
        }
      }
    }
    return null;
  }

  function pushOutOfRocks(t) {
    const r = t.r;
    const c0x = Math.floor((t.x - r) / CHUNK);
    const c1x = Math.floor((t.x + r) / CHUNK);
    const c0y = Math.floor((t.y - r) / CHUNK);
    const c1y = Math.floor((t.y + r) / CHUNK);
    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const rocks = getChunk(cx, cy).rocks;
        for (let i = 0; i < rocks.length; i++) {
          const k = rocks[i];
          const rr = k.r + r;
          let dx = t.x - k.x;
          let dy = t.y - k.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          let d = Math.sqrt(d2);
          if (d < 0.001) {
            dx = 1;
            dy = 0;
            d = 1;
          }
          t.x = k.x + (dx / d) * rr;
          t.y = k.y + (dy / d) * rr;
        }
      }
    }
  }

  function roundRect(g, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    g.beginPath();
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y);
    g.quadraticCurveTo(x + w, y, x + w, y + rr);
    g.lineTo(x + w, y + h - rr);
    g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    g.lineTo(x + rr, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - rr);
    g.lineTo(x, y + rr);
    g.quadraticCurveTo(x, y, x + rr, y);
    g.closePath();
  }

  function drawRock(g, x, y, k) {
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(3, 5, k.r * 1.02, k.r * 0.9, 0, 0, TAU);
    g.fill();
    g.fillStyle = k.tone > 0.5 ? '#4c4c42' : '#3d3d36';
    g.beginPath();
    g.arc(0, 0, k.r, 0, TAU);
    g.fill();
    g.fillStyle = k.tone > 0.5 ? '#62624f' : '#525244';
    g.beginPath();
    g.arc(-k.r * 0.16, -k.r * 0.2, k.r * 0.76, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.09)';
    g.beginPath();
    g.arc(-k.r * 0.32, -k.r * 0.36, k.r * 0.4, 0, TAU);
    g.fill();
    g.restore();
  }

  function chunkCanvas(ch) {
    if (ch.canvas) return ch.canvas;
    const cv = document.createElement('canvas');
    cv.width = CHUNK;
    cv.height = CHUNK;
    const g = cv.getContext('2d');
    const baseX = ch.cx * CHUNK;
    const baseY = ch.cy * CHUNK;
    for (let ty = 0; ty < TILES; ty++) {
      for (let tx = 0; tx < TILES; tx++) {
        const wx = baseX + tx * TILE + TILE / 2;
        const wy = baseY + ty * TILE + TILE / 2;
        const pal = PALETTES[biomeIndex(wx, wy)];
        const h = clamp(Math.floor(heightAt(wx, wy) * 4), 0, 3);
        g.fillStyle = pal.tile[h];
        g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
        const jitter = rand(baseX + tx * 7, baseY + ty * 13, 5);
        g.fillStyle = jitter > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.055)';
        g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
      }
    }
    const rng = rngFor(ch.cx, ch.cy, 17);
    for (let i = 0; i < 26; i++) {
      const x = rng() * CHUNK;
      const y = rng() * CHUNK;
      const s = 2 + rng() * 8;
      g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.05)';
      g.beginPath();
      g.ellipse(x, y, s, s * 0.6, rng() * TAU, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < ch.rocks.length; i++) {
      const k = ch.rocks[i];
      drawRock(g, k.x - baseX, k.y - baseY, k);
    }
    ch.canvas = cv;
    return cv;
  }

  const view = { w: 0, h: 0, dpr: 1 };
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let vignette = null;

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.max(1, Math.round(view.w * view.dpr));
    canvas.height = Math.max(1, Math.round(view.h * view.dpr));
    canvas.style.width = view.w + 'px';
    canvas.style.height = view.h + 'px';
    const inner = Math.min(view.w, view.h) * 0.34;
    const outer = Math.max(view.w, view.h) * 0.8;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    vignette = ctx.createRadialGradient(
      view.w / 2,
      view.h / 2,
      inner,
      view.w / 2,
      view.h / 2,
      outer
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const PLAYER_SPEED = 214;
  const PLAYER_RADIUS = 17;
  const PLAYER_FIRE_CD = 0.155;
  const PLAYER_BULLET_SPEED = 830;
  const PLAYER_DMG = 15;

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: PLAYER_RADIUS,
    hull: -Math.PI / 2,
    turret: -Math.PI / 2,
    hp: 100,
    maxHp: 100,
    fireCd: 0,
    invuln: 0,
    dustCd: 0
  };

  const ENEMY_TYPES = {
    grunt: {
      hp: 30,
      speed: 120,
      r: 16,
      hull: '#a8562f',
      turret: '#c66d3d',
      range: 430,
      cd: 1.35,
      bs: 390,
      dmg: 8,
      aggro: 1650,
      keep: 0.72,
      burst: 1
    },
    sniper: {
      hp: 26,
      speed: 95,
      r: 15,
      hull: '#6c58a0',
      turret: '#8b73c6',
      range: 620,
      cd: 2.3,
      bs: 650,
      dmg: 13,
      aggro: 2000,
      keep: 0.85,
      burst: 1
    },
    ram: {
      hp: 78,
      speed: 162,
      r: 18,
      hull: '#3f7a45',
      turret: '#5da663',
      range: 170,
      cd: 0.9,
      bs: 320,
      dmg: 7,
      aggro: 1800,
      keep: 0.2,
      burst: 1
    },
    heavy: {
      hp: 132,
      speed: 76,
      r: 22,
      hull: '#8a6b26',
      turret: '#b48d35',
      range: 470,
      cd: 1.15,
      bs: 430,
      dmg: 11,
      aggro: 1750,
      keep: 0.68,
      burst: 3
    }
  };

  const enemies = [];
  const bullets = [];
  const particles = [];
  const pickups = [];

  const cam = { x: 0, y: 0, shake: 0 };
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false };
  const stick = { move: null, aim: null };
  const STICK_R = 62;

  let state = 'title';
  let time = 0;
  let traveled = 0;
  let score = 0;
  let kills = 0;
  let spawnTimer = 0;
  let deathTime = 0;
  let dangerFlash = 0;
  let lastDanger = 1;
  let bestScore = 0;

  function loadBest() {
    try {
      const raw = window.localStorage.getItem('tankInfiniBest');
      const n = parseInt(raw, 10);
      bestScore = Number.isFinite(n) ? n : 0;
    } catch (err) {
      bestScore = 0;
    }
  }

  function saveBest() {
    try {
      window.localStorage.setItem('tankInfiniBest', String(bestScore));
    } catch (err) {
      return;
    }
  }

  const dangerLevel = () => 1 + Math.floor(traveled / 3800);

  function formatDist(v) {
    const m = v / 10;
    return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m';
  }
  const enemyCap = () => clamp(5 + Math.floor(traveled / 900), 5, 24);

  function createEnemy(type, x, y, level) {
    const t = ENEMY_TYPES[type];
    const hpScale = 1 + 0.09 * (level - 1);
    const e = {
      type: type,
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      r: t.r,
      hull: Math.random() * TAU,
      turret: Math.random() * TAU,
      hp: t.hp * hpScale,
      maxHp: t.hp * hpScale,
      range: t.range * (1 + 0.02 * (level - 1)),
      cd: 0.4 + Math.random() * t.cd,
      cdMax: t.cd,
      speed: t.speed * (1 + 0.015 * (level - 1)),
      bs: t.bs,
      dmg: t.dmg * (1 + 0.055 * (level - 1)),
      aggro: t.aggro,
      keep: t.keep,
      burst: t.burst,
      wander: Math.random() * TAU,
      wanderT: 0,
      ramCd: 0,
      hurt: 0,
      dead: false,
      level: level
    };
    enemies.push(e);
    return e;
  }

  function pickEnemyType(level) {
    const table = [
      ['grunt', 60],
      ['sniper', level >= 2 ? 26 : 0],
      ['ram', level >= 3 ? 20 : 0],
      ['heavy', level >= 5 ? 13 : 0]
    ];
    let total = 0;
    for (let i = 0; i < table.length; i++) total += table[i][1];
    let roll = Math.random() * total;
    for (let i = 0; i < table.length; i++) {
      roll -= table[i][1];
      if (roll <= 0) return table[i][0];
    }
    return 'grunt';
  }

  function trySpawn() {
    const level = dangerLevel();
    let x = 0;
    let y = 0;
    let ok = false;
    for (let attempt = 0; attempt < 8 && !ok; attempt++) {
      const angle = Math.random() * TAU;
      const minD = Math.max(700, Math.max(view.w, view.h) * 0.62);
      const d = minD + Math.random() * 560;
      x = player.x + Math.cos(angle) * d;
      y = player.y + Math.sin(angle) * d;
      ok = !rockAt(x, y, 30) && dist(x, y, player.x, player.y) > minD * 0.92;
    }
    if (!ok) return false;
    const e = createEnemy(pickEnemyType(level), x, y, level);
    particles.push({
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      life: 0.5,
      maxLife: 0.5,
      r: e.r + 14,
      color: 'rgba(255,120,90,0.5)',
      drag: 6
    });
    return true;
  }

  function addParticle(x, y, vx, vy, life, r, color, drag) {
    if (particles.length > 900) return;
    particles.push({
      x: x,
      y: y,
      vx: vx,
      vy: vy,
      life: life,
      maxLife: life,
      r: r,
      color: color,
      drag: drag === undefined ? 3.2 : drag
    });
  }

  function muzzle(x, y, ang) {
    for (let i = 0; i < 5; i++) {
      const a = ang + (Math.random() - 0.5) * 0.9;
      const s = 90 + Math.random() * 180;
      addParticle(
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        0.14 + Math.random() * 0.12,
        2 + Math.random() * 2.4,
        '#ffd98a'
      );
    }
  }

  function spark(x, y) {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU;
      const s = 60 + Math.random() * 170;
      addParticle(
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        0.16 + Math.random() * 0.16,
        1.4 + Math.random() * 1.8,
        '#ffe7a8'
      );
    }
  }

  function explosion(x, y, size) {
    const colors = ['#ffd166', '#ff9a4d', '#e0553d', '#6b6b5c', '#3a3a34'];
    for (let i = 0; i < size; i++) {
      const a = Math.random() * TAU;
      const s = 50 + Math.random() * 260;
      addParticle(
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        0.3 + Math.random() * 0.5,
        2 + Math.random() * 5,
        colors[(Math.random() * colors.length) | 0],
        2.4
      );
    }
    for (let i = 0; i < size * 0.4; i++) {
      addParticle(
        x,
        y,
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40,
        0.5 + Math.random() * 0.6,
        8 + Math.random() * 16,
        'rgba(60,60,52,0.5)',
        1.2
      );
    }
  }

  function fire(x, y, angle, speed, dmg, owner, size) {
    if (bullets.length > 240) return;
    bullets.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg: dmg,
      owner: owner,
      life: 1.6,
      r: size
    });
  }

  function damagePlayer(amount) {
    if (state !== 'play' || player.invuln > 0) return;
    player.hp -= amount;
    player.invuln = 0.22;
    cam.shake = Math.min(cam.shake + 5, 12);
    sfx.hit();
    if (player.hp <= 0) {
      player.hp = 0;
      explosion(player.x, player.y, 46);
      cam.shake = 16;
      sfx.boom();
      state = 'dead';
      deathTime = 0;
      if (score > bestScore) {
        bestScore = score;
        saveBest();
      }
    }
  }

  function damageEnemy(e, amount) {
    if (e.dead) return;
    e.hp -= amount;
    e.hurt = 0.12;
    if (e.hp > 0) return;
    e.dead = true;
    kills++;
    score += 10 * e.level;
    explosion(e.x, e.y, 22);
    cam.shake = Math.min(cam.shake + 3.5, 10);
    sfx.boom();
    if (Math.random() < 0.24) {
      pickups.push({ x: e.x, y: e.y, life: 16, r: 11 });
    }
  }

  function mouseWorld() {
    return {
      x: cam.x + (mouse.x - view.w / 2),
      y: cam.y + (mouse.y - view.h / 2)
    };
  }

  function updatePlayer(dt) {
    let ix = 0;
    let iy = 0;
    if (keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    if (keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (stick.move) {
      ix += clamp(stick.move.dx / STICK_R, -1, 1);
      iy += clamp(stick.move.dy / STICK_R, -1, 1);
    }
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    const acc = 1 - Math.exp(-9 * dt);
    player.vx = lerp(player.vx, ix * PLAYER_SPEED, acc);
    player.vy = lerp(player.vy, iy * PLAYER_SPEED, acc);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    pushOutOfRocks(player);

    if (len > 0.08) {
      player.hull = turnToward(player.hull, Math.atan2(iy, ix), 9 * dt);
    }

    traveled += Math.hypot(player.vx, player.vy) * dt;

    player.dustCd -= dt;
    if (len > 0.2 && player.dustCd <= 0) {
      player.dustCd = 0.07;
      addParticle(
        player.x - player.vx * 0.05,
        player.y - player.vy * 0.05,
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40,
        0.4 + Math.random() * 0.3,
        3 + Math.random() * 4,
        'rgba(150,140,105,0.35)',
        2
      );
    }

    let aimAngle = null;
    if (stick.aim) {
      if (Math.hypot(stick.aim.dx, stick.aim.dy) > 8) {
        aimAngle = Math.atan2(stick.aim.dy, stick.aim.dx);
      }
    } else {
      const m = mouseWorld();
      if (dist(m.x, m.y, player.x, player.y) > 26) {
        aimAngle = Math.atan2(m.y - player.y, m.x - player.x);
      }
    }
    if (aimAngle !== null) {
      player.turret = turnToward(player.turret, aimAngle, 16 * dt);
    }

    player.fireCd -= dt;
    player.invuln = Math.max(0, player.invuln - dt);

    let firing = mouse.down || keys.has('Space') || keys.has('KeyJ');
    if (stick.aim && Math.hypot(stick.aim.dx, stick.aim.dy) > 18) firing = true;

    if (firing && player.fireCd <= 0) {
      player.fireCd = PLAYER_FIRE_CD;
      const tipX = player.x + Math.cos(player.turret) * (player.r + 13);
      const tipY = player.y + Math.sin(player.turret) * (player.r + 13);
      fire(
        tipX,
        tipY,
        player.turret + (Math.random() - 0.5) * 0.05,
        PLAYER_BULLET_SPEED,
        PLAYER_DMG,
        'player',
        3.2
      );
      muzzle(tipX, tipY, player.turret);
      cam.shake = Math.min(cam.shake + 1.4, 6);
      sfx.shoot();
    }
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead || dist(e.x, e.y, player.x, player.y) > 3400) {
        enemies.splice(i, 1);
        continue;
      }

      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const aggro = d < e.aggro;
      let tx = 0;
      let ty = 0;

      if (aggro) {
        const nx = dx / d;
        const ny = dy / d;
        if (e.type === 'ram') {
          tx = nx;
          ty = ny;
        } else {
          const want = e.range * e.keep;
          if (d > want + 70) {
            tx = nx;
            ty = ny;
          } else if (d < want - 140) {
            tx = -nx;
            ty = -ny;
          } else {
            tx = -ny;
            ty = nx;
          }
        }
      } else {
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wanderT = 1.1 + Math.random() * 2.4;
          e.wander += (Math.random() - 0.5) * 2.6;
        }
        tx = Math.cos(e.wander) * 0.6;
        ty = Math.sin(e.wander) * 0.6;
      }

      for (let j = 0; j < enemies.length; j++) {
        if (j === i) continue;
        const o = enemies[j];
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const dd = ox * ox + oy * oy;
        const rr = e.r + o.r + 8;
        if (dd < rr * rr && dd > 0.01) {
          const l = Math.sqrt(dd);
          tx += (ox / l) * 0.75;
          ty += (oy / l) * 0.75;
        }
      }

      const tl = Math.hypot(tx, ty);
      if (tl > 1) {
        tx /= tl;
        ty /= tl;
      }

      const acc = 1 - Math.exp(-6 * dt);
      e.vx = lerp(e.vx, tx * e.speed, acc);
      e.vy = lerp(e.vy, ty * e.speed, acc);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      pushOutOfRocks(e);

      if (Math.hypot(e.vx, e.vy) > 14) {
        e.hull = turnToward(e.hull, Math.atan2(e.vy, e.vx), 5 * dt);
      }
      if (aggro) {
        e.turret = turnToward(e.turret, Math.atan2(dy, dx), 4.5 * dt);
      }

      e.cd -= dt;
      e.ramCd = Math.max(0, e.ramCd - dt);
      e.hurt = Math.max(0, e.hurt - dt);

      if (aggro && d < e.range && e.cd <= 0) {
        const lead = (d / e.bs) * 0.8;
        const px = player.x + player.vx * lead;
        const py = player.y + player.vy * lead;
        const ang = Math.atan2(py - e.y, px - e.x);
        e.turret = ang;
        const bx = e.x + Math.cos(ang) * (e.r + 11);
        const by = e.y + Math.sin(ang) * (e.r + 11);
        for (let k = 0; k < e.burst; k++) {
          const spread = (k - (e.burst - 1) / 2) * 0.11;
          fire(bx, by, ang + spread, e.bs, e.dmg, 'enemy', 3.4);
        }
        muzzle(bx, by, ang);
        e.cd = e.cdMax * (0.85 + Math.random() * 0.3);
        sfx.enemyShoot();
      }

      if (d < e.r + player.r + 4) {
        const push = (e.r + player.r + 4 - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        player.x += nx * push;
        player.y += ny * push;
        e.x -= nx * push;
        e.y -= ny * push;
        if (e.type === 'ram' && e.ramCd <= 0) {
          e.ramCd = 0.85;
          damagePlayer(15);
          spark(e.x + nx * e.r, e.y + ny * e.r);
        }
      }
    }
  }

  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      if (rockAt(b.x, b.y, b.r)) {
        spark(b.x, b.y);
        bullets.splice(i, 1);
        continue;
      }
      if (b.owner === 'player') {
        let hit = null;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          const rr = e.r + b.r;
          if (dist(e.x, e.y, b.x, b.y) < rr) {
            hit = e;
            break;
          }
        }
        if (hit) {
          damageEnemy(hit, b.dmg);
          spark(b.x, b.y);
          sfx.hit();
          bullets.splice(i, 1);
        }
      } else {
        const rr = player.r + b.r;
        if (dist(player.x, player.y, b.x, b.y) < rr) {
          damagePlayer(b.dmg);
          spark(b.x, b.y);
          bullets.splice(i, 1);
        }
      }
    }
  }

  function updatePickups(dt) {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      if (p.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      if (dist(p.x, p.y, player.x, player.y) < player.r + p.r + 6) {
        player.hp = Math.min(player.maxHp, player.hp + 22);
        pickups.splice(i, 1);
        sfx.pickup();
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function updateSpawning(dt) {
    spawnTimer -= dt;
    if (spawnTimer > 0) return;
    spawnTimer = 0.5;
    const cap = enemyCap();
    let guard = 0;
    while (enemies.length < cap && guard++ < 4) {
      if (!trySpawn()) break;
    }
  }

  function updateCamera(dt) {
    const k = 1 - Math.exp(-7 * dt);
    cam.x = lerp(cam.x, player.x, k);
    cam.y = lerp(cam.y, player.y, k);
    cam.shake *= Math.exp(-7 * dt);
    if (cam.shake < 0.05) cam.shake = 0;
  }

  function update(dt) {
    time += dt;
    dangerFlash = Math.max(0, dangerFlash - dt);
    if (state === 'play') {
      const lvl = dangerLevel();
      if (lvl > lastDanger) {
        lastDanger = lvl;
        dangerFlash = 2.4;
        sfx.levelUp();
      }
      updatePlayer(dt);
      updateEnemies(dt);
      updateBullets(dt);
      updatePickups(dt);
      updateSpawning(dt);
    }
    if (state === 'dead') deathTime += dt;
    updateParticles(dt);
    updateCamera(dt);
  }

  function drawTank(t, hullColor, turretColor, muted, showHp) {
    const r = t.r;
    ctx.save();
    ctx.translate(t.x, t.y);

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(3, 5, r * 1.05, r * 0.92, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.rotate(t.hull);
    ctx.fillStyle = '#191b17';
    roundRect(ctx, -r * 1.02, -r * 1.0, r * 2.04, r * 0.44, 3);
    ctx.fill();
    roundRect(ctx, -r * 1.02, r * 0.56, r * 2.04, r * 0.44, 3);
    ctx.fill();

    ctx.fillStyle = hullColor;
    roundRect(ctx, -r * 0.86, -r * 0.64, r * 1.72, r * 1.28, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    roundRect(ctx, -r * 0.7, -r * 0.52, r * 1.4, r * 0.36, 4);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.rotate(t.turret);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, r * 0.06, -r * 0.13, r * 1.42, r * 0.3, 2);
    ctx.fill();
    ctx.fillStyle = turretColor;
    roundRect(ctx, r * 0.06, -r * 0.17, r * 1.42, r * 0.3, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(-r * 0.14, -r * 0.18, r * 0.3, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (muted) {
      ctx.strokeStyle = 'rgba(230,255,210,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, 0, TAU);
      ctx.stroke();
    }

    if (showHp && t.hp < t.maxHp) {
      const w = r * 2.1;
      const x = -w / 2;
      const y = -r - 13;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x, y, w, 4);
      ctx.fillStyle = '#e05a4b';
      ctx.fillRect(x, y, w * clamp(t.hp / t.maxHp, 0, 1), 4);
    }

    ctx.restore();
  }

  function drawPickup(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const pulse = 1 + Math.sin(time * 6 + p.x * 0.01) * 0.07;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(1, 4, p.r * 0.95, p.r * 0.65, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2f6b3a';
    roundRect(ctx, -p.r * pulse, -p.r * pulse, p.r * 2 * pulse, p.r * 2 * pulse, 3);
    ctx.fill();
    ctx.fillStyle = '#9df07a';
    ctx.fillRect(-p.r * 0.62 * pulse, -p.r * 0.16 * pulse, p.r * 1.24 * pulse, p.r * 0.32 * pulse);
    ctx.fillRect(-p.r * 0.16 * pulse, -p.r * 0.62 * pulse, p.r * 0.32 * pulse, p.r * 1.24 * pulse);
    ctx.restore();
  }

  function drawBullet(b) {
    const isPlayer = b.owner === 'player';
    ctx.fillStyle = isPlayer ? 'rgba(255,232,154,0.26)' : 'rgba(255,140,110,0.26)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 2.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffe89a' : '#ff9a7a';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, TAU);
    ctx.fill();
  }

  function drawParticles() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.7), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSticks() {
    if (!stick.move && !stick.aim) return;
    ctx.save();
    const draw = (s, color) => {
      if (!s) return;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.arc(s.ox, s.oy, STICK_R, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(s.ox, s.oy, STICK_R, 0, TAU);
      ctx.stroke();
      const m = Math.min(STICK_R, Math.hypot(s.dx, s.dy)) || 0;
      const a = Math.atan2(s.dy, s.dx);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(s.ox + Math.cos(a) * m, s.oy + Math.sin(a) * m, 20, 0, TAU);
      ctx.fill();
    };
    draw(stick.move, 'rgba(160,220,140,0.55)');
    draw(stick.aim, 'rgba(255,200,140,0.55)');
    ctx.restore();
  }

  function drawRadar() {
    const R = Math.min(58, view.w * 0.13);
    const cx = view.w - R - 26;
    const cy = R + 26;
    const range = 1900;
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,6,0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,240,210,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.5, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.stroke();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dx = ((e.x - player.x) / range) * R;
      const dy = ((e.y - player.y) / range) * R;
      if (Math.hypot(dx, dy) > R - 3) continue;
      ctx.fillStyle =
        e.type === 'sniper'
          ? '#a98ce0'
          : e.type === 'ram'
            ? '#7fd07f'
            : e.type === 'heavy'
              ? '#e0c060'
              : '#e0785a';
      ctx.fillRect(cx + dx - 1.7, cy + dy - 1.7, 3.4, 3.4);
    }
    ctx.fillStyle = '#d8f0c0';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const bw = Math.min(250, view.w * 0.42);
    const bh = 15;
    const bx = 20;
    const by = 24;

    ctx.fillStyle = 'rgba(6,10,6,0.55)';
    roundRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 5);
    ctx.fill();

    const ratio = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = ratio > 0.55 ? '#7ed957' : ratio > 0.28 ? '#e8c547' : '#e05a4b';
    roundRect(ctx, bx, by, bw * ratio, bh, 3);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      const x = bx + (bw / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, by);
      ctx.lineTo(x, by + bh);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(235,245,225,0.9)';
    ctx.fillText('VIE ' + Math.ceil(player.hp), bx + bw + 10, by + 1);

    ctx.fillStyle = 'rgba(235,245,225,0.88)';
    ctx.fillText('SCORE ' + String(score).padStart(5, '0'), bx, by + 26);
    ctx.fillStyle = 'rgba(235,245,225,0.6)';
    ctx.fillText(
      'DANGER ' + dangerLevel() + '   DIST ' + formatDist(traveled) + '   CIBLES ' + kills,
      bx,
      by + 46
    );

    drawRadar();

    if (sfx.isMuted()) {
      ctx.fillStyle = 'rgba(235,245,225,0.4)';
      ctx.textAlign = 'right';
      ctx.fillText('SON COUPÉ (M)', view.w - 20, view.h - 30);
    }
    ctx.restore();
  }

  function centeredLines(lines, startY, size, gap, color, weight) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.font = (weight || 400) + ' ' + size + 'px ui-monospace, Menlo, monospace';
    let y = startY;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], view.w / 2, y);
      y += gap;
    }
    ctx.restore();
  }

  function dimScreen(alpha) {
    ctx.fillStyle = 'rgba(4,7,4,' + alpha + ')';
    ctx.fillRect(0, 0, view.w, view.h);
  }

  function drawDangerFlash() {
    if (dangerFlash <= 0) return;
    const alpha = Math.min(1, dangerFlash / 0.55);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffb35c';
    ctx.font = '700 ' + Math.min(34, view.w * 0.06) + 'px ui-monospace, Menlo, monospace';
    ctx.fillText('DANGER ' + dangerLevel(), view.w / 2, view.h * 0.24);
    ctx.restore();
  }

  function drawOverlays() {
    if (state === 'title') {
      dimScreen(0.68);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#eaf5df';
      ctx.font = '700 ' + Math.min(72, view.w * 0.13) + 'px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('TANK ∞', view.w / 2, view.h * 0.34);
      ctx.restore();
      centeredLines(
        ['monde infini, généré chunk par chunk'],
        view.h * 0.38,
        15,
        22,
        'rgba(210,230,195,0.7)'
      );
      centeredLines(
        [
          'ZQSD / WASD / flèches — piloter',
          'souris — viser  ·  clic ou ESPACE — tirer',
          'P — pause  ·  M — son  ·  R — recommencer',
          '',
          'le danger augmente avec la distance parcourue',
          bestScore > 0 ? 'meilleur score ' + bestScore : ''
        ],
        view.h * 0.48,
        15,
        26,
        'rgba(230,240,220,0.9)'
      );
      const pulse = 0.55 + Math.sin(time * 3) * 0.4;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(160,230,130,' + pulse + ')';
      ctx.font = '700 18px ui-monospace, Menlo, monospace';
      ctx.fillText('CLIC OU ESPACE POUR DÉMARRER', view.w / 2, view.h * 0.78);
      ctx.restore();
    } else if (state === 'paused') {
      dimScreen(0.55);
      centeredLines(['PAUSE'], view.h * 0.45, 34, 40, '#eaf5df', 700);
      centeredLines(['P pour reprendre'], view.h * 0.52, 15, 20, 'rgba(220,235,210,0.75)');
    } else if (state === 'dead') {
      dimScreen(Math.min(0.72, deathTime * 0.9));
      centeredLines(['DÉTRUIT'], view.h * 0.4, Math.min(54, view.w * 0.1), 62, '#ff8a72', 700);
      centeredLines(
        ['score ' + score + '  ·  ' + kills + ' ennemis détruits'],
        view.h * 0.47,
        17,
        26,
        'rgba(235,245,225,0.9)'
      );
      centeredLines(
        [
          'distance ' + formatDist(traveled) + '  ·  danger ' + dangerLevel(),
          'meilleur score ' + bestScore
        ],
        view.h * 0.52,
        15,
        24,
        'rgba(235,245,225,0.65)'
      );
      if (deathTime > 0.7) {
        const pulse = 0.5 + Math.sin(time * 3) * 0.4;
        centeredLines(
          ['CLIC OU R POUR REJOUER'],
          view.h * 0.62,
          17,
          24,
          'rgba(160,230,130,' + pulse + ')',
          700
        );
      }
    }
  }

  function render() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#080a07';
    ctx.fillRect(0, 0, view.w, view.h);

    const sx = (Math.random() * 2 - 1) * cam.shake;
    const sy = (Math.random() * 2 - 1) * cam.shake;

    ctx.save();
    ctx.translate(view.w / 2 - cam.x + sx, view.h / 2 - cam.y + sy);

    const left = cam.x - view.w / 2 - 8;
    const right = cam.x + view.w / 2 + 8;
    const top = cam.y - view.h / 2 - 8;
    const bottom = cam.y + view.h / 2 + 8;
    const c0x = Math.floor(left / CHUNK);
    const c1x = Math.floor(right / CHUNK);
    const c0y = Math.floor(top / CHUNK);
    const c1y = Math.floor(bottom / CHUNK);
    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        ctx.drawImage(chunkCanvas(getChunk(cx, cy)), cx * CHUNK, cy * CHUNK);
      }
    }

    for (let i = 0; i < pickups.length; i++) drawPickup(pickups[i]);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const t = ENEMY_TYPES[e.type];
      drawTank(e, t.hull, t.turret, false, true);
      if (e.hurt > 0) {
        ctx.globalAlpha = e.hurt * 4;
        ctx.fillStyle = '#fff6e0';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 0.95, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    if (state !== 'dead') {
      if (player.invuln > 0 && player.invuln < 0.3 && Math.floor(time * 20) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }
      drawTank(player, '#6f8f55', '#9dbb7a', true, false);
      ctx.globalAlpha = 1;
    }

    for (let i = 0; i < bullets.length; i++) drawBullet(bullets[i]);
    drawParticles();

    ctx.restore();

    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, view.w, view.h);
    }

    drawSticks();
    if (state !== 'title') drawHud();
    drawDangerFlash();
    drawOverlays();
  }

  const sfx = (function () {
    let ac = null;
    let noiseBuf = null;
    let isMuted = false;

    function ensure() {
      if (ac) return ac;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ac = new AC();
      } catch (err) {
        ac = null;
      }
      return ac;
    }

    function noise(a) {
      if (noiseBuf) return noiseBuf;
      const len = Math.floor(a.sampleRate * 0.5);
      noiseBuf = a.createBuffer(1, len, a.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return noiseBuf;
    }

    function burst(freq, dur, vol, type) {
      const a = ensure();
      if (!a || isMuted) return;
      const src = a.createBufferSource();
      src.buffer = noise(a);
      const filt = a.createBiquadFilter();
      filt.type = type || 'lowpass';
      filt.frequency.value = freq;
      const g = a.createGain();
      const t = a.currentTime;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(a.destination);
      src.start(t);
      src.stop(t + dur);
    }

    function tone(freq, freq2, dur, vol, type) {
      const a = ensure();
      if (!a || isMuted) return;
      const o = a.createOscillator();
      o.type = type || 'square';
      const g = a.createGain();
      const t = a.currentTime;
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(a.destination);
      o.start(t);
      o.stop(t + dur);
    }

    return {
      resume: function () {
        const a = ensure();
        if (a && a.state === 'suspended') a.resume();
      },
      shoot: () => tone(430, 140, 0.07, 0.045, 'square'),
      enemyShoot: () => tone(250, 110, 0.09, 0.03, 'sawtooth'),
      hit: () => burst(2200, 0.05, 0.045, 'highpass'),
      boom: () => {
        burst(700, 0.32, 0.1);
        tone(120, 42, 0.28, 0.05, 'triangle');
      },
      pickup: () => tone(660, 1050, 0.13, 0.05, 'sine'),
      levelUp: () => {
        tone(330, 660, 0.16, 0.045, 'sine');
        tone(500, 1000, 0.2, 0.028, 'triangle');
      },
      isMuted: () => isMuted,
      toggle: function () {
        isMuted = !isMuted;
        return isMuted;
      }
    };
  })();

  function start() {
    enemies.length = 0;
    bullets.length = 0;
    particles.length = 0;
    pickups.length = 0;
    chunkCache.clear();
    player.x = 0;
    player.y = 0;
    player.vx = 0;
    player.vy = 0;
    player.hull = -Math.PI / 2;
    player.turret = -Math.PI / 2;
    player.hp = player.maxHp;
    player.fireCd = 0;
    player.invuln = 0.6;
    player.dustCd = 0;
    traveled = 0;
    score = 0;
    kills = 0;
    spawnTimer = 0.6;
    deathTime = 0;
    dangerFlash = 0;
    lastDanger = 1;
    cam.x = 0;
    cam.y = 0;
    cam.shake = 0;
    stick.move = null;
    stick.aim = null;
    state = 'play';
    sfx.resume();
    for (let i = 0; i < 3; i++) trySpawn();
  }

  function canvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  window.addEventListener('resize', resize);
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
    stick.move = null;
    stick.aim = null;
  });

  window.addEventListener('keydown', (e) => {
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (state === 'title') {
        start();
        return;
      }
      if (state === 'dead' && deathTime > 0.7) {
        start();
        return;
      }
    }
    if (e.code === 'KeyP') {
      if (state === 'play') state = 'paused';
      else if (state === 'paused') state = 'play';
    }
    if (e.code === 'KeyR') {
      if (state === 'dead' && deathTime > 0.7) start();
      else if (state === 'paused') start();
    }
    if (e.code === 'KeyM') sfx.toggle();
  });

  window.addEventListener('keyup', (e) => keys.delete(e.code));

  canvas.addEventListener('pointerdown', (e) => {
    sfx.resume();
    const p = canvasPos(e);
    mouse.x = p.x;
    mouse.y = p.y;
    if (state === 'title') {
      start();
      return;
    }
    if (state === 'dead') {
      if (deathTime > 0.7) start();
      return;
    }
    if (state === 'paused') {
      state = 'play';
      return;
    }
    if (e.pointerType === 'touch') {
      if (p.x < view.w * 0.5 && !stick.move) {
        stick.move = { id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0 };
      } else if (p.x >= view.w * 0.5 && !stick.aim) {
        stick.aim = { id: e.pointerId, ox: p.x, oy: p.y, dx: 1, dy: 0 };
      }
    } else {
      mouse.down = true;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = canvasPos(e);
    if (e.pointerType === 'touch') {
      if (stick.move && stick.move.id === e.pointerId) {
        stick.move.dx = p.x - stick.move.ox;
        stick.move.dy = p.y - stick.move.oy;
      } else if (stick.aim && stick.aim.id === e.pointerId) {
        stick.aim.dx = p.x - stick.aim.ox;
        stick.aim.dy = p.y - stick.aim.oy;
      }
    } else {
      mouse.x = p.x;
      mouse.y = p.y;
    }
  });

  function releasePointer(e) {
    if (stick.move && stick.move.id === e.pointerId) stick.move = null;
    if (stick.aim && stick.aim.id === e.pointerId) stick.aim = null;
    if (e.pointerType !== 'touch') mouse.down = false;
  }

  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  resize();
  loadBest();
  mouse.x = view.w * 0.5;
  mouse.y = view.h * 0.32;

  const now = () =>
    typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

  let lastFrame = 0;
  function frame(ts) {
    const nowTs = typeof ts === 'number' ? ts : now();
    if (!lastFrame) lastFrame = nowTs;
    const dt = Math.min(0.05, Math.max(0, (nowTs - lastFrame) / 1000));
    lastFrame = nowTs;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  window.TankGame = {
    start: start,
    update: update,
    render: render,
    get state() {
      return state;
    },
    set state(v) {
      state = v;
    },
    api: {
      player: player,
      enemies: enemies,
      bullets: bullets,
      particles: particles,
      pickups: pickups,
      cam: cam,
      keys: keys,
      mouse: mouse,
      chunkCache: chunkCache,
      view: view,
      dangerLevel: dangerLevel,
      enemyCap: enemyCap,
      rockAt: rockAt,
      get score() {
        return score;
      },
      get kills() {
        return kills;
      },
      get traveled() {
        return traveled;
      }
    }
  };

  requestAnimationFrame(frame);
})();
