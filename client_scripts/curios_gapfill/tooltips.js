// priority: 500
// 补充饰品 tooltip：只做文字说明，不引用贴图。

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    const defs = {
        'rainbow:beastmaster_collar': {
            slot: '饰品 · necklace',
            lines: ['§b宠物伤害 +1', '§7宠物/召唤物造成的伤害额外 +10%']
        },
        'rainbow:pack_sigil': {
            slot: '饰品 · body',
            lines: ['§b12 格内有队友：护甲 +2、移速 +5%', '§b独自一人：伤害 +8%']
        },
        'rainbow:guardian_echo': {
            slot: '饰品 · hands',
            lines: ['[触发] 盾反成功：获得 4 点吸收', '§b6 格内队友获得 2 点吸收', '§8冷却 20 秒']
        },
        'rainbow:sanctuary_ward': {
            slot: '饰品 · back',
            lines: ['§b主动：展开半径 6 格圣所，持续 8 秒', '§a队友获得再生 I、抗性 I', '§c敌人获得缓慢 I', '§8冷却 60 秒']
        },
        'rainbow:horn_of_plenty': {
            slot: '饰品 · belt',
            lines: ['[触发] 收割成熟作物：15% 额外产物', '§a10% 概率自动补种']
        },
        'rainbow:scavenger_magnet': {
            slot: '饰品 · charm',
            lines: ['每 0.5 秒吸附一次 5 格内的掉落物']
        },
        'rainbow:tidal_gills': {
            slot: '饰品 · feet',
            lines: ['§b水下呼吸、海豚的恩惠', '§b水下每 5 秒恢复 1 点生命']
        },
        'rainbow:molten_ward': {
            slot: '饰品 · charm',
            lines: ['火焰伤害 -30%，熔岩伤害 -50%', '§6受火焰伤害后获得 3 秒抗火', '§8冷却 30 秒']
        },
        'rainbow:dawn_ring': {
            slot: '饰品 · rings（Cataclysm 双戒槽）',
            lines: ['§e白天：伤害 +8%、护甲 +1', '§e夜晚：移速 +5%', '与月蚀指环同时佩戴：暴击率 +5%、移速 +3%']
        },
        'rainbow:dusk_ring': {
            slot: '饰品 · rings（Cataclysm 双戒槽）',
            lines: ['§e夜晚：暴击率 +8%、暴击伤害 +10%', '§e白天：攻速 +5%', '与日冕指环同时佩戴：暴击率 +5%、移速 +3%']
        },
        'rainbow:storm_barometer': {
            slot: '饰品 · head',
            lines: ['§b晴天：移速 +10%、幸运 +1', '§b雨天：箭矢速度 +10%、箭矢伤害 +5%', '§b雷暴：额外暴击伤害 +10%']
        },
        'rainbow:ember_echo': {
            slot: '饰品 · charm',
            lines: ['[触发] 受到火焰或熔岩伤害时叠余烬，最多 5 层', '§6下次近战消耗全部层数：每层伤害 +6% 并点燃 3 秒', '§8触发后冷却 15 秒']
        },
        'rainbow:pack_hunter': {
            slot: '饰品 · charm',
            lines: ['[触发] 宠物或召唤物击杀时叠猎杀，最多 5 层', '§b每层宠物伤害 +2%', '§a满 5 层后下一次宠物攻击额外 +20%']
        },
        'rainbow:hunters_mark': {
            slot: '饰品 · head',
            lines: ['[主动] 标记目标 10 秒，你对其造成的伤害 +15%', '[限制] 只能标记视线内的目标', '§a目标死亡返还 30 秒冷却', '§8冷却 45 秒']
        },
        'rainbow:terrain_weaver': {
            slot: '饰品 · belt',
            lines: ['§b主动在视线方向生成 5 格临时平台', '§b持续 8 秒', '§8冷却 45 秒']
        },
        'rainbow:arcane_prism': {
            slot: '饰品 · necklace',
            lines: ['§b法术伤害 +0.5', '§b冷却缩减 +5%']
        },
        'rainbow:two_handed_oath': {
            slot: '饰品 · hands',
            lines: ['副手为空时，双手武器伤害 +10%、护甲穿透 +1', '[代价] 此时攻速 -5%', '§b副手持盾：护甲 +2']
        },
        'rainbow:void_anchor': {
            slot: '饰品 · feet',
            lines: ['[触发] 掉入虚空时，传送回最近的安全落脚点', '§b击退抗性 +50%', '§8冷却 5 分钟']
        }
    }

    for (let itemId in defs) {
        let def = defs[itemId]
        event.addAdvanced(itemId, (item, advanced, text) => {
            text.add('§8' + def.slot)
            for (let line of def.lines) text.add(line)
        })
    }
})
