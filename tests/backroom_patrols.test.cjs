// 运行实际巡逻脚本；Minecraft 侧使用最小替身，验证调度、路线、编队和 GatewaysJS 调用。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'server_scripts', 'backroom', 'patrols.js');
const configPath = path.join(root, 'config', 'backroom', 'patrols.json');

class Tag {
  constructor() { this.values = new Map(); }
  contains(key) { return this.values.has(key); }
  getCompound(key) { return this.values.get(key) || new Tag(); }
  put(key, value) { this.values.set(key, value); }
  getString(key) { return this.values.get(key) || ''; }
  putString(key, value) { this.values.set(key, String(value)); }
  getLong(key) { return this.values.get(key) || 0; }
  putLong(key, value) { this.values.set(key, Number(value)); }
  getBoolean(key) { return !!this.values.get(key); }
  putBoolean(key, value) { this.values.set(key, !!value); }
  getDouble(key) { return this.values.get(key) || 0; }
  putDouble(key, value) { this.values.set(key, Number(value)); }
  getAllKeys() { return [...this.values.keys()]; }
  remove(key) { this.values.delete(key); }
}

class BlockPos {
  constructor(x, y, z) { this.x = Math.floor(x); this.y = Math.floor(y); this.z = Math.floor(z); }
  getX() { return this.x; }
  getY() { return this.y; }
  getZ() { return this.z; }
  above() { return new BlockPos(this.x, this.y + 1, this.z); }
}

