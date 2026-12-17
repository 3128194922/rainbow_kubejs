// 自动装弹盒：Curios 注册、快捷栏切换/拾取事件分发；服务端逻辑位于 server_scripts/automatic_bullet_box/main.js。
(function () {
    const AUTOMATIC_BULLET_BOX_ID = 'rainbow:automatic_bullet_box'

    function automaticBulletBoxDispatch(name, event) {
        try {
            let handler = global[name]
            if (handler != null) handler(event)
        } catch (error) {
            console.log('[自动装弹盒] 分发事件失败: ' + name + ' -> ' + error)
        }
    }

    function automaticBulletBoxDispatchTick(slotContext) {
        try {
            let handler = global.automaticBulletBoxTick
            if (handler != null) handler(slotContext)
        } catch (error) {
            console.log('[自动装弹盒] 分发周期检查失败: ' + error)
        }
    }

    StartupEvents.registry('item', event => {
        event.create(AUTOMATIC_BULLET_BOX_ID)
            .displayName('自动装弹盒')
            .rarity('epic')
            .maxStackSize(1)
            .tag('curios:charm')
            .attachCuriosCapability(
                CuriosJSCapabilityBuilder.create()
                    .canUnequip(canUnequipNotOnCooldown)
                    .canEquip((slotContext, stack) => {
                        let entity = slotContext.entity()
                        if (entity == null) return false
                        try {
                            return !hasCurios(entity, AUTOMATIC_BULLET_BOX_ID)
                        } catch (error) {
                            console.log('[自动装弹盒] 检查重复佩戴失败: ' + error)
                            return false
                        }
                    })
                    .curioTick(slotContext => {
                        automaticBulletBoxDispatchTick(slotContext)
                    })
            )
    })

    ForgeEvents.onEvent('com.morecallback.event.PlayerSelectedSlotChangeEvent', event => {
        automaticBulletBoxDispatch('automaticBulletBoxOnSelectedSlotChange', event)
    })

    ForgeEvents.onEvent('io.redspace.irons_artifice.api.GunShootEvent$Post', event => {
        automaticBulletBoxDispatch('automaticBulletBoxOnGunShot', event)
    })

    ForgeEvents.onEvent('net.minecraftforge.event.entity.player.EntityItemPickupEvent', event => {
        automaticBulletBoxDispatch('automaticBulletBoxOnItemPickup', event)
    })
})()
