// 验证自动装弹盒：Curios 注册、切槽计数/衰减、单武器周期装弹、原生弹药盒存取与事件处理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const serverScriptPath = path.join(root, 'server_scripts/automatic_bullet_box/main.js');
const startupScriptPath = path.join(root, 'startup_scripts/automatic_bullet_box/main.js');
const tooltipPath = path.join(root, 'client_scripts/tooltips.js');
const texturePath = path.join(root, 'assets/rainbow/textures/item/automatic_bullet_box.png');
const ITEM_ID = 'rainbow:automatic_bullet_box';

class FakeStack {
    constructor(item, count = 1, extra = {}) {
        this.item = item;
        this.count = count;
        this.box = extra.box || null;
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
        return new FakeStack(this.item, this.count, {
            box: this.box ? this.box.clone() : null,
            magazine: this.magazine,
            reloading: this.reloading
        });
    }

    copyWithCount(count) {
        let copy = new FakeStack(this.item, count, {
            box: this.box ? this.box.clone() : null,
            magazine: this.magazine,
            reloading: this.reloading
        });
        return copy;
    }

    getItem() {
        return this.item;
    }

    getId() {
        return this.item == null ? 'minecraft:air' : this.item.id;
    }
}

class FakeContents {
    constructor(capacity, stacks) {
        this.cap = capacity;
        this._stacks = stacks.map(stack => stack.copy());
    }

    capacity() {
        return this.cap;
    }

    stacks() {
        return this._stacks;
    }

    count() {
        let total = 0;
        for (let stack of this._stacks) total += stack.getCount();
        return total;
    }

    isEmpty() {
        return this._stacks.length === 0;
    }

    clone() {
        return new FakeContents(this.cap, this._stacks);
    }
}

class FakeMutable {
    constructor(contents) {
        this.cap = contents.capacity();
        this.stacks = contents.stacks().map(stack => stack.copy());
    }

    count() {
        let total = 0;
        for (let stack of this.stacks) total += stack.getCount();
        return total;
    }

    room() {
        return this.cap - this.count();
    }

    insert(stack) {
        if (!FakeBulletContainerContents.accepts(stack)) return 0
        let take = Math.min(stack.getCount(), this.room())
        if (take <= 0) return 0
        let remaining = take
        for (let existing of this.stacks) {
            if (remaining <= 0) break
            if (existing.getItem() !== stack.getItem()) continue
            let space = existing.getItem().maxStackSize - existing.getCount()
            if (space <= 0) continue
            let add = Math.min(space, remaining)
            existing.setCount(existing.getCount() + add)
            remaining -= add
        }
        while (remaining > 0) {
            let add = Math.min(stack.getItem().maxStackSize, remaining)
            this.stacks.push(stack.copyWithCount(add))
            remaining -= add
        }
        stack.shrink(take)
        return take
    }

    drain(amount) {
        let drained = 0
        while (drained < amount && this.stacks.length > 0) {
            let first = this.stacks[0]
            let take = Math.min(amount - drained, first.getCount())
            first.shrink(take)
            drained += take
            if (first.isEmpty()) this.stacks.shift()
        }
        return drained
    }

    removeOne(index) {
        if (this.stacks.length === 0) return null
        if (index < 0 || index >= this.stacks.length) index = 0
        return this.stacks.splice(index, 1)[0]
    }

    toImmutable() {
        return new FakeContents(this.cap, this.stacks)
    }
}

const FakeBulletContainerContents = {
    get(stack) {
        return stack && stack.box ? stack.box : null
    },
    set(stack, contents) {
        stack.box = contents
    },
    empty(capacity) {
        return new FakeContents(capacity, [])
    },
    accepts(stack) {
        return stack != null && !stack.isEmpty() && stack.item != null && stack.item.ammo === true
    }
}

class FakeGunItem {
    constructor(capacity) {
        this.id = 'irons_artifice:test_gun'
        this.capacity = capacity
        this.ammo = false
        this.maxStackSize = 1
    }

