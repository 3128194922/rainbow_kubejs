// 魂火喷火器 × MoreFire：KubeJS 侧只保留方块注册与火焰属性配置，不再注册全局喷火器事件。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');

function loadMainScript() {
    const registrations = [];
    let legacyEventListeners = 0;
    const builder = {
        fireDamage(value) { this.fireDamageValue = value; return this; },
        canBurn(value) { this.canBurnValue = value; return this; },
        definitionColor(value) { this.definitionColorValue = value; return this; },
        defaultCutout() { this.cutout = true; return this; },
        lightLevel(value) { this.lightLevelValue = value; return this; },
        noItem() { this.noItemValue = true; return this; }
    };
    const ctx = vm.createContext({
        console,
        StartupEvents: {
            registry(type, callback) {
                callback({
                    create(id, blockType) {
                        const entry = { id, blockType, builder: Object.create(builder) };
                        registrations.push(entry);
                        return entry.builder;
                    }
                });
            }
        },
        ForgeEvents: {
            onEvent() { legacyEventListeners++; }
        }
    });
    const source = fs.readFileSync(path.join(__dirname, '..', 'startup_scripts/soul_flamethrower/main.js'), 'utf8');
    vm.runInContext(source, ctx);
    return { registrations, legacyEventListeners };
}

function loadMoreFireCompat() {
    const records = {};
    const handles = {};
    const ids = ['minecraft:fire', 'minecraft:soul_fire', 'rainbow:soul_flame', 'dungeonsdelight:living_fire',
        'endergetic:ender_fire', 'netherexp:ancient_fire', 'caverns_and_chasms:cupric_fire'];
    function fireHandle(id) {
        if (handles[id]) return handles[id];
        const record = {
            id, damageType: undefined, definitionColor: undefined, autoEntityColor: undefined,
            blockRain: undefined, blockWater: undefined, entityRain: undefined, entityWater: undefined,
            damage: undefined, fireTicks: undefined, vanillaAnimation: undefined, attributes: []
        };
        records[id] = record;
        const chain = {
            setDamageType(value) { record.damageType = value; return this; },
            setUseVanillaEntityFireAnimation(value) { record.vanillaAnimation = value; return this; },
            setDefinitionColor(value) { record.definitionColor = value; return this; },
            setAutoEntityFireColor(value) { record.autoEntityColor = value; return this; },
            setBlockRainExtinguish(value) { record.blockRain = value; return this; },
            setBlockWaterExtinguish(value) { record.blockWater = value; return this; },
            setEntityRainExtinguish(value) { record.entityRain = value; return this; },
            setEntityWaterExtinguish(value) { record.entityWater = value; return this; },
            setDamage(value) { record.damage = value; return this; },
            setFireTicks(value) { record.fireTicks = value; return this; },
            addAttributeModifier(value) { record.attributes.push(value); return this; }
        };
        handles[id] = chain;
        return chain;
    }
    let globalOffset = null;
    const MoreFire = {
        list() { return ids.slice(); },
        get(id) { return fireHandle(id); },
        exists(id) { return ids.indexOf(id) >= 0; },
        setGlobalFirstPersonFireOffset(x, y, z) { globalOffset = [x, y, z]; }
    };
    const ctx = vm.createContext({ console, MoreFire, global: {} });
    const source = fs.readFileSync(path.join(__dirname, '..', 'server_scripts/morefire_compat.js'), 'utf8');
    vm.runInContext(source, ctx);
    return { records, globalOffset };
}

test('main.js 注册 rainbow:soul_flame morefire 方块且不注册旧的喷火器全局事件', () => {
    const loaded = loadMainScript();
    assert.equal(loaded.legacyEventListeners, 0);
    assert.equal(loaded.registrations.length, 1);
    const registration = loaded.registrations[0];
    assert.equal(registration.id, 'rainbow:soul_flame');
    assert.equal(registration.blockType, 'morefire');
    assert.equal(registration.builder.fireDamageValue, 2.0);
    assert.equal(registration.builder.canBurnValue, false);
    assert.equal(registration.builder.definitionColorValue, 0x4CFFF2);
    assert.equal(registration.builder.cutout, true);
    assert.equal(registration.builder.lightLevelValue, 10 / 15);
    assert.equal(registration.builder.noItemValue, true);
});

test('旧版 handleSoulFlamethrower.js 已移除', () => {
    const legacyFile = path.join(__dirname, '..', 'startup_scripts/soul_flamethrower/handleSoulFlamethrower.js');
    assert.equal(fs.existsSync(legacyFile), false);
});

test('morefire_compat.js 执行后 rainbow:soul_flame 配置保持：水雨均不灭、伤害 2.0、160 tick、自动火焰颜色', () => {
    const loaded = loadMoreFireCompat();
    const soul = loaded.records['rainbow:soul_flame'];
    assert.ok(soul, 'rainbow:soul_flame was configured');
    assert.equal(soul.damageType, 'minecraft:in_fire');
    assert.equal(soul.autoEntityColor, true);
    assert.equal(soul.blockRain, false);
    assert.equal(soul.blockWater, false);
    assert.equal(soul.entityRain, false);
    assert.equal(soul.entityWater, false);
    assert.equal(soul.damage, 2.0);
    assert.equal(soul.fireTicks, 160);
});
