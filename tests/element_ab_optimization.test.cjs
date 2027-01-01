// A/B 离线回归：正式监听合并与顺序、原始取消/零伤害判断、局部查询复用及嵌套写入。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function read(relative) {
    return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

function makeData(owner) {
    const values = new Map();
    return {
        values,
        getLong(key) { owner.counters.getLong++; return values.has(key) ? values.get(key) : 0; },
        putLong(key, value) { owner.counters.putLong++; values.set(key, value); },
        getInt(key) { owner.counters.getInt++; return values.has(key) ? values.get(key) : 0; },
        putInt(key, value) { owner.counters.putInt++; values.set(key, value); },
        getBoolean(key) { owner.counters.getBoolean++; return values.get(key) === true; },
        putBoolean(key, value) { owner.counters.putBoolean++; values.set(key, value); },
    };
}

class CounterEntity {
    constructor(id, options = {}) {
        this.id = id;
        this.x = options.x == null ? id : options.x;
        this.y = 0;
        this.z = 0;
        this.frozen = options.frozen === true;
        this.ticks = options.ticks == null ? 0 : options.ticks;
        this.dead = options.dead === true;
        this.player = options.player === true;
        this.spectator = options.spectator === true;
        this.freezable = options.freezable !== false;
        this.wet = options.wet === true;
        this.effects = new Set(options.effects || []);
        if (this.wet) this.effects.add('cataclysm:wetness');
        this.nearby = [];
        this.time = options.time == null ? 100 : options.time;
        this.commands = [];
        this.scheduled = [];
        this.buffs = new Map();
        this.uuid = { toString: () => 'uuid-' + this.id };
        this.counters = {
            getId: 0, hasEffect: 0, tideIsFrozen: 0, tideSet: 0, time: 0,
            getTicks: 0, setTicks: 0, canFreeze: 0, itemSlots: 0, buffGet: 0,
            getLong: 0, putLong: 0, getInt: 0, putInt: 0,
            getBoolean: 0, putBoolean: 0,
        };
        this.persistentData = makeData(this);
        const owner = this;
        this.level = {
            dimension: 'minecraft:overworld',
            getTime() { owner.counters.time++; return owner.time; },
            isClientSide() { return false; },
            server: {
                runCommandSilent(command) { owner.commands.push(command); },
                scheduleInTicks(ticks, callback) { owner.scheduled.push({ ticks, callback }); },
            },
            getEntitiesWithin() { return owner.nearby; },
        };
    }

    getId() { this.counters.getId++; return this.id; }
    getX() { return this.x; }
    getY() { return this.y; }
    getZ() { return this.z; }
    getBbHeight() { return 1.8; }
    getBoundingBox() {
        return {
            inflate: () => ({}),
            getXsize: () => 0.6,
            getYsize: () => 1.8,
            getZsize: () => 0.6,
        };
    }
    blockPosition() { return {}; }
    isDeadOrDying() { return this.dead; }
    isPlayer() { return this.player; }
    isSpectator() { return this.spectator; }
    isLiving() { return true; }
    canFreeze() { this.counters.canFreeze++; return this.freezable; }
    getItemBySlot() { this.counters.itemSlots++; return { hasTag: () => false }; }
    getType() { return { is: () => false }; }
    isInWater() { return false; }
    canBreatheUnderwater() { return false; }
    hasEffect(id) { this.counters.hasEffect++; return this.effects.has(id); }
    getTicksFrozen() { this.counters.getTicks++; return this.ticks; }
    setTicksFrozen(value) { this.counters.setTicks++; this.ticks = value; }
    tide$isFrozen() { this.counters.tideIsFrozen++; return this.frozen; }
    tide$setFrozen(value) { this.counters.tideSet++; this.frozen = value; }
    getUuid() { return this.uuid; }
    getDisplayName() { return { getString: () => 'Attacker-' + this.id }; }
}

function makeSource(attacker) {
    return {
        getActual: () => attacker,
        getType: () => 'minecraft:player_attack',
    };
}

