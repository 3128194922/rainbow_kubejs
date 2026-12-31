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
const OVERLAY_ID = 'backroom_mental_pollution';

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
  const h = {
    tick: 0, players: [], runs: new Map(), screens: [], removed: [], tells: [], logs: [],
    callbacks: { tick: [], loggedOut: [], loggedIn: [], respawned: [] },
    activeScreens: new Map()
  };
  const level = h.level = {
    dimension: options.dimension || 'backroomroguelike:backroom',
    persistentData: new Tag(),
    isClientSide: () => false,
    getTime: () => h.tick,
    get players() { return h.players; },
    getServer: () => ({ overworld: () => ({ getGameTime: () => h.tick }) })
  };
  h.makePlayer = (uuid) => {
    const player = {
      uuid: uuid, alive: true, creative: false, spectator: false,
      isAlive() { return this.alive; },
      isCreative() { return this.creative; },
      isSpectator() { return this.spectator; },
      getLevel: () => level,
      tell: message => h.tells.push(String(message))
    };
    return player;
  };
  const mathStub = Object.create(Math);
  mathStub.random = () => 0;
  const config = options.config || JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const key = (uuid, id) => String(uuid) + '|' + String(id);
  const buildContext = () => ({
    console: { log: value => h.logs.push(String(value)) },
    Date: { now: () => 1000000 },
    Math: mathStub,
    Number, String, Array, Object, Boolean, JSON, Error,
    global: {},
    CompoundTag: Tag,
    JsonIO: { read: () => config },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: { isExtracting: () => false },
    Dyeing: options.dyeing === false ? null : {
      screen: (targetLevel, uuid, args) => {
        h.screens.push({ level: targetLevel, uuid: String(uuid), args: args });
        h.activeScreens.set(key(uuid, args.id), args);
      },
      removeScreen: (targetLevel, uuid, id) => {
        h.removed.push({ level: targetLevel, uuid: String(uuid), id: String(id) });
        return h.activeScreens.delete(key(uuid, id));
      },
      hasScreen: (targetLevel, uuid, id) => h.activeScreens.has(key(uuid, id))
    },
    PlayerEvents: {
      // 框架与事件实现都会注册 PlayerEvents.tick，必须全部保留。
      tick: callback => { h.callbacks.tick.push(callback); },
      loggedOut: callback => { h.callbacks.loggedOut.push(callback); },
      loggedIn: callback => { h.callbacks.loggedIn.push(callback); },
      respawned: callback => { h.callbacks.respawned.push(callback); }
    }
  });
  h.context = buildContext();
  h.load = () => {
    h.callbacks.tick = [];
    h.callbacks.loggedOut = [];
    h.callbacks.loggedIn = [];
    h.callbacks.respawned = [];
    vm.runInNewContext(fs.readFileSync(frameworkPath, 'utf8'), h.context, { filename: frameworkPath });
    vm.runInNewContext(fs.readFileSync(mentalPath, 'utf8'), h.context, { filename: mentalPath });
  };
  // 模拟 /reload：重建脚本全局作用域（清空 JS 缓存），共享的服务端数据与 Dyeing 记录保留。
  h.reloadScripts = () => {
    h.context = buildContext();
    h.load();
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
        for (let callback of h.callbacks.tick) {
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
  h.emit = (name, event) => {
    for (let callback of h.callbacks[name] || []) callback(event);
  };
  h.mentalEntry = () => config.events.find(item => item.id === 'mental_pollution');
  h.mentalDef = () => h.context.global.backroomEvents.mental_pollution;
  h.startDirect = (durationOverride) => {
    const entry = h.mentalEntry();
    const ctx = {
      level: level, config: entry, params: entry.params, state: new Tag(),
      players: h.players, tick: h.tick
    };
    h.mentalDef().start(ctx);
    return ctx;
  };
  h.load();
  return h;
}

function cloneConfig() {
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

test('配置与注册：精神污染使用 noise_field 视觉配置，持续 600 tick，其他事件配置保留', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const entry = config.events.find(item => item.id === 'mental_pollution');
  assert.ok(entry, '缺少 mental_pollution 配置');
  assert.equal(entry.enabled, true);
  assert.equal(entry.durationTicks, 600);
  assert.ok(entry.weight > 0);
  assert.ok(entry.params && entry.params.visual, '缺少 params.visual');
  const visual = entry.params.visual;
  assert.equal(visual.type, 'noise_field');
  assert.equal(visual.mode, 'mixed');
  assert.equal(visual.space, 'view');
  assert.equal(visual.intensity, 0.75);
  assert.equal(visual.density, 0.3);
  assert.equal(visual.max_regions, 48);
  assert.equal(visual.fill_color, '#B63C3C');
  assert.equal(visual.edge_color, '#FF5454');
  assert.equal(visual.glow_color, '#FF2E2E');
  assert.equal(visual.displacement_strength, 0.15);
  assert.equal(visual.displacement_speed, 1.5);
  assert.equal(visual.pixel_scale, 6);
  assert.equal(visual.fade_in_ticks, 40);
  assert.equal(visual.fade_out_ticks, 40);

  assert.ok(config.events.some(item => item.id === 'power_outage'), '停电事件配置不受影响');
  assert.ok(config.events.some(item => item.id === 'password_failure'), '密码失效事件配置不受影响');
  const h = harness();
  assert.ok(h.context.global.backroomEvents.mental_pollution, '精神污染事件未注册');
});

test('事件开始按配置挂载 noise_field 覆盖层，持续期间不重复发送，到期后移除', () => {
  const h = harness();
  h.joinRun();
  for (let index = 0; index < 7000 && h.state().getString('ActiveId') === ''; index++) h.step(1);
  assert.equal(h.state().getString('ActiveId'), 'mental_pollution');
  assert.equal(h.screens.length, 1, '开始时应只挂一次覆盖层');
  const call = h.screens[0];
  assert.equal(call.uuid, 'player-1');
  assert.equal(call.args.id, OVERLAY_ID);
  assert.equal(call.args.type, 'noise_field');
  assert.equal(call.args.mode, 'mixed');
  assert.equal(call.args.space, 'view');
  assert.equal(call.args.intensity, 0.75);
  assert.equal(call.args.density, 0.3);
  assert.equal(call.args.max_regions, 48);
  assert.equal(call.args.fill_color, '#B63C3C');
  assert.equal(call.args.edge_color, '#FF5454');
  assert.equal(call.args.glow_color, '#FF2E2E');
  assert.equal(call.args.spark_color, '#FF4949');
  assert.equal(call.args.preview_color, '#7F2323');
  assert.equal(call.args.fill_opacity, 0.667);
  assert.equal(call.args.edge_opacity, 0.8);
  assert.equal(call.args.glow_intensity, 0.8);
  assert.equal(call.args.displacement_strength, 0.15);
  assert.equal(call.args.displacement_speed, 1.5);
  assert.equal(call.args.pixel_scale, 6);
  assert.equal(call.args.fade_in_ticks, 40);
  assert.equal(call.args.fade_out_ticks, 40);
  assert.equal(call.args.duration_ticks, 600, '开始阶段必须使用 ctx.config.durationTicks 写入计时器');
  assert.equal(call.args.texture, undefined, 'noise_field 不再需要旧版 texture 参数');
  assert.ok(h.tells.some(text => text.includes('精神污染')));
  // 事件持续期间不重复挂载，不刷新计时。
  h.step(200);
  assert.equal(h.screens.length, 1, '生效期间不应重复挂载');
  assert.equal(h.screens[0].args.duration_ticks, 600, '生效期间不应刷新持续时间');
  // 到期后移除并广播。
  h.step(400);
  assert.equal(h.state().getString('ActiveId'), '');
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === OVERLAY_ID));
  assert.ok(h.tells.some(text => text.includes('视野恢复')));
  assert.equal(h.activeScreens.size, 0, '到期后服务端覆盖层记录应移除');
});

