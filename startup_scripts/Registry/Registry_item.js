// priority: 1000
// ==========================================
// 🍎 注册物品
// ==========================================
/**
 * 创建基于 MTI MaceItem 的歼灭重锤。
 * 右键使用时进入蓄力状态，持续时间与最大蓄力值均为 72000 tick。
 */
function createAnnihilationMaceItem() {
    let properties = new ItemProperties()
    properties.rarity(Rarity.EPIC).durability(501)
    return new JavaAdapter(MaceItem, {
        // getUseDuration(ItemStack)
        m_8105_: function (itemStack) {
            return ANNIHILATION_MACE_MAX_CHARGE_TICKS
        },
        // use(Level, Player, InteractionHand)
        m_7203_: function (level, player, hand) {
            let itemStack = player.getItemInHand(hand)
            player.startUsingItem(hand)
            return InteractionResultHolder.consume(itemStack)
        },
        // releaseUsing(ItemStack, Level, LivingEntity, int)：右键蓄力释放事件暂为空。
        m_5551_: function (itemStack, level, entity, remainingTicks) {
        }
    }, properties)
}

StartupEvents.registry("item", event => {

    // 副本通行证
    /*for (let i = 1; i <= 5; i++) {
        event.create(`rainbow:instance_pass${i}`, 'basic')
            .texture('rainbow:item/instance_pass')
            .tag('rainbow:instance_pass');
    }*/

    // 牢大饮料 (冰红茶)
    event.create('rainbow:ice_tea', 'basic')
        .tooltip("§6获得曼巴之力，攻击带有根据速度的伤害加成和肘击音效")
        .tooltip("§7想你了，牢大")
        .maxStackSize(1)
        .rarity('epic')
        .useAnimation('drink')
        .use((level, player, hand) => {
            return true;
        })
        .useDuration(itemStack => 20)
        .finishUsing((itemstack, level, entity) => {
            if (level.isClientSide()) return itemstack
            level.server.runCommandSilent(`/playsound rainbow:man player @p ${entity.x} ${entity.y} ${entity.z} 1`)
            entity.potionEffects.add('rainbow:manba', SecoundToTick(180), 1)
            return itemstack;
        })

    // nbt工具
    event.create("rainbow:nbt_util").unstackable().glow(true)
    // 金手指
    event.create("rainbow:golden_finger").texture('create:item/brass_hand').unstackable().glow(true)

    // 洛阳铲
    //event.create("rainbow:luoyang_shovel","sword").maxDamage(100).attackDamageBonus(1).maxStackSize(1).attackDamageBaseline(1)

    // 便携末影箱
    //event.create("rainbow:mini_ender_chest").maxStackSize(1)

    // 秘封琥珀
    event.create("rainbow:amber_bee")

    // 远程标靶信号遥控器（独立贴图，不再复用信标球贴图）
    event.create("rainbow:controller").texture('rainbow:item/controller')
        .tooltip("§7潜行右键标靶方块：绑定目标坐标")
        .tooltip("§7右键：远程向目标标靶发出红石信号")
        .tooltip("§e信号强度与持续时间由命名决定：")
        .tooltip("§e命名「数字」= 信号强度(0-15)，持续3秒")
        .tooltip("§e命名「强度:时间」= 强度(0-15):持续秒数")

    // CBC 炮击标定器：绑定火炮底座后投掷目标实体，详见 server_scripts/cannon_target/main.js
    // 炮击标定系统已注释停用（2026-11-25），物品不再注册；贴图/语言项保留。
    //event.create('rainbow:cannon_targeter')
    //    .displayName('炮击标定器')
    //    .texture('rainbow:item/beacon_ball')
    //    .maxStackSize(1)

    // 乐谱
    //event.create("rainbow:musical_score")
    // 升级模板
    event.create("rainbow:cleaver_upgrade")
    // 收容中心
    //event.create("rainbow:soul_diamond_ctroller_detention")

    // 净化绢布：使用后移除副手物品的诅咒附魔和修复代价
    event.create("rainbow:purified_cloth")
        .useAnimation('bow')
        .useDuration(itemstack => 60)
        .use((level, player, hand) => true)
        .finishUsing((itemstack, level, entity) => {
            let main = entity.getItemInHand('main_hand');
            let off = entity.getItemInHand('off_hand');

            // 如果副手是附魔书，不处理
            if (off.id.endsWith('enchanted_book')) return;

            // 获取副手物品的附魔
            let enchants = EnchantmentHelper.getEnchantments(off);

            // 删除所有诅咒类附魔
            let removed = enchants.keySet().removeIf(function (enchant) {
                return enchant.isCurse();
            });

            if (removed) {
                // 把新的附魔写回副手物品
                EnchantmentHelper.setEnchantments(enchants, off);

                // 删除修复代价
                let tag = off.getOrCreateTag();
                tag.remove("RepairCost");

                // 消耗主手道具 1 个
                main.shrink(1);
            }

        })

    // 大肉面：回复大量饱食度和饱和度，给予滋养和舒适效果
    event.create("rainbow:tengzou_noodles", "basic").maxStackSize(64).rarity("epic")
        .food(foodBuilder => {
            foodBuilder
                .alwaysEdible()
                .meat()
                .hunger(20)
                .saturation(1.0)
                .effect("farmersdelight:nourishment", 3600, 1, 1)
                .effect("farmersdelight:comfort", 3600, 1, 1)
        })
        .tooltip("§6出了滕州你才发现，这面有多么好吃")

    // 血肉：回复少量饱食度和饱和度
    /*event.create("rainbow:monster_meat", "basic").maxStackSize(64).rarity("epic")
        .food(foodBuilder => {
            foodBuilder
                .alwaysEdible()
                .meat()
                .hunger(5)
                .saturation(5.0)
        })*/

    // 群系之刃：高攻击力剑
    //event.create("rainbow:biome_of_sword", "sword").maxDamage(100).attackDamageBonus(3).maxStackSize(1).attackDamageBaseline(4.0)

    // 决斗细剑：2D 手持贴图模型，对同一 UUID 生物伤害增加，主手提供 20% 闪避几率
    event.create("rainbow:duel", "sword")
    .maxDamage(1000)
    .attackDamageBonus(3)
    .maxStackSize(1)
    .attackDamageBaseline(2.0)
    .modifyAttribute("attributeslib:dodge_chance", "duel_dodge_chance", 0.2, "addition")
    .speedBaseline(-2.0)
    .texture("rainbow:item/duel")
    .parentModel("item/handheld")
    
    // 虚空粗矿
    event.create("rainbow:raw_voidore", "basic")
    // 始冰：始冰矿挖掘掉落物，材质 rainbow:item/origin_ice
    event.create("rainbow:origin_ice", "basic")
    // 魔爪
    //event.create("rainbow:mozhua", "basic")

    // 霜冻金属镐：挖掘等级高，耐久高
    event.create("rainbow:frostium_pickaxe", "pickaxe")
        .maxDamage(1500)
        .maxStackSize(1)
        .tooltip("§6对硬度高的方块挖掘更快")
        .tag("minecraft:pickaxes")
        .tier(Tiers.DIAMOND)

    // 黏液棒：具有多种功能（生成平台、救生罩、脱装备）
    event.create("rainbow:slime_rod", "sword").unstackable().glow(true).attackDamageBonus(0.0).attackDamageBaseline(0.0)
        .tooltip("右键：生成救生平台")
        .tooltip("潜行右键：生成救生罩")
        .tooltip("左键：脱下实体装备")
        .tag("curios:charm")

    // 歼灭重锤：使用 MTI 的 MaceItem，获得原版重锤下落砸击、击退与风爆等基础功能。
    event.createCustom("rainbow:annihilation_mace", () => createAnnihilationMaceItem())

    // 饕餮之锅已迁移至 MysticArtifacts（mysticartifacts:eldritch_pan）；旧注册保留供对照。
    /*
    event.create("rainbow:eldritch_pan", "sword")
        .speedBaseline(-3.1)
        .attackDamageBonus(4.0)
        .rarity("epic")
        .maxDamage(0)
    */
    /*
        // 饕餮剑：吞噬剑以成长
        event.create("rainbow:eldritch_sword", "sword")
            .speedBaseline(-2.4)
            .attackDamageBonus(4.0)
            .rarity("epic")
            .maxDamage(0)
            */
    // 超精密构件：合成材料
    event.create("rainbow:super_mechanism", "basic")
        .tooltip("§6黑暗科技时代的圣遗物")

    // 屎：食用后反胃，甚至关闭游戏
    /*event.create("rainbow:shit", "basic").food(foodBuilder => { foodBuilder.meat().hunger(-1).saturation(2.0).alwaysEdible().fastToEat().effect("minecraft:nausea", 300, 5, 0.99) })
        .tooltip("食用关闭游戏(吃晕了")*/

    // 幻彩石
    event.create("rainbow:rainbow_stone", "basic")
    // 奇迹物质
    event.create("rainbow:miracle", "basic")
    // 货币
    //event.create("rainbow:coin_1", "basic")
    //event.create("rainbow:coin_2", "basic")

    // 动力剑系列
/*event.create("rainbow:baseball_bat", "sword").attackDamageBonus(7.0).attackDamageBaseline(0.0)
event.create("rainbow:baseball_power", "sword")
    .attackDamageBonus(19.0)
    .attackDamageBaseline(0.0)*/

// 先驱者动力剑已整项注释停用；资源文件保留供后续恢复。
/*先驱者动力剑：使用 GeckoJS 的 anim_sword 渲染 Blockbench 当前模型，并注册分解立场的三段触发动画。
event.create("rainbow:power_sword", "anim_sword")
    .attackDamageBonus(7.0)
    .attackDamageBaseline(0.0)
    .addController(controller => {
        try {
            controller
                .name("power_sword_controller")
                .triggerableAnim("decomposition_field_open", RawAnimation.begin().thenPlay("decomposition_field_open"))
                .triggerableAnim("decomposition_field_loop", RawAnimation.begin().thenLoop("decomposition_field_loop"))
                .triggerableAnim("decomposition_field_close", RawAnimation.begin().thenPlay("decomposition_field_close"));
        }
        catch (e) {
            console.log("先驱者动力剑 GeckoJS 动画控制器注册出错：");
            console.log(e);
        }
    })
    .geoModel(geo => {
        try {
            geo.setSimpleModel("rainbow:geo/item/power_sword.geo.json");
            geo.setSimpleTexture("rainbow:textures/item/power_sword_geo.png");
            geo.setSimpleAnimation("rainbow:animations/item/power_sword.animation.json");
        }
        catch (e) {
            console.log("先驱者动力剑 GeckoJS 模型注册出错：");
            console.log(e);
        }
    })*/

// 泰拉刃：强大的武器
//event.create("rainbow:terasword", "sword")

//村民脑子
//event.create("rainbow:brain").maxDamage(300)

//虚空之眼
//event.create("rainbow:void_eye")

//活体金属
//event.create("rainbow:living_metal")

// 逻辑数字：用于自动化或逻辑计算的物品
let Numbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'plus', 'minus', 'multiply', 'divide', 'missingno']
Numbers.forEach(id => {
    event.create(`rainbow:${id}`, "basic").displayName(`逻辑 ${ItemToNumberF(id)}`)
})

// 索敌棒：选择两个实体，让它们互相索敌攻击
event.create("rainbow:aggro_stick").unstackable().glow(true)
    .tooltip("§6右键点击两个实体，让它们互相索敌攻击")
})
