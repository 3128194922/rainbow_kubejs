// priority: 200
// 傻子村民悬赏板（ApricityUI 页面 + KubeJS 网络同步）、悬赏委托书定位与 GatewaysJS 传送门单次生成。
const RAINBOW_BOUNTY_CFG = global.RAINBOW_BOUNTY_CONFIG;
const RAINBOW_BOUNTY_STATE_KEY = 'RainbowBountyActive';
const RAINBOW_BOUNTY_CARD_KEY = 'RainbowBounty';
const RAINBOW_BOUNTY_ACTION_CHANNEL = 'rainbow_bounty_action';
const RAINBOW_BOUNTY_STATE_CHANNEL = 'rainbow_bounty_state';
const RAINBOW_BOUNTY_OPEN_CHANNEL = 'rainbow_bounty_open';

// 在主入口统一启用当前悬赏配置对应的 GatewaysJS 传送门。
rainbowBountyRegisterGateways();

function rainbowBountyDefinition(id) {
    for (let bounty of RAINBOW_BOUNTY_CFG.bounties) {
        if (bounty.id == id) return bounty;
    }
    return null;
}

function rainbowBountyReadState(player) {
    let data = player.persistentData;
    if (!data.contains(RAINBOW_BOUNTY_STATE_KEY)) return null;
    let tag = data.getCompound(RAINBOW_BOUNTY_STATE_KEY);
    return {
        id: tag.getString('id'),
        token: tag.getString('token'),
        status: tag.getString('status'),
        dimension: tag.getString('dimension'),
        x: tag.getInt('x'),
        y: tag.getInt('y'),
        z: tag.getInt('z')
    };
}

function rainbowBountyWriteState(player, state) {
    let tag = new CompoundTag();
    tag.putString('id', state.id);
    tag.putString('token', state.token);
    tag.putString('status', state.status);
    tag.putString('dimension', state.dimension);
    tag.putInt('x', state.x);
    tag.putInt('y', state.y);
    tag.putInt('z', state.z);
    player.persistentData.put(RAINBOW_BOUNTY_STATE_KEY, tag);
}

function rainbowBountyReadCard(item) {
    let nbt = item.nbt;
    if (nbt == null || !nbt.contains(RAINBOW_BOUNTY_CARD_KEY)) return null;
    let tag = nbt.getCompound(RAINBOW_BOUNTY_CARD_KEY);
    return { owner: tag.getString('owner'), id: tag.getString('id'), token: tag.getString('token') };
}

function rainbowBountyBoardNearby(player) {
    let data = player.persistentData;
    let now = player.level.getTime();
    let elapsed = now - data.getLong('RainbowBountyBoardTime');
    if (elapsed < 0 || elapsed > 1200) return false;
    if (data.getString('RainbowBountyBoardDimension') != rainbowBountyDimension(player.level)) return false;
    let dx = player.x - data.getDouble('RainbowBountyBoardX');
    let dy = player.y - data.getDouble('RainbowBountyBoardY');
    let dz = player.z - data.getDouble('RainbowBountyBoardZ');
    return dx * dx + dy * dy + dz * dz <= 64;
}

// 悬赏板最多同时展示 5 项；可用悬赏不足时全部展示，超过时无重复随机抽取并写入玩家数据。
function rainbowBountyPrepareOffers(player) {
    let desired = RAINBOW_BOUNTY_CFG.offerCount;
    if (desired == null) desired = 5;
    let offerCount = Math.max(1, Math.min(5, Math.floor(desired)));
    let data = player.persistentData;
    let previous = [];
    for (let i = 0; i < data.getInt('RainbowBountyOfferCount'); i++) {
        previous.push(data.getString('RainbowBountyOffer' + i));
    }
    let offers = rainbowBountyPickOffers(RAINBOW_BOUNTY_CFG.bounties, offerCount,
        gatewayId => Gateway.exists(gatewayId), Math.random, previous);
    data.putString('RainbowBountyBoardToken', String(UUID.randomUUID()));
    data.putInt('RainbowBountyOfferCount', offers.length);
    for (let i = 0; i < offers.length; i++) data.putString('RainbowBountyOffer' + i, offers[i].id);
    return offers;
}

function rainbowBountyCurrentView(player) {
    let state = rainbowBountyReadState(player);
    if (state == null) return null;
    let bounty = rainbowBountyDefinition(state.id);
    if (bounty == null) return null;
    let sameDimension = state.dimension == rainbowBountyDimension(player.level);
    let distance = -1;
    if (sameDimension) {
        let dx = player.x - state.x;
        let dy = player.y - state.y;
        let dz = player.z - state.z;
        distance = Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz) * 10) / 10;
    }
    return {
        id: state.id,
        name: bounty.name,
        status: state.status,
        dimension: state.dimension,
        x: state.x,
        y: state.y,
        z: state.z,
        sameDimension: sameDimension,
        distance: distance
    };
}

