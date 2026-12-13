// 执行真实霜冻饰品注册脚本，验证永冻王冠的 curioTick 绑定与 AABB 冻结。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'frost_curios', 'main.js');

function makeCapability() {
  const capability = { called: new Set(), handlers: {} };
  for (const method of ['curioTick', 'onUnequip', 'onEquip', 'canEquip', 'canUnequip']) {
    capability[method] = (callback) => {
      capability.called.add(method);
      capability.handlers[method] = callback;
      return capability;
    };
  }
  return capability;
}

function makeLevel(entities, options = {}) {
  return {
    isClientSide: () => false,
    getEntitiesWithin: () => {
      const list = entities.slice();
      list.size = () => list.length;
      list.forEach = Array.prototype.forEach.bind(list);
      return list;
    },
    server: options.server || null,
  };
}

function makeBox(radius = 3) {
  return {
    inflate: () => ({ radius }),
  };
}

function makePlayer(level, options = {}) {
  return {
    id: 1,
    age: options.age === undefined ? 40 : options.age,
    level,
    boundingBox: makeBox(),
    getBoundingBox() { return this.boundingBox; },
    isPlayer: () => true,
    isLiving: () => true,
    isAlive: () => true,
    getId: () => 1,
    getUuid: () => ({ toString: () => 'player-uuid' }),
    getX: () => 0,
    getY: () => 0,
    getZ: () => 0,
    blockPosition: () => ({}),
    potionEffects: { add() {} },
    persistentData: { getInt: () => 0, putInt() {} },
    team: null,
  };
}

function makeMob(level, options = {}) {
  return {
    id: options.id || 2,
    level,
    ticksFrozen: 0,
    isPlayer: () => false,
    isLiving: () => true,
    isAlive: () => true,
    getId() { return this.id; },
    getX: () => options.x === undefined ? 1 : options.x,
    getY: () => 0,
    getZ: () => 0,
    blockPosition: () => ({}),
    getBoundingBox: () => ({ getXsize: () => 0.6, getYsize: () => 1.8, getZsize: () => 0.6 }),
    getTicksFrozen() { return this.ticksFrozen; },
    setTicksFrozen(value) { this.ticksFrozen = value; },
    persistentData: {},
    team: options.team || null,
    owner: options.owner || null,
  };
}

function loadScript(options = {}) {
  const captured = { items: [], capabilities: {}, freezeCalls: [] };
  const player = options.player || null;
  const level = options.level || makeLevel([]);

  const itemBuilder = (id) => {
    const builder = {
      displayName() { return builder; },
      rarity() { return builder; },
      maxStackSize() { return builder; },
      tag() { return builder; },
      attachCuriosCapability(capability) {
        captured.capabilities[id] = capability;
      },
    };
    return builder;
  };

  const context = vm.createContext({
    console: { log() {} },
    global: {},
    Math,
    Java: { tryLoadClass: () => null },
    UUID: { fromString: value => value },
    ResourceLocation: class ResourceLocation { constructor(id) { this.id = id; } },
    ForgeRegistries: { MOB_EFFECTS: { getValue: () => null } },
    CuriosJSCapabilityBuilder: { create: makeCapability },
    StartupEvents: {
      registry(_type, callback) {
        callback({ create(id) { captured.items.push(id); return itemBuilder(id); } });
      },
    },
    canUnequipNotOnCooldown: () => true,
    hasCurios: (entity, id) => Boolean(options.curios && options.curios.includes(id)),
    everyTicks: (entity, interval) => entity.age % interval === 0,
    LivingEntity: class LivingEntity {},
  });

  context.global.getTideRawTemperature = () => 0;
  context.global.canFreezeEntity = () => true;
  context.global.freezeThreshold = () => 200;
  context.global.tryTriggerFreeze = (target) => {
    captured.freezeCalls.push(target);
    return true;
  };

  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  return { context, captured, player, level };
}

test('永冻王冠绑定 curioTick，霜咬指环不绑定', () => {
  const { captured } = loadScript();
  assert.equal(captured.capabilities['rainbow:permafrost_crown'].called.has('curioTick'), true);
  assert.equal(captured.capabilities['rainbow:frostbite_ring'].called.has('curioTick'), false);
});

test('永冻王冠每 2 秒填满 AABB 内非友方生物并触发冻结', () => {
  const mob = makeMob(makeLevel([]), { x: 1 });
  const level = makeLevel([mob]);
  mob.level = level;
  const player = makePlayer(level, { age: 40 });
  const { captured } = loadScript({ player, level, curios: ['rainbow:frostheart_amulet'] });

  const tick = captured.capabilities['rainbow:permafrost_crown'].handlers.curioTick;
  tick({ entity: () => player }, {});
  assert.equal(mob.ticksFrozen, 200);
  assert.equal(captured.freezeCalls.length, 1);
  assert.equal(captured.freezeCalls[0], mob);
});

test('永冻王冠跳过友方生物与 AABB 外目标', () => {
  const friendly = makeMob(makeLevel([]), { id: 2, x: 1, team: { name: 'red' } });
  const outside = makeMob(makeLevel([]), { id: 3, x: 10 });
  const level = makeLevel([friendly, outside]);
  friendly.level = level;
  outside.level = level;
  const player = makePlayer(level, { age: 40 });
  player.team = { name: 'red' };
  const { captured } = loadScript({ player, level });

  captured.capabilities['rainbow:permafrost_crown'].handlers.curioTick({ entity: () => player }, {});
  assert.equal(friendly.ticksFrozen, 0);
  assert.equal(outside.ticksFrozen, 0);
  assert.equal(captured.freezeCalls.length, 0);
});

test('永冻王冠非触发帧不扫描', () => {
  const mob = makeMob(makeLevel([]), { x: 1 });
  const level = makeLevel([mob]);
  mob.level = level;
  const player = makePlayer(level, { age: 39 });
  const { captured } = loadScript({ player, level });

  captured.capabilities['rainbow:permafrost_crown'].handlers.curioTick({ entity: () => player }, {});
  assert.equal(mob.ticksFrozen, 0);
  assert.equal(captured.freezeCalls.length, 0);
});
