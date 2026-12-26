import fs from 'node:fs';
import vm from 'node:vm';

const noop = () => {};

export function createGame(config) {
  const cfg = config || {};
  const width = cfg.width || 1280;
  const height = cfg.height || 720;
  const dpr = cfg.dpr || 2;

  const texts = [];
  const drawStats = { fillText: 0, drawImage: 0, invalid: [] };
  const gradient = { addColorStop: noop };

  const makeCtx = () => {
    const ctx = new Proxy(
      {
        measureText: () => ({ width: 8 }),
        createRadialGradient: () => gradient,
        createLinearGradient: () => gradient,
        fillText: (text, x, y) => {
          texts.push(String(text));
          drawStats.fillText++;
          if (!Number.isFinite(x) || !Number.isFinite(y)) {
            drawStats.invalid.push([String(text), x, y]);
          }
        },
        drawImage: () => {
          drawStats.drawImage++;
        }
      },
      {
        get: (target, key) => (key in target ? target[key] : noop),
        set: (target, key, value) => {
          target[key] = value;
          return true;
        }
      }
    );
    return ctx;
  };

  const makeCanvas = () => {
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
      getBoundingClientRect: () => ({ left: 0, top: 0, width: width, height: height })
    };
  };

  const gameCanvas = makeCanvas();
  const winListeners = new Map();
  const store = new Map();

  globalThis.window = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: dpr,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value))
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener: noop
  };
  globalThis.document = {
    getElementById: (id) => (id === 'game' ? gameCanvas : null),
    createElement: () => makeCanvas()
  };

  let pending = null;
  globalThis.requestAnimationFrame = (cb) => {
    pending = cb;
  };

  const source = fs.readFileSync(new URL('../game.js', import.meta.url), 'utf8');
  vm.runInThisContext(source, { filename: 'game.js' });

  const G = globalThis.window.TankGame;
  let ts = 0;

  const frames = (count) => {
    for (let i = 0; i < count; i++) {
      ts += 16.7;
      const cb = pending;
      pending = null;
      if (!cb) throw new Error('aucune frame planifiée');
      cb(ts);
    }
  };

  const key = (code, type) => {
    const handlers = winListeners.get(type || 'keydown') || [];
    for (const fn of handlers) fn({ code, preventDefault: noop });
  };

  const pointer = (type, x, y, pointerType, pointerId) => {
    const ev = {
      clientX: x,
      clientY: y,
      pointerType: pointerType || 'mouse',
      pointerId: pointerId || 1,
      preventDefault: noop
    };
    for (const fn of gameCanvas.listeners.get(type) || []) fn(ev);
  };

  return { G, api: G.api, frames, key, pointer, texts, drawStats, store, winListeners, gameCanvas };
}

export function makeChecker() {
  const failures = [];
  const check = (name, condition, extra) => {
    if (!condition) failures.push(name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra)));
  };
  return { failures, check };
}
