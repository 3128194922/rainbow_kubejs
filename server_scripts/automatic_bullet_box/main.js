// 自动装弹盒服务端逻辑：佩戴后每 20 tick 为物品栏中的一把 Iron's Artifice 枪械装弹。
// 切槽计数保存在玩家 persistentData，弹药保存在 Curios 物品 NBT（使用 Iron's Artifice 原生弹药盒格式）。

const ABB_ITEM_ID = 'rainbow:automatic_bullet_box'
const ABB_BOX_CAPACITY = 256
const ABB_CHECK_INTERVAL_TICKS = 20
const ABB_DECAY_INTERVAL_TICKS = 40
const ABB_MAX_SWITCH_COUNT = 10
const ABB_SWITCHES_PER_SPEED_TIER = 2
const ABB_MAX_BULLETS_PER_CHECK = 6
const ABB_SWITCH_COUNT_KEY = 'rainbowAutomaticBulletBoxSwitchCount'
const ABB_LAST_DECAY_KEY = 'rainbowAutomaticBulletBoxLastDecayTick'
const ABB_TARGET_SLOT_KEY = 'rainbowAutomaticBulletBoxTargetSlot'
const ABB_PENDING_ACTIVE_KEY = 'rainbowAutomaticBulletBoxPendingActive'
const ABB_PENDING_SLOT_KEY = 'rainbowAutomaticBulletBoxPendingSlot'
const ABB_PENDING_GUN_ID_KEY = 'rainbowAutomaticBulletBoxPendingGunId'

// 按经过时间衰减切换计数；保留不足一个衰减周期的余数，避免频繁切槽把衰减计时不断清零。
function abbApplyCounterDecay(switchCount, lastDecayTick, nowTick) {
    let count = Math.floor(Number(switchCount) || 0)
    if (count < 0) count = 0
    if (count > ABB_MAX_SWITCH_COUNT) count = ABB_MAX_SWITCH_COUNT

    let last = Math.floor(Number(lastDecayTick) || 0)
    let now = Math.floor(Number(nowTick) || 0)
    if (last > now) last = now
    if (count <= 0) return { count: 0, lastTick: now }

    let elapsed = now - last
    if (elapsed < ABB_DECAY_INTERVAL_TICKS) return { count: count, lastTick: last }

    let decaySteps = Math.floor(elapsed / ABB_DECAY_INTERVAL_TICKS)
    let remainingElapsed = elapsed - decaySteps * ABB_DECAY_INTERVAL_TICKS
    let nextCount = Math.max(0, count - decaySteps)
    let nextLast = nextCount <= 0 ? now : now - remainingElapsed
    return { count: nextCount, lastTick: nextLast }
}

function abbIncrementSwitchCounter(switchCount, lastDecayTick, nowTick) {
    let decayed = abbApplyCounterDecay(switchCount, lastDecayTick, nowTick)
    return {
        count: Math.min(ABB_MAX_SWITCH_COUNT, decayed.count + 1),
        lastTick: decayed.lastTick
    }
}

// 每 2 层切槽提升 1 发/20tick，计数上限 10 时每 20tick 装填 6 发。
function abbBulletsPerCheck(switchCount) {
    let count = Math.floor(Number(switchCount) || 0)
    if (count < 0) count = 0
    let bullets = 1 + Math.floor(count / ABB_SWITCHES_PER_SPEED_TIER)
    return Math.min(ABB_MAX_BULLETS_PER_CHECK, bullets)
}

function abbGetEquippedBox(player) {
    if (player == null) return null
    try {
        let stack = getCuriosItem(player, ABB_ITEM_ID)
        if (stack == null || stack.isEmpty()) return null
        return stack
    } catch (error) {
        console.log('[自动装弹盒] 读取佩戴饰品失败: ' + error)
        return null
    }
}

function abbGetBoxContents(boxStack) {
    if (boxStack == null || boxStack.isEmpty() || BulletContainerContents == null) return null
    let contents = BulletContainerContents.get(boxStack)
    if (contents == null) return BulletContainerContents.empty(ABB_BOX_CAPACITY)
    return contents
}

function abbGetBoxAmmoCount(boxStack) {
    let contents = abbGetBoxContents(boxStack)
    return contents == null ? 0 : contents.count()
}

