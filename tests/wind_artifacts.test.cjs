// 执行真实风属性饰品脚本，验证注册结构、背风判定、风蚀减伤与翻滚距离属性。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'wind_artifacts', 'main.js');
const serverPath = path.join(__dirname, '..', 'server_scripts', 'wind_artifacts', 'main.js');

function makeWind(strength, directionDegrees) {
  const radians = directionDegrees * Math.PI / 180;
  const windX = -Math.sin(radians) * strength;
  const windZ = Math.cos(radians) * strength;
  return {
    strength: () => strength,
    directionDegrees: () => directionDegrees,
    windX: () => windX,
    windZ: () => windZ,
    stormFront: () => strength >= 1.3,
  };
}

class AttributeModifier {
  constructor(uuid, name, amount, operation) {
    this.uuid = String(uuid);
    this.name = name;
    this.amount = amount;
    this.operation = operation;
  }
  getAmount() { return this.amount; }
}

function makeAttribute() {
  return {
    modifiers: new Map(),
    getModifier(uuid) { return this.modifiers.get(String(uuid)) || null; },
    addTransientModifier(modifier) { this.modifiers.set(String(modifier.uuid), modifier); },
    removeModifier(uuid) { this.modifiers.delete(String(uuid)); },
  };
}

function makePlayer(yawDegrees, options = {}) {
  const radians = yawDegrees * Math.PI / 180;
  const lookX = -Math.sin(radians);
  const lookZ = Math.cos(radians);
  const attributes = {};
  for (const id of [
    'minecraft:generic.armor',
    'minecraft:generic.knockback_resistance',
    'minecraft:generic.movement_speed',
    'forge:step_height_addition',
    'combatroll:distance',
  ]) attributes[id] = makeAttribute();

  return {
    level: { isClientSide: () => false, getTime: () => options.now || 100 },
    blockPosition: () => ({}),
    isPlayer: () => true,
    age: options.age || 0,
    attributes,
    getAttribute(id) { return this.attributes[id] || null; },
    getLookAngle: () => ({ x: () => lookX, z: () => lookZ }),
    getX: () => 0,
    getY: () => 64,
    getZ: () => 0,
    persistentData: {
      store: new Map(),
      getLong(key) { return this.store.get(key) || 0; },
      putLong(key, value) { this.store.set(key, value); },
    },
    messages: [],
    setStatusMessage(message) { this.messages.push(message); },
  };
}

function makeStack() {
  const nbt = new Map();
  return {
    nbt: {
      getBoolean(key) { return nbt.get(key) === true; },
      putBoolean(key, value) { nbt.set(key, value); },
    },
  };
}

function loadScripts(options = {}) {
  const windState = { current: options.wind || makeWind(0.5, 0) };
  const captured = {
    items: [],
    capabilities: {},
    skills: {},
    hurt: null,
    projectile: null,
  };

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

  const makeCapability = () => {
    const capability = {};
    for (const method of ['curioTick', 'onUnequip', 'onEquip', 'canEquip', 'canUnequip']) {
      capability[method] = (callback) => {
        capability[method] = callback;
        return capability;
      };
    }
    return capability;
  };

  const context = vm.createContext({
    console,
    global: {},
    Math,
    ForgeRegistries: { ATTRIBUTES: { getValue: () => null } },
    ResourceLocation: class ResourceLocation { constructor(id) { this.id = id; } },
    LivingWindApi: { getAt: () => windState.current },
    everyTicks: (entity, interval) => entity.age % interval === 0,
    canUnequipNotOnCooldown: () => true,
    hasCurios: (player, id) => (options.curios ? options.curios.includes(id) : true),
    CuriosJSCapabilityBuilder: { create: makeCapability },
    UUID: { fromString: value => value },
    AttributeModifier,
    AttributeModifierOperation: { ADDITION: 'ADDITION', MULTIPLY_TOTAL: 'MULTIPLY_TOTAL' },
    DamageTypeTags: { IS_PROJECTILE: 'IS_PROJECTILE' },
    Projectile: class Projectile {},
    StartupEvents: {
      registry(_type, callback) {
        callback({ create(id) { captured.items.push(id); return itemBuilder(id); } });
      },
    },
    ForgeEvents: {
      onEvent(eventId, callback) {
        if (eventId.endsWith('LivingHurtEvent')) captured.hurt = callback;
        if (eventId.endsWith('ProjectileImpactEvent')) captured.projectile = callback;
      },
    },
    ServerEvents: { tick(callback) { captured.tick = callback; } },
    registerSkill(itemId, handler) { captured.skills[itemId] = handler; },
    LivingWindSavedData: null,
    LivingWindNetworking: null,
  });

  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath });
  return { context, captured, windState };
}

function makeHurtEvent(victim, damage, damageType) {
  return {
    amount: damage,
    canceled: false,
    getEntity: () => victim,
    getSource: () => ({
      getType: () => damageType,
      is: tag => tag === 'IS_PROJECTILE' && damageType === 'arrow',
      getDirectEntity: () => null,
    }),
    getAmount() { return this.amount; },
    setAmount(value) { this.amount = value; },
    setCanceled(value) { this.canceled = value; },
  };
}

test('6 件饰品注册到正确槽位并绑定回调', () => {
  const { captured } = loadScripts();
  assert.deepEqual(captured.items.sort(), [
    'rainbow:headwind_shield',
    'rainbow:still_air_pendant',
    'rainbow:wind_erosion_charm',
    'rainbow:wind_eye_compass',
    'rainbow:wind_pressure_charm',
    'rainbow:windwhisper_cloak',
  ].sort());
  assert.equal(typeof captured.capabilities['rainbow:windwhisper_cloak'].curioTick, 'function');
  assert.equal(typeof captured.capabilities['rainbow:windwhisper_cloak'].onUnequip, 'function');
  assert.equal(typeof captured.skills['rainbow:wind_eye_compass'], 'function');
  assert.equal(typeof captured.skills['rainbow:headwind_shield'], 'function');
});

