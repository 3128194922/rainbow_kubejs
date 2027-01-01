// 执行实际潮湿脚本；只替换注册表、事件总线、性能埋点和实体/世界边界。
// 覆盖方案 B：水体事件立即附着、40 槽时间轮、主世界雨天错峰、生命周期、冻结与埋点。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class FakeMobEffectInstance {
    constructor(effect, duration, amplifier, ambient, visible, showIcon) {
        this.effect = effect;
        this.duration = duration;
        this.amplifier = amplifier;
        this.ambient = ambient;
        this.visible = visible;
        this.showIcon = showIcon;
    }
}

const SERVER_SCRIPT = path.join(__dirname, '..', 'server_scripts', 'weather_wetness', 'main.js');
const STARTUP_SCRIPT = path.join(__dirname, '..', 'startup_scripts', 'weather_wetness', 'main.js');

function createHarness(options = {}) {
    const tickHandlers = [];
    const unloadedHandlers = [];
    const logs = [];
    const perfNames = [];
    let currentTick = 0;
    const effect = { id: 'cataclysm:wetness' };
    const state = { levels: [] };
    const queryMetrics = {
        queryCalls: 0,
        waterQueries: 0,
        rainQueries: 0,
        flagsSeen: [],
        references: [],
        batchSizes: [],
        createdQueries: 0,
        batchesCreated: 0,
        batchAddCalls: 0,
        batchCopyCalls: 0,
        batchRemoveCalls: 0,
        batchClearCalls: 0,
        lastResult: null
    };

    class ResourceLocation {
        constructor(namespace, pathName) {
            this.namespace = namespace;
            this.path = pathName;
        }
    }

    function dimensionsEqual(a, b) {
        if (a == null || b == null) return false;
        if (typeof a === 'string' || typeof b === 'string') return String(a) === String(b);
        try {
            if (typeof a.equals === 'function') return a.equals(b) === true;
        } catch (error) {}
        return String(a) === String(b);
    }

    class FakeEntityEnvironmentBatch {
        constructor() {
            queryMetrics.batchesCreated++;
            this.entities = [];
        }
        clear() {
            queryMetrics.batchClearCalls++;
            this.entities = [];
        }
        add(entity) {
            queryMetrics.batchAddCalls++;
            this.entities.push(entity);
        }
        copyFrom(source) {
            queryMetrics.batchCopyCalls++;
            this.entities = source == null ? [] : source.entities.slice();
        }
        removeAt(index) {
            queryMetrics.batchRemoveCalls++;
            if (index < 0 || index >= this.entities.length) {
                throw new Error('index out of bounds for batch');
            }
            this.entities.splice(index, 1);
        }
        size() {
            return this.entities.length;
        }
        isEmpty() {
            return this.entities.length === 0;
        }
    }

    class FakeEntityEnvironmentResult {
        constructor() {
            this.flags = [];
            this.sizeValue = 0;
        }
        begin(count) {
            this.sizeValue = count;
            this.flags = new Array(count);
        }
        setFlags(index, value) {
            this.flags[index] = value;
        }
        size() {
            return this.sizeValue;
        }
        isEmpty() {
            return this.sizeValue === 0;
        }
        getFlags(index) {
            if (index < 0 || index >= this.sizeValue) {
                throw new Error('index out of bounds for result');
            }
            return this.flags[index];
        }
    }

    class FakeEntityEnvironmentQuery {
        constructor() {
            queryMetrics.createdQueries++;
            this.result = new FakeEntityEnvironmentResult();
        }
        query(batch, referenceLevel, flags) {
            if (batch == null) throw new Error('batch must not be null');
            try {
                if (referenceLevel == null) throw new Error('referenceLevel must not be null');
                const effectiveFlags = (flags === undefined ? 3 : flags) & 3;
                const checkWater = (effectiveFlags & 1) !== 0;
                const checkRain = (effectiveFlags & 2) !== 0;
                const referenceDimension = referenceLevel.dimension;
                const rainCache = new Map();
                const count = batch.size();
                this.result.begin(count);
                for (let i = 0; i < count; i++) {
                    const entity = batch.entities[i];
                    let valid = entity != null
                        && entity.isRemoved() !== true
                        && entity.isAlive() === true;
                    let sameDimension = false;
                    if (valid) {
                        const entityLevel = entity.level;
                        if (entityLevel == null) {
                            valid = false;
                        } else {
                            sameDimension = dimensionsEqual(entityLevel.dimension, referenceDimension);
                        }
                    }
                    let waterChecked = false;
                    let inWater = false;
                    if (valid && checkWater) {
                        waterChecked = true;
                        inWater = entity.isInWater() === true;
                    }
                    let rainChecked = false;
                    let rainingAt = false;
                    if (valid && sameDimension && checkRain) {
                        const x = entity.getBlockX();
                        const y = entity.getBlockY();
                        const z = entity.getBlockZ();
                        const key = x + ',' + y + ',' + z;
                        if (rainCache.has(key)) {
                            rainingAt = rainCache.get(key);
                        } else {
                            rainingAt = referenceLevel.isRainingAt({
                                getX: () => x,
                                getY: () => y,
                                getZ: () => z
                            }) === true;
                            rainCache.set(key, rainingAt);
                        }
                        rainChecked = true;
                    }
                    let composed;
                    if (!valid) {
                        composed = 2;
                    } else {
                        composed = 1;
                        if (!sameDimension) composed |= 4;
                        if (waterChecked) {
                            composed |= 16;
                            if (inWater) composed |= 8;
                        }
                        if (rainChecked && sameDimension) {
                            composed |= 64;
                            if (rainingAt) composed |= 32;
                        }
                    }
                    this.result.setFlags(i, composed);
                }
                queryMetrics.queryCalls++;
                queryMetrics.batchSizes.push(count);
                queryMetrics.flagsSeen.push(effectiveFlags);
                if (effectiveFlags === 1) queryMetrics.waterQueries++;
                if (effectiveFlags === 3) queryMetrics.rainQueries++;
                queryMetrics.references.push(referenceLevel);
                queryMetrics.lastResult = this.result;
                return this.result;
            } finally {
                batch.clear();
            }
        }
    }
    FakeEntityEnvironmentQuery.FLAG_NONE = 0;
    FakeEntityEnvironmentQuery.FLAG_WATER = 1;
    FakeEntityEnvironmentQuery.FLAG_RAIN = 2;
    FakeEntityEnvironmentQuery.FLAG_ALL = 3;
    FakeEntityEnvironmentQuery.RESULT_VALID = 1;
    FakeEntityEnvironmentQuery.RESULT_INVALID = 2;
    FakeEntityEnvironmentQuery.RESULT_NON_REFERENCE_DIMENSION = 4;
    FakeEntityEnvironmentQuery.RESULT_IN_WATER = 8;
    FakeEntityEnvironmentQuery.RESULT_WATER_CHECKED = 16;
    FakeEntityEnvironmentQuery.RESULT_RAINING_AT = 32;
    FakeEntityEnvironmentQuery.RESULT_RAIN_CHECKED = 64;

    const javaClassMap = options.environmentQueryAvailable === false
        ? {}
        : {
            'com.morecallback.EntityEnvironmentQuery': FakeEntityEnvironmentQuery,
            'com.morecallback.EntityEnvironmentBatch': FakeEntityEnvironmentBatch
        };

    const globalObject = {
        perfTime: (name, fn) => {
            perfNames.push(name);
            return fn();
        }
    };

    const sandbox = {
        console: { log: value => logs.push(String(value)) },
        global: globalObject,
        Java: {
            tryLoadClass: name => javaClassMap[name] || null
        },
        ServerEvents: {
            tick: handler => {
                tickHandlers.push(handler);
            },
            unloaded: handler => {
                unloadedHandlers.push(handler);
            }
        },
        ForgeRegistries: {
            MOB_EFFECTS: {
                getValue: location =>
                    location.namespace === 'cataclysm' && location.path === 'wetness' ? effect : null
            }
        },
        ResourceLocation,
        MobEffectInstance: FakeMobEffectInstance
    };
    if (options.MCUtil != null) sandbox.MCUtil = options.MCUtil;

    const context = vm.createContext(sandbox);

    vm.runInContext(fs.readFileSync(SERVER_SCRIPT, 'utf8'), context, { filename: SERVER_SCRIPT });
    assert.ok(tickHandlers.length === 1, '未注册 ServerEvents.tick');

    const server = {
        getTickCount: () => currentTick,
        getAllLevels: () => state.levels
    };

    function runTick(tick) {
        currentTick = tick;
        for (const handler of tickHandlers) handler({ server });
    }

    return {
        context,
        global: globalObject,
        effect,
        logs,
        perfNames,
        state,
        queryMetrics,
        get tick() {
            return currentTick;
        },
        runTick,
        runTicks(count, startAt = 1) {
            for (let i = 0; i < count; i++) runTick(startAt + i);
        },
        unloaded() {
            for (const handler of unloadedHandlers) handler({});
        }
    };
}

