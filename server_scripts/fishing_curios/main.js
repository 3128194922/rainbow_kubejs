// priority: 400
// ==========================================
// 🎣 钓鱼饰品事件层
// A/B：Stardew 属性与事件护符；C：Tide 捕获后额外抽鱼；D 的原生信息工具只做佩戴化。
// ==========================================

const FISHING_CURIOS_TIDE_CHARGE_KEY = 'FishingCuriosTideCharge'
const FISHING_CURIOS_COMBO_KEY = 'FishingCuriosCombo'
const FISHING_CURIOS_MAGNET_KEY = 'FishingCuriosMagnet'
const FISHING_CURIOS_BAIT_KEY = 'FishingCuriosBaitCount'
const FISHING_CURIOS_KNOWN_KEY = 'FishingCuriosKnownFish'
const FISHING_CURIOS_PRECISION_KEY = 'FishingCuriosPrecision'
const FISHING_CURIOS_LEGENDARY_KEY = 'FishingCuriosLegendary'
const FISHING_CURIOS_LAST_CATCH_KEY = 'FishingCuriosLastCatchTick'
const FISHING_CURIOS_SYNC_CHANNEL = 'fishing_curios_state'
const FISHING_CURIOS_LEGENDARY_TAG = TagKey.create(
    Registries.ITEM,
    new ResourceLocation('stardew_fishing', 'legendary_fish')
)
const FISHING_CURIOS_BAIT_IDS = [
    'tide:bait',
    'tide:lucky_bait',
    'tide:magnetic_bait',
    'tide:abyss_bait',
    'tide:incandescent_bait'
]
const FISHING_CURIOS_LEGENDARY_IDS = [
    'stardew_fishing:goliath_grouper',
    'stardew_fishing:vampire_payara',
    'stardew_fishing:golden_snook',
    'stardew_fishing:sabretoothed_tigerfish',
    'stardew_fishing:chromatic_arapaima',
    'stardew_fishing:cyclops_mahimahi',
    'stardew_fishing:storm_tarpon',
    'stardew_fishing:blazing_oarfish',
    'stardew_fishing:crystalline_snakehead',
    'stardew_fishing:demon_gar'
]
// 只有这些饰品需要显示计数；每 10 秒检查一次，避免 tooltip 在 /reload 后长期停在 0。
const FISHING_CURIOS_STATEFUL_IDS = [
    'rainbow:precision_charm',
    'rainbow:combo_charm',
    'rainbow:chest_magnet_charm',
    'rainbow:tide_heart',
    'rainbow:bait_pouch',
    'rainbow:journal_scholar'
]

function fishingCuriosIsServer(player) {
    if (player == null) return false
    let level = player.level
    if (level == null) return false
    return !level.isClientSide()
}

function fishingCuriosHas(player, itemId) {
    if (player == null) return false
    try {
        return hasCurios(player, itemId)
    } catch (error) {
        console.log('[钓鱼饰品] 读取饰品失败 ' + itemId + ': ' + error)
        return false
    }
}

// 只有 Tide 钓竿的 HookAccessor 才能拿到 context；Stardew 自己抛的钩会返回 null。
function fishingCuriosGetTideContext(player) {
    if (TideHookAccessorClass == null) return null
    try {
        let hook = TideHookAccessorClass.getHook(player)
        if (hook == null) return null
        return hook.getContext()
    } catch (error) {
        console.log('[钓鱼饰品] 读取 Tide 钓鱼上下文失败: ' + error)
        return null
    }
}

// 调用 Tide 自己的选鱼器再抽一次，避免自己维护鱼池和权重。
function fishingCuriosBonusRoll(player, context, chance, label) {
    if (context == null) return false
    if (Math.random() >= chance) return false
    if (TideModClass == null) return false
    if (TideModClass.FISHING_MANAGER == null) return false

    try {
        let result = TideModClass.FISHING_MANAGER.selectCatch(context)
        if (result == null || result.isEmpty()) return false
        let items = result.items()
        if (items == null || items.isEmpty()) return false

        for (let i = 0; i < items.size(); i++) {
            let stack = items.get(i)
            if (stack == null || stack.isEmpty()) continue
            player.give(stack)
        }
        // 单次触发结果只需当前查看，使用状态栏提示并保留简短原因。
        global.curioStatus(player, Text.aqua('[钓鱼饰品] ' + label + '已触发 · 额外获得一钓'))
        console.log('[钓鱼饰品] ' + player.name.string + ' 触发 ' + label)
        return true
    } catch (error) {
        console.log('[钓鱼饰品] ' + label + ' 额外抽鱼失败: ' + error)
        return false
    }
}

