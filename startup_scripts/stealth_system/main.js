// priority: 0
// ==========================================
// 潜行系统 - 启动端：isStealth 隐匿状态读写 + 即时索敌监听
// Stealth System (Startup) - stealth state & instant tracking
// ==========================================
// 本文件用纯 KubeJS 维护玩家隐匿状态（不依赖 StealthAPI 等外部 mod）：
//   - 状态存储在玩家 persistentData 的布尔键 `isStealth`（默认 true，自动持久化）；
//   - 被任意怪物索敌锁定目标时（LivingChangeTargetEvent 监听）立即置 false；
//     （该事件同时覆盖传统 Goal 的 MOB_TARGET 与 Brain/Behavior 的 BEHAVIOR_TARGET）
//   - 恢复 true 采用"定时恢复"而非轮询扫描：每次被索敌后排队一个
//     5 秒（100 tick）的恢复回调；5 秒内再次被索敌则通过令牌机制作废旧
//     回调并重新排队（等价于重置 5 秒），5 秒内未再被索敌才自动恢复 true。
//     全程零轮询扫描开销，无需 server_scripts 兜底扫描。
//
// 即时事件必须放这里：ForgeEvents.onEvent 在 KubeJS 1.20.1 是 startup 专用 API。
// 对外暴露 global.getStealthState / global.setStealthState：
//   - startup_scripts 定义，服务端与客户端双侧加载，供饰属性计算（server/client）
//     与 server_scripts/stealth_system 的网络同步共用。
//   - global.getStealthState 语义与请求声明一致：非 Player / 字段缺失 / 异常均视为 true。
// ==========================================

// 隐匿状态 NBT 键名（布尔）。与旧 StealthAPI 数据键一致，卸载 mod 后旧存档仍兼容
const STEALTH_KEY = 'isStealth';

// 潜行流派统一使用的隐匿 buff：与 wildscapes:illusionist_necklace 相同的虚化效果。
// 旧存档/旧技能可能仍带 rainbow:invisible，读取时同时兼容，后续统一写入新 ID。
const STEALTH_BUFF_ID = 'wildscapes:intangibility';
const LEGACY_STEALTH_BUFF_ID = 'rainbow:invisible';

// 幻术师项链：手持项链蹲下攻击后进入冷却，避免“攻击不断、隐身不断”。
// 冷却期间 Wildscapes 的 Intangibility.isActive 会被 Hotai 补丁判为 false，
// 虚化效果立即失效；冷却结束后仍需保持蹲下+持有项链才会重新生效。
const ILLUSIONIST_NECKLACE_ID = 'wildscapes:illusionist_necklace';
const NECKLACE_ATTACK_COOLDOWN_TICKS = 100; // 5 秒

// 被索敌识破后保持隐匿 false 的时长（tick）。5 秒 = 100 tick：
// 期间即使怪物消失也不会提前恢复，保证"被识破后持续暴露"的手感。
const STEALTH_BREAK_TICKS = 100;

// 每个玩家当前生效的恢复回调令牌（uuid -> token）。
// 每次被索敌令牌 +1 并重新排队 5s 恢复；旧回调执行时若令牌不匹配
// （期间再次被索敌）则直接作废，实现"再次索敌重置 5s"。
let stealthRecoverToken = {};

/**
 * 读取实体的隐匿状态（纯 KubeJS 实现，替代原 StealthData 反射）。
 * 规则：持久化键缺失 / 非 Player / 读异常时一律返回 true。
 * 注意：客户端 persistentData 不同步，返回的 true 仅为默认兜底，
 * 客户端真实状态由 server_scripts/stealth_system 网络推送获得。
 */
global.getStealthState = (entity) => {
    try {
        // 空实体防御
        if (entity === null) return true;
        if (entity === undefined) return true;

        let tag = entity.persistentData;
        if (tag === null) return true;
        if (tag === undefined) return true;

        // 键缺失时视为 true
        if (!tag.contains(STEALTH_KEY)) return true;
        return tag.getBoolean(STEALTH_KEY);
    } catch (err) {
        console.log(`[stealth_system] getStealthState 读取失败: ${err}`);
        return true;
    }
};

/**
 * 写入玩家隐匿状态（服务端兜底扫描 / 即时索敌监听使用）。
 */
global.setStealthState = (player, value) => {
    try {
        if (player === null) return;
        if (player === undefined) return;

        let tag = player.persistentData;
        if (tag === null) return;
        if (tag === undefined) return;

        tag.putBoolean(STEALTH_KEY, value);
    } catch (err) {
        console.log(`[stealth_system] setStealthState 写入失败: ${err}`);
    }
};

// ==========================================
// 即时置 false + 定时恢复：监听怪物索敌变更事件（Forge 原生事件）
// 覆盖传统 Goal（LivingTargetType.MOB_TARGET）与
// Brain/Behavior（LivingTargetType.BEHAVIOR_TARGET）两套索敌路径。
// 当新目标为玩家时立即写 false，并为该玩家排队一个 5 秒（100 tick）
// 的恢复回调；期间再次被索敌则令牌加一重新排队（重置 5s）。
// 恢复 true 无需任何轮询扫描，由回调在 5s 内未再被索敌时自动完成。
// ==========================================

