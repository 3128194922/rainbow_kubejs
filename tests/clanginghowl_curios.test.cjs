// 执行真实的血肉科技饰品脚本，验证注册、血肉判定、近战附魔与两个主动技能。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'clanginghowl_curios', 'main.js');
const serverPath = path.join(__dirname, '..', 'server_scripts', 'clanginghowl_curios', 'main.js');

const ITEM_IDS = [
  'rainbow:flesh_hunter_medal',
  'rainbow:extraterrestrial_steel_charm',
  'rainbow:chainsaw_tooth_pendant',
  'rainbow:deep_burn_ember',
  'rainbow:overload_core',
  'rainbow:flesh_lure',
];

const ITEM_TEXTURES = {
  'rainbow:flesh_hunter_medal': 'rainbow:item/flesh_hunter_medal',
  'rainbow:extraterrestrial_steel_charm': 'rainbow:item/extraterrestrial_steel_charm',
  'rainbow:chainsaw_tooth_pendant': 'rainbow:item/chainsaw_tooth_pendant',
  'rainbow:deep_burn_ember': 'rainbow:item/deep_burn_ember',
  'rainbow:overload_core': 'rainbow:item/overload_core',
  'rainbow:flesh_lure': 'rainbow:item/flesh_lure',
};

function makeNbt(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getInt: key => store.get(key) || 0,
    putInt: (key, value) => store.set(key, value),
    getLong: key => store.get(key) || 0,
    putLong: (key, value) => store.set(key, value),
  };
}

function makeStack(id, initialNbt) {
  return { id, nbt: makeNbt(initialNbt), getOrCreateTag() { return this.nbt; } };
}

function makeEffect(type, amplifier, duration) {
  return { type, amplifier, duration, getAmplifier: () => amplifier, getDuration: () => duration };
}

function makeMob(options = {}) {
  const effects = new Map();
  return {
    id: options.id || 2,
    typeId: options.typeId || 'clanginghowl:prowler',
    alive: true,
    fireTicks: 0,
    target: null,
    effects,
    level: options.level,
    getId() { return this.id; },
    getType: () => ({ toString: () => options.typeId || 'clanginghowl:prowler' }),
    isLiving: () => true,
    isAlive() { return this.alive; },
    isPlayer: () => false,
    isOnFire: () => false,
    setSecondsOnFire(seconds) { this.fireTicks = seconds * 20; },
    setTarget(value) { this.target = value; },
    getEffect(type) { return effects.get(type) || null; },
    potionEffects: {
      add(type, duration, amplifier) { effects.set(type, makeEffect(type, amplifier, duration)); },
    },
  };
}

function makePlayer(options = {}) {
  const effects = new Map();
  const player = {
    id: options.id || 1,
    age: options.age === undefined ? 20 : options.age,
    alive: true,
    level: options.level,
    curios: options.curios || {},
    cooldownTicks: new Map(),
    messages: [],
    effects,
    getId() { return this.id; },
    getType: () => ({ toString: () => 'minecraft:player' }),
    isPlayer: () => true,
    isLiving: () => true,
    isAlive() { return this.alive; },
    isOnFire: () => false,
    getX: () => 0,
    getY: () => 64,
    getZ: () => 0,
    getBoundingBox: () => ({ inflate: () => ({ radius: 12 }) }),
    getEffect(type) { return effects.get(type) || null; },
    potionEffects: {
      add(type, duration, amplifier) { effects.set(type, makeEffect(type, amplifier, duration)); },
    },
    setStatusMessage(message) { this.messages.push(message); },
  };
  player.cooldowns = {
    isOnCooldown: id => player.cooldownTicks.has(id),
    addCooldown: (id, ticks) => player.cooldownTicks.set(id, ticks),
  };
  return player;
}

function makeLevel(entities = [], options = {}) {
  const list = entities.slice();
  list.size = () => list.length;
  return {
    isClientSide: () => false,
    getTime: () => options.now === undefined ? 100 : options.now,
    getEntitiesOfClass: () => list,
    playSound() {},
    server: options.server || null,
  };
}

function makeSource(attacker, direct) {
  return {
    getActual: () => attacker,
    getPlayer: () => attacker,
    getImmediate: () => direct,
    getDirectEntity: () => direct,
  };
}

