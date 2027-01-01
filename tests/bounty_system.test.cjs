const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const pagePath = path.resolve(root, '..', 'apricity', 'bounty', 'board.html');
const AIR = { isAir: () => true, getFluidState: () => ({ isEmpty: () => true }), getCollisionShape: () => ({ isEmpty: () => true }) };
const STONE = { isAir: () => false, blocksMotion: () => true, getFluidState: () => ({ isEmpty: () => true }), getCollisionShape: () => ({ isEmpty: () => false }) };
const WATER = { isAir: () => false, blocksMotion: () => false, getFluidState: () => ({ isEmpty: () => false }), getCollisionShape: () => ({ isEmpty: () => true }) };
const FLOWER = { isAir: () => false, getFluidState: () => ({ isEmpty: () => true }), getCollisionShape: () => ({ isEmpty: () => true }) };
const MAGMA = { isAir: () => false, blocksMotion: () => true, getFluidState: () => ({ isEmpty: () => true }), getCollisionShape: () => ({ isEmpty: () => false }), getBlock: () => ({ id: 'minecraft:magma_block' }) };
const FIRE = { isAir: () => false, blocksMotion: () => false, getFluidState: () => ({ isEmpty: () => true }), getCollisionShape: () => ({ isEmpty: () => true }), getBlock: () => ({ id: 'minecraft:fire' }) };

class Pos {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  getY() { return this.y; }
}

class FakeTag {
  constructor() { this.values = {}; }
  putString(key, value) { this.values[key] = String(value); }
  putInt(key, value) { this.values[key] = Number(value); }
  getString(key) { return this.values[key] == null ? '' : String(this.values[key]); }
  getInt(key) { return this.values[key] == null ? 0 : Number(this.values[key]); }
}

function logicHarness() {
  const context = {
    console,
    BlockPos: Pos,
    HeightmapTypes: { MOTION_BLOCKING_NO_LEAVES: 'surface' },
    TagKey: { create: (_registry, id) => `#${id}` },
    Registries: { BIOME: 'biome' },
    ResourceLocation: class { constructor(id) { this.id = id; } toString() { return this.id; } },
    ForgeRegistries: { BLOCKS: { getKey: block => block == null || block.id == null ? null : block.id } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'server_scripts/bounty_system/logic.js'), 'utf8'), context, { filename: 'logic.js' });
  return context;
}

function level({ ocean = [], water = [], blocked = [], flowers = [], magma = [], fire = [], heights = {}, surfaceY = 65 } = {}) {
  const key = (x, z) => `${x},${z}`;
  return {
    dimension: { location: () => 'minecraft:overworld' },
    registryAccess: () => ({ registryOrThrow: () => ({
      getTag(tag) {
        const members = tag === '#minecraft:is_ocean' ? new Set(['minecraft:ocean']) : null;
        return {
          isPresent: () => members !== null,
          get: () => ({ contains: holder => members.has(holder.unwrapKey().orElse(null).location()) }),
        };
      },
    }) }),
    getChunkAt() { return {}; },
    getHeightmapPos(_type, pos) { return new Pos(pos.x, heights[key(pos.x, pos.z)] ?? surfaceY, pos.z); },
    getBiome(pos) {
      const id = ocean.includes(key(pos.x, pos.z)) ? 'minecraft:ocean' : 'minecraft:plains';
      return {
        is() { throw new Error('Holder.is overload is ambiguous'); },
        unwrapKey: () => ({ orElse: () => ({ location: () => id }) }),
      };
    },
    getBlockState(pos) {
      if (water.includes(key(pos.x, pos.z))) return WATER;
      if (pos.y === surfaceY && fire.includes(key(pos.x, pos.z))) return FIRE;
      if (pos.y === surfaceY && flowers.includes(key(pos.x, pos.z))) return FLOWER;
      if (pos.y === surfaceY - 1 && magma.includes(key(pos.x, pos.z))) return MAGMA;
      if (pos.y === surfaceY - 1 && !blocked.includes(key(pos.x, pos.z))) return STONE;
      if (pos.y === surfaceY && blocked.includes(key(pos.x, pos.z))) return STONE;
      return AIR;
    },
    getMinBuildHeight: () => -64,
    getMaxBuildHeight: () => 320,
  };
}