function harness() {
  const h = {
    now: 1000000,
    tick: 0,
    players: [],
    entities: [],
    runs: new Map(),
    attempt: 0,
    elapsedTicks: 0,
    extractionPos: null,
    callbacks: {},
    lastRecipeRegister: null,
    customBuilders: [],
    logs: []
  };
  const groundY = -62;
  const level = h.level = {
    dimension: 'backroomroguelike:backroom',
    persistentData: new Tag(),
    get players() { return h.players; },
    get entities() { return h.entities.filter(entity => !entity.removed); },
    isClientSide: () => false,
    getTime: () => h.tick,
    hasChunkAt: () => true,
    getMinBuildHeight: () => -64,
    getMaxBuildHeight: () => 320,
    getCurrentDifficultyAt: pos => ({ pos }),
    getBlockState: pos => ({
      isFaceSturdy: () => pos.y <= groundY,
      getFluidState: () => ({ isEmpty: () => true }),
      isAir: () => pos.y > groundY
    }),
    noCollision: () => true,
    containsAnyLiquid: () => false,
    getEntity: uuid => h.entities.find(entity => String(entity.uuid) === String(uuid) && !entity.removed) || null,
    createEntity: id => {
      if (id === 'minecraft:marker') {
        return {
          x: 0, y: 0, z: 0, removed: false,
          setPos(x, y, z) { Object.assign(this, { x, y, z }); },
          discard() { this.removed = true; }
        };
      }
      return new Mob(id, h);
    }
  };
  const server = h.server = {
    getPlayerList: () => ({ getPlayer: uuid => h.players.find(player => String(player.uuid) === String(uuid)) || null }),
    getAllLevels: () => [level]
  };
  level.server = server;
  level.getServer = () => server;

  h.player = (uuid, enteredAt = h.now) => {
    const player = {
      uuid,
      x: 100.5, y: -61, z: 100.5,
      get tickCount() { return h.tick; },
      isAlive: () => true,
      isCreative: () => false,
      isSpectator: () => false,
      getLevel: () => level,
      getLookAngle: () => ({ x: () => 0, y: () => 0, z: () => 1 }),
      hasLineOfSight: () => false
    };
    h.players.push(player);
    h.runs.set(uuid, {
      enteredAt: () => enteredAt,
      deadlineAt: () => enteredAt + 1200000,
      state: () => 'ACTIVE'
    });
    return player;
  };

  class GatewayBuilderMock {
    constructor(id, h, custom) {
      this.id = id;
      this.h = h;
      this.custom = custom;
      this.calls = [];
      this.waveCalls = [];
      this.ruleArgs = null;
    }
    name(value) { this.calls.push(['name', value]); return this; }
    tooltipText(value) { this.calls.push(['tooltipText', value]); return this; }
    size(value) { this.calls.push(['size', value]); return this; }
    color(value) { this.calls.push(['color', value]); return this; }
    bossEvent(...args) { this.calls.push(['bossEvent', ...args]); return this; }
    spawnAlgorithm(value) { this.calls.push(['spawnAlgorithm', value]); return this; }
    rules(...args) { this.ruleArgs = args; return this; }
    addWave(callback) {
      const wave = {
        entities: [],
        addEntity: (id, count) => { wave.entities.push([id, count]); return wave; },
        setupTime: value => { wave.setupTime = value; return wave; },
        maxTime: value => { wave.maxTime = value; return wave; }
      };
      callback(wave);
      this.waveCalls.push(wave);
      return this;
    }
    addReward() { this.calls.push(['addReward']); return this; }
    addMobEffectFailure() { this.calls.push(['addMobEffectFailure']); return this; }
    pos(x, y, z) { this.position = [x, y, z]; return this; }
    summoner(player) { this.summonerPlayer = player; return this; }
    register() { this.h.lastRecipeRegister = this; return this; }
    exists() { return true; }
    spawn(world) {
      const portal = new Portal(this.id, this.position[0], this.position[1], this.position[2], this.h);
      portal.summonerUuid = this.summonerPlayer ? String(this.summonerPlayer.uuid) : '';
      this.h.entities.push(portal);
      return portal;
    }
  }

  h.Gateway = {
    customBuilder: id => {
      const builder = new GatewayBuilderMock(id, h, true);
      h.customBuilders.push(builder);
      return builder;
    },
    builder: id => new GatewayBuilderMock(id, h, false),
    exists: () => true
  };

  const context = {
    console: { log: value => h.logs.push(String(value)) },
    Date: { now: () => h.now },
    Math, Number, String, Array, Object, Boolean, JSON, Error,
    global: {
      backroomMobTeamJoin: (serverValue, entity) => { h.teamJoined.push({ server: serverValue, entity }); return true; },
      applyMiniBossDyeing: entity => { h.dyeing.push(entity); return true; }
    },
    teamJoined: h.teamJoined = [],
    dyeing: h.dyeing = [],
    CompoundTag: Tag,
    BlockPos,
    Direction: { UP: 'up' },
    UUID: { fromString: value => value },
    JsonIO: { read: () => JSON.parse(fs.readFileSync(configPath, 'utf8')) },
    BackroomRunData: { get: () => ({ get: uuid => h.runs.get(uuid) || null }) },
    BackroomRunManager: {
      getExtractionAttemptId: () => h.attempt,
      getExtractionPosition: () => h.extractionPos,
      getExtractionElapsedTicks: () => h.attempt > 0 ? h.elapsedTicks : -1,
      isExtracting: () => h.attempt > 0,
      isInExtractionZone: (station, blockX, blockZ) => {
        if (station == null) return false;
        const centerX = Math.floor(station.getX() / 16);
        const centerZ = Math.floor(station.getZ() / 16);
        return Math.abs(Math.floor(blockX / 16) - centerX) <= 1 &&
          Math.abs(Math.floor(blockZ / 16) - centerZ) <= 1;
      },
      isInExtractionOuterZone: (station, blockX, blockZ) => {
        if (station == null) return false;
        const centerX = Math.floor(station.getX() / 16);
        const centerZ = Math.floor(station.getZ() / 16);
        const chunkX = Math.floor(blockX / 16);
        const chunkZ = Math.floor(blockZ / 16);
        return Math.abs(chunkX - centerX) <= 1 &&
          Math.abs(chunkZ - centerZ) <= 1 &&
          (chunkX !== centerX || chunkZ !== centerZ);
      }
    },
    MiniBossApi: {
      clear: entity => { entity.powers = []; h.eliteCleared.push(entity); },
      addPower: (entity, id, level) => {
        entity.powers.push([id, level]);
        entity.miniboss = true;
        h.powersAdded.push({ entity, id, level });
        return true;
      }
    },
    Item: {
      of: (id, nbt) => ({
        id, nbt, enchants: [], empty: false,
        isEmpty() { return this.empty; },
        enchant(enchantment, level) { this.enchants.push([enchantment, level]); return this; }
      })
    },
    ForgeEventFactory: { onFinalizeSpawn: entity => { entity.initialized = true; } },
    MobSpawnType: { EVENT: 'event' },
    Gateway: h.Gateway,
    ServerEvents: {
      recipes: callback => { h.callbacks.recipes = callback; }
    },
    PlayerEvents: {
      tick: callback => { h.callbacks.tick = callback; },
      loggedOut: callback => { h.callbacks.logout = callback; }
    },
    GatewaysEvents: { waveEntitySpawned: callback => { h.callbacks.waveSpawned = callback; } },
    EntityEvents: { spawned: (entityId, callback) => { h.callbacks['spawned:' + entityId] = callback; } }
  };
  context.global.convertToMiniBoss = entity => { entity.converted = true; return true; };
  h.eliteCleared = [];
  h.powersAdded = [];
  h.context = context;
  h.load = () => vm.runInNewContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  h.step = (millis = 0, ticks = 20) => {
    h.now += millis;
    for (let index = 0; index < ticks; index++) {
      h.tick += 1;
      if (h.attempt > 0) h.elapsedTicks += 1;
      if (h.players.length > 0) h.callbacks.tick({ player: h.players[0] });
    }
  };
  h.spawned = () => h.entities.filter(entity => entity.patrol && !entity.removed);
  h.load();
  return h;
}