function fishingCuriosRarityTier(stack) {
    if (stack == null || stack.isEmpty()) return 0
    if (TideFishDataClass == null) return 0
    try {
        let dataOptional = TideFishDataClass.get(stack)
        if (dataOptional == null || !dataOptional.isPresent()) return 0
        let data = dataOptional.get()
        if (data == null) return 0
        let profile = data.profile()
        if (profile == null) return 0
        let rarity = profile.rarity()
        if (rarity == null) return 0
        let key = rarity.getKey()
        if (key == 'legendary') return 10
        if (key == 'very_rare') return 5
        if (key == 'rare') return 3
        if (key == 'uncommon') return 2
        if (key == 'common') return 1
    } catch (error) {
        console.log('[钓鱼饰品] 读取鱼类稀有度失败: ' + error)
    }
    return 0
}

function fishingCuriosIsLegendaryFish(stack) {
    if (stack == null || stack.isEmpty()) return false
    try {
        if (stack.is(FISHING_CURIOS_LEGENDARY_TAG)) return true
    } catch (tagError) {
        // KubeJS 的 ItemStack 包装在部分版本没有暴露 is(TagKey)，走 ID 兜底。
    }
    return FISHING_CURIOS_LEGENDARY_IDS.indexOf(String(stack.id)) >= 0
}

// 用玩家自己的逗号分隔列表记录已见鱼，避免 ItemFishedEvent 触发时图鉴已经写入。
function fishingCuriosIsNewFish(player, stack) {
    if (stack == null || stack.isEmpty()) return false
    let fishId = String(stack.id)
    if (fishId.length == 0) return false
    let knownText = player.persistentData.getString(FISHING_CURIOS_KNOWN_KEY)
    let known = knownText.length == 0 ? [] : knownText.split(',')
    if (known.indexOf(fishId) >= 0) return false
    known.push(fishId)
    player.persistentData.putString(FISHING_CURIOS_KNOWN_KEY, known.join(','))
    return true
}

function fishingCuriosGiveBait(player) {
    let index = Math.floor(Math.random() * FISHING_CURIOS_BAIT_IDS.length)
    let baitId = FISHING_CURIOS_BAIT_IDS[index]
    player.give(Item.of(baitId, 1))
    global.curioStatus(player, Text.green('[钓鱼饰品] 鱼饵袋已返还 1 个 ' + baitId))
}

// 把玩家级计数同步给客户端，tooltip 才能显示“当前层数/进度”而不是只有静态说明。
function fishingCuriosSyncState(player) {
    if (player == null) return
    try {
        let data = player.persistentData
        let knownText = data.getString(FISHING_CURIOS_KNOWN_KEY)
        let knownCount = 0
        if (knownText.length > 0) {
            let knownList = knownText.split(',')
            for (let i = 0; i < knownList.length; i++) {
                if (knownList[i].length > 0) knownCount++
            }
        }
        player.sendData(FISHING_CURIOS_SYNC_CHANNEL, {
            tideCharge: data.getInt(FISHING_CURIOS_TIDE_CHARGE_KEY),
            combo: data.getInt(FISHING_CURIOS_COMBO_KEY),
            magnet: data.getInt(FISHING_CURIOS_MAGNET_KEY),
            bait: data.getInt(FISHING_CURIOS_BAIT_KEY),
            known: knownCount,
            precision: data.getBoolean(FISHING_CURIOS_PRECISION_KEY)
        })
    } catch (error) {
        console.log('[钓鱼饰品] 同步 tooltip 状态失败: ' + error)
    }
}