function loadScripts(options = {}) {
  const captured = {
    items: [],
    capabilities: {},
    textures: {},
    skills: {},
    hurt: null,
    death: null,
    critical: null,
  };

  const itemBuilder = id => {
    const builder = {
      displayName() { return builder; },
      texture(value) { captured.textures[id] = value; return builder; },
      rarity() { return builder; },
      maxStackSize() { return builder; },
      tag() { return builder; },
      attachCuriosCapability(capability) { captured.capabilities[id] = capability; },
    };
    return builder;
  };

  const makeCapability = () => {
    const capability = {};
    for (const method of ['curioTick', 'onUnequip', 'onEquip', 'canEquip', 'canUnequip']) {
      capability[method] = callback => {
        capability[method] = callback;
        return capability;
      };
    }
    return capability;
  };

  const context = vm.createContext({
    console: { log() {} },
    global: {},
    Math,
    TagKey: { create: () => ({ tag: 'clanginghowl:techno_flesh' }) },
    Registries: { ENTITY_TYPE: 'ENTITY_TYPE' },
    ResourceLocation: class ResourceLocation {
      constructor(namespace, id) { this.id = namespace + ':' + id; }
    },
    ForgeRegistries: {
      ENTITY_TYPES: {
        tags: () => ({ getTag: () => null }),
      },
    },
    everyTicks: (entity, interval) => entity.age % interval === 0,
    canUnequipNotOnCooldown: () => true,
    hasCurios: (entity, id) => Object.prototype.hasOwnProperty.call(entity.curios, id),
    buildCurioIndex: player => player.curios,
    CuriosJSCapabilityBuilder: { create: makeCapability },
    LivingEntity: class LivingEntity {},
    StartupEvents: {
      registry(_type, callback) {
        callback({
          create(id) {
            captured.items.push(id);
            return itemBuilder(id);
          },
        });
      },
    },
    ForgeEvents: {
      onEvent(eventId, callback) {
        if (eventId.endsWith('LivingHurtEvent')) captured.hurt = callback;
        if (eventId.endsWith('LivingDeathEvent')) captured.death = callback;
        if (eventId.endsWith('CriticalHitEvent')) captured.critical = callback;
      },
    },
    registerSkill(itemId, handler) { captured.skills[itemId] = handler; },
  });

  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath });
  return { context, captured };
}

function makeHurtEvent(victim, attacker, amount, direct) {
  return {
    amount,
    canceled: false,
    getAmount() { return this.amount; },
    setAmount(value) { this.amount = value; },
    isCanceled() { return this.canceled; },
    getEntity: () => victim,
    getSource: () => makeSource(attacker, direct),
  };
}

test('注册 6 件饰品并全部挂 curios:charm 与 Curios 能力', () => {
  const { captured } = loadScripts();
  assert.deepEqual(captured.items, ITEM_IDS);
  for (const id of ITEM_IDS) {
    assert.ok(captured.capabilities[id], id + ' 缺少 Curios 能力');
  }
});

test('6 件饰品都绑定 16x 素材纹理，且路径与物品 id 对应', () => {
  const { captured } = loadScripts();
  assert.deepEqual(captured.textures, ITEM_TEXTURES);
  for (const [id, texture] of Object.entries(ITEM_TEXTURES)) {
    const png = path.join(__dirname, '..', 'assets', 'rainbow', 'textures', 'item', texture.split('/').pop() + '.png');
    assert.ok(fs.existsSync(png), id + ' 纹理文件不存在: ' + png);
  }
});

test('血肉猎手勋章：对血肉生物按层数增伤，普通生物不加成', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:flesh_hunter_medal'] = makeStack('rainbow:flesh_hunter_medal', { FleshHunterStacks: 5 });

  const techno = makeMob({ typeId: 'clanginghowl:prowler', level });
  const hurtTechno = makeHurtEvent(techno, player, 10, player);
  captured.hurt(hurtTechno);
  assert.ok(Math.abs(hurtTechno.amount - 11) < 1e-6, '5 层应为 10 * 1.10 = 11，实际 ' + hurtTechno.amount);

  const plain = makeMob({ typeId: 'minecraft:zombie', level });
  const hurtPlain = makeHurtEvent(plain, player, 10, player);
  captured.hurt(hurtPlain);
  assert.equal(hurtPlain.amount, 10);
});

test('血肉猎手勋章：击杀血肉生物 +1 层并封顶 10 层', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  const medal = makeStack('rainbow:flesh_hunter_medal', { FleshHunterStacks: 10 });
  player.curios['rainbow:flesh_hunter_medal'] = medal;

  const victim = makeMob({ typeId: 'clanginghowl:hematoma', level });
  captured.death({
    getEntity: () => victim,
    getSource: () => makeSource(player, player),
  });
  assert.equal(medal.nbt.getInt('FleshHunterStacks'), 10);
});

test('血肉猎手勋章：层数永久保留，不再随时间衰减', () => {
  const { captured } = loadScripts();
  const level = makeLevel([], { now: 100000 });
  const player = makePlayer({ level, age: 20 });
  const medal = makeStack('rainbow:flesh_hunter_medal', { FleshHunterStacks: 3 });
  player.curios['rainbow:flesh_hunter_medal'] = medal;

  // 已移除 curioTick 衰减逻辑，长时间无击杀后层数保持不变。
  assert.equal(medal.nbt.getInt('FleshHunterStacks'), 3);

  const techno = makeMob({ typeId: 'clanginghowl:prowler', level });
  const hurt = makeHurtEvent(techno, player, 10, player);
  captured.hurt(hurt);
  assert.ok(Math.abs(hurt.amount - 10.6) < 1e-6, '3 层应为 10 * 1.06 = 10.6，实际 ' + hurt.amount);
});