class Mob {
  constructor(type, h) {
    this.type = type;
    this.h = h;
    this.uuid = type + '-' + h.entities.length + '-' + Math.random();
    this.persistentData = new Tag();
    this.removed = false;
    this.alive = true;
    this.patrol = false;
    this.x = 0; this.y = 0; this.z = 0;
    this.slots = {};
    this.attributes = {};
    this.powers = [];
    this.converted = false;
    this.target = null;
    this.moves = [];
    this.stops = 0;
    this.setTargetCalls = 0;
  }
  setPos(x, y, z) { Object.assign(this, { x, y, z }); }
  setNbt(nbt) { this.nbt = String(nbt); if (this.nbt.indexOf('IsBaby:1b') >= 0) this.baby = true; }
  getBoundingBox() { return { maxY: this.y + 2 }; }
  setPersistenceRequired() {}
  getAttribute(id) {
    if (!this.attributes[id]) this.attributes[id] = {
      value: 1,
      getValue() { return this.value; },
      setBaseValue(value) { this.value = value; }
    };
    return this.attributes[id];
  }
  setItemSlot(slot, stack) { this.slots[slot] = stack; }
  setHealth(value) { this.health = value; }
  getMaxHealth() { return 20; }
  getNavigation() { return { moveTo: (...args) => this.moves.push(args), stop: () => { this.stops++; } }; }
  getTarget() { return this.target; }
  setTarget(target) { this.setTargetCalls++; this.target = target; }
  isAlive() { return this.alive && !this.removed; }
  discard() { this.removed = true; }
  spawn() {
    this.patrol = this.persistentData.getBoolean('backroomPatrolEntity');
    this.h.entities.push(this);
  }
}

class Portal {
  constructor(gatewayId, x, y, z, h) {
    this.gatewayId = gatewayId;
    this.uuid = 'portal-' + h.entities.length + '-' + Math.random();
    this.persistentData = new Tag();
    this.x = x; this.y = y; this.z = z;
    this.serverLevel = h.level;
    this.summonerUuid = '';
    this.removed = false;
    this.isAlive = () => !this.removed;
    this.discard = () => { this.removed = true; };
    this.getSummonerUuid = () => this.summonerUuid;
  }
}

test('配置注册两个无奖励无惩罚挑战门，默认掉落率为 0', () => {
  const h = harness();
  h.callbacks.recipes({});
  assert.equal(h.customBuilders.length, 2);
  for (const builder of h.customBuilders) {
    assert.ok(builder.id.startsWith('rainbow:backroom_portal_'));
    assert.equal(builder.ruleArgs[9], 0);
    assert.equal(builder.ruleArgs[0], 8);
    assert.equal(builder.ruleArgs[1], 1024);
    assert.ok(builder.waveCalls.length >= 1);
    assert.ok(builder.waveCalls[0].entities.length >= 1);
    assert.equal(builder.calls.some(call => call[0] === 'addReward'), false);
    assert.equal(builder.calls.some(call => call[0] === 'addMobEffectFailure'), false);
  }
});