function makeLevel(options = {}) {
    let rainAtCalls = 0;
    let allEntitiesCalls = 0;
    let isRainingCalls = 0;
    const level = {
        dimension: options.dimension || 'minecraft:overworld',
        entities: options.entities || [],
        clientSide: options.clientSide === true,
        raining: options.raining === true,
        isClientSide() {
            return level.clientSide;
        },
        isRaining() {
            isRainingCalls++;
            return level.raining;
        },
        isRainingAt() {
            rainAtCalls++;
            return options.rainAt === true;
        },
        getAllEntities() {
            allEntitiesCalls++;
            return level.entities;
        }
    };
    Object.defineProperty(level, 'rainAtCalls', { get: () => rainAtCalls });
    Object.defineProperty(level, 'allEntitiesCalls', { get: () => allEntitiesCalls });
    Object.defineProperty(level, 'isRainingCalls', { get: () => isRainingCalls });
    return level;
}

function blockPos(x = 0, y = 64, z = 0) {
    return {
        getX: () => x,
        getY: () => y,
        getZ: () => z
    };
}

let autoEntityId = 100;

function makeEntity(level, options = {}) {
    const applied = [];
    const removedEffects = [];
    const id = options.id === undefined ? ++autoEntityId : options.id;
    const uuid = options.uuid === undefined ? 'uuid-' + id : options.uuid;
    const existing = options.existing || null;
    let inWater = options.water === true;
    let alive = options.alive !== false;
    let removed = options.removed === true;
    const counters = {
        fluid: 0,
        isInWater: 0,
        blockPosition: 0,
        coord: 0,
        getEffect: 0,
        headSlot: 0
    };
    const entityPos = options.pos || blockPos(0, 64, 0);
    let tideFrozen = options.tideFrozen === true;
    const entity = {
        level,
        applied,
        removedEffects,
        frozen: options.frozen === true,
        isLiving: () => options.living !== false,
        isAlive: () => alive,
        isRemoved: () => removed,
        isPlayer: () => options.player === true,
        isInWater: () => {
            counters.isInWater++;
            return inWater;
        },
        isInLava: () => options.lava === true,
        isInFluidType: () => {
            counters.fluid++;
            return options.fluid === true;
        },
        blockPosition: () => {
            counters.blockPosition++;
            return entityPos;
        },
        getBlockX: () => {
            counters.coord++;
            return entityPos.getX();
        },
        getBlockY: () => entityPos.getY(),
        getBlockZ: () => entityPos.getZ(),
        getItemBySlot: slot => {
            counters.headSlot++;
            if (slot !== 'head') return { isEmpty: () => true };
            return options.helmet || { isEmpty: () => true };
        },
        getEffect: () => {
            counters.getEffect++;
            return existing;
        },
        hasEffect: () => options.wet === true,
        addEffect: instance => {
            applied.push(instance);
        },
        removeEffect: effect => {
            removedEffects.push(effect);
            return true;
        },
        getId: () => id,
        getUuid: () => uuid,
        uuid,
        setWater: value => {
            inWater = value;
        },
        setAlive: value => {
            alive = value;
        },
        setRemoved: value => {
            removed = value;
        },
        resetCounters() {
            counters.fluid = 0;
            counters.isInWater = 0;
            counters.blockPosition = 0;
            counters.coord = 0;
            counters.getEffect = 0;
            counters.headSlot = 0;
        }
    };
    if (options.tide === true) {
        entity['tide$isFrozen'] = () => tideFrozen;
        entity['tide$setFrozen'] = value => {
            tideFrozen = value === true;
        };
        entity.setTideFrozen = value => {
            tideFrozen = value === true;
        };
    }
    Object.defineProperty(entity, 'fluidCalls', { get: () => counters.fluid });
    Object.defineProperty(entity, 'isInWaterCalls', { get: () => counters.isInWater });
    Object.defineProperty(entity, 'blockPositionCalls', { get: () => counters.blockPosition });
    Object.defineProperty(entity, 'coordCalls', { get: () => counters.coord });
    Object.defineProperty(entity, 'getEffectCalls', { get: () => counters.getEffect });
    Object.defineProperty(entity, 'headSlotCalls', { get: () => counters.headSlot });
    return entity;
}