function makeStartupSandbox() {
    const listeners = [];
    const sandbox = {
        console: { log() {} },
        global: {},
        ForgeEvents: {
            onEvent(name, handler) { listeners.push({ name, handler }); },
        },
        StartupEvents: {
            registry(type, callback) {
                const builder = {
                    name() { return builder; }, color() { return builder; },
                    category() { return builder; }, maxLevel() { return builder; },
                    applyImmediately() { return builder; }, showInHud() { return builder; },
                };
                callback({ create() { return builder; } });
            },
        },
    };
    vm.createContext(sandbox);
    return { sandbox, listeners };
}

function loadStartupBoth() {
    const state = makeStartupSandbox();
    vm.runInContext(read('startup_scripts/ForgeEvents/main.js'), state.sandbox, {
        filename: 'startup_scripts/ForgeEvents/main.js',
    });
    vm.runInContext(read('startup_scripts/elemental_reactions/main.js'), state.sandbox, {
        filename: 'startup_scripts/elemental_reactions/main.js',
    });
    return state;
}

function damageEvent(options = {}) {
    let amount = options.amount == null ? 10 : options.amount;
    let canceled = options.canceled === true;
    const calls = { isCanceled: 0, getAmount: 0, setAmount: 0, getEntity: 0 };
    return {
        calls,
        get amount() { return amount; },
        set amount(value) { amount = value; },
        isCanceled() { calls.isCanceled++; return canceled; },
        getAmount() { calls.getAmount++; return amount; },
        setAmount(value) { calls.setAmount++; amount = value; },
        getEntity() { calls.getEntity++; this.entityTouched = true; return options.getEntity ? options.getEntity() : undefined; },
        getSource() { return options.source == null ? null : options.source; },
    };
}

test('A：startup priority 决定先加载主监听，正式组合每个伤害事件只注册一个入口', () => {
    function priority(relative) {
        const match = read(relative).match(/^\/\/\s*priority:\s*(-?\d+)/);
        assert.ok(match, relative + ' 缺少 priority');
        return Number(match[1]);
    }
    assert.ok(
        priority('startup_scripts/ForgeEvents/main.js')
            > priority('startup_scripts/elemental_reactions/main.js'),
        '主伤害监听必须先于元素模块加载',
    );

    const state = loadStartupBoth();
    for (const event of ['LivingAttackEvent', 'LivingHurtEvent', 'LivingDamageEvent']) {
        assert.equal(
            state.listeners.filter(entry => entry.name.endsWith(event)).length,
            1,
            event,
        );
    }
    const names = state.listeners.map(entry => entry.name);
    assert.ok(names.indexOf('net.minecraftforge.event.entity.living.LivingHurtEvent')
        < names.indexOf('net.minecraftforge.event.entity.living.LivingAttackEvent'));
    assert.ok(names.indexOf('net.minecraftforge.event.entity.living.LivingAttackEvent')
        < names.indexOf('net.minecraftforge.event.entity.living.LivingDamageEvent'));
});

test('A：单独加载元素 startup 时仍保留原三监听，兼容既有契约测试', () => {
    const state = makeStartupSandbox();
    vm.runInContext(read('startup_scripts/elemental_reactions/main.js'), state.sandbox, {
        filename: 'startup_scripts/elemental_reactions/main.js',
    });
    assert.deepEqual(
        state.listeners.map(entry => entry.name.split('.').pop()),
        ['LivingAttackEvent', 'LivingHurtEvent', 'LivingDamageEvent'],
    );
});