function square(cx, cz, radius) {
  const cells = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) cells.push(`${cx + dx},${cz + dz}`);
  }
  return cells;
}

function serverHarness() {
  const sent = [];
  const given = [];
  const store = {};
  const logs = [];
  const player = {
    uuid: 'player-uuid',
    x: 0, y: 65, z: 0,
    getUuid: () => 'player-uuid',
    level: { getTime: () => 100, isClientSide: () => false, dimension: { location: () => 'minecraft:overworld' } },
    tell(message) { logs.push(String(message)); },
    give(item) { given.push(item); },
    sendData(channel, data) { sent.push({ channel, data }); },
    persistentData: {
      putString(key, value) { store[key] = String(value); },
      putInt(key, value) { store[key] = Number(value); },
      putLong(key, value) { store[key] = Number(value); },
      putDouble(key, value) { store[key] = Number(value); },
      put(key, tag) { store[key] = tag; },
      contains(key) { return store[key] != null; },
      remove(key) { delete store[key]; },
      getString(key) { return store[key] == null ? '' : String(store[key]); },
      getInt(key) { return store[key] == null ? 0 : Number(store[key]); },
      getLong(key) { return store[key] == null ? 0 : Number(store[key]); },
      getDouble(key) { return store[key] == null ? 0 : Number(store[key]); },
      getCompound(key) { return store[key] == null ? new FakeTag() : store[key]; },
    },
  };
  let interactHandler;
  let rightClickHandler;
  const handlers = {};
  let nextToken = 0;
  const context = {
    global: {},
    console: { log: message => logs.push(String(message)) },
    CompoundTag: FakeTag,
    UUID: { randomUUID: () => 'token-' + ++nextToken },
    Item: { of: (id, data) => ({ id, data, count: 1, shrink(amount) { this.count -= amount; } }) },
    Math,
    JSON,
    String,
    Number,
    Error,
    ItemEvents: {
      entityInteracted(callback) { interactHandler = callback; },
      rightClicked(_item, callback) { rightClickHandler = callback; },
    },
    NetworkEvents: {
      dataReceived(channel, callback) { handlers[channel] = callback; },
    },
    ForgeRegistries: { VILLAGER_PROFESSIONS: { getKey: profession => profession } },
    Gateway: {
      exists: id => context.__gateways.has(id),
      builder: id => {
        const gate = { id };
        const builder = {
          pos(x, y, z) { gate.pos = { x, y, z }; return builder; },
          summoner(value) { gate.summoner = value; return builder; },
          spawn(world) { gate.world = world; context.__spawnedGates.push(gate); return gate; },
        };
        return builder;
      },
    },
    ServerEvents: { recipes() {} },
    __gateways: new Set(),
    __spawnedGates: [],
    rainbowBountyRegisterGateways() {},
  };
  for (const file of [
    'startup_scripts/bounty_system/config.js',
    'server_scripts/bounty_system/logic.js',
    'server_scripts/bounty_system/main.js',
  ]) {
    vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  for (const bounty of context.global.RAINBOW_BOUNTY_CONFIG.bounties) {
    context.__gateways.add(bounty.gateway.id);
  }
  return { context, player, sent, given, store, logs, handlers, getInteract: () => interactHandler, getRightClick: () => rightClickHandler };
}

function latestPayload(sent, channel) {
  for (let i = sent.length - 1; i >= 0; i--) {
    if (sent[i].channel === channel) return JSON.parse(sent[i].data.payload);
  }
  return null;
}

test('悬赏配置启用 ApricityUI 悬赏板并保留委托书物品 ID', () => {
  const global = {};
  const context = { global, console };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'startup_scripts/bounty_system/config.js'), 'utf8'), context);
  const config = global.RAINBOW_BOUNTY_CONFIG;
  assert.ok(config);
  assert.equal(config.contractItem, 'rainbow:bounty_contract');
  assert.equal(config.offerCount, 5);
  assert.equal(config.minDistance, 500);
  assert.equal(config.maxDistance, 2000);
  assert.equal(config.maxAttempts, 12);
  assert.equal(config.bounties.length, 5);
  assert.ok(config.bounties.every(bounty => bounty.category === '巨龙讨伐'));
  assert.ok(config.bounties.every(bounty => typeof bounty.gateway === 'object' && bounty.gateway.waves.length > 0));

  let contract;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'startup_scripts/bounty_system/main.js'), 'utf8'), {
    StartupEvents: {
      registry(type, callback) {
        assert.equal(type, 'item');
        callback({
          create(id, builderType) {
            contract = { id, builderType };
            return {
              displayName(name) { contract.name = name; return this; },
              texture(texture) { contract.texture = texture; return this; },
              maxStackSize(maxStackSize) { contract.maxStackSize = maxStackSize; return this; },
            };
          },
        });
      },
    },
  });
  assert.deepEqual(contract, {
    id: 'rainbow:bounty_contract',
    builderType: 'basic',
    name: '悬赏委托书',
    texture: 'rainbow:item/bounty_contract',
    maxStackSize: 1,
  });
});