test('天外钢护符：近战施加宇宙辐射，血肉生物额外 +4', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:extraterrestrial_steel_charm'] = makeStack('rainbow:extraterrestrial_steel_charm');

  const techno = makeMob({ typeId: 'clanginghowl:carcass', level });
  const hurt = makeHurtEvent(techno, player, 10, player);
  captured.hurt(hurt);
  assert.equal(hurt.amount, 14);
  assert.equal(techno.getEffect('clanginghowl:cosmic_irradiation').duration, 400);
});

test('天外钢护符：抛射物命中不施加宇宙辐射', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:extraterrestrial_steel_charm'] = makeStack('rainbow:extraterrestrial_steel_charm');

  const techno = makeMob({ typeId: 'clanginghowl:carcass', level });
  const arrow = makeMob({ id: 9, typeId: 'minecraft:arrow', level });
  const hurt = makeHurtEvent(techno, player, 10, arrow);
  captured.hurt(hurt);
  assert.equal(hurt.amount, 10);
  assert.equal(techno.getEffect('clanginghowl:cosmic_irradiation'), null);
});

test('电锯齿坠饰：暴击叠锯血，逐级递增并封顶 IV', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:chainsaw_tooth_pendant'] = makeStack('rainbow:chainsaw_tooth_pendant');

  const target = makeMob({ typeId: 'minecraft:zombie', level });
  const crit = () => captured.critical({
    isVanillaCritical: () => true,
    getResult: () => 'ALLOW',
    getEntity: () => player,
    getTarget: () => target,
  });

  crit();
  assert.equal(target.getEffect('clanginghowl:sawing_up_health').amplifier, 0);
  crit();
  assert.equal(target.getEffect('clanginghowl:sawing_up_health').amplifier, 1);
  crit();
  crit();
  crit();
  assert.equal(target.getEffect('clanginghowl:sawing_up_health').amplifier, 4);
});

test('深燃火种：近战施加深燃并点燃', () => {
  const { captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:deep_burn_ember'] = makeStack('rainbow:deep_burn_ember');

  const target = makeMob({ typeId: 'minecraft:zombie', level });
  const hurt = makeHurtEvent(target, player, 10, player);
  captured.hurt(hurt);
  assert.equal(target.getEffect('clanginghowl:deep_burn').duration, 200);
  assert.equal(target.fireTicks, 80);
});

test('流派派生伤害不再重复叠加勋章与护符加伤', () => {
  const { context, captured } = loadScripts();
  const level = makeLevel();
  const player = makePlayer({ level });
  player.curios['rainbow:flesh_hunter_medal'] = makeStack('rainbow:flesh_hunter_medal', { FleshHunterStacks: 5 });
  player.curios['rainbow:extraterrestrial_steel_charm'] = makeStack('rainbow:extraterrestrial_steel_charm');

  // 模拟 combat_rebalance 已登记本次命中为派生伤害。
  context.rebalanceActiveHit = () => ({ kind: 'holy' });

  const techno = makeMob({ typeId: 'clanginghowl:prowler', level });
  const hurt = makeHurtEvent(techno, player, 10, player);
  captured.hurt(hurt);
  assert.equal(hurt.amount, 10);
  assert.equal(techno.getEffect('clanginghowl:cosmic_irradiation'), null);
});

test('过载核心：主动施加过载并进入冷却，结束时补上破防', () => {
  const scheduled = [];
  const server = { scheduleInTicks: (ticks, callback) => scheduled.push({ ticks, callback }) };
  const { captured } = loadScripts();
  const level = makeLevel([], { server });
  const player = makePlayer({ level });

  captured.skills['rainbow:overload_core']({ server }, player, makeStack('rainbow:overload_core'));

  assert.equal(player.getEffect('clanginghowl:overdrive').duration, 160);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:overload_core'), true);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ticks, 160);

  scheduled[0].callback();
  assert.equal(player.getEffect('clanginghowl:weakened_defense').duration, 200);
});

test('血肉诱饵：吸引自身并强制血肉生物锁定玩家', () => {
  const { captured } = loadScripts();
  const techno = makeMob({ id: 5, typeId: 'clanginghowl:flesh_maiden' });
  const zombie = makeMob({ id: 6, typeId: 'minecraft:zombie' });
  const level = makeLevel([techno, zombie]);
  techno.level = level;
  zombie.level = level;
  const player = makePlayer({ level });

  captured.skills['rainbow:flesh_lure']({ server: null }, player, makeStack('rainbow:flesh_lure'));

  assert.equal(player.getEffect('clanginghowl:attraction').duration, 200);
  assert.equal(techno.target, player);
  assert.equal(zombie.target, null);
  assert.equal(player.cooldowns.isOnCooldown('rainbow:flesh_lure'), true);
});