function abbInsertAmmoIntoBox(boxStack, ammoStack) {
    if (boxStack == null || ammoStack == null || ammoStack.isEmpty()) return 0
    if (BulletContainerContents == null || BulletContainerMutable == null) return 0
    let contents = abbGetBoxContents(boxStack)
    if (contents == null) return 0
    let mutable = new BulletContainerMutable(contents)
    let inserted = mutable.insert(ammoStack)
    if (inserted > 0) {
        BulletContainerContents.set(boxStack, mutable.toImmutable())
    }
    return inserted
}

function abbDrainAmmoFromBox(boxStack, amount) {
    if (boxStack == null || amount <= 0) return 0
    if (BulletContainerContents == null || BulletContainerMutable == null) return 0
    let contents = BulletContainerContents.get(boxStack)
    if (contents == null || contents.isEmpty()) return 0
    let mutable = new BulletContainerMutable(contents)
    let drained = mutable.drain(amount)
    if (drained > 0) {
        BulletContainerContents.set(boxStack, mutable.toImmutable())
    }
    return drained
}

function abbRemoveFirstAmmoStackFromBox(boxStack) {
    if (boxStack == null) return null
    if (BulletContainerContents == null || BulletContainerMutable == null) return null
    let contents = BulletContainerContents.get(boxStack)
    if (contents == null || contents.isEmpty()) return null
    let mutable = new BulletContainerMutable(contents)
    let removed = mutable.removeOne(0)
    if (removed == null || removed.isEmpty()) return null
    BulletContainerContents.set(boxStack, mutable.toImmutable())
    return removed
}

function abbIsGunStack(gunStack) {
    if (gunStack == null || gunStack.isEmpty() || GunItem == null) return false
    return gunStack.getItem() instanceof GunItem
}

function abbIsReloadableGun(gunStack) {
    if (!abbIsGunStack(gunStack)) return false
    try {
        if (GunItem.isReloading(gunStack)) return false
        let gunItem = gunStack.getItem()
        let capacity = gunItem.magazineCapacity()
        if (capacity <= 0) return false
        let magazine = GunItem.getMagazine(gunStack)
        if (magazine == null) return false
        return magazine.count() < capacity
    } catch (error) {
        console.log('[自动装弹盒] 检查枪械状态失败: ' + error)
        return false
    }
}

// 仅当切换前后都是 Iron's Artifice 枪械时，才生成待验证切槽状态。
function abbIsQualifiedGunSwitch(previousStack, currentStack) {
    return abbIsGunStack(previousStack) && abbIsGunStack(currentStack)
}

function abbGetStackItemId(stack) {
    if (stack == null || stack.isEmpty()) return ''
    try {
        return String(stack.getId())
    } catch (error) {
        try {
            return String(stack.id)
        } catch (fallbackError) {
            return ''
        }
    }
}

function abbGetSelectedSlot(player) {
    if (player == null) return -1
    try {
        return Number(player.getInventory().selected)
    } catch (error) {
        console.log('[自动装弹盒] 读取当前快捷栏槽位失败: ' + error)
        return -1
    }
}

function abbClearPendingGunSwitch(player) {
    if (player == null) return
    let data = player.persistentData
    if (data.getInt(ABB_PENDING_ACTIVE_KEY) !== 0) {
        data.putInt(ABB_PENDING_ACTIVE_KEY, 0)
        data.putInt(ABB_PENDING_SLOT_KEY, -1)
        data.putString(ABB_PENDING_GUN_ID_KEY, '')
    }
}

function abbArmPendingGunSwitch(player, currentSlot, currentStack) {
    if (player == null || !abbIsGunStack(currentStack)) return false
    let data = player.persistentData
    data.putInt(ABB_PENDING_ACTIVE_KEY, 1)
    data.putInt(ABB_PENDING_SLOT_KEY, Number(currentSlot))
    data.putString(ABB_PENDING_GUN_ID_KEY, abbGetStackItemId(currentStack))
    return true
}

function abbCountInventoryAmmo(player) {
    if (player == null || GunplayManager == null) return 0
    try {
        return GunplayManager.countBullets(player)
    } catch (error) {
        console.log('[自动装弹盒] 统计背包弹药失败: ' + error)
        return 0
    }
}

function abbConsumeInventoryAmmo(player, amount) {
    if (player == null || amount <= 0 || BulletContainerContents == null) return 0
    let inventory = player.getInventory()
    let size = inventory.getContainerSize()
    let consumed = 0
    for (let slot = 0; slot < size && consumed < amount; slot++) {
        let stack = inventory.getItem(slot)
        if (stack == null || stack.isEmpty()) continue
        if (!BulletContainerContents.accepts(stack)) continue
        let take = Math.min(amount - consumed, stack.getCount())
        if (take <= 0) continue
        stack.shrink(take)
        consumed += take
    }
    return consumed
}

