// 执行真实翻滚饰品脚本，验证注册结构、惯性核心窗口、踏影靴叠层、逆鳞坠与窥隙棱镜。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'roll_curios', 'main.js');
const serverPath = path.join(__dirname, '..', 'server_scripts', 'roll_curios', 'main.js');

class AttributeModifier {
  constructor(uuid, name, amount, operation) {
    this.uuid = String(uuid);
    this.name = name;
    this.amount = amount;
    this.operation = operation;
  }
  getAmount() { return this.amount; }
}

function makeAttribute() {
  return {
    modifiers: new Map(),
    getModifier(uuid) { return this.modifiers.get(String(uuid)) || null; },
    addTransientModifier(modifier) { this.modifiers.set(String(modifier.uuid), modifier); },
    removeModifier(uuid) { this.modifiers.delete(String(uuid)); },
  };
}

function makeNbt() {
  const store = new Map();
  return {
    getBoolean(key) { return store.get(key) === true; },
    putBoolean(key, value) { store.set(key, value); },
    getLong(key) { return store.get(key) || 0; },
    putLong(key, value) { store.set(key, value); },
    getInt(key) { return store.get(key) || 0; },
    putInt(key, value) { store.set(key, value); },
    getDouble(key) { return store.get(key) || 0; },
    putDouble(key, value) { store.set(key, value); },
  };
}

function makePlayer(options = {}) {
  const attributes = { 'combatroll:distance': makeAttribute() };
  const effects = [];
  // 同一个 FoodData 实例必须复用，否则每次 getFoodData() 都会返回新对象，写入丢失。
  const foodData = {
    food: options.food === undefined ? 20 : options.food,
    getFoodLevel() { return this.food; },
    setFoodLevel(value) { this.food = value; },
  };
  const player = {
    id: options.id === undefined ? 1 : options.id,
    age: options.age || 0,
    level: { isClientSide: () => false, getTime: () => options.now || 0, playSound() {} },
    isPlayer: () => true,
    isLiving: () => true,
    isAlive: () => true,
    getId() { return this.id; },
    getUuid: () => ({ toString: () => options.uuid || 'player-uuid' }),
    getDisplayName: () => ({ getString: () => 'Tester' }),
    getX: () => 0,
    getY: () => 64,
    getZ: () => 0,
    getAttribute: id => attributes[id] || null,
    persistentData: makeNbt(),
    potionEffects: { add(id, ticks, amp) { effects.push({ id, ticks, amp }); } },
    effects,
    messages: [],
    setStatusMessage(message) { this.messages.push(message); },
    getFoodData() { return foodData; },
    foodData,
    cooldowns: {
      active: new Map(),
      isOnCooldown(id) { return this.active.has(id); },
      addCooldown(id, ticks) { this.active.set(id, ticks); },
    },
    sendData(channel, data) { (this.sent || (this.sent = [])).push({ channel, data }); },
    attributes,
  };
  return player;
}

function makeMob(options = {}) {
  return {
    id: options.id === undefined ? 2 : options.id,
    level: { isClientSide: () => false },
    isPlayer: () => false,
    isLiving: () => true,
    isAlive: () => true,
    getId() { return this.id; },
    getUuid: () => ({ toString: () => options.uuid || 'mob-uuid' }),
    getX: () => 1,
    getY: () => 64,
    getZ: () => 0,
    potionEffects: {
      list: options.effects || [],
      add(id, ticks, amp) { this.list.push({ id, ticks, amp }); },
    },
  };
}

// TheBuff 桩：只实现本脚本用到的 apply / getInstance，记录附着与来源。
function makeTheBuff() {
  const buffs = [];
  return {
    buffs,
    apply(entity, id, duration, amplifier) {
      let existing = buffs.find(b => b.entity.getId() === entity.getId() && b.id === id);
      if (existing) {
        existing.duration = Math.max(existing.duration, duration);
        return true;
      }
      buffs.push({ entity, id, duration, amplifier, sourceUuid: null });
      return true;
    },
    getInstance(entity, id) {
      let found = buffs.find(b => b.entity.getId() === entity.getId() && b.id === id);
      if (!found) return null;
      return {
        getSourceUuid: () => found.sourceUuid,
        setSource(uuid) { found.sourceUuid = uuid; },
      };
    },
  };
}

