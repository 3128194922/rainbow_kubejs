// 火焰 × 冻结互通：加载实际 freeze_util / morefire_events / morefire_compat /
// handleFreezeEffects 脚本，只替换 Java 实体的最小边界。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function read(relative) {
    return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

class ResourceLocation {
    constructor(namespace, path) {
        this.namespace = namespace;
        this.path = path;
    }

    toString() {
        return this.namespace + ':' + this.path;
    }
}

class LivingEntity {}

class FakeFreezable extends LivingEntity {
    constructor() {
        super();
        this.frozen = false;
        this.ticksFrozen = 0;
        this.fireTicks = 100;
        this.commands = [];
        this.scheduled = [];
        this.tagIds = new Set();
        this.uuid = { toString: () => 'test-uuid' };
        this.persistentData = {
            values: {},
            getInt(key) { return this.values[key] || 0; },
            putInt(key, value) { this.values[key] = value; },
            getBoolean(key) { return this.values[key] === true; },
            putBoolean(key, value) { this.values[key] = value; }
        };
        this.level = {
            server: {
                runCommandSilent: command => this.commands.push(command),
                scheduleInTicks: (ticks, callback) => this.scheduled.push({ ticks, callback })
            }
        };
    }

    isDeadOrDying() { return false; }
    isPlayer() { return false; }
    tide$isFrozen() { return this.frozen; }
    tide$setFrozen(value) { this.frozen = value; }
    getTicksFrozen() { return this.ticksFrozen; }
    setTicksFrozen(value) { this.ticksFrozen = value; }
    setRemainingFireTicks(value) { this.fireTicks = value; }
    canFreeze() { return true; }
    hasEffect() { return false; }
    isInWater() { return false; }
    canBreatheUnderwater() { return false; }
    getItemBySlot() { return { hasTag: () => false }; }
    getType() { return { is: tag => this.tagIds.has(tag.id) }; }
    getBoundingBox() {
        return {
            getXsize: () => 0.6,
            getYsize: () => 1.8,
            getZsize: () => 0.6
        };
    }
    getX() { return 0; }
    getY() { return 0; }
    getZ() { return 0; }
    getBbHeight() { return 1.8; }
    blockPosition() { return { asLong: () => 0 }; }
}

function freezeHarness() {
    const moreFireClears = [];
    const context = vm.createContext({
        console,
        global: {},
        LivingEntity,
        FreezableMob: FakeFreezable,
        MoreFire: { clearFire: entity => moreFireClears.push(entity) },
        TagKey: { create: (registry, location) => ({ id: location.toString() }) },
        Registries: { ENTITY_TYPE: 'entity_type', ITEM: 'item' },
        ResourceLocation,
        ForgeRegistries: {
            ENTITY_TYPES: {
                tags: () => ({
                    getTag: tag => {
                        const ids = tag.id === 'minecraft:freeze_immune_entity_types'
                            ? ['minecraft:polar_bear']
                            : tag.id === 'forge:bosses'
                                ? ['minecraft:wither']
                                : tag.id === 'rainbow:freeze_resistant'
                                    ? ['test:boss']
                                    : [];
                        let index = 0;
                        return {
                            iterator: () => ({
                                hasNext: () => index < ids.length,
                                next: () => ids[index++]
                            })
                        };
                    }
                })
            }
        }
    });
    vm.runInContext(read('server_scripts/freeze_util.js'), context, { filename: 'freeze_util.js' });
    return { context, moreFireClears };
}

function moreFireHarness() {
    const hooks = {};
    const attacks = [];
    let meltCalls = 0;
    class ResourceLocation {
        constructor(namespace, path) {
            this.namespace = namespace;
            this.path = path;
        }
    }
    const electrified = { id: 'eeeabsmobs:electrified_effect' };
    class LivingEntity {}
    const context = vm.createContext({
        console,
        global: {
            meltFreeze: () => {
                meltCalls++;
                return true;
            }
        },
        DamageTypeTags: { IS_FIRE: { id: 'minecraft:is_fire' } },
        LivingEntity,
        ForgeRegistries: {
            MOB_EFFECTS: {
                getValue: () => electrified
            }
        },
        ResourceLocation,
        MoreFireEvents: {
            damage: callback => { hooks.damage = callback; },
            fireReplace: () => {},
            fireExtinguish: () => {}
        }
    });
    vm.runInContext(read('server_scripts/morefire_events.js'), context, { filename: 'morefire_events.js' });
    return {
        hooks,
        attacks,
        electrified,
        LivingEntity,
        get meltCalls() { return meltCalls; }
    };
}