test('params.visual 实际生效：自定义颜色/模式/时长/缺失字段兜底', () => {
  const custom = cloneConfig();
  const entry = custom.events.find(item => item.id === 'mental_pollution');
  entry.durationTicks = 750;
  entry.params.visual = { type: 'noise_field', mode: 'glitch', space: 'screen', fill_color: '#112233', density: 0.8, fade_in_ticks: 12 };
  const h = harness({ config: custom });
  h.joinRun();
  h.startDirect();
  assert.equal(h.screens.length, 1);
  const args = h.screens[0].args;
  assert.equal(args.duration_ticks, 750, '开始阶段读取配置时长');
  assert.equal(args.mode, 'glitch');
  assert.equal(args.space, 'screen');
  assert.equal(args.fill_color, '#112233');
  assert.equal(args.density, 0.8);
  assert.equal(args.fade_in_ticks, 12);
  // 未在 JSON 写的视觉字段由脚本默认值补全
  assert.equal(args.edge_color, '#FF5454');
  assert.equal(args.pixel_scale, 6);
  assert.equal(args.fade_out_ticks, 40);
  assert.equal(args.max_regions, 48);

  // params.visual 缺失时使用脚本内兜底视觉参数
  const missing = cloneConfig();
  const missingEntry = missing.events.find(item => item.id === 'mental_pollution');
  missingEntry.params = {};
  const fallback = harness({ config: missing });
  fallback.joinRun();
  fallback.startDirect();
  assert.equal(fallback.screens.length, 1);
  const fallbackArgs = fallback.screens[0].args;
  assert.equal(fallbackArgs.type, 'noise_field');
  assert.equal(fallbackArgs.mode, 'mixed');
  assert.equal(fallbackArgs.space, 'view');
  assert.equal(fallbackArgs.fill_color, '#B63C3C');
  assert.equal(fallbackArgs.duration_ticks, 600);

  // 配置含非法值时交给 Dyeing 做范围/类型保护，脚本仍传递该值（不崩溃）
  const invalid = cloneConfig();
  const invalidEntry = invalid.events.find(item => item.id === 'mental_pollution');
  invalidEntry.params.visual = { intensity: 'bad', density: -5, fill_color: 123 };
  const protectedRun = harness({ config: invalid });
  protectedRun.joinRun();
  protectedRun.startDirect();
  assert.equal(protectedRun.screens.length, 1);
  assert.equal(protectedRun.screens[0].args.type, 'noise_field');
  assert.equal(protectedRun.screens[0].args.duration_ticks, 600);
});

