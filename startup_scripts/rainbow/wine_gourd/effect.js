// 酒葫芦专属力量效果：图标复用酒葫芦饰品图案，每级增加 3 点攻击伤害。
const WINE_GOURD_STRENGTH_EFFECT_ID = 'rainbow:wine_gourd_strength'

StartupEvents.registry('mob_effect', event => {
    event.create(WINE_GOURD_STRENGTH_EFFECT_ID)
        .beneficial()
        .color(0x932423)
        .modifyAttribute(
            'minecraft:generic.attack_damage',
            'wine_gourd_strength',
            3.0,
            'addition'
        )
})
