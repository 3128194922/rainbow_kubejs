// 运行真实后室事件框架与「精神污染」实现；替身仅覆盖调度、Dyeing 屏幕覆盖层接口与维度状态，不代表 Minecraft/Rhino 实测。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const frameworkPath = path.join(root, 'server_scripts', 'backroom', 'events', 'main.js');
const mentalPath = path.join(root, 'server_scripts', 'backroom', 'events', 'mental_pollution.js');
const configPath = path.join(root, 'config', 'backroom', 'events.json');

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

function harness(options = {}) {
  const h = { tick: 0, players: [], runs: new Map(), screens: [], removed: [], tells: [], logs: [], callbacks: {} };
  const level = h.level = {
    dimension: options.dimension || 'backroomroguelike:backroom',
    persistentData: new Tag(),
    isClientSide: () => false,
    getTime: () => h.tick,
    get players() { return h.players; }
  };
  h.makePlayer = (uuid) => ({
    uuid: uuid, alive: true, creative: false, spectator: false,
    isAlive() { return this.alive; },
    isCreative() { return this.creative; },
    isSpectator() { return this.spectator; },
    getLevel: () => level,
    tell: message => h.tells.push(String(message))
  });
  const mathStub = Object.create(Math);
  mathStub.random = () => 0;
  const context = {
    console: { log: value => h.logs.push(String(value)) },
    Date: { now: () => 1000000 },
    Math: mathStub,
    Number, String, Array, Object, Boolean, JSON, Error,
    global: {},
    CompoundTag: Tag,
    JsonIO: { read: () => JSON.parse(fs.readFileSync(configPath, 'utf8')) },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: { isExtracting: () => false },
    Dyeing: options.dyeing === false ? null : {
      screen: (targetLevel, uuid, args) => { h.screens.push({ level: targetLevel, uuid: String(uuid), args: args }); },
      removeScreen: (targetLevel, uuid, id) => { h.removed.push({ level: targetLevel, uuid: String(uuid), id: String(id) }); return true; }
    },
    PlayerEvents: {
      // 框架与事件实现都会注册 PlayerEvents.tick，必须全部保留。
      tick: callback => { if (!h.callbacks.tick) h.callbacks.tick = []; h.callbacks.tick.push(callback); },
      loggedOut: callback => { h.callbacks.logout = callback; }
    }
  };
  h.context = context;
  h.load = () => {
    vm.runInNewContext(fs.readFileSync(frameworkPath, 'utf8'), context, { filename: frameworkPath });
    vm.runInNewContext(fs.readFileSync(mentalPath, 'utf8'), context, { filename: mentalPath });
  };
  h.joinRun = (uuid) => {
    const owner = uuid || 'player-1';
    h.runs.set(owner, { enteredAt: 1, deadlineAt: 1200001, state: () => 'ACTIVE' });
    if (!h.players.some(player => player.uuid === owner)) h.players.push(h.makePlayer(owner));
  };
  // 每个游戏 tick 走 20 次玩家 tick，触发 20 tick 节流后的实际处理。
  h.step = (ticks = 1) => {
    for (let index = 0; index < ticks; index++) {
      h.tick += 1;
      for (let inner = 0; inner < 20; inner++) {
        for (let callback of h.callbacks.tick || []) {
          for (let player of h.players) callback({ player: player });
        }
      }
    }
  };
  h.state = () => {
    if (!level.persistentData.contains('rainbow_backroom_events')) {
      level.persistentData.put('rainbow_backroom_events', new Tag());
    }
    return level.persistentData.getCompound('rainbow_backroom_events');
  };
  h.setActive = id => h.state().putString('ActiveId', id);
  h.load();
  return h;
}

test('配置与注册：精神污染已配置且持续 600 tick', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const entry = config.events.find(item => item.id === 'mental_pollution');
  assert.ok(entry, '缺少 mental_pollution 配置');
  assert.equal(entry.enabled, true);
  assert.equal(entry.durationTicks, 600);
  assert.ok(entry.weight > 0);
  const h = harness();
  assert.ok(h.context.global.backroomEvents.mental_pollution, '事件未注册');
});

test('事件开始给后室玩家挂噪点覆盖层，到期后移除', () => {
  const h = harness();
  h.joinRun();
  for (let index = 0; index < 7000 && h.state().getString('ActiveId') === ''; index++) h.step(1);
  assert.equal(h.state().getString('ActiveId'), 'mental_pollution');
  assert.equal(h.screens.length, 1, '开始时应只挂一次覆盖层');
  const call = h.screens[0];
  assert.equal(call.uuid, 'player-1');
  assert.equal(call.args.id, 'backroom_mental_pollution');
  assert.equal(call.args.texture, 'rainbow:textures/uv/noise.png');
  assert.equal(call.args.type, 'noise');
  assert.equal(call.args.jitter_u, 1.0);
  assert.equal(call.args.jitter_v, 1.0);
  assert.equal(call.args.alpha, 0.9);
  assert.equal(call.args.alpha_min, 0.75);
  assert.equal(call.args.alpha_max, 1.0);
  assert.equal(call.args.period_frames, 12, 'period_frames 必须大于 1，避免逐帧高频闪烁');
  assert.equal(call.args.uv_scale_u, 12);
  assert.equal(call.args.uv_scale_v, 8);
  assert.equal(call.args.duration_ticks, 600, '开始阶段应使用配置时长写入 Dyeing 计时器');
  assert.ok(h.tells.some(text => text.includes('精神污染')));
  // 事件持续期间不重复挂载。
  h.step(200);
  assert.equal(h.screens.length, 1, '生效期间不应重复挂载');
  // 到期后移除并广播。
  h.step(400);
  assert.equal(h.state().getString('ActiveId'), '');
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === 'backroom_mental_pollution'));
  assert.ok(h.tells.some(text => text.includes('视野恢复')));
});

test('事件未生效时不会挂载，并清理残留覆盖层', () => {
  const h = harness();
  h.joinRun();
  h.step(40);
  assert.equal(h.screens.length, 0);
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === 'backroom_mental_pollution'),
    '未生效时应清理残留覆盖层');
});

test('事件生效期间新进入后室的玩家会被补挂覆盖层', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.step(21);
  assert.ok(h.screens.some(item => item.uuid === 'player-1'));
  const before = h.screens.length;
  h.joinRun('player-2');
  h.step(21);
  assert.ok(h.screens.some(item => item.uuid === 'player-2'), '新玩家应在 tick 同步时补挂');
  assert.ok(h.screens.length > before);
});

test('离开后室维度或 Dyeing 缺失时行为正确', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.step(21);
  assert.equal(h.screens.length, 1);
  h.level.dimension = 'minecraft:overworld';
  h.step(21);
  assert.ok(h.removed.some(item => item.uuid === 'player-1'), '离开后室应移除覆盖层');

  const noDyeing = harness({ dyeing: false });
  noDyeing.joinRun();
  noDyeing.step(6100);
  assert.equal(noDyeing.state().getString('ActiveId'), '', 'Dyeing 缺失时事件不应触发');
  assert.equal(noDyeing.screens.length, 0);
});