test('A：主入口先完整执行，元素收尾随后执行；取消和零伤害仍由元素钩子原判断拦截', () => {
    const state = loadStartupBoth();
    const calls = [];
    const logs = [];
    state.sandbox.console.log = value => logs.push(String(value));
    state.sandbox.createDamageContext = event => {
        calls.push('main');
        return null;
    };
    const originalApply = state.sandbox.global.applyElementalReactionVulnerability;
    state.sandbox.global.applyElementalReactionVulnerability = event => {
        calls.push('element');
        return originalApply(event);
    };
    const handler = state.listeners.find(
        entry => entry.name.endsWith('LivingHurtEvent'),
    ).handler;

    const canceled = damageEvent({ canceled: true, amount: 10 });
    assert.doesNotThrow(() => handler(canceled));
    assert.deepEqual(calls, ['main', 'element']);
    assert.equal(canceled.calls.getAmount, 0, '取消事件在元素钩子内先返回');
    assert.equal(canceled.calls.getEntity, 0);

    calls.length = 0;
    const zero = damageEvent({ amount: 0 });
    assert.doesNotThrow(() => handler(zero));
    assert.deepEqual(calls, ['main', 'element']);
    assert.equal(zero.calls.getAmount, 1, '零伤害只由元素钩子读取一次');
    assert.equal(zero.calls.getEntity, 0);

    calls.length = 0;
    state.sandbox.createDamageContext = event => {
        calls.push('main');
        event.amount = 0;
        return null;
    };
    const mainZeroed = damageEvent({ amount: 10 });
    handler(mainZeroed);
    assert.deepEqual(calls, ['main', 'element']);
    assert.equal(mainZeroed.calls.getAmount, 1, '收尾看到主入口修改后的零伤害');
    assert.deepEqual(logs, []);
});

test('A：主入口正常放大后的伤害由元素收尾继续结算，主入口异常或收尾异常互不阻断', () => {
    const state = loadStartupBoth();
    const calls = [];
    const logs = [];
    state.sandbox.console.log = value => logs.push(String(value));
    const originalApply = state.sandbox.global.applyElementalReactionVulnerability;
    state.sandbox.global.applyElementalReactionVulnerability = event => {
        calls.push('element');
        return originalApply(event);
    };
    const target = new CounterEntity(1, { time: 100 });
    target.buffs.set('rainbow:melting_vulnerability', { amplifier: 0 });
    target.persistentData.putLong('ElementalMeltAppliedTick', 99);
    state.sandbox.TheBuff = {
        getInstance(entity, id) {
            entity.counters.buffGet++;
            return entity.buffs.get(id) || null;
        },
    };
    state.sandbox.createDamageContext = event => {
        calls.push('main');
        event.amount = 20;
        return null;
    };
    const handler = state.listeners.find(
        entry => entry.name.endsWith('LivingHurtEvent'),
    ).handler;
    const normal = damageEvent({
        amount: 10,
        getEntity: () => target,
        source: { getType: () => 'minecraft:player_attack' },
    });
    handler(normal);
    assert.deepEqual(calls, ['main', 'element']);
    assert.equal(normal.amount, 30, '元素收尾读取的是主入口修改后的 20 点');

    calls.length = 0;
    state.sandbox.createDamageContext = () => {
        calls.push('main');
        throw new Error('main boom');
    };
    assert.doesNotThrow(() => handler(damageEvent({ amount: 10 })));
    assert.deepEqual(calls, ['main', 'element']);
    assert.ok(logs.some(line => line.includes('LivingHurtEvent报错')));

    calls.length = 0;
    logs.length = 0;
    state.sandbox.createDamageContext = event => {
        calls.push('main');
        return null;
    };
    state.sandbox.global.applyElementalReactionVulnerability = () => {
        calls.push('element');
        throw new Error('element boom');
    };
    assert.doesNotThrow(() => handler(damageEvent({ amount: 10 })));
    assert.deepEqual(calls, ['main', 'element']);
    assert.ok(logs.some(line => line.includes('主伤害入口收尾失败')));

    state.sandbox.global.captureElementalReactionPreAttackState = event => {
        calls.push('element');
        return true;
    };
    state.sandbox.global.showElementalReactionOverloadFromDamage = event => {
        calls.push('element');
        return true;
    };
    for (const eventName of ['LivingAttackEvent', 'LivingDamageEvent']) {
        calls.length = 0;
        const listener = state.listeners.find(
            entry => entry.name.endsWith(eventName),
        ).handler;
        assert.doesNotThrow(() => listener(damageEvent({ amount: 10 })));
        assert.deepEqual(calls, ['main', 'element']);
    }
});

