// 运行真实后室事件框架与「密码失效」实现；替身仅覆盖调度、方块状态与右键事件接口，不代表 Minecraft/Rhino 实测。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const frameworkPath = path.join(root, 'server_scripts', 'backroom', 'events', 'main.js');
const passwordPath = path.join(root, 'server_scripts', 'backroom', 'events', 'password_failure.js');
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

class BlockPos {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  getX() { return this.x; }
  getY() { return this.y; }
  getZ() { return this.z; }
  above() { return new BlockPos(this.x, this.y + 1, this.z); }
  below() { return new BlockPos(this.x, this.y - 1, this.z); }
}

// 方块状态替身：OPEN ↔ open，DOUBLE_BLOCK_HALF ↔ half。
function makeState(id, props) {
  const values = Object.assign({ open: false, half: 'LOWER' }, props || {});
  return {
    id,
    values,
    getBlock() { return { id }; },
    getValue(prop) {
      if (prop === 'OPEN') return values.open;
      if (prop === 'HALF') return values.half;
      throw new Error('unknown property ' + prop);
    },
    setValue(prop, value) {
      const next = Object.assign({}, values);
      if (prop === 'OPEN') next.open = !!value;
      else if (prop === 'HALF') next.half = String(value);
      else throw new Error('unknown property ' + prop);
      return makeState(id, next);
    }
  };
}

function harness() {
  const h = { tick: 0, players: [], runs: new Map(), blocks: new Map(), sounds: [], tells: [], logs: [], callbacks: {}, cancelled: 0 };
  const key = pos => `${pos.x},${pos.y},${pos.z}`;
  h.setBlock = (x, y, z, id, props) => h.blocks.set(`${x},${y},${z}`, makeState(id, props));
  h.blockAt = (x, y, z) => h.blocks.get(`${x},${y},${z}`);
  const level = h.level = {
    dimension: 'backroomroguelike:backroom',
    persistentData: new Tag(),
    isClientSide: () => false,
    getTime: () => h.tick,
    get players() { return h.players; },
    getBlockState: pos => h.blocks.get(key(pos)) || makeState('minecraft:air', {}),
    setBlockAndUpdate: (pos, state) => { h.blocks.set(key(pos), state); },
    playSound: (...args) => { h.sounds.push(args); }
  };
  h.player = {
    uuid: 'player-1', alive: true, creative: false, spectator: false,
    isAlive() { return this.alive; },
    isCreative() { return this.creative; },
    isSpectator() { return this.spectator; },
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
    BlockStateProperties: { OPEN: 'OPEN', DOUBLE_BLOCK_HALF: 'HALF' },
    JavaBoolean: { TRUE: true, FALSE: false },
    JsonIO: { read: () => JSON.parse(fs.readFileSync(configPath, 'utf8')) },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: { isExtracting: () => false },
    ForgeRegistries: {
      BLOCKS: {
        getKey: block => (block == null || block.id == null ? null : block.id)
      }
    },
    PlayerEvents: {
      tick: callback => { h.callbacks.tick = callback; },
      loggedOut: callback => { h.callbacks.logout = callback; }
    },
    BlockEvents: {
      rightClicked: callback => { h.callbacks.rightClicked = callback; }
    }
  };
  h.context = context;
  h.load = () => {
    vm.runInNewContext(fs.readFileSync(frameworkPath, 'utf8'), context, { filename: frameworkPath });
    vm.runInNewContext(fs.readFileSync(passwordPath, 'utf8'), context, { filename: passwordPath });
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
  h.state = () => {
    if (!level.persistentData.contains('rainbow_backroom_events')) {
      level.persistentData.put('rainbow_backroom_events', new Tag());
    }
    return level.persistentData.getCompound('rainbow_backroom_events');
  };
  h.setActive = id => h.state().putString('ActiveId', id);
  h.click = (pos, id, options) => {
    const opts = options || {};
    const event = {
      level, player: h.player, hand: opts.hand || 'MAIN_HAND',
      block: { id: id || 'minecraft:iron_door', pos },
      cancel() { h.cancelled += 1; }
    };
    h.callbacks.rightClicked(event);
  };
  h.load();
  return h;
}

test('配置与注册：密码失效持续 1200 tick（1 分钟）', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const entry = config.events.find(item => item.id === 'password_failure');
  assert.ok(entry, '缺少 password_failure 配置');
  assert.equal(entry.enabled, true);
  assert.equal(entry.durationTicks, 1200);
  assert.ok(entry.weight > 0);
  const h = harness();
  assert.ok(h.context.global.backroomEvents.password_failure, '事件未注册');
});

