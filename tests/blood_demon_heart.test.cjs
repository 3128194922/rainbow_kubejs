// 执行血魔心脏脚本，验证佩戴时治疗量转为等量 AOE 伤害及边界情况。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'startup_scripts', 'rainbow', 'blood_demon_heart', 'main.js');

function loadScript(options = {}) {
  const listeners = {};
  const context = {
    console,
    ForgeEvents: {
      onEvent(name, callback) {
        listeners[name] = callback;
      },
    },
    buildCurioIndex(player) {
      return player.curioIndex || {};
    },
  };
  context.global = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  return { listeners, context };
}

function makeEntity(options = {}) {
  const entity = {
    id: options.id === undefined ? 2 : options.id,
    x: options.x === undefined ? 1 : options.x,
    y: options.y === undefined ? 64 : options.y,
    z: options.z === undefined ? 0 : options.z,
    living: options.living === undefined ? true : options.living,
    alive: options.alive === undefined ? true : options.alive,
    teamName: options.teamName || null,
    owner: options.owner || null,
    ownerName: options.ownerName || '',
    invulnerableTime: options.invulnerableTime === undefined ? 0 : options.invulnerableTime,
    attacks: [],
    isLiving() { return this.living; },
    isAlive() { return this.alive; },
    getId() { return this.id; },
    getX() { return this.x; },
    getY() { return this.y; },
    getZ() { return this.z; },
    get team() {
      if (this.teamName == null) return null;
      return { getName: () => this.teamName };
    },
    persistentData: {
      getString(key) {
        return key === 'OwnerName' ? entity.ownerName : '';
      },
    },
    attack(source, amount) {
      this.attacks.push({ source, amount });
      if (typeof options.onAttacked === 'function') options.onAttacked(this, source, amount);
    },
  };
  return entity;
}

function makePlayer(options = {}) {
  const player = {
    id: options.id === undefined ? 1 : options.id,
    curioIndex: options.curioIndex || {},
    maxHealth: options.maxHealth === undefined ? 20 : options.maxHealth,
    health: options.health === undefined ? 10 : options.health,
    teamName: options.teamName || null,
    entities: options.entities || [],
    uuid: options.uuid || 'player-uuid',
    isPlayer: () => true,
    isLiving: () => true,
    isAlive: () => true,
    getId() { return this.id; },
    getUuid() { return this.uuid; },
    getMaxHealth() { return this.maxHealth; },
    getHealth() { return this.health; },
    getX: () => 0,
    getY: () => 64,
    getZ: () => 0,
    getBbHeight: () => 1.8,
    get boundingBox() {
      return { inflate: () => ({}) };
    },
    get team() {
      if (this.teamName == null) return null;
      return { getName: () => this.teamName };
    },
    level: {
      isClientSide: () => false,
      getEntitiesWithin: () => player.entities,
    },
    damageSources() {
      return {
        playerAttack(attacker) {
          return { type: 'player_attack', attacker };
        },
      };
    },
  };
  return player;
}

function fireHeal(listeners, player, amount) {
  listeners['net.minecraftforge.event.entity.living.LivingHealEvent']({
    getEntity: () => player,
    getAmount: () => amount,
  });
}

test('佩戴血魔心脏时，实际治疗量转为等量 AOE 伤害并排除自身与友军', () => {
  const { listeners } = loadScript();
  const far = makeEntity({ id: 5, x: 10 });
  const sameTeam = makeEntity({ id: 4, teamName: 'red' });
  const pet = makeEntity({ id: 3, owner: { getId: () => 1 } });
  const summoned = makeEntity({ id: 6, ownerName: 'player-uuid' });
  const enemyA = makeEntity({ id: 2, x: 1 });
  const enemyB = makeEntity({ id: 7, x: -2, z: 1 });
  const player = makePlayer({
    curioIndex: { 'rainbow:blood_demon_heart': {} },
    maxHealth: 20,
    health: 10,
    teamName: 'red',
    entities: [],
  });
  // 让玩家自身也出现在范围实体列表中，确认不会自伤。
  player.entities = [player, enemyA, enemyB, far, sameTeam, pet, summoned];

  fireHeal(listeners, player, 6);

  assert.equal(player.attacks === undefined, true);
  assert.equal(enemyA.attacks.length, 1);
  assert.equal(enemyA.attacks[0].amount, 6);
  assert.equal(enemyA.attacks[0].source.type, 'player_attack');
  assert.equal(enemyA.attacks[0].source.attacker, player);
  assert.equal(enemyB.attacks.length, 1);
  assert.equal(enemyB.attacks[0].amount, 6);
  assert.equal(far.attacks.length, 0);
  assert.equal(sameTeam.attacks.length, 0);
  assert.equal(pet.attacks.length, 0);
  assert.equal(summoned.attacks.length, 0);
});

