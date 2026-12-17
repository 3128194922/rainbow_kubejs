// 验证 10 件切槽主题 Curios：注册、事件触发、冷却/堆叠、效果与开火/近战验证。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const serverScriptPath = path.join(root, 'server_scripts/slot_swap_curios/main.js');
const startupScriptPath = path.join(root, 'startup_scripts/slot_swap_curios/main.js');
const tooltipPath = path.join(root, 'client_scripts/tooltips.js');

class FakeStack {
    constructor(item, count = 1, extra = {}) {
        this.item = item;
        this.count = count;
        this.magazine = extra.magazine || null;
        this.reloading = extra.reloading === true;
    }

    isEmpty() {
        return this.item == null || this.count <= 0;
    }

    getCount() {
        return this.count;
    }

    setCount(count) {
        this.count = count;
    }

    shrink(count) {
        this.count = Math.max(0, this.count - count);
    }

    copy() {
        return new FakeStack(this.item, this.count, { magazine: this.magazine, reloading: this.reloading });
    }

    getItem() {
        return this.item;
    }

    getId() {
        return this.item == null ? 'minecraft:air' : this.item.id;
    }
}

class FakeInventory {
    constructor(size = 41) {
        this.selected = 0;
        this.slots = [];
        for (let index = 0; index < size; index++) this.slots.push(new FakeStack(null, 0));
    }

    getContainerSize() {
        return this.slots.length;
    }

    getItem(slot) {
        return this.slots[slot] || new FakeStack(null, 0);
    }

    setItem(slot, stack) {
        this.slots[slot] = stack;
    }
}

class FakeTag {
    constructor() {
        this.data = {};
    }

    getInt(key) {
        return this.data[key] || 0;
    }

    putInt(key, value) {
        this.data[key] = value;
    }

    getLong(key) {
        return this.data[key] || 0;
    }

    putLong(key, value) {
        this.data[key] = value;
    }

    getString(key) {
        return this.data[key] || '';
    }

    putString(key, value) {
        this.data[key] = value;
    }
}

class FakePlayer {
    constructor(now = 1000) {
        this.inventory = new FakeInventory(41);
        this.persistentData = new FakeTag();
        this.curioStacks = [];
        this.effects = [];
        this.creative = false;
        this.level = {
            now,
            isClientSide: () => false,
            getTime: () => this.level.now
        };
        this.potionEffects = {
            add: (id, duration, amplifier) => {
                this.effects.push({ id, duration, amplifier });
            }
        };
    }

    getInventory() {
        return this.inventory;
    }

    getMainHandItem() {
        return this.inventory.getItem(this.inventory.selected);
    }

    isPlayer() {
        return true;
    }

    getId() {
        return 1;
    }

    isCreative() {
        return this.creative;
    }
}

class FakeMagazine {
    constructor(count = 0) {
        this.amount = count;
    }

    count() {
        return this.amount;
    }

    with(count) {
        return new FakeMagazine(count);
    }
}

class FakeGunItem {
    constructor(capacity = 6, id = 'irons_artifice:flintlock') {
        this.id = id;
        this.capacity = capacity;
        this.maxStackSize = 1;
        this.foodProperties = null;
    }

    magazineCapacity() {
        return this.capacity;
    }

    static isReloading(stack) {
        return stack.reloading === true;
    }

    static getMagazine(stack) {
        return stack.magazine || new FakeMagazine(0);
    }

    static setMagazine(stack, magazine) {
        stack.magazine = magazine;
    }
}

class FakePickaxeItem {
    constructor() {
        this.id = 'minecraft:diamond_pickaxe';
        this.foodProperties = null;
    }
}

class FakeAxeItem {
    constructor() {
        this.id = 'minecraft:iron_axe';
        this.foodProperties = null;
    }
}

class FakeShovelItem {
    constructor() {
        this.id = 'minecraft:iron_shovel';
        this.foodProperties = null;
    }
}