test('事件按框架调度开始并广播，到期后结束并广播', () => {
  const h = harness();
  h.joinRun();
  for (let index = 0; index < 4000 && h.state().getString('ActiveId') === ''; index++) h.step(1);
  assert.equal(h.state().getString('ActiveId'), 'password_failure');
  assert.ok(h.tells.some(text => text.includes('密码失效')));
  h.step(1200);
  assert.equal(h.state().getString('ActiveId'), '');
  assert.ok(h.tells.some(text => text.includes('密码已恢复')));
});

test('事件生效时右键铁门：上下两半一起打开并播放开门音效', () => {
  const h = harness();
  h.setActive('password_failure');
  h.setBlock(7, 1, 13, 'minecraft:iron_door', { half: 'LOWER', open: false });
  h.setBlock(7, 2, 13, 'minecraft:iron_door', { half: 'UPPER', open: false });
  h.click(new BlockPos(7, 1, 13));
  assert.equal(h.blockAt(7, 1, 13).values.open, true, '下半未打开');
  assert.equal(h.blockAt(7, 2, 13).values.open, true, '上半未同步打开');
  assert.equal(h.sounds.length, 1);
  assert.equal(h.sounds[0][4], 'minecraft:block.iron_door.open');
  assert.equal(h.cancelled, 1);
  // 再右键一次切回关闭。
  h.click(new BlockPos(7, 2, 13));
  assert.equal(h.blockAt(7, 1, 13).values.open, false);
  assert.equal(h.blockAt(7, 2, 13).values.open, false);
  assert.equal(h.sounds[1][4], 'minecraft:block.iron_door.close');
  assert.equal(h.cancelled, 2);
});

test('事件未生效时右键铁门不改变方块、不取消事件', () => {
  const h = harness();
  h.setBlock(7, 1, 13, 'minecraft:iron_door', { half: 'LOWER', open: false });
  h.setBlock(7, 2, 13, 'minecraft:iron_door', { half: 'UPPER', open: false });
  h.click(new BlockPos(7, 1, 13));
  assert.equal(h.blockAt(7, 1, 13).values.open, false);
  assert.equal(h.blockAt(7, 2, 13).values.open, false);
  assert.equal(h.sounds.length, 0);
  assert.equal(h.cancelled, 0);
});

test('非铁门、副手、非后室维度都不处理', () => {
  const h = harness();
  h.setActive('password_failure');
  h.setBlock(1, 1, 1, 'minecraft:stone', {});
  h.click(new BlockPos(1, 1, 1), 'minecraft:stone');
  assert.equal(h.cancelled, 0);

  h.setBlock(7, 1, 13, 'minecraft:iron_door', { half: 'LOWER', open: false });
  h.click(new BlockPos(7, 1, 13), 'minecraft:iron_door', { hand: 'OFF_HAND' });
  assert.equal(h.blockAt(7, 1, 13).values.open, false);
  assert.equal(h.cancelled, 0);

  const other = harness();
  other.setActive('password_failure');
  other.level.dimension = 'minecraft:overworld';
  other.setBlock(7, 1, 13, 'minecraft:iron_door', { half: 'LOWER', open: false });
  other.click(new BlockPos(7, 1, 13));
  assert.equal(other.blockAt(7, 1, 13).values.open, false);
  assert.equal(other.cancelled, 0);
});
