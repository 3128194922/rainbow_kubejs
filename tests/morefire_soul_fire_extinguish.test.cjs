// 灵魂火防水/防雨熄灭契约：加载实际 server_scripts/morefire_compat.js，
// 用最小 MoreFire 绑定替身捕获配置调用，断言灵魂火与自定义魂火的方块/实体火焰均不被水或雨熄灭。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SCRIPT = path.join(__dirname, '..', 'server_scripts', 'morefire_compat.js');

function makeFire(id) {
    const props = {
        id,
        damageType: undefined,
        firstPersonOffset: undefined,
        calls: []
    };
    const chain = name => function (value) {
        props.calls.push(name);
        props[name] = value;
        return proxy;
    };
    const proxy = {
        setDamageType: chain('damageType'),
        setUseVanillaEntityFireAnimation: chain('useVanillaEntityFireAnimation'),
        setDefinitionColor: chain('definitionColor'),
        setAutoEntityFireColor: chain('autoEntityFireColor'),
        setBlockRainExtinguish: chain('blockRainExtinguish'),
        setBlockWaterExtinguish: chain('blockWaterExtinguish'),
        setEntityRainExtinguish: chain('entityRainExtinguish'),
        setEntityWaterExtinguish: chain('entityWaterExtinguish'),
        setDamage: chain('damage'),
        setFireTicks: chain('fireTicks'),
        addAttributeModifier: chain('attributeModifier'),
        setFirstPersonFireOffset: chain('firstPersonFireOffset')
    };
    return { props, proxy };
}

function loadScript() {
    const fireIds = [
        'minecraft:fire',
        'minecraft:soul_fire',
        'rainbow:soul_flame',
        'dungeonsdelight:living_fire',
        'endergetic:ender_fire',
        'netherexp:ancient_fire'
    ];
    const entries = {};
    for (const id of fireIds) entries[id] = makeFire(id);
    const globalOffset = { x: 0, y: 0, z: 0 };

    const MoreFire = {
        list: () => fireIds.slice(),
        exists: id => Boolean(entries[id]),
        get: id => (entries[id] ? entries[id].proxy : null),
        setGlobalFirstPersonFireOffset: (x, y, z) => {
            globalOffset.x = x;
            globalOffset.y = y;
            globalOffset.z = z;
        }
    };
    const sandbox = {
        console: { log: () => {} },
        MoreFire
    };
    vm.runInContext(fs.readFileSync(SCRIPT, 'utf8'), vm.createContext(sandbox), { filename: SCRIPT });
    return { entries, globalOffset };
}

test('灵魂火方块与实体火焰都不被水或雨熄灭', () => {
    const { entries } = loadScript();
    const soulFire = entries['minecraft:soul_fire'].props;
    assert.equal(soulFire.blockWaterExtinguish, false, '方块灵魂火不应被水熄灭');
    assert.equal(soulFire.blockRainExtinguish, false, '方块灵魂火不应被雨熄灭');
    assert.equal(soulFire.entityWaterExtinguish, false, '实体灵魂火不应被水熄灭');
    assert.equal(soulFire.entityRainExtinguish, false, '实体灵魂火不应被雨熄灭');
    assert.equal(soulFire.damage, 2.0);
    assert.equal(soulFire.fireTicks, 160);
});

test('自定义魂火方块与实体火焰都不被水或雨熄灭', () => {
    const { entries } = loadScript();
    const soulFlame = entries['rainbow:soul_flame'].props;
    assert.equal(soulFlame.blockWaterExtinguish, false, '方块魂火不应被水熄灭');
    assert.equal(soulFlame.blockRainExtinguish, false, '方块魂火不应被雨熄灭');
    assert.equal(soulFlame.entityWaterExtinguish, false, '实体魂火不应被水熄灭');
    assert.equal(soulFlame.entityRainExtinguish, false, '实体魂火不应被雨熄灭');
    assert.equal(soulFlame.damage, 2.0);
    assert.equal(soulFlame.fireTicks, 160);
});

test('其他火焰配置不受影响', () => {
    const { entries } = loadScript();
    assert.equal(entries['dungeonsdelight:living_fire'].props.blockWaterExtinguish, false);
    assert.equal(entries['dungeonsdelight:living_fire'].props.entityWaterExtinguish, false);
    assert.equal(entries['endergetic:ender_fire'].props.blockRainExtinguish, false);
    assert.equal(entries['minecraft:fire'].props.blockWaterExtinguish, undefined);
});
