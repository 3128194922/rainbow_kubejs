// 切槽主题 Curios：仅代码实现，不绘制素材；服务端逻辑位于 server_scripts/slot_swap_curios/main.js。
(function () {
    const SLOT_SWAP_CURIOS = [
        { id: 'rainbow:blade_swap_pendant', name: '换锋双刃坠', rarity: 'rare', slot: 'curios:charm' },
        { id: 'rainbow:gun_blade_link_badge', name: '枪刃连携徽章', rarity: 'epic', slot: 'curios:charm' },
        { id: 'rainbow:rhythm_switch_watch', name: '连切节拍怀表', rarity: 'epic', slot: 'curios:charm' },
        { id: 'rainbow:high_low_step_music_box', name: '高低槽舞步八音盒', rarity: 'epic', slot: 'curios:back' },
        { id: 'rainbow:odd_even_beat_hourglass', name: '奇偶节拍沙漏', rarity: 'epic', slot: 'curios:charm' },
        { id: 'rainbow:empty_hand_dice', name: '脱手赌徒骰子', rarity: 'rare', slot: 'curios:charm' },
        { id: 'rainbow:tool_rotation_artisan_button', name: '工具轮换工匠扣', rarity: 'rare', slot: 'curios:charm' },
        { id: 'rainbow:consumable_rotation_vial_pendant', name: '消耗品轮换药瓶坠', rarity: 'epic', slot: 'curios:charm' },
        { id: 'rainbow:weapon_collector_display_case', name: '武器收藏家陈列匣', rarity: 'epic', slot: 'curios:back' },
        { id: 'rainbow:swap_reload_trigger_latch', name: '切枪装填机括', rarity: 'rare', slot: 'curios:charm' }
    ]

    function slotSwapCurioDispatch(name, event) {
        try {
            let handler = global[name]
            if (handler != null) handler(event)
        } catch (error) {
            console.log('[切槽饰品] 分发事件失败: ' + name + ' -> ' + error)
        }
    }

    function registerSlotSwapCurio(event, entry) {
        event.create(entry.id)
            .displayName(entry.name)
            .rarity(entry.rarity)
            .maxStackSize(1)
            .tag(entry.slot)
            .attachCuriosCapability(
                CuriosJSCapabilityBuilder.create()
                    .canUnequip(canUnequipNotOnCooldown)
                    .canEquip((slotContext, stack) => {
                        let entity = slotContext.entity()
                        if (entity == null) return false
                        try {
                            return !hasCurios(entity, entry.id)
                        } catch (error) {
                            console.log('[切槽饰品] 检查重复佩戴失败: ' + entry.id + ' -> ' + error)
                            return false
                        }
                    })
            )
    }

    StartupEvents.registry('item', event => {
        for (let index = 0; index < SLOT_SWAP_CURIOS.length; index++) {
            registerSlotSwapCurio(event, SLOT_SWAP_CURIOS[index])
        }
    })

    ForgeEvents.onEvent('com.morecallback.event.PlayerSelectedSlotChangeEvent', event => {
        slotSwapCurioDispatch('slotSwapCuriosOnSelectedSlotChange', event)
    })
    ForgeEvents.onEvent('io.redspace.irons_artifice.api.GunShootEvent$Post', event => {
        slotSwapCurioDispatch('slotSwapCuriosOnGunShot', event)
    })
    ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
        slotSwapCurioDispatch('slotSwapCuriosOnLivingHurt', event)
    })
})()