function fishingCuriosHandleTideCatch(player, context, drops) {
    let hasTideHeart = fishingCuriosHas(player, 'rainbow:tide_heart')
    let hasLunarPendant = fishingCuriosHas(player, 'rainbow:lunar_pendant')
    let hasMagmaPendant = fishingCuriosHas(player, 'rainbow:magma_pendant')
    let hasAbyssCompass = fishingCuriosHas(player, 'rainbow:abyss_compass')
    let hasStormBell = fishingCuriosHas(player, 'rainbow:storm_bell')
    let hasBaitPouch = fishingCuriosHas(player, 'rainbow:bait_pouch')
    let hasJournalScholar = fishingCuriosHas(player, 'rainbow:journal_scholar')

    if (!hasTideHeart && !hasLunarPendant && !hasMagmaPendant && !hasAbyssCompass
        && !hasStormBell && !hasBaitPouch && !hasJournalScholar) {
        return
    }

    // 潮汐之心：按稀有度积攒，满 20 点额外一钓。
    if (hasTideHeart) {
        let charge = player.persistentData.getInt(FISHING_CURIOS_TIDE_CHARGE_KEY)
        for (let i = 0; i < drops.size(); i++) {
            charge += fishingCuriosRarityTier(drops.get(i))
        }
        if (charge >= 20) {
            charge = 0
            fishingCuriosBonusRoll(player, context, 1.0, '潮汐之心')
        }
        player.persistentData.putInt(FISHING_CURIOS_TIDE_CHARGE_KEY, charge)
    }

    // 图鉴学者：第一次见到某条鱼时给小额奖励。
    if (hasJournalScholar) {
        for (let i = 0; i < drops.size(); i++) {
            let stack = drops.get(i)
            if (fishingCuriosRarityTier(stack) <= 0) continue
            if (!fishingCuriosIsNewFish(player, stack)) continue
            player.give(Item.of('minecraft:emerald', 1))
            player.giveExperiencePoints(3)
            global.curioStatus(player, Text.green('[钓鱼饰品] 图鉴已新增 · ' + stack.getHoverName().getString()))
        }
    }

    // 月相坠饰：满月/新月概率最高，其余月相只保留小额机会。
    if (hasLunarPendant && context != null) {
        let moonPhase = context.moonPhase()
        let chance = (moonPhase == 0 || moonPhase == 4) ? 0.12 : 0.03
        fishingCuriosBonusRoll(player, context, chance, '月相坠饰')
    }

    // 熔脉坠饰：Tide 的熔岩水域额外一钓；context 缺失时用玩家是否在熔岩里兜底。
    if (hasMagmaPendant) {
        let inLava = context != null && String(context.medium()).indexOf('lava') >= 0
        if (!inLava) inLava = player.isInLava()
        if (inLava) fishingCuriosBonusRoll(player, context, 0.15, '熔脉坠饰')
    }

    // 深渊罗盘：虚空水域或末地额外一钓。
    if (hasAbyssCompass && context != null) {
        let medium = String(context.medium())
        let dimension = String(context.dimension())
        let isAbyss = medium.indexOf('void') >= 0 || dimension.indexOf('the_end') >= 0
        if (isAbyss) fishingCuriosBonusRoll(player, context, 0.12, '深渊罗盘')
    }

    // 风暴铃：雨天/雷暴额外一钓。
    if (hasStormBell) {
        if (player.level.isThundering()) {
            fishingCuriosBonusRoll(player, context, 0.15, '风暴铃')
        } else if (player.level.isRaining()) {
            fishingCuriosBonusRoll(player, context, 0.08, '风暴铃')
        }
    }

    // 鱼饵袋：每 5 次 Tide 捕获返还 1 个鱼饵。
    if (hasBaitPouch) {
        let count = player.persistentData.getInt(FISHING_CURIOS_BAIT_KEY) + 1
        if (count >= 5) {
            count = 0
            fishingCuriosGiveBait(player)
        }
        player.persistentData.putInt(FISHING_CURIOS_BAIT_KEY, count)
    }

    fishingCuriosSyncState(player)
}

