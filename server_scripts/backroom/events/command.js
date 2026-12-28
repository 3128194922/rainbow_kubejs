// priority: 0
// 后室随机事件快捷指令（需权限等级 2）：
//   /backroomevent list           列出配置里的全部事件与当前状态
//   /backroomevent start <id>     立刻触发指定事件（忽略冷却与随机判定）
//   /backroomevent random         按配置权重随机触发一个当前可用事件
//   /backroomevent stop           立刻结束当前事件
// 复用 events/main.js 的 backroomEventStart / backroomEventStop / backroomEventChoose；
// 目标维度固定为后室维度（执行者不必在后室内），但该维度里必须有处于有效本局的玩家，
// 否则下一 tick 框架会按「本局结束」把事件收回。

function backroomEventCommandLevel(source) {
    let server = source.getServer()
    if (server == null) return null
    for (let level of server.getAllLevels()) {
        try {
            if (String(level.dimension) == BACKROOM_EVENT_DIMENSION) return level
        } catch (error) {
            backroomEventLog('指令读取维度', error)
        }
    }
    return null
}

function backroomEventCommandReply(source, message, failure) {
    let component = Component.literal(message)
    if (failure) {
        source.sendFailure(component)
        return 0
    }
    source.sendSuccess(component, false)
    return 1
}

// 当前有事件进行中或仍在分帧收尾时不允许再触发，避免 ActiveId 与 PendingId 叠加。
function backroomEventCommandBusy(state) {
    let activeId = state.getString('ActiveId')
    if (activeId != '') {
        return '当前已有事件进行中（' + activeId + '），请先 /backroomevent stop'
    }
    let pendingId = state.getString('PendingId')
    if (pendingId != '') {
        return '上一事件仍在分帧收尾（' + pendingId + '），请稍候'
    }
    return null
}

// 校验后室维度、有效本局与空闲状态；失败时返回 error 文本。
function backroomEventCommandTarget(source) {
    let level = backroomEventCommandLevel(source)
    if (level == null) return { error: '找不到后室维度' }
    if (!backroomEventHasRun(level)) return { error: '后室里没有处于有效本局的玩家，无法触发事件' }
    let state = backroomEventState(level)
    let busy = backroomEventCommandBusy(state)
    if (busy != null) return { error: busy }
    return { level: level, state: state, tick: Number(level.getTime()) }
}

function backroomEventCommandIds() {
    let ids = []
    let entries = BACKROOM_EVENT_CONFIG.events
    if (entries == null) return ids
    for (let entry of entries) {
        if (entry != null && entry.id != null) ids.push(String(entry.id))
    }
    return ids
}

function backroomEventCommandStart(source, id) {
    let target = backroomEventCommandTarget(source)
    if (target.error != null) return backroomEventCommandReply(source, '§c' + target.error, true)
    let entry = backroomEventEntry(id)
    if (entry == null) {
        return backroomEventCommandReply(source,
            '§c配置里没有事件 ' + id + '，可用：' + backroomEventCommandIds().join('、'), true)
    }
    let definition = global.backroomEvents[id]
    if (definition == null) {
        return backroomEventCommandReply(source, '§c事件 ' + id + ' 未注册（实现文件未加载或加载失败）', true)
    }
    backroomEventStart(target.level, target.state, target.tick, { entry: entry, def: definition, weight: 1 })
    if (target.state.getString('ActiveId') != String(id)) {
        return backroomEventCommandReply(source, '§c事件 ' + id + ' 启动失败，请查看服务端日志', true)
    }
    return backroomEventCommandReply(source, '§a已触发后室事件：' + id, false)
}

function backroomEventCommandRandom(source) {
    let target = backroomEventCommandTarget(source)
    if (target.error != null) return backroomEventCommandReply(source, '§c' + target.error, true)
    let chosen = backroomEventChoose(target.level, target.state, target.tick)
    if (chosen == null) {
        return backroomEventCommandReply(source, '§c当前没有可触发的后室事件（可能被禁用、冷却中或条件不满足）', true)
    }
    backroomEventStart(target.level, target.state, target.tick, chosen)
    let started = target.state.getString('ActiveId')
    if (started == '') return backroomEventCommandReply(source, '§c随机事件启动失败，请查看服务端日志', true)
    return backroomEventCommandReply(source, '§a已随机触发后室事件：' + started, false)
}

function backroomEventCommandStop(source) {
    let level = backroomEventCommandLevel(source)
    if (level == null) return backroomEventCommandReply(source, '§c找不到后室维度', true)
    let state = backroomEventState(level)
    let activeId = state.getString('ActiveId')
    if (activeId == '') return backroomEventCommandReply(source, '§c当前没有进行中的后室事件', true)
    backroomEventStop(level, state, Number(level.getTime()), '指令结束')
    return backroomEventCommandReply(source, '§a已结束后室事件：' + activeId, false)
}

function backroomEventCommandList(source) {
    let level = backroomEventCommandLevel(source)
    if (level == null) return backroomEventCommandReply(source, '§c找不到后室维度', true)
    let state = backroomEventState(level)
    let tick = Number(level.getTime())
    let cooldowns = backroomEventCooldowns(state)
    let activeId = state.getString('ActiveId')
    let entries = BACKROOM_EVENT_CONFIG.events
    let lines = []
    if (entries == null || entries.length == 0) {
        lines.push('§e配置里没有后室事件')
    } else {
        for (let entry of entries) {
            if (entry == null || entry.id == null) continue
            let id = String(entry.id)
            let tags = []
            if (entry.enabled == false) tags.push('§c禁用')
            if (global.backroomEvents[id] == null) tags.push('§c未注册')
            if (activeId == id) tags.push('§a生效中')
            let remaining = Math.max(0, Math.ceil((Number(cooldowns.getLong(id)) - tick) / 20))
            if (remaining > 0) tags.push('冷却 ' + remaining + 's')
            lines.push('§7- §f' + id + (tags.length > 0 ? ' §7[' + tags.join(' ') + '§7]' : ''))
        }
    }
    lines.push('§7当前事件：' + (activeId == '' ? '无' : activeId) + '；系统总开关：' +
        (BACKROOM_EVENT_CONFIG.enabled == false ? '关闭' : '开启'))
    let result = 0
    for (let line of lines) {
        source.sendSuccess(Component.literal(line), false)
        result = 1
    }
    return result
}

ServerEvents.commandRegistry(event => {
    let { commands: Commands, arguments: Arguments } = event
    event.register(
        Commands.literal('backroomevent')
            .requires(source => source.hasPermission(2))
            .then(Commands.literal('list')
                .executes(ctx => backroomEventCommandList(ctx.source)))
            .then(Commands.literal('random')
                .executes(ctx => backroomEventCommandRandom(ctx.source)))
            .then(Commands.literal('stop')
                .executes(ctx => backroomEventCommandStop(ctx.source)))
            .then(Commands.literal('start')
                .then(Commands.argument('id', Arguments.STRING.create(event))
                    .suggests((ctx, builder) => {
                        for (let id of backroomEventCommandIds()) builder.suggest(id)
                        return builder.buildFuture()
                    })
                    .executes(ctx => backroomEventCommandStart(ctx.source, Arguments.STRING.getResult(ctx, 'id')))))
    )
})
