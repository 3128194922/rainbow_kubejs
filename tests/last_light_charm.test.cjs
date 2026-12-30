// 余命图腾：保命窗口改用自定义药水效果 rainbow:last_light_guard 计时，图标复用饰品贴图。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const startupPath = path.join(root, 'startup_scripts', 'last_light_charm', 'main.js');
const serverPath = path.join(root, 'server_scripts', 'last_light_charm', 'main.js');
const ITEM_ID = 'rainbow:last_light_charm';
const EFFECT_ID = 'rainbow:last_light_guard';
const DEATH_EVENT = 'net.minecraftforge.event.entity.living.LivingDeathEvent';

function createBuilder() {
  const builder = {};
  for (const name of [
    'displayName', 'texture', 'maxStackSize', 'rarity', 'tag',
    'beneficial', 'color',
  ]) {
    builder[name] = () => builder;
  }
  builder.attachCuriosCapability = capability => {
    builder.capability = capability;
    return builder;
  };
  return builder;
}

function loadStartup() {
  const listeners = {};
  const created = { item: [], mob_effect: [] };
  const context = {
    console,
    DamageTypeTags: { BYPASSES_INVULNERABILITY: 'bypasses_invulnerability' },
    StartupEvents: {
      registry(type, callback) {
        callback({
          create(id) {
            const builder = createBuilder();
            builder.id = id;
            created[type].push(builder);
            return builder;
          },
        });
      },
    },
    ForgeEvents: {
      onEvent(name, callback) {
        listeners[name] = callback;
      },
    },
    hasCurios(entity, id) {
      return entity.equipped === true && id === ITEM_ID;
    },
    CuriosJSCapabilityBuilder: {
      create() {
        const capability = {
          onUnequipCallback: null,
          canEquip() { return capability; },
          onUnequip(callback) {
            capability.onUnequipCallback = callback;
            return capability;
          },
        };
        return capability;
      },
    },
  };
  context.global = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  return { listeners, created, context };
}

function loadServer(startup) {
  const skills = {};
  const loggedIn = [];
  startup.context.global.curioStatus = () => {};
  const context = {
    console,
    global: startup.context.global,
    Text: { gold: text => text },
    registerSkill(id, callback) {
      skills[id] = callback;
    },
    getCuriosItem(player, id) {
      return player.equipped && id === ITEM_ID ? { isEmpty: () => false } : null;
    },
    PlayerEvents: {
      loggedIn(callback) {
        loggedIn.push(callback);
      },
    },
    ServerEvents: {
      recipes() {},
    },
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath });
  return { skills, loggedIn };
}

function makePlayer(options = {}) {
  const effects = new Set(options.effects || []);
  const player = {
    equipped: options.equipped !== false,
    effects,
    removedEffects: [],
    addedEffects: [],
    cooldown: options.cooldown === true,
    health: options.health === undefined ? 10 : options.health,
    alive: true,
    cancelled: false,
    entityEvents: [],
    clearedEffects: false,
    setHealthCalls: [],
    isPlayer: () => true,
    isAlive() { return player.alive; },
    getHealth() { return player.health; },
    setHealth(value) {
      player.health = value;
      player.setHealthCalls.push(value);
    },
    getEffect(id) {
      return player.effects.has(id) ? { getEffect: () => id } : null;
    },
    removeEffect(id) {
      player.removedEffects.push(id);
      player.effects.delete(id);
    },
    removeAllEffects() {
      player.clearedEffects = true;
      player.effects.clear();
    },
    potionEffects: {
      add(effect, duration, amplifier) {
        player.addedEffects.push({ effect, duration, amplifier });
      },
    },
    cooldowns: {
      isOnCooldown() { return player.cooldown; },
      addCooldown() { player.cooldown = true; },
    },
    level: {
      isClientSide: () => false,
      broadcastEntityEvent(target, id) {
        player.entityEvents.push(id);
      },
    },
  };
  return player;
}