test('坐标筛选跳过海洋、液体地面和没有站立空间的候选点', () => {
  const ctx = logicHarness();
  const config = { minDistance: 10, maxDistance: 10, maxAttempts: 4, biomeBlacklist: ['#minecraft:is_ocean'] };
  const world = level({ ocean: ['10,0'], water: square(0, 10, 4), blocked: square(-10, 0, 4) });
  const samples = [0, 0, 0, 0.25, 0, 0.5, 0, 0.75];
  let next = 0;
  const target = ctx.rainbowBountyFindTarget(world, { x: 0, z: 0 }, config, () => samples[next++]);
  assert.ok(target.x === 0);
  assert.equal(target.y, 65);
  assert.equal(target.z, -10);
  assert.equal(target.dimension, 'minecraft:overworld');
});

test('候选点全部不安全时不发放坐标', () => {
  const ctx = logicHarness();
  const config = { minDistance: 10, maxDistance: 10, maxAttempts: 2, biomeBlacklist: ['#minecraft:is_ocean'] };
  const world = level({ ocean: ['10,0'] });
  assert.equal(ctx.rainbowBountyFindTarget(world, { x: 0, z: 0 }, config, () => 0), null);
});

test('未加载的远处超平坦区块先加载再取高度，负高度地表可正常接取和复核', () => {
  const ctx = logicHarness();
  const world = level({ surfaceY: -60 });
  const loaded = new Set();
  const chunkKey = pos => `${Math.floor(pos.x / 16)},${Math.floor(pos.z / 16)}`;
  const originalHeight = world.getHeightmapPos.bind(world);
  world.getHeightmapPos = (type, pos) => loaded.has(chunkKey(pos))
    ? originalHeight(type, pos) : new Pos(pos.x, -64, pos.z);
  world.getChunkAt = pos => { loaded.add(chunkKey(pos)); return {}; };
  const config = { minDistance: 1608, maxDistance: 1608, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] };
  const target = ctx.rainbowBountyFindTarget(world, { x: 0, z: 8 }, config, () => 0);
  assert.ok(target);
  assert.deepEqual([target.x, target.y, target.z], [1608, -60, 8]);
  assert.equal(loaded.size, 1);
  loaded.clear();
  const spawn = ctx.rainbowBountyFindSpawn(world, target, config.biomeBlacklist, 4);
  assert.ok(spawn);
  assert.deepEqual([spawn.x, spawn.y, spawn.z], [1608, -60, 8]);
});

test('群系黑名单兼容标签和直接 ID，未定义标签不误拦截', () => {
  const ctx = logicHarness();
  const world = level({ ocean: ['1,0'] });
  assert.equal(ctx.rainbowBountyBiomeAllowed(world, 1, 65, 0, ['#minecraft:is_ocean']), false);
  assert.equal(ctx.rainbowBountyBiomeAllowed(world, 0, 65, 0, ['#minecraft:is_ocean']), true);
  assert.equal(ctx.rainbowBountyBiomeAllowed(world, 0, 65, 0, ['minecraft:plains']), false);
  assert.equal(ctx.rainbowBountyBiomeAllowed(world, 0, 65, 0, ['#test:missing']), true);
});