test('未佩戴血魔心脏时，治疗不会造成 AOE 伤害', () => {
  const { listeners } = loadScript();
  const enemy = makeEntity();
  const player = makePlayer({ entities: [enemy] });

  fireHeal(listeners, player, 6);

  assert.equal(enemy.attacks.length, 0);
});

test('治疗量按缺失生命值截断，满血治疗不触发', () => {
  const { listeners } = loadScript();
  const enemy = makeEntity();
  const player = makePlayer({
    curioIndex: { 'rainbow:blood_demon_heart': {} },
    maxHealth: 20,
    health: 17,
    entities: [enemy],
  });

  fireHeal(listeners, player, 10);
  assert.equal(enemy.attacks.length, 1);
  assert.equal(enemy.attacks[0].amount, 3);

  const fullEnemy = makeEntity({ id: 8 });
  const fullPlayer = makePlayer({
    curioIndex: { 'rainbow:blood_demon_heart': {} },
    maxHealth: 20,
    health: 20,
    entities: [fullEnemy],
  });
  fireHeal(listeners, fullPlayer, 5);
  assert.equal(fullEnemy.attacks.length, 0);
});

test('目标处于无敌帧时仍独立结算 AOE，并恢复原无敌帧', () => {
  const { listeners } = loadScript();
  const enemy = makeEntity({ invulnerableTime: 20 });
  const player = makePlayer({
    curioIndex: { 'rainbow:blood_demon_heart': {} },
    maxHealth: 20,
    health: 10,
    entities: [enemy],
  });

  fireHeal(listeners, player, 4);

  assert.equal(enemy.attacks.length, 1);
  assert.equal(enemy.attacks[0].amount, 4);
  assert.equal(enemy.invulnerableTime, 20);
});

test('AOE 伤害引发的治疗不会递归触发新的 AOE', () => {
  const { listeners } = loadScript();
  let nested = 0;
  const enemy = makeEntity({
    onAttacked() {
      nested++;
      // 模拟狂怒面具等“造成伤害回血”效果：在 AOE 结算期间再次触发治疗事件。
      fireHeal(listeners, player, 5);
    },
  });
  const player = makePlayer({
    curioIndex: { 'rainbow:blood_demon_heart': {} },
    maxHealth: 20,
    health: 10,
    entities: [enemy],
  });

  fireHeal(listeners, player, 4);

  assert.equal(enemy.attacks.length, 1);
  assert.equal(enemy.attacks[0].amount, 4);
  assert.equal(nested, 1);
});

test('血魔心脏注册了 charm 栏位、中文名与 tooltip', () => {
  const registry = fs.readFileSync(path.join(root, 'startup_scripts', 'Registry', 'Registry_curios.js'), 'utf8');
  const registrationStart = registry.indexOf("event.create('rainbow:blood_demon_heart')");
  assert.notEqual(registrationStart, -1);
  const registration = registry.slice(registrationStart, registrationStart + 800);
  assert.match(registration, /\.tag\("curios:charm"\)/);
  assert.match(registration, /hasCurios\(entity, 'rainbow:blood_demon_heart'\)/);

  const lang = fs.readFileSync(path.join(root, 'assets', 'rainbow', 'lang', 'zh_cn.json'), 'utf8');
  assert.match(lang, /"item\.rainbow\.blood_demon_heart": "血魔心脏"/);

  const tooltips = fs.readFileSync(path.join(root, 'client_scripts', 'tooltips.js'), 'utf8');
  assert.match(tooltips, /event\.addAdvanced\('rainbow:blood_demon_heart'/);

  const accessoryTooltips = fs.readFileSync(
    path.join(root, 'client_scripts', 'rainbow_accessory_tooltips', 'main.js'),
    'utf8'
  );
  assert.match(accessoryTooltips, /'rainbow:blood_demon_heart'/);
});
