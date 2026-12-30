const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const pagePath = path.resolve(root, '..', 'apricity', 'docker', 'panel.html');
const MODE_NAMES = ['§6末影箱转移', '§6物品栏转移', '§6背包转移', '§6背包代理', '§6物品栏代理', '§6末影箱代理'];
const MODE_DESCRIPTIONS = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5'];

class Pos {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  getX() { return this.x; }
  getY() { return this.y; }
  getZ() { return this.z; }
}

function makeStack(id) {
  return { id, isEmpty: () => id == null };
}

function serverHarness() {
  const sent = [];
  const logs = [];
  const handlers = {};
  let rightClickHandler = null;
  const store = {};

  const inventory = {
    slots: 27,
    stacks: new Array(27).fill(null).map(() => makeStack(null)),
    getStackInSlot(slot) { return this.stacks[slot]; },
    setStackInSlot(slot, stack) { this.stacks[slot] = stack; },
  };
  inventory.stacks[0] = makeStack('minecraft:stone');
  inventory.stacks[4] = makeStack('minecraft:dirt');

  const be = {
    persistentData: { mode: 1 },
    data: {},
    inventory,
    blockPos: new Pos(10, 64, 20),
    level: null,
  };

  const level = {
    isClientSide: () => false,
    getBlock(pos) {
      if (pos.x === 10 && pos.y === 64 && pos.z === 20) return { id: 'rainbow:docker' };
      if (pos.x === 11 && pos.y === 64 && pos.z === 20) return { id: 'minecraft:stone' };
      return { id: 'minecraft:air' };
    },
    getBlockEntity(pos) {
      if (pos.x === 10 && pos.y === 64 && pos.z === 20) return be;
      return null;
    },
    hasNeighborSignal: () => true,
    server: { getPlayerList: () => ({ getPlayer: uuid => (uuid === 'other-uuid' ? { getName: () => ({ getString: () => 'Alice' }) } : null) }) },
  };
  be.level = level;

  const player = {
    uuid: 'self-uuid',
    x: 10.5, y: 65, z: 20.5,
    level,
    server: level.server,
    getStringUuid: () => 'self-uuid',
    isCrouching: () => false,
    tell(message) { logs.push(String(message)); },
    sendData(channel, data) { sent.push({ channel, data }); },
  };

  const context = {
    global: { DOCKER_MODE_NAMES: MODE_NAMES, DOCKER_MODE_DESCRIPTIONS: MODE_DESCRIPTIONS },
    console: { log: message => logs.push(String(message)) },
    BlockPos: Pos,
    UUID: { fromString: value => String(value) },
    ItemStack: { EMPTY: makeStack(null) },
    JSON,
    String,
    Number,
    Math,
    parseInt,
    isNaN,
    BlockEvents: { rightClicked(_id, callback) { rightClickHandler = callback; } },
    NetworkEvents: { dataReceived(channel, callback) { handlers[channel] = callback; } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'server_scripts/docker/docker_interaction.js'), 'utf8'), context, {
    filename: 'docker_interaction.js',
  });

  function action(name, payload) {
    const data = Object.assign({ action: name }, payload || {});
    handlers.rainbow_docker_action({ player, data });
  }

  return {
    be, player, level, sent, logs, handlers, action,
    rightClick: event => rightClickHandler(event),
    latest: channel => {
      for (let i = sent.length - 1; i >= 0; i--) {
        if (sent[i].channel === channel) return JSON.parse(sent[i].data.payload);
      }
      return null;
    },
  };
}

function rightClickEvent(harness, crouching) {
  harness.player.isCrouching = () => !!crouching;
  return {
    player: harness.player,
    block: { entity: harness.be },
    getHand: () => ({ toString: () => 'MAIN_HAND' }),
  };
}

test('普通右键打开 ApricityUI 控制面板并携带完整状态', () => {
  const h = serverHarness();
  h.rightClick(rightClickEvent(h, false));
  const state = h.latest('rainbow_docker_open');
  assert.ok(state);
  assert.equal(state.x, 10);
  assert.equal(state.y, 64);
  assert.equal(state.z, 20);
  assert.equal(state.mode, 1);
  assert.equal(state.modes.length, 6);
  assert.equal(state.modes[0].name, '末影箱转移');
  assert.equal(state.modes[0].description, 'd0');
  assert.equal(state.bound, false);
  assert.equal(state.canControl, true);
  assert.equal(state.powered, true);
  assert.equal(state.usedSlots, 2);
  assert.equal(state.totalSlots, 27);
});

test('潜行右键保留原有绑定与循环切换行为', () => {
  const h = serverHarness();
  h.rightClick(rightClickEvent(h, true));
  assert.equal(h.be.data.uuid, 'self-uuid');
  h.rightClick(rightClickEvent(h, true));
  assert.equal(h.be.persistentData.mode, 2);
  assert.equal(h.be.inventory.stacks[0].isEmpty(), true);
  assert.equal(h.latest('rainbow_docker_open'), null);
});