test('候选中心不能站立时改用同一片区域附近的安全位置', () => {
  const ctx = logicHarness();
  const config = { minDistance: 8, maxDistance: 12, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] };
  const target = ctx.rainbowBountyFindTarget(level({ blocked: ['10,0'] }), { x: 0, y: 65, z: 0 }, config, () => 0);
  assert.ok(target);
  assert.ok(Math.abs(target.x - 10) <= 3 && Math.abs(target.z) <= 3);
  assert.ok(!(target.x === 10 && target.z === 0));
  const distance = ctx.rainbowBountyDistance({ x: 0, y: 65, z: 0 }, target);
  assert.ok(distance >= 8 && distance <= 12);
});

test('悬赏凭证只能由接取者在原维度且距目标16格内触发一次', () => {
  const ctx = logicHarness();
  const state = { id: 'rainbow:clear_horde', token: 'token-1', status: 'accepted', dimension: 'minecraft:overworld', x: 100, y: 65, z: 200 };
  const card = { owner: 'alice', id: 'rainbow:clear_horde', token: 'token-1' };
  const player = { uuid: 'alice', dimension: 'minecraft:overworld', x: 116, y: 65, z: 200 };
  assert.equal(ctx.rainbowBountyCanTrigger(player, state, card, 16), true);
  assert.equal(ctx.rainbowBountyCanTrigger({ ...player, x: 116.1 }, state, card, 16), false);
  assert.equal(ctx.rainbowBountyCanTrigger({ ...player, dimension: 'minecraft:the_nether' }, state, card, 16), false);
  assert.equal(ctx.rainbowBountyCanTrigger(player, { ...state, status: 'spawned' }, card, 16), false);
  assert.equal(ctx.rainbowBountyCanTrigger(player, state, { ...card, owner: 'bob' }, 16), false);
});

test('触发前目标被占用时，可在附近找到另一安全地面', () => {
  const ctx = logicHarness();
  const world = level({ blocked: ['0,0'] });
  const spawn = ctx.rainbowBountyFindSpawn(world, { x: 0, y: 65, z: 0 }, ['#minecraft:is_ocean'], 2);
  assert.ok(spawn);
  assert.notDeepEqual([spawn.x, spawn.z], [0, 0]);
  assert.equal(spawn.y, 65);
});

test('可穿过的花草不妨碍站立，实体方块和液体仍被拒绝', () => {
  const ctx = logicHarness();
  assert.equal(ctx.rainbowBountyCanStand(level({ flowers: ['0,0'] }), 0, 65, 0), true);
  assert.equal(ctx.rainbowBountyCanStand(level({ blocked: ['0,0'] }), 0, 65, 0), false);
  assert.equal(ctx.rainbowBountyCanStand(level({ water: ['0,0'] }), 0, 65, 0), false);
});

test('随机展示最多三个已注册传送门对应的悬赏且不重复', () => {
  const ctx = logicHarness();
  const bounties = [
    { id: 'a', gateway: { id: 'gate:a' } },
    { id: 'b', gateway: 'gate:b' },
    { id: 'c', gateway: { id: 'gate:c' } },
    { id: 'd', gateway: 'gate:d' },
  ];
  const available = id => id !== 'gate:b';
  const offers = ctx.rainbowBountyPickOffers(bounties, 3, available, () => 0);
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map(offer => offer.id)).size, 3);
  assert.ok(offers.every(offer => offer.id !== 'b'));
  const refreshed = ctx.rainbowBountyPickOffers(bounties, 2, available, () => 0, ['a', 'c']);
  assert.ok(refreshed.some(offer => offer.id === 'd'));
  assert.equal(ctx.rainbowBountyPickOffers(bounties, 8, available, () => 0).length, 3);
  assert.equal(ctx.rainbowBountyPickOffers(bounties, 3, () => false, () => 0).length, 0);
});

