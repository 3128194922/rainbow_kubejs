// 执行真实霜冻饰品注册脚本，验证永冻王冠的 curioTick 绑定与范围寒冷抗性降低。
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
    getAttribute: id => options.attribute === null ? null : { id },
    getTicksFrozen() { return this.ticksFrozen; },
    setTicksFrozen(value) { this.ticksFrozen = value; },
    persistentData: {},
    team: options.team || null,
    owner: options.owner || null,
  };
}

function makeColdResistanceAttribute() {
  const modifiers = new Map();
  return {
    modifiers,
    removeModifier(uuid) { modifiers.delete(uuid.value); },
    addTransientModifier(modifier) { modifiers.set(modifier.uuid.value, modifier); },
  };
}

function makeBuffBuilder(spec) {
  const builder = {
    name(value) { spec.name = value; return builder; },
    color(value) { spec.color = value; return builder; },
    category(value) { spec.category = value; return builder; },
    maxLevel(value) { spec.maxLevel = value; return builder; },
    applyImmediately(value) { spec.applyImmediately = value; return builder; },
    showInHud(value) { spec.showInHud = value; return builder; },
    onApply(value) { spec.onApply = value; return builder; },
    onExpire(value) { spec.onExpire = value; return builder; },
  };
  return builder;
}

function loadScript(options = {}) {
  const captured = {
    items: [],
    capabilities: {},
    buffs: new Map(),
    buffApplies: [],
    freezeCalls: [],
  };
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
    UUID: { fromString: value => ({ value, toString: () => value }) },
    ResourceLocation: class ResourceLocation { constructor(id) { this.id = id; } },
    ForgeRegistries: { MOB_EFFECTS: { getValue: () => null } },
    AttributeModifierOperation: { ADDITION: 'addition' },
    AttributeModifier: class {
      constructor(uuid, name, amount, operation) {
        this.uuid = uuid;
        this.name = name;
        this.amount = amount;
        this.operation = operation;
      }
    },
    CuriosJSCapabilityBuilder: { create: makeCapability },
    StartupEvents: {
      registry(type, callback) {
        if (type === 'thebuff:buff') {
          callback({
            create(id) {
              const spec = { id };
              captured.buffs.set(id, spec);
              return makeBuffBuilder(spec);
            },
          });
          return;
        }
        callback({ create(id) { captured.items.push(id); return itemBuilder(id); } });
      },
    },
    TheBuff: {
      apply(target, id, duration, amplifier) {
        captured.buffApplies.push({ target, id, duration, amplifier });
        return true;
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

test('寒冷脆弱注册为隐藏 TheBuff，附着降低 25% 寒冷抗性，到期清理', () => {
  const { captured } = loadScript();
  const spec = captured.buffs.get('rainbow:cold_weakness');
  assert.ok(spec);
  assert.equal(spec.name, '寒冷脆弱');
  assert.equal(spec.color, '#6FC3FF');
  assert.equal(spec.category, 'harmful');
  assert.equal(spec.maxLevel, 1);
  assert.equal(spec.applyImmediately, false);
  assert.equal(spec.showInHud, false);

  const attribute = makeColdResistanceAttribute();
  const entity = {
    getAttribute(id) {
      assert.equal(id, 'moreattribute:frost_immunity');
      return attribute;
    },
  };

  spec.onApply({ entity, amplifier: 0 });
  const modifier = attribute.modifiers.get('9e4b2f61-7c3d-4a58-b1d6-2f8c7e5a9d10');
  assert.ok(modifier);
  assert.equal(modifier.name, 'permafrost_crown_cold_weakness');
  assert.equal(modifier.amount, -0.25);
  assert.equal(modifier.operation, 'addition');

  spec.onExpire({ entity });
  assert.equal(attribute.modifiers.size, 0);
});

test('永冻王冠每 2 秒给范围内非友方生物挂寒冷脆弱，不再填冻结值', () => {
  const mob = makeMob(makeLevel([]), { x: 1 });
  const level = makeLevel([mob]);
  mob.level = level;
  const player = makePlayer(level, { age: 40 });
  const { captured } = loadScript({ player, level });

  const tick = captured.capabilities['rainbow:permafrost_crown'].handlers.curioTick;
  tick({ entity: () => player }, {});

  assert.equal(mob.ticksFrozen, 0);
  assert.equal(captured.freezeCalls.length, 0);
  assert.equal(captured.buffApplies.length, 1);
  assert.equal(captured.buffApplies[0].target, mob);
  assert.equal(captured.buffApplies[0].id, 'rainbow:cold_weakness');
  assert.equal(captured.buffApplies[0].duration, 60);
  assert.equal(captured.buffApplies[0].amplifier, 0);
});

test('永冻王冠跳过友方生物、AABB 外目标与无寒冷抗性实体', () => {
  const friendly = makeMob(makeLevel([]), { id: 2, x: 1, team: { name: 'red' } });
  const outside = makeMob(makeLevel([]), { id: 3, x: 10 });
  const unsupported = makeMob(makeLevel([]), { id: 4, x: 1, attribute: null });
  const level = makeLevel([friendly, outside, unsupported]);
  friendly.level = level;
  outside.level = level;
  unsupported.level = level;
  const player = makePlayer(level, { age: 40 });
  player.team = { name: 'red' };
  const { captured } = loadScript({ player, level });

  captured.capabilities['rainbow:permafrost_crown'].handlers.curioTick({ entity: () => player }, {});
  assert.equal(friendly.ticksFrozen, 0);
  assert.equal(outside.ticksFrozen, 0);
  assert.equal(captured.freezeCalls.length, 0);
  assert.equal(captured.buffApplies.length, 0);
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
  assert.equal(captured.buffApplies.length, 0);
});