class FakeHoeItem {
    constructor() {
        this.id = 'minecraft:iron_hoe';
        this.foodProperties = null;
    }
}

const FakeGunplayManager = {
    countBullets(player) {
        let inventory = player.getInventory();
        let total = 0;
        for (let slot = 0; slot < inventory.getContainerSize(); slot++) {
            let stack = inventory.getItem(slot);
            if (stack != null && !stack.isEmpty() && stack.getItem().ammo === true) total += stack.getCount();
        }
        return total;
    },
    attemptFinishReload(player, gunStack, maxRounds) {
        let capacity = gunStack.getItem().magazineCapacity();
        let magazine = FakeGunItem.getMagazine(gunStack);
        let missing = capacity - magazine.count();
        let requested = maxRounds > 0 ? Math.min(maxRounds, missing) : missing;
        let inventory = player.getInventory();
        let loaded = 0;
        for (let slot = 0; slot < inventory.getContainerSize() && loaded < requested; slot++) {
            let stack = inventory.getItem(slot);
            if (stack == null || stack.isEmpty() || stack.getItem().ammo !== true) continue;
            let take = Math.min(requested - loaded, stack.getCount());
            stack.shrink(take);
            loaded += take;
        }
        if (loaded > 0) FakeGunItem.setMagazine(gunStack, magazine.with(magazine.count() + loaded));
        return loaded > 0 ? 'FINISHED_RELOAD' : 'NO_AMMO';
    }
};

function meleeItem(id = 'minecraft:iron_sword') {
    return { id, melee: true, maxStackSize: 1, foodProperties: null };
}

function createMeleeStack(id = 'minecraft:iron_sword') {
    return new FakeStack(meleeItem(id), 1);
}

function createGunStack(capacity = 6, magCount = 0, id = 'irons_artifice:flintlock') {
    return new FakeStack(new FakeGunItem(capacity, id), 1, { magazine: new FakeMagazine(magCount) });
}

function createAmmoStack(count = 10) {
    return new FakeStack({ id: 'irons_artifice:bullet', ammo: true, maxStackSize: 64, foodProperties: null }, count);
}

function createEmptyStack() {
    return new FakeStack(null, 0);
}

function wearCurio(player, id) {
    let stack = new FakeStack({ id, foodProperties: null, maxStackSize: 1 }, 1);
    player.curioStacks.push(stack);
    return stack;
}

function makeSelectedSlotEvent(player, previousSlot, currentSlot, previousStack, currentStack) {
    return {
        getPlayer: () => player,
        getPreviousSlot: () => previousSlot,
        getCurrentSlot: () => currentSlot,
        getPreviousItemStack: () => previousStack,
        getCurrentItemStack: () => currentStack
    };
}

function makeHurtEvent(attacker, amount) {
    return {
        amount,
        getSource: () => ({
            getEntity: () => attacker,
            getDirectEntity: () => attacker
        }),
        getAmount() {
            return this.amount;
        },
        setAmount(value) {
            this.amount = value;
        }
    };
}

function makeGunShotEvent(shooter, firedStack) {
    return {
        getEntity: () => shooter,
        getShotProfile: () => ({
            itemStack: () => firedStack
        })
    };
}

function loadServer() {
    const handlers = {};
    const context = {
        console: { log() {} },
        global: handlers,
        GunItem: FakeGunItem,
        GunplayManager: FakeGunplayManager,
        PickaxeItem: FakePickaxeItem,
        AxeItem: FakeAxeItem,
        ShovelItem: FakeShovelItem,
        HoeItem: FakeHoeItem,
        isWeaponItem(item) {
            return item != null && item.melee === true;
        },
        getCuriosItem(player, id) {
            for (let stack of player.curioStacks) {
                if (stack != null && !stack.isEmpty() && stack.getId() === id) return stack;
            }
            return null;
        },
        listCuriosStack(player) {
            return player.curioStacks;
        }
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(serverScriptPath, 'utf8'), context, { filename: serverScriptPath });
    return { context, handlers };
}