function loadRuntime() {
    const texts = [];
    const applied = [];
    const logs = [];
    const temperatureQueries = { count: 0 };
    const sandbox = {
        console: { log(value) { logs.push(String(value)); } },
        global: {
            sendParticleText(entity, x, y, z, text, color) {
                texts.push({ id: entity.getId(), x, y, z, text, color });
                return true;
            },
            getTideRawTemperature() {
                temperatureQueries.count++;
                return 0;
            },
        },
        LivingEntity: CounterEntity,
        FreezableMob: CounterEntity,
        TagKey: { create: (registry, location) => ({ id: location.toString() }) },
        Registries: { ENTITY_TYPE: 'entity_type' },
        ResourceLocation: class ResourceLocation {
            constructor(namespace, path) { this.namespace = namespace; this.path = path; }
            toString() { return this.namespace + ':' + this.path; }
        },
        ForgeRegistries: {
            ENTITY_TYPES: {
                tags: () => ({
                    getTag: () => ({ iterator: () => ({ hasNext: () => false, next: () => null }) }),
                }),
            },
        },
        TheBuff: {
            getInstance(target, id) { target.counters.buffGet++; return target.buffs.get(id) || null; },
            apply(target, id, duration, amplifier) {
                applied.push({ target, id, duration, amplifier });
                target.buffs.set(id, {
                    duration, amplifier, source: null,
                    setSource(uuid, name) { this.source = { uuid: String(uuid), name }; },
                });
                return true;
            },
            setDuration(target, id, duration) {
                const instance = target.buffs.get(id);
                if (instance) instance.duration = duration;
                return true;
            },
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(read('server_scripts/freeze_util.js'), sandbox, {
        filename: 'server_scripts/freeze_util.js',
    });
    vm.runInContext(read('server_scripts/elemental_reactions/main.js'), sandbox, {
        filename: 'server_scripts/elemental_reactions/main.js',
    });
    return { sandbox, texts, applied, logs, temperatureQueries };
}

function snapshot(entity) {
    return {
        frozen: entity.frozen,
        ticks: entity.ticks,
        effects: Array.from(entity.effects).sort(),
        data: Object.fromEntries(Array.from(entity.persistentData.values.entries()).sort()),
        buffs: Object.fromEntries(Array.from(entity.buffs.entries()).sort()),
        commands: entity.commands.slice(),
        scheduled: entity.scheduled.map(entry => entry.ticks),
        counters: entity.counters,
    };
}

function queryTotals(entities, temperatureQueries) {
    const totals = { temperature: temperatureQueries.count };
    for (const entity of entities) {
        for (const key of Object.keys(entity.counters)) {
            totals[key] = (totals[key] || 0) + entity.counters[key];
        }
    }
    return totals;
}

function runMelt() {
    const runtime = loadRuntime();
    const target = new CounterEntity(1, { frozen: true, ticks: 100, time: 100 });
    const attacker = new CounterEntity(2);
    const result = runtime.sandbox.global.handleElementalFireReaction(
        target, makeSource(attacker),
    );
    return {
        result,
        target: snapshot(target),
        texts: runtime.texts,
        logs: runtime.logs,
        queries: queryTotals([target, attacker], runtime.temperatureQueries),
    };
}

test('B：融化保持原结果，单次同步链只读取一次 Tide 冻结位和世界时间', () => {
    const outcome = runMelt();
    assert.equal(outcome.result, true);
    assert.equal(outcome.target.frozen, false);
    assert.equal(outcome.target.ticks, 50);
    assert.equal(outcome.target.data.ElementalMeltReactionTick, 100);
    assert.equal(outcome.target.data.ElementalMeltAppliedTick, 100);
    assert.ok(Object.prototype.hasOwnProperty.call(
        outcome.target.buffs,
        'rainbow:melting_vulnerability',
    ));
    assert.equal(outcome.texts.length, 1);
    assert.equal(outcome.texts[0].text, '融化');
    assert.deepEqual(outcome.logs, []);
    assert.equal(outcome.queries.tideIsFrozen, 1);
    assert.equal(outcome.queries.time, 1);
    assert.equal(outcome.queries.canFreeze, 0);
    assert.equal(outcome.queries.getTicks, 1);
    assert.equal(outcome.queries.setTicks, 1);
});

function runSuperconduction(firstUnfreezable = false) {
    const runtime = loadRuntime();
    const source = new CounterEntity(1, { frozen: true, ticks: 100, time: 100 });
    source.persistentData.putLong('RainbowFreezeEndTick', 180);
    const targets = [];
    for (let index = 0; index < 7; index++) {
        targets.push(new CounterEntity(10 + index, {
            x: 1 + index * 0.4,
            frozen: true,
            ticks: 40,
            wet: true,
            time: 100,
            freezable: !(firstUnfreezable && index === 0),
        }));
    }
    const player = new CounterEntity(30, { x: 0.2, player: true });
    const dead = new CounterEntity(31, { x: 0.3, dead: true });
    const itemDrop = {
        getX: () => 1.1,
        getY: () => 0,
        getZ: () => 0,
        getBbHeight: () => 0.25,
    };
    source.nearby = [source, itemDrop, ...targets.slice().reverse(), player, dead];
    const attacker = new CounterEntity(99);
    const result = runtime.sandbox.global.handleElementalSuperconduction(
        source, makeSource(attacker),
    );
    return {
        result,
        source: snapshot(source),
        targets: targets.map(snapshot),
        player: snapshot(player),
        dead: snapshot(dead),
        texts: runtime.texts,
        logs: runtime.logs,
        queries: queryTotals([source, ...targets, player, dead, attacker], runtime.temperatureQueries),
    };
}

test('B：超导按距离取前 6 个，准入与槽位只查一次，时间沿同一同步链共享', () => {
    const outcome = runSuperconduction();
    assert.equal(outcome.result, true);
    assert.equal(outcome.source.data.ElementalSuperconductionReactionTick, 100);
    for (let index = 0; index < 6; index++) {
        const target = outcome.targets[index];
        assert.equal(target.frozen, true);
        assert.equal(target.ticks, 108);
        assert.equal(target.data.RainbowFreezeEndTick, 180);
        assert.equal(target.data.RainbowFreezeGen, 1);
    }
    assert.equal(outcome.targets[6].ticks, 40);
    assert.equal(outcome.targets[6].data.RainbowFreezeEndTick, undefined);
    assert.equal(outcome.player.frozen, false);
    assert.equal(outcome.dead.frozen, false);
    assert.equal(outcome.texts.length, 1);
    assert.equal(outcome.texts[0].text, '超导');
    assert.deepEqual(outcome.logs, []);

    assert.equal(outcome.queries.canFreeze, 6);
    assert.equal(outcome.queries.itemSlots, 24);
    assert.equal(outcome.queries.time, 1);
    assert.equal(outcome.queries.tideIsFrozen, 7);
    assert.equal(outcome.queries.getTicks, 6);
    assert.equal(outcome.queries.setTicks, 6);
    assert.equal(outcome.queries.hasEffect, 6);
    assert.equal(outcome.queries.temperature, 6);
});

test('B：不合格目标不占 6 个名额，后续合格目标仍按距离补位', () => {
    const outcome = runSuperconduction(true);
    assert.equal(outcome.targets[0].ticks, 40);
    assert.equal(outcome.targets[0].data.RainbowFreezeEndTick, undefined);
    for (let index = 1; index < 7; index++) {
        assert.equal(outcome.targets[index].frozen, true);
        assert.equal(outcome.targets[index].ticks, 108);
        assert.equal(outcome.targets[index].data.RainbowFreezeEndTick, 180);
    }
    assert.equal(outcome.queries.canFreeze, 7);
    assert.equal(outcome.queries.itemSlots, 24);
});

test('B：嵌套反应在外部 TheBuff 回调中写冻结状态，外层融化与内层超导均正常完成', () => {
    const runtime = loadRuntime();
    const outer = new CounterEntity(1, { frozen: true, ticks: 100, time: 100 });
    const nestedSource = new CounterEntity(50, { frozen: true, ticks: 80, time: 100 });
    nestedSource.persistentData.putLong('RainbowFreezeEndTick', 150);
    const nestedTarget = new CounterEntity(51, { frozen: true, ticks: 20, time: 100 });
    nestedSource.nearby = [nestedTarget];
    const attacker = new CounterEntity(2);
    let nestedResult = null;
    const originalApply = runtime.sandbox.TheBuff.apply;
    runtime.sandbox.TheBuff.apply = function (...args) {
        nestedResult = runtime.sandbox.global.handleElementalSuperconduction(
            nestedSource, makeSource(attacker),
        );
        return originalApply.apply(this, args);
    };
    assert.equal(
        runtime.sandbox.global.handleElementalFireReaction(outer, makeSource(attacker)),
        true,
    );
    assert.equal(nestedResult, true);
    assert.equal(outer.frozen, false);
    assert.equal(outer.ticks, 50);
    assert.equal(nestedTarget.frozen, true);
    assert.equal(nestedTarget.persistentData.getLong('RainbowFreezeEndTick'), 150);
    assert.deepEqual(runtime.logs, []);
});

test('B：超导准入期间嵌套写入结束 tick，后续仍读取新值而不会使用旧剩余时间', () => {
    const runtime = loadRuntime();
    const source = new CounterEntity(1, { frozen: true, ticks: 100, time: 100 });
    source.persistentData.putLong('RainbowFreezeEndTick', 180);
    const target = new CounterEntity(2, { x: 1, frozen: true, ticks: 40, time: 100 });
    source.nearby = [target];
    const attacker = new CounterEntity(3);
    let nestedWrites = 0;
    const originalCanFreeze = runtime.sandbox.global.canFreezeEntity;
    const originalFreeze = runtime.sandbox.global.freezeEntityForTicks;
    runtime.sandbox.global.canFreezeEntity = function (entity) {
        if (entity.id === target.id && nestedWrites === 0) {
            nestedWrites++;
            originalFreeze(target, 200, null);
        }
        return originalCanFreeze(entity);
    };
    const result = runtime.sandbox.global.handleElementalSuperconduction(
        source, makeSource(attacker),
    );
    assert.equal(result, false);
    assert.equal(nestedWrites, 1);
    assert.equal(target.frozen, true);
    assert.equal(target.ticks, 40, '外层看到嵌套写入后的剩余 200 tick，未再补冻');
    assert.equal(target.persistentData.getLong('RainbowFreezeEndTick'), 300);
    assert.deepEqual(runtime.texts, []);
    assert.deepEqual(runtime.logs, []);
});

test('B：缓存只存在于调用链参数，不建立 Map、全局状态或 Java 实体键', () => {
    const freeze = read('server_scripts/freeze_util.js');
    const reaction = read('server_scripts/elemental_reactions/main.js');
    assert.doesNotMatch(freeze + '\n' + reaction, /new\s+(?:Weak)?Map\s*\(/);
    assert.doesNotMatch(freeze + '\n' + reaction, /createElementalReactionState/);
    assert.doesNotMatch(freeze + '\n' + reaction, /\?\./);
    assert.match(reaction, /getRemainingHardFreezeTicks\(victim, true, now\)/);
    assert.match(reaction, /applyHardFreezeForTicks\(entity, remaining, true, now, candidate\)/);
});
