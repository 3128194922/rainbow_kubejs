// priority: 500
// ==========================================
// 🏷️ 标签注册脚本
// ==========================================

ServerEvents.tags("item", event => {
    // 特殊增加：将所有食物加入 rainbow:food
    global.foodlist.forEach(food=>{
        event.add("rainbow:food",food)
    })

    //双手武器
    event.add('shiledattack:is_hands', ['savage_and_ravage:cleaver_of_beheading']);

    //蓄力武器
    event.add('shiledattack:charge_attack', ['savage_and_ravage:cleaver_of_beheading']);

    //禁止放入副手
    event.add('shiledattack:cannot_equip_offhand', ['savage_and_ravage:cleaver_of_beheading']);

    // 武器标签：供“非武器近战给目标 1 秒无敌帧”机制读取。
    // 只收录近战武器；弓弩、枪械、法杖和投掷武器由 CONST.js 的远程名单排除。
    let weaponValues = [];
    if (global.weaponlist != null) {
        global.weaponlist.forEach(weaponId => {
            weaponValues.push(weaponId);
        });
    }
    weaponValues.push(
        '#minecraft:swords',
        '#minecraft:axes',
        '#forge:tools/swords',
        '#forge:tools/axe',
        '#forge:tools/axes',
        '#forge:tools/tridents',
        '#forge:tools/knives',
        '#forge:tools/bush_hammer',
        '#c:tools/knives',
        'minecraft:trident',
        'minecraft:mace',
        // 近战特殊武器：没有主手攻击力或不是原版武器类，需要显式加入。
        'tkgun:hunter_spear',
        'tkgun:mechanician_hunter_spear',
        'tkgun:kinetic_sword',
        'tkgun:thunder_hammer',
        'hedges_bestiary:endgelic_judgement',
        'hedges_bestiary:murklevolence',
        'cataclysm:gauntlet_of_guard',
        'cataclysm:gauntlet_of_bulwark',
        'cataclysm:gauntlet_of_maelstrom',
        'cataclysm:the_immolator',
        'mysticartifacts:eldritch_pan',
        'mysticartifacts:death_scythe',
        'mysticartifacts:flag_spear',
        'rainbow:annihilation_mace'
    );
    event.add('rainbow:weapons', weaponValues);

    //蓄力tag
    //event.add('shiledattack:charge_attack',['minecraft:wooden_sword']);

    //双持tag
    event.add('shiledattack:dual_wield',['minecraft:wooden_sword']);

    //穿草tag
    //event.add('shiledattack:attack_through_plants',['minecraft:wooden_sword']);

    // 饰品相关标签
    event.add("curios:charm",['windswept:ice_lantern','mysticartifacts:lightning_bottle','mysticartifacts:emergency_plan','mysticartifacts:demonic_gestation','mysticartifacts:ancestors_letter','tide:fishing_journal','mysticartifacts:survival_jade','create:copper_backtank', 'create:netherite_backtank','royalvariations:royal_staff','mysticartifacts:death_eye','mysticartifacts:sword_swarm_charm'
    ,'alexsmobs:void_worm_eye','rainbow:ice_tea','minecraft:firework_rocket','caverns_and_chasms:tinplate','caverns_and_chasms:saddled_egg','species:wicked_swapper',
    'oreganized:gargoyle','species:kinetic_core','windswept:dream_catcher','mysticartifacts:witch_pot','species:smoke_bomb','mysticartifacts:trail_sight'])
    // 钓鱼饰品：A/B/C 新护符 + D 类 Tide 原生信息工具（月相历/天气收音机/深度计等）。
    event.add("curios:charm", [
        'rainbow:cork_charm',
        'rainbow:trap_charm',
        'rainbow:treasure_charm',
        'rainbow:golden_hook_charm',
        'rainbow:angler_medal',
        'rainbow:patience_charm',
        'rainbow:precision_charm',
        'rainbow:combo_charm',
        'rainbow:legendary_hunter_charm',
        'rainbow:chest_magnet_charm',
        'rainbow:sonar_charm',
        'rainbow:tide_heart',
        'rainbow:lunar_pendant',
        'rainbow:magma_pendant',
        'rainbow:abyss_compass',
        'rainbow:storm_bell',
        'rainbow:bait_pouch',
        'rainbow:journal_scholar',
        'rainbow:release_charm',
        'tide:pocket_watch',
        'tide:lunar_calendar',
        'tide:depth_meter',
        'tide:climate_gauge',
        'tide:weather_radio',
        'tide:fish_finder'
    ])
    //event.add('rainbow:venison',['youkaisfeasts:raw_venison','environmental:venison'])
    //event.add('offhandattack:is_duel',['#forge:tools/knives'])
    //event.add('offhandattack:is_hands',['rainbow:baseball_bat','savage_and_ravage:cleaver_of_beheading', 'rainbow:baseball_power'])
    //event.add('offhandattack:can_hands_use',[''])

    // 技能饰品
    event.add('skillwheel:skills',['windswept:ice_lantern','rainbow:drowned_heart', 'rainbow:eye_of_satori','rainbow:super_hormone','rainbow:fury_mask','rainbow:kuchiyosenojutsu',
    'rainbow:frozen_heart', 'rainbow:gritty_heart', 'rainbow:gunk_heart', 'rainbow:rotten_heart','rainbow:chronos','rainbow:phantom_body','rainbow:wicked_package',
    /* 已移除：'rainbow:soul_diamond'（改为纯被动饰品，无主动技能） */'rainbow:beacon_ball','royalvariations:royal_staff','rainbow:reload_core','rainbow:short_core','rainbow:ccb','rainbow:whistle','mysticartifacts:emergency_plan',
    'alexsmobs:void_worm_eye','species:wicked_mask','rainbow:lyre','rainbow:gravity_core','rainbow:mini_moon','rainbow:the_bible','minecraft:firework_rocket',
    /* 已停用：'rainbow:sculk_affinity', */'mysticartifacts:lightning_bottle','rainbow:dead_river','windswept:dream_catcher','windswept:ice_lantern',/* 已停用：'rainbow:bottled_lightning', */'mysticartifacts:witch_pot','species:smoke_bomb','rainbow:arcane_codex',
    'rainbow:wind_eye_compass','rainbow:headwind_shield','rainbow:borrowed_wind'])

    event.add('skillwheel:skills_ui',['windswept:ice_lantern','rainbow:drowned_heart', 'rainbow:eye_of_satori','rainbow:super_hormone','rainbow:fury_mask','rainbow:kuchiyosenojutsu',
    'rainbow:frozen_heart', 'rainbow:gritty_heart', 'rainbow:gunk_heart', 'rainbow:rotten_heart','rainbow:chronos','rainbow:phantom_body','rainbow:wicked_package','mysticartifacts:emergency_plan',
    'rainbow:beacon_ball','royalvariations:royal_staff','rainbow:reload_core','rainbow:short_core','rainbow:ccb',/* 已移除：'rainbow:soul_diamond'（改为纯被动饰品，无主动技能） */'rainbow:whistle','rainbow:pauldron','rainbow:dice',
    'alexsmobs:void_worm_eye','species:wicked_mask','rainbow:lyre','rainbow:gravity_core','rainbow:mini_moon','rainbow:the_bible','minecraft:firework_rocket','rainbow:wandering_gummy_pack',
    /* 已停用：'rainbow:sculk_affinity', */'mysticartifacts:lightning_bottle','rainbow:dead_river','windswept:dream_catcher','windswept:ice_lantern',/* 已停用：'rainbow:bottled_lightning', */'mysticartifacts:witch_pot','species:smoke_bomb','rainbow:hand_of_scratches','rainbow:arcane_codex',
    'rainbow:wind_eye_compass','rainbow:headwind_shield','rainbow:borrowed_wind'])

    // 霜冻饰品：除披风外全部走 curios:charm。
    event.add('curios:charm', ['rainbow:frostbite_ring','rainbow:permafrost_crown','rainbow:snowstrider_charm',
        'rainbow:glacial_lantern','rainbow:frostheart_amulet','rainbow:thermal_ward'])
    event.add('curios:back', ['rainbow:frostweave_cloak'])
    event.add('skillwheel:skills', ['rainbow:glacial_lantern'])
    event.add('skillwheel:skills_ui', ['rainbow:glacial_lantern'])

    // 血肉科技饰品：六件全部走 curios:charm；过载核心与血肉诱饵带主动技能。
    event.add('curios:charm', ['rainbow:flesh_hunter_medal','rainbow:extraterrestrial_steel_charm',
        'rainbow:chainsaw_tooth_pendant','rainbow:deep_burn_ember','rainbow:overload_core','rainbow:flesh_lure'])
    event.add('skillwheel:skills', ['rainbow:overload_core','rainbow:flesh_lure'])
    event.add('skillwheel:skills_ui', ['rainbow:overload_core','rainbow:flesh_lure'])

    // 冒险饰品：归乡罗盘、时滞沙漏、疾时沙漏接入技能轮盘。
    event.add('skillwheel:skills', ['rainbow:homeward_compass','rainbow:stasis_hourglass','rainbow:haste_hourglass'])
    event.add('skillwheel:skills_ui', ['rainbow:homeward_compass','rainbow:stasis_hourglass','rainbow:haste_hourglass'])

    //技能饰品二级菜单
    event.add('skillwheel:submenu',['rainbow:lyre'])

    //双手武器标签
    //event.add('offhandattack:is_hands',['minecraft:wooden_sword'])

    //双持武器
    //event.add('offhandattack:is_duel',['minecraft:wooden_sword'])
    
    // 批量添加饰品标签 (护符/项链/手镯等)
    /*retagItem(event,["chromaticarsenal:thunderguard", "chromaticarsenal:advancing_heart", "chromaticarsenal:glass_shield",
     "chromaticarsenal:golden_heart",'chromaticarsenal:vital_stone', 'chromaticarsenal:ascended_star', 'chromaticarsenal:harpy_feather',
      'chromaticarsenal:viewer_item','chromaticarsenal:momentum_stone', 'chromaticarsenal:bubble_amulet', 'chromaticarsenal:duality_rings',
       'chromaticarsenal:cryo_ring', 'chromaticarsenal:copper_ring', 'chromaticarsenal:amethyst_ring','rainbow:ice_tea','gimmethat:gravity_core',
       'gimmethat:giants_ring','gimmethat:plastic_drinking_hat','gimmethat:moai_charm','artifacts:charm_of_sinking', 'artifacts:thorn_pendant', 
       'artifacts:flame_pendant', 'artifacts:shock_pendant', 'artifacts:panic_necklace', 'artifacts:scarf_of_invisibility', 'artifacts:lucky_scarf',
        'artifacts:cross_necklace', 'artifacts:whoopee_cushion', 'artifacts:chorus_totem', 'artifacts:helium_flamingo', 'artifacts:crystal_heart',
         'artifacts:universal_attractor', 'artifacts:antidote_vessel', 'artifacts:  ', 'artifacts:cloud_in_a_bottle','artifacts:aqua_dashers', 
         'artifacts:bunny_hoppers', 'artifacts:kitty_slippers', 'artifacts:running_shoes', 'artifacts:snowshoes', 'artifacts:steadfast_spikes', 
         'artifacts:flippers', 'artifacts:rooted_boots', 'artifacts:pickaxe_heater', 'artifacts:onion_ring', 'artifacts:golden_hook', 
         'artifacts:vampiric_glove', 'artifacts:pocket_piston', 'artifacts:fire_gauntlet', 'artifacts:power_glove', 'artifacts:feral_claws',
          'artifacts:digging_claws'],
       "curios:charm")*/
/*
    // 铁魔法书饰品标签
    retagItem(event,['irons_spellbooks:poisonward_ring', 'irons_spellbooks:frostward_ring', 'irons_spellbooks:emerald_stoneplate_ring',
    'irons_spellbooks:fireward_ring', 'irons_spellbooks:heavy_chain_necklace', 'irons_spellbooks:silver_ring', 'irons_spellbooks:cooldown_ring', 
    'irons_spellbooks:cast_time_ring', 'irons_spellbooks:mana_ring', 'irons_spellbooks:amethyst_resonance_charm', 
    'irons_spellbooks:concentration_amulet', 'irons_spellbooks:affinity_ring', 'irons_spellbooks:conjurers_talisman'],
        ["curios:charm",'irons_spellbooks:salvageable_curio'])

    // 清除铁魔法书的默认标签（可能是为了重新分类）
    const irons_spellbooks = [
        "irons_spellbooks:rotten_spell_book",
        "irons_spellbooks:necronomicon_spell_book",
        "irons_spellbooks:evoker_spell_book",
        "irons_spellbooks:copper_spell_book",
        "irons_spellbooks:iron_spell_book",
        "irons_spellbooks:gold_spell_book",
        "irons_spellbooks:diamond_spell_book",
        "irons_spellbooks:netherite_spell_book",
        "irons_spellbooks:blaze_spell_book",
        "irons_spellbooks:druidic_spell_book",
        "irons_spellbooks:villager_spell_book",
        "irons_spellbooks:dragonskin_spell_book"
    ].forEach(item=>{
        event.removeAllTagsFrom(item)
    })*/

    // 背部饰品标签
    retagItem(event,['minecraft:tnt', 'oreganized:shrapnel_bomb', 'savage_and_ravage:spore_bomb', 'minecraft:end_rod','mysticartifacts:artifact_spirit','clanginghowl:energy_barrier_generator'],
        "curios:back"
    )
    
    // 头部饰品标签
    // 饕餮之锅已迁移至 MysticArtifacts，由 mod 自带 curios:head 标签。
    // retagItem(event,['rainbow:eldritch_pan'], "curios:head")
    retagItem(event,['farmersdelight:skillet', 'dungeonsdelight:golden_cleaver', 'farmersdelight:basket'],
        "curios:head")

    // 饰品栏位
    retagItem(event,['@calamitycurios',"tide:fish_finder", "tide:weather_radio", "tide:depth_meter", "tide:climate_gauge", "tide:lunar_calendar", 
        "functionality:fins", "functionality:obsidian_fins", "royalvariations:spectral_gauntlet", "cataclysm:sticky_gloves", "cataclysm:sturdy_boots",
         "cataclysm:unbreakable_skull", "cataclysm:vitality_ankh", "cataclysm:berserker_soul_amulet", "cataclysm:ring_of_grudged",
        "cataclysm:chitin_claw","cataclysm:blazing_grips", "cataclysm:belt_of_beginner", "clanginghowl:reanimator","tide:pocket_watch", 
        "clanginghowl:bloody_battery", "clanginghowl:jet_boots", "clanginghowl:tendon_strengthener", "clanginghowl:energy_glove"],
    "curios:charm")
    
    // 箭矢标签
    event.add("minecraft:arrows", ['rainbow:frost_arrow', 'oreganized:lead_bolt', 'mysticartifacts:tnt_arrow', "rainbow:toxic_arrow", 'mysticartifacts:sculk_arrow', 
    "mysticartifacts:nether_of_voice", "mysticartifacts:airburst_arrow","mysticartifacts:void_arrow"])
    
    event.add("minecraft:firework", ["mysticartifacts:void_arrow"])
    
    // 怪肉类食物标签
    event.add('rainbow:monster_meat', [
        'rainbow:monster_meat',
        '@dungeonsdelight'
    ])

    // 后室可放置方块
    event.add('rainbow:docker', ['rainbow:docker', 'rainbow:luban_lock'])

    // 自动武器
    event.add('shiledattack:auto_swing', ['cataclysm:ancient_spear','cataclysm:tidal_claws','alexsmobs:tendon_whip','mysticartifacts:katana'])

    // 古籍标签
    event.add("rainbow:oldbook", ['quark:ancient_tome'])

    //盾牌forge词条
    event.add("forge:tools/shields", ['species:ricoshield','alexsmobs:shield_of_the_deep','alexsmobs:skelewag_sword'])
/*
    // 物品同化标签添加
    global.UNIFIED_ITEMS.forEach(group => {
        event.add(group.tag, group.items)
    })
*/
    // 自动提示标签
    event.add('rainbow:food_tooltip', [
        '@atmospheric',
        '@cavedelight',
        '@dungeonsdelight',
        '@species'
    ])
    
    // 回旋镖标签
    event.add("rainbow:pika", ["quark:pickarang","quark:flamerang"])
    
    // 旗帜作为背部饰品
    event.add("curios:back", ['minecraft:white_banner', 'minecraft:light_gray_banner', 'minecraft:gray_banner', 'minecraft:black_banner', 'minecraft:brown_banner', 'minecraft:red_banner', 'minecraft:orange_banner', 'minecraft:yellow_banner', 'minecraft:lime_banner', 'minecraft:green_banner', 'minecraft:cyan_banner', 'minecraft:light_blue_banner', 'minecraft:blue_banner', 'minecraft:purple_banner', 'minecraft:magenta_banner', 'minecraft:pink_banner'])

    //event.add("rainbow:heart", ['rainbow:drowned_heart', 'rainbow:frozen_heart', 'rainbow:gritty_heart', 'rainbow:gunk_heart', 'rainbow:rotten_heart'])
})