test('挑战门防脱战范围按 3×3 外围刷怪几何距离计算下限，配置过小会自动抬高', () => {
  const h = harness();
  assert.equal(typeof h.context.backroomPatrolPortalMinimumLeashRange, 'function');
  const base = { spawnMinDistance: 2.5, spawnMaxDistance: 8.0, leashSafetyMargin: 16 };
  const required = h.context.backroomPatrolPortalMinimumLeashRange(base);
  assert.ok(required >= 70, 'required leash=' + required);
  assert.equal(h.context.backroomPatrolPortalLeashRange(Object.assign({}, base, { leashRange: 8 }), 8), required);
  assert.equal(h.context.backroomPatrolPortalLeashRange(Object.assign({}, base, { leashRange: 1024 }), 8), 1024);
});

test('MiniBoss 桥接导出与血月同款 Dyeing 滚动特效入口', () => {
  const bridge = fs.readFileSync(path.join(root, 'server_scripts', 'mini_boss_system', 'bridge.js'), 'utf8');
  const patrols = fs.readFileSync(scriptPath, 'utf8');
  assert.match(bridge, /global\.applyMiniBossDyeing = function/);
  assert.match(bridge, /\/dyeing uv add scroll mini_boss_creeper_armor/);
  assert.match(patrols, /backroomPatrolApplyDyeing\(entity\)/);
});

test('撤离挑战门波次刷怪点限制在 3×3 外围 8 区块，绝不回到中心区块', () => {
  const h = harness();
  const player = h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 1;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 400);
  const portal = h.entities.find(entity => entity.gatewayId && !entity.removed);
  assert.ok(portal, 'portal was not spawned');
  const centerChunkX = Math.floor(100 / 16);
  const centerChunkZ = Math.floor(100 / 16);
  for (let index = 0; index < 40; index++) {
    const waveEntity = new Mob('minecraft:skeleton', h);
    waveEntity.x = 100.5;
    waveEntity.y = -61;
    waveEntity.z = 100.5;
    h.callbacks.waveSpawned({ gatewayId: 'unknown', entity: portal, waveEntity });
    assert.equal(waveEntity.removed, false, 'wave entity was unexpectedly discarded');
    const chunkX = Math.floor(waveEntity.x / 16);
    const chunkZ = Math.floor(waveEntity.z / 16);
    assert.ok(Math.abs(chunkX - centerChunkX) <= 1 && Math.abs(chunkZ - centerChunkZ) <= 1,
      'portal mob spawned outside 3x3 extraction range: ' + chunkX + ',' + chunkZ);
    assert.ok(chunkX !== centerChunkX || chunkZ !== centerChunkZ,
      'portal mob spawned inside center chunk: ' + chunkX + ',' + chunkZ);
  }
});

test('巡逻配置全部为僵尸/骷髅/小僵尸混编且全员 MiniBoss，撤离 20 秒后开始', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.ok(config.profiles.length >= 1);
  for (const profile of config.profiles) {
    assert.equal(profile.members.length, 3);
    assert.equal(profile.members.filter(member => member.entity === 'minecraft:skeleton').length, 1);
    assert.equal(profile.members.filter(member => member.entity === 'minecraft:zombie' && member.baby !== true).length, 1);
    assert.equal(profile.members.filter(member => member.entity === 'minecraft:zombie' && member.baby === true).length, 1);
    assert.ok(profile.members.every(member => member.miniboss === true));
  }
  assert.equal(config.extractionPatrol.startDelayTicks, 400);
  assert.ok(config.extractionPatrol.phases.some(phase => phase.id === 'final_climax' && phase.climax === true));
  assert.equal(config.portals.leashSafetyMargin, 16);
  assert.ok(config.portals.leashRange >= 1024);
  for (const profile of config.portals.profiles) {
    assert.ok(profile.waves.every(wave => wave.maxTime === 3600));
  }
});

