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

function createHarness() {
    const tickHandlers = [];
    const unloadedHandlers = [];
    const logs = [];
    const perfNames = [];
    let currentTick = 0;
    const effect = { id: 'cataclysm:wetness' };
    const state = { levels: [] };

    class ResourceLocation {
        constructor(namespace, pathName) {
            this.namespace = namespace;
            this.path = pathName;
        }
    }

    const globalObject = {
        perfTime: (name, fn) => {
            perfNames.push(name);
            return fn();
        }
    };

    const context = vm.createContext({
        console: { log: value => logs.push(String(value)) },
        global: globalObject,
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
    });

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
        getEffect: 0,
        headSlot: 0
    };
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
            return options.pos || blockPos();
        },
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
            counters.getEffect = 0;
            counters.headSlot = 0;
        }
    };
    Object.defineProperty(entity, 'fluidCalls', { get: () => counters.fluid });
    Object.defineProperty(entity, 'isInWaterCalls', { get: () => counters.isInWater });
    Object.defineProperty(entity, 'blockPositionCalls', { get: () => counters.blockPosition });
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

test('雨天露天实体附着潮湿，并按同 tick 方块坐标复用 isRainingAt 缓存', () => {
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
    assert.equal(first.fluidCalls, 0);
    assert.equal(second.fluidCalls, 0);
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

    // 离水后回到雨轮：不立即附着，雨中下一次槽位按 isRainingAt 续期。
    target.setWater(false);
    h.global.wetnessOnLeaveWater(target);
    assert.equal(target.applied.length, 1);
    target.applied.length = 0;
    target.resetCounters();
    h.runTicks(40, 41);
    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.blockPositionCalls, 1);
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
    assert.equal(level.rainAtCalls, 0);
    assert.equal(target.blockPositionCalls, 0);

    target.applied.length = 0;
    target.resetCounters();
    h.runTicks(40, 41);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(target.blockPositionCalls, 0);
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
    assert.equal(dry.blockPositionCalls, 1);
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
    assert.ok(startupText.includes('com.morecallback.event.LivingEnterWaterEvent'));
    assert.ok(startupText.includes('com.morecallback.event.LivingLeaveWaterEvent'));
});
