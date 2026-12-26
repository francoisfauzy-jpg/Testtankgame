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
  const WATER_LEVEL = 0.70;
  const SAFE_DRY_RADIUS = 620;
  const chunkCache = new Map();

  function wetAt(x, y) {
    const n1 = noise2(x * 0.00092, y * 0.00092, 303);
    const n2 = noise2(x * 0.0034, y * 0.0034, 311);
    return n1 * 0.74 + n2 * 0.26;
  }

  function isWater(x, y) {
    if (Math.hypot(x, y) < SAFE_DRY_RADIUS) return false;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return wetAt(tx * TILE + TILE / 2, ty * TILE + TILE / 2) > WATER_LEVEL;
  }

  function canStandAt(x, y, vehicle, r) {
    if (vehicle === 'plane' || vehicle === 'boat') return true;
    const rr = r || 14;
    if (isWater(x, y)) return false;
    return !(isWater(x + rr, y) || isWater(x - rr, y) || isWater(x, y + rr) || isWater(x, y - rr));
  }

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
      if (isWater(x, y)) continue;
      rocks.push({ x, y, r, tone: rng() });
    }
    const pads = [];
    const padRoll = rng();
    if (padRoll < 0.26 && Math.hypot(baseX + CHUNK * 0.5, baseY + CHUNK * 0.5) > 900) {
      const typeRoll = rng();
      const wanted = typeRoll < 0.58 ? 'jeep' : typeRoll < 0.86 ? 'boat' : 'plane';
      for (let attempt = 0; attempt < 28 && pads.length === 0; attempt++) {
        const x = baseX + 40 + rng() * (CHUNK - 80);
        const y = baseY + 40 + rng() * (CHUNK - 80);
        const water = isWater(x, y);
        if (water) continue;
        if (wanted === 'boat') {
          const quay =
            isWater(x + 92, y) || isWater(x - 92, y) || isWater(x, y + 92) || isWater(x, y - 92);
          if (!quay) continue;
        }
        let clear = true;
        for (let i = 0; i < rocks.length; i++) {
          const k = rocks[i];
          if (Math.hypot(k.x - x, k.y - y) < k.r + 46) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        pads.push({ x: x, y: y, type: wanted, ready: 0 });
      }
    }
    return { cx, cy, rocks, pads, canvas: null };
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

  function rockPath(g, verts, scale, ox, oy) {
    g.beginPath();
    for (let i = 0; i < verts.length; i++) {
      const vx2 = verts[i][0] * scale + ox;
      const vy2 = verts[i][1] * scale + oy;
      if (i === 0) g.moveTo(vx2, vy2);
      else g.lineTo(vx2, vy2);
    }
    g.closePath();
  }

  function drawRock(g, x, y, k) {
    const rng = rngFor(Math.round(k.x), Math.round(k.y), 7);
    const verts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const rr = k.r * (0.8 + rng() * 0.32);
      verts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.34)';
    g.beginPath();
    g.ellipse(4, 6, k.r * 1.05, k.r * 0.82, 0, 0, TAU);
    g.fill();
    rockPath(g, verts, 1, 0, 0);
    g.fillStyle = k.tone > 0.5 ? '#4b4b41' : '#3c3c35';
    g.fill();
    rockPath(g, verts, 0.74, -k.r * 0.12, -k.r * 0.16);
    g.fillStyle = k.tone > 0.5 ? '#5f5f4d' : '#4e4e42';
    g.fill();
    rockPath(g, verts, 0.42, -k.r * 0.3, -k.r * 0.34);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.32)';
    g.lineWidth = 1.2;
    rockPath(g, verts, 1, 0, 0);
    g.stroke();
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
        if (isWater(wx, wy)) {
          const depth = clamp((wetAt(wx, wy) - WATER_LEVEL) / (1 - WATER_LEVEL), 0, 1);
          g.fillStyle = depth > 0.6 ? '#08202d' : depth > 0.32 ? '#0e3345' : '#16465c';
          g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
          const shade = rand(baseX + tx * 3, baseY + ty * 5, 61);
          g.fillStyle = shade > 0.5 ? 'rgba(120,200,230,0.06)' : 'rgba(0,0,0,0.10)';
          g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
          continue;
        }
        const shore =
          isWater(wx + TILE, wy) ||
          isWater(wx - TILE, wy) ||
          isWater(wx, wy + TILE) ||
          isWater(wx, wy - TILE);
        const pal = PALETTES[biomeIndex(wx, wy)];
        const h = clamp(Math.floor(heightAt(wx, wy) * 4), 0, 3);
        if (shore) {
          g.fillStyle = rand(baseX + tx, baseY + ty, 71) > 0.5 ? '#a89a68' : '#9c8e5f';
          g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
        } else {
          g.fillStyle = pal.tile[h];
          g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
          const jitter = rand(baseX + tx * 7, baseY + ty * 13, 5);
          g.fillStyle = jitter > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
          g.fillRect(tx * TILE, ty * TILE, TILE + 1, TILE + 1);
        }
      }
    }

    const blobs = rngFor(ch.cx, ch.cy, 41);
    for (let i = 0; i < 8; i++) {
      const x = blobs() * CHUNK;
      const y = blobs() * CHUNK;
      const r = 55 + blobs() * 135;
      g.fillStyle = blobs() > 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.045)';
      g.beginPath();
      g.ellipse(x, y, r, r * 0.65, blobs() * TAU, 0, TAU);
      g.fill();
    }

    const deco = rngFor(ch.cx, ch.cy, 17);
    for (let i = 0; i < 64; i++) {
      const x = deco() * CHUNK;
      const y = deco() * CHUNK;
      const kind = deco();
      const worldX = baseX + x;
      const worldY = baseY + y;
      if (isWater(worldX, worldY)) {
        if (deco() > 0.55) {
          g.strokeStyle = 'rgba(190,230,245,0.12)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.arc(x, y, 3 + deco() * 7, 0.35, 2.6);
          g.stroke();
        }
        continue;
      }
      if (kind < 0.42) {
        g.strokeStyle = 'rgba(0,0,0,0.18)';
        g.lineWidth = 1.4;
        const lean = (deco() - 0.5) * 0.9;
        for (let b = 0; b < 3; b++) {
          const len = 3 + deco() * 5;
          const bx2 = x + (b - 1) * 1.7;
          g.beginPath();
          g.moveTo(bx2, y);
          g.lineTo(bx2 + Math.sin(lean + (b - 1) * 0.25) * len, y - Math.cos(lean) * len);
          g.stroke();
        }
      } else if (kind < 0.72) {
        const pr = 1.8 + deco() * 3.2;
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.beginPath();
        g.ellipse(x, y, pr, pr * 0.75, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.09)';
        g.beginPath();
        g.ellipse(x - pr * 0.3, y - pr * 0.35, pr * 0.55, pr * 0.4, 0, 0, TAU);
        g.fill();
      } else {
        g.strokeStyle = 'rgba(0,0,0,0.14)';
        g.lineWidth = 1;
        g.beginPath();
        let cx2 = x;
        let cy2 = y;
        let ang = deco() * TAU;
        g.moveTo(cx2, cy2);
        for (let seg = 0; seg < 4; seg++) {
          ang += (deco() - 0.5) * 1.3;
          cx2 += Math.cos(ang) * (4 + deco() * 6);
          cy2 += Math.sin(ang) * (4 + deco() * 6);
          g.lineTo(cx2, cy2);
        }
        g.stroke();
      }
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

    gradeGradient = ctx.createLinearGradient(0, 0, 0, view.h);
    gradeGradient.addColorStop(0, 'rgba(255,222,170,0.05)');
    gradeGradient.addColorStop(0.45, 'rgba(0,0,0,0)');
    gradeGradient.addColorStop(1, 'rgba(10,26,42,0.12)');

    hitGradient = ctx.createRadialGradient(
      view.w / 2,
      view.h / 2,
      inner * 0.6,
      view.w / 2,
      view.h / 2,
      outer
    );
    hitGradient.addColorStop(0, 'rgba(200,40,30,0)');
    hitGradient.addColorStop(1, 'rgba(200,40,30,0.55)');

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const WEAPONS = {
    canon: {
      label: 'CANON',
      color: '#9dbb7a',
      cd: 0.155,
      dmg: 15,
      speed: 830,
      count: 1,
      spread: 0,
      jitter: 0.05,
      r: 3.2,
      life: 1.6,
      ammo: Infinity,
      pierce: 0,
      explode: 0
    },
    mg: {
      label: 'MITRAILLEUSE',
      color: '#ffd166',
      cd: 0.07,
      dmg: 7,
      speed: 950,
      count: 1,
      spread: 0,
      jitter: 0.11,
      r: 2.6,
      life: 1.15,
      ammo: 80,
      pierce: 0,
      explode: 0
    },
    shotgun: {
      label: 'FUSIL',
      color: '#ff9f5a',
      cd: 0.6,
      dmg: 9,
      speed: 780,
      count: 6,
      spread: 0.11,
      jitter: 0.03,
      r: 3,
      life: 0.48,
      ammo: 20,
      pierce: 0,
      explode: 0
    },
    rocket: {
      label: 'ROQUETTE',
      color: '#ff6b6b',
      cd: 0.62,
      dmg: 28,
      speed: 520,
      count: 1,
      spread: 0,
      jitter: 0.02,
      r: 5,
      life: 2,
      ammo: 14,
      pierce: 0,
      explode: 54
    },
    rail: {
      label: 'RAIL',
      color: '#9ad0ff',
      cd: 0.95,
      dmg: 52,
      speed: 1550,
      count: 1,
      spread: 0,
      jitter: 0,
      r: 2.4,
      life: 1.1,
      ammo: 12,
      pierce: 3,
      explode: 0
    }
  };

  const VEHICLES = {
    tank: { label: 'TANK', speed: 214, r: 17, damage: 1, weapon: null },
    jeep: { label: 'JEEP', speed: 322, r: 15, damage: 1.3, weapon: 'mg' },
    boat: { label: 'BATEAU', speed: 208, r: 18, damage: 1.1, weapon: null, landSpeed: 118 },
    plane: { label: 'AVION', speed: 545, r: 16, damage: 0.55, weapon: 'mg' }
  };

  const DIFFICULTIES = {
    facile: {
      label: 'FACILE',
      hp: 0.72,
      dmg: 0.55,
      cap: -2,
      spawn: 1.35,
      speed: 0.92,
      playerHp: 140
    },
    normal: {
      label: 'NORMAL',
      hp: 1,
      dmg: 1,
      cap: 0,
      spawn: 1,
      speed: 1,
      playerHp: 100
    },
    difficile: {
      label: 'DIFFICILE',
      hp: 1.35,
      dmg: 1.45,
      cap: 4,
      spawn: 0.7,
      speed: 1.08,
      playerHp: 80
    }
  };

  const PLANE_TIME = 9;
  const PLAYER_RADIUS = 17;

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
    dustCd: 0,
    vehicle: 'tank',
    weapon: 'canon',
    ammo: Infinity,
    planeT: 0
  };

  function activeWeapon() {
    const v = VEHICLES[player.vehicle];
    return v.weapon || player.weapon;
  }

  function activeAmmo() {
    return VEHICLES[player.vehicle].weapon ? Infinity : player.ammo;
  }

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
  let supplyTimer = 6;
  let padTarget = null;
  let actionButton = null;
  let hitFlash = 0;
  let gradeGradient = null;
  let hitGradient = null;
  let menuButtons = [];
  let difficulty = 'normal';

  const diff = () => DIFFICULTIES[difficulty];

  function setDifficulty(id) {
    if (!DIFFICULTIES[id]) return false;
    difficulty = id;
    try {
      window.localStorage.setItem('tankInfiniDiff', id);
    } catch (err) {
      return true;
    }
    return true;
  }

  function loadDifficulty() {
    try {
      const stored = window.localStorage.getItem('tankInfiniDiff');
      if (stored && DIFFICULTIES[stored]) difficulty = stored;
    } catch (err) {
      difficulty = 'normal';
    }
  }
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
  const enemyCap = () => clamp(5 + Math.floor(traveled / 900) + diff().cap, 3, 26);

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
      hp: t.hp * hpScale * diff().hp,
      maxHp: t.hp * hpScale * diff().hp,
      range: t.range * (1 + 0.02 * (level - 1)),
      cd: 0.4 + Math.random() * t.cd,
      cdMax: t.cd,
      speed: t.speed * (1 + 0.015 * (level - 1)) * diff().speed,
      bs: t.bs,
      dmg: t.dmg * (1 + 0.055 * (level - 1)) * diff().dmg,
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
      ok = !rockAt(x, y, 30) && !isWater(x, y) && dist(x, y, player.x, player.y) > minD * 0.92;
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
    addParticle(x, y, 0, 0, 0.07, 16, 'rgba(255,242,190,0.7)', 0);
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

  function fire(x, y, angle, speed, dmg, owner, size, opts) {
    if (bullets.length > 260) return;
    const o = opts || {};
    bullets.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg: dmg,
      owner: owner,
      life: o.life || 1.6,
      r: size,
      pierce: o.pierce || 0,
      explode: o.explode || 0,
      hits: null
    });
  }

  function damagePlayer(amount) {
    if (state !== 'play' || player.invuln > 0) return;
    player.hp -= amount * VEHICLES[player.vehicle].damage;
    player.invuln = 0.22;
    hitFlash = Math.min(1, hitFlash + 0.55);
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
    const loot = Math.random();
    if (loot < 0.16) {
      pickups.push({ x: e.x, y: e.y, life: 18, r: 11, kind: 'health' });
    } else if (loot < 0.38) {
      const pool = ['mg', 'shotgun', 'rocket', 'rail'];
      const weapon = pool[(Math.random() * pool.length) | 0];
      pickups.push({ x: e.x, y: e.y, life: 20, r: 12, kind: 'weapon', weapon: weapon });
    }
  }

  function mouseWorld() {
    return {
      x: cam.x + (mouse.x - view.w / 2),
      y: cam.y + (mouse.y - view.h / 2)
    };
  }

  function updatePads() {
    padTarget = null;
    if (player.vehicle === 'plane') return;
    const pcx = Math.floor(player.x / CHUNK);
    const pcy = Math.floor(player.y / CHUNK);
    let best = Infinity;
    for (let cy = pcy - 1; cy <= pcy + 1; cy++) {
      for (let cx = pcx - 1; cx <= pcx + 1; cx++) {
        const pads = getChunk(cx, cy).pads;
        for (let i = 0; i < pads.length; i++) {
          const p = pads[i];
          const d = dist(p.x, p.y, player.x, player.y);
          if (d < 76 && d < best) {
            best = d;
            padTarget = p;
          }
        }
      }
    }
  }

  function takeVehicle(pad) {
    if (!pad || time < pad.ready) return false;
    if (player.vehicle === pad.type) return false;
    player.vehicle = pad.type;
    player.r = VEHICLES[pad.type].r;
    if (pad.type === 'plane') player.planeT = PLANE_TIME;
    pad.ready = time + 45;
    player.vx = 0;
    player.vy = 0;
    player.invuln = Math.max(player.invuln, 0.6);
    cam.shake = Math.min(cam.shake + 4, 10);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      addParticle(
        pad.x,
        pad.y,
        Math.cos(a) * 120,
        Math.sin(a) * 120,
        0.3 + Math.random() * 0.3,
        2 + Math.random() * 3,
        'rgba(180,240,180,0.55)',
        3
      );
    }
    sfx.levelUp();
    return true;
  }

  function leaveVehicle() {
    if (player.vehicle === 'tank') return false;
    player.vehicle = 'tank';
    player.r = PLAYER_RADIUS;
    player.planeT = 0;
    player.invuln = Math.max(player.invuln, 0.8);
    sfx.pickup();
    return true;
  }

  function interact() {
    if (padTarget && padTarget.type !== player.vehicle && time >= padTarget.ready) {
      return takeVehicle(padTarget);
    }
    return leaveVehicle();
  }

  function updatePlayer(dt) {
    if (player.vehicle === 'plane') {
      player.planeT -= dt;
      if (player.planeT <= 0) leaveVehicle();
    }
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
    const veh = VEHICLES[player.vehicle];
    const speed =
      veh.landSpeed && !isWater(player.x, player.y) ? veh.landSpeed : veh.speed;
    const acc = 1 - Math.exp(-9 * dt);
    player.vx = lerp(player.vx, ix * speed, acc);
    player.vy = lerp(player.vy, iy * speed, acc);
    const nx = player.x + player.vx * dt;
    if (canStandAt(nx, player.y, player.vehicle, player.r)) player.x = nx;
    else player.vx = 0;
    const ny = player.y + player.vy * dt;
    if (canStandAt(player.x, ny, player.vehicle, player.r)) player.y = ny;
    else player.vy = 0;
    if (player.vehicle !== 'plane') pushOutOfRocks(player);

    if (len > 0.08) {
      player.hull = turnToward(player.hull, Math.atan2(iy, ix), 9 * dt);
    }

    traveled += Math.hypot(player.vx, player.vy) * dt;

    player.dustCd -= dt;
    if (
      player.vehicle === 'boat' &&
      Math.hypot(player.vx, player.vy) > 40 &&
      player.dustCd <= 0
    ) {
      player.dustCd = 0.06;
      addParticle(
        player.x - player.vx * 0.06,
        player.y - player.vy * 0.06,
        (Math.random() - 0.5) * 50,
        (Math.random() - 0.5) * 50,
        0.45 + Math.random() * 0.35,
        3 + Math.random() * 4,
        'rgba(205,235,245,0.4)',
        2.2
      );
    }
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

    const weapon = WEAPONS[activeWeapon()];
    const ammo = activeAmmo();

    if (firing && player.fireCd <= 0 && ammo > 0) {
      player.fireCd = weapon.cd;
      const tip = player.r + 13;
      const tipX = player.x + Math.cos(player.turret) * tip;
      const tipY = player.y + Math.sin(player.turret) * tip;
      for (let i = 0; i < weapon.count; i++) {
        const off = (i - (weapon.count - 1) / 2) * weapon.spread;
        fire(
          tipX,
          tipY,
          player.turret + off + (Math.random() - 0.5) * weapon.jitter,
          weapon.speed,
          weapon.dmg,
          'player',
          weapon.r,
          { life: weapon.life, pierce: weapon.pierce, explode: weapon.explode }
        );
      }
      muzzle(tipX, tipY, player.turret);
      cam.shake = Math.min(cam.shake + (weapon.explode ? 3.4 : 1.4), 8);
      sfx.shoot();
      if (ammo !== Infinity) {
        player.ammo -= 1;
        if (player.ammo <= 0) {
          player.ammo = Infinity;
          player.weapon = 'canon';
        }
      }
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
      const ex = e.x + e.vx * dt;
      if (canStandAt(ex, e.y, 'tank', e.r)) e.x = ex;
      else e.vx = 0;
      const ey = e.y + e.vy * dt;
      if (canStandAt(e.x, ey, 'tank', e.r)) e.y = ey;
      else e.vy = 0;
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

  function explodeAt(x, y, radius, dmg) {
    explosion(x, y, 26);
    cam.shake = Math.min(cam.shake + 5, 12);
    sfx.boom();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      const d = dist(e.x, e.y, x, y);
      if (d > radius + e.r) continue;
      const falloff = 1 - clamp((d - e.r) / radius, 0, 1) * 0.65;
      damageEnemy(e, dmg * falloff);
    }
  }

  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.explode) {
        b.smoke = (b.smoke || 0) - dt;
        if (b.smoke <= 0) {
          b.smoke = 0.045;
          addParticle(
            b.x,
            b.y,
            (Math.random() - 0.5) * 18,
            (Math.random() - 0.5) * 18,
            0.5 + Math.random() * 0.3,
            3 + Math.random() * 3,
            'rgba(150,150,145,0.4)',
            1.4
          );
        }
      }
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      if (rockAt(b.x, b.y, b.r)) {
        if (b.explode) {
          explodeAt(b.x, b.y, b.explode, b.dmg);
          bullets.splice(i, 1);
          continue;
        }
        spark(b.x, b.y);
        bullets.splice(i, 1);
        continue;
      }
      if (b.owner === 'player') {
        let hit = null;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          if (b.hits && b.hits.indexOf(e) !== -1) continue;
          const rr = e.r + b.r;
          if (dist(e.x, e.y, b.x, b.y) < rr) {
            hit = e;
            break;
          }
        }
        if (hit) {
          if (b.explode) {
            explodeAt(b.x, b.y, b.explode, b.dmg);
            bullets.splice(i, 1);
            continue;
          }
          damageEnemy(hit, b.dmg);
          spark(b.x, b.y);
          sfx.hit();
          if (b.pierce > 0) {
            b.pierce -= 1;
            if (!b.hits) b.hits = [];
            b.hits.push(hit);
          } else {
            bullets.splice(i, 1);
          }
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
        if (p.kind === 'weapon') {
          if (VEHICLES[player.vehicle].weapon) {
            score += 15;
          } else {
            const w = WEAPONS[p.weapon];
            if (player.weapon === p.weapon) {
              player.ammo = Math.min(player.ammo + w.ammo, w.ammo * 2);
            } else {
              player.weapon = p.weapon;
              player.ammo = w.ammo;
            }
            score += 5;
          }
        } else {
          player.hp = Math.min(player.maxHp, player.hp + 22);
        }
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

  function trySupply() {
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * TAU;
      const d = 520 + Math.random() * 620;
      const x = player.x + Math.cos(angle) * d;
      const y = player.y + Math.sin(angle) * d;
      if (rockAt(x, y, 20) || isWater(x, y)) continue;
      if (dist(x, y, player.x, player.y) < 420) continue;
      const weapon = Math.random() < 0.72;
      if (weapon) {
        const pool = ['mg', 'shotgun', 'rocket', 'rail'];
        pickups.push({
          x: x,
          y: y,
          life: 60,
          r: 12,
          kind: 'weapon',
          weapon: pool[(Math.random() * pool.length) | 0]
        });
      } else {
        pickups.push({ x: x, y: y, life: 60, r: 11, kind: 'health' });
      }
      return true;
    }
    return false;
  }

  function updateSpawning(dt) {
    spawnTimer -= dt;
    supplyTimer -= dt;
    if (supplyTimer <= 0) {
      supplyTimer = 9 + Math.random() * 7;
      if (pickups.length < 6) trySupply();
    }
    if (spawnTimer > 0) return;
    spawnTimer = 0.5 * diff().spawn;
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
    hitFlash = Math.max(0, hitFlash - dt * 2.4);
    if (state === 'play') {
      const lvl = dangerLevel();
      if (lvl > lastDanger) {
        lastDanger = lvl;
        dangerFlash = 2.4;
        sfx.levelUp();
      }
      updatePlayer(dt);
      updatePads();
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

    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(4, 6, r * 1.06, r * 0.9, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.rotate(t.hull);
    ctx.fillStyle = '#12140e';
    roundRect(ctx, -r * 1.04, -r * 1.02, r * 2.08, r * 0.46, 4);
    ctx.fill();
    roundRect(ctx, -r * 1.04, r * 0.56, r * 2.08, r * 0.46, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 0; i < 7; i++) {
      const gx = -r * 0.94 + (i * r * 1.88) / 6;
      ctx.fillRect(gx, -r * 0.98, r * 0.09, r * 0.38);
      ctx.fillRect(gx, r * 0.6, r * 0.09, r * 0.38);
    }

    ctx.fillStyle = hullColor;
    roundRect(ctx, -r * 0.86, -r * 0.62, r * 1.72, r * 1.24, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, -r * 0.86, -r * 0.62, r * 1.72, r * 1.24, 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    roundRect(ctx, -r * 0.66, -r * 0.48, r * 1.32, r * 0.3, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(-r * 0.6 + i * r * 0.4, r * 0.44, r * 0.055, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(t.turret);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundRect(ctx, r * 0.02, -r * 0.18, r * 1.48, r * 0.4, 3);
    ctx.fill();
    ctx.fillStyle = turretColor;
    roundRect(ctx, r * 0.02, -r * 0.14, r * 1.44, r * 0.28, 2);
    ctx.fill();
    ctx.fillStyle = '#0f110c';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, TAU);
    ctx.fill();
    ctx.fillStyle = turretColor;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(-r * 0.13, -r * 0.16, r * 0.22, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, TAU);
    ctx.stroke();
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

  function drawJeep(t) {
    const r = t.r;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(3, 5, r * 1.1, r * 0.9, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.rotate(t.hull);
    ctx.fillStyle = '#1b1d19';
    roundRect(ctx, -r * 0.98, -r * 1.02, r * 0.44, r * 0.36, 3);
    ctx.fill();
    roundRect(ctx, r * 0.54, -r * 1.02, r * 0.44, r * 0.36, 3);
    ctx.fill();
    roundRect(ctx, -r * 0.98, r * 0.66, r * 0.44, r * 0.36, 3);
    ctx.fill();
    roundRect(ctx, r * 0.54, r * 0.66, r * 0.44, r * 0.36, 3);
    ctx.fill();
    ctx.fillStyle = '#8d7a3f';
    roundRect(ctx, -r * 0.9, -r * 0.7, r * 1.8, r * 1.4, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, -r * 0.9, -r * 0.7, r * 1.8, r * 1.4, 5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, -r * 0.66, -r * 0.56, r * 1.32, r * 0.36, 4);
    ctx.fill();
    ctx.fillStyle = '#3a3a30';
    roundRect(ctx, -r * 0.2, -r * 0.6, r * 0.34, r * 1.2, 3);
    ctx.fill();
    ctx.fillStyle = '#cbbd85';
    ctx.fillRect(-r * 0.52, -r * 0.64, r * 0.13, r * 1.28);
    ctx.restore();
    ctx.save();
    ctx.rotate(t.turret);
    ctx.fillStyle = '#2b2d26';
    roundRect(ctx, r * 0.08, -r * 0.09, r * 1.2, r * 0.18, 1);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawBoat(t) {
    const r = t.r;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(2,24,34,0.38)';
    ctx.beginPath();
    ctx.ellipse(3, 5, r * 1.2, r * 0.9, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.rotate(t.hull);
    ctx.fillStyle = '#49565f';
    ctx.beginPath();
    ctx.moveTo(r * 1.5, 0);
    ctx.quadraticCurveTo(r * 0.3, -r * 0.95, -r * 1.25, -r * 0.7);
    ctx.lineTo(-r * 1.25, r * 0.7);
    ctx.quadraticCurveTo(r * 0.3, r * 0.95, r * 1.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#5f6f7a';
    ctx.beginPath();
    ctx.moveTo(r * 1.05, 0);
    ctx.quadraticCurveTo(r * 0.2, -r * 0.58, -r * 0.95, -r * 0.44);
    ctx.lineTo(-r * 0.95, r * 0.44);
    ctx.quadraticCurveTo(r * 0.2, r * 0.58, r * 1.05, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(-r * 0.6, -r * 0.12, r * 0.9, r * 0.24);
    ctx.restore();
    ctx.save();
    ctx.rotate(t.turret);
    ctx.fillStyle = '#31363b';
    roundRect(ctx, r * 0.08, -r * 0.1, r * 1.15, r * 0.2, 1);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawPlane(t) {
    const r = t.r;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(t.x + 12, t.y + 18, r * 1.5, r * 0.9, t.hull, 0, TAU);
    ctx.fill();
    ctx.translate(t.x, t.y);
    ctx.save();
    ctx.rotate(t.hull);
    ctx.fillStyle = '#9aa7b4';
    roundRect(ctx, -r * 1.15, -r * 0.3, r * 2.4, r * 0.6, r * 0.28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, -r * 1.15, -r * 0.3, r * 2.4, r * 0.6, r * 0.28);
    ctx.stroke();
    roundRect(ctx, -r * 0.12, -r * 1.62, r * 0.46, r * 3.24, 3);
    ctx.fill();
    roundRect(ctx, -r * 1.28, -r * 0.82, r * 0.4, r * 1.64, 3);
    ctx.fill();
    ctx.fillStyle = '#6e7b87';
    ctx.beginPath();
    ctx.arc(r * 0.35, 0, r * 0.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    const spin = time * 34;
    ctx.beginPath();
    ctx.arc(r * 1.25, 0, r * 0.6, spin, spin + 1.1);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawPlayerVehicle() {
    if (player.vehicle === 'jeep') {
      drawJeep(player);
      return;
    }
    if (player.vehicle === 'boat') {
      drawBoat(player);
      return;
    }
    if (player.vehicle === 'plane') {
      drawPlane(player);
      return;
    }
    drawTank(player, '#6f8f55', '#9dbb7a', true, false);
  }

  function drawPad(pad) {
    const ready = time >= pad.ready;
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.fillStyle = ready ? 'rgba(110,200,140,0.14)' : 'rgba(120,120,120,0.1)';
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = ready ? 'rgba(150,235,170,0.62)' : 'rgba(150,150,150,0.26)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([5, 7]);
    ctx.lineDashOffset = ready ? -time * 14 : 0;
    ctx.strokeStyle = ready ? 'rgba(190,255,200,0.45)' : 'rgba(160,160,150,0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 32.5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    const tint = ready ? '#d8f2c8' : '#8a8a80';
    ctx.fillStyle = tint;
    if (pad.type === 'jeep') {
      roundRect(ctx, -13, -7, 26, 14, 3);
      ctx.fill();
      ctx.fillRect(-16, -11, 6, 6);
      ctx.fillRect(10, -11, 6, 6);
      ctx.fillRect(-16, 5, 6, 6);
      ctx.fillRect(10, 5, 6, 6);
    } else if (pad.type === 'boat') {
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.quadraticCurveTo(2, -11, -13, -8);
      ctx.lineTo(-13, 8);
      ctx.quadraticCurveTo(2, 11, 15, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-11, -5);
      ctx.lineTo(-11, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-2, -15, 4, 30);
      ctx.fillRect(9, -1.5, 9, 3);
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
    const isWeapon = p.kind === 'weapon';
    const size = p.r * pulse;
    const halo = isWeapon ? WEAPONS[p.weapon] : null;
    ctx.fillStyle = halo ? halo.color : '#9df07a';
    ctx.globalAlpha = 0.14 + 0.06 * Math.sin(time * 4 + p.x * 0.02);
    ctx.beginPath();
    ctx.arc(0, 0, size * 2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (isWeapon) {
      const tint = WEAPONS[p.weapon] ? WEAPONS[p.weapon].color : '#ffd166';
      ctx.fillStyle = '#2a2b26';
      roundRect(ctx, -size, -size, size * 2, size * 2, 3);
      ctx.fill();
      ctx.fillStyle = tint;
      ctx.fillRect(-size, -size, size * 2, size * 0.5);
      ctx.fillRect(-size * 0.2, -size * 0.28, size * 1.1, size * 0.34);
      ctx.fillRect(-size * 0.42, size * 0.1, size * 0.3, size * 0.6);
    } else {
      ctx.fillStyle = '#2f6b3a';
      roundRect(ctx, -size, -size, size * 2, size * 2, 3);
      ctx.fill();
      ctx.fillStyle = '#9df07a';
      ctx.fillRect(-size * 0.62, -size * 0.16, size * 1.24, size * 0.32);
      ctx.fillRect(-size * 0.16, -size * 0.62, size * 0.32, size * 1.24);
    }
    ctx.restore();
  }

  function drawBullet(b) {
    const isPlayer = b.owner === 'player';
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const ux = b.vx / sp;
    const uy = b.vy / sp;
    const len = Math.min(20, 6 + b.r * 2.6);
    ctx.lineCap = 'round';
    ctx.strokeStyle = isPlayer ? 'rgba(255,226,130,0.5)' : 'rgba(255,140,105,0.45)';
    ctx.lineWidth = b.r * 1.6;
    ctx.beginPath();
    ctx.moveTo(b.x - ux * len, b.y - uy * len);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = isPlayer ? 'rgba(255,232,154,0.2)' : 'rgba(255,150,120,0.2)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fffdf2';
    ctx.beginPath();
    ctx.arc(b.x, b.y, Math.max(0.9, b.r * 0.62), 0, TAU);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffe89a' : '#ff9a7a';
    ctx.beginPath();
    ctx.arc(b.x, b.y, Math.max(0.5, b.r * 0.42), 0, TAU);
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
    const R = Math.min(60, view.w * 0.13);
    const cx = view.w - R - 26;
    const cy = R + 26;
    const range = 1900;
    ctx.save();
    ctx.fillStyle = 'rgba(6,12,8,0.58)';
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(178,220,168,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4, 0, TAU);
    ctx.stroke();

    const sweep = (time * 1.5) % TAU;
    ctx.fillStyle = 'rgba(140,230,150,0.09)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, sweep - 0.5, sweep);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,245,170,0.35)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(190,225,180,0.16)';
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
      const col =
        e.type === 'sniper'
          ? '#a98ce0'
          : e.type === 'ram'
            ? '#7fd07f'
            : e.type === 'heavy'
              ? '#e0c060'
              : '#e0785a';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 2.1, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = '#e4f7d2';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx + 3, cy + 3);
    ctx.lineTo(cx - 3, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const panelW = Math.min(320, view.w * 0.5);
    ctx.fillStyle = 'rgba(8,14,9,0.52)';
    roundRect(ctx, 12, 12, panelW, 104, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(178,220,168,0.16)';
    ctx.lineWidth = 1;
    roundRect(ctx, 12, 12, panelW, 104, 10);
    ctx.stroke();

    const bw = panelW - 96;
    const bh = 16;
    const bx = 26;
    const by = 36;

    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(215,235,205,0.55)';
    ctx.fillText('VIE', bx, by - 14);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, 5);
    ctx.fill();

    const ratio = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = ratio > 0.55 ? '#7ed957' : ratio > 0.28 ? '#e8c547' : '#e05a4b';
    roundRect(ctx, bx, by, Math.max(0, bw * ratio), bh, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, bx, by, Math.max(0, bw * ratio), bh * 0.42, 3);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      const x = bx + (bw / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, by + 1);
      ctx.lineTo(x, by + bh - 1);
      ctx.stroke();
    }

    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 5;
    ctx.font = '700 15px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#eaf5e0';
    ctx.fillText(String(Math.ceil(player.hp)), bx + bw + 12, by - 1);

    ctx.font = '700 13px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(238,247,228,0.92)';
    ctx.fillText('SCORE ' + String(score).padStart(5, '0'), bx, by + 26);

    ctx.font = '600 11px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(222,238,210,0.6)';
    ctx.fillText(
      'DANGER ' + dangerLevel() + '   ·   ' + formatDist(traveled) + '   ·   ' + kills + ' cibles',
      bx,
      by + 46
    );
    ctx.shadowBlur = 0;

    drawRadar();

    const bottomW = Math.min(300, view.w * 0.46);
    const bottomY = view.h - 86;
    ctx.fillStyle = 'rgba(8,14,9,0.5)';
    roundRect(ctx, 12, bottomY, bottomW, 66, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(178,220,168,0.14)';
    ctx.lineWidth = 1;
    roundRect(ctx, 12, bottomY, bottomW, 66, 10);
    ctx.stroke();

    const weapon = WEAPONS[activeWeapon()];
    const ammo = activeAmmo();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = weapon.color;
    ctx.font = '700 15px ui-monospace, Menlo, monospace';
    ctx.fillText(weapon.label, 26, bottomY + 12);
    if (ammo !== Infinity) {
      ctx.fillStyle = ammo > 8 ? 'rgba(242,250,232,0.92)' : '#ffb3a0';
      ctx.font = '700 15px ui-monospace, Menlo, monospace';
      const label = weapon.label;
      const lw = ctx.measureText(label).width;
      ctx.fillText(String(ammo), 26 + lw + 10, bottomY + 12);
    }
    ctx.fillStyle = 'rgba(222,238,210,0.55)';
    ctx.font = '600 11px ui-monospace, Menlo, monospace';
    ctx.fillText(VEHICLES[player.vehicle].label + '   ·   ' + diff().label, 26, bottomY + 36);
    ctx.shadowBlur = 0;

    if (player.vehicle === 'plane') {
      const w = Math.min(240, view.w * 0.4);
      const x = view.w / 2 - w / 2;
      const y = view.h - 54;
      ctx.fillStyle = 'rgba(6,10,6,0.55)';
      roundRect(ctx, x - 2, y - 2, w + 4, 12, 5);
      ctx.fill();
      ctx.fillStyle = '#9ad0ff';
      roundRect(ctx, x, y, w * clamp(player.planeT / PLANE_TIME, 0, 1), 8, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,235,255,0.8)';
      ctx.font = '600 10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TEMPS DE VOL', view.w / 2, y - 14);
      ctx.textAlign = 'left';
    }

    actionButton = null;
    const canAct =
      (padTarget && padTarget.type !== player.vehicle && time >= padTarget.ready) ||
      player.vehicle !== 'tank';
    if (canAct && state === 'play') {
      const ax = view.w - 92;
      const ay = view.h - 122;
      actionButton = { x: ax, y: ay, r: 36 };
      ctx.fillStyle = 'rgba(16,26,16,0.62)';
      ctx.beginPath();
      ctx.arc(ax, ay, 36, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(186,244,176,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 36, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      ctx.lineDashOffset = -time * 18;
      ctx.strokeStyle = 'rgba(200,255,190,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ax, ay, 31, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      ctx.fillStyle = '#d8f7c8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 17px ui-monospace, Menlo, monospace';
      ctx.fillText('E', ax, ay - 7);
      ctx.font = '600 8px ui-monospace, Menlo, monospace';
      ctx.fillText('ACTION', ax, ay + 13);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }

    let hint = '';
    if (player.vehicle !== 'tank') hint = 'E — REVENIR AU TANK';
    if (padTarget && time >= padTarget.ready && padTarget.type !== player.vehicle) {
      hint = 'E — PRENDRE : ' + VEHICLES[padTarget.type].label;
    }
    if (hint) {
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(226,248,212,0.92)';
      ctx.font = '700 14px ui-monospace, Menlo, monospace';
      ctx.fillText(hint, view.w / 2, view.h - 84);
      ctx.shadowBlur = 0;
      ctx.textAlign = 'left';
    }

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
    menuButtons = [];
    if (state === 'title') {
      dimScreen(0.7);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#eaf5df';
      ctx.font = '700 ' + Math.min(66, view.w * 0.12) + 'px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('TANK ∞', view.w / 2, view.h * 0.3);
      ctx.restore();
      centeredLines(
        ['monde infini, généré chunk par chunk'],
        view.h * 0.335,
        14,
        20,
        'rgba(210,230,195,0.65)'
      );
      centeredLines(
        [
          'ZQSD / WASD / flèches — piloter',
          'souris — viser  ·  clic ou ESPACE — tirer',
          'E — prendre un véhicule / revenir au tank',
          'P — pause  ·  M — son  ·  R — recommencer'
        ],
        view.h * 0.4,
        14,
        23,
        'rgba(230,240,220,0.88)'
      );
      centeredLines(['difficulté (1 / 2 / 3)'], view.h * 0.575, 13, 18, 'rgba(200,220,190,0.6)');
      const ids = ['facile', 'normal', 'difficile'];
      const bw = Math.min(148, view.w * 0.22);
      const bh = 40;
      const gap = 12;
      const totalW = bw * 3 + gap * 2;
      const startX = view.w / 2 - totalW / 2;
      const by = view.h * 0.615;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const x = startX + i * (bw + gap);
        const active = difficulty === id;
        menuButtons.push({ id: id, x: x, y: by, w: bw, h: bh });
        ctx.save();
        ctx.fillStyle = active ? 'rgba(120,205,120,0.26)' : 'rgba(255,255,255,0.05)';
        roundRect(ctx, x, by, bw, bh, 6);
        ctx.fill();
        ctx.strokeStyle = active ? 'rgba(170,240,160,0.9)' : 'rgba(255,255,255,0.18)';
        ctx.lineWidth = active ? 2 : 1;
        roundRect(ctx, x, by, bw, bh, 6);
        ctx.stroke();
        ctx.fillStyle = active ? '#dcf8ce' : 'rgba(225,235,215,0.65)';
        ctx.font = '700 15px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(DIFFICULTIES[id].label, x + bw / 2, by + bh / 2);
        ctx.restore();
      }
      centeredLines(
        [bestScore > 0 ? 'meilleur score ' + bestScore : 'le danger augmente avec la distance'],
        by + bh + 20,
        13,
        18,
        'rgba(210,225,200,0.55)'
      );
      const pulse = 0.55 + Math.sin(time * 3) * 0.4;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(160,230,130,' + pulse + ')';
      ctx.font = '700 17px ui-monospace, Menlo, monospace';
      ctx.fillText('CLIC OU ESPACE POUR DÉMARRER', view.w / 2, view.h * 0.855);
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
          'distance ' + formatDist(traveled) + '  ·  danger ' + dangerLevel() + '  ·  ' + diff().label,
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

    const t0x = Math.floor(left / TILE);
    const t1x = Math.floor(right / TILE);
    const t0y = Math.floor(top / TILE);
    const t1y = Math.floor(bottom / TILE);
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = 'rgba(190,235,250,1)';
    for (let ty = t0y; ty <= t1y; ty++) {
      for (let tx = t0x; tx <= t1x; tx++) {
        if ((tx + ty) % 2 !== 0) continue;
        const wx = tx * TILE + TILE / 2;
        const wy = ty * TILE + TILE / 2;
        if (!isWater(wx, wy)) continue;
        const phase = time * 1.1 + wx * 0.011 + wy * 0.014;
        ctx.globalAlpha = 0.05 + 0.07 * (0.5 + 0.5 * Math.sin(phase));
        ctx.beginPath();
        ctx.arc(wx + Math.sin(phase) * 7, wy, TILE * 0.24, 3.5, 6.0);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const pads = getChunk(cx, cy).pads;
        for (let i = 0; i < pads.length; i++) drawPad(pads[i]);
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
      drawPlayerVehicle();
      ctx.globalAlpha = 1;
    }

    for (let i = 0; i < bullets.length; i++) drawBullet(bullets[i]);
    drawParticles();

    ctx.restore();

    if (gradeGradient) {
      ctx.fillStyle = gradeGradient;
      ctx.fillRect(0, 0, view.w, view.h);
    }
    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, view.w, view.h);
    }
    if (hitFlash > 0 && hitGradient) {
      ctx.globalAlpha = Math.min(1, hitFlash);
      ctx.fillStyle = hitGradient;
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.globalAlpha = 1;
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
    player.maxHp = diff().playerHp;
    player.hp = player.maxHp;
    player.vehicle = 'tank';
    player.r = PLAYER_RADIUS;
    player.weapon = 'canon';
    player.ammo = Infinity;
    player.planeT = 0;
    padTarget = null;
    supplyTimer = 6;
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
    if (e.code === 'KeyE' && state === 'play') interact();
    if (state === 'title') {
      if (e.code === 'Digit1' || e.code === 'Numpad1') setDifficulty('facile');
      if (e.code === 'Digit2' || e.code === 'Numpad2') setDifficulty('normal');
      if (e.code === 'Digit3' || e.code === 'Numpad3') setDifficulty('difficile');
    }
  });

  window.addEventListener('keyup', (e) => keys.delete(e.code));

  canvas.addEventListener('pointerdown', (e) => {
    sfx.resume();
    const p = canvasPos(e);
    mouse.x = p.x;
    mouse.y = p.y;
    if (state === 'title') {
      for (let i = 0; i < menuButtons.length; i++) {
        const b = menuButtons[i];
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
          setDifficulty(b.id);
          return;
        }
      }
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
    if (actionButton && Math.hypot(p.x - actionButton.x, p.y - actionButton.y) < actionButton.r + 6) {
      interact();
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
  loadDifficulty();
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
      isWater: isWater,
      wetAt: wetAt,
      canStandAt: canStandAt,
      getChunk: getChunk,
      WEAPONS: WEAPONS,
      VEHICLES: VEHICLES,
      DIFFICULTIES: DIFFICULTIES,
      PLANE_TIME: PLANE_TIME,
      setDifficulty: setDifficulty,
      activeWeapon: activeWeapon,
      activeAmmo: activeAmmo,
      takeVehicle: takeVehicle,
      leaveVehicle: leaveVehicle,
      interact: interact,
      get difficulty() {
        return difficulty;
      },
      get padTarget() {
        return padTarget;
      },
      get menuButtons() {
        return menuButtons;
      },
      get actionButton() {
        return actionButton;
      },
      get supplies() {
        return supplyTimer;
      },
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
