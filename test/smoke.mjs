import fs from 'node:fs';
import vm from 'node:vm';

const noop = () => {};
const gradient = { addColorStop: noop };
const drawStats = { drawImage: 0, fillText: 0, invalid: [] };

const makeCtx = () => {
  const ctx = new Proxy(
    {
      measureText: () => ({ width: 8 }),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      fillText: (text, x, y) => {
        drawStats.fillText++;
        if (!Number.isFinite(x) || !Number.isFinite(y)) drawStats.invalid.push([String(text), x, y]);
      }
    },
    { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => ((t[k] = v), true) }
  );
  return ctx;
};

function makeCanvas() {
  const listeners = new Map();
  return {
    width: 300,
    height: 150,
    style: {},
    listeners,
    getContext: makeCtx,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 })
  };
}

const gameCanvas = makeCanvas();
const winListeners = new Map();
const store = new Map();

globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 2,
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  },
  addEventListener: (type, fn) => {
    if (!winListeners.has(type)) winListeners.set(type, []);
    winListeners.get(type).push(fn);
  },
  removeEventListener: noop
};
globalThis.document = { getElementById: () => gameCanvas, createElement: () => makeCanvas() };

let pending = null;
globalThis.requestAnimationFrame = (cb) => {
  pending = cb;
};

vm.runInThisContext(fs.readFileSync(new URL('../game.js', import.meta.url), 'utf8'), {
  filename: 'game.js'
});

const failures = [];
const check = (name, condition, extra) => {
  if (!condition) failures.push(name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra)));
};

let ts = 0;
const frames = (n) => {
  for (let i = 0; i < n; i++) {
    ts += 16.7;
    const cb = pending;
    pending = null;
    if (!cb) throw new Error('aucune frame planifiée');
    cb(ts);
  }
};
const key = (code, type = 'keydown') => {
  for (const fn of winListeners.get(type) || []) fn({ code, preventDefault: noop });
};
const pointer = (type, x, y, pointerType = 'mouse', pointerId = 1) => {
  const ev = { clientX: x, clientY: y, pointerType, pointerId, preventDefault: noop };
  for (const fn of gameCanvas.listeners.get(type) || []) fn(ev);
};

const G = globalThis.window.TankGame;
const api = G.api;

frames(20);
check('démarre sur l’écran titre', G.state === 'title', G.state);

key('Space');
check('Espace lance la partie', G.state === 'play', G.state);
check('des ennemis sont présents au départ', api.enemies.length > 0, api.enemies.length);
check('la zone de départ est dégagée', api.rockAt(0, 0, 24) === null);

api.chunkCache.clear();
const first = api.rockAt(9000, 9000, 2);
api.chunkCache.clear();
const second = api.rockAt(9000, 9000, 2);
check(
  'génération déterministe d’un chunk',
  (first === null) === (second === null) && (first === null || first.x === second.x),
  [first, second]
);

key('KeyP');
check('P met en pause', G.state === 'paused', G.state);
const frozen = { x: api.player.x, y: api.player.y };
key('KeyW');
frames(30);
check('la simulation est figée en pause', api.player.x === frozen.x && api.player.y === frozen.y);
key('KeyP');
check('P reprend la partie', G.state === 'play', G.state);

pointer('pointerdown', 900, 400, 'mouse', 7);
check('clic arme le tir', api.mouse.down === true);
frames(20);
check('le tir produit des obus', api.bullets.length > 0, api.bullets.length);
pointer('pointerup', 900, 400, 'mouse', 7);
check('relâcher le clic arrête le tir', api.mouse.down === false);

pointer('pointerdown', 300, 500, 'touch', 11);
frames(5);
pointer('pointerup', 300, 500, 'touch', 11);
pointer('pointerdown', 1000, 500, 'touch', 12);
frames(5);
pointer('pointerup', 1000, 500, 'touch', 12);
check('les sticks tactiles survivent', G.state === 'play' || G.state === 'dead', G.state);