test('悬赏卡片摘要从波次配置推导限时并保留分类', () => {
  const ctx = logicHarness();
  const view = ctx.rainbowBountyOfferView({
    id: 'rainbow:skrythe_hunt',
    name: 'Skrythe 讨伐',
    category: '巨龙讨伐',
    gateway: { tooltipText: '讨伐 1 只 Skrythe，限时 30 分钟', waves: [{ maxTime: 36000 }, { maxTime: 1200 }] },
  });
  assert.equal(JSON.stringify(view), JSON.stringify({
    id: 'rainbow:skrythe_hunt',
    name: 'Skrythe 讨伐',
    category: '巨龙讨伐',
    description: '讨伐 1 只 Skrythe，限时 30 分钟',
    timeLimitSeconds: 1800,
  }));
});

test('内嵌传送门按属性注册，单独指定的复杂传送门不重复注册', () => {
  const registered = [];
  const context = {
    global: {}, console,
    ServerEvents: { recipes: callback => callback({}) },
    Gateway: { customBuilder: id => {
      const gate = { id, waves: [], rewards: [], rules: {} };
      const builder = {
        name(value) { gate.name = value; return this; },
        size(value) { gate.size = value; return this; },
        color(value) { gate.color = value; return this; },
        tooltipText(value) { gate.tooltipText = value; return this; },
        bossEvent(mode, fog) { gate.bossEvent = { mode, fog }; return this; },
        spawnRange(value) { gate.rules.spawnRange = value; return this; },
        leashRange(value) { gate.rules.leashRange = value; return this; },
        playerDamageOnly(value) { gate.rules.playerDamageOnly = value; return this; },
        addWave(callback) {
          const wave = { entities: [] };
          callback({
            addEntity(type, count) { wave.entities.push({ type, count }); },
            maxTime(value) { wave.maxTime = value; },
            setupTime(value) { wave.setupTime = value; },
            addReward(item, count) { wave.reward = { item, count }; },
          });
          gate.waves.push(wave);
          return this;
        },
        addReward(item, count) { gate.rewards.push({ item, count }); return this; },
        register() { registered.push(gate); return this; },
      };
      return builder;
    } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'startup_scripts/bounty_system/config.js'), 'utf8'), context);
  context.global.RAINBOW_BOUNTY_CONFIG.bounties.push({ id: 'test:external', gateway: 'test:existing_gateway' });
  vm.runInNewContext(fs.readFileSync(path.join(root, 'server_scripts/bounty_system/logic.js'), 'utf8'), context);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'server_scripts/bounty_system/gateways.js'), 'utf8'), context);
  context.rainbowBountyRegisterGateways();
  const bounties = context.global.RAINBOW_BOUNTY_CONFIG.bounties;
  const local = bounties.filter(bounty => typeof bounty.gateway !== 'string');
  assert.equal(registered.length, local.length);
  assert.equal(new Set(registered.map(gate => gate.id)).size, local.length);
  for (const bounty of local) {
    const gate = registered.find(entry => entry.id === bounty.gateway.id);
    assert.ok(gate, bounty.id);
    assert.equal(gate.name, bounty.name);
    assert.equal(gate.size, bounty.gateway.size);
    assert.equal(gate.color, bounty.gateway.color);
    if (bounty.gateway.tooltipText != null) assert.equal(gate.tooltipText, bounty.gateway.tooltipText);
    if (bounty.gateway.bossEvent != null) assert.equal(gate.bossEvent.mode, bounty.gateway.bossEvent.mode);
    assert.equal(gate.waves.length, bounty.gateway.waves.length);
    assert.equal(gate.rewards.length, bounty.gateway.rewards.length);
    assert.ok(gate.waves.every(wave => wave.entities.length > 0));
    if (bounty.gateway.rules.spawnRange != null) assert.equal(gate.rules.spawnRange, bounty.gateway.rules.spawnRange);
    for (let i = 0; i < gate.waves.length; i++) {
      assert.equal(gate.waves[i].maxTime, bounty.gateway.waves[i].maxTime);
      assert.equal(gate.waves[i].setupTime, bounty.gateway.waves[i].setupTime);
    }
  }
  assert.ok(bounties.some(bounty => typeof bounty.gateway === 'string'));
});