global.fishingCuriosOnItemFished = function(event) {
    try {
        let player = event.getEntity()
        if (!fishingCuriosIsServer(player)) return

        // 只处理 Tide 自己的钓竿；Stardew 的 ItemFishedEvent 没有 Tide context。
        let context = fishingCuriosGetTideContext(player)
        if (context == null) return

        let drops = event.getDrops()
        if (drops == null || drops.isEmpty()) return

        // Tide 与 Stardew 兼容层可能对同一次收竿各发一次事件，同 tick 只结算一次。
        let now = player.level.getTime()
        if (player.persistentData.getLong(FISHING_CURIOS_LAST_CATCH_KEY) == now) return
        player.persistentData.putLong(FISHING_CURIOS_LAST_CATCH_KEY, now)

        fishingCuriosHandleTideCatch(player, context, drops)
    } catch (error) {
        console.log('[钓鱼饰品] Tide 捕获事件处理失败: ' + error)
    }
}

// Stardew 小游戏开始时：耐心/连击/宝箱磁铁/传说猎人/声呐。
global.fishingCuriosOnStardewStarted = function(event) {
    try {
        let player = event.getPlayer()
        if (!fishingCuriosIsServer(player)) return

        if (fishingCuriosHas(player, 'rainbow:patience_charm')) {
            event.setIdleTime(event.getIdleTime() + 10)
            event.setTopSpeed(event.getTopSpeed() * 0.92)
        }

        if (fishingCuriosHas(player, 'rainbow:combo_charm')) {
            let streak = player.persistentData.getInt(FISHING_CURIOS_COMBO_KEY)
            if (streak > 5) streak = 5
            if (streak > 0) {
                event.setTreasureChanceBonus(event.getTreasureChanceBonus() + streak * 0.01)
                event.setGoldenChanceBonus(event.getGoldenChanceBonus() + streak * 0.005)
            }
        }

        if (fishingCuriosHas(player, 'rainbow:chest_magnet_charm')) {
            let count = player.persistentData.getInt(FISHING_CURIOS_MAGNET_KEY)
            if (count >= 20) {
                event.setForcedTreasureChest(true)
                player.persistentData.putInt(FISHING_CURIOS_MAGNET_KEY, 0)
                global.curioStatus(player, Text.gold('[钓鱼饰品] 宝箱磁铁已触发 · 本次必出宝箱'))
            }
        }

        let fish = event.getFish()
        if (fish != null && !fish.isEmpty()) {
            let isLegendary = fishingCuriosIsLegendaryFish(fish)

            if (isLegendary && fishingCuriosHas(player, 'rainbow:legendary_hunter_charm')) {
                event.setBarSize(event.getBarSize() + 8)
                event.setTopSpeed(event.getTopSpeed() * 0.85)
                player.persistentData.putBoolean(FISHING_CURIOS_LEGENDARY_KEY, true)
                global.curioStatus(player, Text.gold('[钓鱼饰品] 传说猎人已触发 · 钓鱼条已加宽'))
            } else {
                player.persistentData.putBoolean(FISHING_CURIOS_LEGENDARY_KEY, false)
            }

            if (fishingCuriosHas(player, 'rainbow:sonar_charm')) {
                global.curioStatus(player, Text.aqua('[钓鱼饰品] 声呐 · 上钩的是 '
                    + fish.getHoverName().getString()))
            }
        }
    } catch (error) {
        console.log('[钓鱼饰品] Stardew 开始事件处理失败: ' + error)
    }
}

// Stardew 小游戏结束：连击累计、精准/传说奖励标记、宝箱磁铁计数。
global.fishingCuriosOnStardewEnded = function(event) {
    try {
        let player = event.getPlayer()
        if (!fishingCuriosIsServer(player)) return
        let success = event.wasSuccessful()

        if (!success) {
            player.persistentData.putBoolean(FISHING_CURIOS_LEGENDARY_KEY, false)
        }

        if (fishingCuriosHas(player, 'rainbow:combo_charm')) {
            let streak = player.persistentData.getInt(FISHING_CURIOS_COMBO_KEY)
            streak = success ? streak + 1 : 0
            player.persistentData.putInt(FISHING_CURIOS_COMBO_KEY, streak)
        }

        if (fishingCuriosHas(player, 'rainbow:chest_magnet_charm') && success) {
            let count = player.persistentData.getInt(FISHING_CURIOS_MAGNET_KEY) + 1
            player.persistentData.putInt(FISHING_CURIOS_MAGNET_KEY, count)
        }

        if (success && event.getAccuracy() >= 0.9
            && fishingCuriosHas(player, 'rainbow:precision_charm')) {
            player.persistentData.putBoolean(FISHING_CURIOS_PRECISION_KEY, true)
        }

        fishingCuriosSyncState(player)
    } catch (error) {
        console.log('[钓鱼饰品] Stardew 结束事件处理失败: ' + error)
    }
}