test('背风判定：同向 45° 内为真，侧风与逆风为假', () => {
  const { context } = loadScripts();
  const wind = makeWind(0.5, 0);

  assert.equal(context.windArtifactIsDownwind(makePlayer(0), wind), true);
  assert.equal(context.windArtifactIsDownwind(makePlayer(44), wind), true);
  assert.equal(context.windArtifactIsDownwind(makePlayer(46), wind), false);
  assert.equal(context.windArtifactIsDownwind(makePlayer(90), wind), false);
  assert.equal(context.windArtifactIsDownwind(makePlayer(180), wind), false);
  assert.equal(context.windArtifactIsDownwind(makePlayer(0), makeWind(0, 0)), false);
});

test('风语者披风：背风时给 combatroll:distance +1.5，离开背风立即移除', () => {
  const { captured, windState } = loadScripts({ wind: makeWind(0.6, 0) });
  const player = makePlayer(0);
  const stack = makeStack();
  const cap = captured.capabilities['rainbow:windwhisper_cloak'];

  cap.curioTick({ entity: () => player }, stack);
  const distance = player.attributes['combatroll:distance'];
  assert.equal(distance.modifiers.size, 1);
  const modifier = distance.getModifier('9e517fa6-bc80-4b3d-8f76-c0a28d3e6f57');
  assert.equal(modifier.amount, 1.5);
  assert.equal(modifier.operation, 'ADDITION');

  // 转身 90°：侧风，不再是背风。
  player.getLookAngle = () => ({ x: () => 1, z: () => 0 });
  cap.curioTick({ entity: () => player }, stack);
  assert.equal(distance.modifiers.size, 0);

  // 卸下兜底清理
  player.getLookAngle = () => ({ x: () => 0, z: () => 1 });
  cap.curioTick({ entity: () => player }, stack);
  assert.equal(distance.modifiers.size, 1);
  cap.onUnequip({ entity: () => player });
  assert.equal(distance.modifiers.size, 0);
});

test('风压护符：强风给护甲/击退抗性，风暴前沿给移速', () => {
  const { captured, windState } = loadScripts({ wind: makeWind(0.5, 0) });
  const player = makePlayer(0);
  const stack = makeStack();
  const cap = captured.capabilities['rainbow:wind_pressure_charm'];

  cap.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.armor'].modifiers.size, 0);

  windState.current = makeWind(1.4, 0);
  cap.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.armor'].modifiers.size, 1);
  assert.equal(player.attributes['minecraft:generic.knockback_resistance'].modifiers.size, 1);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 1);

  cap.onUnequip({ entity: () => player });
  assert.equal(player.attributes['minecraft:generic.armor'].modifiers.size, 0);
  assert.equal(player.attributes['minecraft:generic.knockback_resistance'].modifiers.size, 0);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 0);
});

test('静风坠饰：无风时给移速与台阶高度', () => {
  const { captured, windState } = loadScripts({ wind: makeWind(0.05, 0) });
  const player = makePlayer(0);
  const stack = makeStack();
  const cap = captured.capabilities['rainbow:still_air_pendant'];

  cap.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 1);
  assert.equal(player.attributes['forge:step_height_addition'].modifiers.size, 1);

  windState.current = makeWind(0.5, 0);
  cap.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 0);
  assert.equal(player.attributes['forge:step_height_addition'].modifiers.size, 0);
});

test('风蚀护符：摔落伤害按风强分档减免', () => {
  const { captured, windState } = loadScripts({
    wind: makeWind(0.05, 0),
    curios: ['rainbow:wind_erosion_charm'],
  });
  const player = makePlayer(0);

  // 无风：不减免
  let event = makeHurtEvent(player, 10, 'fall');
  captured.hurt(event);
  assert.equal(event.amount, 10);

  windState.current = makeWind(0.5, 0);
  event = makeHurtEvent(player, 10, 'fall');
  captured.hurt(event);
  assert.equal(event.amount, 7);

  windState.current = makeWind(1.0, 0);
  event = makeHurtEvent(player, 10, 'fall');
  captured.hurt(event);
  assert.equal(event.amount, 4);

  windState.current = makeWind(1.4, 0);
  event = makeHurtEvent(player, 10, 'fall');
  captured.hurt(event);
  assert.equal(event.amount, 0);
  assert.equal(event.canceled, true);

  // 非摔落伤害不处理
  windState.current = makeWind(1.4, 0);
  event = makeHurtEvent(player, 10, 'arrow');
  captured.hurt(event);
  assert.equal(event.amount, 10);
});

test('逆风之盾：弹射物伤害 -20%，非弹射物不变', () => {
  const { captured } = loadScripts({ curios: ['rainbow:headwind_shield'] });
  const player = makePlayer(0);

  let event = makeHurtEvent(player, 10, 'arrow');
  captured.hurt(event);
  assert.equal(event.amount, 8);

  event = makeHurtEvent(player, 10, 'mob');
  captured.hurt(event);
  assert.equal(event.amount, 10);
});

test('风眼罗盘主动：没有 Living Wind 数据时提示且不进冷却', () => {
  const { captured } = loadScripts();
  const player = makePlayer(0);
  player.cooldowns = {
    isOnCooldown: () => false,
    addCooldown() { throw new Error('不应进入冷却'); },
  };

  captured.skills['rainbow:wind_eye_compass'](null, player, null, false, 0, false);
  assert.equal(player.messages.length, 1);
  assert.match(player.messages[0], /未找到 Living Wind/);
});