// 供 ApricityUI 页面渲染的 JSON 状态；页面脚本通过客户端网络事件读取。
function rainbowBountyBuildState(player, message, kind) {
    let data = player.persistentData;
    let offers = [];
    for (let i = 0; i < data.getInt('RainbowBountyOfferCount'); i++) {
        let bounty = rainbowBountyDefinition(data.getString('RainbowBountyOffer' + i));
        if (bounty == null) continue;
        let gatewayId = rainbowBountyGatewayId(bounty);
        if (gatewayId == null || !Gateway.exists(gatewayId)) continue;
        offers.push(rainbowBountyOfferView(bounty));
    }
    let current = rainbowBountyCurrentView(player);
    return {
        nearby: true,
        token: data.getString('RainbowBountyBoardToken'),
        offers: offers,
        current: current,
        canAccept: current == null || current.status != 'accepted',
        message: message != null ? String(message) : '',
        messageKind: kind != null ? String(kind) : 'info'
    };
}

function rainbowBountyOfflineState(message) {
    return {
        nearby: false,
        token: '',
        offers: [],
        current: null,
        canAccept: false,
        message: message != null ? String(message) : '',
        messageKind: 'warning'
    };
}

function rainbowBountySendState(player, channel, message, kind) {
    try {
        player.sendData(channel, { payload: JSON.stringify(rainbowBountyBuildState(player, message, kind)) });
    } catch (error) {
        console.log('[悬赏] 同步悬赏板状态失败: ' + error);
    }
}

// 傻子村民交互：记录本次悬赏板位置，抽取选项并通知客户端打开 ApricityUI 页面。
function rainbowBountyOpenBoard(player) {
    rainbowBountyPrepareOffers(player);
    rainbowBountySendState(player, RAINBOW_BOUNTY_OPEN_CHANNEL, '', 'info');
}

ItemEvents.entityInteracted(event => {
    let level = event.getLevel();
    if (level.isClientSide() || String(event.getHand()) != 'MAIN_HAND') return;
    let target = event.getTarget();
    if (target == null || String(target.getType()) != 'minecraft:villager') return;
    try {
        let profession = ForgeRegistries.VILLAGER_PROFESSIONS.getKey(target.getVillagerData().getProfession());
        if (String(profession) != 'minecraft:nitwit') return;
        let player = event.getPlayer();
        let data = player.persistentData;
        data.putLong('RainbowBountyBoardTime', level.getTime());
        data.putString('RainbowBountyBoardDimension', rainbowBountyDimension(level));
        data.putDouble('RainbowBountyBoardX', target.x);
        data.putDouble('RainbowBountyBoardY', target.y);
        data.putDouble('RainbowBountyBoardZ', target.z);
        rainbowBountyOpenBoard(player);
    } catch (error) {
        console.log('[悬赏] 打开村民界面失败: ' + error);
        return;
    }
    // KubeJS 6 的 cancel() 会抛出 EventExit；放在 try/catch 外，由事件框架正常处理。
    event.cancel();
});

