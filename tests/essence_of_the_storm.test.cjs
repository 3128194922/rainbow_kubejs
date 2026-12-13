// 执行真实风暴精华脚本，验证背风判定、临时属性添加/收回与提示。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'startup_scripts', 'essence_of_the_storm', 'main.js');
const SPEED_UUID = '9a2f6c14-7b3d-4e58-8a1c-5d6e7f809a1b';
const ARROW_UUID = 'b3c7e825-1f4a-4d69-9e02-7c8b5a6d3f24';

class AttributeModifier {
  constructor(uuid, name, amount, operation) {
    this.uuid = String(uuid);
    this.name = name;
    this.amount = amount;
    this.operation = operation;
  }

  getAmount() {
    return this.amount;
  }
}

function makeWind(strength, directionDegrees) {
  const radians = directionDegrees * Math.PI / 180;
  const windX = -Math.sin(radians) * strength;
  const windZ = Math.cos(radians) * strength;
  return {
    strength: () => strength,
    directionDegrees: () => directionDegrees,
    windX: () => windX,
    windZ: () => windZ,
  };
}

function makeAttribute() {
  return {
    modifiers: new Map(),
    getModifier(uuid) {
      return this.modifiers.get(String(uuid)) || null;
    },
    addTransientModifier(modifier) {
      this.modifiers.set(String(modifier.uuid), modifier);
    },
    removeModifier(uuid) {
      this.modifiers.delete(String(uuid));
    },
  };
}

function makePlayer(yawDegrees) {
  const radians = yawDegrees * Math.PI / 180;
  // Minecraft 水平朝向：yaw 0 = +Z，yaw 90 = -X
  const lookX = -Math.sin(radians);
  const lookZ = Math.cos(radians);
  const attributes = {
    'minecraft:generic.movement_speed': makeAttribute(),
    'attributeslib:arrow_velocity': makeAttribute(),
  };

  return {
    level: { isClientSide: () => false },
    blockPosition: () => ({}),
    isPlayer: () => true,
    attributes,
    getAttribute(id) {
      return this.attributes[id] || null;
    },
    messages: [],
    statusMessages: [],
    tell(message) {
      this.messages.push(message);
    },
    setStatusMessage(message) {
      this.statusMessages.push(message);
    },
    getLookAngle: () => ({
      x: () => lookX,
      z: () => lookZ,
    }),
  };
}

function makeStack() {
  const nbt = new Map();
  return {
    id: 'cataclysm:essence_of_the_storm',
    nbt: {
      getBoolean(key) { return nbt.get(key) === true; },
      putBoolean(key, value) { nbt.set(key, value); },
    },
  };
}

function loadScript(wind) {
  const windState = { current: wind };
  const captured = {
    itemId: null,
    capability: null,
    curioTick: null,
    onUnequip: null,
  };

  let builder = null;
  builder = new Proxy({}, {
    get(target, prop) {
      if (prop === 'then') return undefined;
      return (...args) => {
        if (prop === 'curioTick') captured.curioTick = args[0];
        if (prop === 'onUnequip') captured.onUnequip = args[0];
        if (prop === 'canUnequip') captured.canUnequip = args[0];
        return builder;
      };
    },
  });

  const context = vm.createContext({
    console,
    LivingWindApi: { getAt: () => windState.current },
    everyTicks: () => true,
    canUnequipNotOnCooldown: () => true,
    CuriosJSCapabilityBuilder: { create: () => builder },
    UUID: { fromString: value => value },
    AttributeModifier,
    AttributeModifierOperation: { MULTIPLY_TOTAL: 'MULTIPLY_TOTAL' },
    ItemEvents: {
      modification(callback) {
        callback({
          modify(itemId, modifyItem) {
            captured.itemId = itemId;
            modifyItem({
              attachCuriosCapability(capability) {
                captured.capability = capability;
              },
            });
          },
        });
      },
    },
  });

  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  return { context, captured, windState };
}

test('风暴精华挂到 cataclysm:essence_of_the_storm 并注册 tick 与卸下回调', () => {
  const { captured } = loadScript(makeWind(0.5, 0));
  assert.equal(captured.itemId, 'cataclysm:essence_of_the_storm');
  assert.equal(typeof captured.curioTick, 'function');
  assert.equal(typeof captured.onUnequip, 'function');
});

test('视角在风向或风向 180° 的 45° 范围内触发，垂直风向不触发', () => {
  const wind = makeWind(0.5, 0);
  const { context } = loadScript(wind);

  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(0), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(44), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(46), wind), false);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(90), wind), false);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(180), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(136), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(134), wind), false);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(0), makeWind(0, 0)), false);
});

test('风向范围内给玩家附加移速 +50% 与弹射物速度 +50%', () => {
  const { captured } = loadScript(makeWind(0.5, 0));
  const player = makePlayer(0);
  const stack = makeStack();

  captured.curioTick({ entity: () => player }, stack);

  const speed = player.attributes['minecraft:generic.movement_speed'].getModifier(SPEED_UUID);
  const arrow = player.attributes['attributeslib:arrow_velocity'].getModifier(ARROW_UUID);
  assert.equal(speed.amount, 0.5);
  assert.equal(speed.operation, 'MULTIPLY_TOTAL');
  assert.equal(arrow.amount, 0.5);
  assert.equal(arrow.operation, 'MULTIPLY_TOTAL');
});

test('视角脱离风向时收回两条属性', () => {
  const { captured, windState } = loadScript(makeWind(0.5, 0));
  const player = makePlayer(0);
  const stack = makeStack();

  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 1);
  assert.equal(player.attributes['attributeslib:arrow_velocity'].modifiers.size, 1);

  // 玩家仍朝南，把风改成正东，视角与风向超过 45°
  windState.current = makeWind(0.5, 90);
  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 0);
  assert.equal(player.attributes['attributeslib:arrow_velocity'].modifiers.size, 0);
});

test('持续处于风向范围不重复提示，离开后再次进入会重新提示', () => {
  const { captured, windState } = loadScript(makeWind(0.5, 0));
  const player = makePlayer(0);
  const stack = makeStack();

  captured.curioTick({ entity: () => player }, stack);
  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.messages.length, 0);
  assert.equal(player.statusMessages.length, 1);
  assert.match(player.statusMessages[0], /风向加成生效/);

  windState.current = makeWind(0.5, 90);
  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.statusMessages.length, 1);

  windState.current = makeWind(0.5, 0);
  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.statusMessages.length, 2);
});

test('卸下时收回属性并清理激活标记', () => {
  const { captured } = loadScript(makeWind(0.5, 0));
  const player = makePlayer(0);
  const stack = makeStack();

  captured.curioTick({ entity: () => player }, stack);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 1);

  captured.onUnequip({ entity: () => player }, stack, null);
  assert.equal(player.attributes['minecraft:generic.movement_speed'].modifiers.size, 0);
  assert.equal(player.attributes['attributeslib:arrow_velocity'].modifiers.size, 0);
  assert.equal(stack.nbt.getBoolean('EssenceStormBuffActive'), false);
});