function loadScripts(options = {}) {
  const captured = {
    items: [],
    capabilities: {},
    skills: {},
    roll: null,
    evasion: null,
    parry: null,
    hurt: null,
    buffs: [],
  };
  const theBuff = makeTheBuff();

  const itemBuilder = (id) => {
    const builder = {
      displayName() { return builder; },
      texture() { return builder; },
      rarity() { return builder; },
      maxStackSize() { return builder; },
      tag() { return builder; },
      attachCuriosCapability(capability) { captured.capabilities[id] = capability; },
    };
    return builder;
  };

  const makeCapability = () => {
    const capability = { called: new Set(), handlers: {} };
    for (const method of ['curioTick', 'onUnequip', 'onEquip', 'canEquip', 'canUnequip']) {
      capability[method] = (callback) => {
        capability.called.add(method);
        capability.handlers[method] = callback;
        return capability;
      };
    }
    return capability;
  };

  const context = vm.createContext({
    console,
    global: {
      combatRollGetDistance: () => (options.distance === undefined ? 3 : options.distance),
      getCombatRollInfo: () => ({ maxRolls: options.maxRolls === undefined ? 1 : options.maxRolls }),
    },
    Math,
    ForgeRegistries: { ATTRIBUTES: { getValue: () => ({}) } },
    ResourceLocation: class ResourceLocation {
      constructor(id) { this.id = id; }
    },
    UUID: { fromString: value => value },
    AttributeModifier,
    AttributeModifierOperation: { ADDITION: 'ADDITION', MULTIPLY_TOTAL: 'MULTIPLY_TOTAL' },
    everyTicks: (entity, interval) => entity.age % interval === 0,
    hasCurios: (player, id) => (options.curios ? options.curios.includes(id) : true),
    canUnequipNotOnCooldown: () => true,
    CuriosJSCapabilityBuilder: { create: makeCapability },
    TheBuff: theBuff,
    StartupEvents: {
      registry(type, callback) {
        if (type === 'thebuff:buff') {
          callback({
            create(id) {
              const buff = { id };
              const builder = new Proxy({}, {
                get(_target, prop) {
                  if (prop === 'id') return buff.id;
                  return () => builder;
                },
              });
              captured.buffs.push(id);
              return builder;
            },
          });
          return;
        }
        callback({ create(id) { captured.items.push(id); return itemBuilder(id); } });
      },
    },
    ForgeEvents: {
      onEvent(eventId, callback) {
        if (eventId.endsWith('CombatRollEvent')) captured.roll = callback;
        if (eventId.endsWith('ExtremeEvasionTriggeredEvent')) captured.evasion = callback;
        if (eventId.endsWith('ShieldParriedEvent')) captured.parry = callback;
        if (eventId.endsWith('LivingHurtEvent')) captured.hurt = callback;
      },
    },
    NetworkEvents: {
      dataReceived(channel, callback) { captured['net:' + channel] = callback; },
    },
    registerSkill(itemId, handler) { captured.skills[itemId] = handler; },
  });

  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath });
  return { context, captured, theBuff };
}

function makeRollEvent(player) {
  return { getPlayer: () => player, getRollDuration: () => 8 };
}

function makeHurtEvent(victim, amount, attacker, direct) {
  const event = {
    amount,
    canceled: false,
    getEntity: () => victim,
    getSource: () => ({
      getActual: () => attacker,
      getImmediate: () => direct,
      getDirectEntity: () => direct,
    }),
    getAmount() { return this.amount; },
    setAmount(value) { this.amount = value; },
    isCanceled() { return this.canceled; },
    setCanceled(value) { this.canceled = value; },
  };
  return event;
}

