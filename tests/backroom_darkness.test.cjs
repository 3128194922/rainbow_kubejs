// 运行真实后室黑暗机制脚本；替身仅覆盖 tick、光照、事件状态与伤害接口，不代表 Minecraft/Rhino 实测。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'server_scripts', 'backroom', 'darkness.js');

function harness(options = {}) {
  const h = {
    light: options.light == null ? 0 : options.light,
    activeEventId: options.event == null ? 'power_outage' : options.event,
    sounds: [], attacks: [], runs: new Map(), logs: [], callbacks: {}, lightPositions: []
  };
  const level = h.level = {
    dimension: options.dimension || 'backroomroguelike:backroom',
    isClientSide: () => options.clientSide === true,
    getBrightness: (layer, pos) => { h.lightPositions.push({ layer, pos }); return h.light; },
    playSound: (...args) => { h.sounds.push(args); }
  };
  h.player = {
    uuid: 'player-1', x: 8.4, y: -63, z: 8.4, alive: true, creative: false, spectator: false, maxHealth: 20,
    isAlive() { return this.alive; },
    isCreative() { return this.creative; },
    isSpectator() { return this.spectator; },
    getMaxHealth() { return this.maxHealth; },
    getX() { return this.x; },
    getY() { return this.y; },
    getZ() { return this.z; },
    getLevel: () => level,
    damageSources: () => ({ magic: () => 'magic' }),
    attack: (source, amount) => { h.attacks.push({ source, amount }); return true; }
  };
  const context = {
    console: { log: value => h.logs.push(String(value)) },
    Date: { now: () => 1000000 },
    Number, String, Array, Object, Boolean, JSON, Error,
    BlockPos: function BlockPos(x, y, z) { this.x = x; this.y = y; this.z = z; },
    LightLayer: { BLOCK: 'BLOCK' },
    // 事件框架写在维度 persistentData 的状态；这里只需提供 ActiveId。
    backroomEventState: () => ({ getString: key => (key === 'ActiveId' ? h.activeEventId : '') }),
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    PlayerEvents: {
      tick: callback => { h.callbacks.tick = callback; },
      loggedOut: callback => { h.callbacks.logout = callback; }
    }
  };
  h.context = context;
  vm.runInNewContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  h.joinRun = () => h.runs.set('player-1', { state: () => 'ACTIVE' });
  h.step = (ticks = 1) => {
    for (let index = 0; index < ticks; index++) {
      if (h.callbacks.tick) h.callbacks.tick({ player: h.player });
    }
  };
  return h;
}

test('熄灯事件生效且亮度 ≤ 2 时每秒播放 voice.man 并造成最大生命值 10% 的伤害', () => {
  const h = harness({ light: 2 });
  h.joinRun();
  h.step(19);
  assert.equal(h.attacks.length, 0, '未满 20 tick 不应触发');
  assert.equal(h.sounds.length, 0);
  h.step(1);
  assert.equal(h.attacks.length, 1, '满 1 秒应触发一次');
  assert.equal(h.attacks[0].amount, 2, '20 最大生命值的 10% 应为 2');
  assert.equal(h.attacks[0].source, 'magic');
  assert.equal(h.sounds.length, 1);
  assert.equal(h.sounds[0][4], 'rainbow:voice.man');
  assert.equal(h.sounds[0][1], 8.4);
  assert.equal(h.sounds[0][2], -63);
  assert.equal(h.sounds[0][3], 8.4);
  assert.equal(h.lightPositions[0].layer, 'BLOCK');
  assert.equal(h.lightPositions[0].pos.x, 8);
  assert.equal(h.lightPositions[0].pos.y, -63);
  assert.equal(h.lightPositions[0].pos.z, 8);
  h.step(20);
  assert.equal(h.attacks.length, 2, '持续黑暗中每秒继续触发');
});

test('亮度 > 2 不触发（阈值 2 边界）', () => {
  const h = harness({ light: 3 });
  h.joinRun();
  h.step(100);
  assert.equal(h.attacks.length, 0);
  assert.equal(h.sounds.length, 0);
});

test('先判定随机事件：非熄灯事件或未生效时即使亮度 0 也不触发，且不读取亮度', () => {
  const none = harness({ light: 0, event: '' });
  none.joinRun();
  none.step(40);
  assert.equal(none.attacks.length, 0);
  assert.equal(none.lightPositions.length, 0, '事件未生效时不应再判亮度');

  const other = harness({ light: 0, event: 'mental_pollution' });
  other.joinRun();
  other.step(40);
  assert.equal(other.attacks.length, 0);
  assert.equal(other.lightPositions.length, 0, '非熄灯事件不应再判亮度');
});

test('创造、旁观、死亡、客户端、其他维度、无本局都不触发', () => {
  const creative = harness({ light: 0 });
  creative.joinRun();
  creative.player.creative = true;
  creative.step(40);
  assert.equal(creative.attacks.length, 0);

  const spectator = harness({ light: 0 });
  spectator.joinRun();
  spectator.player.spectator = true;
  spectator.step(40);
  assert.equal(spectator.attacks.length, 0);

  const dead = harness({ light: 0 });
  dead.joinRun();
  dead.player.alive = false;
  dead.step(40);
  assert.equal(dead.attacks.length, 0);

  const client = harness({ light: 0, clientSide: true });
  client.joinRun();
  client.step(40);
  assert.equal(client.attacks.length, 0);

  const other = harness({ light: 0, dimension: 'minecraft:overworld' });
  other.joinRun();
  other.step(40);
  assert.equal(other.attacks.length, 0);

  const noRun = harness({ light: 0 });
  noRun.step(40);
  assert.equal(noRun.attacks.length, 0);
});

test('伤害按最大生命值比例计算，非固定 2 点', () => {
  const h = harness({ light: 0 });
  h.player.maxHealth = 40;
  h.joinRun();
  h.step(20);
  assert.equal(h.attacks.length, 1);
  assert.equal(h.attacks[0].amount, 4);
});

test('掉线后清理该玩家 tick 计数', () => {
  const h = harness({ light: 0 });
  h.joinRun();
  h.step(10);
  h.callbacks.logout({ player: h.player });
  h.step(19);
  assert.equal(h.attacks.length, 0, '计数器已清零，需重新累计 20 tick');
  h.step(1);
  assert.equal(h.attacks.length, 1);
});
