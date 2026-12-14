// priority: 1000
/**
 * 根据中文工具类型或品质返回对应的 Minecraft 标签
 * @param {string} input 中文输入（如"剑"、"石"、"钻石"等）
 * @returns {string|null} 对应的 Minecraft 标签，若无匹配则返回 null
 */
function getMinecraftToolTag(input) {
    // 工具类型映射
    let toolTypeMap = {
        "剑": "minecraft:mineable/sword",
        "镐": "minecraft:mineable/pickaxe",
        "斧": "minecraft:mineable/axe",
        "锹": "minecraft:mineable/shovel",
        "锄": "minecraft:mineable/hoe"
    };

    // 工具品质映射
    let toolTierMap = {
        "木": "minecraft:needs_wooden_tool",
        "石": "minecraft:needs_stone_tool",
        "铁": "minecraft:needs_iron_tool",
        "金": "minecraft:needs_golden_tool",
        "钻石": "minecraft:needs_diamond_tool",
        "下界合金": "forge:needs_netherite_tool"
    };

    // 优先检查工具类型
    if (toolTypeMap[input]) {
        return toolTypeMap[input];
    }

    // 然后检查工具品质
    if (toolTierMap[input]) {
        return toolTierMap[input];
    }

    // 无匹配时返回 null
    return null;
}

// ==========================================
// 🧱 注册方块
// ==========================================
StartupEvents.registry("block", event => {
    // 帕瓦椅子：cardinal 类型（水平朝向 facing 随放置方向自动旋转，blockstates 见 assets/rainbow/blockstates/food_stall_chairs.json），草地音效，默认裁剪渲染
    // 无法破坏（硬度 -1，抗爆极高），不自然掉落物品 —— 仅供潜行右键"收回"取回物品
    event.create("rainbow:food_stall_chairs", "cardinal").glassSoundType().defaultCutout().hardness(-1).resistance(3600000).noDrops().box(0,0,0,16,32,16)
    // 始冰矿：冰基底材质含半透明像素，使用半透明渲染并关闭遮挡；需要工具，镐挖掘，铁级挖掘等级，石头音效
    event.create("rainbow:origin_ice_ore", "basic").requiresTool().tagBlock(getMinecraftToolTag("镐")).tagBlock(getMinecraftToolTag("铁")).stoneSoundType().defaultTranslucent().mapColor(MapColor.ICE)
    // 虚空矿：材质为 STONE，需要工具，镐挖掘，铁级挖掘等级，石头音效
    event.create("rainbow:void_ore", "basic").material('stone').requiresTool().tagBlock(getMinecraftToolTag("镐")).tagBlock(getMinecraftToolTag("铁")).stoneSoundType()
})



// 灵脂蜡块：Docker 基础型，标记周围实体
StartupEvents.registry("block", event => {
    event.create("rainbow:soul_hex_block")
        .woodSoundType()
        .displayName("灵脂蜡块")
        .blockEntity(entityInfo => {
            // 每 20 tick 执行一次
            entityInfo.serverTick(20, 0, entity => {
                let level = entity.level;
                if (level.isClientSide()) return;

                let pos = entity.blockPos;
                let range = 5;
                let aabb = new AABB(pos).inflate(range);

                let entities = level.getEntitiesOfClass(LivingEntity, aabb);

                for (let e of entities) {
                    if (e.isPlayer()) continue;
                    e.persistentData.docker = true;
                    if (e.persistentData.docker_painted == null) {
                        e.persistentData.docker_painted = true;
                        level.server.runCommandSilent("/dyeing paint add static soul_hex_layer " + e.uuid.toString() + " 8800AAFF 1.1");
                    }
                }
            });

            // 红石交互能力
            entityInfo.attachCapability(
                CapabilityBuilder.ITEM.blockEntity()
                    .availableOn((be, dir) => dir != Direction.UP)
                    .extractItem((be, slot, amount, simulate) => be.inventory.extractItem(slot, amount, simulate))
                    .insertItem((be, slot, stack, simulate) => be.inventory.insertItem(slot, stack, simulate))
                    .getSlotLimit((be, slot) => be.inventory.getSlotLimit(slot))
                    .getSlots(be => be.inventory.slots)
                    .getStackInSlot((be, slot) => be.inventory.getStackInSlot(slot))
                    .isItemValid((be, slot, stack) => be.inventory.isItemValid(slot, stack))
            );
        });
});
// 📻 炮兵电台：方块实体每秒主动扫描周围 16×1×16 内已组装火炮的 CBC 底座并记录数量；
//    信标球（rainbow:cannon_targeter）潜行右键绑定电台后，投掷目标由电台调度范围内火炮齐射
//    （扫描/绑定/调度逻辑在 server_scripts/cannon_target/main.js，通过 global.cannonRadioTick 调用）
// 炮击标定系统已注释停用（2026-11-25），电台方块不再注册。
//StartupEvents.registry('block', event => {
//    event.create('rainbow:artillery_radio', "cardinal")
//        .defaultCutout()
//        .displayName('炮兵电台')
//        .material('metal')
//        .soundType('metal') // 金属音效（Builder 无 metalSoundType 快捷方法，用 soundType 字符串指定）
//        .hardness(3)
//        .resistance(6)
//        .blockEntity(entityInfo => {
//            entityInfo.serverTick(20, 0, entity => {
//                try {
//                    if (typeof global.cannonRadioTick == 'function') {
//                        global.cannonRadioTick(entity)
//                    }
//                } catch (e) {
//                    console.log('[CannonTarget] 电台tick异常: ' + e)
//                }
//            })
//        })
//})

/*
// 逻辑计算机
StartupEvents.registry("block", event => {
    event.create("rainbow:number_computer")
        .woodSoundType()
        .displayName("逻辑计算机")
        .blockEntity(entityInfo => {
            entityInfo.inventory(9, 1);
            entityInfo.rightClickOpensInventory();

            // 每 20 ticks (即每秒) 执行一次
            entityInfo.serverTick(20, 0, entity => {
                let level = entity.level;
                if (level.isClientSide()) return;

                let numbers = ["rainbow:three","rainbow:eight"]
                let choose = randomBool(0.5)?1:0;

                entity.inventory.insertItem(Item.of(numbers[choose]), false)
            });
            // 红石交互
            entityInfo.attachCapability(
                CapabilityBuilder.ITEM.blockEntity()
                    .availableOn((be, dir) => true)
                    .extractItem((be, slot, amount, simulate) => false)
                    .insertItem((be, slot, stack, simulate) => false)
                    .getSlotLimit((be, slot) => be.inventory.getSlotLimit(slot))
                    .getSlots(be => be.inventory.slots)
                    .getStackInSlot((be, slot) => be.inventory.getStackInSlot(slot))
                    .isItemValid((be, slot, stack) => be.inventory.isItemValid(slot, stack))
            );
        });
});*/
