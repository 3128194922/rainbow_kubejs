// priority: 500
// Tooltips for the Caverns & Chasms themed curios.

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    event.addAdvanced('rainbow:watchers_eye', (item, advanced, text) => {
        text.add(Text.gray('▸ 静止 2 秒：附近敌对生物被压制'))
        text.add(Text.gray('▸ 移动时：获得短暂速度'))
    })

    event.addAdvanced('rainbow:rewind_talisman', (item, advanced, text) => {
        text.add(Text.gray('▸ 装备时记录一个锚点'))
        text.add(Text.gray('▸ 技能轮盘使用：返回锚点'))
        text.add(Text.gray('▸ 潜行使用：把锚点重设到当前位置'))
    })

    event.addAdvanced('rainbow:rat_king_whistle', (item, advanced, text) => {
        text.add(Text.gray('▸ 技能轮盘使用：召唤 3 只鼠仆从'))
        text.add(Text.gray('▸ 再次使用：召回鼠群'))
        text.add(Text.gray('▸ 鼠仆从持续 60 秒（与技能冷却相同），会跟随并攻击你的目标'))
    })

    event.addAdvanced('rainbow:reflux_ring', (item, advanced, text) => {
        text.add(Text.gray('▸ 受到投射物伤害时将其反弹'))
        text.add(Text.gray('▸ 内置 3 秒冷却'))
    })

    event.addAdvanced('rainbow:copper_golem_key', (item, advanced, text) => {
        text.add(Text.gray('▸ 技能轮盘使用：召唤铜傀儡'))
        text.add(Text.gray('▸ 再次使用：收回铜傀儡'))
        text.add(Text.gray('▸ 铜傀儡持续 60 秒，会跟随你并寻找铜按钮'))
    })
})
