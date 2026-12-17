// 执行真实鼠王哨子召唤逻辑，验证老鼠携带下班时间且寿命与主动技能冷却一致。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'server_scripts', 'cac_curios', 'main.js'), 'utf8');
const OFF_WORK_EFFECT = { id: 'rainbow:off_work_time' };
const RAT_COOLDOWN_TICKS = 1200;

function loadHarness(options = {}) {
  const effectLookups = [];
  class ResourceLocation {
    constructor(namespace, value) {
      this.namespace = namespace;
      this.value = value;
    }

    toString() {
      return `${this.namespace}:${this.value}`;
    }
  }

  class BlockPos {
    constructor(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }

  const sandbox = {
    console,
    BlockPos,
    ResourceLocation,
    ForgeRegistries: {
      MOB_EFFECTS: {
        getValue(id) {
          effectLookups.push(id.toString());
          return options.effect === undefined ? OFF_WORK_EFFECT : options.effect;
        }
      }
    },
    ServerEvents: {
      tags() {},
      tick() {}
    },
    ItemEvents: { rightClicked() {} },
    EntityEvents: { hurt() {} }
  };
  sandbox.global = sandbox;

  vm.runInNewContext(
    `${script}\nthis.__ratWhistleApi = { cacSummonRats, cacUseRatKingWhistle, cacTickRatKingWhistle };\n`,
    sandbox,
    { filename: 'cac_curios/main.js' }
  );
  return { api: sandbox.__ratWhistleApi, effectLookups };
}

function createRat(type) {
  const data = {};
  const effects = [];
  const rat = {
    type,
    alive: true,
    spawned: false,
    effects,
    persistentData: {
      raw: data,
      putString(key, value) { data[key] = value; },
      putDouble(key, value) { data[key] = value; },
      getString(key) { return data[key] || ''; },
      getDouble(key) { return data[key] || 0; },
      contains(key) { return Object.prototype.hasOwnProperty.call(data, key); }
    },
    potionEffects: {
      add(...args) { effects.push(args); }
    },
    setPos(x, y, z) { rat.position = [x, y, z]; },
    setRotation(yaw, pitch) { rat.rotation = [yaw, pitch]; },
    setTame(value) { rat.tame = value; },
    setOwnerUUID(uuid) { rat.owner = uuid.toString(); },
    setOrderedToSit() {},
    setTarget() {},
    setDirty() {},
    setPersistenceRequired() { rat.persistenceRequired = true; },
    spawn() {
      rat.spawned = true;
      return true;
    },
    isAlive() { return rat.alive; },
    getType() { return type; },
    discard() { rat.alive = false; }
  };
  return rat;
}

function makePlayer(options = {}) {
  const state = {
    time: options.time === undefined ? 1000 : options.time,
    rats: [],
    activeRats: options.activeRats || [],
    cooldownCalls: [],
    messages: []
  };

  function blockState(solid) {
    return {
      getCollisionShape() { return { isEmpty: () => !solid }; },
      getFluidState() { return { isEmpty: () => true }; },
      blocksMotion() { return solid; }
    };
  }

  const player = {
    uuid: { toString: () => 'owner-uuid' },
    isPlayer() { return true; },
    x: 0.5,
    y: 64,
    z: 0.5,
    yaw: 0,
    boundingBox: { inflate: () => ({}) },
    level: {
      isClientSide() { return false; },
      getTime() { return state.time; },
      getMinBuildHeight() { return -64; },
      getMaxBuildHeight() { return 320; },
      getBlockState(pos) { return blockState(pos.y < Math.floor(player.y)); },
      getEntitiesWithin() { return state.activeRats; },
      createEntity(type) {
        const rat = createRat(type);
        state.rats.push(rat);
        return rat;
      },
      playSound() {}
    },
    cooldowns: {
      isOnCooldown() { return options.onCooldown === true; },
      addCooldown(id, ticks) { state.cooldownCalls.push([id, ticks]); }
    },
    setStatusMessage(message) { state.messages.push(String(message)); }
  };
  return { player, state };
}

test('鼠王哨子给每只鼠附加与主动技能冷却相同持续时间的下班时间', () => {
  const harness = loadHarness();
  const { player, state } = makePlayer();

  harness.api.cacUseRatKingWhistle(player, {});

  assert.equal(state.rats.length, 3);
  assert.deepEqual(state.cooldownCalls, [['rainbow:rat_king_whistle', RAT_COOLDOWN_TICKS]]);
  assert.deepEqual(harness.effectLookups, ['rainbow:off_work_time']);
  for (const rat of state.rats) {
    assert.equal(rat.spawned, true);
    assert.equal(rat.effects.length, 1);
    assert.equal(rat.effects[0][0], OFF_WORK_EFFECT);
    assert.equal(rat.effects[0][1], RAT_COOLDOWN_TICKS);
    assert.equal(rat.effects[0][2], 0);
    assert.equal(rat.effects[0][3], false);
    assert.equal(rat.effects[0][4], false);
    assert.equal(rat.persistentData.raw.CACCurioExpire, state.time + RAT_COOLDOWN_TICKS);
  }
  assert.match(state.messages[0], /60 秒/);
});

test('下班时间效果缺失时鼠群仍按主动技能冷却时间到期清理', () => {
  const harness = loadHarness({ effect: null });
  const { player, state } = makePlayer();

  harness.api.cacUseRatKingWhistle(player, {});

  assert.equal(state.rats.length, 3);
  for (const rat of state.rats) {
    assert.equal(rat.effects.length, 0);
    assert.equal(rat.persistentData.raw.CACCurioExpire, state.time + RAT_COOLDOWN_TICKS);
  }
});

test('缺失到期时间的旧鼠按当前主动技能冷却时间补齐', () => {
  const harness = loadHarness();
  const rat = createRat('caverns_and_chasms:rat');
  rat.persistentData.putString('CACCurioOwner', 'owner-uuid');
  const { player, state } = makePlayer({ time: 20, activeRats: [rat] });

  harness.api.cacTickRatKingWhistle({ entity: () => player }, {});

  assert.equal(rat.persistentData.raw.CACCurioExpire, 20 + RAT_COOLDOWN_TICKS);
  assert.equal(rat.alive, true);
  assert.equal(state.rats.length, 0);
});