    magazineCapacity() {
        return this.capacity
    }

    static isReloading(stack) {
        return stack.reloading === true
    }

    static getMagazine(stack) {
        return stack.magazine || new FakeMagazine(0)
    }

    static setMagazine(stack, magazine) {
        stack.magazine = magazine
    }
}

class FakeMagazine {
    constructor(count = 0) {
        this.amount = count
    }

    count() {
        return this.amount
    }

    with(count) {
        return new FakeMagazine(count)
    }
}

class FakeBulletBoxItem {
    constructor() {
        this.id = 'irons_artifice:bullet_box'
        this.ammo = false
        this.maxStackSize = 1
    }

    static drain(stack, amount) {
        let contents = FakeBulletContainerContents.get(stack)
        if (contents == null || contents.isEmpty()) return 0
        let mutable = new FakeMutable(contents)
        let drained = mutable.drain(amount)
        FakeBulletContainerContents.set(stack, mutable.toImmutable())
        return drained
    }
}

const FakeGunplayManager = {
    countBullets(player) {
        let inventory = player.getInventory()
        let total = 0
        for (let slot = 0; slot < inventory.getContainerSize(); slot++) {
            let stack = inventory.getItem(slot)
            if (stack == null || stack.isEmpty()) continue
            if (stack.getItem() instanceof FakeGunItem) continue
            if (FakeBulletContainerContents.accepts(stack)) {
                total += stack.getCount()
            } else if (stack.getItem() instanceof FakeBulletBoxItem) {
                let contents = FakeBulletContainerContents.get(stack)
                if (contents != null) total += contents.count()
            }
        }
        return total
    }
}

class FakeInventory {
    constructor(size = 41) {
        this.slots = []
        for (let index = 0; index < size; index++) this.slots.push(new FakeStack(null, 0))
    }

    getContainerSize() {
        return this.slots.length
    }

    getItem(slot) {
        return this.slots[slot] || new FakeStack(null, 0)
    }

    setItem(slot, stack) {
        this.slots[slot] = stack
    }

    add(stack) {
        if (stack == null || stack.isEmpty()) return false
        for (let index = 0; index < this.slots.length; index++) {
            let current = this.slots[index]
            if (current.getItem() === stack.getItem() && current.getCount() < stack.getItem().maxStackSize) {
                let add = Math.min(stack.getCount(), stack.getItem().maxStackSize - current.getCount())
                current.setCount(current.getCount() + add)
                stack.shrink(add)
                if (stack.isEmpty()) return true
            }
        }
        for (let index = 0; index < this.slots.length; index++) {
            if (this.slots[index].isEmpty()) {
                this.slots[index] = stack
                return true
            }
        }
        return false
    }
}

class FakeTag {
    constructor() {
        this.data = {}
    }

    getInt(key) {
        return this.data[key] || 0
    }

    putInt(key, value) {
        this.data[key] = value
    }

    getLong(key) {
        return this.data[key] || 0
    }

    putLong(key, value) {
        this.data[key] = value
    }
}

class FakePlayer {
    constructor(nowTick = 1000) {
        this.inventory = new FakeInventory(41)
        this.selectedSlot = 0
        this.persistentData = new FakeTag()
        this.creative = false
        this.curioStack = null
        this.giveCalls = []
        this.age = 0
        this.level = {
            now: nowTick,
            isClientSide: () => false,
            getTime: () => this.level.now
        }
    }

    getInventory() {
        return this.inventory
    }

    getMainHandItem() {
        return this.inventory.getItem(this.selectedSlot)
    }

    isCreative() {
        return this.creative
    }

    give(stack) {
        this.giveCalls.push(stack.copy())
        this.inventory.add(stack)
    }
}

function createAmmoItem(id = 'irons_artifice:bullet') {
    return { id, ammo: true, maxStackSize: 64 }
}

