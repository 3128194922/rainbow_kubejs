// 执行真实风暴精华主动技能脚本，验证风向锁定、冷却和客户端侧保护。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'server_scripts', 'essence_of_the_storm', 'skill.js');

function makePlayer(options = {}) {
  const cooldowns = new Map();
  return {
    yaw: options.yaw == null ? 45 : options.yaw,
    level: {
      isClientSide: () => options.clientSide === true,
      getTime: () => 1234,
    },
    cooldowns: {
      isOnCooldown(id) {
        return cooldowns.has(String(id));
      },
      addCooldown(id, ticks) {
        cooldowns.set(String(id), ticks);
      },
      remaining(id) {
        return cooldowns.get(String(id)) || 0;
      },
    },
    statusMessages: [],
    setStatusMessage(message) {
      this.statusMessages.push(message);
    },
  };
}

function loadScript(options = {}) {
  const captured = { itemId: null, handler: null };
  const calls = {
    pushDirection: [],
    tick: 0,
    sync: [],
  };
  const snapshot = { directionDegrees: () => 45 };
  const level = options.level || { isClientSide: () => false, getTime: () => 1234 };

  const windData = {
    commandPushDirection(degrees, gameTime) {
      calls.pushDirection.push([degrees, gameTime]);
    },
    tick(targetLevel) {
      calls.tick++;
      assert.equal(targetLevel, level);
    },
  };

  const context = vm.createContext({
    console,
    registerSkill(itemId, handler) {
      captured.itemId = itemId;
      captured.handler = handler;
    },
    LivingWindSavedData: options.missingWind ? null : { get: () => windData },
    LivingWindApi: options.missingWind ? null : { get: () => snapshot },
    LivingWindNetworking: options.missingWind ? null : {
      sendToLevel(targetLevel, payload) {
        calls.sync.push([targetLevel, payload]);
      },
    },
  });

  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  return { captured, calls, level };
}

test('风暴精华注册到 Skillwheel，并把视角 yaw 写入风向', () => {
  const { captured, calls, level } = loadScript();
  assert.equal(captured.itemId, 'cataclysm:essence_of_the_storm');
  assert.equal(typeof captured.handler, 'function');

  const player = makePlayer({ yaw: 135 });
  player.level = level;
  captured.handler({}, player, {}, false, 0, false);

  assert.deepEqual(calls.pushDirection, [[135, 1234]]);
  assert.equal(calls.tick, 1);
  assert.equal(calls.sync.length, 1);
  assert.equal(calls.sync[0][0], level);
  assert.equal(player.cooldowns.remaining('cataclysm:essence_of_the_storm'), 600);
  assert.match(player.statusMessages[0], /风向已锁定/);
});

test('冷却期间重复触发不会再次改变风向', () => {
  const { captured, calls, level } = loadScript();
  const player = makePlayer();
  player.level = level;

  captured.handler({}, player, {}, false, 0, false);
  captured.handler({}, player, {}, false, 0, false);

  assert.equal(calls.pushDirection.length, 1);
  assert.equal(player.statusMessages.length, 1);
});

test('客户端侧不执行风向修改', () => {
  const { captured, calls } = loadScript();
  const player = makePlayer({ clientSide: true });

  captured.handler({}, player, {}, false, 0, false);
  assert.equal(calls.pushDirection.length, 0);
  assert.equal(player.statusMessages.length, 0);
});

test('缺少 Living Wind 时提示而不是抛错', () => {
  const { captured } = loadScript({ missingWind: true });
  const player = makePlayer();

  captured.handler({}, player, {}, false, 0, false);
  assert.equal(player.statusMessages.length, 1);
  assert.match(player.statusMessages[0], /未找到 Living Wind/);
});

test('风暴精华已加入 Curios 头部与 Skillwheel 标签', () => {
  const tags = new Map();
  const context = vm.createContext({
    ServerEvents: {
      tags(type, callback) {
        assert.equal(type, 'item');
        callback({
          add(tag, items) {
            const list = tags.get(tag) || [];
            list.push(...items);
            tags.set(tag, list);
          },
        });
      },
    },
  });
  const tagScript = path.join(__dirname, '..', 'server_scripts', 'essence_of_the_storm', 'main.js');
  vm.runInContext(fs.readFileSync(tagScript, 'utf8'), context, { filename: tagScript });

  assert.deepEqual(tags.get('curios:head'), ['cataclysm:essence_of_the_storm']);
  assert.deepEqual(tags.get('skillwheel:skills'), ['cataclysm:essence_of_the_storm']);
  assert.deepEqual(tags.get('skillwheel:skills_ui'), ['cataclysm:essence_of_the_storm']);
});