test('普通巡逻默认三只混编精英，路线中点为玩家快照位置且不调用 setTarget', () => {
  const h = harness();
  const player = h.player('p1');
  h.step(0, 20);
  h.step(60000, 20);
  const mobs = h.spawned();
  assert.equal(mobs.length, 3);
  assert.equal(mobs.filter(mob => mob.type === 'minecraft:skeleton').length, 1);
  assert.equal(mobs.filter(mob => mob.type === 'minecraft:zombie' && !mob.baby).length, 1);
  assert.equal(mobs.filter(mob => mob.type === 'minecraft:zombie' && mob.baby).length, 1);
  for (const mob of mobs) {
    assert.equal(mob.initialized, true);
    assert.equal(mob.miniboss, true);
    assert.ok(mob.powers.length >= 1);
    assert.equal(mob.setTargetCalls, 0);
    assert.equal(mob.persistentData.getString('backroomPatrolOwner'), 'p1');
    assert.equal(mob.persistentData.getString('backroomPatrolKind'), 'normal');
    const routeX = mob.persistentData.getDouble('backroomPatrolAnchorX');
    const endX = mob.persistentData.getDouble('backroomPatrolEndX');
    assert.ok(Math.abs((routeX + endX) / 2 - player.x) < 0.001);
  }
  assert.equal(h.teamJoined.length, 3);
  assert.equal(h.dyeing.length, 3);
  assert.equal(h.dyeing.every(entity => entity.miniboss), true);
});

test('原生目标存在时不覆盖导航，丢失目标后才继续巡逻', () => {
  const h = harness();
  h.player('p1');
  h.step(0, 20);
  h.step(60000, 20);
  const mob = h.spawned()[0];
  const before = mob.moves.length;
  mob.target = { isAlive: () => true };
  h.step(1000, 20);
  assert.equal(mob.moves.length, before);
  mob.target = null;
  h.step(1000, 20);
  assert.ok(mob.moves.length > before);
});

test('每个玩家独立冷却并生成自己的巡逻队', () => {
  const h = harness();
  const first = h.player('p1');
  h.step(0, 20);
  h.step(60000, 20);
  assert.equal(h.spawned().length, 3);
  const second = h.player('p2');
  h.step(0, 20);
  h.step(60000, 20);
  assert.equal(h.spawned().length, 6);
  assert.equal(h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolOwner') === 'p2').length, 3);
  assert.notEqual(first.x, second.x + 1);
});

test('PlayerEvents.tick 在普通世界每 20 tick 才做一次维度探测', () => {
  const h = harness();
  const player = h.player('p1');
  let levelReads = 0;
  const overworld = {
    dimension: 'minecraft:overworld',
    isClientSide: () => false,
    getTime: () => h.tick
  };
  player.getLevel = () => {
    levelReads++;
    return overworld;
  };
  for (let index = 0; index < 19; index++) h.step(50, 1);
  assert.equal(levelReads, 0);
  h.step(50, 1);
  assert.equal(levelReads, 1);
});

test('玩家 tick 门卫不依赖世界时间与玩家 tickCount 对齐', () => {
  const h = harness();
  h.player('p1');
  h.tick = 5;
  h.step(0, 20);
  assert.equal(h.tick % 20, 5);
  const state = h.level.persistentData.getCompound('rainbow_backroom_patrols').getCompound('p1');
  assert.notEqual(state.getString('Run'), '');
});

test('撤离开启 20 秒后才生成挑战门和混编撤离巡逻，目标为撤离电台坐标', () => {
  const h = harness();
  const player = h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 7;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 380);
  assert.equal(h.entities.some(entity => entity.gatewayId && !entity.removed), false);
  assert.equal(h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction').length, 0);
  h.step(0, 20);
  const portal = h.entities.find(entity => entity.gatewayId);
  assert.ok(portal);
  assert.match(portal.gatewayId, /^rainbow:backroom_portal_/);
  const extractionMobs = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.equal(extractionMobs.length, 3);
  assert.equal(extractionMobs.filter(mob => mob.type === 'minecraft:skeleton').length, 1);
  assert.equal(extractionMobs.filter(mob => mob.type === 'minecraft:zombie' && !mob.baby).length, 1);
  assert.equal(extractionMobs.filter(mob => mob.type === 'minecraft:zombie' && mob.baby).length, 1);
  for (const mob of extractionMobs) {
    assert.equal(mob.miniboss, true);
    assert.equal(mob.persistentData.getDouble('backroomPatrolTargetX'), 100.5);
    assert.equal(mob.persistentData.getDouble('backroomPatrolTargetY'), -60.5);
    assert.equal(mob.persistentData.getDouble('backroomPatrolTargetZ'), 100.5);
    assert.equal(mob.setTargetCalls, 0);
  }
  assert.equal(player.x, 100.5);
});

test('撤离取消后清理旧门和增援，重新开启时按新尝试重建', () => {
  const h = harness();
  h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 1;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 400);
  const firstPortal = h.entities.find(entity => entity.gatewayId);
  const firstMobs = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  h.attempt = 0;
  h.step(20, 20);
  assert.equal(firstPortal.removed, true);
  assert.ok(firstMobs.every(mob => mob.removed));
  assert.equal(h.entities.some(entity => entity.gatewayId && !entity.removed), false);
  assert.equal(h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction').length, 0);
  h.attempt = 2;
  h.elapsedTicks = 0;
  h.step(20, 20);
  assert.equal(h.entities.some(entity => entity.gatewayId && !entity.removed), false);
  h.step(0, 400);
  const secondPortal = h.entities.find(entity => entity.gatewayId && !entity.removed);
  assert.ok(secondPortal);
  assert.notEqual(secondPortal.uuid, firstPortal.uuid);
});

test('撤离增援在配置冷却到期时清除上一队并刷新下一队', () => {
  const h = harness();
  h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 1;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 400);
  const first = h.spawned()
    .filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction')
    .map(mob => String(mob.uuid));
  assert.equal(first.length, 3);
  h.step(9000, 180);
  assert.equal(h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction').length, 3);
  h.step(1000, 20);
  const second = h.spawned()
    .filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction')
    .map(mob => String(mob.uuid));
  assert.equal(second.length, 3);
  assert.equal(second.some(id => first.includes(id)), false);
});

test('撤离巡逻交战中的怪物不因寿命到期消失，未交战旧队仍会清理', () => {
  const h = harness();
  h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 1;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 400);
  const first = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.equal(first.length, 3);
  const engaged = first[0];
  engaged.target = { isAlive: () => true };
  h.step(10000, 200);
  assert.equal(engaged.removed, false, 'engaged extraction patrol expired while fighting');
  const after = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.ok(after.some(mob => String(mob.uuid) === String(engaged.uuid)),
    'engaged extraction patrol disappeared after lifetime');
  assert.ok(after.length <= 24, 'extraction patrol count exceeded maxActiveEntities: ' + after.length);
  engaged.target = null;
  h.step(10000, 200);
  assert.equal(engaged.removed, true, 'unengaged extraction patrol did not expire after lifetime');
});