// ApricityUI 页面按钮：统一走 KubeJS 自定义网络通道，服务端逐次校验位置、令牌与可见选项。
NetworkEvents.dataReceived(RAINBOW_BOUNTY_ACTION_CHANNEL, event => {
    let player = event.player;
    if (player == null) return;
    let action = String(event.data.action || '');
    let token = String(event.data.token || '');
    let bountyId = String(event.data.id || '');
    try {
        if (!rainbowBountyBoardNearby(player)) {
            player.sendData(RAINBOW_BOUNTY_STATE_CHANNEL, {
                payload: JSON.stringify(rainbowBountyOfflineState('请靠近傻子村民重新打开悬赏界面。'))
            });
            return;
        }
        let data = player.persistentData;
        let boardToken = data.getString('RainbowBountyBoardToken');
        if (action == 'refresh') {
            if (boardToken == '') rainbowBountyPrepareOffers(player);
            rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '', 'info');
            return;
        }
        if (action == 'reroll') {
            if (token != boardToken) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '', 'info');
                return;
            }
            rainbowBountyPrepareOffers(player);
            rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '已更换一批悬赏。', 'info');
            return;
        }
        if (action == 'abandon') {
            if (token != boardToken) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '', 'info');
                return;
            }
            data.remove(RAINBOW_BOUNTY_STATE_KEY);
            player.tell('§e当前委托已放弃，旧委托书将失效。');
            rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '当前委托已放弃，旧委托书将失效。', 'warning');
            return;
        }
        if (action == 'accept') {
            if (token != boardToken) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '', 'info');
                return;
            }
            let offered = false;
            for (let i = 0; i < data.getInt('RainbowBountyOfferCount'); i++) {
                if (data.getString('RainbowBountyOffer' + i) == bountyId) offered = true;
            }
            if (!offered) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '这项悬赏已不在当前悬赏板中，请换一批后重试。', 'warning');
                return;
            }
            let bounty = rainbowBountyDefinition(bountyId);
            if (bounty == null || !Gateway.exists(rainbowBountyGatewayId(bounty))) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '这项悬赏的传送门尚未注册，请联系管理者。', 'danger');
                return;
            }
            let current = rainbowBountyReadState(player);
            // 配置删除的旧悬赏不再占用接取名额；新凭证会覆盖失效的旧记录。
            if (current != null && current.status == 'accepted' && rainbowBountyDefinition(current.id) != null) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '你已有未触发的悬赏。请先完成手中的委托。', 'warning');
                return;
            }
            let target = rainbowBountyFindTarget(player.level, player, RAINBOW_BOUNTY_CFG, Math.random);
            if (target == null) {
                rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '暂时找不到符合群系和地形要求的坐标，请稍后重试。', 'warning');
                return;
            }
            let contractToken = String(UUID.randomUUID());
            let state = {
                id: bounty.id, token: contractToken, status: 'accepted', dimension: target.dimension,
                x: target.x, y: target.y, z: target.z
            };
            let card = Item.of(RAINBOW_BOUNTY_CFG.contractItem, {
                RainbowBounty: { owner: String(player.getUuid()), id: bounty.id, name: bounty.name, token: contractToken }
            });
            rainbowBountyWriteState(player, state);
            player.give(card);
            player.tell('§a已接取悬赏：§f' + bounty.name + '§a。手持委托书右键查看坐标。');
            rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '已接取悬赏：' + bounty.name + '。委托书已放入背包。', 'success');
            return;
        }
        rainbowBountySendState(player, RAINBOW_BOUNTY_STATE_CHANNEL, '', 'info');
    } catch (error) {
        console.log('[悬赏] 处理悬赏板操作失败: ' + error);
        try {
            player.sendData(RAINBOW_BOUNTY_STATE_CHANNEL, {
                payload: JSON.stringify(rainbowBountyOfflineState('处理操作失败，请查看服务器日志。'))
            });
        } catch (sendError) {
            console.log('[悬赏] 回传错误状态失败: ' + sendError);
        }
    }
});

ItemEvents.rightClicked(RAINBOW_BOUNTY_CFG.contractItem, event => {
    let level = event.getLevel();
    if (level.isClientSide() || String(event.getHand()) != 'MAIN_HAND') return;
    let player = event.getPlayer();
    let item = event.getItem();
    try {
        let card = rainbowBountyReadCard(item);
        let state = rainbowBountyReadState(player);
        if (card == null || state == null || state.status != 'accepted' ||
            card.owner != String(player.getUuid()) || card.id != state.id || card.token != state.token) {
            player.tell('§c这张委托书不属于你当前接取的悬赏，或已被使用。');
            return;
        }
        let bounty = rainbowBountyDefinition(state.id);
        if (bounty == null) {
            player.tell('§c悬赏配置已失效，请联系管理者。');
            return;
        }
        let playerPos = {
            uuid: String(player.getUuid()), dimension: rainbowBountyDimension(level),
            x: player.x, y: player.y, z: player.z
        };
        if (!rainbowBountyCanTrigger(playerPos, state, card, RAINBOW_BOUNTY_CFG.triggerRadius)) {
            let dx = player.x - state.x;
            let dy = player.y - state.y;
            let dz = player.z - state.z;
            let distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
            player.tell('§e' + bounty.name + ' §f目标：' + state.dimension +
                ' §bX ' + state.x + ' Y ' + state.y + ' Z ' + state.z +
                '§f；当前距离约 ' + distance.toFixed(1) + ' 格。');
            return;
        }
        if (!Gateway.exists(rainbowBountyGatewayId(bounty))) {
            player.tell('§c对应传送门未注册，委托书没有消耗。');
            return;
        }
        let spawn = rainbowBountyFindSpawn(level, state, RAINBOW_BOUNTY_CFG.biomeBlacklist,
            RAINBOW_BOUNTY_CFG.spawnSearchRadius);
        if (spawn == null) {
            player.tell('§c目标附近暂时没有安全传送门位置，请清理场地后重试。');
            return;
        }
        let gate = Gateway.builder(rainbowBountyGatewayId(bounty))
            .pos(spawn.x + 0.5, spawn.y, spawn.z + 0.5)
            .summoner(player)
            .spawn(level);
        if (gate == null) {
            player.tell('§c传送门生成失败，委托书没有消耗。');
            return;
        }
        // 成功后先写已触发状态，再消耗凭证，阻止重复右键刷门。
        state.status = 'spawned';
        rainbowBountyWriteState(player, state);
        item.shrink(1);
        player.tell('§a悬赏传送门已在 X ' + spawn.x + ' Y ' + spawn.y + ' Z ' + spawn.z + ' 生成。');
    } catch (error) {
        console.log('[悬赏] 委托书触发失败: ' + error);
        player.tell('§c悬赏触发失败，请查看服务器日志。');
    }
});