function fireEvent(entity, source, amount = 4) {
    let canceled = false;
    return {
        getEntity: () => entity,
        getDamageSource: () => source,
        getAmount: () => amount,
        cancelEvent: () => { canceled = true; },
        get canceled() { return canceled; }
    };
}

function livingEntity(h, attackResult = true) {
    const entity = Object.assign(new (h.LivingEntity)(), {
        electrified: false,
        attackResult,
        attacks: h.attacks,
        hasEffect: effect => effect === h.electrified && entity.electrified === true,
        attack: (source, amount) => {
            h.attacks.push({ source, amount });
            return entity.attackResult;
        },
        damageSources: () => ({
            inFire: () => ({ type: 'minecraft:in_fire' })
        })
    });
    return entity;
}

test('meltFreeze 未冻结时当前积累 ×0.5；已冻结时解冻并移除蓝冰 UV', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    entity.ticksFrozen = 100;

    assert.equal(h.context.global.meltFreeze(entity), true);
    assert.equal(entity.ticksFrozen, 50);
    assert.equal(entity.frozen, false);
    assert.equal(entity.commands.length, 0);

    entity.ticksFrozen = 500;
    entity.frozen = true;
    assert.equal(h.context.global.meltFreeze(entity), true);
    assert.equal(entity.ticksFrozen, 250);
    assert.equal(entity.frozen, false);
    assert.deepEqual(entity.commands, ['/dyeing uv remove test-uuid freeze_ice']);
});

test('extinguishEntityFire 同时清理 MoreFire 与剩余燃烧 tick', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    assert.equal(h.context.global.extinguishEntityFire(entity), true);
    assert.equal(entity.fireTicks, 0);
    assert.equal(h.moreFireClears.length, 1);
    assert.equal(h.moreFireClears[0], entity);
});

test('MoreFire 火焰已带 is_fire 时不重复处理', () => {
    const h = moreFireHarness();
    const entity = livingEntity(h);
    const event = fireEvent(entity, { is: tag => tag.id === 'minecraft:is_fire' });
    h.hooks.damage(event);
    assert.equal(event.canceled, false);
    assert.equal(h.attacks.length, 0);
    assert.equal(h.meltCalls, 0);
});

test('未带 is_fire 的 MoreFire 火伤在感电目标上转为 in_fire 重新结算', () => {
    const h = moreFireHarness();
    const entity = livingEntity(h);
    entity.electrified = true;
    const event = fireEvent(entity, { is: () => false });
    h.hooks.damage(event);

    assert.equal(event.canceled, true);
    assert.equal(h.attacks.length, 1);
    assert.equal(h.attacks[0].source.type, 'minecraft:in_fire');
    assert.equal(h.attacks[0].amount, 4);
});

test('in_fire 无法结算时回退原 MoreFire 伤害源', () => {
    const h = moreFireHarness();
    const entity = livingEntity(h, false);
    entity.electrified = true;
    const originalSource = { is: () => false, kind: 'morefire' };
    const event = fireEvent(entity, originalSource);
    h.hooks.damage(event);

    assert.equal(event.canceled, true);
    assert.equal(h.attacks.length, 2);
    assert.equal(h.attacks[0].source.type, 'minecraft:in_fire');
    assert.equal(h.attacks[1].source, originalSource);
});

test('未带 is_fire 且目标未感电时保留原伤害，但会融化冻结', () => {
    const h = moreFireHarness();
    const entity = livingEntity(h);
    const event = fireEvent(entity, { is: () => false });
    h.hooks.damage(event);

    assert.equal(event.canceled, false);
    assert.equal(h.attacks.length, 0);
    assert.equal(h.meltCalls, 1);
});

function freezeEffectHarness() {
    const calls = { melt: 0, trigger: 0, canFreeze: 0 };
    const context = vm.createContext({
        console,
        global: {
            meltFreeze: () => {
                calls.melt++;
                return true;
            },
            canFreezeEntity: () => {
                calls.canFreeze++;
                return true;
            },
            tryTriggerFreeze: () => {
                calls.trigger++;
                return true;
            }
        },
        DamageTypeTags: { IS_FIRE: { id: 'minecraft:is_fire' } },
        FreezableMob: FakeFreezable
    });
    vm.runInContext(read('startup_scripts/ForgeEvents/handleFreezeEffects.js'), context, {
        filename: 'handleFreezeEffects.js'
    });
    return { context, calls };
}