function lastEffect(player) {
    return player.effects[player.effects.length - 1];
}

test('换锋双刃坠：近战武器间切换后下一次近战命中 +30%', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:blade_swap_pendant');
    let sword = createMeleeStack('minecraft:iron_sword');
    let axe = createMeleeStack('minecraft:iron_axe');
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, sword, axe));
    assert.ok(player.persistentData.getLong('slotSwapBladePendingUntil') > 0);

    let hit = makeHurtEvent(player, 10);
    handlers.slotSwapCuriosOnLivingHurt(hit);
    assert.equal(Math.round(hit.amount * 100) / 100, 13);
    assert.equal(player.persistentData.getLong('slotSwapBladePendingUntil'), 0);

    let secondHit = makeHurtEvent(player, 10);
    handlers.slotSwapCuriosOnLivingHurt(secondHit);
    assert.equal(secondHit.amount, 10);
})

test('枪刃连携徽章：近战→枪返还 1 发并给迅捷；枪→近战下一击 +25%', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:gun_blade_link_badge');
    let sword = createMeleeStack();
    let gun = createGunStack(6, 3, 'irons_artifice:musket');
    player.inventory.setItem(1, gun);
    player.inventory.selected = 1;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, sword, gun));
    handlers.slotSwapCuriosOnGunShot(makeGunShotEvent(player, gun));
    assert.equal(FakeGunItem.getMagazine(gun).count(), 4);
    assert.equal(lastEffect(player).id, 'minecraft:speed');
    assert.equal(player.persistentData.getLong('slotSwapGunBladeShotPendingUntil'), 0);

    player.level.now = 1100;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 1, 0, gun, sword));
    let hit = makeHurtEvent(player, 10);
    handlers.slotSwapCuriosOnLivingHurt(hit);
    assert.equal(hit.amount, 12.5);
})

test('连切节拍怀表：3 秒内连切叠到 5 层，超时重置', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:rhythm_switch_watch');
    for (let index = 0; index < 5; index++) {
        player.level.now = 1000 + index * 10;
        handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), createEmptyStack()));
    }
    assert.equal(player.persistentData.getInt('slotSwapRhythmStacks'), 5);
    assert.equal(lastEffect(player).amplifier, 2);

    player.level.now = 1200;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapRhythmStacks'), 1);
    assert.equal(lastEffect(player).amplifier, 0);
})

test('高低槽舞步八音盒：低槽 0–2 与高槽 6–8 往返叠加，切错重置', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:high_low_step_music_box');
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 6, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapHighLowStacks'), 1);
    assert.equal(lastEffect(player).id, 'minecraft:speed');

    player.level.now = 1020;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 8, 1, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapHighLowStacks'), 2);

    player.level.now = 1040;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 2, 6, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapHighLowStacks'), 3);
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:jump_boost' && effect.amplifier === 1));

    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 3, 4, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapHighLowStacks'), 0);
})

test('奇偶节拍沙漏：奇偶槽位交替叠拍，2 层力量 I、4 层力量 II，切错重置', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:odd_even_beat_hourglass');
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), createEmptyStack()));
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 1, 2, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapOddEvenStacks'), 2);
    assert.equal(lastEffect(player).id, 'minecraft:strength');
    assert.equal(lastEffect(player).amplifier, 0);

    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 2, 3, createEmptyStack(), createEmptyStack()));
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 3, 4, createEmptyStack(), createEmptyStack()));
    assert.equal(lastEffect(player).amplifier, 1);

    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, createEmptyStack(), createEmptyStack()));
    assert.equal(player.persistentData.getInt('slotSwapOddEvenStacks'), 0);
})

