// priority: 700
// 冒险饰品：11 件 RunicLib 药水效果主题 Curios
// 贴图文件名与物品路径同名，资源位于 assets/rainbow/textures/item/。

const ADVENTURE_CURIOS = [
    { id: 'rainbow:tidewalker', name: '潮汐行者', texture: 'rainbow:item/tidewalker', rarity: 'rare', slot: 'curios:charm', tick: true },
    { id: 'rainbow:lava_walker_emblem', name: '熔岩行者徽记', texture: 'rainbow:item/lava_walker_emblem', rarity: 'epic', slot: 'curios:charm', tick: true },
    { id: 'rainbow:witch_hunters_lens', name: '猎巫透镜', texture: 'rainbow:item/witch_hunters_lens', rarity: 'rare', slot: 'curios:head', tick: true },
    { id: 'rainbow:homeward_compass', name: '归乡罗盘', texture: 'rainbow:item/homeward_compass', rarity: 'rare', slot: 'curios:charm', tick: false },
    { id: 'rainbow:stasis_hourglass', name: '时滞沙漏', texture: 'rainbow:item/stasis_hourglass', rarity: 'epic', slot: 'curios:charm', tick: false },
    { id: 'rainbow:haste_hourglass', name: '疾时沙漏', texture: 'rainbow:item/haste_hourglass', rarity: 'rare', slot: 'curios:charm', tick: false },
    { id: 'rainbow:ember_heart', name: '余烬之心', texture: 'rainbow:item/ember_heart', rarity: 'epic', slot: 'curios:charm', tick: true },
    { id: 'rainbow:bloodletting_fang', name: '放血獠牙', texture: 'rainbow:item/bloodletting_fang', rarity: 'rare', slot: 'curios:charm', tick: false },
    { id: 'rainbow:viper_fang', name: '蝰蛇獠牙', texture: 'rainbow:item/viper_fang', rarity: 'rare', slot: 'curios:charm', tick: false },
    { id: 'rainbow:spleen_spike', name: '裂脾钉', texture: 'rainbow:item/spleen_spike', rarity: 'epic', slot: 'curios:charm', tick: false },
    { id: 'rainbow:vengeance_crown', name: '复仇棘冠', texture: 'rainbow:item/vengeance_crown', rarity: 'epic', slot: 'curios:head', tick: false }
]

function adventureCurioCanEquip(slotContext, stack) {
    try {
        let entity = slotContext.entity()
        if (entity == null) return false
        return !hasCurios(entity, String(stack.id))
    } catch (e) {
        console.log('[冒险饰品] 检查佩戴条件失败: ' + e)
        return false
    }
}

// 启动脚本只暴露分发壳，服务端逻辑由 server_scripts/adventure_curios/main.js 注入。
function adventureCurioTick(itemId, slotContext, stack) {
    let api = global.AdventureCurios
    if (api == null) return
    let fn = api[itemId]
    if (typeof fn !== 'function') return
    try {
        fn(slotContext, stack)
    } catch (e) {
        console.log('[冒险饰品] curioTick 执行失败 ' + itemId + ': ' + e)
    }
}

function registerAdventureCurio(event, entry) {
    let builder = event.create(entry.id)
        .displayName(entry.name)
        .texture(entry.texture)
        .rarity(entry.rarity)
        .maxStackSize(1)
        .tag(entry.slot)

    let capability = CuriosJSCapabilityBuilder.create()
        .canUnequip(canUnequipNotOnCooldown)
        .canEquip(adventureCurioCanEquip)
    if (entry.tick) {
        capability = capability.curioTick((slotContext, stack) => {
            adventureCurioTick(entry.id, slotContext, stack)
        })
    }
    builder.attachCuriosCapability(capability)
}

StartupEvents.registry('item', event => {
    for (let index = 0; index < ADVENTURE_CURIOS.length; index++) {
        registerAdventureCurio(event, ADVENTURE_CURIOS[index])
    }
})