// Stardew 奖励列表：精准/传说奖励在这里加入，保证走原版奖励发放链路。
global.fishingCuriosOnStardewModifyRewards = function(event) {
    try {
        let player = event.getPlayer()
        if (!fishingCuriosIsServer(player)) return
        let rewards = event.getRewards()
        if (rewards == null) return

        if (player.persistentData.getBoolean(FISHING_CURIOS_PRECISION_KEY)) {
            player.persistentData.putBoolean(FISHING_CURIOS_PRECISION_KEY, false)
            rewards.add(Item.of('minecraft:emerald', 2))
            global.curioStatus(player, Text.green('[钓鱼饰品] 精准护符已触发 · 额外获得 2 个绿宝石'))
        }

        if (player.persistentData.getBoolean(FISHING_CURIOS_LEGENDARY_KEY)) {
            player.persistentData.putBoolean(FISHING_CURIOS_LEGENDARY_KEY, false)
            rewards.add(Item.of('minecraft:diamond', 1))
            global.curioStatus(player, Text.gold('[钓鱼饰品] 传说猎人已结算 · 额外获得 1 个钻石'))
        }

        fishingCuriosSyncState(player)
    } catch (error) {
        console.log('[钓鱼饰品] Stardew 奖励事件处理失败: ' + error)
    }
}

// 放生护符：潜行右键 Tide 鱼，消耗一条鱼换经验，佩戴护符时收益更高。
ItemEvents.rightClicked(event => {
    try {
        let player = event.player
        if (!fishingCuriosIsServer(player)) return
        if (!player.isCrouching()) return
        if (TideFishDataClass == null) return

        let stack = event.item
        if (stack == null || stack.isEmpty()) return
        let dataOptional = TideFishDataClass.get(stack)
        if (dataOptional == null || !dataOptional.isPresent()) return

        let fishName = stack.getHoverName().getString()
        let hasReleaseCharm = fishingCuriosHas(player, 'rainbow:release_charm')
        stack.shrink(1)
        player.giveExperiencePoints(hasReleaseCharm ? 8 : 3)
        if (hasReleaseCharm && Math.random() < 0.25) {
            player.give(Item.of('tide:bait', 1))
        }
        global.curioStatus(player, Text.green('[钓鱼饰品] 已放生 ' + fishName
            + (hasReleaseCharm ? ' · 获得 8 点经验' : ' · 获得 3 点经验')))
        event.cancel()
    } catch (error) {
        console.log('[钓鱼饰品] 放生处理失败: ' + error)
    }
})

// 登录时先同步一次，避免 tooltip 在第一次钓鱼前一直显示 0。
PlayerEvents.loggedIn(event => {
    try {
        fishingCuriosSyncState(event.player)
    } catch (error) {
        console.log('[钓鱼饰品] 登录同步失败: ' + error)
    }
})

// 低频兜底同步：只对佩戴了有计数饰品且 10 秒节流到的玩家发包。
PlayerEvents.tick(event => {
    let player = event.player
    if (!fishingCuriosIsServer(player)) return
    if (!everyTicks(player, 200)) return
    global.perfTime('fishing_curios-playerTick', () => {
        let hasStateful = false
        for (let i = 0; i < FISHING_CURIOS_STATEFUL_IDS.length; i++) {
            if (fishingCuriosHas(player, FISHING_CURIOS_STATEFUL_IDS[i])) {
                hasStateful = true
                break
            }
        }
        if (hasStateful) fishingCuriosSyncState(player)
    })
})