test('撤离阶段随音乐副歌与终章高潮提高波次人数和刷新频率', () => {
  const h = harness();
  const player = h.player('p1');
  h.extractionPos = new BlockPos(100, -61, 100);
  h.attempt = 1;
  h.elapsedTicks = 0;
  h.step(0, 20);
  h.step(0, 400);
  assert.equal(h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction').length, 3);

  // 第一段副歌：42s-57.5s（830-1150 tick），每队 4 只。
  h.tick = 1380;
  h.elapsedTicks = 810;
  h.step(0, 20);
  let chorus = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.equal(chorus.length, 4);
  assert.equal(chorus.filter(mob => mob.type === 'minecraft:skeleton').length >= 1, true);
  assert.equal(chorus.filter(mob => mob.type === 'minecraft:zombie' && mob.baby).length >= 1, true);
  assert.ok(chorus.every(mob => mob.miniboss));

  // 终章高潮：100.5s-127.5s（2010-2550 tick），每队 6 只。
  h.tick = 2380;
  h.elapsedTicks = 1990;
  h.step(0, 20);
  let climax = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.equal(climax.length, 6);
  assert.equal(climax.filter(mob => mob.type === 'minecraft:skeleton').length, 2);
  assert.equal(climax.filter(mob => mob.type === 'minecraft:zombie' && !mob.baby).length, 2);
  assert.equal(climax.filter(mob => mob.type === 'minecraft:zombie' && mob.baby).length, 2);
  assert.ok(climax.every(mob => mob.miniboss));
  const firstClimaxIds = climax.map(mob => String(mob.uuid));

  // 高潮段冷却 80 tick（4 秒）再次刷新，上一波仍可并存。
  h.tick = 2460;
  h.elapsedTicks = 2070;
  h.step(0, 20);
  let refreshed = h.spawned().filter(mob => mob.persistentData.getString('backroomPatrolKind') === 'extraction');
  assert.equal(refreshed.length >= 12, true);
  assert.ok(refreshed.some(mob => firstClimaxIds.indexOf(String(mob.uuid)) < 0));
});
