// 火冰融化、电冰超导与元素反应提示：加载实际脚本，使用最小 Java 实体替身。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function read(relative) {
    return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

class LivingEntity {}

function makeData() {
    const values = new Map();
    return {
        values,
        getLong(key) { return values.get(key) || 0; },
        putLong(key, value) { values.set(key, value); },
        getInt(key) { return values.get(key) || 0; },
        putInt(key, value) { values.set(key, value); },
        getBoolean(key) { return values.get(key) === true; },
        putBoolean(key, value) { values.set(key, value); },
    };
}

class FakeEntity extends LivingEntity {
    constructor(id, x = 0, options = {}) {
        super();
        this.id = id;
        this.x = x;
        this.y = 0;
        this.z = 0;
        this.frozen = false;
        this.dead = false;
        this.player = options.player === true;
        this.spectator = options.spectator === true;
        this.effects = new Set(options.effects || []);
        this.persistentData = makeData();
        this.commands = [];
        this.scanCount = 0;
        this.time = options.time == null ? 100 : options.time;
        this.nearby = options.nearby || [];
        const owner = this;
        this.level = {
            getTime: () => owner.time,
            isClientSide: () => false,
            server: {
                runCommandSilent(command) { owner.commands.push(command); },
            },
            getEntitiesWithin() {
                owner.scanCount++;
                return owner.nearby;
            },
        };
    }

    getId() { return this.id; }
    getX() { return this.x; }
    getY() { return this.y; }
    getZ() { return this.z; }
    getBbHeight() { return 1.8; }
    getBoundingBox() { return { inflate: () => ({}) }; }
    isDeadOrDying() { return this.dead; }
    isPlayer() { return this.player; }
    isSpectator() { return this.spectator; }
    hasEffect(id) { return this.effects.has(id); }
    getUuid() { return { toString: () => 'uuid-' + this.id }; }
    getDisplayName() { return { getString: () => 'Attacker-' + this.id }; }
}

function makeSource(attacker) {
    return {
        getActual() { return attacker; },
        getType() { return 'minecraft:player_attack'; },
    };
}

function loadReactionHarness() {
    const texts = [];
    const applied = [];
    const rebuiltFreeze = [];
    const meltCalls = [];
    const sandbox = {
        console: { log() {} },
        global: {
            sendParticleText(entity, x, y, z, text, color) {
                texts.push({ entity, x, y, z, text, color });
                return true;
            },
            isFrozen: entity => entity.frozen,
            meltFreeze(entity) {
                meltCalls.push(entity);
                if (!entity.frozen) return false;
                entity.frozen = false;
                return true;
            },
            canFreezeEntity: entity => !entity.dead,
            isFreezableEntity: entity => entity != null,
            getRemainingHardFreezeTicks: entity => entity.remaining == null ? 0 : entity.remaining,
            applyHardFreezeForTicks(entity, ticks) {
                rebuiltFreeze.push({ entity, ticks });
                entity.remaining = ticks;
                entity.frozen = true;
                return true;
            },
        },
        LivingEntity,
        FreezableMob: FakeEntity,
        DamageTypeTags: {
            IS_FIRE: { id: 'minecraft:is_fire' },
        },
    };

    const buffs = new Map();
    sandbox.TheBuff = {
        apply(target, id, duration, amplifier) {
            applied.push({ target, id, duration, amplifier });
            if (!buffs.has(target)) buffs.set(target, new Map());
            buffs.get(target).set(id, {
                duration,
                amplifier,
                source: null,
                setSource(uuid, name) { this.source = { uuid, name }; },
            });
            return true;
        },
        setDuration(target, id, duration) {
            const instance = this.getInstance(target, id);
            if (instance) instance.duration = duration;
            return true;
        },
        getInstance(target, id) {
            return target && buffs.has(target) ? buffs.get(target).get(id) || null : null;
        },
    };

    vm.createContext(sandbox);
    vm.runInContext(read('server_scripts/elemental_reactions/main.js'), sandbox, {
        filename: 'server_scripts/elemental_reactions/main.js',
    });
    return { sandbox, texts, applied, rebuiltFreeze, meltCalls, buffs };
}

