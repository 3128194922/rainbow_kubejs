// priority: 1000
// Docker 通用型 - 交互处理（绑定玩家 / 潜行右键切换模式 / 右键打开 ApricityUI 控制面板）
const RAINBOW_DOCKER_ACTION_CHANNEL = 'rainbow_docker_action';
const RAINBOW_DOCKER_STATE_CHANNEL = 'rainbow_docker_state';
const RAINBOW_DOCKER_OPEN_CHANNEL = 'rainbow_docker_open';
// 控制面板操作允许的最大交互距离（平方值，8 格）
const RAINBOW_DOCKER_MAX_DISTANCE_SQ = 64;

// 去除模式名称中的 § 颜色代码，供页面纯文本显示。
function dockerStripColor(text) {
    return String(text == null ? '' : text).replace(/§./g, '');
}

// 清空方块库存（切换模式 / 手动清空时调用，防止上一模式映射物品残留）。
function dockerClearBlockInventory(be) {
    let inv = be.inventory;
    if (inv == null) return;
    for (let i = 0; i < inv.slots; i++) {
        if (!inv.getStackInSlot(i).isEmpty()) {
            inv.setStackInSlot(i, ItemStack.EMPTY);
        }
    }
}

// 解析整数参数，失败时返回默认值。
function dockerParseInt(value, fallback) {
    let parsed = parseInt(String(value), 10);
    if (isNaN(parsed)) return fallback;
    return parsed;
}

// 读取方块实体状态，构造供 ApricityUI 控制面板渲染的 JSON 数据。
function dockerBuildState(be, player, message, kind) {
    let pdata = be.persistentData;
    let edata = be.data;
    let mode = 0;
    if (pdata && pdata.mode != null) mode = pdata.mode;
    let modes = [];
    let names = global.DOCKER_MODE_NAMES;
    let descriptions = global.DOCKER_MODE_DESCRIPTIONS;
    for (let i = 0; i < names.length; i++) {
        modes.push({
            index: i,
            name: dockerStripColor(names[i]),
            description: descriptions && descriptions[i] ? String(descriptions[i]) : ''
        });
    }
    let boundUuid = '';
    if (edata && edata.uuid) boundUuid = String(edata.uuid);
    let ownerName = '';
    let ownerOnline = false;
    if (boundUuid != '') {
        let owner = null;
        try {
            owner = be.level.server.getPlayerList().getPlayer(UUID.fromString(boundUuid));
        } catch (error) {
            owner = null;
        }
        if (owner != null) {
            ownerName = String(owner.getName().getString());
            ownerOnline = true;
        } else {
            ownerName = '离线玩家';
        }
    }
    let usedSlots = 0;
    let totalSlots = 0;
    let inv = be.inventory;
    if (inv != null) {
        totalSlots = inv.slots;
        for (let i = 0; i < inv.slots; i++) {
            if (!inv.getStackInSlot(i).isEmpty()) usedSlots++;
        }
    }
    let pos = be.blockPos;
    let selfUuid = String(player.getStringUuid());
    let ownerIsSelf = boundUuid != '' && boundUuid == selfUuid;
    let powered = false;
    try {
        powered = be.level.hasNeighborSignal(pos);
    } catch (error) {
        powered = false;
    }
    return {
        x: pos.getX(),
        y: pos.getY(),
        z: pos.getZ(),
        mode: mode,
        modes: modes,
        bound: boundUuid != '',
        ownerName: ownerName,
        ownerOnline: ownerOnline,
        ownerIsSelf: ownerIsSelf,
        canControl: boundUuid == '' || ownerIsSelf,
        powered: powered,
        usedSlots: usedSlots,
        totalSlots: totalSlots,
        message: message != null ? String(message) : '',
        messageKind: kind != null ? String(kind) : 'info'
    };
}

// 向客户端发送控制面板状态；打开页面时走 open 通道，页面已打开时走 state 通道。
function dockerSendState(player, be, channel, message, kind) {
    try {
        player.sendData(channel, { payload: JSON.stringify(dockerBuildState(be, player, message, kind)) });
    } catch (error) {
        console.log('[Docker] 同步控制面板状态失败: ' + error);
    }
}

// 按坐标定位玩家附近的 Docker 方块实体，坐标不合法或距离过远返回 null。
function dockerLocate(level, x, y, z, player) {
    let dx = player.x - (x + 0.5);
    let dy = player.y - (y + 0.5);
    let dz = player.z - (z + 0.5);
    if (dx * dx + dy * dy + dz * dz > RAINBOW_DOCKER_MAX_DISTANCE_SQ) return null;
    let pos = new BlockPos(x, y, z);
    let block = level.getBlock(pos);
    if (block == null || String(block.id) != 'rainbow:docker') return null;
    return level.getBlockEntity(pos);
}

