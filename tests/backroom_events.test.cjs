// 运行真实后室事件框架与停电事件实现；替身仅覆盖调度、持久状态和世界方块接口，不代表 Minecraft/Rhino 实测。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const frameworkPath = path.join(root, 'server_scripts', 'backroom', 'events', 'main.js');
const outagePath = path.join(root, 'server_scripts', 'backroom', 'events', 'power_outage.js');
const configPath = path.join(root, 'config', 'backroom', 'events.json');
const startupPath = path.join(root, 'startup_scripts', 'backroom', 'item.js');
const tagPath = path.join(root, 'data', 'mutantmore', 'tags', 'blocks', 'unbreakable.json');

const LAMP_ON = 'rainbow:bedrock_sea_lantern';
const LAMP_OFF = 'rainbow:backroom_lamp_off';
const LAMP_POINTS = [[3, 3], [3, 11], [11, 3], [11, 11]];

class Tag {
  constructor() { this.values = new Map(); }
  contains(k) { return this.values.has(k); }
  getCompound(k) { return this.values.get(k) || new Tag(); }
  put(k, v) { this.values.set(k, v); }
  getString(k) { return this.values.get(k) || ''; }
  putString(k, v) { this.values.set(k, String(v)); }
  getLong(k) { return this.values.get(k) || 0; }
  putLong(k, v) { this.values.set(k, v); }
  getInt(k) { return this.values.get(k) || 0; }
  putInt(k, v) { this.values.set(k, v); }
  getBoolean(k) { return !!this.values.get(k); }
  putBoolean(k, v) { this.values.set(k, v); }
  remove(k) { this.values.delete(k); }
}

class BlockPos {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function harness(options = {}) {
  const h = { tick: 0, players: [], runs: new Map(), blocks: new Map(), sets: [], tells: [], logs: [], callbacks: {} };
  h.setBlock = (x, y, z, id) => h.blocks.set(`${x},${y},${z}`, id);
  const level = h.level = {
    dimension: 'backroomroguelike:backroom',
    persistentData: new Tag(),
    isClientSide: () => false,
    getTime: () => h.tick,
    getMinBuildHeight: () => -64,
    hasChunkAt: () => options.chunkLoaded !== false,
    get players() { return h.players; },
    getBlockState: pos => {
      const key = `${pos.x},${pos.y},${pos.z}`;
      // 本版本 getBlockState 返回 BlockState 包装：只有 getBlock()，没有 set()。
      return { getBlock() { return { id: h.blocks.get(key) }; } };
    },
    setBlock: (pos, state, flags) => {
      const key = `${pos.x},${pos.y},${pos.z}`;
      h.blocks.set(key, state.id);
      h.sets.push({ key, id: state.id, flags, tick: h.tick });
    }
  };
  h.player = {
    uuid: 'player-1', x: 8, z: 8, y: -63, alive: true, creative: false, spectator: false,
    isAlive() { return this.alive; },
    isCreative() { return this.creative; },
    isSpectator() { return this.spectator; },
    getX() { return this.x; },
    getY() { return this.y; },
    getZ() { return this.z; },
    getLevel: () => level,
    tell: message => h.tells.push(String(message)),
    playNotifySound: () => {}
  };
  const mathStub = Object.create(Math);
  mathStub.random = () => 0;
  const context = {
    console: { log: value => h.logs.push(String(value)) },
    Date: { now: () => 1000000 },
    Math: mathStub,
    Number, String, Array, Object, Boolean, JSON, Error,
    global: {},
    CompoundTag: Tag,
    BlockPos,
    JsonIO: { read: () => JSON.parse(fs.readFileSync(configPath, 'utf8')) },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: { isExtracting: () => options.extracting === true },
    ForgeRegistries: {
      BLOCKS: {
        containsKey: () => options.blockRegistered !== false,
        getKey: block => (block == null || block.id == null ? null : block.id),
        getValue: id => {
          const value = typeof id === 'string' ? id : id.id;
          return { id: value, defaultBlockState() { return { id: value }; } };
        }
      }
    },
    ResourceLocation: function ResourceLocation(id) { this.id = id; },
    PlayerEvents: {
      tick: callback => { h.callbacks.tick = callback; },
      loggedOut: callback => { h.callbacks.logout = callback; }
    }
  };
  h.context = context;
  h.load = () => {
    vm.runInNewContext(fs.readFileSync(frameworkPath, 'utf8'), context, { filename: frameworkPath });
    vm.runInNewContext(fs.readFileSync(outagePath, 'utf8'), context, { filename: outagePath });
  };
  h.joinRun = () => {
    h.runs.set('player-1', { enteredAt: 1, deadlineAt: 1200001, state: () => 'ACTIVE' });
    h.players.push(h.player);
  };
  // 每个游戏 tick 走 20 次玩家 tick，触发 20 tick 节流后的实际处理。
  h.step = (ticks = 1) => {
    for (let index = 0; index < ticks; index++) {
      h.tick += 1;
      for (let inner = 0; inner < 20; inner++) {
        if (h.players.length > 0 && h.callbacks.tick) h.callbacks.tick({ player: h.players[0] });
      }
    }
  };
  h.state = () => level.persistentData.getCompound('rainbow_backroom_events');
  h.lampIds = () => [...h.blocks.values()];
  h.load();
  return h;
}

// 铺玩家周围区块的 4 个固定灯位；房间地基压在 minBuildHeight，灯在 minBuildHeight + 5。
function fillLamps(h, radius = 12) {
  for (let chunkX = -radius; chunkX <= radius; chunkX++) {
    for (let chunkZ = -radius; chunkZ <= radius; chunkZ++) {
      for (const [pointX, pointZ] of LAMP_POINTS) {
        h.setBlock(chunkX * 16 + pointX, -64 + 5, chunkZ * 16 + pointZ, LAMP_ON);
      }
    }
  }
}

test('配置、实现与方块资源一致', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const startup = fs.readFileSync(startupPath, 'utf8');
  const tag = JSON.parse(fs.readFileSync(tagPath, 'utf8'));
  assert.ok(config.rollIntervalTicks >= 20);
  assert.equal(config.rollIntervalTicks, 6000, '判定间隔应为 5 分钟（6000 tick）');
  assert.equal(config.firstRollDelayTicks, 6000, '首次判定延迟应为 5 分钟（6000 tick）');
  const outage = config.events.find(entry => entry.id === 'power_outage');
  assert.ok(outage, '缺少 power_outage 配置');
  assert.equal(outage.durationTicks, 900);
  assert.ok(outage.params.chunksPerTick >= 1);
  assert.ok(startup.includes('rainbow:backroom_lamp_off'), 'startup 未注册熄灭灯方块');
  assert.ok(startup.includes('lightLevel(0.0)'), '熄灭灯方块必须不发光');
  assert.ok(tag.values.includes(LAMP_OFF), '熄灭灯方块未加入 mutantmore:unbreakable');
  assert.ok(tag.values.includes(LAMP_ON));
});