test('傻子村民交互打开 ApricityUI 悬赏板并支持刷新、接取、放弃与委托书触发', () => {
  const h = serverHarness();
  const { context, player, sent, given, logs, handlers, store } = h;
  const exit = new Error('EventExit: result');
  const interaction = {
    getLevel: () => player.level,
    getHand: () => 'MAIN_HAND',
    getPlayer: () => player,
    getTarget: () => ({
      getType: () => 'minecraft:villager', x: 0, y: 65, z: 0,
      getVillagerData: () => ({ getProfession: () => 'minecraft:nitwit' }),
    }),
    cancel() { throw exit; },
  };
  assert.throws(() => h.getInteract()(interaction), error => error === exit);
  assert.deepEqual(logs, []);
  const opened = latestPayload(sent, 'rainbow_bounty_open');
  assert.ok(opened != null);
  assert.equal(opened.nearby, true);
  assert.equal(opened.offers.length, 5);
  assert.equal(opened.canAccept, true);
  assert.equal(opened.current, null);
  assert.ok(opened.offers.every(offer => offer.category === '巨龙讨伐' && offer.timeLimitSeconds === 1800));
  const oldToken = opened.token;
  assert.ok(oldToken != '');

  // 刷新：更换令牌和整批选项，不改变已接取状态。
  handlers.rainbow_bounty_action({ player, data: { action: 'reroll', token: oldToken } });
  const rerolled = latestPayload(sent, 'rainbow_bounty_state');
  assert.notEqual(rerolled.token, oldToken);
  assert.ok(rerolled.message.includes('更换'));

  // 接取：校验当前板上的悬赏，写入玩家状态并发放委托书。
  context.rainbowBountyFindTarget = () => ({ dimension: 'minecraft:overworld', x: 100, y: 65, z: 200 });
  const acceptedId = rerolled.offers[0].id;
  handlers.rainbow_bounty_action({ player, data: { action: 'accept', token: rerolled.token, id: acceptedId } });
  const accepted = latestPayload(sent, 'rainbow_bounty_state');
  assert.equal(given.length, 1);
  assert.equal(given[0].id, 'rainbow:bounty_contract');
  assert.equal(accepted.canAccept, false);
  assert.equal(accepted.current.id, acceptedId);
  assert.equal(accepted.current.status, 'accepted');
  assert.equal(store.RainbowBountyActive.getString('id'), acceptedId);

  // 已有进行中的委托时，不能再次接取。
  handlers.rainbow_bounty_action({ player, data: { action: 'accept', token: rerolled.token, id: rerolled.offers[1].id } });
  assert.equal(given.length, 1);
  assert.ok(latestPayload(sent, 'rainbow_bounty_state').message.includes('已有未触发'));

  // 委托书右键：距离过远只提示坐标；进入 16 格内后生成传送门并消耗委托书。
  const state = store.RainbowBountyActive;
  const cardData = { owner: 'player-uuid', id: state.getString('id'), token: state.getString('token'), name: accepted.current.name };
  const card = {
    nbt: {
      contains: key => key === 'RainbowBounty',
      getCompound: () => ({ getString: name => cardData[name] || '' }),
    },
    count: 1,
    shrink(amount) { this.count -= amount; },
  };
  const rightClick = h.getRightClick();
  rightClick({
    getLevel: () => player.level, getHand: () => 'MAIN_HAND', getPlayer: () => player, getItem: () => card,
  });
  assert.equal(card.count, 1);
  assert.equal(context.__spawnedGates.length, 0);
  assert.ok(logs.some(message => message.includes('目标：minecraft:overworld')));

  player.x = 100;
  player.y = 65;
  player.z = 200;
  context.rainbowBountyFindSpawn = () => ({ x: 100, y: 65, z: 200 });
  rightClick({
    getLevel: () => player.level, getHand: () => 'MAIN_HAND', getPlayer: () => player, getItem: () => card,
  });
  assert.equal(card.count, 0);
  assert.equal(context.__spawnedGates.length, 1);
  assert.equal(store.RainbowBountyActive.getString('status'), 'spawned');

  // 放弃当前委托后旧委托书失效。
  player.x = 0;
  player.y = 65;
  player.z = 0;
  handlers.rainbow_bounty_action({ player, data: { action: 'abandon', token: rerolled.token } });
  const abandoned = latestPayload(sent, 'rainbow_bounty_state');
  assert.equal(abandoned.current, null);
  assert.equal(abandoned.canAccept, true);
  assert.ok(store.RainbowBountyActive == null);

  // 离开村民范围后再次操作返回离线状态。
  context.rainbowBountyBoardNearby = () => false;
  handlers.rainbow_bounty_action({ player, data: { action: 'refresh', token: '' } });
  const offline = latestPayload(sent, 'rainbow_bounty_state');
  assert.equal(offline.nearby, false);
  assert.ok(offline.message.includes('靠近傻子村民'));
});