function abbConsumeNativeBoxAmmo(player, amount) {
    if (player == null || amount <= 0 || BulletContainerItem == null) return 0
    let inventory = player.getInventory()
    let size = inventory.getContainerSize()
    let consumed = 0
    for (let slot = 0; slot < size && consumed < amount; slot++) {
        let stack = inventory.getItem(slot)
        if (stack == null || stack.isEmpty() || !(stack.getItem() instanceof BulletContainerItem)) continue
        let drained = BulletContainerItem.drain(stack, amount - consumed)
        if (drained > 0) consumed += drained
    }
    return consumed
}

// 手持未满枪械且背包没有弹药时，先从盒中取出一组弹药放入背包，让原生手动换弹也能使用弹药盒。
function abbDispenseAmmoForManualReload(player, boxStack, mainhandStack) {
    if (player == null || boxStack == null || player.isCreative()) return false
    if (!abbIsReloadableGun(mainhandStack)) return false
    if (abbCountInventoryAmmo(player) > 0) return false
    if (abbGetBoxAmmoCount(boxStack) <= 0) return false

    let extracted = abbRemoveFirstAmmoStackFromBox(boxStack)
    if (extracted == null) return false
    player.give(extracted)
    return true
}

function abbFindTargetSlot(player, activeSlot) {
    let inventory = player.getInventory()
    let size = inventory.getContainerSize()
    if (activeSlot >= 0 && activeSlot < size) {
        let activeStack = inventory.getItem(activeSlot)
        if (abbIsReloadableGun(activeStack)) return activeSlot
    }
    for (let slot = 0; slot < size; slot++) {
        if (slot === activeSlot) continue
        let stack = inventory.getItem(slot)
        if (abbIsReloadableGun(stack)) return slot
    }
    return -1
}

function abbRunCycle(player, boxStack) {
    if (player == null || boxStack == null || player.level == null || player.level.isClientSide()) return
    if (GunItem == null || BulletContainerContents == null) return

    let data = player.persistentData
    let nowTick = Number(player.level.getTime())
    let savedCount = data.getInt(ABB_SWITCH_COUNT_KEY)
    let savedLastDecay = data.getLong(ABB_LAST_DECAY_KEY)
    let decayed = abbApplyCounterDecay(savedCount, savedLastDecay, nowTick)
    if (decayed.count !== savedCount || decayed.lastTick !== savedLastDecay) {
        data.putInt(ABB_SWITCH_COUNT_KEY, decayed.count)
        data.putLong(ABB_LAST_DECAY_KEY, decayed.lastTick)
    }

    abbDispenseAmmoForManualReload(player, boxStack, player.getMainHandItem())

    let boxAmmo = abbGetBoxAmmoCount(boxStack)
    let inventoryAmmo = abbCountInventoryAmmo(player)
    let totalAmmo = boxAmmo + inventoryAmmo
    let savedTargetSlot = data.getInt(ABB_TARGET_SLOT_KEY)
    if (savedTargetSlot < 0) savedTargetSlot = -1

    let targetSlot = totalAmmo > 0 ? abbFindTargetSlot(player, savedTargetSlot) : -1
    if (targetSlot < 0) {
        if (data.getInt(ABB_TARGET_SLOT_KEY) !== -1) data.putInt(ABB_TARGET_SLOT_KEY, -1)
        return
    }

    let gunStack = player.getInventory().getItem(targetSlot)
    let capacity = gunStack.getItem().magazineCapacity()
    let magazine = GunItem.getMagazine(gunStack)
    let missing = capacity - magazine.count()
    if (missing <= 0) return

    let requested = Math.min(missing, abbBulletsPerCheck(decayed.count), totalAmmo)
    let loaded = abbDrainAmmoFromBox(boxStack, requested)
    let remaining = requested - loaded
    if (remaining > 0) {
        let fromInventory = abbConsumeInventoryAmmo(player, remaining)
        loaded += fromInventory
        remaining -= fromInventory
    }
    if (remaining > 0) {
        let fromNativeBoxes = abbConsumeNativeBoxAmmo(player, remaining)
        loaded += fromNativeBoxes
    }

    if (loaded > 0) {
        GunItem.setMagazine(gunStack, magazine.with(magazine.count() + loaded))
    }
    data.putInt(ABB_TARGET_SLOT_KEY, targetSlot)
}

