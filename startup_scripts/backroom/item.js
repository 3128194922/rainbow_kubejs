// priority: 0
StartupEvents.registry("block", event => {
    //隐藏房门
    event.create("rainbow:fake_block", "basic")
    .displayName("后室")
    .unbreakable()
    .hardness(-1)
    .noDrops()
    .model("minecraft:block/yellow_concrete")
    .noCollision()

    //基岩黄色粘土
    event.create("rainbow:bedrock_block", "basic")
    .displayName("后室")
    .unbreakable()
    .hardness(-1)
    .noDrops()
    .model("minecraft:block/yellow_concrete")

    //后室顶层与地基：同材质同显示名，列入 mutantmore:unbreakable 抵御追猎者破坏
    event.create("rainbow:backroom_shell_block", "basic")
    .displayName("后室")
    .unbreakable()
    .hardness(-1)
    .noDrops()
    .model("minecraft:block/yellow_concrete")
    

    //基岩海晶灯
    event.create("rainbow:bedrock_sea_lantern", "basic")
    .displayName("后室")
    .unbreakable()
    .hardness(-1)
    .noDrops()
    .model("minecraft:block/sea_lantern")
    .lightLevel(1.0)

    //熄灭的海晶灯：外观与基岩海晶灯一致但不发光，后室停电事件用它替换正常灯
    event.create("rainbow:backroom_lamp_off", "basic")
    .displayName("后室")
    .unbreakable()
    .hardness(-1)
    .noDrops()
    .model("minecraft:block/sea_lantern")
    .lightLevel(0.0)

})