function hurtEvent(amount = 4, canceled = false) {
    return {
        isCanceled: () => canceled,
        getAmount: () => amount
    };
}

function freezeVictim(isPlayer = false) {
    const entity = new FakeFreezable();
    entity.isPlayer = () => isPlayer;
    return entity;
}

test('handleFreezeEffects：火焰伤害优先融冰并跳过冻结触发', () => {
    const h = freezeEffectHarness();
    h.context.handleFreezeEffects(hurtEvent(), null, freezeVictim(), { is: tag => tag.id === 'minecraft:is_fire' });
    assert.equal(h.calls.melt, 1);
    assert.equal(h.calls.trigger, 0);
});

test('handleFreezeEffects：非火焰伤害调用 tryTriggerFreeze', () => {
    const h = freezeEffectHarness();
    h.context.handleFreezeEffects(hurtEvent(), null, freezeVictim(), { is: () => false });
    assert.equal(h.calls.trigger, 1);
});

test('handleFreezeEffects：玩家只融冰不硬控', () => {
    const h = freezeEffectHarness();
    h.context.handleFreezeEffects(hurtEvent(), null, freezeVictim(true), { is: () => false });
    assert.equal(h.calls.trigger, 0);
});

test('handleFreezeEffects：0 伤害或已取消不处理', () => {
    const h = freezeEffectHarness();
    h.context.handleFreezeEffects(hurtEvent(0), null, freezeVictim(), { is: () => false });
    h.context.handleFreezeEffects(hurtEvent(4, true), null, freezeVictim(), { is: () => false });
    assert.equal(h.calls.melt, 0);
    assert.equal(h.calls.trigger, 0);
});

test('morefire_compat 为 MoreFire.list() 中全部火焰设置 minecraft:in_fire', () => {
    const ids = [
        'minecraft:fire', 'minecraft:soul_fire', 'dungeonsdelight:living_fire',
        'endergetic:ender_fire', 'netherexp:ancient_fire',
        'caverns_and_chasms:cupric_fire', 'rainbow:soul_flame', 'test:unconfigured_fire'
    ];
    const fires = new Map();
    function fireStub() {
        const fire = {
            damageType: null,
            setDamageType: value => {
                fire.damageType = value;
                return fire;
            }
        };
        for (const method of [
            'setUseVanillaEntityFireAnimation', 'setDefinitionColor', 'setAutoEntityFireColor',
            'setBlockRainExtinguish', 'setBlockWaterExtinguish', 'setEntityRainExtinguish',
            'setEntityWaterExtinguish', 'setDamage', 'setFireTicks', 'addAttributeModifier'
        ]) {
            fire[method] = () => fire;
        }
        return fire;
    }
    const context = vm.createContext({
        console,
        MoreFire: {
            exists: () => true,
            list: () => ids,
            get: id => {
                if (!fires.has(id)) fires.set(id, fireStub());
                return fires.get(id);
            }
        }
    });
    vm.runInContext(read('server_scripts/morefire_compat.js'), context, { filename: 'morefire_compat.js' });

    assert.equal(fires.size, ids.length);
    for (const id of ids) {
        assert.equal(fires.get(id).damageType, 'minecraft:in_fire', id);
    }
});

test('freezeThreshold / freezeStunTicks 保持体积×60 与 1/6 比例', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    assert.equal(h.context.global.freezeThreshold(entity), 120);
    assert.equal(h.context.global.freezeStunTicks(120), 20);

    entity.getBoundingBox = () => ({ getXsize: () => 1, getYsize: () => 2, getZsize: () => 1 });
    assert.equal(h.context.global.freezeThreshold(entity), 360);
    assert.equal(h.context.global.freezeStunTicks(360), 60);

    entity.getBoundingBox = () => ({ getXsize: () => 3, getYsize: () => 3, getZsize: () => 3 });
    assert.equal(h.context.global.freezeThreshold(entity), 4860);
    assert.equal(h.context.global.freezeStunTicks(4860), 810);
});