function createBoxStack() {
    return new FakeStack({ id: ITEM_ID, ammo: false, maxStackSize: 1 }, 1)
}

function createGunStack(capacity = 6, count = 0) {
    return new FakeStack(new FakeGunItem(capacity), 1, { magazine: new FakeMagazine(count) })
}

function loadServer() {
    const handlers = {}
    const logs = []
    const context = {
        console: { log: message => logs.push(String(message)) },
        global: handlers,
        BulletContainerContents: FakeBulletContainerContents,
        BulletContainerMutable: FakeMutable,
        BulletContainerItem: FakeBulletBoxItem,
        GunItem: FakeGunItem,
        GunplayManager: FakeGunplayManager,
        ForgeEventFactory: {
            firePlayerItemPickupEvent(player) {
                player.pickupEventCount = (player.pickupEventCount || 0) + 1
            }
        },
        getCuriosItem(player, id) {
            if (player == null || player.curioStack == null) return null
            return player.curioStack.getId() === id ? player.curioStack : null
        },
        everyTicks(player, interval) {
            return player.age % interval === 0
        }
    }
    vm.createContext(context)
    vm.runInContext(fs.readFileSync(serverScriptPath, 'utf8'), context, { filename: serverScriptPath })
    return { context, handlers, logs }
}

function installCurio(player) {
    player.curioStack = createBoxStack()
    return player.curioStack
}

function makeSelectedSlotEvent(player, previousSlot, currentSlot, previousStack, currentStack) {
    return {
        getPlayer: () => player,
        getPreviousSlot: () => previousSlot,
        getCurrentSlot: () => currentSlot,
        getPreviousItemStack: () => previousStack,
        getCurrentItemStack: () => currentStack
    }
}

function addAmmoToBox(boxStack, count, item = createAmmoItem()) {
    let stack = new FakeStack(item, count)
    let contents = FakeBulletContainerContents.get(boxStack) || FakeBulletContainerContents.empty(256)
    let mutable = new FakeMutable(contents)
    let inserted = mutable.insert(stack)
    if (inserted > 0) FakeBulletContainerContents.set(boxStack, mutable.toImmutable())
    return inserted
}

test('切槽计数会累积、封顶并按时间衰减', () => {
    const { context } = loadServer()
    let result = context.abbIncrementSwitchCounter(0, 1000, 1000)
    assert.equal(result.count, 1)
    assert.equal(result.lastTick, 1000)

    result = context.abbIncrementSwitchCounter(9, 1000, 1000)
    assert.equal(result.count, 10)
    assert.equal(context.abbBulletsPerCheck(10), 6)

    result = context.abbIncrementSwitchCounter(10, 1000, 1000)
    assert.equal(result.count, 10)

    result = context.abbApplyCounterDecay(10, 1000, 1080)
    assert.equal(result.count, 8)
    assert.equal(result.lastTick, 1080)
    assert.equal(context.abbBulletsPerCheck(8), 5)

    result = context.abbApplyCounterDecay(5, 1000, 1081)
    assert.equal(result.count, 3)
    assert.equal(result.lastTick, 1080)

    result = context.abbIncrementSwitchCounter(5, 1000, 1081)
    assert.equal(result.count, 4)
    assert.equal(result.lastTick, 1080)
})

test('加速档位为每 2 次切槽增加 1 发，最高 6 发', () => {
    const { context } = loadServer()
    assert.equal(context.abbBulletsPerCheck(0), 1)
    assert.equal(context.abbBulletsPerCheck(1), 1)
    assert.equal(context.abbBulletsPerCheck(2), 2)
    assert.equal(context.abbBulletsPerCheck(3), 2)
    assert.equal(context.abbBulletsPerCheck(4), 3)
    assert.equal(context.abbBulletsPerCheck(6), 4)
    assert.equal(context.abbBulletsPerCheck(8), 5)
    assert.equal(context.abbBulletsPerCheck(9), 5)
    assert.equal(context.abbBulletsPerCheck(10), 6)
    assert.equal(context.abbBulletsPerCheck(999), 6)
})