function loadStartupScript(hooks) {
    const listeners = {};
    const logs = [];
    const context = vm.createContext({
        console: { log: value => logs.push(String(value)) },
        global: hooks,
        ForgeEvents: {
            onEvent: (name, callback) => {
                listeners[name] = callback;
            }
        }
    });
    vm.runInContext(fs.readFileSync(STARTUP_SCRIPT, 'utf8'), context, {
        filename: STARTUP_SCRIPT
    });
    return { listeners, logs };
}

test('入水立即附着潮湿并保持原参数（60 tick / 等级 0 / 隐藏粒子）', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const target = makeEntity(level, { water: true });

    h.global.wetnessOnEnterWater(target);

    assert.equal(target.applied.length, 1);
    const applied = target.applied[0];
    assert.equal(applied.effect, h.effect);
    assert.equal(applied.duration, 60);
    assert.equal(applied.amplifier, 0);
    assert.equal(applied.ambient, false);
    assert.equal(applied.visible, false);
    assert.equal(applied.showIcon, true);
    assert.equal(target.fluidCalls, 0);
    assert.equal(level.rainAtCalls, 0);
});

test('40 槽时间轮按实体 id 稳定错峰，仅水中续期', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const target = makeEntity(level, { id: 7, water: true });

    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 1);
    target.applied.length = 0;

    h.runTicks(6, 1);
    assert.equal(target.applied.length, 0);
    h.runTick(7);
    assert.equal(target.applied.length, 1);
    h.runTicks(39, 8);
    assert.equal(target.applied.length, 1);
    h.runTick(47);
    assert.equal(target.applied.length, 2);
});

test('离水取消续期且不主动移除效果，保留自然衰减', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const target = makeEntity(level, { id: 3, water: true });

    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 1);
    h.global.wetnessOnLeaveWater(target);
    target.applied.length = 0;
    h.runTicks(120, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(target.removedEffects.length, 0);
});

test('刷新阈值 40：剩余超过 40 tick 跳过，等于或低于 40 刷新', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    let duration = 50;
    const target = makeEntity(level, {
        id: 4,
        water: true,
        existing: { getDuration: () => duration }
    });

    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 0);
    duration = 41;
    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 0);
    duration = 40;
    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 1);
    h.runTick(4);
    assert.equal(target.applied.length, 2);
});

test('雨天露天实体附着潮湿：雨槽批量 FLAG_ALL 一次查询并按同坐标缓存 isRainingAt', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const first = makeEntity(level, { id: 5, pos: blockPos(0, 64, 0) });
    const second = makeEntity(level, { id: 45, pos: blockPos(0, 64, 0) });
    level.entities.push(first, second);
    h.state.levels.push(level);

    h.runTick(0);
    assert.equal(first.applied.length, 0);
    assert.equal(second.applied.length, 0);
    h.runTicks(40, 1);

    assert.equal(first.applied.length, 1);
    assert.equal(second.applied.length, 1);
    assert.equal(first.applied[0].duration, 60);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(first.blockPositionCalls, 0);
    assert.equal(second.blockPositionCalls, 0);
    assert.equal(first.coordCalls, 1);
    assert.equal(second.coordCalls, 1);
    assert.equal(first.fluidCalls, 0);
    assert.equal(second.fluidCalls, 0);
    assert.equal(h.queryMetrics.queryCalls, 1);
    assert.deepEqual(h.queryMetrics.batchSizes, [2]);
    assert.deepEqual(h.queryMetrics.flagsSeen, [3]);
    assert.equal(h.queryMetrics.batchCopyCalls, 1);
});

test('雨天但头顶有遮挡时不附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: false });
    const target = makeEntity(level, { id: 2 });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTick(0);
    h.runTicks(40, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.fluidCalls, 0);
});

test('主世界晴天不遍历干燥生物，且只做一次重载重建扫描', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const dry = makeEntity(level, { id: 2 });
    level.entities.push(dry);
    h.state.levels.push(level);

    h.runTick(0);
    assert.equal(level.allEntitiesCalls, 1);
    dry.resetCounters();
    h.perfNames.length = 0;

    h.runTicks(40, 1);

    assert.equal(dry.applied.length, 0);
    assert.equal(dry.isInWaterCalls, 0);
    assert.equal(dry.blockPositionCalls, 0);
    assert.equal(dry.getEffectCalls, 0);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(level.allEntitiesCalls, 1);
    assert.equal(h.perfNames.length, 0);
});

