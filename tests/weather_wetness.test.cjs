// 执行实际潮湿脚本；只替换注册表、事件总线、性能埋点和实体边界。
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

function createHarness() {
    let tickHandler = null;
    let currentTick = 0;
    const logs = [];
    const effect = { id: 'cataclysm:wetness' };
    const state = { levels: [] };

    class ResourceLocation {
        constructor(namespace, path) {
            this.namespace = namespace;
            this.path = path;
        }
    }

    const context = vm.createContext({
        console: { log: value => logs.push(String(value)) },
        global: { perfTime: (name, fn) => fn() },
        ServerEvents: {
            tick: handler => {
                tickHandler = handler;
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

    const file = path.join(__dirname, '..', 'server_scripts', 'weather_wetness', 'main.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    assert.ok(tickHandler, '未注册 ServerEvents.tick');

    const server = {
        getTickCount: () => currentTick,
        getAllLevels: () => state.levels
    };

    return {
        context,
        effect,
        logs,
        state,
        runTicks(count, startAt = 1) {
            for (let i = 0; i < count; i++) {
                currentTick = startAt + i;
                tickHandler({ server });
            }
        }
    };
}

function makeLevel(options = {}) {
    let rainAtCalls = 0;
    const level = {
        dimension: options.dimension || 'minecraft:overworld',
        entities: [],
        isRaining: () => options.raining === true,
        isRainingAt: () => {
            rainAtCalls++;
            return options.rainAt === true;
        },
        getAllEntities: () => level.entities
    };
    Object.defineProperty(level, 'rainAtCalls', { get: () => rainAtCalls });
    return level;
}

function blockPos(x = 0, y = 64, z = 0) {
    return {
        getX: () => x,
        getY: () => y,
        getZ: () => z
    };
}

function makeEntity(level, options = {}) {
    const applied = [];
    const removedEffects = [];
    let fluidCalls = 0;
    const existing = options.existing || null;
    const entity = {
        level,
        applied,
        removedEffects,
        isLiving: () => options.living !== false,
        isAlive: () => options.alive !== false,
        isPlayer: () => options.player === true,
        isInWater: () => options.water === true,
        isInLava: () => options.lava === true,
        isInFluidType: () => {
            fluidCalls++;
            return options.fluid === true;
        },
        blockPosition: () => options.pos || blockPos(),
        getItemBySlot: slot => {
            if (slot !== 'head') return { isEmpty: () => true };
            return options.helmet || { isEmpty: () => true };
        },
        getEffect: () => existing,
        hasEffect: () => options.wet === true,
        addEffect: instance => applied.push(instance),
        removeEffect: effect => {
            removedEffects.push(effect);
            return true;
        }
    };
    Object.defineProperty(entity, 'fluidCalls', { get: () => fluidCalls });
    return entity;
}

test('雨天露天实体附着潮湿，并按方块坐标复用雨天缓存', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const first = makeEntity(level, { pos: blockPos(0, 64, 0) });
    const second = makeEntity(level, { pos: blockPos(0, 64, 0) });
    level.entities.push(first, second);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(first.applied.length, 1);
    assert.equal(second.applied.length, 1);
    assert.equal(first.applied[0].effect, h.effect);
    assert.equal(first.applied[0].duration, 60);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(first.fluidCalls, 0);
    assert.equal(second.fluidCalls, 0);
});

test('雨天但头顶有遮挡时不附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: false });
    const target = makeEntity(level);
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(level.rainAtCalls, 1);
    assert.equal(target.fluidCalls, 0);
});

test('水中实体不访问雨天和自定义流体判定', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const target = makeEntity(level, { water: true });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
    assert.equal(target.fluidCalls, 0);
});

test('岩浆和 Forge 自定义流体不再触发潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const lavaTarget = makeEntity(level, { lava: true });
    const fluidTarget = makeEntity(level, { fluid: true });
    level.entities.push(lavaTarget, fluidTarget);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(lavaTarget.applied.length, 0);
    assert.equal(fluidTarget.applied.length, 0);
    assert.equal(lavaTarget.fluidCalls, 0);
    assert.equal(fluidTarget.fluidCalls, 0);
});

test('非生物、死亡实体和干燥遮雨实体不附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: false });
    const nonLiving = makeEntity(level, { living: false, water: true });
    const dead = makeEntity(level, { alive: false, water: true });
    const dry = makeEntity(level);
    level.entities.push(nonLiving, dead, dry);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(nonLiving.applied.length, 0);
    assert.equal(dead.applied.length, 0);
    assert.equal(dry.applied.length, 0);
});

test('已有剩余超过 40 tick 跳过附着，剩余不足时重新附着', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const skip = makeEntity(level, {
        water: true,
        existing: { getDuration: () => 50 }
    });
    const refresh = makeEntity(level, {
        water: true,
        existing: { getDuration: () => 20 }
    });
    level.entities.push(skip, refresh);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(skip.applied.length, 0);
    assert.equal(refresh.applied.length, 1);
});

test('实体快照分 4 片，连续 4 tick 覆盖全部实体', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    const targets = [];
    for (let i = 0; i < 9; i++) {
        const target = makeEntity(level, { water: true });
        targets.push(target);
        level.entities.push(target);
    }
    h.state.levels.push(level);

    h.runTicks(5, 1);

    for (const target of targets) assert.equal(target.applied.length, 1);
});

test('刷新间隔为 2 秒，下一轮开始前新增实体不会被处理', () => {
    const h = createHarness();
    const level = makeLevel({ raining: false });
    h.state.levels.push(level);

    h.runTicks(5, 1);
    const target = makeEntity(level, { water: true });
    level.entities.push(target);
    h.runTicks(1, 20);
    assert.equal(target.applied.length, 0);

    h.runTicks(5, 41);
    assert.equal(target.applied.length, 1);
});

test('雨天玩家戴头盔时不附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, {
        player: true,
        helmet: { isEmpty: () => false }
    });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 0);
    assert.equal(level.rainAtCalls, 1);
});

test('雨天玩家头部装备栏为空时正常附着潮湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, { player: true });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 1);
    assert.equal(target.applied[0].effect, h.effect);
});

test('玩家在水中戴头盔仍附着潮湿，且不查雨天', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, {
        player: true,
        water: true,
        helmet: { isEmpty: () => false }
    });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 1);
    assert.equal(level.rainAtCalls, 0);
});

test('非玩家生物头部有装备仍会被雨水打湿', () => {
    const h = createHarness();
    const level = makeLevel({ raining: true, rainAt: true });
    const target = makeEntity(level, {
        helmet: { isEmpty: () => false }
    });
    level.entities.push(target);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(target.applied.length, 1);
});

test('global.isWet / global.removeWetness 读写潮湿效果', () => {
    const h = createHarness();
    const level = makeLevel();
    const wet = makeEntity(level, { wet: true });
    const dry = makeEntity(level);

    assert.equal(h.context.global.isWet(wet), true);
    assert.equal(h.context.global.isWet(dry), false);
    assert.equal(h.context.global.removeWetness(wet), true);
    assert.deepEqual(wet.removedEffects, [h.effect]);
});

test('冻结中的实体不会重新附着潮湿', () => {
    const h = createHarness();
    h.context.global.isFrozen = entity => entity.frozen === true;
    const level = makeLevel({ raining: false });
    const frozen = makeEntity(level, { water: true });
    const normal = makeEntity(level, { water: true });
    frozen.frozen = true;
    level.entities.push(frozen, normal);
    h.state.levels.push(level);

    h.runTicks(5, 1);

    assert.equal(frozen.applied.length, 0);
    assert.equal(normal.applied.length, 1);
});