test('弹药盒按原生格式存取弹药，容量 256，支持取出整组', () => {
    const { context } = loadServer()
    let box = createBoxStack()
    let ammo = new FakeStack(createAmmoItem(), 64)
    assert.equal(context.abbInsertAmmoIntoBox(box, ammo), 64)
    assert.equal(ammo.isEmpty(), true)
    assert.equal(context.abbGetBoxAmmoCount(box), 64)

    let more = new FakeStack(createAmmoItem(), 300)
    assert.equal(context.abbInsertAmmoIntoBox(box, more), 192)
    assert.equal(more.getCount(), 108)
    assert.equal(context.abbGetBoxAmmoCount(box), 256)

    assert.equal(context.abbDrainAmmoFromBox(box, 10), 10)
    assert.equal(context.abbGetBoxAmmoCount(box), 246)

    let removed = context.abbRemoveFirstAmmoStackFromBox(box)
    assert.ok(removed != null)
    assert.equal(removed.getCount(), 54)
    assert.equal(context.abbGetBoxAmmoCount(box), 192)
})

test('每 20 tick 只装填一个武器，装满后轮转下一个', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 64)
    let gunA = createGunStack(3, 0)
    let gunB = createGunStack(3, 0)
    player.inventory.setItem(2, gunA)
    player.inventory.setItem(5, gunB)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gunA).count(), 1)
    assert.equal(FakeGunItem.getMagazine(gunB).count(), 0)

    context.abbRunCycle(player, box)
    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gunA).count(), 3)
    assert.equal(FakeGunItem.getMagazine(gunB).count(), 0)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gunA).count(), 3)
    assert.equal(FakeGunItem.getMagazine(gunB).count(), 1)
    assert.equal(player.persistentData.getInt('rainbowAutomaticBulletBoxTargetSlot'), 5)
})

test('正在手动换弹的枪械会被跳过', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 64)
    let reloadingGun = createGunStack(6, 0)
    reloadingGun.reloading = true
    let idleGun = createGunStack(6, 0)
    player.inventory.setItem(1, reloadingGun)
    player.inventory.setItem(3, idleGun)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(reloadingGun).count(), 0)
    assert.equal(FakeGunItem.getMagazine(idleGun).count(), 1)
})

test('切槽事件会累积计数并让下一次装弹加速，计数同时在周期中衰减', () => {
    const { handlers, context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 64)
    let gun = createGunStack(20, 0)
    let swapGun = createGunStack(6, 0)
    player.inventory.setItem(0, gun)
    player.inventory.setItem(2, swapGun)

    let event = makeSelectedSlotEvent(player, 0, 2, gun, swapGun)
    for (let index = 0; index < 20; index++) handlers.automaticBulletBoxOnSelectedSlotChange(event)
    assert.equal(player.persistentData.getInt('rainbowAutomaticBulletBoxSwitchCount'), 10)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 6)

    FakeGunItem.setMagazine(gun, new FakeMagazine(0))
    player.persistentData.putInt('rainbowAutomaticBulletBoxSwitchCount', 10)
    player.persistentData.putLong('rainbowAutomaticBulletBoxLastDecayTick', 1000)
    player.level.now = 1040
    context.abbRunCycle(player, box)
    assert.equal(player.persistentData.getInt('rainbowAutomaticBulletBoxSwitchCount'), 9)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 5)
})

