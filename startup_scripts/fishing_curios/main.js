// priority: 300
// ==========================================
// 🎣 钓鱼饰品：Stardew 属性护符 + Tide 捕获护符 + Tide 原生信息工具佩戴化
// ==========================================
// A 类：Stardew 小游戏属性，纯 AttributeModifier，进入小游戏时由 mod 自动读取。
// B 类：Stardew 事件护符，逻辑在 server_scripts/fishing_curios/main.js。
// C 类：Tide 捕获后额外抽鱼，逻辑在 server_scripts/fishing_curios/main.js。
// D 类：Tide 原生信息工具（月相历/天气收音机等）通过 Curios 能力 + charm 标签变成饰品。

const FISHING_CURIOS_DEFINITIONS = [
    // A. Stardew 纯属性护符
    {
        id: 'rainbow:cork_charm',
        name: '软木护符',
        texture: 'stardew_fishing:item/cork_bobber',
        rarity: 'rare',
        attribute: 'stardew_fishing:bar_size',
        amount: 6,
        operation: 'addition'
    },
    {
        id: 'rainbow:trap_charm',
        name: '陷阱护符',
        texture: 'stardew_fishing:item/trap_bobber',
        rarity: 'rare',
        attribute: 'stardew_fishing:line_strength',
        amount: 0.15,
        operation: 'addition'
    },
    {
        id: 'rainbow:treasure_charm',
        name: '宝藏护符',
        texture: 'stardew_fishing:item/treasure_bobber',
        rarity: 'rare',
        attribute: 'stardew_fishing:treasure_chance_bonus',
        amount: 0.04,
        operation: 'addition'
    },
    {
        id: 'rainbow:golden_hook_charm',
        name: '金钩护符',
        texture: 'tide:item/golden_fishing_bobber',
        rarity: 'epic',
        attribute: 'stardew_fishing:golden_chest_bonus',
        amount: 0.015,
        operation: 'addition'
    },
    {
        id: 'rainbow:angler_medal',
        name: '渔夫勋章',
        texture: 'stardew_fishing:item/quality_bobber',
        rarity: 'rare',
        attribute: 'stardew_fishing:exp_multiplier',
        amount: 0.25,
        operation: 'addition'
    },
    // B. Stardew 事件护符
    {
        id: 'rainbow:patience_charm',
        name: '耐心护符',
        texture: 'tide:item/lunar_calendar',
        rarity: 'rare'
    },
    {
        id: 'rainbow:precision_charm',
        name: '精准护符',
        texture: 'tide:item/fish_finder',
        rarity: 'epic'
    },
    {
        id: 'rainbow:combo_charm',
        name: '连击护符',
        texture: 'tide:item/golden_line',
        rarity: 'epic'
    },
    {
        id: 'rainbow:legendary_hunter_charm',
        name: '传说猎人护符',
        texture: 'tide:item/pearl_fishing_bobber',
        rarity: 'epic'
    },
    {
        id: 'rainbow:chest_magnet_charm',
        name: '宝箱磁铁',
        texture: 'tide:item/nautilus_fishing_bobber',
        rarity: 'epic'
    },
    {
        id: 'rainbow:sonar_charm',
        name: '声呐护符',
        texture: 'stardew_fishing:item/sonar_bobber',
        rarity: 'rare'
    },
    // C. Tide 捕获后额外抽鱼 / 图鉴 / 放生
    {
        id: 'rainbow:tide_heart',
        name: '潮汐之心',
        texture: 'tide:item/heart_fishing_bobber',
        rarity: 'epic'
    },
    {
        id: 'rainbow:lunar_pendant',
        name: '月相坠饰',
        texture: 'tide:item/lunar_calendar',
        rarity: 'rare'
    },
    {
        id: 'rainbow:magma_pendant',
        name: '熔脉坠饰',
        texture: 'tide:item/blazing_fishing_rod',
        rarity: 'rare'
    },
    {
        id: 'rainbow:abyss_compass',
        name: '深渊罗盘',
        texture: 'tide:item/echo_fishing_bobber',
        rarity: 'epic'
    },
    {
        id: 'rainbow:storm_bell',
        name: '风暴铃',
        texture: 'tide:item/weather_radio',
        rarity: 'rare'
    },
    {
        id: 'rainbow:bait_pouch',
        name: '鱼饵袋',
        texture: 'tide:item/bait',
        rarity: 'rare'
    },
    {
        id: 'rainbow:journal_scholar',
        name: '图鉴学者徽章',
        texture: 'tide:item/fishing_journal',
        rarity: 'epic'
    },
    {
        id: 'rainbow:release_charm',
        name: '放生护符',
        texture: 'tide:item/fish_slice',
        rarity: 'rare'
    }
]

// Tide 原生信息工具：本身带 information HUD，挂上 Curios 能力后即可放进 charm 槽。
const FISHING_CURIOS_INFO_TOOL_IDS = [
    'tide:pocket_watch',
    'tide:lunar_calendar',
    'tide:depth_meter',
    'tide:climate_gauge',
    'tide:weather_radio',
    'tide:fish_finder'
]

// 同一件饰品只允许佩戴一份，避免属性叠加；异常时放行，交给 Curios 自身兜底。
function fishingCuriosCanEquip(slotContext, itemId) {
    let entity = slotContext.entity()
    if (entity == null) return false
    try {
        return !CuriosApi.getCuriosHelper().findEquippedCurio(Item.of(itemId), entity).isPresent()
    } catch (error) {
        console.log('[钓鱼饰品] 检查重复佩戴失败: ' + error)
        return true
    }
}

StartupEvents.registry('item', event => {
    for (let i = 0; i < FISHING_CURIOS_DEFINITIONS.length; i++) {
        let definition = FISHING_CURIOS_DEFINITIONS[i]
        let builder = event.create(definition.id)
            .displayName(definition.name)
            .rarity(definition.rarity)
            .maxStackSize(1)
            .texture(definition.texture)
            .tag('curios:charm')

        let capability = CuriosJSCapabilityBuilder.create()
            .canUnequip(canUnequipNotOnCooldown)
            .canEquip((slotContext, stack) => fishingCuriosCanEquip(slotContext, definition.id))

        // A 类：属性护符；B/C 类没有 attribute，只走 server_scripts 事件。
        if (definition.attribute != null) {
            capability.addAttribute(
                definition.attribute,
                definition.id.split(':')[1],
                definition.amount,
                definition.operation
            )
        }
        builder.attachCuriosCapability(capability)
    }
})

// D 类：Tide 原生信息工具没有 Curios 能力，补挂后才可放入 charm 槽。
ItemEvents.modification(event => {
    for (let i = 0; i < FISHING_CURIOS_INFO_TOOL_IDS.length; i++) {
        let itemId = FISHING_CURIOS_INFO_TOOL_IDS[i]
        try {
            event.modify(itemId, item => {
                item.attachCuriosCapability(
                    CuriosJSCapabilityBuilder.create()
                        .canUnequip(canUnequipNotOnCooldown)
                )
            })
        } catch (error) {
            console.log('[钓鱼饰品] 信息工具挂 Curios 能力失败 ' + itemId + ': ' + error)
        }
    }
})