function runStartupHarness() {
    const listeners = new Map();
    const buffSpecs = [];
    const overloadTexts = [];
    const sandbox = {
        console: { log() {} },
        LivingEntity,
        DamageTypeTags: {
            IS_FIRE: { id: 'minecraft:is_fire' },
        },
        StartupEvents: {
            registry(type, callback) {
                if (type !== 'thebuff:buff') return;
                callback({
                    create(id) {
                        const spec = { id };
                        buffSpecs.push(spec);
                        const builder = {
                            name() { return builder; },
                            color() { return builder; },
                            category() { return builder; },
                            maxLevel() { return builder; },
                            applyImmediately() { return builder; },
                            showInHud() { return builder; },
                        };
                        return builder;
                    },
                });
            },
        },
        ForgeEvents: {
            onEvent(name, handler) { listeners.set(name.split('.').pop(), handler); },
        },
        TheBuff: {
            getInstance(target, id) {
                if (target.activeBuffs && target.activeBuffs.has(id)) {
                    return target.activeBuffs.get(id);
                }
                if (id === 'rainbow:melting_vulnerability' && target.activeMelt) {
                    return { id, amplifier: 0 };
                }
                return null;
            },
        },
        global: {
            showElementalReactionOverload(entity) {
                overloadTexts.push(entity);
            },
        },
    };
    sandbox.src = read('startup_scripts/elemental_reactions/main.js');
    vm.createContext(sandbox);
    vm.runInContext(sandbox.src, sandbox, {
        filename: 'startup_scripts/elemental_reactions/main.js',
    });
    return { sandbox, listeners, buffSpecs, overloadTexts };
}

function makeHurtEvent(victim, amount, damageType) {
    let current = amount;
    return {
        isCanceled: () => false,
        getEntity: () => victim,
        getSource: () => ({ getType: () => damageType }),
        getAmount: () => current,
        setAmount(value) { current = value; },
        currentAmount() { return current; },
    };
}

function makeAttackEvent(victim, source) {
    return {
        isCanceled: () => false,
        getEntity: () => victim,
        getSource: () => source,
    };
}

function makeFireSource(attacker) {
    return {
        getActual: () => attacker,
        getType: () => 'minecraft:in_fire',
        is: tag => tag.id === 'minecraft:is_fire',
    };
}

test('融化：直接火伤解除硬控、施加 50% 易伤并播放灭火音效与蒸汽粒子', () => {
    const harness = loadReactionHarness();
    const target = new FakeEntity(1);
    target.frozen = true;
    const attacker = new FakeEntity(2);

    const reacted = harness.sandbox.global.handleElementalFireReaction(target, makeSource(attacker));

    assert.equal(reacted, true);
    assert.equal(target.frozen, false);
    assert.equal(harness.applied.length, 1);
    assert.equal(harness.applied[0].id, 'rainbow:melting_vulnerability');
    assert.equal(harness.applied[0].duration, 100);
    assert.equal(harness.applied[0].amplifier, 0);
    assert.ok(target.commands.some(command => command.includes('minecraft:block.fire.extinguish')));
    assert.ok(target.commands.some(command => command.includes('particle minecraft:cloud')));
    assert.deepEqual(harness.texts.map(entry => entry.text), ['融化']);
    assert.equal(harness.texts[0].color, 0xFFFFFF);
});

test('融化：易伤持续期间再次融化只解除控制，不叠加也不刷新时长', () => {
    const harness = loadReactionHarness();
    const target = new FakeEntity(1);
    const attacker = new FakeEntity(2);

    target.frozen = true;
    harness.sandbox.global.handleElementalFireReaction(target, makeSource(attacker));
    target.time = 110;
    target.frozen = true;
    harness.sandbox.global.handleElementalFireReaction(target, makeSource(attacker));

    assert.equal(harness.applied.length, 1);
    assert.equal(harness.texts.filter(entry => entry.text === '融化').length, 2);
});

