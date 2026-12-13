// 执行真实风暴精华脚本，验证风向夹角判定、动态属性与 update 刷新。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'startup_scripts', 'essence_of_the_storm', 'main.js');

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

function makePlayer(yawDegrees) {
  const radians = yawDegrees * Math.PI / 180;
  // Minecraft 水平朝向：yaw 0 = +Z，yaw 90 = -X
  const lookX = -Math.sin(radians);
  const lookZ = Math.cos(radians);
  return {
    level: { isClientSide: () => false },
    blockPosition: () => ({}),
    getLookAngle: () => ({
      x: () => lookX,
      z: () => lookZ,
    }),
  };
}

function loadScript(wind) {
  const captured = {
    itemId: null,
    capability: null,
    modifyAttribute: null,
    curioTick: null,
  };

  let builder = null;
  builder = new Proxy({}, {
    get(target, prop) {
      if (prop === 'then') return undefined;
      return (...args) => {
        if (prop === 'modifyAttribute') captured.modifyAttribute = args[0];
        if (prop === 'curioTick') captured.curioTick = args[0];
        if (prop === 'canUnequip') captured.canUnequip = args[0];
        return builder;
      };
    },
  });

  const context = vm.createContext({
    console,
    LivingWindApi: { getAt: () => wind },
    everyTicks: () => true,
    canUnequipNotOnCooldown: () => true,
    CuriosJSCapabilityBuilder: { create: () => builder },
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
  return { context, captured };
}

test('风暴精华挂到 cataclysm:essence_of_the_storm 并注册动态属性与 tick', () => {
  const { captured } = loadScript(makeWind(0.5, 0));
  assert.equal(captured.itemId, 'cataclysm:essence_of_the_storm');
  assert.equal(typeof captured.modifyAttribute, 'function');
  assert.equal(typeof captured.curioTick, 'function');
});

test('视角与风向夹角 ≤45° 判定为顺风，超过 45° 或逆风不触发', () => {
  const wind = makeWind(0.5, 0);
  const { context } = loadScript(wind);

  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(0), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(44), wind), true);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(46), wind), false);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(180), wind), false);
  assert.equal(context.essenceOfTheStormIsAligned(makePlayer(0), makeWind(0, 0)), false);
});

test('顺风时通过 Curios 属性附加移速 +10% 与弹射物速度 +10%', () => {
  const wind = makeWind(0.5, 0);
  const { captured } = loadScript(wind);
  const player = makePlayer(0);
  const modifiers = [];

  captured.modifyAttribute({
    slotContext: {
      identifier: () => 'head',
      entity: () => player,
    },
    modify: (...args) => modifiers.push(args),
  });

  assert.deepEqual(modifiers, [
    ['minecraft:generic.movement_speed', 'essence_of_the_storm_speed', 0.1, 'multiply_total'],
    ['attributeslib:arrow_velocity', 'essence_of_the_storm_arrow_velocity', 0.1, 'multiply_total'],
  ]);
});

test('非顺风或非 head 栏位不附加属性', () => {
  const wind = makeWind(0.5, 0);
  const { captured } = loadScript(wind);

  let modifiers = [];
  captured.modifyAttribute({
    slotContext: {
      identifier: () => 'head',
      entity: () => makePlayer(90),
    },
    modify: (...args) => modifiers.push(args),
  });
  assert.equal(modifiers.length, 0);

  modifiers = [];
  captured.modifyAttribute({
    slotContext: {
      identifier: () => 'charm',
      entity: () => makePlayer(0),
    },
    modify: (...args) => modifiers.push(args),
  });
  assert.equal(modifiers.length, 0);
});

test('curioTick 翻转 update 触发 Curios 重算', () => {
  const { captured } = loadScript(makeWind(0.5, 0));
  const stack = {
    nbt: {
      value: false,
      getBoolean() { return this.value; },
      putBoolean(key, value) {
        assert.equal(key, 'update');
        this.value = value;
      },
    },
  };

  captured.curioTick({ entity: () => makePlayer(0) }, stack);
  assert.equal(stack.nbt.value, true);
});