test('脱手赌徒骰子：切空栏给隐身迅捷；空栏切回近战下一击 +35%', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:empty_hand_dice');
    let sword = createMeleeStack();
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, sword, createEmptyStack()));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:invisibility' && effect.duration === 40));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:speed' && effect.duration === 40));

    player.level.now = 1200;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 1, 0, createEmptyStack(), sword));
    let hit = makeHurtEvent(player, 10);
    handlers.slotSwapCuriosOnLivingHurt(hit);
    assert.equal(hit.amount, 13.5);
})

test('工具轮换工匠扣：不同工具切换给 5 秒急迫 I，并受冷却限制', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:tool_rotation_artisan_button');
    let pickaxe = new FakeStack(new FakePickaxeItem(), 1);
    let axe = new FakeStack(new FakeAxeItem(), 1);
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, pickaxe, axe));
    assert.equal(player.effects.length, 1);
    assert.equal(lastEffect(player).id, 'minecraft:haste');
    assert.equal(lastEffect(player).duration, 100);

    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 1, 2, axe, new FakeStack(new FakeShovelItem(), 1)));
    assert.equal(player.effects.length, 1);
})

test('消耗品轮换药瓶坠：食物/药水切武器给 3 秒生命恢复 I 与迅捷 I', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:consumable_rotation_vial_pendant');
    let bread = new FakeStack({ id: 'minecraft:bread', foodProperties: {}, maxStackSize: 64 }, 1);
    let sword = createMeleeStack();
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, bread, sword));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:regeneration' && effect.duration === 60));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:speed' && effect.duration === 60));

    let potion = new FakeStack({ id: 'minecraft:potion', foodProperties: null, maxStackSize: 1 }, 1);
    player.level.now = 1500;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, potion, sword));
    assert.equal(player.effects.filter(effect => effect.id === 'minecraft:regeneration').length, 2);
})

test('武器收藏家陈列匣：15 秒内收藏 5 种不同武器后获得 10 秒力量 I 与迅捷 I', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:weapon_collector_display_case');
    let weaponIds = ['minecraft:wooden_sword', 'minecraft:stone_sword', 'minecraft:iron_sword', 'minecraft:iron_axe', 'minecraft:diamond_sword'];
    for (let index = 0; index < 4; index++) {
        handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(
            player, index, index + 1, createEmptyStack(), new FakeStack(meleeItem(weaponIds[index]), 1)
        ));
        player.level.now += 10;
    }
    assert.equal(player.effects.length, 0);
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(
        player, 4, 5, createEmptyStack(), new FakeStack(meleeItem(weaponIds[4]), 1)
    ));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:strength' && effect.duration === 200));
    assert.ok(player.effects.some(effect => effect.id === 'minecraft:speed' && effect.duration === 200));
    assert.equal(player.persistentData.getString('slotSwapCollectorSeen'), '');
})

test('切枪装填机括：切到未满枪械立即装填最多 2 发，受冷却限制', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    wearCurio(player, 'rainbow:swap_reload_trigger_latch');
    let gun = createGunStack(6, 0, 'irons_artifice:flintlock');
    player.inventory.setItem(1, gun);
    player.inventory.setItem(10, createAmmoStack(10));
    player.inventory.selected = 1;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), gun));
    assert.equal(FakeGunItem.getMagazine(gun).count(), 2);
    assert.equal(player.inventory.getItem(10).getCount(), 8);

    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), gun));
    assert.equal(FakeGunItem.getMagazine(gun).count(), 2);

    player.level.now = 1060;
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createEmptyStack(), gun));
    assert.equal(FakeGunItem.getMagazine(gun).count(), 4);
    assert.equal(player.inventory.getItem(10).getCount(), 6);
})

test('未佩戴对应饰品时不触发任何效果', () => {
    const { handlers } = loadServer();
    let player = new FakePlayer(1000);
    handlers.slotSwapCuriosOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, createMeleeStack(), createMeleeStack('minecraft:iron_axe')));
    let hit = makeHurtEvent(player, 10);
    handlers.slotSwapCuriosOnLivingHurt(hit);
    assert.equal(hit.amount, 10);
    assert.equal(player.effects.length, 0);
})