global.automaticBulletBoxOnSelectedSlotChange = function (event) {
    try {
        if (event == null) return
        let player = event.getPlayer()
        if (player == null || player.level == null || player.level.isClientSide()) return
        if (event.getPreviousSlot() === event.getCurrentSlot()) return
        if (abbGetEquippedBox(player) == null) {
            abbClearPendingGunSwitch(player)
            return
        }
        if (!abbIsQualifiedGunSwitch(event.getPreviousItemStack(), event.getCurrentItemStack())) {
            abbClearPendingGunSwitch(player)
            return
        }
        abbArmPendingGunSwitch(player, event.getCurrentSlot(), event.getCurrentItemStack())
    } catch (error) {
        console.log('[自动装弹盒] 处理快捷栏切换事件失败: ' + error)
    }
}

global.automaticBulletBoxOnGunShot = function (event) {
    try {
        if (event == null) return
        let shooter = event.getEntity()
        if (shooter == null || !shooter.isPlayer() || shooter.level == null || shooter.level.isClientSide()) return
        let data = shooter.persistentData
        if (data.getInt(ABB_PENDING_ACTIVE_KEY) !== 1) return
        if (abbGetEquippedBox(shooter) == null) {
            abbClearPendingGunSwitch(shooter)
            return
        }

        let shotProfile = event.getShotProfile()
        if (shotProfile == null) return
        let firedStack = shotProfile.itemStack()
        if (!abbIsGunStack(firedStack)) return
        let pendingGunId = String(data.getString(ABB_PENDING_GUN_ID_KEY))
        if (pendingGunId === '' || abbGetStackItemId(firedStack) !== pendingGunId) return
        if (abbGetSelectedSlot(shooter) !== data.getInt(ABB_PENDING_SLOT_KEY)) return

        let nowTick = Number(shooter.level.getTime())
        let next = abbIncrementSwitchCounter(
            data.getInt(ABB_SWITCH_COUNT_KEY),
            data.getLong(ABB_LAST_DECAY_KEY),
            nowTick
        )
        data.putInt(ABB_SWITCH_COUNT_KEY, next.count)
        data.putLong(ABB_LAST_DECAY_KEY, next.lastTick)
        abbClearPendingGunSwitch(shooter)
    } catch (error) {
        console.log('[自动装弹盒] 处理枪械开火验证失败: ' + error)
    }
}

global.automaticBulletBoxOnItemPickup = function (event) {
    try {
        if (event == null) return
        let player = event.getEntity()
        if (player == null || player.level == null || player.level.isClientSide()) return
        let boxStack = abbGetEquippedBox(player)
        if (boxStack == null) return
        if (BulletContainerContents == null) return

        let itemEntity = event.getItem()
        if (itemEntity == null) return
        let itemStack = itemEntity.getItem()
        if (itemStack == null || itemStack.isEmpty()) return
        if (!BulletContainerContents.accepts(itemStack)) return

        let pickupCopy = itemStack.copy()
        let inserted = abbInsertAmmoIntoBox(boxStack, itemStack)
        if (inserted <= 0) return

        if (itemStack.isEmpty()) {
            event.setCanceled(true)
            try {
                if (ForgeEventFactory != null) {
                    ForgeEventFactory.firePlayerItemPickupEvent(player, itemEntity, pickupCopy)
                }
            } catch (pickupEventError) {
                console.log('[自动装弹盒] 发送拾取事件失败: ' + pickupEventError)
            }
            itemEntity.discard()
            try {
                player.onItemPickup(itemEntity)
            } catch (pickupError) {
                console.log('[自动装弹盒] 触发拾取反馈失败: ' + pickupError)
            }
        }
    } catch (error) {
        console.log('[自动装弹盒] 处理弹药拾取失败: ' + error)
    }
}

global.automaticBulletBoxTick = function (slotContext) {
    try {
        if (slotContext == null) return
        let player = slotContext.entity()
        if (player == null || player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, ABB_CHECK_INTERVAL_TICKS)) return
        let boxStack = abbGetEquippedBox(player)
        if (boxStack == null) return
        abbRunCycle(player, boxStack)
    } catch (error) {
        console.log('[自动装弹盒] 周期装弹失败: ' + error)
    }
}
