// 运行真实后室事件框架与快捷指令实现；替身仅覆盖 Brigadier 命令树、维度状态与事件定义，不代表 Minecraft/Rhino 实测。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const frameworkPath = path.join(root, 'server_scripts', 'backroom', 'events', 'main.js');
const commandPath = path.join(root, 'server_scripts', 'backroom', 'events', 'command.js');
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

function node(name, kind) {
  const n = { name, kind, children: [], requiresFn: null, execFn: null, suggestsFn: null };
  n.requires = fn => { n.requiresFn = fn; return n; };
  n.then = child => { n.children.push(child); return n; };
  n.executes = fn => { n.execFn = fn; return n; };
  n.suggests = fn => { n.suggestsFn = fn; return n; };
  return n;
}

function harness(options = {}) {
  const h = { tick: 1000, players: [], runs: new Map(), started: [], stopped: [], success: [], failure: [], logs: [], rootCommand: null };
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
    getLevel: () => level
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
    Component: { literal: text => ({ text: String(text) }) },
    JsonIO: { read: () => JSON.parse(fs.readFileSync(configPath, 'utf8')) },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: { isExtracting: () => false },
    PlayerEvents: {
      tick: callback => { if (!h.callbacks.tick) h.callbacks.tick = []; h.callbacks.tick.push(callback); },
      loggedOut: () => {}
    },
    ServerEvents: {
      commandRegistry: callback => {
        const event = {
          register: command => { h.rootCommand = command; return command; },
          commands: {
            literal: name => node(name, 'literal'),
            argument: (name, type) => node(name, 'argument')
          },
          arguments: {
            STRING: {
              create: () => 'string',
              getResult: (ctx, name) => ctx.args[name]
            }
          }
        };
        callback(event);
      }
    }
  };
  h.callbacks = {};
  h.context = context;
  h.load = () => {
    vm.runInNewContext(fs.readFileSync(frameworkPath, 'utf8'), context, { filename: frameworkPath });
    vm.runInNewContext(fs.readFileSync(commandPath, 'utf8'), context, { filename: commandPath });
    for (let id of ['power_outage', 'password_failure', 'mental_pollution']) {
      context.global.backroomEvents[id] = {
        id: id,
        durationTicks: 100,
        start: () => { h.started.push(id); },
        stop: (ctx, reason) => { h.stopped.push(id + ':' + reason); return true; }
      };
    }
  };
  h.joinRun = () => {
    h.runs.set('player-1', { enteredAt: 1, deadlineAt: 1200001, state: () => 'ACTIVE' });
    h.players.push(h.makePlayer('player-1'));
  };
  h.state = () => {
    if (!level.persistentData.contains('rainbow_backroom_events')) {
      level.persistentData.put('rainbow_backroom_events', new Tag());
    }
    return level.persistentData.getCompound('rainbow_backroom_events');
  };
  h.source = (permission) => ({
    permission: permission == null ? 2 : permission,
    hasPermission(required) { return this.permission >= required; },
    getServer() { return { getAllLevels: () => [level] }; },
    sendSuccess(component) { h.success.push(String(component.text)); },
    sendFailure(component) { h.failure.push(String(component.text)); }
  });
  // 沿 Brigadier 替身树匹配参数并执行最末节点。
  h.run = (args, source) => {
    let current = h.rootCommand;
    const parsed = {};
    for (let arg of args) {
      const next = current.children.find(child => child.kind === 'literal' && child.name === arg)
        || current.children.find(child => child.kind === 'argument');
      if (next == null) throw new Error('命令节点不存在: ' + args.join(' '));
      if (next.kind === 'argument') parsed[next.name] = arg;
      current = next;
    }
    if (current.execFn == null) throw new Error('命令节点没有 executes: ' + args.join(' '));
    return current.execFn({ source: source || h.source(2), args: parsed });
  };
  h.findNode = (args) => {
    let current = h.rootCommand;
    for (let arg of args) {
      const next = current.children.find(child => child.kind === 'literal' && child.name === arg)
        || current.children.find(child => child.kind === 'argument');
      if (next == null) return null;
      current = next;
    }
    return current;
  };
  h.load();
  return h;
}