test('未绑定时拒绝切换模式，绑定后可切换并清空库存', () => {
  const h = serverHarness();
  h.action('switch', { x: '10', y: '64', z: '20', mode: '3' });
  let state = h.latest('rainbow_docker_state');
  assert.equal(state.mode, 1);
  assert.equal(state.messageKind, 'warning');

  h.action('bind', { x: '10', y: '64', z: '20' });
  state = h.latest('rainbow_docker_state');
  assert.equal(h.be.data.uuid, 'self-uuid');
  assert.equal(state.bound, true);
  assert.equal(state.ownerIsSelf, true);

  h.action('switch', { x: '10', y: '64', z: '20', mode: '3' });
  state = h.latest('rainbow_docker_state');
  assert.equal(h.be.persistentData.mode, 3);
  assert.equal(state.messageKind, 'success');
  assert.equal(state.usedSlots, 0);
});

test('已绑定给其他玩家时拒绝绑定、切换与清空', () => {
  const h = serverHarness();
  h.be.data.uuid = 'other-uuid';
  h.be.inventory.stacks[0] = makeStack('minecraft:stone');
  h.action('switch', { x: '10', y: '64', z: '20', mode: '4' });
  h.action('clear', { x: '10', y: '64', z: '20' });
  h.action('unbind', { x: '10', y: '64', z: '20' });
  const state = h.latest('rainbow_docker_state');
  assert.equal(h.be.persistentData.mode, 1);
  assert.equal(h.be.data.uuid, 'other-uuid');
  assert.equal(h.be.inventory.stacks[0].isEmpty(), false);
  assert.equal(state.ownerName, 'Alice');
  assert.equal(state.ownerIsSelf, false);
  assert.equal(state.canControl, false);
  assert.equal(state.messageKind, 'danger');
});

test('解除绑定与清空缓存作用于方块状态', () => {
  const h = serverHarness();
  h.be.data.uuid = 'self-uuid';
  h.action('clear', { x: '10', y: '64', z: '20' });
  assert.equal(h.be.inventory.stacks[0].isEmpty(), true);
  assert.equal(h.be.inventory.stacks[4].isEmpty(), true);
  h.action('unbind', { x: '10', y: '64', z: '20' });
  assert.equal(h.be.data.uuid, '');
  const state = h.latest('rainbow_docker_state');
  assert.equal(state.bound, false);
  assert.equal(state.canControl, true);
});

test('无效模式编号、非 Docker 方块与超出距离的坐标被拒绝', () => {
  const h = serverHarness();
  h.be.data.uuid = 'self-uuid';
  h.action('switch', { x: '10', y: '64', z: '20', mode: '9' });
  assert.equal(h.be.persistentData.mode, 1);
  assert.equal(h.latest('rainbow_docker_state').messageKind, 'danger');

  const sentBefore = h.sent.length;
  h.action('clear', { x: '11', y: '64', z: '20' });
  assert.equal(h.sent.length, sentBefore);

  h.player.x = 30;
  h.action('clear', { x: '10', y: '64', z: '20' });
  assert.equal(h.sent.length, sentBefore);
  assert.ok(h.logs.some(line => line.indexOf('方块已失效或距离过远') >= 0));
});

test('控制面板页面配置 meta、主题与桥接调用', () => {
  const html = fs.readFileSync(pagePath, 'utf8');
  assert.ok(html.includes('name="aui-viewport" content="mode=browser"'));
  assert.ok(html.includes('name="aui-mouse-events" content="intercept"'));
  assert.ok(html.includes('name="aui-preload"'));
  assert.ok(html.includes('/apricityui/theme/ore/ore.css'));
  assert.ok(html.includes('ore-theme docker-page'));
  assert.ok(html.includes('DOMContentLoaded'));
  assert.ok(html.includes('RainbowDockerClientBridge'));
  assert.ok(html.includes('ApricityUI.closeScreen'));
  assert.ok(html.includes("'switch'"));
  assert.ok(!/\?\./.test(html), '页面脚本不应使用可选链');
  assert.ok(!/ctrlKey/.test(html), 'AUI 键盘修饰键应为 controlKey');
});

test('客户端桥接转发打开、状态更新与操作发送', () => {
  const handlers = {};
  const sent = [];
  const screens = [];
  const context = {
    global: {},
    console,
    String,
    JSON,
    NetworkEvents: { dataReceived(channel, callback) { handlers[channel] = callback; } },
    ApricityUI: { screen: page => screens.push(page) },
    Client: { player: { sendData(channel, data) { sent.push({ channel, data }); } } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'client_scripts/docker/main.js'), 'utf8'), context, {
    filename: 'client_scripts/docker/main.js',
  });
  const bridge = context.global.RainbowDockerClientBridge;
  assert.ok(bridge);

  handlers.rainbow_docker_open({ data: { payload: '{"mode":0}' } });
  assert.deepEqual(screens, ['docker/panel.html']);
  assert.equal(bridge.getState(), '{"mode":0}');

  const applied = [];
  bridge.pageApply = raw => applied.push(raw);
  handlers.rainbow_docker_state({ data: { payload: '{"mode":2}' } });
  assert.equal(applied[0], '{"mode":2}');

  assert.equal(bridge.send('switch', { x: 10, y: 64, z: 20, mode: 3 }), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].channel, 'rainbow_docker_action');
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0].data)), { action: 'switch', x: '10', y: '64', z: '20', mode: '3' });
});
