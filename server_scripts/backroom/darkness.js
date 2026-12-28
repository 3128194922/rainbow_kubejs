// priority: 0
// 后室黑暗机制：只在「熄灯」随机事件（power_outage）生效期间判定——玩家所在方块亮度 ≤ 2 时，
// 每秒（20 tick）在玩家附近播放 rainbow:voice.man，并扣除最大生命值的 10%。
// 判定顺序固定为：先确认熄灯事件是否生效，再读取亮度是否达标；平时供电正常（房间最暗约 3）不会触发。
// 只对后室维度中处于有效本局的生存/冒险玩家生效，创造与旁观不受影响。

const BACKROOM_DARKNESS_CONFIG = {
    dimension: 'backroomroguelike:backroom',
    outageEventId: 'power_outage',
    sound: 'rainbow:voice.man',
    soundSource: 'players',
    soundVolume: 1.0,
    soundPitch: 1.0,
    maxLight: 2,
    damageRatio: 0.1,
    intervalTicks: 20
}

let backroomDarknessErrors = {}
let backroomDarknessPlayerTickCounters = {}

function backroomDarknessLog(key, error) {
    let now = Date.now()
    if (backroomDarknessErrors[key] != null && now - backroomDarknessErrors[key] < 60000) return
    backroomDarknessErrors[key] = now
    console.log('[后室黑暗] ' + key + ': ' + error)
}

// 与追猎者/巡逻队一致：只认模组 SavedData 里处于有效本局的玩家，命令传送进维度的玩家不会受伤。
function backroomDarknessHasRun(level, player) {
    if (BackroomRunData == null) return false
    let run = BackroomRunData.get(level).get(player.uuid)
    if (run == null) return false
    let runState = String(run.state())
    return runState == 'ACTIVE' || runState == 'ENTERING'
}

// 熄灯随机事件是否正在生效：读事件框架写在维度 persistentData 里的 ActiveId。
function backroomDarknessOutageActive(level) {
    try {
        return String(backroomEventState(level).getString('ActiveId')) == BACKROOM_DARKNESS_CONFIG.outageEventId
    } catch (error) {
        backroomDarknessLog('读取事件状态', error)
        return false
    }
}

// 玩家脚底所在方块的方块光照等级；后室没有天光（has_skylight=false），方块光就是玩家所处亮度。
function backroomDarknessLight(level, player) {
    let pos = new BlockPos(Math.floor(Number(player.getX())), Math.floor(Number(player.getY())),
        Math.floor(Number(player.getZ())))
    return Number(level.getBrightness(LightLayer.BLOCK, pos))
}

// 触发一次：先在玩家附近播放 voice.man，再造成最大生命值 10% 的魔法伤害（无视护甲）。
function backroomDarknessTrigger(level, player) {
    try {
        level.playSound(null, player.getX(), player.getY(), player.getZ(), BACKROOM_DARKNESS_CONFIG.sound,
            BACKROOM_DARKNESS_CONFIG.soundSource, BACKROOM_DARKNESS_CONFIG.soundVolume,
            BACKROOM_DARKNESS_CONFIG.soundPitch)
    } catch (soundError) {
        backroomDarknessLog('音效', soundError)
    }
    try {
        let maxHealth = Number(player.getMaxHealth())
        if (!Number.isFinite(maxHealth) || maxHealth <= 0) return
        // KubeJS 2001 把 hurt 映射为脚本方法 attack(DamageSource, amount)。
        player.attack(player.damageSources().magic(), maxHealth * BACKROOM_DARKNESS_CONFIG.damageRatio)
    } catch (damageError) {
        backroomDarknessLog('伤害', damageError)
    }
}

PlayerEvents.tick(event => {
    try {
        let player = event.player
        if (player == null) return
        let owner = String(player.uuid)
        // Rhino 读取 player.tickCount 不可靠，门卫改用 JS 计数器，每 20 tick（1 秒）结算一次。
        let playerTicks = (backroomDarknessPlayerTickCounters[owner] || 0) + 1
        if (playerTicks < BACKROOM_DARKNESS_CONFIG.intervalTicks) {
            backroomDarknessPlayerTickCounters[owner] = playerTicks
            return
        }
        backroomDarknessPlayerTickCounters[owner] = 0
        if (!player.isAlive() || player.isCreative() || player.isSpectator()) return
        let level = player.getLevel()
        if (level.isClientSide()) return
        if (String(level.dimension) != BACKROOM_DARKNESS_CONFIG.dimension) return
        if (!backroomDarknessHasRun(level, player)) return
        // 先判定随机事件：只有熄灯事件生效期间才继续判亮度。
        if (!backroomDarknessOutageActive(level)) return
        let light = backroomDarknessLight(level, player)
        if (!Number.isFinite(light) || light > BACKROOM_DARKNESS_CONFIG.maxLight) return
        backroomDarknessTrigger(level, player)
    } catch (error) {
        backroomDarknessLog('玩家 tick', error)
    }
})

PlayerEvents.loggedOut(event => {
    if (event.player != null) delete backroomDarknessPlayerTickCounters[String(event.player.uuid)]
})