test('事件未生效时不会挂载，并清理残留覆盖层', () => {
  const h = harness();
  h.joinRun();
  h.step(40);
  assert.equal(h.screens.length, 0);
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === OVERLAY_ID),
    '未生效时应清理残留覆盖层');
});

test('事件生效期间新进入后室的玩家补挂覆盖层并使用实际剩余时长', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.step(21);
  assert.ok(h.screens.some(item => item.uuid === 'player-1'));
  assert.equal(h.screens[0].args.duration_ticks, 599, '补挂使用剩余事件时长');
  const before = h.screens.length;
  h.step(100);
  h.state().putLong('ActiveEndTick', Number(h.state().getLong('ActiveEndTick')));
  h.joinRun('player-2');
  h.step(21);
  const second = h.screens.find(item => item.uuid === 'player-2');
  assert.ok(second, '新玩家应在 tick 同步时补挂');
  assert.ok(h.screens.length > before);
  assert.ok(second.args.duration_ticks > 0 && second.args.duration_ticks < 599,
    '中途加入应使用事件实际剩余时间: ' + second.args.duration_ticks);
  assert.ok(second.args.duration_ticks <= 500, '不应重新刷新为完整时长: ' + second.args.duration_ticks);
  // 补挂后继续 tick 不重复发送
  const afterJoin = h.screens.length;
  h.step(60);
  assert.equal(h.screens.length, afterJoin, '已挂载玩家不应重复发送');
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
  assert.equal(h.activeScreens.size, 0, '离开维度后无残留记录');

  const noDyeing = harness({ dyeing: false });
  noDyeing.joinRun();
  noDyeing.step(6100);
  assert.equal(noDyeing.state().getString('ActiveId'), '', 'Dyeing 缺失时事件不应触发');
  assert.equal(noDyeing.screens.length, 0);
});

test('手动停止立即移除覆盖层并清理缓存', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.step(21);
  assert.equal(h.screens.length, 1);
  h.mentalDef().stop({
    level: h.level, config: h.mentalEntry(), params: h.mentalEntry().params,
    state: new Tag(), players: h.players, tick: h.tick
  }, '手动停止');
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === OVERLAY_ID), 'stop 应移除覆盖层');
  assert.equal(h.activeScreens.size, 0, 'stop 后无残留');
  // 真实框架在 stop 之后会清空 ActiveId
  h.setActive('');
  h.step(40);
  assert.equal(h.screens.length, 1, '停止后不应重新挂载');
});