test('其他维度完全不查雨，也不因主世界下雨而附着', () => {
    const h = createHarness();
    const overworld = makeLevel({ raining: false });
    const nether = makeLevel({
        dimension: 'minecraft:the_nether',
        raining: true,
        rainAt: true
    });
    const target = makeEntity(nether, { id: 5 });
    nether.entities.push(target);
    h.state.levels.push(overworld, nether);

    h.runTick(0);
    target.resetCounters();
    h.runTicks(80, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(nether.rainAtCalls, 0);
    assert.equal(nether.isRainingCalls, 0);
    assert.equal(target.isInWaterCalls, 0);
    assert.equal(target.getEffectCalls, 0);
});

test('岩浆和 Forge 自定义流体不触发潮湿，水分支不查自定义流体', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const lava = makeEntity(level, { id: 11, lava: true });
    const customFluid = makeEntity(level, { id: 12, fluid: true });
    level.entities.push(lava, customFluid);
    h.state.levels.push(level);
    h.runTick(0);
    h.runTicks(40, 1);

    assert.equal(lava.applied.length, 0);
    assert.equal(customFluid.applied.length, 0);
    assert.equal(lava.fluidCalls, 0);
    assert.equal(customFluid.fluidCalls, 0);

    const water = makeEntity(level, { id: 13, water: true, fluid: true });
    h.global.wetnessOnEnterWater(water);
    assert.equal(water.applied.length, 1);
    assert.equal(water.fluidCalls, 0);
});

test('玩家头部遮雨但不挡水，非玩家头饰不影响雨水', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const helmetedPlayer = makeEntity(level, {
        id: 21,
        player: true,
        helmet: { isEmpty: () => false }
    });
    const barePlayer = makeEntity(level, { id: 22, player: true });
    const helmetedMob = makeEntity(level, {
        id: 23,
        helmet: { isEmpty: () => false }
    });
    level.entities.push(helmetedPlayer, barePlayer, helmetedMob);
    h.state.levels.push(level);
    h.runTick(0);
    h.runTicks(40, 1);

    assert.equal(helmetedPlayer.applied.length, 0);
    assert.equal(barePlayer.applied.length, 1);
    assert.equal(helmetedMob.applied.length, 1);
    assert.equal(level.rainAtCalls, 3);

    const waterLevel = makeLevel({ raining: true, rainAt: true });
    const wetPlayer = makeEntity(waterLevel, {
        id: 24,
        player: true,
        water: true,
        helmet: { isEmpty: () => false }
    });
    h.state.levels.push(waterLevel);
    h.global.wetnessOnEnterWater(wetPlayer);
    assert.equal(wetPlayer.applied.length, 1);
    assert.equal(waterLevel.rainAtCalls, 0);
});

test('水中实体不查雨天和自定义流体判定', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5, water: true });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTick(0);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    target.applied.length = 0;
    h.runTicks(40, 1);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(target.fluidCalls, 0);
});

test('非生物、死亡实体不附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const nonLiving = makeEntity(level, { id: 31, living: false });
    const dead = makeEntity(level, { id: 32, alive: false });
    level.entities.push(nonLiving, dead);
    h.state.levels.push(level);

    h.runTick(0);
    h.runTicks(40, 1);

    assert.equal(nonLiving.applied.length, 0);
    assert.equal(dead.applied.length, 0);
});

test('冻结中的实体不会重新附着潮湿，解冻后由时间轮及时恢复', () => {
    const h = createHarness();
    h.global.isFrozen = entity => entity.frozen === true;
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const frozen = makeEntity(level, { id: 4, water: true, frozen: true });
    const normal = makeEntity(level, { id: 5, water: true });

    h.global.wetnessOnEnterWater(frozen);
    assert.equal(frozen.applied.length, 0);
    h.runTicks(40, 1);
    assert.equal(frozen.applied.length, 0);
    frozen.frozen = false;
    h.runTicks(40, 41);
    assert.equal(frozen.applied.length, 1);

    h.global.wetnessOnEnterWater(normal);
    assert.equal(normal.applied.length, 1);
});

test('冻结中的雨天实体不会重新附着潮湿，解冻后恢复', () => {
    const h = createHarness();
    h.global.isFrozen = entity => entity.frozen === true;
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 2, frozen: true });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTick(0);
    h.runTicks(40, 1);
    assert.equal(target.applied.length, 0);
    assert.equal(level.rainAtCalls, 1);

    target.frozen = false;
    h.runTicks(40, 41);
    assert.equal(target.applied.length, 1);
});

test('global.isWet / global.removeWetness 读写潮湿效果', () => {
    const h = createHarness();
    const level = makeLevel();
    const wet = makeEntity(level, { wet: true });
    const dry = makeEntity(level);

    assert.equal(h.global.isWet(wet), true);
    assert.equal(h.global.isWet(dry), false);
    assert.equal(h.global.removeWetness(wet), true);
    assert.deepEqual(wet.removedEffects, [h.effect]);
});

test('实体生命周期：加入世界、水中出生、离开、死亡与失效自动清理', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false, rainAt: true });
    h.state.levels.push(level);
    h.runTick(0);

    const joiner = makeEntity(level, { id: 5 });
    h.global.wetnessOnEntityJoinLevel(joiner);
    level.raining = true;
    h.runTicks(40, 1);
    assert.equal(joiner.applied.length, 1);

    const spawnInWater = makeEntity(level, { id: 6, water: true });
    h.global.wetnessOnEntityJoinLevel(spawnInWater);
    assert.equal(spawnInWater.applied.length, 1);

    const leaver = makeEntity(level, { id: 7, water: true });
    h.global.wetnessOnEnterWater(leaver);
    assert.equal(leaver.applied.length, 1);
    leaver.applied.length = 0;
    h.global.wetnessOnEntityLeaveLevel(leaver);
    h.runTicks(80, 41);
    assert.equal(leaver.applied.length, 0);

    const dying = makeEntity(level, { id: 8, water: true });
    h.global.wetnessOnEnterWater(dying);
    dying.applied.length = 0;
    h.global.wetnessOnEntityDeath(dying);
    h.runTicks(80, 41);
    assert.equal(dying.applied.length, 0);

    const invalid = makeEntity(level, { id: 9, water: true });
    h.global.wetnessOnEnterWater(invalid);
    invalid.applied.length = 0;
    invalid.setAlive(false);
    h.runTicks(40, 41);
    assert.equal(invalid.applied.length, 0);
    invalid.setAlive(true);
    h.runTicks(80, 81);
    assert.equal(invalid.applied.length, 0);
});