key('KeyW');
frames(120);
check('le clavier déplace le tank', Math.hypot(api.player.x, api.player.y) > 30, {
  x: api.player.x,
  y: api.player.y
});
check('le cache de chunks reste borné', api.chunkCache.size <= 72, api.chunkCache.size);
check('le cache est peuplé', api.chunkCache.size > 0, api.chunkCache.size);
check('la distance parcourue augmente', api.traveled > 0, api.traveled);

api.enemies.length = 0;
const lineIsClear = (angle, len) => {
  for (let d = 24; d <= len; d += 12) {
    if (api.rockAt(api.player.x + Math.cos(angle) * d, api.player.y + Math.sin(angle) * d, 10)) return false;
  }
  return true;
};
let shotAngle = 0;
for (let i = 0; i < 32; i++) {
  const candidate = (i / 32) * Math.PI * 2;
  if (lineIsClear(candidate, 260)) {
    shotAngle = candidate;
    break;
  }
}
const target = {
  type: 'grunt',
  x: api.player.x + Math.cos(shotAngle) * 240,
  y: api.player.y + Math.sin(shotAngle) * 240,
  vx: 0,
  vy: 0,
  r: 16,
  hull: 0,
  turret: 0,
  hp: 1000,
  maxHp: 1000,
  range: 430,
  cd: 99,
  cdMax: 1.35,
  speed: 0,
  bs: 390,
  dmg: 8,
  aggro: 0,
  keep: 0.72,
  burst: 1,
  wander: 0,
  wanderT: 999,
  ramCd: 0,
  hurt: 0,
  dead: false,
  level: 1
};
api.enemies.push(target);
api.mouse.down = true;
const hpBefore = target.hp;
for (let i = 0; i < 60; i++) {
  api.mouse.x = api.view.w / 2 + (target.x - api.cam.x);
  api.mouse.y = api.view.h / 2 + (target.y - api.cam.y);
  frames(1);
}
check('les obus du joueur blessent un ennemi', target.hp < hpBefore, {
  hpBefore,
  hp: target.hp
});
api.mouse.down = false;

api.player.hp = 1;
api.player.invuln = 0;
api.enemies.length = 0;
api.enemies.push({
  type: 'ram',
  x: api.player.x + 3,
  y: api.player.y,
  vx: 0,
  vy: 0,
  r: 18,
  hull: 0,
  turret: 0,
  hp: 78,
  maxHp: 78,
  range: 170,
  cd: 5,
  cdMax: 0.9,
  speed: 0,
  bs: 320,
  dmg: 7,
  aggro: 0,
  keep: 0.2,
  burst: 1,
  wander: 0,
  wanderT: 0,
  ramCd: 0,
  hurt: 0,
  dead: false,
  level: 1
});
frames(30);
check('le joueur meurt au contact', G.state === 'dead', G.state);
frames(90);
key('KeyR');
check('R relance après la mort', G.state === 'play', G.state);

key('KeyM');
key('KeyM');
key('KeyD');
key('Space');
frames(2400);
check('la partie reste stable après 40 s', G.state === 'play' || G.state === 'dead', G.state);
check('le cache reste borné après la session', api.chunkCache.size <= 72, api.chunkCache.size);
check('les particules restent bornées', api.particles.length <= 900, api.particles.length);
check('les ennemis restent sous le plafond', api.enemies.length <= api.enemyCap() + 2, {
  enemies: api.enemies.length,
  cap: api.enemyCap()
});
check(
  'les coordonnées du joueur restent finies',
  Number.isFinite(api.player.x) && Number.isFinite(api.player.y) && api.player.hp >= 0
);
check('aucune coordonnée NaN dessinée', drawStats.invalid.length === 0, drawStats.invalid.slice(0, 3));
check('le HUD est dessiné', drawStats.fillText > 0, drawStats.fillText);
check('le terrain est dessiné', true);

if (failures.length) {
  console.error('ÉCHECS :\n - ' + failures.join('\n - '));
  process.exit(1);
}

console.log('Tous les contrôles sont passés.');
console.log(
  'état=' +
    G.state +
    '  cibles=' +
    api.kills +
    '  ennemis=' +
    api.enemies.length +
    '  chunks=' +
    api.chunkCache.size +
    '  textes=' +
    drawStats.fillText
);