test('切槽事件仅在前后均为 Iron 枪械且栏位差至少 2 时增加计数', () => {
    const { handlers } = loadServer()
    let player = new FakePlayer(1000)
    installCurio(player)
    let gunA = createGunStack(6, 0)
    let gunB = createGunStack(6, 0)
    let ammo = new FakeStack(createAmmoItem(), 16)
    let otherGun = new FakeStack({ id: 'tkgun:test_gun', ammo: false, maxStackSize: 1 }, 1)
    let key = 'rainbowAutomaticBulletBoxSwitchCount'

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 1, gunA, gunB))
    assert.equal(player.persistentData.getInt(key), 0)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, gunA, ammo))
    assert.equal(player.persistentData.getInt(key), 0)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, ammo, gunB))
    assert.equal(player.persistentData.getInt(key), 0)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, gunA, otherGun))
    assert.equal(player.persistentData.getInt(key), 0)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, gunA, gunB))
    assert.equal(player.persistentData.getInt(key), 1)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 2, 0, gunB, gunA))
    assert.equal(player.persistentData.getInt(key), 2)

    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 8, gunA, gunB))
    assert.equal(player.persistentData.getInt(key), 3)
})

test('装弹数量超过剩余容量时按剩余容量截断', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 64)
    let gun = createGunStack(5, 4)
    player.inventory.setItem(2, gun)
    player.persistentData.putInt('rainbowAutomaticBulletBoxSwitchCount', 10)
    player.persistentData.putLong('rainbowAutomaticBulletBoxLastDecayTick', 1000)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 5)
    assert.equal(context.abbGetBoxAmmoCount(box), 63)
    assert.equal(player.persistentData.getInt('rainbowAutomaticBulletBoxTargetSlot'), 2)
})

test('未佩戴饰品时切槽事件不增加计数', () => {
    const { handlers } = loadServer()
    let player = new FakePlayer(1000)
    let gunA = createGunStack(6, 0)
    let gunB = createGunStack(6, 0)
    handlers.automaticBulletBoxOnSelectedSlotChange(makeSelectedSlotEvent(player, 0, 2, gunA, gunB))
    assert.equal(player.persistentData.getInt('rainbowAutomaticBulletBoxSwitchCount'), 0)
})

test('拾取弹药时自动存入盒中，满盒后剩余弹药留在物品实体上', () => {
    const { handlers } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 250)
    let ammo = new FakeStack(createAmmoItem(), 16)
    let itemEntity = {
        stack: ammo,
        discarded: false,
        getItem() { return this.stack },
        discard() { this.discarded = true }
    }
    let event = {
        canceled: false,
        getEntity: () => player,
        getItem: () => itemEntity,
        setCanceled(value) { this.canceled = value }
    }

    handlers.automaticBulletBoxOnItemPickup(event)
    assert.equal(contextCount(box), 256)
    assert.equal(ammo.getCount(), 10)
    assert.equal(event.canceled, false)
    assert.equal(itemEntity.discarded, false)
})

test('拾取弹药完全放入盒中时取消原拾取事件并移除物品实体', () => {
    const { handlers } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    let ammo = new FakeStack(createAmmoItem(), 16)
    let itemEntity = {
        stack: ammo,
        discarded: false,
        getItem() { return this.stack },
        discard() { this.discarded = true }
    }
    let event = {
        canceled: false,
        getEntity: () => player,
        getItem: () => itemEntity,
        setCanceled(value) { this.canceled = value }
    }

    handlers.automaticBulletBoxOnItemPickup(event)
    assert.equal(contextCount(box), 16)
    assert.equal(ammo.isEmpty(), true)
    assert.equal(event.canceled, true)
    assert.equal(itemEntity.discarded, true)
    assert.equal(player.pickupEventCount, 1)
})

function contextCount(box) {
    return FakeBulletContainerContents.get(box).count()
}

test('手持缺弹枪械且背包无弹药时从盒中取出一组到背包，手动换弹可用', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 32)
    let gun = createGunStack(6, 0)
    player.inventory.setItem(0, gun)

    context.abbRunCycle(player, box)
    assert.equal(player.giveCalls.length, 1)
    assert.equal(player.giveCalls[0].getCount(), 32)
    assert.equal(contextCount(box), 0)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 1)
    assert.equal(FakeGunplayManager.countBullets(player), 31)
})

