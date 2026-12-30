// priority: 650
// ==========================================
// 17 件补充饰品：注册、槽位与 Curios 生命周期桥接
// 玩法逻辑统一放在 server_scripts/curios_gapfill/main.js。
// 本批不提供贴图，物品图标保持缺失状态，等待后续素材补齐。
// 槽位策略：仅使用 charm/back/head；其余旧栏位统一回退到 charm。
// ==========================================

const CGF_BEASTMASTER_COLLAR_ID = 'rainbow:beastmaster_collar'
const CGF_PACK_SIGIL_ID = 'rainbow:pack_sigil'
const CGF_GUARDIAN_ECHO_ID = 'rainbow:guardian_echo'
const CGF_SANCTUARY_WARD_ID = 'rainbow:sanctuary_ward'
const CGF_HORN_OF_PLENTY_ID = 'rainbow:horn_of_plenty'
const CGF_SCAVENGER_MAGNET_ID = 'rainbow:scavenger_magnet'
const CGF_TIDAL_GILLS_ID = 'rainbow:tidal_gills'
const CGF_MOLTEN_WARD_ID = 'rainbow:molten_ward'
const CGF_DAWN_RING_ID = 'rainbow:dawn_ring'
const CGF_DUSK_RING_ID = 'rainbow:dusk_ring'
const CGF_STORM_BAROMETER_ID = 'rainbow:storm_barometer'
const CGF_EMBER_ECHO_ID = 'rainbow:ember_echo'
const CGF_PACK_HUNTER_ID = 'rainbow:pack_hunter'
const CGF_HUNTERS_MARK_ID = 'rainbow:hunters_mark'
const CGF_TERRAIN_WEAVER_ID = 'rainbow:terrain_weaver'
const CGF_ARCANE_PRISM_ID = 'rainbow:arcane_prism'
const CGF_TWO_HANDED_OATH_ID = 'rainbow:two_handed_oath'
const CGF_VOID_ANCHOR_ID = 'rainbow:void_anchor'

function cgfInvoke(name, first, second, third, fourth) {
    try {
        let api = global.CGFCurios
        if (api == null) return
        let fn = api[name]
        if (typeof fn !== 'function') return
        fn(first, second, third, fourth)
    } catch (e) {
        console.log('[补充饰品] 调用 ' + name + ' 失败: ' + e)
    }
}

function cgfCanEquip(slotContext, stack) {
    try {
        let entity = slotContext.entity()
        if (entity == null) return false
        return !hasCurios(entity, String(stack.id))
    } catch (e) {
        console.log('[补充饰品] canEquip 失败: ' + e)
        return false
    }
}

function cgfBuildCapability(tickName, unequipName, attributes) {
    let capability = CuriosJSCapabilityBuilder.create()
        .canUnequip(canUnequipNotOnCooldown)
        .canEquip(cgfCanEquip)

    if (tickName != null) {
        capability.curioTick((slotContext, stack) => {
            cgfInvoke(tickName, slotContext, stack)
        })
    }
    if (unequipName != null) {
        capability.onUnequip((slotContext, firstStack, secondStack) => {
            cgfInvoke(unequipName, slotContext, firstStack, secondStack)
        })
    }
    if (attributes != null) {
        for (let entry of attributes) {
            capability.addAttribute(entry[0], entry[1], entry[2], entry[3])
        }
    }
    return capability
}

function cgfRegisterItem(event, id, displayName, slot, tickName, unequipName, attributes) {
    let builder = event.create(id)
        .displayName(displayName)
        .texture('rainbow:item/' + id.split(':')[1])
        .rarity('epic')
        .maxStackSize(1)
        .tag(slot)
    builder.attachCuriosCapability(cgfBuildCapability(tickName, unequipName, attributes))
}

StartupEvents.registry('item', event => {
    cgfRegisterItem(event, CGF_BEASTMASTER_COLLAR_ID, '兽群项圈', 'curios:charm', null, null, [
        ['rainbow:generic.pet_damage', 'cgf_beastmaster_collar', 1, 'addition']
    ])
    cgfRegisterItem(event, CGF_PACK_SIGIL_ID, '群狼徽记', 'curios:charm', 'tickPackSigil', 'unequipPackSigil', null)
    cgfRegisterItem(event, CGF_GUARDIAN_ECHO_ID, '守势回响', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_SANCTUARY_WARD_ID, '圣所结界', 'curios:back', null, null, null)
    cgfRegisterItem(event, CGF_HORN_OF_PLENTY_ID, '丰饶角', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_SCAVENGER_MAGNET_ID, '拾荒者磁石', 'curios:charm', 'tickScavengerMagnet', null, null)
    cgfRegisterItem(event, CGF_TIDAL_GILLS_ID, '潮汐鳃', 'curios:charm', 'tickTidalGills', null, null)
    cgfRegisterItem(event, CGF_MOLTEN_WARD_ID, '熔火护符', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_DAWN_RING_ID, '日冕指环', 'curios:charm', 'tickDawnRing', 'unequipDawnRing', null)
    cgfRegisterItem(event, CGF_DUSK_RING_ID, '月蚀指环', 'curios:charm', 'tickDuskRing', 'unequipDuskRing', null)
    cgfRegisterItem(event, CGF_STORM_BAROMETER_ID, '风暴气压计', 'curios:head', 'tickStormBarometer', 'unequipStormBarometer', null)
    cgfRegisterItem(event, CGF_EMBER_ECHO_ID, '余烬回响', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_PACK_HUNTER_ID, '兽群猎手', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_HUNTERS_MARK_ID, '猎杀宣告', 'curios:head', null, null, null)
    cgfRegisterItem(event, CGF_TERRAIN_WEAVER_ID, '地形织者', 'curios:charm', null, null, null)
    cgfRegisterItem(event, CGF_ARCANE_PRISM_ID, '奥术棱镜', 'curios:charm', null, null, [
        ['caverns_and_chasms:magic_damage', 'cgf_arcane_prism_damage', 0.5, 'addition'],
        ['moreattribute:cooldown_reduction', 'cgf_arcane_prism_cooldown', 0.05, 'multiply_total']
    ])
    cgfRegisterItem(event, CGF_TWO_HANDED_OATH_ID, '双手誓约', 'curios:charm', 'tickTwoHandedOath', 'unequipTwoHandedOath', null)
    cgfRegisterItem(event, CGF_VOID_ANCHOR_ID, '虚空锚', 'curios:charm', 'tickVoidAnchor', null, [
        ['minecraft:generic.knockback_resistance', 'cgf_void_anchor_knockback', 0.5, 'addition']
    ])
})

// Forge 事件只能在 startup 阶段绑定；实际处理函数通过 global.CGFCurios 延迟调用。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    cgfInvoke('onLivingHurt', event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDeathEvent', event => {
    cgfInvoke('onLivingDeath', event)
})

ForgeEvents.onEvent('com.shiledattack.event.ShieldParriedEvent', event => {
    cgfInvoke('onShieldParried', event)
})

ForgeEvents.onEvent('net.minecraftforge.event.level.BlockEvent$BreakEvent', event => {
    cgfInvoke('onBlockBreak', event)
})
