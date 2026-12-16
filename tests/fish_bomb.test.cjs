// 炸鱼机制离线测试：验证触发源、水域/海洋条件、鱼池过滤、无放回五连抽和掉落生成。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SERVER_SCRIPT = path.join(ROOT, 'server_scripts/fish_bomb/main.js');
const STARTUP_SCRIPT = path.join(ROOT, 'startup_scripts/fish_bomb/main.js');

function setLike(values) {
    let index = 0;
    return {
        iterator: () => ({
            hasNext: () => index < values.length,
            next: () => values[index++]
        })
    };
}

function harness(options = {}) {
    const drops = [];
    const logs = [];
    const fishIds = options.fishIds || [
        'minecraft:cod',
        'minecraft:cod',
        'minecraft:salmon',
        'tide:carp',
        'tide:rainbow_trout',
        'tide:walleye',
        'tide:swordfish',
        'tide:voidseeker',
        'stardew_fishing:golden_snook',
        'stardew_fishing:blazing_oarfish',
        'alexsmobs:blobfish',
        'cataclysm:lionfish',
        'spawn:angler_fish',
        'alexsmobs:cooked_catfish',
        'spawn:tuna_chunk',
        'spawn:cooked_herring'
    ];
    let nextRandom = 0;
    const randomValues = options.randomValues || [0.1, 0.2, 0.3, 0.4, 0.5];
    const tideRarities = options.tideRarities || {
        'tide:carp': 'common',
        'tide:rainbow_trout': 'uncommon',
        'tide:walleye': 'uncommon',
        'tide:swordfish': 'rare',
        'tide:voidseeker': 'legendary'
    };
    const ingredients = {
        itemIds: setLike(fishIds)
    };
    class ItemEntity {
        constructor(level, x, y, z, stack) {
            this.level = level;
            this.x = x;
            this.y = y;
            this.z = z;
            this.stack = stack;
        }
    }
    const context = vm.createContext({
        console,
        global: {},
        Math: {
            floor: Math.floor,
            random: () => {
                const value = randomValues[nextRandom % randomValues.length];
                nextRandom++;
                return value;
            }
        },
        isFinite,
        BlockPos: class {
            constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
        },
        TagKey: { create: (registry, id) => ({ registry, id: id.toString() }) },
        Registries: { ITEM: 'item', BIOME: 'biome' },
        ResourceLocation: class {
            constructor(namespace, value) { this.namespace = namespace; this.value = value; }
            toString() { return this.namespace + ':' + this.value; }
        },
        Ingredient: {
            of: () => ({ getItemIds: () => setLike(ingredients.itemIds ? fishIds : []) })
        },
        Item: {
            of: (id, count) => ({
                id,
                count,
                isEmpty: () => !fishIds.includes(id)
            })
        },
        TideFishDataClass: options.tideAvailable === false ? null : {
            getOrThrow: stack => {
                const rarity = tideRarities[stack.id];
                return {
                    profile: () => ({
                        rarity: () => {
                            if (!rarity) throw new Error('missing fish data');
                            return { getKey: () => rarity };
                        }
                    })
                };
            }
        },
        ItemEntity,
        console: { log: message => logs.push(String(message)) }
    });
    vm.runInContext(fs.readFileSync(SERVER_SCRIPT, 'utf8'), context, { filename: 'server_scripts/fish_bomb/main.js' });
    return { context, drops, logs };
}

function level({ ocean = true, addFreshEntity } = {}) {
    const added = [];
    return {
        added,
        isClientSide: () => false,
        getBiome: () => ({ marker: 'holder' }),
        registryAccess: () => ({
            registryOrThrow: () => ({
                getTag: tag => ({
                    isPresent: () => true,
                    get: () => ({
                        contains: holder => ocean && holder.marker === 'holder' && tag.id === 'minecraft:is_ocean'
                    })
                })
            })
        }),
        addFreshEntity: addFreshEntity || (entity => {
            added.push(entity);
            return true;
        })
    };
}