test('漏掉离水事件时时间轮自愈移除，不再续期', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const target = makeEntity(level, { id: 3, water: true });

    h.global.wetnessOnEnterWater(target);
    target.applied.length = 0;
    target.setWater(false);
    h.runTicks(40, 1);
    assert.equal(target.applied.length, 0);
    assert.equal(target.removedEffects.length, 0);

    target.setWater(true);
    h.runTicks(80, 41);
    assert.equal(target.applied.length, 0);
});

test('跨维度与维度卸载：雨水候选按主世界实时校正，其他维度水中续期保留', () => {
    const h = createHarness();
    const overworld = makeLevel({ raining: true, rainAt: true });
    const nether = makeLevel({
        dimension: 'minecraft:the_nether',
        raining: true,
        rainAt: true
    });
    const mover = makeEntity(overworld, { id: 6 });
    overworld.entities.push(mover);
    h.state.levels.push(overworld, nether);
    h.runTick(0);

    mover.level = nether;
    h.runTicks(40, 1);
    assert.equal(mover.applied.length, 0);
    assert.equal(overworld.rainAtCalls, 0);
    assert.equal(nether.rainAtCalls, 0);

    mover.level = overworld;
    h.global.wetnessOnEntityChangedDimension(mover);
    h.runTicks(40, 41);
    assert.equal(mover.applied.length, 1);
    assert.equal(overworld.rainAtCalls, 1);

    const waterMover = makeEntity(overworld, { id: 9, water: true });
    h.global.wetnessOnEnterWater(waterMover);
    waterMover.applied.length = 0;
    waterMover.level = nether;
    h.global.wetnessOnEntityChangedDimension(waterMover);
    assert.equal(waterMover.applied.length, 1);
    waterMover.applied.length = 0;
    h.runTicks(40, 41);
    assert.equal(waterMover.applied.length, 1);
    assert.equal(nether.rainAtCalls, 0);

    const overworldWet = makeEntity(overworld, { id: 10, water: true });
    const netherWet = makeEntity(nether, { id: 11, water: true });
    h.global.wetnessOnEnterWater(overworldWet);
    h.global.wetnessOnEnterWater(netherWet);
    overworldWet.applied.length = 0;
    netherWet.applied.length = 0;
    h.global.wetnessOnLevelUnload(overworld);
    h.runTicks(40, 81);
    assert.equal(overworldWet.applied.length, 0);
    assert.equal(netherWet.applied.length, 1);
});

test('脚本重载首次 tick 一次性重建，服务端卸载后清空引用', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const wet = makeEntity(level, { id: 4, water: true });
    level.entities.push(wet);
    h.state.levels.push(level);

    h.runTick(0);
    assert.equal(level.allEntitiesCalls, 1);
    assert.equal(wet.applied.length, 1);
    h.runTicks(80, 1);
    assert.equal(level.allEntitiesCalls, 1);

    const appliedBeforeUnload = wet.applied.length;
    h.unloaded();
    h.runTick(100);
    assert.equal(level.allEntitiesCalls, 2);
    assert.equal(wet.applied.length, appliedBeforeUnload + 1);
});

test('雨水与水中状态互不冲掉：离水后雨中仍可续期，离水不主动移除效果', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5, water: true });
    level.entities.push(target);
    h.state.levels.push(level);
    h.runTick(0);
    target.applied.length = 0;
    h.runTicks(40, 1);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(target.removedEffects.length, 0);

    target.setWater(false);
    h.global.wetnessOnLeaveWater(target);
    target.applied.length = 0;
    h.runTicks(40, 41);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.removedEffects.length, 0);

    level.raining = false;
    target.applied.length = 0;
    h.runTicks(80, 81);
    assert.equal(target.applied.length, 0);
    assert.equal(target.removedEffects.length, 0);
});

test('保留总耗时埋点天气名称，空闲 tick 无额外埋点开销', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5, water: true });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTick(0);
    assert.ok(h.perfNames.includes('weather-wetness-serverTick'));
    assert.ok(h.perfNames.includes('weather-wetness-rebuild'));

    h.perfNames.length = 0;
    h.runTick(5);
    assert.ok(h.perfNames.includes('weather-wetness-serverTick'));
    assert.ok(h.perfNames.includes('weather-wetness-water-slot'));

    h.perfNames.length = 0;
    level.raining = true;
    const rainOnly = makeEntity(level, { id: 6 });
    h.global.wetnessOnEntityJoinLevel(rainOnly);
    h.runTick(6);
    assert.ok(h.perfNames.includes('weather-wetness-serverTick'));
    assert.ok(h.perfNames.includes('weather-wetness-rain-slot'));

    const calm = createHarness();
    const calmLevel = makeLevel({ raining: false });
    calm.state.levels.push(calmLevel);
    calm.runTick(0);
    calm.perfNames.length = 0;
    calm.runTicks(10, 1);
    assert.equal(calm.perfNames.length, 0);
});