test('融化：感电目标优先超载，环境火也能触发完整融化', () => {
    const harness = loadReactionHarness();
    const shocked = new FakeEntity(1, 0, { effects: ['eeeabsmobs:electrified_effect'] });
    shocked.frozen = true;
    const attacker = new FakeEntity(2);
    assert.equal(
        harness.sandbox.global.handleElementalFireReaction(shocked, makeSource(attacker)),
        false
    );
    assert.equal(shocked.frozen, true);
    assert.equal(harness.applied.length, 0);

    const environmental = new FakeEntity(3);
    environmental.frozen = true;
    const environmentalReacted = harness.sandbox.global.handleElementalFireReaction(
        environmental,
        makeSource(null)
    );
    assert.equal(environmentalReacted, true);
    assert.equal(environmental.frozen, false);
    assert.equal(harness.applied.length, 1);
    assert.equal(harness.applied[0].id, 'rainbow:melting_vulnerability');
    assert.deepEqual(harness.texts.map(entry => entry.text), ['融化']);
    assert.equal(harness.texts[0].color, 0xFFFFFF);

    const unfrozen = new FakeEntity(4);
    assert.equal(
        harness.sandbox.global.handleElementalFireReaction(unfrozen, makeSource(null)),
        false
    );
    assert.equal(harness.applied.length, 1);
    assert.equal(harness.texts.length, 1);
});

test('融化：命中前已有感电时，即使第三方先清除感电也不会同次再触发融化', () => {
    const startup = runStartupHarness();
    const reaction = loadReactionHarness();
    const target = new FakeEntity(1, 0, { effects: ['eeeabsmobs:electrified_effect'] });
    target.frozen = true;
    const attacker = new FakeEntity(2);
    const source = makeFireSource(attacker);

    startup.listeners.get('LivingAttackEvent')(makeAttackEvent(target, source));
    target.effects.clear();
    const reacted = reaction.sandbox.global.handleElementalFireReaction(target, source);

    assert.equal(reacted, false);
    assert.equal(target.frozen, true);
    assert.equal(reaction.applied.length, 0);
});

test('融化：MoreFire 转成的无攻击者火焰仍能凭命中前快照保持超载优先', () => {
    const startup = runStartupHarness();
    const reaction = loadReactionHarness();
    const target = new FakeEntity(1, 0, { effects: ['eeeabsmobs:electrified_effect'] });
    target.frozen = true;
    const source = makeFireSource(null);

    startup.listeners.get('LivingAttackEvent')(makeAttackEvent(target, source));
    target.effects.clear();

    assert.equal(
        reaction.sandbox.global.handleElementalFireReaction(target, source),
        false
    );
    assert.equal(target.frozen, true);
});

test('超导：只复制剩余硬控，按距离取前 6 个合法目标并显示雪粒子与文字', () => {
    const harness = loadReactionHarness();
    const source = new FakeEntity(1);
    source.frozen = true;
    source.remaining = 80;
    const targets = [];
    for (let index = 0; index < 7; index++) {
        const target = new FakeEntity(10 + index, 1 + index * 0.4);
        targets.push(target);
    }
    const player = new FakeEntity(30, 0.2, { player: true });
    const dead = new FakeEntity(31, 0.3);
    dead.dead = true;
    source.nearby = [source, ...targets.slice().reverse(), player, dead];

    const reacted = harness.sandbox.global.handleElementalSuperconduction(
        source,
        makeSource(new FakeEntity(99))
    );

    assert.equal(reacted, true);
    assert.equal(harness.rebuiltFreeze.length, 6);
    assert.ok(harness.rebuiltFreeze.every(entry => entry.ticks === 80));
    assert.ok(harness.rebuiltFreeze.every(entry => entry.entity !== source));
    assert.ok(harness.rebuiltFreeze.some(entry => entry.entity.getId() === 10));
    assert.ok(!harness.rebuiltFreeze.some(entry => entry.entity.getId() === 16));
    assert.equal(source.commands.filter(command => command.includes('snowflake')).length, 7);
    assert.deepEqual(harness.texts.map(entry => entry.text), ['超导']);
    assert.equal(harness.texts[0].color, 0xFFFFFF);
});

