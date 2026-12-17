// 切槽主题 Curios 服务端逻辑：所有状态存玩家 persistentData，不依赖 /reload 保留的 JS 内存状态。

const SSC_BLADE_PENDANT_ID = 'rainbow:blade_swap_pendant'
const SSC_GUN_BLADE_BADGE_ID = 'rainbow:gun_blade_link_badge'
const SSC_RHYTHM_WATCH_ID = 'rainbow:rhythm_switch_watch'
const SSC_HIGH_LOW_BOX_ID = 'rainbow:high_low_step_music_box'
const SSC_ODD_EVEN_HOURGLASS_ID = 'rainbow:odd_even_beat_hourglass'
const SSC_EMPTY_HAND_DICE_ID = 'rainbow:empty_hand_dice'
const SSC_TOOL_ROTATION_BUTTON_ID = 'rainbow:tool_rotation_artisan_button'
const SSC_CONSUMABLE_VIAL_ID = 'rainbow:consumable_rotation_vial_pendant'
const SSC_WEAPON_CASE_ID = 'rainbow:weapon_collector_display_case'
const SSC_SWAP_RELOAD_LATCH_ID = 'rainbow:swap_reload_trigger_latch'

const SSC_KEYS = {
    BLADE_PENDING: 'slotSwapBladePendingUntil',
    BLADE_COOLDOWN: 'slotSwapBladeCooldownUntil',
    GUNBLADE_MELEE_PENDING: 'slotSwapGunBladeMeleePendingUntil',
    GUNBLADE_SHOT_PENDING: 'slotSwapGunBladeShotPendingUntil',
    GUNBLADE_SHOT_SLOT: 'slotSwapGunBladeShotSlot',
    GUNBLADE_SHOT_GUN_ID: 'slotSwapGunBladeShotGunId',
    GUNBLADE_COOLDOWN: 'slotSwapGunBladeCooldownUntil',
    RHYTHM_STACKS: 'slotSwapRhythmStacks',
    RHYTHM_LAST_TICK: 'slotSwapRhythmLastTick',
    HIGH_LOW_STACKS: 'slotSwapHighLowStacks',
    HIGH_LOW_LAST_TICK: 'slotSwapHighLowLastTick',
    ODD_EVEN_STACKS: 'slotSwapOddEvenStacks',
    ODD_EVEN_LAST_TICK: 'slotSwapOddEvenLastTick',
    DICE_PENDING: 'slotSwapDicePendingUntil',
    DICE_COOLDOWN: 'slotSwapDiceCooldownUntil',
    TOOL_COOLDOWN: 'slotSwapToolCooldownUntil',
    CONSUMABLE_COOLDOWN: 'slotSwapConsumableCooldownUntil',
    COLLECTOR_SEEN: 'slotSwapCollectorSeen',
    COLLECTOR_WINDOW_START: 'slotSwapCollectorWindowStart',
    COLLECTOR_COOLDOWN: 'slotSwapCollectorCooldownUntil',
    SWAP_RELOAD_COOLDOWN: 'slotSwapReloadCooldownUntil'
}

const SSC_CONSUMABLE_IDS = {
    'minecraft:potion': true,
    'minecraft:splash_potion': true,
    'minecraft:lingering_potion': true,
    'minecraft:milk_bucket': true,
    'minecraft:honey_bottle': true
}

const SSC_TRACKED_IDS = {
    'rainbow:blade_swap_pendant': true,
    'rainbow:gun_blade_link_badge': true,
    'rainbow:rhythm_switch_watch': true,
    'rainbow:high_low_step_music_box': true,
    'rainbow:odd_even_beat_hourglass': true,
    'rainbow:empty_hand_dice': true,
    'rainbow:tool_rotation_artisan_button': true,
    'rainbow:consumable_rotation_vial_pendant': true,
    'rainbow:weapon_collector_display_case': true,
    'rainbow:swap_reload_trigger_latch': true
}

const SSC_EFFECTS = {
    SPEED: 'minecraft:speed',
    HASTE: 'minecraft:haste',
    STRENGTH: 'minecraft:strength',
    JUMP_BOOST: 'minecraft:jump_boost',
    INVISIBILITY: 'minecraft:invisibility',
    REGENERATION: 'minecraft:regeneration'
}

function sscHasCurio(player, id) {
    if (player == null) return false
    try {
        let stack = getCuriosItem(player, id)
        return stack != null && !stack.isEmpty()
    } catch (error) {
        console.log('[切槽饰品] 读取饰品失败: ' + id + ' -> ' + error)
        return false
    }
}