test('死亡清理覆盖层，重生后按剩余时间补挂且不刷新事件终点', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.joinRun('player-2');
  h.step(21);
  assert.equal(h.screens.length, 2);
  const endTickBefore = Number(h.state().getLong('ActiveEndTick'));

  const p1 = h.players.find(player => player.uuid === 'player-1');
  const p2 = h.players.find(player => player.uuid === 'player-2');
  p1.alive = false;
  h.step(21);
  assert.ok(h.removed.some(item => item.uuid === 'player-1'), '死亡玩家应移除覆盖层');
  assert.ok(!h.activeScreens.has('player-1|' + OVERLAY_ID), '死亡后服务端无残留');
  assert.ok(h.activeScreens.has('player-2|' + OVERLAY_ID), '其他玩家不受影响');

  p1.alive = true;
  h.emit('respawned', { player: p1 });
  const beforeRespawn = h.screens.length;
  h.step(21);
  const respawnCall = h.screens.slice(beforeRespawn).find(item => item.uuid === 'player-1');
  assert.ok(respawnCall, '重生后应补挂覆盖层');
  assert.ok(respawnCall.args.duration_ticks > 0 && respawnCall.args.duration_ticks < 600,
    '重生补挂应使用剩余时间: ' + respawnCall.args.duration_ticks);
  assert.equal(Number(h.state().getLong('ActiveEndTick')), endTickBefore, '重生不应刷新事件终点');
});

test('退出重连与脚本重载缓存丢失：接管已有覆盖层，不重复发送、不刷新计时', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 600);
  h.joinRun('player-1');
  h.step(21);
  assert.equal(h.screens.length, 1);
  const originalArgs = h.screens[0].args;
  const originalDuration = originalArgs.duration_ticks;

  const player = h.players[0];
  // 退出/重连触发 loggedOut + loggedIn，清空 JS 里的 applied 缓存；服务端/客户端覆盖层仍在
  h.emit('loggedOut', { player: player });
  h.emit('loggedIn', { player: player });
  h.step(21);
  assert.equal(h.screens.length, 1, '已有覆盖层应直接接管，不重复发送完整配置');
  assert.equal(h.activeScreens.get('player-1|' + OVERLAY_ID), originalArgs, '覆盖层参数与计时不被刷新');

  // 模拟 /reload：重新执行脚本后 JS 缓存为空，但服务端数据仍在
  h.reloadScripts();
  h.step(21);
  assert.equal(h.screens.length, 1, '脚本重载后应通过 hasScreen 接管已有覆盖层');
  assert.equal(h.activeScreens.get('player-1|' + OVERLAY_ID).duration_ticks, originalDuration, '重载不刷新计时');

  // 事件结束后重连：应清理服务端残留
  h.setActive('');
  h.emit('loggedOut', { player: player });
  h.emit('loggedIn', { player: player });
  h.step(21);
  assert.ok(!h.activeScreens.has('player-1|' + OVERLAY_ID), '事件结束后重连应清理残留覆盖层');
  assert.ok(h.removed.some(item => item.uuid === 'player-1' && item.id === OVERLAY_ID));
});

test('计时器兜底：开始与各类补挂始终写入正数 duration_ticks', () => {
  const h = harness();
  h.setActive('mental_pollution');
  h.state().putLong('ActiveEndTick', h.tick + 900);
  h.joinRun('player-1');
  h.step(21);
  assert.equal(h.screens.length, 1);
  assert.ok(Number.isFinite(h.screens[0].args.duration_ticks));
  assert.ok(h.screens[0].args.duration_ticks > 0, '正常补挂写入正数时长');
  // 剩余时间为 0/负（时钟边界）时兜底至少 1 tick：清掉已有记录后直接驱动玩家 tick 同步
  h.state().putLong('ActiveEndTick', h.tick);
  h.joinRun('player-2');
  const player2 = h.players.find(item => item.uuid === 'player-2');
  const mentalTick = h.callbacks.tick[h.callbacks.tick.length - 1];
  for (let inner = 0; inner < 20; inner++) mentalTick({ player: player2 });
  const last = h.screens[h.screens.length - 1];
  assert.equal(h.screens.length, 2, '边界剩余时间的新玩家应被补挂');
  assert.ok(Number.isFinite(last.args.duration_ticks));
  assert.ok(last.args.duration_ticks >= 1, '剩余时间兜底至少 1 tick: ' + last.args.duration_ticks);

  const started = harness();
  started.joinRun();
  started.mentalDef().start({
    level: started.level, config: { durationTicks: 0, params: started.mentalEntry().params },
    params: started.mentalEntry().params, state: new Tag(), players: started.players, tick: 0
  });
  assert.equal(started.screens.length, 1);
  assert.ok(started.screens[0].args.duration_ticks >= 1, '非法配置时长应回退到默认值');
});