test('5 件饰品注册到 charm，踏影靴绑定 curioTick 与 onUnequip', () => {
  const { captured } = loadScripts();
  assert.deepEqual(captured.items.sort(), [
    'rainbow:borrowed_wind',
    'rainbow:inertia_core',
    'rainbow:retort_pendant',
    'rainbow:rift_prism',
    'rainbow:shade_tread',
  ].sort());
  assert.deepEqual(captured.buffs, ['rainbow:rift_opening']);

  const shade = captured.capabilities['rainbow:shade_tread'];
  assert.ok(shade.called.has('curioTick'));
  assert.ok(shade.called.has('onUnequip'));

  const inertia = captured.capabilities['rainbow:inertia_core'];
  assert.equal(inertia.called.has('curioTick'), false);
  assert.equal(typeof captured.skills['rainbow:borrowed_wind'], 'function');
});

test('惯性核心：翻滚开窗后首次近战命中追加伤害，第二次不再追加', () => {
  const { captured } = loadScripts({ distance: 5 });
  const player = makePlayer({ now: 100 });
  const mob = makeMob();

  captured.roll(makeRollEvent(player));
  // 额外伤害 = 2 + (5 - 3) × 0.75 = 3.5
  assert.equal(player.persistentData.getDouble('RollCurioInertiaBonus'), 3.5);

  const first = makeHurtEvent(mob, 10, player, player);
  captured.hurt(first);
  assert.equal(first.amount, 13.5);

  const second = makeHurtEvent(mob, 10, player, player);
  captured.hurt(second);
  assert.equal(second.amount, 10);
});

test('惯性核心：超过 40 tick 窗口后不再追加', () => {
  const { captured } = loadScripts({ distance: 3 });
  const player = makePlayer({ now: 100 });
  const mob = makeMob();

  captured.roll(makeRollEvent(player));
  player.level.getTime = () => 141;

  const event = makeHurtEvent(mob, 10, player, player);
  captured.hurt(event);
  assert.equal(event.amount, 10);
});

test('惯性核心：抛射物（直接实体不是玩家）不消耗窗口', () => {
  // 距离 6：额外伤害 = 2 + (6 - 3) × 0.75 = 4.25 → 四舍五入 4.3
  const { captured } = loadScripts({ distance: 6 });
  const player = makePlayer({ now: 100 });
  const mob = makeMob();
  const arrow = { getId: () => 99 };

  captured.roll(makeRollEvent(player));

  const ranged = makeHurtEvent(mob, 10, player, arrow);
  captured.hurt(ranged);
  assert.equal(ranged.amount, 10);
  assert.equal(player.persistentData.getBoolean('RollCurioInertiaReady'), true);

  const melee = makeHurtEvent(mob, 10, player, player);
  captured.hurt(melee);
  assert.equal(melee.amount, 14.3);
});

test('踏影靴：连续翻滚叠到 3 层后翻滚距离 +1.5，4 秒后清空', () => {
  const { captured } = loadScripts({ curios: ['rainbow:shade_tread'] });
  const player = makePlayer({ now: 100 });
  const attribute = player.attributes['combatroll:distance'];

  captured.roll(makeRollEvent(player));
  player.level.getTime = () => 101;
  captured.roll(makeRollEvent(player));
  player.level.getTime = () => 102;
  captured.roll(makeRollEvent(player));
  player.level.getTime = () => 103;
  captured.roll(makeRollEvent(player));

  assert.equal(player.persistentData.getInt('RollCurioShadeStacks'), 3);
  const modifier = attribute.getModifier('3c7a1d84-52b6-4e0f-9d17-6a8b4c2e5f31');
  assert.equal(modifier.getAmount(), 1.5);

  player.age = 100;
  player.level.getTime = () => 400;
  captured.capabilities['rainbow:shade_tread'].handlers.curioTick({ entity: () => player }, {});
  assert.equal(player.persistentData.getInt('RollCurioShadeStacks'), 0);
  assert.equal(attribute.getModifier('3c7a1d84-52b6-4e0f-9d17-6a8b4c2e5f31'), null);
});