BlockEvents.rightClicked("rainbow:docker", event => {
    let player = event.player;
    let block = event.block;
    let hand = event.getHand().toString();
    // 只处理主手交互，防止副手重复触发
    if (hand === "OFF_HAND") return;

    let be = block.entity;
    if (!be) return;

    let pdata = be.persistentData;
    if (!pdata) return;

    let edata = be.data;
    if (!edata) {
        edata = {};
        be.data = edata;
    }

    let mode = pdata.mode || 0;
    let boundUuid = edata.uuid || null;

    if (player.isCrouching()) {
        //event.cancel();

        // 未绑定 → 潜行右键绑定当前玩家
        if (!boundUuid) {
            edata.uuid = player.getStringUuid();
            player.tell("§a[Docker] 已绑定到你 §7| §a模式: " + global.DOCKER_MODE_NAMES[mode] + " §7| §a潜行右键切换模式");
            return;
        }

        // 已绑定给当前玩家 → 切换模式并清空物品
        if (boundUuid === player.getStringUuid()) {
            pdata.mode = (mode + 1) % 6;
            // 清空 docker 物品，防止上一模式映射物品残留
            dockerClearBlockInventory(be);
            player.tell("§a[Docker] 切换至模式: " + global.DOCKER_MODE_NAMES[pdata.mode]);
            return;
        }

        // 已绑定给其他玩家
        let owner = player.server.getPlayerList().getPlayer(UUID.fromString(boundUuid));
        let ownerName = owner ? owner.getName().getString() : "离线玩家";
        player.tell("§c[Docker] 已绑定给 §e" + ownerName + "§c，无法切换模式");
        return;
    }

    // 普通右键：打开 ApricityUI 控制面板（切换模式 / 绑定 / 清空缓存）
    dockerSendState(player, be, RAINBOW_DOCKER_OPEN_CHANNEL, "", "info");
});

// ApricityUI 控制面板操作：服务端逐次校验坐标、方块类型、距离与绑定归属。
NetworkEvents.dataReceived(RAINBOW_DOCKER_ACTION_CHANNEL, event => {
    let player = event.player;
    if (player == null) return;
    let level = player.level;
    if (level.isClientSide()) return;
    let action = String(event.data.action || '');
    let x = dockerParseInt(event.data.x, 0);
    let y = dockerParseInt(event.data.y, 0);
    let z = dockerParseInt(event.data.z, 0);
    let be = dockerLocate(level, x, y, z, player);
    if (be == null) {
        player.tell("§c[Docker] 方块已失效或距离过远，请重新打开控制面板。");
        return;
    }
    let pdata = be.persistentData;
    if (pdata == null) return;
    let edata = be.data;
    if (edata == null) {
        edata = {};
        be.data = edata;
    }
    let boundUuid = '';
    if (edata.uuid) boundUuid = String(edata.uuid);
    let selfUuid = String(player.getStringUuid());

    if (action == 'refresh') {
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "", "info");
        return;
    }

    // 已绑定给其他玩家时，拒绝一切状态修改
    if (boundUuid != '' && boundUuid != selfUuid) {
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "该 Docker 已绑定给其他玩家，无法操作。", "danger");
        return;
    }

    if (action == 'bind') {
        if (boundUuid != '') {
            dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "该 Docker 已绑定到你。", "info");
            return;
        }
        edata.uuid = selfUuid;
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "已绑定到你。", "success");
        return;
    }

    if (action == 'unbind') {
        if (boundUuid == '') {
            dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "该 Docker 尚未绑定玩家。", "info");
            return;
        }
        edata.uuid = '';
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "已解除绑定。", "success");
        return;
    }

    if (action == 'switch') {
        let mode = dockerParseInt(event.data.mode, -1);
        if (mode < 0 || mode >= global.DOCKER_MODE_NAMES.length) {
            dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "无效的模式编号。", "danger");
            return;
        }
        if (boundUuid == '') {
            dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "请先绑定到你，再切换模式。", "warning");
            return;
        }
        pdata.mode = mode;
        // 清空 docker 物品，防止上一模式映射物品残留
        dockerClearBlockInventory(be);
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "已切换至模式: " + dockerStripColor(global.DOCKER_MODE_NAMES[mode]), "success");
        return;
    }

    if (action == 'clear') {
        dockerClearBlockInventory(be);
        dockerSendState(player, be, RAINBOW_DOCKER_STATE_CHANNEL, "已清空方块缓存物品。", "success");
        return;
    }
});
