// priority: 0
// 霜冻饰品：手持右键时提示必须先放入 Curios 槽位，避免把“拿在手里”当成已装备。

const FROST_CHARM_IDS = [
    'rainbow:frostbite_ring',
    'rainbow:permafrost_crown',
    'rainbow:snowstrider_charm',
    'rainbow:glacial_lantern',
    'rainbow:frostheart_amulet',
    'rainbow:thermal_ward'
]

FROST_CHARM_IDS.forEach(id => {
    ItemEvents.rightClicked(id, event => {
        try {
            let player = event.player
            if (player == null || player.level.isClientSide()) return
            if (hasCurios(player, id)) return
            player.setStatusMessage('请放入 charm 饰品栏（Curios）后生效')
        } catch (e) {
            console.log('[霜冻饰品] 装备提示失败: ' + e)
        }
    })
})

ItemEvents.rightClicked('rainbow:frostweave_cloak', event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        if (hasCurios(player, 'rainbow:frostweave_cloak')) return
        player.setStatusMessage('请放入披风栏（Curios）后生效')
    } catch (e) {
        console.log('[霜纹披风] 装备提示失败: ' + e)
    }
})