function fireDeath(listeners, player, bypasses) {
  listeners[DEATH_EVENT]({
    getEntity: () => player,
    getSource: () => ({ is: tag => bypasses === true && tag === 'bypasses_invulnerability' }),
    setCanceled() { player.cancelled = true; },
  });
}

test('余命图腾注册自定义保命效果，图标与饰品贴图一致', () => {
  const { created } = loadStartup();
  assert.equal(created.mob_effect.length, 1);
  assert.equal(created.mob_effect[0].id, EFFECT_ID);
  assert.equal(created.item[0].id, ITEM_ID);
  assert.deepEqual(
    fs.readFileSync(path.join(root, 'assets', 'rainbow', 'textures', 'mob_effect', 'last_light_guard.png')),
    fs.readFileSync(path.join(root, 'assets', 'rainbow', 'textures', 'item', 'last_light_charm.png'))
  );
  const lang = fs.readFileSync(path.join(root, 'assets', 'rainbow', 'lang', 'zh_cn.json'), 'utf8');
  assert.match(lang, /"effect\.rainbow\.last_light_guard": "余命庇护"/);
});

test('轮盘激活为玩家添加 60 tick 保命效果并进入冷却，未佩戴或冷却中不生效', () => {
  const startup = loadStartup();
  const { skills } = loadServer(startup);
  const player = makePlayer();
  skills[ITEM_ID](null, player);
  assert.deepEqual(player.addedEffects, [{ effect: EFFECT_ID, duration: 60, amplifier: 0 }]);
  assert.equal(player.cooldown, true);

  const cooling = makePlayer({ cooldown: true });
  skills[ITEM_ID](null, cooling);
  assert.equal(cooling.addedEffects.length, 0);

  const unequipped = makePlayer({ equipped: false });
  skills[ITEM_ID](null, unequipped);
  assert.equal(unequipped.addedEffects.length, 0);
});

test('效果存在时抵挡致命伤并消耗效果，同时结算原版图腾增益', () => {
  const { listeners } = loadStartup();
  const player = makePlayer({ effects: [EFFECT_ID], health: 0 });
  fireDeath(listeners, player, false);
  assert.equal(player.cancelled, true);
  assert.equal(player.health, 1);
  assert.equal(player.effects.has(EFFECT_ID), false);
  assert.equal(player.clearedEffects, true);
  assert.deepEqual(player.addedEffects, [
    { effect: 'minecraft:regeneration', duration: 900, amplifier: 1 },
    { effect: 'minecraft:absorption', duration: 100, amplifier: 1 },
    { effect: 'minecraft:fire_resistance', duration: 800, amplifier: 0 },
  ]);
  assert.deepEqual(player.entityEvents, [35]);
});

test('效果不存在或已过期时不保命', () => {
  const { listeners } = loadStartup();
  const player = makePlayer({ health: 0 });
  fireDeath(listeners, player, false);
  assert.equal(player.cancelled, false);
  assert.equal(player.health, 0);
  assert.equal(player.addedEffects.length, 0);
});

test('虚空等可绕过图腾的伤害不保命，并结束当前保命效果', () => {
  const { listeners } = loadStartup();
  const player = makePlayer({ effects: [EFFECT_ID], health: 0 });
  fireDeath(listeners, player, true);
  assert.equal(player.cancelled, false);
  assert.equal(player.effects.has(EFFECT_ID), false);
  assert.equal(player.addedEffects.length, 0);
});

test('卸下饰品与重新登录都会移除保命效果', () => {
  const startup = loadStartup();
  const { loggedIn } = loadServer(startup);
  const unequipped = makePlayer({ effects: [EFFECT_ID] });
  startup.created.item[0].capability.onUnequipCallback({ entity: () => unequipped });
  assert.equal(unequipped.effects.has(EFFECT_ID), false);

  const relogin = makePlayer({ effects: [EFFECT_ID] });
  loggedIn[0]({ player: relogin });
  assert.equal(relogin.effects.has(EFFECT_ID), false);
});