function sscGetWornCurioIds(player) {
    let worn = {}
    if (player == null) return worn
    try {
        let stacks = listCuriosStack(player)
        if (stacks == null) return worn
        for (let index = 0; index < stacks.length; index++) {
            let stack = stacks[index]
            if (stack != null && !stack.isEmpty()) worn[String(stack.getId())] = true
        }
    } catch (error) {
        console.log('[切槽饰品] 读取佩戴列表失败: ' + error)
    }
    return worn
}

function sscGetStackId(stack) {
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

function sscGetSelectedSlot(player) {
    if (player == null) return -1
    try {
        return Number(player.getInventory().selected)
    } catch (error) {
        console.log('[切槽饰品] 读取当前栏位失败: ' + error)
        return -1
    }
}

function sscApplyEffect(player, effectId, durationTicks, amplifier) {
    if (player == null || durationTicks <= 0) return
    try {
        player.potionEffects.add(effectId, durationTicks, amplifier, false, false)
    } catch (error) {
        console.log('[切槽饰品] 应用效果失败: ' + effectId + ' -> ' + error)
    }
}

function sscIsGunStack(stack) {
    if (stack == null || stack.isEmpty() || GunItem == null) return false
    return stack.getItem() instanceof GunItem
}

function sscIsMeleeWeapon(stack) {
    if (stack == null || stack.isEmpty()) return false
    try {
        return isWeaponItem(stack.getItem(), stack)
    } catch (error) {
        console.log('[切槽饰品] 判定近战武器失败: ' + error)
        return false
    }
}

function sscIsTool(stack) {
    if (stack == null || stack.isEmpty()) return false
    let item = stack.getItem()
    return item instanceof PickaxeItem || item instanceof AxeItem || item instanceof ShovelItem || item instanceof HoeItem
}

function sscIsConsumable(stack) {
    if (stack == null || stack.isEmpty()) return false
    if (SSC_CONSUMABLE_IDS[sscGetStackId(stack)] === true) return true
    try {
        return stack.getItem().foodProperties != null
    } catch (error) {
        return false
    }
}

function sscIsWeaponForConsumable(stack) {
    return sscIsMeleeWeapon(stack) || sscIsGunStack(stack)
}

function sscClearPending(data) {
    if (data.getLong(SSC_KEYS.BLADE_PENDING) !== 0) data.putLong(SSC_KEYS.BLADE_PENDING, 0)
    if (data.getLong(SSC_KEYS.GUNBLADE_MELEE_PENDING) !== 0) data.putLong(SSC_KEYS.GUNBLADE_MELEE_PENDING, 0)
    if (data.getLong(SSC_KEYS.GUNBLADE_SHOT_PENDING) !== 0) {
        data.putLong(SSC_KEYS.GUNBLADE_SHOT_PENDING, 0)
        data.putInt(SSC_KEYS.GUNBLADE_SHOT_SLOT, -1)
        data.putString(SSC_KEYS.GUNBLADE_SHOT_GUN_ID, '')
    }
    if (data.getLong(SSC_KEYS.DICE_PENDING) !== 0) data.putLong(SSC_KEYS.DICE_PENDING, 0)
}

function sscApplyRhythmWatch(player, data, now) {
    let stacks = data.getInt(SSC_KEYS.RHYTHM_STACKS)
    let lastTick = data.getLong(SSC_KEYS.RHYTHM_LAST_TICK)
    if (lastTick > 0 && now >= lastTick && now - lastTick <= 60) {
        stacks = Math.min(5, stacks + 1)
    } else {
        stacks = 1
    }
    data.putInt(SSC_KEYS.RHYTHM_STACKS, stacks)
    data.putLong(SSC_KEYS.RHYTHM_LAST_TICK, now)
    let amplifier = Math.min(2, Math.floor((stacks - 1) / 2))
    sscApplyEffect(player, SSC_EFFECTS.SPEED, 80, amplifier)
    sscApplyEffect(player, SSC_EFFECTS.HASTE, 80, amplifier)
}

function sscApplyHighLowBox(player, data, previousSlot, currentSlot, now) {
    let from = Number(previousSlot)
    let to = Number(currentSlot)
    let lowToHigh = from >= 0 && from <= 2 && to >= 6 && to <= 8
    let highToLow = from >= 6 && from <= 8 && to >= 0 && to <= 2
    if (!lowToHigh && !highToLow) {
        data.putInt(SSC_KEYS.HIGH_LOW_STACKS, 0)
        data.putLong(SSC_KEYS.HIGH_LOW_LAST_TICK, 0)
        return
    }
    let stacks = data.getInt(SSC_KEYS.HIGH_LOW_STACKS)
    let lastTick = data.getLong(SSC_KEYS.HIGH_LOW_LAST_TICK)
    if (lastTick > 0 && now >= lastTick && now - lastTick <= 80 && stacks > 0) {
        stacks = Math.min(4, stacks + 1)
    } else {
        stacks = 1
    }
    data.putInt(SSC_KEYS.HIGH_LOW_STACKS, stacks)
    data.putLong(SSC_KEYS.HIGH_LOW_LAST_TICK, now)
    let jumpAmplifier = Math.min(2, Math.floor((stacks - 1) / 2))
    sscApplyEffect(player, SSC_EFFECTS.JUMP_BOOST, 100, jumpAmplifier)
    sscApplyEffect(player, SSC_EFFECTS.SPEED, 100, 0)
}

function sscApplyOddEvenHourglass(player, data, previousSlot, currentSlot, now) {
    let from = Number(previousSlot)
    let to = Number(currentSlot)
    if ((from % 2) === (to % 2)) {
        data.putInt(SSC_KEYS.ODD_EVEN_STACKS, 0)
        data.putLong(SSC_KEYS.ODD_EVEN_LAST_TICK, 0)
        return
    }
    let stacks = data.getInt(SSC_KEYS.ODD_EVEN_STACKS)
    let lastTick = data.getLong(SSC_KEYS.ODD_EVEN_LAST_TICK)
    if (lastTick > 0 && now >= lastTick && now - lastTick <= 60 && stacks > 0) {
        stacks = Math.min(4, stacks + 1)
    } else {
        stacks = 1
    }
    data.putInt(SSC_KEYS.ODD_EVEN_STACKS, stacks)
    data.putLong(SSC_KEYS.ODD_EVEN_LAST_TICK, now)
    if (stacks >= 2) {
        sscApplyEffect(player, SSC_EFFECTS.STRENGTH, 80, stacks >= 4 ? 1 : 0)
    }
}

function sscApplyWeaponCollector(player, data, currentStack, now) {
    if (!sscIsMeleeWeapon(currentStack) && !sscIsGunStack(currentStack)) return
    if (now < data.getLong(SSC_KEYS.COLLECTOR_COOLDOWN)) return

    let windowStart = data.getLong(SSC_KEYS.COLLECTOR_WINDOW_START)
    let seen = String(data.getString(SSC_KEYS.COLLECTOR_SEEN))
    if (windowStart <= 0 || now < windowStart || now - windowStart > 300) {
        seen = ''
        windowStart = now
    }

    let weaponId = sscGetStackId(currentStack)
    let entries = seen === '' ? [] : seen.split(',')
    let alreadySeen = false
    for (let index = 0; index < entries.length; index++) {
        if (entries[index] === weaponId) {
            alreadySeen = true
            break
        }
    }
    if (!alreadySeen) entries.push(weaponId)

    if (entries.length >= 5) {
        sscApplyEffect(player, SSC_EFFECTS.STRENGTH, 200, 0)
        sscApplyEffect(player, SSC_EFFECTS.SPEED, 200, 0)
        data.putString(SSC_KEYS.COLLECTOR_SEEN, '')
        data.putLong(SSC_KEYS.COLLECTOR_WINDOW_START, 0)
        data.putLong(SSC_KEYS.COLLECTOR_COOLDOWN, now + 600)
        return
    }
    data.putString(SSC_KEYS.COLLECTOR_SEEN, entries.join(','))
    data.putLong(SSC_KEYS.COLLECTOR_WINDOW_START, windowStart)
}

function sscTrySwapReload(player, currentStack, now, data) {
    if (GunItem == null || GunplayManager == null) return
    if (now < data.getLong(SSC_KEYS.SWAP_RELOAD_COOLDOWN)) return
    if (GunItem.isReloading(currentStack)) return
    let gunItem = currentStack.getItem()
    let capacity = gunItem.magazineCapacity()
    let magazine = GunItem.getMagazine(currentStack)
    if (capacity <= 0 || magazine == null || magazine.count() >= capacity) return
    if (!player.isCreative() && GunplayManager.countBullets(player) <= 0) return
    GunplayManager.attemptFinishReload(player, currentStack, 2)
    data.putLong(SSC_KEYS.SWAP_RELOAD_COOLDOWN, now + 60)
}

function sscConsumePendingBonus(attacker, data, key, curioId, now, bonus) {
    let until = data.getLong(key)
    if (until <= 0) return 0.0
    if (until < now) {
        data.putLong(key, 0)
        return 0.0
    }
    if (!sscHasCurio(attacker, curioId)) return 0.0
    data.putLong(key, 0)
    return bonus
}

global.slotSwapCuriosOnSelectedSlotChange = function (event) {
    try {
        if (event == null) return
        let player = event.getPlayer()
        if (player == null || player.level == null || player.level.isClientSide()) return
        let previousSlot = event.getPreviousSlot()
        let currentSlot = event.getCurrentSlot()
        if (previousSlot === currentSlot) return

        let previousStack = event.getPreviousItemStack()
        let currentStack = event.getCurrentItemStack()
        let data = player.persistentData
        let now = Number(player.level.getTime())
        sscClearPending(data)

        let worn = sscGetWornCurioIds(player)
        let hasTrackedCurio = false
        for (let key in worn) {
            if (SSC_TRACKED_IDS[key] === true) {
                hasTrackedCurio = true
                break
            }
        }
        if (!hasTrackedCurio) return

        let previousId = sscGetStackId(previousStack)
        let currentId = sscGetStackId(currentStack)
        let previousMelee = sscIsMeleeWeapon(previousStack)
        let currentMelee = sscIsMeleeWeapon(currentStack)
        let previousGun = sscIsGunStack(previousStack)
        let currentGun = sscIsGunStack(currentStack)

        if (worn[SSC_BLADE_PENDANT_ID] === true && previousMelee && currentMelee && previousId !== currentId) {
            if (now >= data.getLong(SSC_KEYS.BLADE_COOLDOWN)) {
                data.putLong(SSC_KEYS.BLADE_PENDING, now + 100)
                data.putLong(SSC_KEYS.BLADE_COOLDOWN, now + 40)
            }
        }

        if (worn[SSC_GUN_BLADE_BADGE_ID] === true) {
            if (previousMelee && currentGun) {
                if (now >= data.getLong(SSC_KEYS.GUNBLADE_COOLDOWN)) {
                    data.putLong(SSC_KEYS.GUNBLADE_SHOT_PENDING, now + 100)
                    data.putInt(SSC_KEYS.GUNBLADE_SHOT_SLOT, Number(currentSlot))
                    data.putString(SSC_KEYS.GUNBLADE_SHOT_GUN_ID, currentId)
                    data.putLong(SSC_KEYS.GUNBLADE_COOLDOWN, now + 60)
                }
            } else if (previousGun && currentMelee) {
                if (now >= data.getLong(SSC_KEYS.GUNBLADE_COOLDOWN)) {
                    data.putLong(SSC_KEYS.GUNBLADE_MELEE_PENDING, now + 100)
                    data.putLong(SSC_KEYS.GUNBLADE_COOLDOWN, now + 60)
                }
            }
        }

        if (worn[SSC_RHYTHM_WATCH_ID] === true) {
            sscApplyRhythmWatch(player, data, now)
        }

        if (worn[SSC_HIGH_LOW_BOX_ID] === true) {
            sscApplyHighLowBox(player, data, previousSlot, currentSlot, now)
        }

        if (worn[SSC_ODD_EVEN_HOURGLASS_ID] === true) {
            sscApplyOddEvenHourglass(player, data, previousSlot, currentSlot, now)
        }

        if (worn[SSC_EMPTY_HAND_DICE_ID] === true) {
            if (!previousStack.isEmpty() && currentStack.isEmpty()) {
                if (now >= data.getLong(SSC_KEYS.DICE_COOLDOWN)) {
                    sscApplyEffect(player, SSC_EFFECTS.INVISIBILITY, 40, 0)
                    sscApplyEffect(player, SSC_EFFECTS.SPEED, 40, 0)
                    data.putLong(SSC_KEYS.DICE_COOLDOWN, now + 120)
                }
            } else if (previousStack.isEmpty() && currentMelee) {
                if (now >= data.getLong(SSC_KEYS.DICE_COOLDOWN)) {
                    data.putLong(SSC_KEYS.DICE_PENDING, now + 100)
                    data.putLong(SSC_KEYS.DICE_COOLDOWN, now + 120)
                }
            }
        }

        if (worn[SSC_TOOL_ROTATION_BUTTON_ID] === true && sscIsTool(previousStack) && sscIsTool(currentStack) && previousId !== currentId) {
            if (now >= data.getLong(SSC_KEYS.TOOL_COOLDOWN)) {
                sscApplyEffect(player, SSC_EFFECTS.HASTE, 100, 0)
                data.putLong(SSC_KEYS.TOOL_COOLDOWN, now + 60)
            }
        }

        if (worn[SSC_CONSUMABLE_VIAL_ID] === true && sscIsConsumable(previousStack) && sscIsWeaponForConsumable(currentStack)) {
            if (now >= data.getLong(SSC_KEYS.CONSUMABLE_COOLDOWN)) {
                sscApplyEffect(player, SSC_EFFECTS.REGENERATION, 60, 0)
                sscApplyEffect(player, SSC_EFFECTS.SPEED, 60, 0)
                data.putLong(SSC_KEYS.CONSUMABLE_COOLDOWN, now + 120)
            }
        }

        if (worn[SSC_WEAPON_CASE_ID] === true) {
            sscApplyWeaponCollector(player, data, currentStack, now)
        }

        if (worn[SSC_SWAP_RELOAD_LATCH_ID] === true && currentGun) {
            sscTrySwapReload(player, currentStack, now, data)
        }
    } catch (error) {
        console.log('[切槽饰品] 处理栏位切换失败: ' + error)
    }
}

global.slotSwapCuriosOnLivingHurt = function (event) {
    try {
        if (event == null) return
        let source = event.getSource()
        if (source == null) return
        let attacker = source.getEntity()
        let direct = source.getDirectEntity()
        if (attacker == null || attacker.level == null || attacker.level.isClientSide()) return
        if (!attacker.isPlayer()) return
        if (direct == null || direct.getId() !== attacker.getId()) return

        let data = attacker.persistentData
        let now = Number(attacker.level.getTime())
        let bonus = 0.0
        bonus += sscConsumePendingBonus(attacker, data, SSC_KEYS.BLADE_PENDING, SSC_BLADE_PENDANT_ID, now, 0.30)
        bonus += sscConsumePendingBonus(attacker, data, SSC_KEYS.GUNBLADE_MELEE_PENDING, SSC_GUN_BLADE_BADGE_ID, now, 0.25)
        bonus += sscConsumePendingBonus(attacker, data, SSC_KEYS.DICE_PENDING, SSC_EMPTY_HAND_DICE_ID, now, 0.35)
        if (bonus > 0.0) {
            event.setAmount(event.getAmount() * (1.0 + bonus))
        }
    } catch (error) {
        console.log('[切槽饰品] 处理近战命中失败: ' + error)
    }
}

global.slotSwapCuriosOnGunShot = function (event) {
    try {
        if (event == null) return
        let shooter = event.getEntity()
        if (shooter == null || !shooter.isPlayer() || shooter.level == null || shooter.level.isClientSide()) return
        let data = shooter.persistentData
        let until = data.getLong(SSC_KEYS.GUNBLADE_SHOT_PENDING)
        if (until <= 0) return
        let now = Number(shooter.level.getTime())
        if (until < now) {
            data.putLong(SSC_KEYS.GUNBLADE_SHOT_PENDING, 0)
            return
        }
        if (!sscHasCurio(shooter, SSC_GUN_BLADE_BADGE_ID)) return

        let shotProfile = event.getShotProfile()
        if (shotProfile == null) return
        let firedStack = shotProfile.itemStack()
        if (!sscIsGunStack(firedStack)) return
        if (sscGetStackId(firedStack) !== String(data.getString(SSC_KEYS.GUNBLADE_SHOT_GUN_ID))) return
        if (sscGetSelectedSlot(shooter) !== data.getInt(SSC_KEYS.GUNBLADE_SHOT_SLOT)) return

        let gunItem = firedStack.getItem()
        let capacity = gunItem.magazineCapacity()
        let magazine = GunItem.getMagazine(firedStack)
        if (magazine != null && capacity > 0 && magazine.count() < capacity) {
            GunItem.setMagazine(firedStack, magazine.with(Math.min(capacity, magazine.count() + 1)))
        }
        sscApplyEffect(shooter, SSC_EFFECTS.SPEED, 60, 0)
        data.putLong(SSC_KEYS.GUNBLADE_SHOT_PENDING, 0)
        data.putInt(SSC_KEYS.GUNBLADE_SHOT_SLOT, -1)
        data.putString(SSC_KEYS.GUNBLADE_SHOT_GUN_ID, '')
    } catch (error) {
        console.log('[切槽饰品] 处理枪刃连携开火失败: ' + error)
    }
}
