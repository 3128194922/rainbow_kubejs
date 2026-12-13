// priority: 400
// ==========================================
// 🎣 钓鱼饰品配方：全部为无序合成，材料来自 Tide / Stardew 现有物品
// ==========================================

ServerEvents.recipes(event => {
    // A. Stardew 属性护符
    event.shapeless('rainbow:cork_charm', [
        'stardew_fishing:cork_bobber',
        'minecraft:string',
        'minecraft:gold_nugget'
    ])
    event.shapeless('rainbow:trap_charm', [
        'stardew_fishing:trap_bobber',
        'minecraft:string',
        'minecraft:iron_nugget'
    ])
    event.shapeless('rainbow:treasure_charm', [
        'stardew_fishing:treasure_bobber',
        'minecraft:string',
        'minecraft:gold_ingot'
    ])
    event.shapeless('rainbow:golden_hook_charm', [
        'tide:golden_bobber',
        'minecraft:string',
        'minecraft:gold_ingot'
    ])
    event.shapeless('rainbow:angler_medal', [
        'stardew_fishing:quality_bobber',
        'minecraft:emerald',
        'minecraft:string'
    ])

    // B. Stardew 事件护符
    event.shapeless('rainbow:patience_charm', [
        'tide:lunar_calendar',
        'minecraft:clock',
        'minecraft:string'
    ])
    event.shapeless('rainbow:precision_charm', [
        'tide:fish_finder',
        'minecraft:target',
        'minecraft:string'
    ])
    event.shapeless('rainbow:combo_charm', [
        'tide:golden_line',
        'minecraft:emerald',
        'minecraft:string'
    ])
    event.shapeless('rainbow:legendary_hunter_charm', [
        'tide:pearl_bobber',
        'minecraft:diamond',
        'minecraft:string'
    ])
    event.shapeless('rainbow:chest_magnet_charm', [
        'tide:nautilus_bobber',
        'minecraft:lodestone',
        'minecraft:string'
    ])
    event.shapeless('rainbow:sonar_charm', [
        'stardew_fishing:sonar_bobber',
        'minecraft:amethyst_shard',
        'minecraft:string'
    ])

    // C. Tide 捕获护符
    event.shapeless('rainbow:tide_heart', [
        'tide:heart_bobber',
        'minecraft:heart_of_the_sea',
        'minecraft:string'
    ])
    event.shapeless('rainbow:lunar_pendant', [
        'tide:lunar_calendar',
        'minecraft:amethyst_shard',
        'minecraft:string'
    ])
    event.shapeless('rainbow:magma_pendant', [
        'tide:incandescent_bait',
        'minecraft:magma_cream',
        'minecraft:string'
    ])
    event.shapeless('rainbow:abyss_compass', [
        'tide:echo_bobber',
        'minecraft:echo_shard',
        'minecraft:string'
    ])
    event.shapeless('rainbow:storm_bell', [
        'tide:weather_radio',
        'minecraft:lightning_rod',
        'minecraft:string'
    ])
    event.shapeless('rainbow:bait_pouch', [
        'tide:bait',
        'tide:bait',
        'tide:bait',
        'minecraft:leather',
        'minecraft:string'
    ])
    event.shapeless('rainbow:journal_scholar', [
        'tide:fishing_journal',
        'minecraft:experience_bottle',
        'minecraft:string'
    ])
    event.shapeless('rainbow:release_charm', [
        'tide:fish_slice',
        'tide:fish_slice',
        'minecraft:kelp',
        'minecraft:string'
    ])
})
