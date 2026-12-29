// priority: 500
// 冒险饰品 tooltip

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    event.addAdvanced('rainbow:tidewalker', (item, advanced, text) => {
        text.add(1, Text.aqua('无需潜行即可在水面行走'))
        text.add(2, Text.gray('潜行可正常下沉；离开后效果很快消退'))
    })

    event.addAdvanced('rainbow:lava_walker_emblem', (item, advanced, text) => {
        text.add(1, Text.gold('无需潜行即可在熔岩表面行走'))
        text.add(2, Text.gray('浸入熔岩时自动获得熔岩视野'))
    })

    event.addAdvanced('rainbow:witch_hunters_lens', (item, advanced, text) => {
        text.add('[被动] 每 10 秒使附近生物发光 3 秒')
    })

    event.addAdvanced('rainbow:homeward_compass', (item, advanced, text) => {
        text.add(1, Text.lightPurple('主动技能：传送到重生点'))
        text.add(2, Text.gray('优先床/重生锚，否则世界出生点'))
        text.add('[冷却] 60 秒')
    })

    event.addAdvanced('rainbow:stasis_hourglass', (item, advanced, text) => {
        text.add(1, Text.lightPurple('主动技能：5 秒内暂停其它药水效果倒计时'))
        text.add(2, Text.gray('[限制] 只能延长增益，有负面效果时无法发动'))
        text.add('[冷却] 30 秒')
    })

    event.addAdvanced('rainbow:haste_hourglass', (item, advanced, text) => {
        text.add(1, Text.aqua('主动技能：3 秒内加速其它药水效果消耗'))
        text.add(2, Text.gray('[限制] 需要至少一个负面效果'))
        text.add('[冷却] 20 秒')
    })

    event.addAdvanced('rainbow:ember_heart', (item, advanced, text) => {
        text.add(1, Text.gold('着火或在熔岩中时触发浴火 5 秒'))
        text.add(2, Text.gray('期间免疫火焰伤害；站在火中持续回血'))
        text.add('[冷却] 12 秒')
    })

    event.addAdvanced('rainbow:bloodletting_fang', (item, advanced, text) => {
        text.add(1, Text.red('攻击命中施加 4 秒放血'))
        text.add(2, Text.gray('期间目标受到的所有治疗效果会被阻止'))
    })

    event.addAdvanced('rainbow:viper_fang', (item, advanced, text) => {
        text.add(1, Text.green('攻击命中施加 6 秒蝰毒'))
        text.add(2, Text.gray('每 2 秒造成 1 点伤害，享受持续伤害加成'))
    })

    event.addAdvanced('rainbow:spleen_spike', (item, advanced, text) => {
        text.add(1, Text.lightPurple('攻击命中时每 15 秒标记一次目标'))
        text.add(2, Text.gray('目标 3 秒内受到伤害 +50%'))
    })

    event.addAdvanced('rainbow:vengeance_crown', (item, advanced, text) => {
        text.add(1, Text.red('[触发] 受击后进入复仇状态，持续 4 秒'))
        text.add(2, Text.gray('期间再次受击：攻击者受 2 点伤害并被点燃 5 秒'))
        text.add('[冷却] 10 秒')
    })
})