test('踏影靴：同一 tick 的重复翻滚事件只叠一层', () => {
  const { captured } = loadScripts({ curios: ['rainbow:shade_tread'] });
  const player = makePlayer({ now: 100 });

  captured.roll(makeRollEvent(player));
  captured.roll(makeRollEvent(player));

  assert.equal(player.persistentData.getInt('RollCurioShadeStacks'), 1);
});

test('踏影靴：重登丢失 transient 修饰符后按剩余层数回填，且不重复叠加', () => {
  const { captured } = loadScripts({ curios: ['rainbow:shade_tread'] });
  const player = makePlayer({ now: 100 });
  const attribute = player.attributes['combatroll:distance'];
  const uuid = '3c7a1d84-52b6-4e0f-9d17-6a8b4c2e5f31';

  captured.roll(makeRollEvent(player));
  player.level.getTime = () => 101;
  captured.roll(makeRollEvent(player));
  assert.equal(attribute.getModifier(uuid).getAmount(), 1.0);

  // transient 修饰符不落盘：模拟重登后只剩 persistentData 里的层数。
  attribute.removeModifier(uuid);

  player.age = 100;
  player.level.getTime = () => 120;
  const slot = { entity: () => player };
  captured.capabilities['rainbow:shade_tread'].handlers.curioTick(slot, {});
  assert.equal(attribute.getModifier(uuid).getAmount(), 1.0);

  // 再 tick 一次仍应只有一个同值修饰符，不会叠加成 2.0。
  player.age = 110;
  player.level.getTime = () => 130;
  captured.capabilities['rainbow:shade_tread'].handlers.curioTick(slot, {});
  assert.equal(attribute.modifiers.size, 1);
  assert.equal(attribute.getModifier(uuid).getAmount(), 1.0);
});

test('逆鳞坠：极限闪避后给敌对生物上虚弱 II + 缓慢 I，不作用于玩家', () => {
  const { captured } = loadScripts({ curios: ['rainbow:retort_pendant'] });
  const player = makePlayer();
  const mob = makeMob();

  captured.evasion({
    getPlayer: () => player,
    getDamageSource: () => ({ getActual: () => mob }),
  });
  assert.equal(mob.potionEffects.list.length, 2);
  assert.equal(mob.potionEffects.list[0].id, 'minecraft:weakness');
  assert.equal(mob.potionEffects.list[0].amp, 1);
  assert.equal(mob.potionEffects.list[1].id, 'minecraft:slowness');

  const otherPlayer = makeMob({ id: 5 });
  otherPlayer.isPlayer = () => true;
  captured.evasion({
    getPlayer: () => player,
    getDamageSource: () => ({ getActual: () => otherPlayer }),
  });
  assert.equal(otherPlayer.potionEffects.list.length, 0);
});

test('窥隙棱镜：闪避标记破绽，只有标记者对目标增伤 25%', () => {
  const { captured, theBuff } = loadScripts({ curios: ['rainbow:rift_prism'] });
  const player = makePlayer({ uuid: 'owner-uuid' });
  const mob = makeMob();

  captured.evasion({
    getPlayer: () => player,
    getDamageSource: () => ({ getActual: () => mob }),
  });
  assert.equal(theBuff.buffs.length, 1);
  assert.equal(theBuff.buffs[0].id, 'rainbow:rift_opening');
  assert.equal(theBuff.buffs[0].duration, 100);

  const ownHit = makeHurtEvent(mob, 10, player, player);
  captured.hurt(ownHit);
  assert.equal(ownHit.amount, 12.5);

  // 其他玩家攻击带破绽的目标不享受增伤。
  const stranger = makePlayer({ id: 7, uuid: 'stranger-uuid' });
  const strangerHit = makeHurtEvent(mob, 10, stranger, stranger);
  captured.hurt(strangerHit);
  assert.equal(strangerHit.amount, 10);
});