function loadStartup() {
    const items = new Map();
    const events = [];
    let ownsCurio = false;
    class Capability {
        canUnequip() { return this }
        canEquip(callback) { this.equipCheck = callback; return this }
    }
    class Builder {
        constructor(id) {
            this.id = id;
            this.tags = [];
            this.textureCalled = false;
        }
        displayName(name) { this.name = name; return this }
        rarity(rarity) { this.itemRarity = rarity; return this }
        maxStackSize(size) { this.stackSize = size; return this }
        tag(tag) { this.tags.push(tag); return this }
        texture() { this.textureCalled = true; return this }
        attachCuriosCapability(capability) { this.capability = capability; return this }
    }
    const context = {
        console: { log() {} },
        global: {},
        hasCurios: () => ownsCurio,
        canUnequipNotOnCooldown: () => true,
        CuriosJSCapabilityBuilder: { create: () => new Capability() },
        StartupEvents: {
            registry(type, callback) {
                assert.equal(type, 'item')
                callback({
                    create(id) {
                        let builder = new Builder(id)
                        items.set(id, builder)
                        return builder
                    }
                })
            }
        },
        ForgeEvents: {
            onEvent(name) {
                events.push(name)
            }
        }
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(startupScriptPath, 'utf8'), context, { filename: startupScriptPath });
    return { items, events, setOwnsCurio(value) { ownsCurio = value } };
}

const EXPECTED_ITEMS = {
    'rainbow:blade_swap_pendant': ['换锋双刃坠', 'curios:charm'],
    'rainbow:gun_blade_link_badge': ['枪刃连携徽章', 'curios:charm'],
    'rainbow:rhythm_switch_watch': ['连切节拍怀表', 'curios:charm'],
    'rainbow:high_low_step_music_box': ['高低槽舞步八音盒', 'curios:back'],
    'rainbow:odd_even_beat_hourglass': ['奇偶节拍沙漏', 'curios:charm'],
    'rainbow:empty_hand_dice': ['脱手赌徒骰子', 'curios:charm'],
    'rainbow:tool_rotation_artisan_button': ['工具轮换工匠扣', 'curios:charm'],
    'rainbow:consumable_rotation_vial_pendant': ['消耗品轮换药瓶坠', 'curios:charm'],
    'rainbow:weapon_collector_display_case': ['武器收藏家陈列匣', 'curios:back'],
    'rainbow:swap_reload_trigger_latch': ['切枪装填机括', 'curios:charm']
};

test('注册 10 件物品化命名的切槽 Curios，且不调用贴图接口', () => {
    const { items, events, setOwnsCurio } = loadStartup();
    assert.equal(items.size, 10);
    for (const [id, expected] of Object.entries(EXPECTED_ITEMS)) {
        let item = items.get(id);
        assert.ok(item, `缺少物品 ${id}`);
        assert.equal(item.name, expected[0]);
        assert.deepEqual(item.tags, [expected[1]]);
        assert.equal(item.stackSize, 1);
        assert.equal(item.textureCalled, false);

        let slotContext = { entity: () => ({}) };
        setOwnsCurio(false);
        assert.equal(item.capability.equipCheck(slotContext, {}), true);
        setOwnsCurio(true);
        assert.equal(item.capability.equipCheck(slotContext, {}), false);
    }
    assert.ok(events.includes('com.morecallback.event.PlayerSelectedSlotChangeEvent'));
    assert.ok(events.includes('io.redspace.irons_artifice.api.GunShootEvent$Post'));
    assert.ok(events.includes('net.minecraftforge.event.entity.living.LivingHurtEvent'));
})

test('10 件切槽 Curios 均在 tooltips.js 中声明提示', () => {
    const source = fs.readFileSync(tooltipPath, 'utf8');
    for (const [id] of Object.entries(EXPECTED_ITEMS)) {
        assert.ok(source.includes(`'${id}'`), `缺少 tooltip: ${id}`);
    }
})