test('创造模式或主手枪械已满时不取空弹药盒', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 32)
    let gun = createGunStack(6, 6)
    player.inventory.setItem(0, gun)
    context.abbRunCycle(player, box)
    assert.equal(contextCount(box), 32)

    player.creative = true
    let emptyGun = createGunStack(6, 0)
    player.inventory.setItem(0, emptyGun)
    context.abbRunCycle(player, box)
    assert.equal(contextCount(box), 31)
    assert.equal(FakeGunItem.getMagazine(emptyGun).count(), 1)
})

test('盒内弹药耗尽时可继续消耗背包弹药', () => {
    const { context } = loadServer()
    let player = new FakePlayer(1000)
    let box = installCurio(player)
    addAmmoToBox(box, 1)
    let gun = createGunStack(6, 0)
    player.inventory.setItem(0, gun)
    let ammoItem = createAmmoItem()
    ammoItem.ammo = true
    player.inventory.setItem(10, new FakeStack(ammoItem, 10))

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 1)
    assert.equal(contextCount(box), 0)
    assert.equal(player.inventory.getItem(10).getCount(), 10)

    context.abbRunCycle(player, box)
    assert.equal(FakeGunItem.getMagazine(gun).count(), 2)
    assert.equal(player.inventory.getItem(10).getCount(), 9)
})

function loadStartup() {
    const items = new Map()
    const events = []
    let ownsCurio = false

    class Capability {
        constructor() {
            this.tick = null
        }

        canUnequip() { return this }
        canEquip(callback) { this.equipCheck = callback; return this }
        curioTick(callback) { this.tick = callback; return this }
    }

    class Builder {
        constructor(id) {
            this.id = id
            this.tags = []
        }

        displayName(name) { this.name = name; return this }
        rarity(rarity) { this.itemRarity = rarity; return this }
        maxStackSize(size) { this.stackSize = size; return this }
        tag(tag) { this.tags.push(tag); return this }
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
    }
    vm.createContext(context)
    vm.runInContext(fs.readFileSync(startupScriptPath, 'utf8'), context, { filename: startupScriptPath })
    return {
        items,
        events,
        setOwnsCurio(value) { ownsCurio = value }
    }
}

test('注册自动装弹盒饰品并监听匹配、切槽与拾取事件', () => {
    const { items, events, setOwnsCurio } = loadStartup()
    assert.equal(items.size, 1)
    const item = items.get(ITEM_ID)
    assert.ok(item)
    assert.equal(item.name, '自动装弹盒')
    assert.equal(item.itemRarity, 'epic')
    assert.equal(item.stackSize, 1)
    assert.deepEqual(item.tags, ['curios:back'])
    assert.equal(typeof item.capability.tick, 'function')

    const slotContext = { entity: () => ({}) }
    setOwnsCurio(false)
    assert.equal(item.capability.equipCheck(slotContext, {}), true)
    setOwnsCurio(true)
    assert.equal(item.capability.equipCheck(slotContext, {}), false)

    assert.ok(events.includes('com.morecallback.event.PlayerSelectedSlotChangeEvent'))
    assert.ok(events.includes('net.minecraftforge.event.entity.player.EntityItemPickupEvent'))
})

test('贴图已部署为 16x16 且 tooltip 已声明', () => {
    assert.ok(fs.existsSync(texturePath))
    const png = fs.readFileSync(texturePath)
    assert.equal(png.readUInt32BE(16), 16)
    assert.equal(png.readUInt32BE(20), 16)

    const tooltipSource = fs.readFileSync(tooltipPath, 'utf8')
    assert.ok(tooltipSource.includes(`'${ITEM_ID}'`))
    assert.ok(tooltipSource.includes('已储存弹药'))
    assert.ok(tooltipSource.includes('间隔 ≥2 格的 Iron 枪械槽位间切换'))
})
