// priority: 0
// 后室随机事件：密码失效（持续 1 分钟，durationTicks=1200）。
// 效果期间，后室里的铁门（minecraft:iron_door）不再需要红石或密码：玩家右键即可直接打开/关闭。
// 事件是否生效直接读事件框架写在维度 persistentData 里的 ActiveId，不额外维护计时。
// 房间 NBT 里的铁门是上下两半（minecraft:iron_door，half=lower/upper），两半一起切换并播放铁门音效。

const BACKROOM_PASSWORD_EVENT_ID = 'password_failure'
const BACKROOM_PASSWORD_DOOR_ID = 'minecraft:iron_door'
const BACKROOM_PASSWORD_DIMENSION = 'backroomroguelike:backroom'
const BACKROOM_PASSWORD_SOUND_OPEN = 'minecraft:block.iron_door.open'
const BACKROOM_PASSWORD_SOUND_CLOSE = 'minecraft:block.iron_door.close'

let backroomPasswordErrors = {}

function backroomPasswordLog(key, error) {
    let now = Date.now()
    if (backroomPasswordErrors[key] != null && now - backroomPasswordErrors[key] < 60000) return
    backroomPasswordErrors[key] = now
    console.log('[后室事件][密码失效] ' + key + ': ' + error)
}

function backroomPasswordPlayers(ctx) {
    let players = []
    for (let player of ctx.level.players) {
        if (player == null) continue
        try {
            if (String(player.getLevel().dimension) != BACKROOM_PASSWORD_DIMENSION) continue
        } catch (error) {
            continue
        }
        players.push(player)
    }
    return players
}

function backroomPasswordAnnounce(ctx, message, soundId) {
    for (let player of backroomPasswordPlayers(ctx)) {
        try {
            player.tell(message)
            player.playNotifySound(soundId, 'players', 1, 1)
        } catch (error) {
            backroomPasswordLog('广播', error)
        }
    }
}

// 事件框架（events/main.js）把当前事件 id 写在维度 persistentData 的 ActiveId 里。
function backroomPasswordActive(level) {
    try {
        return String(backroomEventState(level).getString('ActiveId')) == BACKROOM_PASSWORD_EVENT_ID
    } catch (error) {
        backroomPasswordLog('读取事件状态', error)
        return false
    }
}

function backroomPasswordIsDoor(level, pos) {
    try {
        let key = ForgeRegistries.BLOCKS.getKey(level.getBlockState(pos).getBlock())
        return key != null && String(key) == BACKROOM_PASSWORD_DOOR_ID
    } catch (error) {
        backroomPasswordLog('读取方块 id', error)
        return false
    }
}

// 切换铁门开关：上下两半一起改 OPEN，并播放对应开关音效。
function backroomPasswordToggleDoor(level, pos) {
    let state = level.getBlockState(pos)
    let isOpen = String(state.getValue(BlockStateProperties.OPEN)) == 'true'
    let targetOpen = !isOpen
    let openValue = JavaBoolean[targetOpen ? 'TRUE' : 'FALSE']
    let half = String(state.getValue(BlockStateProperties.DOUBLE_BLOCK_HALF))
    let otherPos = half == 'LOWER' ? pos.above() : pos.below()
    level.setBlockAndUpdate(pos, state.setValue(BlockStateProperties.OPEN, openValue))
    if (backroomPasswordIsDoor(level, otherPos)) {
        let otherState = level.getBlockState(otherPos)
        level.setBlockAndUpdate(otherPos, otherState.setValue(BlockStateProperties.OPEN, openValue))
    }
    level.playSound(null, pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5,
        targetOpen ? BACKROOM_PASSWORD_SOUND_OPEN : BACKROOM_PASSWORD_SOUND_CLOSE, 'blocks', 1.0, 1.0)
}

global.backroomEventRegister({
    id: BACKROOM_PASSWORD_EVENT_ID,
    durationTicks: 1200,
    canStart(ctx) {
        return true
    },
    start(ctx) {
        backroomPasswordAnnounce(ctx, '密码失效：铁门可直接右键打开（持续 1 分钟）', BACKROOM_PASSWORD_SOUND_OPEN)
        console.log('[后室事件][密码失效] 开始，持续 ' + Math.floor(backroomEventParam(ctx, 'durationTicks', 1200)) + ' tick')
    },
    stop(ctx, reason) {
        backroomPasswordAnnounce(ctx, '密码已恢复：铁门重新上锁', BACKROOM_PASSWORD_SOUND_CLOSE)
        console.log('[后室事件][密码失效] 结束（' + reason + '）')
        return true
    }
})

// 右键铁门：仅在事件生效且位于后室时切换开关。cancel 必须放在 try/catch 之外，
// 否则 KubeJS 用异常实现的 cancel 会被 catch 吞掉。
BlockEvents.rightClicked(event => {
    let handled = false
    try {
        let level = event.level
        if (level.isClientSide()) return
        if (String(event.hand) != 'MAIN_HAND') return
        if (String(level.dimension) != BACKROOM_PASSWORD_DIMENSION) return
        if (String(event.block.id) != BACKROOM_PASSWORD_DOOR_ID) return
        if (event.player == null) return
        if (!backroomPasswordActive(level)) return
        backroomPasswordToggleDoor(level, event.block.pos)
        handled = true
    } catch (error) {
        backroomPasswordLog('右键铁门', error)
    }
    if (handled) event.cancel()
})