test('freezeTemperatureFactor：-1..1 映射到 0.65..1.35，缺失/NaN 回退 1', () => {
    const h = freezeHarness();
    const factor = h.context.global.freezeTemperatureFactor;
    assert.equal(factor(null), 1);
    assert.equal(factor(NaN), 1);
    assert.equal(factor(-2), 0.65);
    assert.equal(factor(-1), 0.65);
    assert.equal(factor(0), 1);
    assert.equal(factor(1), 1.35);
    assert.equal(factor(2), 1.35);
});

test('freezeThreshold 按 Tide 原始温度缩放，stun 仍为调整后阈值的 1/6', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();

    let rawTemp = null;
    h.context.global.getTideRawTemperature = () => rawTemp;

    assert.equal(h.context.global.freezeThreshold(entity), 120);

    rawTemp = -1;
    assert.equal(h.context.global.freezeThreshold(entity), 78);
    assert.equal(h.context.global.freezeStunTicks(78), 13);

    rawTemp = 0;
    assert.equal(h.context.global.freezeThreshold(entity), 120);
    assert.equal(h.context.global.freezeStunTicks(120), 20);

    rawTemp = 1;
    assert.equal(h.context.global.freezeThreshold(entity), 162);
    assert.equal(h.context.global.freezeStunTicks(162), 27);
});

test('freezeThreshold 在 Tide 温度采样异常时回退基础阈值', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    h.context.global.getTideRawTemperature = () => { throw new Error('tide unavailable'); };
    assert.equal(h.context.global.freezeThreshold(entity), 120);
});

test('freezeWetnessFactor：极寒潮湿 -10%，温和/炎热不降低', () => {
    const h = freezeHarness();
    const dry = new FakeFreezable();
    const wet = new FakeFreezable();
    wet.wet = true;
    h.context.global.isWet = entity => entity.wet === true;

    assert.equal(h.context.global.freezeWetnessFactor(dry, -1), 1);
    assert.equal(h.context.global.freezeWetnessFactor(wet, -1), 0.9);
    assert.equal(h.context.global.freezeWetnessFactor(wet, -0.5), 0.95);
    assert.equal(h.context.global.freezeWetnessFactor(wet, 0), 1);
    assert.equal(h.context.global.freezeWetnessFactor(wet, 1), 1);
    assert.equal(h.context.global.freezeWetnessFactor(wet, null), 1);
});

test('freezeThreshold 对寒冷潮湿目标按 10% 降低，水栖水中不享受', () => {
    const h = freezeHarness();
    let rawTemp = -1;
    h.context.global.getTideRawTemperature = () => rawTemp;
    h.context.global.isWet = entity => entity.wet === true;

    const dry = new FakeFreezable();
    const wet = new FakeFreezable();
    wet.wet = true;
    assert.equal(h.context.global.freezeThreshold(dry), 78);
    assert.equal(h.context.global.freezeThreshold(wet), 70);
    assert.equal(h.context.global.freezeStunTicks(70), 11);

    rawTemp = 0;
    assert.equal(h.context.global.freezeThreshold(wet), 120);

    rawTemp = 1;
    assert.equal(h.context.global.freezeThreshold(wet), 162);

    rawTemp = -1;
    const aquatic = new FakeFreezable();
    aquatic.wet = true;
    aquatic.isInWater = () => true;
    aquatic.canBreatheUnderwater = () => true;
    assert.equal(h.context.global.freezeThreshold(aquatic), 78);
});

test('tryTriggerFreeze 成功后消耗潮湿', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    entity.ticksFrozen = 200;
    const removed = [];
    h.context.global.removeWetness = target => {
        removed.push(target);
        return true;
    };

    assert.equal(h.context.global.tryTriggerFreeze(entity), true);
    assert.deepEqual(removed, [entity]);
});

test('canFreezeEntity 只保留原版细雪免疫：Boss / 霜冻抗性 / 迷你Boss 均可冻结', () => {
    const h = freezeHarness();
    let entity = new FakeFreezable();
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity.canFreeze = () => false;
    assert.equal(h.context.global.canFreezeEntity(entity), false);

    entity = new FakeFreezable();
    entity.hasEffect = id => id === 'windswept:frost_resistance';
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.hasEffect = id => id === 'alexsmobsdelight:frost_resistance';
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.tagIds.add('minecraft:freeze_immune_entity_types');
    assert.equal(h.context.global.canFreezeEntity(entity), false);

    entity = new FakeFreezable();
    entity.tagIds.add('forge:bosses');
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.tagIds.add('rainbow:freeze_resistant');
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.persistentData.putBoolean('isMiniBoss', true);
    assert.equal(h.context.global.canFreezeEntity(entity), true);
});

