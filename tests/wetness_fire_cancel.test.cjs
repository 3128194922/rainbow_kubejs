// 潮湿 ↔ 实体着火互相抵消：加载实际 weather_wetness 服务端脚本，
// 只替换注册表、事件总线、性能埋点与实体/效果边界；覆盖减法抵消、参数保留、清理与惰性到期。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SERVER_SCRIPT = path.join(__dirname, '..', 'server_scripts', 'weather_wetness', 'main.js');

class FakeMobEffectInstance {
    constructor(effect, duration, amplifier, ambient, visible, showIcon) {
        this.effect = effect;
        this.duration = duration;
        this.amplifier = amplifier;
        this.ambient = ambient;
        this.visible = visible;
        this.showIconValue = showIcon;
    }

    getDuration() { return this.duration; }
    getAmplifier() { return this.amplifier; }
    isAmbient() { return this.ambient === true; }
    isVisible() { return this.visible === true; }
    showIcon() { return this.showIconValue === true; }
}

class ResourceLocation {
    constructor(namespace, pathName) {
        this.namespace = namespace;
        this.path = pathName;
    }
}

function createHarness() {
    const tickHandlers = [];
    const unloadedHandlers = [];
    const logs = [];
    const perfNames = [];
    const levels = [];
    let currentTick = 0;
    const effect = { id: 'cataclysm:wetness' };

    const globalObject = {
        perfTime: (name, fn) => {
            perfNames.push(name);
            return fn();
        }
    };

    const sandbox = {
        console: { log: value => logs.push(String(value)) },
        global: globalObject,
        ServerEvents: {
            tick: handler => tickHandlers.push(handler),
            unloaded: handler => unloadedHandlers.push(handler)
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

    const context = vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(SERVER_SCRIPT, 'utf8'), context, { filename: SERVER_SCRIPT });
    assert.equal(tickHandlers.length, 1, '未注册 ServerEvents.tick');

    const server = {
        getTickCount: () => currentTick,
        getAllLevels: () => levels
    };

    function runTick(tick) {
        currentTick = tick;
        for (const handler of tickHandlers) handler({ server });
    }

    return {
        global: globalObject,
        effect,
        logs,
        perfNames,
        levels,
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
    return {
        dimension: options.dimension || 'minecraft:overworld',
        clientSide: false,
        entities: options.entities || [],
        isClientSide() { return false; },
        isRaining() { return options.raining === true; },
        isRainingAt() { return options.rainAt === true; },
        getAllEntities() { return this.entities; }
    };
}

let nextId = 500;

function makeEntity(level, options = {}) {
    const id = options.id === undefined ? ++nextId : options.id;
    let fireTicks = options.fireTicks === undefined ? 0 : options.fireTicks;
    let inWater = options.water === true;
    let currentEffect = options.effect || null;
    const stats = {
        getRemainingFireTicks: 0,
        setFireTicks: [],
        getEffect: 0,
        addEffect: [],
        removeEffect: []
    };

    const entity = {
        level,
        stats,
        get id() { return id; },
        get currentEffect() { return currentEffect; },
        get fireTicks() { return fireTicks; },
        isLiving: () => true,
        isAlive: () => true,
        isRemoved: () => false,
        isInWater: () => inWater,
        setIdInWater: value => { inWater = value === true; },
        setFireTicks: value => { fireTicks = value; },
        setCurrentEffect: value => { currentEffect = value; },
        getRemainingFireTicks: () => {
            stats.getRemainingFireTicks++;
            return fireTicks;
        },
        setRemainingFireTicks: value => {
            stats.setFireTicks.push(value);
            fireTicks = value;
        },
        isOnFire: () => fireTicks > 0,
        getEffect: effect => {
            stats.getEffect++;
            if (currentEffect != null && currentEffect.effect === effect) return currentEffect;
            return null;
        },
        hasEffect: effect => currentEffect != null && currentEffect.effect === effect,
        addEffect: instance => {
            stats.addEffect.push(instance);
            currentEffect = instance;
            return true;
        },
        removeEffect: effect => {
            stats.removeEffect.push(effect);
            if (currentEffect != null && currentEffect.effect === effect) {
                currentEffect = null;
                return true;
            }
            return false;
        },
        getId: () => id
    };
    return entity;
}

// 先初始化一次时间轮，再通过入水事件附着 60 tick 潮湿，随后离水避免水中轮续期干扰计时。
function initHarnessWithWetEntity(options = {}) {
    const h = createHarness();
    h.runTick(0);
    const level = makeLevel();
    h.levels.push(level);
    const entity = makeEntity(level, { id: options.id === undefined ? 7 : options.id });
    entity.setIdInWater(true);
    h.global.wetnessOnEnterWater(entity);
    entity.setIdInWater(false);
    entity.stats.addEffect.length = 0;
    entity.stats.removeEffect.length = 0;
    entity.stats.setFireTicks.length = 0;
    entity.stats.getRemainingFireTicks = 0;
    entity.stats.getEffect = 0;
    return { h, level, entity };
}

test('潮湿时长大于着火：抵扣着火全部时长，潮湿缩短并保留原效果参数', () => {
    const { h, entity } = initHarnessWithWetEntity();
    assert.equal(entity.currentEffect.duration, 60);

    entity.setCurrentEffect(new FakeMobEffectInstance(h.effect, 60, 2, true, true, false));
    let extinguishCalls = 0;
    h.global.extinguishEntityFire = target => {
        extinguishCalls++;
        target.setRemainingFireTicks(0);
        return true;
    };
    entity.setFireTicks(20);

    h.runTick(1);

    assert.equal(entity.fireTicks, 0);
    assert.equal(extinguishCalls, 1, '着火归零应走统一熄火入口清理 MoreFire 火焰');
    assert.equal(entity.stats.setFireTicks.includes(20), false);
    assert.ok(entity.currentEffect != null, '潮湿仍有剩余，不应被移除');
    assert.equal(entity.currentEffect.duration, 40);
    assert.equal(entity.currentEffect.amplifier, 2);
    assert.equal(entity.currentEffect.ambient, true);
    assert.equal(entity.currentEffect.visible, true);
    assert.equal(entity.currentEffect.showIcon(), false);
    assert.equal(entity.stats.removeEffect.length, 1);
    assert.equal(entity.stats.addEffect.length, 1);
});

test('着火时长大于潮湿：抵扣潮湿全部时长，着火保留差值', () => {
    const { h, entity } = initHarnessWithWetEntity();
    let extinguishCalls = 0;
    h.global.extinguishEntityFire = target => {
        extinguishCalls++;
        target.setRemainingFireTicks(0);
        return true;
    };
    entity.setFireTicks(160);

    h.runTick(1);

    assert.equal(entity.fireTicks, 100);
    assert.equal(extinguishCalls, 0);
    assert.deepEqual(entity.stats.setFireTicks, [100]);
    assert.equal(entity.currentEffect, null, '潮湿已耗尽应移除效果');
    assert.deepEqual(entity.stats.removeEffect, [h.effect]);
    assert.equal(entity.stats.addEffect.length, 0);

    // 潮湿已耗尽，后续 tick 不再继续抵扣着火。
    const getEffectBefore = entity.stats.getEffect;
    h.runTick(2);
    assert.equal(entity.fireTicks, 100);
    assert.equal(entity.stats.getEffect, getEffectBefore);
});

test('潮湿与着火剩余时长相等：两侧同时归零', () => {
    const { h, entity } = initHarnessWithWetEntity();
    let extinguishCalls = 0;
    h.global.extinguishEntityFire = target => {
        extinguishCalls++;
        target.setRemainingFireTicks(0);
        return true;
    };
    entity.setFireTicks(60);

    h.runTick(1);

    assert.equal(entity.fireTicks, 0);
    assert.equal(extinguishCalls, 1);
    assert.equal(entity.currentEffect, null);
    assert.deepEqual(entity.stats.removeEffect, [h.effect]);
});

test('未提供统一熄火入口时回退为直接清零原版剩余火 tick', () => {
    const { h, entity } = initHarnessWithWetEntity();
    entity.setFireTicks(20);

    h.runTick(1);

    assert.equal(entity.fireTicks, 0);
    assert.equal(entity.stats.setFireTicks[entity.stats.setFireTicks.length - 1], 0);
    assert.equal(entity.currentEffect.duration, 40);
});

test('潮湿被抵消耗尽后再次附着潮湿，可再次抵扣剩余着火', () => {
    const { h, entity } = initHarnessWithWetEntity();
    h.global.extinguishEntityFire = target => {
        target.setRemainingFireTicks(0);
        return true;
    };
    entity.setFireTicks(160);
    h.runTick(1);
    assert.equal(entity.fireTicks, 100);
    assert.equal(entity.currentEffect, null);

    entity.setIdInWater(true);
    h.global.wetnessOnEnterWater(entity);
    entity.setIdInWater(false);
    assert.equal(entity.currentEffect.duration, 60);

    entity.stats.setFireTicks.length = 0;
    h.runTick(2);
    assert.equal(entity.fireTicks, 40);
    assert.equal(entity.currentEffect, null);
    assert.deepEqual(entity.stats.setFireTicks, [40]);
});

test('带潮湿但未着火时不改动效果，也不查效果详情；监视记录到期后停止开销', () => {
    const { h, entity } = initHarnessWithWetEntity();
    const addCount = entity.stats.addEffect.length;

    h.runTick(1);
    assert.equal(entity.stats.getRemainingFireTicks, 1);
    assert.equal(entity.stats.getEffect, 0, '未着火不应查询效果实例');
    assert.equal(entity.stats.addEffect.length, addCount);
    assert.equal(entity.currentEffect.duration, 60);
    assert.ok(h.perfNames.includes('weather-wetness-fireCancel'));

    // 附着发生在 tick 0，记录到期 tick 为 60；到 tick 60 直接惰性清理，不再逐 tick 检查。
    h.runTick(60);
    assert.equal(entity.stats.getRemainingFireTicks, 1);
    h.runTick(61);
    assert.equal(entity.stats.getRemainingFireTicks, 1);
    h.perfNames.length = 0;
    h.runTick(62);
    assert.equal(h.perfNames.includes('weather-wetness-fireCancel'), false);
});

test('实体死亡/离开世界清理监视，不再参与抵消且无潮湿时无额外埋点', () => {
    const { h, entity } = initHarnessWithWetEntity();
    h.global.wetnessOnEntityDeath(entity);
    entity.setFireTicks(160);
    h.runTick(1);
    assert.equal(entity.fireTicks, 160);
    assert.equal(entity.currentEffect.duration, 60);

    const calm = createHarness();
    calm.runTick(0);
    calm.perfNames.length = 0;
    calm.runTick(1);
    assert.equal(calm.perfNames.length, 0);
});

test('global.removeWetness 清理监视记录', () => {
    const { h, entity } = initHarnessWithWetEntity();
    h.runTick(1);
    assert.ok(h.perfNames.includes('weather-wetness-fireCancel'));

    assert.equal(h.global.removeWetness(entity), true);
    entity.setFireTicks(160);
    h.perfNames.length = 0;
    h.runTick(2);
    assert.equal(entity.fireTicks, 160);
    assert.equal(h.perfNames.includes('weather-wetness-fireCancel'), false);
});
