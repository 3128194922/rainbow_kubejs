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

function harness() {
    let tickHandler = null;
    const logs = [];
    const effect = { id: 'cataclysm:wetness' };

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
    return { tickHandler, effect, logs };
}

function fakeEntity(options = {}) {
    const applied = [];
    return {
        applied,
        isLiving: () => options.living !== false,
        isAlive: () => options.alive !== false,
        isInWater: () => options.water === true,
        isInLava: () => options.lava === true,
        isInFluidType: () => options.fluid === true,
        blockPosition: () => ({ x: 0, y: 64, z: 0 }),
        addEffect: instance => applied.push(instance)
    };
}

function tickAt({ tickCount = 20, raining = false, rainAt = () => false, entities = [] } = {}) {
    const { tickHandler, effect, logs } = harness();
    const level = {
        isRaining: () => raining,
        isRainingAt: rainAt,
        getAllEntities: () => entities
    };
    tickHandler({
        server: {
            getTickCount: () => tickCount,
            getAllLevels: () => [level]
        }
    });
    return { effect, logs };
}

test('雨天露天生物获得 3 秒潮湿', () => {
    const target = fakeEntity();
    const { effect } = tickAt({ raining: true, rainAt: () => true, entities: [target] });

    assert.equal(target.applied.length, 1);
    assert.equal(target.applied[0].effect, effect);
    assert.equal(target.applied[0].duration, 60);
    assert.equal(target.applied[0].amplifier, 0);
});

test('雨天但头顶有遮挡时不附着潮湿', () => {
    const target = fakeEntity();
    tickAt({ raining: true, rainAt: () => false, entities: [target] });

    assert.equal(target.applied.length, 0);
});

test('水中生物在不下雨时获得潮湿', () => {
    const target = fakeEntity({ water: true });
    tickAt({ entities: [target] });

    assert.equal(target.applied.length, 1);
});

test('岩浆和 Forge 自定义流体都算液体', () => {
    const lavaTarget = fakeEntity({ lava: true });
    const fluidTarget = fakeEntity({ fluid: true });
    tickAt({ entities: [lavaTarget, fluidTarget] });

    assert.equal(lavaTarget.applied.length, 1);
    assert.equal(fluidTarget.applied.length, 1);
});

test('非生物、死亡实体和干燥遮雨实体不附着潮湿', () => {
    const nonLiving = fakeEntity({ living: false, water: true });
    const dead = fakeEntity({ alive: false, water: true });
    const dry = fakeEntity();
    tickAt({ entities: [nonLiving, dead, dry] });

    assert.equal(nonLiving.applied.length, 0);
    assert.equal(dead.applied.length, 0);
    assert.equal(dry.applied.length, 0);
});

test('未到 20 tick 间隔不扫描', () => {
    const target = fakeEntity({ water: true });
    tickAt({ tickCount: 19, entities: [target] });

    assert.equal(target.applied.length, 0);
});