test('canFreezeEntity 在 EntityType 没有 is() 时回退到 registry tag', () => {
    const h = freezeHarness();

    let entity = new FakeFreezable();
    entity.getType = () => 'minecraft:polar_bear';
    assert.equal(h.context.global.canFreezeEntity(entity), false);

    entity = new FakeFreezable();
    entity.getType = () => 'test:normal';
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.getType = () => 'test:boss';
    assert.equal(h.context.global.canFreezeEntity(entity), true);

    entity = new FakeFreezable();
    entity.getType = () => 'minecraft:wither';
    assert.equal(h.context.global.canFreezeEntity(entity), true);
});

test('tryTriggerFreeze：140/200 不触发，300/600/700/3000 触发', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    entity.getBoundingBox = () => ({ getXsize: () => 1, getYsize: () => 1.67, getZsize: () => 1 });
    assert.equal(h.context.global.freezeThreshold(entity), 300);

    const sources = [140, 200, 300, 600, 700, 3000];
    const expected = [false, false, true, true, true, true];
    for (let i = 0; i < sources.length; i++) {
        entity.frozen = false;
        entity.ticksFrozen = sources[i];
        entity.commands = [];
        entity.scheduled = [];
        const result = h.context.global.tryTriggerFreeze(entity);
        assert.equal(result, expected[i], 'source ' + sources[i]);
        assert.equal(entity.frozen, expected[i], 'frozen ' + sources[i]);
        if (expected[i]) {
            assert.ok(entity.commands.some(c => c.indexOf('/dyeing uv add static freeze_ice') === 0));
        } else {
            assert.equal(entity.commands.length, 0);
        }
    }
});

test('tryTriggerFreeze：非 FreezableMob 不添加 UV', () => {
    const h = freezeHarness();
    const plain = new LivingEntity();
    plain.isDeadOrDying = () => false;
    plain.canFreeze = () => true;
    plain.hasEffect = () => false;
    plain.getItemBySlot = () => ({ hasTag: () => false });
    plain.getType = () => ({ is: () => false });
    plain.persistentData = null;
    plain.getTicksFrozen = () => 9999;
    plain.setTicksFrozen = () => {};
    plain.getBoundingBox = () => ({ getXsize: () => 1, getYsize: () => 1, getZsize: () => 1 });
    plain.commands = [];
    plain.level = { server: { runCommandSilent: c => plain.commands.push(c), scheduleInTicks: () => {} } };

    assert.equal(h.context.global.tryTriggerFreeze(plain), false);
    assert.equal(plain.commands.length, 0);
});

test('freezeEntityForTicks 旧定时器不会解冻新冻结或误删新 UV', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    assert.equal(h.context.global.freezeEntityForTicks(entity, 20, 'freeze_ice'), true);
    assert.equal(h.context.global.freezeEntityForTicks(entity, 20, 'freeze_ice'), true);
    assert.equal(entity.scheduled.length, 2);

    entity.scheduled[0].callback();
    assert.equal(entity.frozen, true);
    assert.equal(entity.commands.length, 0);

    entity.scheduled[1].callback();
    assert.equal(entity.frozen, false);
    assert.deepEqual(entity.commands, ['/dyeing uv remove test-uuid freeze_ice']);
});

test('meltFreeze 对玩家也按当前积累 ×0.5', () => {
    const h = freezeHarness();
    const player = new FakeFreezable();
    player.isPlayer = () => true;
    player.ticksFrozen = 300;

    assert.equal(h.context.global.meltFreeze(player), true);
    assert.equal(player.ticksFrozen, 150);
});

test('breakFreeze 清除冻结与积累并移除 UV', () => {
    const h = freezeHarness();
    const entity = new FakeFreezable();
    entity.frozen = true;
    entity.ticksFrozen = 500;

    assert.equal(h.context.global.breakFreeze(entity), true);
    assert.equal(entity.frozen, false);
    assert.equal(entity.ticksFrozen, 0);
    assert.ok(entity.commands.includes('/dyeing uv remove test-uuid freeze_ice'));
    assert.ok(entity.commands.some(c => c.indexOf('/playsound minecraft:block.glass.break') === 0));
});