test('超导：起始源冷却期间不重复传播，无合法目标时不显示反应', () => {
    const harness = loadReactionHarness();
    const source = new FakeEntity(1);
    source.frozen = true;
    source.remaining = 60;
    source.nearby = [new FakeEntity(2, 1)];
    const attacker = new FakeEntity(99);

    assert.equal(
        harness.sandbox.global.handleElementalSuperconduction(source, makeSource(attacker)),
        true
    );
    assert.equal(source.scanCount, 1);
    assert.equal(
        harness.sandbox.global.handleElementalSuperconduction(source, makeSource(attacker)),
        false
    );
    assert.equal(source.scanCount, 1);
    assert.equal(harness.rebuiltFreeze.length, 1);

    const isolated = new FakeEntity(3);
    isolated.frozen = true;
    isolated.remaining = 60;
    isolated.nearby = [];
    assert.equal(
        harness.sandbox.global.handleElementalSuperconduction(isolated, makeSource(attacker)),
        false
    );
    assert.equal(harness.texts.filter(entry => entry.text === '超导').length, 1);
});

test('超导：候选目标没有实际延长硬控时不显示文字或粒子', () => {
    const harness = loadReactionHarness();
    const source = new FakeEntity(1);
    source.frozen = true;
    source.remaining = 60;
    source.nearby = [new FakeEntity(2, 1)];
    harness.sandbox.global.applyHardFreezeForTicks = () => false;

    const reacted = harness.sandbox.global.handleElementalSuperconduction(
        source,
        makeSource(new FakeEntity(99))
    );

    assert.equal(reacted, false);
    assert.equal(harness.texts.length, 0);
    assert.equal(harness.rebuiltFreeze.length, 0);
});

test('超载文字：同目标同 tick 只提示一次', () => {
    const harness = loadReactionHarness();
    const target = new FakeEntity(1);
    assert.equal(harness.sandbox.global.showElementalReactionOverload(target), true);
    assert.equal(harness.sandbox.global.showElementalReactionOverload(target), false);
    assert.equal(harness.texts.length, 1);
    assert.equal(harness.texts[0].text, '超载');
    assert.equal(harness.texts[0].color, 0xFFFFFF);
});

test('融化易伤：所有伤害包括超载乘以 1.5，仅同 tick 触发伤害不放大', () => {
    const { listeners, buffSpecs } = runStartupHarness();
    assert.equal(buffSpecs[0].id, 'rainbow:melting_vulnerability');
    const handler = listeners.get('LivingHurtEvent');
    const victim = new FakeEntity(1);
    victim.activeMelt = true;
    victim.time = 100;
    victim.persistentData.putLong('ElementalMeltAppliedTick', 90);

    const normal = makeHurtEvent(victim, 10, 'minecraft:player_attack');
    handler(normal);
    assert.equal(normal.currentAmount(), 15);

    const overload = makeHurtEvent(victim, 10, 'eeeabsmobs:overload_explode');
    handler(overload);
    assert.equal(overload.currentAmount(), 15);

    victim.persistentData.putLong('ElementalMeltAppliedTick', 100);
    const sameTick = makeHurtEvent(victim, 10, 'minecraft:in_fire');
    handler(sameTick);
    assert.equal(sameTick.currentAmount(), 10);
});

test('超载提示：LivingDamageEvent 仅观察实际超载伤害', () => {
    const { listeners, overloadTexts } = runStartupHarness();
    const handler = listeners.get('LivingDamageEvent');
    const victim = new FakeEntity(1);

    handler(makeHurtEvent(victim, 6, 'eeeabsmobs:overload_explode'));
    handler(makeHurtEvent(victim, 6, 'minecraft:in_fire'));
    assert.equal(overloadTexts.length, 1);
    assert.equal(overloadTexts[0], victim);
});

