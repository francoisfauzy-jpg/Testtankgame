import { createGame, makeChecker } from './harness.mjs';

const { G, api, frames, key, pointer, texts, drawStats } = createGame();
const { failures, check } = makeChecker();

function clearEnemies() {
  api.enemies.length = 0;
}

function fakePad(type, x, y) {
  return { x: x === undefined ? api.player.x : x, y: y === undefined ? api.player.y : y, type: type, ready: 0 };
}

function clearLine(angle, len) {
  for (let d = 26; d <= len; d += 12) {
    const x = api.player.x + Math.cos(angle) * d;
    const y = api.player.y + Math.sin(angle) * d;
    if (api.rockAt(x, y, 10) || api.isWater(x, y)) return false;
  }
  return true;
}

function freeAngle(len) {
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    if (clearLine(a, len)) return a;
  }
  return 0;
}

function aimAt(angle) {
  api.mouse.x = api.view.w / 2 + Math.cos(angle) * 120;
  api.mouse.y = api.view.h / 2 + Math.sin(angle) * 120;
}

function fireFor(angle, settle, shots) {
  aimAt(angle);
  frames(settle);
  api.mouse.down = true;
  frames(shots);
  api.mouse.down = false;
}

function dummyEnemy(x, y, hp) {
  return {
    type: 'grunt',
    x: x,
    y: y,
    vx: 0,
    vy: 0,
    r: 16,
    hull: 0,
    turret: 0,
    hp: hp,
    maxHp: hp,
    range: 430,
    cd: 999,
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
}

frames(12);
check('écran titre au lancement', G.state === 'title', G.state);

// ---------- difficultés ----------
key('Digit1');
check('touche 1 : facile', api.difficulty === 'facile', api.difficulty);
key('Digit3');
check('touche 3 : difficile', api.difficulty === 'difficile', api.difficulty);

frames(2);
const buttons = api.menuButtons;
check('trois boutons de difficulté', buttons.length === 3, buttons.length);
if (buttons.length === 3) {
  const hard = buttons.find((b) => b.id === 'difficile');
  pointer('pointerdown', hard.x + hard.w / 2, hard.y + hard.h / 2, 'mouse', 3);
  check('clic sur DIFFICILE change le mode', api.difficulty === 'difficile', api.difficulty);
  check('clic sur un bouton ne lance pas la partie', G.state === 'title', G.state);
  const easy = buttons.find((b) => b.id === 'facile');
  pointer('pointerdown', easy.x + easy.w / 2, easy.y + easy.h / 2, 'mouse', 4);
  check('clic sur FACILE change le mode', api.difficulty === 'facile', api.difficulty);
}

api.setDifficulty('difficile');
G.start();
check('difficile : 80 PV', api.player.maxHp === 80, api.player.maxHp);
clearEnemies();
api.takeVehicle(fakePad('jeep'));
check('la difficulté ne bloque pas les véhicules', api.player.vehicle === 'jeep', api.player.vehicle);
api.leaveVehicle();
const hardEnemy = api.getChunk(0, 0);
api.enemies.length = 0;
const scaled = [];
api.setDifficulty('difficile');
G.start();
scaled.push(api.enemies[0] ? api.enemies[0].maxHp : 0);

api.setDifficulty('facile');
G.start();
check('facile : 140 PV', api.player.maxHp === 140, api.player.maxHp);
const easyEnemyHp = api.enemies[0] ? api.enemies[0].maxHp : 0;
api.setDifficulty('normal');
G.start();
const normalEnemyHp = api.enemies[0] ? api.enemies[0].maxHp : 0;
check(
  'les PV ennemis suivent la difficulté',
  normalEnemyHp > easyEnemyHp && scaled[0] > normalEnemyHp,
  { easy: easyEnemyHp, normal: normalEnemyHp, hard: scaled[0] }
);

// ---------- armes ----------
G.start();
clearEnemies();
api.player.weapon = 'canon';
api.player.ammo = Infinity;
api.player.x = 0;
api.player.y = 0;
api.pickups.length = 0;
api.pickups.push({ x: api.player.x, y: api.player.y, life: 30, r: 12, kind: 'weapon', weapon: 'shotgun' });
frames(2);
check('ramassage d’un fusil', api.player.weapon === 'shotgun', api.player.weapon);
check('munitions du fusil', api.player.ammo === 20, api.player.ammo);

const aimAngle = freeAngle(260);
api.mouse.x = api.view.w / 2 + Math.cos(aimAngle) * 120;
api.mouse.y = api.view.h / 2 + Math.sin(aimAngle) * 120;
api.bullets.length = 0;
api.mouse.down = true;
frames(2);
api.mouse.down = false;
check('le fusil tire 6 plombs par coup', api.bullets.length >= 6, api.bullets.length);
check('un coup consomme une munition', api.player.ammo === 19, api.player.ammo);

api.player.ammo = 1;
api.mouse.down = true;
frames(90);
api.mouse.down = false;
check('retour au canon quand les munitions sont épuisées', api.player.weapon === 'canon', api.player.weapon);
check('canon : munitions infinies', api.player.ammo === Infinity);

// ---------- roquette : dégâts de zone ----------
G.start();
clearEnemies();
api.player.x = 0;
api.player.y = 0;
api.player.weapon = 'rocket';
api.player.ammo = 14;
const zoneAngle = freeAngle(300);
const e1 = dummyEnemy(0, 0, 500);
const e2 = dummyEnemy(0, 0, 500);
e1.x = api.player.x + Math.cos(zoneAngle) * 240;
e1.y = api.player.y + Math.sin(zoneAngle) * 240;
e2.x = e1.x + 26;
e2.y = e1.y + 12;
api.enemies.push(e1, e2);
fireFor(zoneAngle, 20, 80);
check('la roquette blesse la cible directe', e1.hp < 500, e1.hp);
check('la roquette blesse aussi le voisin', e2.hp < 500, e2.hp);

// ---------- rail : perforation ----------
G.start();
clearEnemies();
api.player.x = 0;
api.player.y = 0;
api.player.weapon = 'rail';
api.player.ammo = 12;
const railAngle = freeAngle(400);
const r1 = dummyEnemy(
  api.player.x + Math.cos(railAngle) * 200,
  api.player.y + Math.sin(railAngle) * 200,
  500
);
const r2 = dummyEnemy(
  api.player.x + Math.cos(railAngle) * 340,
  api.player.y + Math.sin(railAngle) * 340,
  500
);
api.enemies.push(r1, r2);
api.bullets.length = 0;
fireFor(railAngle, 20, 50);
check('le rail touche la première cible', r1.hp < 500, r1.hp);
check('le rail traverse la seconde cible', r2.hp < 500, r2.hp);

// ---------- véhicules ----------
G.start();
clearEnemies();
api.player.x = 0;
api.player.y = 0;
api.keys.add('KeyD');
frames(40);
api.keys.delete('KeyD');
const tankRun = api.player.x;

G.start();
clearEnemies();
api.takeVehicle(fakePad('jeep'));
const jeepStart = api.player.x;
api.keys.add('KeyD');
frames(40);
api.keys.delete('KeyD');
const jeepRun = api.player.x - jeepStart;
check('la jeep est plus rapide que le tank', jeepRun > tankRun * 1.25, { tank: tankRun, jeep: jeepRun });
check('la jeep impose la mitrailleuse', api.activeWeapon() === 'mg', api.activeWeapon());
check('la jeep ne dépend pas des munitions', api.activeAmmo() === Infinity);

api.pickups.length = 0;
api.pickups.push({
  x: api.player.x,
  y: api.player.y,
  life: 30,
  r: 12,
  kind: 'weapon',
  weapon: 'rail'
});
frames(2);
check('en jeep, une arme ne remplace pas la mitrailleuse', api.player.weapon === 'canon', api.player.weapon);

api.player.hp = 100;
api.player.invuln = 0;
const jeepDamage = 12;
const before = api.player.hp;
api.bullets.push({
  x: api.player.x + 4,
  y: api.player.y,
  vx: 0,
  vy: 0,
  dmg: jeepDamage,
  owner: 'enemy',
  life: 0.5,
  r: 3.4,
  pierce: 0,
  explode: 0,
  hits: null
});
frames(2);
const jeepTaken = before - api.player.hp;
api.leaveVehicle();
api.player.hp = 100;
api.player.invuln = 0;
api.bullets.push({
  x: api.player.x + 4,
  y: api.player.y,
  vx: 0,
  vy: 0,
  dmg: jeepDamage,
  owner: 'enemy',
  life: 0.5,
  r: 3.4,
  pierce: 0,
  explode: 0,
  hits: null
});
frames(2);
const tankTaken = before - api.player.hp;
check('la jeep encaisse plus que le tank', jeepTaken > tankTaken, { jeep: jeepTaken, tank: tankTaken });

// avion : retour automatique
G.start();
clearEnemies();
api.takeVehicle(fakePad('plane'));
check('embarquement dans l’avion', api.player.vehicle === 'plane', api.player.vehicle);
check('minuteur d’avion armé', api.player.planeT > 0, api.player.planeT);
check('l’avion survole tout', api.canStandAt(99999, 99999, 'plane', 16) === true);
frames(Math.ceil((api.PLANE_TIME + 0.5) * 60));
check('l’avion ramène au tank', api.player.vehicle === 'tank', api.player.vehicle);

// touche E : sortie de véhicule
G.start();
clearEnemies();
api.takeVehicle(fakePad('jeep'));
frames(2);
key('KeyE');
check('E revient au tank', api.player.vehicle === 'tank', api.player.vehicle);

// ---------- quais ----------
const padTypes = new Map();
let padCount = 0;
let padOnWater = 0;
let boatWithoutWater = 0;
for (let cy = -8; cy <= 8; cy++) {
  for (let cx = -8; cx <= 8; cx++) {
    for (const pad of api.getChunk(cx, cy).pads) {
      padCount++;
      padTypes.set(pad.type, (padTypes.get(pad.type) || 0) + 1);
      if (api.isWater(pad.x, pad.y)) padOnWater++;
      if (
        pad.type === 'boat' &&
        !(
          api.isWater(pad.x + 92, pad.y) ||
          api.isWater(pad.x - 92, pad.y) ||
          api.isWater(pad.x, pad.y + 92) ||
          api.isWater(pad.x, pad.y - 92)
        )
      ) {
        boatWithoutWater++;
      }
    }
  }
}
check('des emplacements de véhicules existent', padCount > 5, padCount);
check('aucun quai dans l’eau (inatteignable en tank)', padOnWater === 0, padOnWater);
check('les bateaux sont posés près de l’eau', boatWithoutWater === 0, boatWithoutWater);
check(
  'les trois types de véhicules apparaissent',
  padTypes.get('jeep') > 0 && padTypes.get('boat') > 0 && padTypes.get('plane') > 0,
  [...padTypes]
);

const sampleChunk = api.getChunk(3, 3);
api.chunkCache.clear();
const rebuilt = api.getChunk(3, 3);
check(
  'les quais sont déterministes',
  JSON.stringify(sampleChunk.pads) === JSON.stringify(rebuilt.pads),
  { a: sampleChunk.pads, b: rebuilt.pads }
);

// ---------- eau ----------
let water = 0;
let total = 0;
for (let y = -4000; y <= 4000; y += 48) {
  for (let x = -4000; x <= 4000; x += 48) {
    total++;
    if (api.isWater(x, y)) water++;
  }
}
const coverage = (water / total) * 100;
check('couverture d’eau raisonnable', coverage > 5 && coverage < 22, coverage);
check('départ au sec', api.isWater(0, 0) === false);

let waterSpot = null;
for (let r = 900; r < 4000 && !waterSpot; r += 64) {
  for (let a = 0; a < 32 && !waterSpot; a++) {
    const ang = (a / 32) * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (api.isWater(x, y)) waterSpot = { x, y };
  }
}
check('un point d’eau est trouvable', waterSpot !== null);
if (waterSpot) {
  check('le tank ne peut pas aller sur l’eau', api.canStandAt(waterSpot.x, waterSpot.y, 'tank', 17) === false);
  check('le bateau peut aller sur l’eau', api.canStandAt(waterSpot.x, waterSpot.y, 'boat', 18) === true);
}

// ---------- ravitaillement ----------
G.start();
clearEnemies();
api.player.x = 0;
api.player.y = 0;
let sawSupply = false;
for (let i = 0; i < 900 && !sawSupply; i++) {
  frames(1);
  clearEnemies();
  sawSupply = api.pickups.length > 0;
}
check('des caisses de ravitaillement apparaissent', sawSupply, api.pickups.length);

// ---------- rendu des nouveaux éléments ----------
texts.length = 0;
G.start();
clearEnemies();
api.takeVehicle(fakePad('jeep'));
frames(20);
check(
  'le HUD affiche le véhicule et l’arme',
  texts.some((t) => t.indexOf('JEEP') !== -1) && texts.some((t) => t.indexOf('MITRAILLEUSE') !== -1),
  texts.filter((t) => t.length > 3).slice(-6)
);
check(
  'l’invite de sortie de véhicule est affichée',
  texts.some((t) => t.indexOf('REVENIR AU TANK') !== -1)
);
check('aucune coordonnée NaN dessinée', drawStats.invalid.length === 0, drawStats.invalid.slice(0, 3));

texts.length = 0;
api.leaveVehicle();
api.setDifficulty('difficile');
G.state = 'title';
frames(3);
check(
  'le menu affiche les trois difficultés',
  ['FACILE', 'NORMAL', 'DIFFICILE'].every((label) => texts.indexOf(label) !== -1),
  texts.filter((t) => t.length > 3).slice(0, 8)
);

if (failures.length) {
  console.error('ÉCHECS :\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('Toutes les nouveautés sont validées.');
console.log('quais=' + padCount + ' eau=' + coverage.toFixed(1) + '% types=' + JSON.stringify([...padTypes]));
