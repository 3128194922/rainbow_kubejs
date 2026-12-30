// 在客户端脚本加载时定义相机工具，调用时再读取当前玩家。
global.setCameraEntity = function(entity) {
    const mc = Minecraft.getInstance()
    const player = mc.player
    if (!entity || !player) return false
    if (entity.isAlive == null || !entity.isAlive()) return false
    if (entity.level !== player.level) return false
    mc.setCameraEntity(entity)
    mc.options.setCameraType(CameraType.THIRD_PERSON_BACK)
    return true
}

global.resetCamera = function() {
    const mc = Minecraft.getInstance()
    const player = mc.player
    if (!player) return false
    mc.setCameraEntity(player)
    mc.options.setCameraType(CameraType.THIRD_PERSON_BACK)
    return true
}