test('启动端注册水体事件与实体/维度生命周期并转发到 global', () => {
    const calls = [];
    const hooks = {
        wetnessOnEnterWater: entity => calls.push(['enter', entity]),
        wetnessOnLeaveWater: entity => calls.push(['leave', entity]),
        wetnessOnEntityJoinLevel: entity => calls.push(['join', entity]),
        wetnessOnEntityChangedDimension: entity => calls.push(['changed', entity]),
        wetnessOnEntityLeaveLevel: entity => calls.push(['entityLeave', entity]),
        wetnessOnEntityDeath: entity => calls.push(['death', entity]),
        wetnessOnLevelUnload: level => calls.push(['levelUnload', level])
    };
    const { listeners } = loadStartupScript(hooks);
    const expected = [
        'com.morecallback.event.LivingEnterWaterEvent',
        'com.morecallback.event.LivingLeaveWaterEvent',
        'net.minecraftforge.event.entity.EntityJoinLevelEvent',
        'net.minecraftforge.event.entity.EntityLeaveLevelEvent',
        'net.minecraftforge.event.entity.living.LivingDeathEvent',
        'net.minecraftforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent',
        'net.minecraftforge.event.level.LevelEvent$Unload'
    ];
    assert.deepEqual(Object.keys(listeners).sort(), expected.slice().sort());

    const level = makeLevel();
    const entity = makeEntity(level);
    listeners['com.morecallback.event.LivingEnterWaterEvent']({ getEntity: () => entity });
    listeners['com.morecallback.event.LivingLeaveWaterEvent']({ getEntity: () => entity });
    listeners['net.minecraftforge.event.entity.EntityJoinLevelEvent']({
        getLevel: () => level,
        getEntity: () => entity
    });
    listeners['net.minecraftforge.event.entity.EntityLeaveLevelEvent']({
        getLevel: () => level,
        getEntity: () => entity
    });
    listeners['net.minecraftforge.event.entity.living.LivingDeathEvent']({ getEntity: () => entity });
    listeners['net.minecraftforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent']({
        getEntity: () => entity
    });
    listeners['net.minecraftforge.event.level.LevelEvent$Unload']({ getLevel: () => level });

    assert.deepEqual(calls, [
        ['enter', entity],
        ['leave', entity],
        ['join', entity],
        ['entityLeave', entity],
        ['death', entity],
        ['changed', entity],
        ['levelUnload', level]
    ]);

    const clientLevel = makeLevel({ clientSide: true });
    const clientEntity = makeEntity(clientLevel);
    calls.length = 0;
    listeners['com.morecallback.event.LivingEnterWaterEvent']({ getEntity: () => clientEntity });
    listeners['net.minecraftforge.event.entity.EntityJoinLevelEvent']({
        getLevel: () => clientLevel,
        getEntity: () => clientEntity
    });
    listeners['net.minecraftforge.event.level.LevelEvent$Unload']({ getLevel: () => clientLevel });
    assert.equal(calls.length, 0);

    const empty = loadStartupScript({});
    empty.listeners['com.morecallback.event.LivingEnterWaterEvent']({ getEntity: () => entity });
});

test('启动端事件联动服务端脚本：入水事件立即附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);
    h.runTick(0);
    const { listeners } = loadStartupScript(h.global);
    const target = makeEntity(level, { id: 5, water: true });

    listeners['com.morecallback.event.LivingEnterWaterEvent']({ getEntity: () => target });

    assert.equal(target.applied.length, 1);
    assert.equal(target.applied[0].duration, 60);
});

test('入水后移出雨轮，不在雨槽重复检测；离水后回到雨轮按雨续期', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5 });
    level.entities.push(target);
    h.state.levels.push(level);
    h.runTick(0);
    assert.equal(target.applied.length, 0);

    target.setWater(true);
    h.global.wetnessOnEnterWater(target);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    target.applied.length = 0;
    target.resetCounters();

    // 水中期间只由水槽续期，雨槽不再处理该实体，不查坐标与雨水。
    h.runTicks(40, 1);
    assert.equal(target.applied.length, 1);
    assert.equal(target.blockPositionCalls, 0);
    assert.equal(level.rainAtCalls, 0);
    assert.deepEqual(h.queryMetrics.flagsSeen, [1]);

    // 离水后回到雨轮：不立即附着，雨中下一次槽位按 isRainingAt 续期。
    target.setWater(false);
    h.global.wetnessOnLeaveWater(target);
    assert.equal(target.applied.length, 1);
    target.applied.length = 0;
    target.resetCounters();
    h.runTicks(40, 41);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.blockPositionCalls, 0);
    assert.equal(target.coordCalls, 1);
    assert.deepEqual(h.queryMetrics.flagsSeen, [1, 3]);
});

test('雨天漏掉入水事件时雨槽自愈转入水轮，之后不再按雨检测', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5 });
    level.entities.push(target);
    h.state.levels.push(level);
    h.runTick(0);
    target.resetCounters();

    target.setWater(true);
    h.runTicks(40, 1);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.blockPositionCalls, 0);
    assert.deepEqual(h.queryMetrics.flagsSeen, [3]);

    target.applied.length = 0;
    target.resetCounters();
    h.runTicks(40, 41);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.blockPositionCalls, 0);
    assert.equal(target.coordCalls, 0);
    assert.deepEqual(h.queryMetrics.flagsSeen, [3, 1]);
});

test('同槽水中与干燥实体互不干扰：水中不查雨，干燥照常查雨续期', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const wet = makeEntity(level, { id: 5, water: true });
    const dry = makeEntity(level, { id: 45 });
    level.entities.push(wet, dry);
    h.state.levels.push(level);

    h.runTick(0);
    assert.equal(wet.applied.length, 1);
    assert.equal(dry.applied.length, 0);
    wet.applied.length = 0;
    wet.resetCounters();
    dry.resetCounters();

    h.runTicks(40, 1);

    assert.equal(wet.applied.length, 1);
    assert.equal(dry.applied.length, 1);
    assert.equal(wet.blockPositionCalls, 0);
    assert.equal(dry.blockPositionCalls, 0);
    assert.equal(dry.coordCalls, 1);
    assert.equal(wet.coordCalls, 0);
    assert.equal(level.rainAtCalls, 1);
});

test('非玩家雨天不读取头盔槽，玩家才判定头盔遮雨', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const mob = makeEntity(level, { id: 5, helmet: { isEmpty: () => false } });
    const player = makeEntity(level, {
        id: 45,
        player: true,
        helmet: { isEmpty: () => false }
    });
    level.entities.push(mob, player);
    h.state.levels.push(level);

    h.runTick(0);
    mob.resetCounters();
    player.resetCounters();
    h.runTicks(40, 1);

    assert.equal(mob.applied.length, 1);
    assert.equal(player.applied.length, 0);
    assert.equal(mob.headSlotCalls, 0);
    assert.equal(player.headSlotCalls, 1);
});

