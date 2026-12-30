// 酒葫芦专属力量效果：每级提高 3% 总攻击伤害，图标复用饰品图案。
const WINE_GOURD_STRENGTH_EFFECT_ID = 'rainbow:wine_gourd_strength'

StartupEvents.registry('mob_effect', event => {
    event.create(WINE_GOURD_STRENGTH_EFFECT_ID)
        .beneficial()
        .color(0x932423)
        .modifyAttribute(
            'minecraft:generic.attack_damage',
            'wine_gourd_strength',
            0.03,
            'multiply_total'
        )
})