test('悬赏脚本不依赖 GUIJS，且页面按钮统一走 KubeJS 网络通道', () => {
  for (const file of [
    'server_scripts/bounty_system/main.js',
    'server_scripts/bounty_system/logic.js',
    'client_scripts/bounty_system/main.js',
  ]) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(/GuiJS|GUIJSEvents/.test(source), false, file);
  }
  const client = fs.readFileSync(path.join(root, 'client_scripts/bounty_system/main.js'), 'utf8');
  assert.ok(client.includes('NetworkEvents.dataReceived'));
  assert.ok(client.includes('ApricityUI.screen'));
  assert.ok(client.includes('rainbow_bounty_action'));
});

test('客户端桥接按网络事件打开页面并回传操作', () => {
  const received = {};
  const screens = [];
  const sent = [];
  const applied = [];
  const global = {};
  const context = {
    console,
    global,
    NetworkEvents: { dataReceived(channel, callback) { received[channel] = callback; } },
    ApricityUI: { screen(path) { screens.push(path); } },
    Client: { player: { sendData(channel, data) { sent.push({ channel, data }); } } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'client_scripts/bounty_system/main.js'), 'utf8'), context);
  const bridge = global.RainbowBountyClientBridge;
  assert.ok(bridge);
  bridge.pageApply = raw => applied.push(raw);
  received.rainbow_bounty_open({ data: { payload: '{"nearby":true,"offers":[]}' } });
  assert.deepEqual(screens, ['bounty/board.html']);
  assert.equal(bridge.getState(), '{"nearby":true,"offers":[]}');
  received.rainbow_bounty_state({ data: { payload: '{"nearby":true,"message":"ok"}' } });
  assert.deepEqual(applied, ['{"nearby":true,"message":"ok"}']);
  assert.equal(bridge.send('accept', { token: 't-1', id: 'rainbow:skrythe_hunt' }), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].channel, 'rainbow_bounty_action');
  assert.equal(JSON.stringify(sent[0].data), JSON.stringify({
    action: 'accept', token: 't-1', id: 'rainbow:skrythe_hunt',
  }));
});