function explosionEvent({
    sourceId = 'minecraft:tnt',
    inWater = true,
    ocean = true,
    noSource = false,
    x = 12.5,
    y = 40,
    z = -8.5
} = {}) {
    const world = level({ ocean });
    const source = noSource ? null : {
        getType: () => sourceId,
        isInWater: () => inWater,
        getX: () => x,
        getY: () => y,
        getZ: () => z
    };
    return {
        world,
        event: {
            getLevel: () => world,
            getExplosion: () => ({
                getDirectSourceEntity: () => source
            })
        }
    };
}

test('鱼池只保留普通鱼，过滤熟鱼、鱼块、Tide 非 common 与 Stardew 传说鱼', () => {
    const h = harness();
    const pool = h.context.fishBombCollectFishIds();
    assert.deepEqual([...pool], [
        'minecraft:cod',
        'minecraft:salmon',
        'tide:carp',
        'alexsmobs:blobfish',
        'cataclysm:lionfish',
        'spawn:angler_fish'
    ]);
});

test('Tide 稀有度数据不可用时排除全部 Tide 鱼，其余普通鱼保留', () => {
    const h = harness({ tideAvailable: false });
    const pool = h.context.fishBombCollectFishIds();
    assert.deepEqual([...pool], [
        'minecraft:cod',
        'minecraft:salmon',
        'alexsmobs:blobfish',
        'cataclysm:lionfish',
        'spawn:angler_fish'
    ]);
});

test('五连抽无放回且不重复', () => {
    const h = harness();
    const picked = h.context.fishBombPickFish(
        ['minecraft:cod', 'minecraft:salmon', 'tide:carp', 'alexsmobs:blobfish', 'cataclysm:lionfish', 'spawn:angler_fish'],
        5,
        () => 0.9999999999999999
    );
    assert.equal(picked.length, 5);
    assert.equal(new Set(picked).size, 5);
    assert.ok(picked.every(id => id !== 'minecraft:cod'));
});

test('原版 TNT 在海洋水下爆炸生成 5 种不同生鱼掉落物', () => {
    const h = harness();
    const { event, world } = explosionEvent();
    assert.equal(h.context.fishBombOnExplosion(event), true);
    assert.equal(world.added.length, 5);
    assert.equal(new Set(world.added.map(drop => drop.stack.id)).size, 5);
    for (const drop of world.added) {
        assert.equal(drop.stack.count, 1);
        assert.ok(!drop.stack.id.includes('cooked'));
        assert.ok(!drop.stack.id.includes('_chunk'));
        assert.ok(!drop.stack.id.startsWith('stardew_fishing:'));
        if (drop.stack.id.startsWith('tide:')) {
            assert.equal(drop.stack.id, 'tide:carp');
        }
        assert.equal(drop.x, 12.5);
        assert.equal(drop.y, 40.25);
        assert.equal(drop.z, -8.5);
    }
});

test('Oreganized 破片炸弹在海洋水下爆炸不触发', () => {
    const h = harness();
    const { event, world } = explosionEvent({ sourceId: 'oreganized:shrapnel_bomb' });
    assert.equal(h.context.fishBombOnExplosion(event), false);
    assert.equal(world.added.length, 0);
});

test('不在水里、非海洋群系和非目标炸弹都不触发', () => {
    for (const options of [
        { inWater: false },
        { ocean: false },
        { sourceId: 'minecraft:creeper' },
        { sourceId: 'oreganized:shrapnel_bomb' },
        { sourceId: 'oreganized:shrapnel_bomb_minecart' },
        { noSource: true }
    ]) {
        const h = harness();
        const { event, world } = explosionEvent(options);
        assert.equal(h.context.fishBombOnExplosion(event), false);
        assert.equal(world.added.length, 0);
    }
});

test('startup 桥接监听 Forge Detonate 并转发到服务端处理器', () => {
    let registered = null;
    const handlerCalls = [];
    const context = vm.createContext({
        console,
        global: { fishBombOnExplosion: event => handlerCalls.push(event) },
        ForgeEvents: {
            onEvent: (name, callback) => {
                registered = { name, callback };
            }
        }
    });
    vm.runInContext(fs.readFileSync(STARTUP_SCRIPT, 'utf8'), context, { filename: 'startup_scripts/fish_bomb/main.js' });
    assert.equal(registered.name, 'net.minecraftforge.event.level.ExplosionEvent$Detonate');
    const sample = { marker: 'event' };
    registered.callback(sample);
    assert.deepEqual(handlerCalls, [sample]);
});