function loadFreezeUtility() {
    class FakeFreezable extends LivingEntity {
        constructor() {
            super();
            this.frozen = false;
            this.ticksFrozen = 200;
            this.now = 100;
            this.commands = [];
            this.scheduled = [];
            this.persistentData = makeData();
            this.uuid = { toString: () => 'freeze-uuid' };
            const owner = this;
            this.level = {
                getTime: () => owner.now,
                server: {
                    runCommandSilent(command) { owner.commands.push(command); },
                    scheduleInTicks(ticks, callback) {
                        owner.scheduled.push({ ticks, callback });
                    },
                },
            };
        }
        isDeadOrDying() { return false; }
        tide$isFrozen() { return this.frozen; }
        tide$setFrozen(value) { this.frozen = value; }
        getTicksFrozen() { return this.ticksFrozen; }
        setTicksFrozen(value) { this.ticksFrozen = value; }
        canFreeze() { return true; }
        getItemBySlot() { return { hasTag: () => false }; }
        getType() { return { is: () => false }; }
        getBoundingBox() {
            return {
                getXsize: () => 0.6,
                getYsize: () => 1.8,
                getZsize: () => 0.6,
            };
        }
    }

    class ResourceLocation {
        constructor(namespace, path) {
            this.namespace = namespace;
            this.path = path;
        }
        toString() { return this.namespace + ':' + this.path; }
    }

    const sandbox = {
        console: { log() {} },
        global: {},
        LivingEntity,
        FreezableMob: FakeFreezable,
        TagKey: { create: (registry, location) => ({ id: location.toString() }) },
        Registries: { ENTITY_TYPE: 'entity_type' },
        ResourceLocation,
        ForgeRegistries: {
            ENTITY_TYPES: {
                tags: () => ({
                    getTag: () => ({
                        iterator: () => ({ hasNext: () => false, next: () => null }),
                    }),
                }),
            },
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(read('server_scripts/freeze_util.js'), sandbox, {
        filename: 'server_scripts/freeze_util.js',
    });
    return { sandbox, FakeFreezable };
}

test('冻结工具：记录硬控结束时间，融化立即清零，超导可延长但不会缩短', () => {
    const { sandbox, FakeFreezable } = loadFreezeUtility();
    const source = new FakeFreezable();
    assert.equal(sandbox.global.freezeEntityForTicks(source, 80, 'freeze_ice'), true);
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(source), 80);
    source.now = 130;
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(source), 50);
    assert.equal(sandbox.global.meltFreeze(source), true);
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(source), 0);

    const receiver = new FakeFreezable();
    receiver.ticksFrozen = 0;
    assert.equal(sandbox.global.applyHardFreezeForTicks(receiver, 60), true);
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(receiver), 60);
    assert.ok(receiver.getTicksFrozen() >= sandbox.global.freezeThreshold(receiver));
    assert.equal(sandbox.global.applyHardFreezeForTicks(receiver, 30), false);
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(receiver), 60);
});

test('冻结工具：外部硬控没有结束标记时按标准时长估算，清理估算不会解除冻结', () => {
    const { sandbox, FakeFreezable } = loadFreezeUtility();
    const external = new FakeFreezable();
    external.tide$setFrozen(true);
    const expected = sandbox.global.freezeStunTicks(
        sandbox.global.freezeThreshold(external)
    );

    assert.equal(sandbox.global.getRemainingHardFreezeTicks(external), expected);
    external.now += 5;
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(external), expected - 5);

    const cleanup = external.scheduled[external.scheduled.length - 1];
    assert.ok(cleanup);
    cleanup.callback();
    assert.equal(external.tide$isFrozen(), true);
});

test('冻结工具：KubeJS 实体包装无需 instanceof 也能识别生物与 Tide 硬控方法', () => {
    const { sandbox, FakeFreezable } = loadFreezeUtility();
    const wrapper = {
        frozen: false,
        ticks: 0,
        uuid: { toString: () => 'wrapper-uuid' },
        persistentData: makeData(),
        level: {
            getTime: () => 50,
            server: {
                runCommandSilent() {},
                scheduleInTicks() {},
            },
        },
        isLiving() { return true; },
        isDeadOrDying() { return false; },
        canFreeze() { return true; },
        getItemBySlot() { return { hasTag: () => false }; },
        getType() { return { is: () => false }; },
        getTicksFrozen() { return this.ticks; },
        setTicksFrozen(value) { this.ticks = value; },
        tide$isFrozen() { return this.frozen; },
        tide$setFrozen(value) { this.frozen = value; },
        getBoundingBox() {
            return {
                getXsize: () => 0.6,
                getYsize: () => 1.8,
                getZsize: () => 0.6,
            };
        },
    };

    assert.equal(wrapper instanceof FakeFreezable, false);
    assert.equal(sandbox.global.isFreezableEntity(wrapper), true);
    assert.equal(sandbox.global.canFreezeEntity(wrapper), true);
    assert.equal(sandbox.global.freezeEntityForTicks(wrapper, 40, 'freeze_ice'), true);
    assert.equal(sandbox.global.isFrozen(wrapper), true);
    assert.equal(sandbox.global.getRemainingHardFreezeTicks(wrapper), 40);
});