test('雨轮维度校验使用 ResourceKey.equals，不重复调用维度字符串转换', () => {
    const h = createHarness();
    const overworld = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(overworld, { id: 5 });
    overworld.entities.push(target);
    h.state.levels.push(overworld);
    h.runTick(0);
    assert.equal(target.applied.length, 0);

    let toStringCalls = 0;
    const overworldDim = {
        equals: other => other === overworldDim,
        toString: () => {
            toStringCalls++;
            return 'minecraft:overworld';
        }
    };
    const netherDim = {
        equals: other => other === netherDim,
        toString: () => {
            toStringCalls++;
            return 'minecraft:the_nether';
        }
    };
    const otherLevel = makeLevel({ dimension: netherDim, raining: true, rainAt: true });
    overworld.dimension = overworldDim;
    target.level = overworld;
    h.runTick(5);
    assert.equal(target.applied.length, 1);
    assert.equal(overworld.rainAtCalls, 1);
    assert.equal(toStringCalls, 0);

    target.applied.length = 0;
    target.level = otherLevel;
    h.runTick(45);
    assert.equal(target.applied.length, 0);
    assert.equal(otherLevel.rainAtCalls, 0);
    assert.equal(toStringCalls, 0);
});

test('冻结能力入桶缓存：生产冻结接口下热循环不重复探测且解冻恢复', () => {
    const h = createHarness();
    let capabilityCalls = 0;
    let isFrozenCalls = 0;
    h.global.isFreezableEntity = entity => {
        capabilityCalls++;
        return typeof entity['tide$isFrozen'] === 'function' && typeof entity['tide$setFrozen'] === 'function';
    };
    h.global.isFrozen = entity => {
        isFrozenCalls++;
        if (typeof entity['tide$isFrozen'] === 'function') return entity['tide$isFrozen']() === true;
        return entity.frozen === true;
    };
    const level = makeLevel({ raining: true, rainAt: true });
    const frozenEntity = makeEntity(level, { id: 5, tide: true, tideFrozen: true });
    const frozenNoCapability = makeEntity(level, { id: 45, frozen: true });
    level.entities.push(frozenEntity, frozenNoCapability);
    h.state.levels.push(level);
    h.runTick(0);
    assert.equal(capabilityCalls, 2);

    h.runTick(5);
    assert.equal(frozenEntity.applied.length, 0);
    assert.equal(frozenNoCapability.applied.length, 1);
    assert.equal(isFrozenCalls, 0);
    assert.equal(capabilityCalls, 2);

    frozenEntity.setTideFrozen(false);
    h.runTick(45);
    assert.equal(frozenEntity.applied.length, 1);
    assert.equal(isFrozenCalls, 0);
    assert.equal(capabilityCalls, 2);
});

test('独立分段诊断默认关闭零计时，开启后按采样统计各段成本且不改埋点边界', () => {
    let clockCalls = 0;
    const h = createHarness({
        MCUtil: {
            getNanos: () => {
                clockCalls++;
                return clockCalls * 100;
            }
        }
    });
    h.global.isFrozen = () => false;
    const level = makeLevel({ raining: true, rainAt: true });
    for (let i = 0; i < 8; i++) {
        level.entities.push(makeEntity(level, { id: 5 + i * 40 }));
        level.entities.push(makeEntity(level, { id: 325 + i * 40, water: true }));
    }
    h.state.levels.push(level);
    h.runTick(0);
    assert.equal(clockCalls, 0);
    h.runTick(5);
    assert.equal(clockCalls, 0);
    assert.ok(h.perfNames.includes('weather-wetness-serverTick'));

    h.global.wetnessDiagReset();
    assert.equal(h.global.wetnessDiagSetEnabled(true), true);
    h.perfNames.length = 0;
    h.runTick(45);
    assert.ok(clockCalls > 0);
    assert.ok(h.perfNames.includes('weather-wetness-water-slot'));
    assert.ok(h.perfNames.includes('weather-wetness-rain-slot'));
    const report = h.global.wetnessDiagReport();
    assert.equal(report.enabled, true);
    assert.equal(report.records, 16);
    assert.equal(report.samples, 2);
    assert.equal(report.stride, 8);
    assert.ok(report.segments.envQuery.hits > 0);
    assert.ok(report.segments.envQuery.totalNs > 0);
    assert.ok(report.segments.resultRead.hits > 0);
    assert.ok(report.segments.freeze.hits > 0);
    assert.ok(report.segments.effectRead.hits > 0);
    assert.ok(report.segments.attach.hits > 0);
    assert.ok(report.segments.attach.totalNs > 0);

    h.global.wetnessDiagSetEnabled(false);
    const callsAfterDisable = clockCalls;
    h.runTick(85);
    assert.equal(clockCalls, callsAfterDisable);
    assert.equal(h.global.wetnessDiagReport().enabled, false);
    assert.equal(h.global.wetnessDiagIsEnabled(), false);
    h.global.wetnessDiagReset();
    assert.equal(h.global.wetnessDiagReport().records, 0);
});