ServerEvents.tags("entity_type", event => {
    // 已停用（2026-12-13）：冻结不再读取自定义 Boss 抗性标签，只保留原版细雪免疫。
    // event.add('rainbow:freeze_resistant', [
    //     'minecraft:ender_dragon',
    //     'minecraft:elder_guardian',
    //     'minecraft:warden',
    //     'mutantmore:mutant_frozen_zombie',
    //     'mutantmore:mutant_jungle_zombie',
    //     'mutantmore:mutant_hoglin',
    //     'mutantmore:mutant_husk',
    //     'mutantmore:mutant_wither_skeleton',
    //     'mutantmore:mutant_blaze',
    //     'mutantmore:mutant_shulker'
    // ])
})

ServerEvents.tags("block", event => {
    // 骑乘存储箱子
    event.add("create:chest_mounted_storage", ['quark:acacia_chest', 'quark:jungle_chest', 'quark:birch_chest', 'quark:spruce_chest', 'quark:oak_chest', 'quark:blossom_chest', 'quark:azalea_chest', 'quark:ancient_chest', 'quark:prismarine_chest', 'quark:purpur_chest', 'quark:nether_brick_chest', 'quark:cherry_chest', 'quark:bamboo_chest', 'quark:mangrove_chest', 'quark:warped_chest', 'quark:crimson_chest', 'quark:dark_oak_chest', 'createutilities:void_chest'])
    
    // 可替换的虚空矿石
    event.add('rainbow:void_ore_replaceable',['minecraft:end_stone'])
    
    // 考古方块标签
    event.add('rainbow:archaeology',['minecraft:suspicious_sand', 'atmospheric:suspicious_arid_sand', 'atmospheric:suspicious_red_arid_sand', 'minecraft:suspicious_gravel', 'netherexp:suspicious_soul_sand', 'species:red_suspicious_sand'])
    
    // 刚玉簇
    event.add("rainbow:corundum_cluster",['quark:red_corundum_cluster', 'quark:orange_corundum_cluster', 'quark:yellow_corundum_cluster', 'quark:green_corundum_cluster', 'quark:blue_corundum_cluster', 'quark:indigo_corundum_cluster', 'quark:violet_corundum_cluster', 'quark:white_corundum_cluster', 'quark:black_corundum_cluster'])
})

ServerEvents.tags("damage_type", event => {

})