test('窥隙棱镜：盾反也会标记破绽', () => {
  const { captured, theBuff } = loadScripts({ curios: ['rainbow:rift_prism'] });
  const player = makePlayer({ uuid: 'owner-uuid' });
  const mob = makeMob();

  captured.parry({ player, attacker: mob });
  assert.equal(theBuff.buffs.length, 1);
  assert.equal(theBuff.buffs[0].entity.getId(), mob.getId());
});

test('借风符：技能先发 offer，不直接扣饥饿', () => {
  const { captured } = loadScripts({ curios: ['rainbow:borrowed_wind'], maxRolls: 2 });
  const player = makePlayer({ food: 20 });

  captured.skills['rainbow:borrowed_wind']({}, player, {}, false, 0, false);

  const offer = player.sent.find(entry => entry.channel === 'roll_curio_borrowed_wind_offer');
  assert.ok(offer, 'offer should be sent');
  assert.equal(player.getFoodData().getFoodLevel(), 20);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:borrowed_wind'), false);
});

test('借风符：客户端确认后扣 6 点饥饿、进 30 秒冷却并发 grant', () => {
  const { captured } = loadScripts({ curios: ['rainbow:borrowed_wind'], maxRolls: 2 });
  const player = makePlayer({ food: 20 });

  captured.skills['rainbow:borrowed_wind']({}, player, {}, false, 0, false);
  const offer = player.sent.find(entry => entry.channel === 'roll_curio_borrowed_wind_offer');

  captured['net:roll_curio_borrowed_wind_request']({
    player,
    data: { getInt: () => offer.data.seq },
  });

  assert.equal(player.getFoodData().getFoodLevel(), 14);
  assert.equal(player.cooldowns.active.get('rainbow:borrowed_wind'), 600);
  assert.ok(player.sent.find(entry => entry.channel === 'roll_curio_borrowed_wind_grant'));
});

test('借风符：饥饿不足时既不扣费也不发 offer', () => {
  const { captured } = loadScripts({ curios: ['rainbow:borrowed_wind'], maxRolls: 2 });
  // 12 - 6 = 6，不高于 CombatRoll 的 food_level_required(6)，兑换后滚不动。
  const player = makePlayer({ food: 12 });

  captured.skills['rainbow:borrowed_wind']({}, player, {}, false, 0, false);

  assert.equal(player.getFoodData().getFoodLevel(), 12);
  assert.equal(player.sent, undefined);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:borrowed_wind'), false);
});

test('借风符：13 点饥饿刚好可兑换，扣完剩 7 点仍能翻滚', () => {
  const { captured } = loadScripts({ curios: ['rainbow:borrowed_wind'], maxRolls: 2 });
  const player = makePlayer({ food: 13 });

  captured.skills['rainbow:borrowed_wind']({}, player, {}, false, 0, false);
  const offer = player.sent.find(entry => entry.channel === 'roll_curio_borrowed_wind_offer');
  captured['net:roll_curio_borrowed_wind_request']({
    player,
    data: { getInt: () => offer.data.seq },
  });

  assert.equal(player.getFoodData().getFoodLevel(), 7);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:borrowed_wind'), true);
});

test('借风符：伪造/过期的 request 不会扣饥饿', () => {
  const { captured } = loadScripts({ curios: ['rainbow:borrowed_wind'], maxRolls: 2 });
  const player = makePlayer({ food: 20 });

  captured.skills['rainbow:borrowed_wind']({}, player, {}, false, 0, false);

  captured['net:roll_curio_borrowed_wind_request']({
    player,
    data: { getInt: () => 999 },
  });

  assert.equal(player.getFoodData().getFoodLevel(), 20);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:borrowed_wind'), false);
});