test('没有有效本局时不推进判定，进入本局后按首次延迟起步', () => {
  const h = harness();
  h.step(50);
  assert.equal(Number(h.state().getLong('NextRollTick')), 0);
  h.joinRun();
  h.step(5);
  assert.equal(Number(h.state().getLong('NextRollTick')), 51 + 6000);
  for (let index = 0; index < 7000 && h.state().getString('ActiveId') === ''; index++) h.step(1);
  assert.equal(h.state().getString('ActiveId'), 'power_outage');
});

test('停电按削峰逐区块熄灯，并保留应急灯', () => {
  const h = harness();
  fillLamps(h);
  h.joinRun();
  h.step(6100);
  assert.equal(h.state().getString('ActiveId'), 'power_outage');
  const perTick = new Map();
  for (const entry of h.sets) perTick.set(entry.tick, (perTick.get(entry.tick) || 0) + 1);
  assert.ok(h.sets.length > 0, '没有任何灯被改动');
  assert.ok(Math.max(...perTick.values()) <= 24 * 4, '单 tick 改动必须不超过 chunksPerTick × 4');
  const off = h.lampIds().filter(id => id === LAMP_OFF).length;
  const on = h.lampIds().filter(id => id === LAMP_ON).length;
  assert.ok(off > 0, '没有灯被熄灭');
  assert.ok(on > 0, '必须保留应急灯');
  assert.ok(h.tells.some(text => text.includes('电力中断')));
});

test('停电期间补扫是幂等的，新加载房间也会被熄灭', () => {
  const h = harness();
  fillLamps(h);
  h.joinRun();
  h.step(6100);
  h.step(200);
  const before = h.sets.length;
  h.step(200);
  assert.equal(h.sets.length, before, '已熄灭的灯不应重复 set');
  // 模拟停电期间新加载一座房间，补扫必须把它也熄灭（此时仍在 900 tick 持续期内）。
  h.setBlock(5 * 16 + 3, -64 + 5, 5 * 16 + 3, LAMP_ON);
  h.step(200);
  assert.equal(h.blocks.get(`${5 * 16 + 3},${-64 + 5},${5 * 16 + 3}`), LAMP_OFF);
});

test('到期后分帧收尾把所有灯恢复', () => {
  const h = harness();
  fillLamps(h, 6);
  h.joinRun();
  h.step(6100);
  assert.equal(h.state().getString('ActiveId'), 'power_outage');
  h.step(900);
  assert.equal(h.state().getString('ActiveId'), '');
  h.step(200);
  assert.equal(h.state().getString('PendingId'), '');
  assert.equal(h.lampIds().filter(id => id === LAMP_OFF).length, 0, '收尾后仍有灯未恢复');
  assert.ok(h.tells.some(text => text.includes('应急供电恢复')));
});

test('撤离中不触发判定，熄灭灯方块未注册时事件被跳过', () => {
  const extracting = harness({ extracting: true });
  extracting.joinRun();
  extracting.step(6100);
  assert.equal(extracting.state().getString('ActiveId'), '');

  const missing = harness({ blockRegistered: false });
  missing.joinRun();
  missing.step(6100);
  assert.equal(missing.state().getString('ActiveId'), '');
});