test('热路径批量查询证明：水槽 FLAG_WATER 与雨槽 FLAG_ALL 每槽一次查询，一次性日志与计数可查', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const water = makeEntity(level, { id: 5, water: true });
    const dry = makeEntity(level, { id: 45 });
    level.entities.push(water, dry);
    h.state.levels.push(level);

    h.runTick(0);
    const addCallsAfterRebuild = h.queryMetrics.batchAddCalls;
    water.resetCounters();
    dry.resetCounters();

    h.runTick(5);

    assert.equal(water.applied.length, 2);
    assert.equal(dry.applied.length, 1);
    assert.equal(water.isInWaterCalls, 1);
    assert.equal(dry.isInWaterCalls, 1);
    assert.equal(h.queryMetrics.queryCalls, 2);
    assert.equal(h.queryMetrics.waterQueries, 1);
    assert.equal(h.queryMetrics.rainQueries, 1);
    assert.deepEqual(h.queryMetrics.flagsSeen, [1, 3]);
    assert.deepEqual(h.queryMetrics.batchSizes, [1, 1]);
    assert.equal(h.queryMetrics.batchCopyCalls, 2);
    assert.equal(h.queryMetrics.batchAddCalls, addCallsAfterRebuild);
    assert.equal(h.logs.filter(line => line.includes('批量环境查询已生效(water)')).length, 1);
    assert.equal(h.logs.filter(line => line.includes('批量环境查询已生效(rain)')).length, 1);
    assert.ok(h.logs.some(line => line.includes('flags=1 entities=1')));
    assert.ok(h.logs.some(line => line.includes('flags=3 entities=1')));

    water.resetCounters();
    dry.resetCounters();
    h.runTick(45);

    assert.equal(h.queryMetrics.queryCalls, 4);
    assert.equal(h.queryMetrics.batchCopyCalls, 4);
    assert.equal(h.queryMetrics.batchAddCalls, addCallsAfterRebuild);
    assert.equal(h.logs.filter(line => line.includes('批量环境查询已生效(')).length, 2);
    const report = h.global.wetnessBatchReport();
    assert.equal(report.ready, true);
    assert.equal(report.waterQueries, 2);
    assert.equal(report.rainQueries, 2);
    assert.equal(report.entitiesQueried, 4);
    assert.equal(report.failures, 0);
    assert.equal(report.unavailableEvents, 0);
});

test('批量环境查询类不可用时失败关闭：明确记录且热路径不退回逐实体检测', () => {
    const h = createHarness({ environmentQueryAvailable: false });
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { id: 5 });
    level.entities.push(target);
    h.state.levels.push(level);
    assert.ok(h.logs.some(line => line.includes('批量环境查询类不可用')));

    h.runTick(0);
    target.resetCounters();
    h.runTicks(40, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(target.isInWaterCalls, 0);
    assert.equal(target.coordCalls, 0);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(h.logs.filter(line => line.includes('热路径停止处理')).length, 1);
    const report = h.global.wetnessBatchReport();
    assert.equal(report.ready, false);
    assert.equal(report.waterQueries, 0);
    assert.equal(report.rainQueries, 0);
    assert.equal(report.unavailableEvents, 1);
});

test('查询结果复用与卸载重建：源批次保持、重载后重建新查询并清零计数', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const wet = makeEntity(level, { id: 4, water: true });
    level.entities.push(wet);
    h.state.levels.push(level);

    h.runTick(0);
    const queriesAtLoad = h.queryMetrics.createdQueries;
    h.runTicks(80, 1);
    assert.equal(h.global.wetnessBatchReport().waterQueries, 2);
    const firstResult = h.queryMetrics.lastResult;
    h.runTick(84);
    assert.equal(h.global.wetnessBatchReport().waterQueries, 3);
    assert.equal(h.queryMetrics.lastResult, firstResult);

    h.unloaded();
    assert.equal(h.global.wetnessBatchReport().waterQueries, 0);
    h.runTick(100);
    assert.ok(h.queryMetrics.createdQueries > queriesAtLoad);
    assert.equal(h.global.wetnessBatchReport().waterQueries, 0);
});

test('脚本静态契约：无 LivingTick、无自定义流体判定、无 Java.loadClass 与可选链', () => {
    const serverText = fs.readFileSync(SERVER_SCRIPT, 'utf8');
    const startupText = fs.readFileSync(STARTUP_SCRIPT, 'utf8');
    assert.ok(!serverText.includes('LivingTick'));
    assert.ok(!serverText.includes('isInFluidType'));
    assert.ok(!serverText.includes('Java.loadClass'));
    assert.ok(!startupText.includes('Java.loadClass'));
    assert.ok(!serverText.includes('?.'));
    assert.ok(!startupText.includes('?.'));
    assert.ok(serverText.includes('weather-wetness-serverTick'));
    assert.ok(serverText.includes('const WETNESS_DIAG_DEFAULT_ENABLED = false'));
    assert.ok(serverText.includes('wetnessDiagSetEnabled'));
    assert.ok(!serverText.includes('cacheX'));
    assert.ok(startupText.includes('com.morecallback.event.LivingEnterWaterEvent'));
    assert.ok(startupText.includes('com.morecallback.event.LivingLeaveWaterEvent'));
    assert.ok(serverText.includes("const WETNESS_QUERY_CLASS_ID = 'com.morecallback.EntityEnvironmentQuery'"));
    assert.ok(serverText.includes("const WETNESS_BATCH_CLASS_ID = 'com.morecallback.EntityEnvironmentBatch'"));
    assert.ok(serverText.includes('Java.tryLoadClass(WETNESS_QUERY_CLASS_ID)'));
    assert.ok(serverText.includes('Java.tryLoadClass(WETNESS_BATCH_CLASS_ID)'));
    assert.ok(serverText.includes('wetnessFlagWater'));
    assert.ok(serverText.includes('wetnessFlagAll'));
    assert.ok(serverText.includes('copyFrom'));
    assert.ok(serverText.includes('wetnessBatchReport'));
    assert.ok(serverText.includes('不静默退回逐实体检测'));

    const fastWaterStart = serverText.indexOf('function wetnessProcessWaterSlot(');
    const fastRainStart = serverText.indexOf('function wetnessProcessRainSlot(', fastWaterStart);
    const fastDiagStart = serverText.indexOf('function wetnessProcessWaterSlotDiag(', fastRainStart);
    const fastWaterText = serverText.slice(fastWaterStart, fastRainStart);
    const fastRainText = serverText.slice(fastRainStart, fastDiagStart);
    assert.ok(fastWaterStart >= 0 && fastRainStart > fastWaterStart && fastDiagStart > fastRainStart);
    assert.ok(!fastWaterText.includes('wetnessDiag'));
    assert.ok(!fastRainText.includes('wetnessDiag'));
});