test('注册 backroomevent 命令树：list / random / stop / start <id> 且需要权限 2', () => {
  const h = harness();
  assert.ok(h.rootCommand, '命令未注册');
  assert.equal(h.rootCommand.name, 'backroomevent');
  const names = h.rootCommand.children.map(child => child.name).sort();
  assert.deepEqual(names, ['list', 'random', 'start', 'stop']);
  const startNode = h.findNode(['start']);
  assert.ok(startNode.children.some(child => child.kind === 'argument' && child.name === 'id'));
  const idNode = h.findNode(['start', 'power_outage']);
  assert.ok(idNode.suggestsFn, 'start id 缺少补全');
  const suggestions = [];
  const builder = { suggest: value => suggestions.push(value), buildFuture: () => 'future' };
  assert.equal(idNode.suggestsFn({}, builder), 'future');
  assert.deepEqual(suggestions, ['power_outage', 'password_failure', 'mental_pollution']);
  assert.equal(h.rootCommand.requiresFn(h.source(2)), true);
  assert.equal(h.rootCommand.requiresFn(h.source(0)), false);
});

test('start <id> 立刻触发指定事件，忽略冷却', () => {
  const h = harness();
  h.joinRun();
  h.state().putLong('Cooldowns', 0);
  const result = h.run(['start', 'mental_pollution']);
  assert.equal(result, 1);
  assert.equal(h.state().getString('ActiveId'), 'mental_pollution');
  assert.equal(h.state().getLong('ActiveEndTick'), 1000 + 600);
  assert.deepEqual(h.started, ['mental_pollution']);
  assert.ok(h.success.some(text => text.includes('已触发后室事件：mental_pollution')));
  assert.equal(h.failure.length, 0);
});

test('start 未知 id、无有效本局、已有事件进行中时拒绝', () => {
  const h = harness();
  h.joinRun();
  assert.equal(h.run(['start', 'not_exists']), 0);
  assert.ok(h.failure.some(text => text.includes('配置里没有事件 not_exists')));
  assert.equal(h.state().getString('ActiveId'), '');

  const noRun = harness();
  assert.equal(noRun.run(['start', 'power_outage']), 0);
  assert.ok(noRun.failure.some(text => text.includes('没有处于有效本局的玩家')));
  assert.equal(noRun.state().getString('ActiveId'), '');

  const busy = harness();
  busy.joinRun();
  assert.equal(busy.run(['start', 'power_outage']), 1);
  assert.equal(busy.run(['start', 'mental_pollution']), 0);
  assert.ok(busy.failure.some(text => text.includes('当前已有事件进行中（power_outage）')));
  assert.equal(busy.state().getString('ActiveId'), 'power_outage');
});

test('random 按权重随机触发可用事件', () => {
  const h = harness();
  h.joinRun();
  assert.equal(h.run(['random']), 1);
  assert.equal(h.state().getString('ActiveId'), 'power_outage');
  assert.ok(h.success.some(text => text.includes('已随机触发后室事件：power_outage')));
});

test('stop 立刻结束当前事件', () => {
  const h = harness();
  h.joinRun();
  h.run(['start', 'power_outage']);
  assert.equal(h.run(['stop']), 1);
  assert.equal(h.state().getString('ActiveId'), '');
  assert.deepEqual(h.stopped, ['power_outage:指令结束']);
  assert.ok(h.success.some(text => text.includes('已结束后室事件：power_outage')));
  assert.equal(h.run(['stop']), 0);
  assert.ok(h.failure.some(text => text.includes('当前没有进行中的后室事件')));
});

test('list 输出事件 id 与当前事件状态', () => {
  const h = harness();
  h.joinRun();
  h.run(['list']);
  const joined = h.success.join('\n');
  assert.ok(joined.includes('power_outage'));
  assert.ok(joined.includes('password_failure'));
  assert.ok(joined.includes('mental_pollution'));
  assert.ok(joined.includes('当前事件：无'));
  h.success.length = 0;
  h.run(['start', 'password_failure']);
  h.run(['list']);
  assert.ok(h.success.join('\n').includes('生效中'));
});
