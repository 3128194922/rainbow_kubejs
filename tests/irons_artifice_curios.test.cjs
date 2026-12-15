// 验证 Iron's Artifice 枪械 Curios 注册为纯被动属性饰品，且不引用贴图。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'startup_scripts/irons_artifice_curios/main.js');
const tooltipPath = path.join(root, 'client_scripts/tooltips.js');

function harness() {
    const items = new Map();
    let ownsCurio = false;

    class Capability {
        constructor() {
            this.attributes = [];
            this.equipCheck = null;
        }

        canUnequip(callback) {
            this.unequipCheck = callback;
            return this;
        }

        canEquip(callback) {
            this.equipCheck = callback;
            return this;
        }

        addAttribute(attributeId, name, amount, operation) {
            this.attributes.push([attributeId, name, amount, operation]);
            return this;
        }

        curioTick() {
            throw new Error('纯被动饰品不应调用 curioTick');
        }
    }

    class ItemBuilder {
        constructor(id) {
            this.id = id;
            this.tags = [];
            this.textureCalled = false;
        }

        displayName(name) {
            this.name = name;
            return this;
        }

        rarity(rarity) {
            this.itemRarity = rarity;
            return this;
        }

        maxStackSize(size) {
            this.stackSize = size;
            return this;
        }

        tag(tag) {
            this.tags.push(tag);
            return this;
        }

        texture() {
            this.textureCalled = true;
            return this;
        }

        attachCuriosCapability(capability) {
            this.capability = capability;
            return this;
        }
    }

    const context = vm.createContext({
        console,
        StartupEvents: {
            registry(type, callback) {
                assert.equal(type, 'item');
                callback({
                    create(id) {
                        const builder = new ItemBuilder(id);
                        items.set(id, builder);
                        return builder;
                    }
                });
            }
        },
        CuriosJSCapabilityBuilder: {
            create: () => new Capability()
        },
        canUnequipNotOnCooldown: () => true,
        hasCurios: () => ownsCurio
    });

    vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
    return {
        items,
        setOwnsCurio(value) {
            ownsCurio = value;
        }
    };
}

const EXPECTED = {
    'rainbow:steady_stock': [
        'curios:back',
        [
            ['irons_artifice:camera_recoil_multiplier', 'steady_stock_recoil', -0.2, 'multiply_total'],
            ['irons_artifice:in_air_penalty', 'steady_stock_air', -0.2, 'multiply_total'],
            ['irons_artifice:reload_speed_multiplier', 'steady_stock_reload', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:quick_reload_belt': [
        'curios:belt',
        [
            ['irons_artifice:reload_speed_multiplier', 'quick_reload_belt_speed', 0.25, 'multiply_total']
        ]
    ],
    'rainbow:ballistic_calibration_scope': [
        'curios:head',
        [
            ['irons_artifice:bullet_speed', 'calibration_scope_speed', 0.1, 'multiply_total'],
            ['irons_artifice:gravity', 'calibration_scope_gravity', -0.2, 'multiply_total'],
            ['irons_artifice:bullet_drag', 'calibration_scope_drag', 0.01, 'multiply_total'],
            ['irons_artifice:reload_speed_multiplier', 'calibration_scope_reload', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:ammo_recovery_box': [
        'curios:back',
        [
            ['irons_artifice:ammo_consume_chance', 'ammo_recovery_box_save', -0.25, 'multiply_total'],
            ['irons_artifice:reload_speed_multiplier', 'ammo_recovery_box_reload', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:heavy_bullet': [
        'curios:charm',
        [
            ['irons_artifice:damage', 'heavy_bullet_damage', 0.15, 'multiply_total'],
            ['irons_artifice:knockback', 'heavy_bullet_knockback', 1, 'addition'],
            ['irons_artifice:fire_rate', 'heavy_bullet_fire_rate', -0.1, 'multiply_total'],
            ['irons_artifice:bullet_speed', 'heavy_bullet_speed', -0.05, 'multiply_total']
        ]
    ],
    'rainbow:spread_ring': [
        'curios:charm',
        [
            ['irons_artifice:projectile_count', 'spread_ring_pellets', 1, 'addition'],
            ['irons_artifice:fire_rate', 'spread_ring_fire_rate', -0.15, 'multiply_total']
        ]
    ],
    'rainbow:armor_piercing_spike': [
        'curios:charm',
        [
            ['irons_artifice:piercing', 'armor_piercing_spike_piercing', 1, 'addition'],
            ['irons_artifice:damage', 'armor_piercing_spike_damage', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:ricochet_charm': [
        'curios:charm',
        [
            ['irons_artifice:ricochet', 'ricochet_charm_bounces', 1, 'addition'],
            ['irons_artifice:damage', 'ricochet_charm_damage', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:hunter_charm': [
        'curios:charm',
        [
            ['irons_artifice:seeking', 'hunter_charm_seeking', 0.2, 'addition'],
            ['irons_artifice:damage', 'hunter_charm_damage', -0.15, 'multiply_total']
        ]
    ],
    'rainbow:mag_rail_coil': [
        'curios:charm',
        [
            ['irons_artifice:bullet_speed', 'mag_rail_coil_speed', 0.2, 'multiply_total'],
            ['irons_artifice:gravity', 'mag_rail_coil_gravity', -0.2, 'multiply_total'],
            ['irons_artifice:fire_rate', 'mag_rail_coil_fire_rate', -0.15, 'multiply_total']
        ]
    ],
    'rainbow:full_auto_trigger': [
        'curios:charm',
        [
            ['irons_artifice:force_auto_fire', 'full_auto_trigger_mode', 1, 'addition'],
            ['irons_artifice:fire_rate', 'full_auto_trigger_fire_rate', -0.1, 'multiply_total']
        ]
    ],
    'rainbow:breach_core': [
        'curios:charm',
        [
            ['irons_artifice:breaks_blocks', 'breach_core_blocks', 1, 'addition'],
            ['irons_artifice:block_damage_multiplier', 'breach_core_block_damage', 0.5, 'multiply_total']
        ]
    ]
};

test('注册 12 件只含属性修饰器的枪械 Curios', () => {
    const { items } = harness();
    assert.equal(items.size, Object.keys(EXPECTED).length);

    for (const [itemId, expected] of Object.entries(EXPECTED)) {
        const item = items.get(itemId);
        assert.ok(item, `缺少物品 ${itemId}`);
        assert.equal(item.stackSize, 1);
        assert.deepEqual(item.tags, [expected[0]]);
        assert.equal(item.textureCalled, false);
        assert.deepEqual(item.capability.attributes, expected[1]);
    }
});

test('禁止同一饰品重复佩戴', () => {
    const { items, setOwnsCurio } = harness();
    const capability = items.get('rainbow:steady_stock').capability;
    const slotContext = { entity: () => ({}) };

    setOwnsCurio(false);
    assert.equal(capability.equipCheck(slotContext, {}), true);

    setOwnsCurio(true);
    assert.equal(capability.equipCheck(slotContext, {}), false);
});

test('所有枪械 Curios 都在 tooltips.js 中声明提示', () => {
    const tooltipSource = fs.readFileSync(tooltipPath, 'utf8');
    const start = tooltipSource.indexOf('const IRONS_ARTIFICE_CURIO_TOOLTIPS');
    assert.notEqual(start, -1);
    const section = tooltipSource.slice(start);

    for (const itemId of Object.keys(EXPECTED)) {
        assert.ok(section.includes(`'${itemId}'`), `缺少 tooltip: ${itemId}`);
    }
});