// 排队 5 秒定时恢复：令牌机制保证"再次索敌重置计时"
function scheduleStealthRecovery(entity) {
    try {
        // 注意：KubeJS Rhino 会把 Java 方法名转 camelCase，原生 getUUID() 在脚本中
        // 找不到（报 Cannot find function getUUID），必须用 KubeJS 命名 getUuid()
        let uuid = String(entity.getUuid());
        if (uuid === null) return;
        if (uuid === undefined) return;

        // 令牌 +1：作废此前所有未执行完的旧恢复回调（相当于重置 5s 计时）
        let prevToken = stealthRecoverToken[uuid];
        if (prevToken === null) prevToken = 0;
        if (prevToken === undefined) prevToken = 0;
        let token = prevToken + 1;
        stealthRecoverToken[uuid] = token;

        // 通过实体所在世界的原生 Server 调度延迟任务（KubeJS mixin 接口）
        let lvl = entity.getLevel();
        if (lvl === null || lvl === undefined) return;
        let server = lvl.getServer();
        if (server === null || server === undefined) return;

        server.scheduleInTicks(STEALTH_BREAK_TICKS, () => {
            try {
                // 执行时令牌已被刷新（期间再次被索敌）说明 5s 被重置，本次作废
                let curToken = stealthRecoverToken[uuid];
                if (curToken !== token) return;
                delete stealthRecoverToken[uuid];

                // 已在隐匿状态则无需重复恢复（防重复写 NBT）
                if (global.getStealthState(entity) === true) return;

                global.setStealthState(entity, true);
                //console.log(`[stealth_system] ${String(entity.getName())} 5s 未再被索敌，isStealth -> true`);
            } catch (err) {
                console.log(`[stealth_system] 隐匿定时恢复失败: ${err}`);
            }
        });
    } catch (err) {
        console.log(`[stealth_system] 隐匿恢复排队失败: ${err}`);
    }
}

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingChangeTargetEvent', event => {
    try {
        let target = event.getNewTarget();
        if (target === null) return;
        if (target === undefined) return;
        if (typeof target.isPlayer !== 'function') return;
        if (!target.isPlayer()) return;

        // 仅服务端处理（防止客户端套接加载重复写 NBT）
        let lvl = target.getLevel();
        if (lvl !== null && lvl !== undefined && lvl.isClientSide()) return;

        // 无法被索敌期间拒绝新目标，并作废此前暴露恢复令牌，保持真正脱索。
        if (target.hasEffect(STEALTH_BUFF_ID) || target.hasEffect(LEGACY_STEALTH_BUFF_ID)) {
            event.setNewTarget(null);
            delete stealthRecoverToken[String(target.getUuid())];
            global.setStealthState(target, true);
            return;
        }

        // 只要被索敌（无论当前是否已暴露）都写 false 并重置 5s 计时
        global.setStealthState(target, false);
        //console.log(`[stealth_system] ${String(target.getName())} 被怪物索敌，isStealth -> false（5s 后自动恢复）`);
        scheduleStealthRecovery(target);
    } catch (err) {
        console.log(`[stealth_system] 处理索敌事件失败: ${err}`);
    }
});
// 烟雾弹/烛心套餐共用：效果先生效，再清除仅针对施放者的当前目标与Brain仇恨。
global.forceStealthDisengage = function (player, ticks) {
    try {
        if (player == null || player.level.isClientSide()) return;
        player.potionEffects.add(STEALTH_BUFF_ID, ticks, 0, false, true);
        delete stealthRecoverToken[String(player.getUuid())];
        global.setStealthState(player, true);
        for (let mob of player.level.getEntitiesWithin(player.boundingBox.inflate(36))) {
            if (!(mob instanceof TargetingMob) || !mob.isAlive()) continue;
            let brain = mob.getBrain();
            let target = mob.getTarget();
            let memoryTarget = brain.getMemory(MemoryModuleType.ATTACK_TARGET).orElse(null);
            let ownsTarget = target != null && String(target.getUuid()) == String(player.getUuid());
            let ownsMemory = memoryTarget != null && String(memoryTarget.getUuid()) == String(player.getUuid());
            if (!ownsTarget && !ownsMemory) continue;
            mob.setTarget(null);
            brain.eraseMemory(MemoryModuleType.ATTACK_TARGET);
            brain.eraseMemory(MemoryModuleType.ANGRY_AT);
            mob.setLastHurtByMob(null);
            mob.getNavigation().stop();
        }
    } catch (e) { console.log('[强制脱索] 清除仇恨失败: ' + e); }
};

// ==========================================
// 幻术师项链：手持项链蹲下攻击 -> 物品进入冷却（避免无限隐身）
// ==========================================
// 只处理服务端；AttackEntityEvent 在 Player#attack 里触发，正好是“造成近战攻击”的时机。
// 冷却由 Hotai 补丁在 Intangibility.isActive 中读取，因此冷却期间虚化直接失效。
ForgeEvents.onEvent('net.minecraftforge.event.entity.player.AttackEntityEvent', event => {
    try {
        let player = event.getEntity();
        if (player === null || player === undefined) return;
        let level = player.getLevel();
        if (level !== null && level !== undefined && level.isClientSide()) return;

        // 必须处于蹲下状态，且主手或副手持有项链。
        if (!player.isCrouching()) return;
        let main = player.getMainHandItem();
        let off = player.getOffHandItem();
        let holdsNecklace = (main !== null && main !== undefined && String(main.id) === ILLUSIONIST_NECKLACE_ID)
            || (off !== null && off !== undefined && String(off.id) === ILLUSIONIST_NECKLACE_ID);
        if (!holdsNecklace) return;

        // 已在冷却中就不要反复刷新，避免高攻速把冷却越拖越长。
        if (player.cooldowns.isOnCooldown(ILLUSIONIST_NECKLACE_ID)) return;
        player.cooldowns.addCooldown(ILLUSIONIST_NECKLACE_ID, NECKLACE_ATTACK_COOLDOWN_TICKS);
    } catch (e) {
        console.log('[stealth_system] 项链攻击冷却处理失败: ' + e);
    }
});