test('ApricityUI 悬赏板页面包含必需元信息、主题与交互入口', () => {
  const html = fs.readFileSync(pagePath, 'utf8');
  assert.ok(html.includes('<meta name="aui-viewport" content="mode=browser">'));
  assert.ok(html.includes('<meta name="aui-mouse-events" content="intercept">'));
  assert.ok(html.includes('<meta name="aui-preload" content="true">'));
  assert.ok(html.includes('/apricityui/theme/ore/ore.css'));
  assert.ok(html.includes('class="ore-theme bounty-page"'));
  for (const id of ['notice', 'offer-list', 'offer-summary', 'current-panel', 'btn-reroll', 'btn-abandon', 'btn-close', 'nearby-badge']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  for (const hook of [
    'rainbowBountyPageApplyState',
    'rainbowBountyClientGetState',
    'rainbowBountyClientSend',
    'RainbowBountyClientBridge',
    'DOMContentLoaded',
  ]) {
    assert.ok(html.includes(hook), hook);
  }
  assert.equal(/GuiJS|GUIJSEvents|\?\./.test(html), false);
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  new vm.Script(scriptMatch[1], { filename: 'bounty/board.html' });
});

test('悬赏猎人进度已恢复且无停用归档', () => {
  const file = path.join(root, 'data/rainbow/advancements/combat/bounty.json');
  assert.equal(fs.existsSync(file), true);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(json.display.title.text, '悬赏猎人');
  assert.equal(json.display.icon.item, 'rainbow:bounty_contract');
  assert.equal(fs.existsSync(path.join(root, 'tools/advancements/bounty.json.disabled')), false);
});

test('悬赏距离按实际坐标点计算并限制在配置范围内（含高度差与出生偏移复核）', () => {
  const ctx = logicHarness();
  assert.equal(ctx.rainbowBountyDistance({ x: 0, y: 65, z: 0 }, { x: 3, y: 69, z: 0 }), 5);
  assert.equal(ctx.rainbowBountyDistance({ x: 0, z: 0 }, { x: 0, z: 10 }), 10);

  // 配置 500~2000：坐标距离落在区间内才返回
  const config = { minDistance: 500, maxDistance: 2000, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] };
  const world = level();
  const target = ctx.rainbowBountyFindTarget(world, { x: 0, y: 65, z: 0 }, config, () => 0);
  assert.ok(target);
  const distance = ctx.rainbowBountyDistance({ x: 0, y: 65, z: 0 }, target);
  assert.ok(distance >= 500 && distance <= 2000, 'distance out of range: ' + distance);

  // 出生点向附近偏移后超出上限：maxAttempts=1 时必须拒绝该候选
  const strict = ctx.rainbowBountyFindTarget(level({ blocked: ['500,0'] }), { x: 0, y: 65, z: 0 },
    { minDistance: 500, maxDistance: 500, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] }, () => 0);
  assert.equal(strict, null);
  const tolerant = ctx.rainbowBountyFindTarget(level({ blocked: ['505,0'] }), { x: 0, y: 65, z: 0 },
    { minDistance: 500, maxDistance: 520, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] }, () => 0);
  assert.ok(tolerant);
  const shifted = ctx.rainbowBountyDistance({ x: 0, y: 65, z: 0 }, tolerant);
  assert.ok(shifted >= 500 && shifted <= 520, 'shifted distance out of range: ' + shifted);

  // 高度差计入坐标距离：水平 500 但三维超过 500 时被拒绝
  const verticalReject = ctx.rainbowBountyFindTarget(level({ surfaceY: 165 }), { x: 0, y: 65, z: 0 },
    { minDistance: 500, maxDistance: 500, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] }, () => 0);
  assert.equal(verticalReject, null);
  const verticalAccept = ctx.rainbowBountyFindTarget(level({ surfaceY: 165 }), { x: 0, y: 65, z: 0 },
    { minDistance: 500, maxDistance: 520, maxAttempts: 1, biomeBlacklist: ['#minecraft:is_ocean'] }, () => 0);
  assert.ok(verticalAccept);
  const verticalDistance = ctx.rainbowBountyDistance({ x: 0, y: 65, z: 0 }, verticalAccept);
  assert.ok(verticalDistance >= 500 && verticalDistance <= 520, 'vertical distance out of range: ' + verticalDistance);
});

test('悬赏随机地点拒绝岩浆块/火焰等危险方块，只返回安全落脚点', () => {
  const ctx = logicHarness();
  assert.equal(ctx.rainbowBountyCanStand(level({ magma: ['0,0'] }), 0, 65, 0), false);
  assert.equal(ctx.rainbowBountyCanStand(level({ fire: ['0,0'] }), 0, 65, 0), false);
  assert.equal(ctx.rainbowBountyCanStand(level(), 0, 65, 0), true);

  const config = { minDistance: 10, maxDistance: 10, maxAttempts: 4, biomeBlacklist: ['#minecraft:is_ocean'] };
  const world = level({ magma: ['10,0'], fire: ['0,10'], blocked: ['-10,0'] });
  const samples = [0, 0, 0, 0.25, 0, 0.5, 0, 0.75];
  let next = 0;
  const target = ctx.rainbowBountyFindTarget(world, { x: 0, y: 65, z: 0 }, config, () => samples[next++]);
  assert.ok(target);
  assert.ok(target.x === 0 && target.z === -10, 'expected the only safe direction, got ' + target.x + ',' + target.z);
  assert.equal(ctx.rainbowBountyCanStand(world, target.x, target.y, target.z), true);
});
