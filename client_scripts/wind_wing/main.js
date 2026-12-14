// priority: 900
// ==========================================
// 风之翼（rainbow:wind_wing）
// 1) 背部 Curios 渲染：展开一对 32x32 风翼，随呼吸轻微摆动。
// 2) 背风翻滚：CombatRoll 的可用次数/充能只存在于客户端 RollManager。
//    客户端在翻滚开始瞬间把 CombatRoll 实际使用的方向发给服务端；
//    服务端判定背风后回补饥饿并回发 ack，客户端收到 ack 才回补充能。
// ==========================================

const WIND_WING_CLIENT_ITEM_ID = 'rainbow:wind_wing'
const WIND_WING_DIRECTION_CHANNEL = 'wind_wing_roll'
const WIND_WING_REFUND_CHANNEL = 'wind_wing_refund'
// 服务端 ack 与本轮翻滚的允许错位 tick（与 startup 侧窗口一致）。
// 翻滚冷却 80 tick，20 tick 窗口不会串到下一次翻滚，又能容忍网络往返。
const WIND_WING_REFUND_WINDOW = 20


// 上一次客户端观测到的 RollManager 状态。
let windWingLastAvailableRolls = null
let windWingLastRolling = null
// 本轮翻滚已等待 ack 的 tick 数；<0 表示当前没有待回补的翻滚。
let windWingPendingRollAge = -1
// 翻滚序号：服务端 ack 原样带回，便于日志排查（是否匹配由窗口控制）。
let windWingRollSeq = 0
// 扇动动画：>0 表示正在播放的剩余 tick；WIND_WING_FLAP_TICKS 为总时长。
// 只有服务端确认背风（ack）后才播放，普通翻滚不触发。
let windWingFlapTicks = 0
const WIND_WING_FLAP_TICKS = 14

// 从实例类向上查找字段；CombatRoll 的字段由 mixin 注入。
function windWingFindField(cls, fieldName) {
    try {
        while (cls != null) {
            try {
                let field = cls.getDeclaredField(fieldName)
                field.setAccessible(true)
                return field
            } catch (e) {
                cls = cls.getSuperclass()
            }
        }
    } catch (e) {
        console.log('[风之翼] 查找 RollManager 字段失败: ' + e)
    }
    return null
}

function windWingGetRollManager(mcPlayer) {
    try {
        // Mixin 暴露的公共方法；字段反射只作为兼容回退。
        if (mcPlayer != null) return mcPlayer.getRollManager()
    } catch (e) {
        // 继续尝试字段。
    }
    try {
        let field = windWingFindField(mcPlayer.getClass(), 'rollManager')
        if (field != null) return field.get(mcPlayer)
    } catch (e) {
        console.log('[风之翼] 获取 RollManager 失败: ' + e)
    }
    return null
}

// ClientEvents 的 player 就是 LocalPlayer（KubeJS 扩展已注入）。
function windWingLocalPlayer(player) {
    try {
        if (player != null && player.getRollManager != null) return player
    } catch (e) {
        // 继续回退到 Minecraft 实例。
    }
    try { return Minecraft.getInstance().player } catch (e) { return null }
}

// 翻滚方向按可靠性逐级回退：
// 1) 翻滚后玩家的真实水平速度——CombatRoll 已在客户端 tryRolling() 里把
//    「输入 + yaw + 翻滚距离」合成为 velocity 并 setDeltaMovement，直接读结果最准；
// 2) 若速度被摩擦吃掉，退回 1.20.1 的输入字段 leftImpulse / forwardImpulse + yaw；
// 3) 最后退回视线方向（静止翻滚时 CombatRoll 也默认朝视线方向）。
function windWingClientRollDirection(player) {
    try {
        let vx = 0
        let vz = 0
        try {
            let motion = player.getDeltaMovement()
            if (motion != null) {
                vx = motion.x()
                vz = motion.z()
            }
        } catch (e) {
            let motion = player.deltaMovement
            if (motion != null) {
                vx = motion.x
                vz = motion.z
            }
        }
        if (Math.sqrt(vx * vx + vz * vz) >= 0.05) return { x: vx, z: vz }

        try {
            let forward = 1.0
            let sideways = 0.0
            if (player.input != null) {
                forward = player.input.forwardImpulse
                sideways = player.input.leftImpulse
            }
            if (forward == 0 && sideways == 0) forward = 1.0
            let yaw = player.yaw * Math.PI / 180
            let cos = Math.cos(-yaw)
            let sin = Math.sin(-yaw)
            return { x: sideways * cos + forward * sin, z: -sideways * sin + forward * cos }
        } catch (e) {
            // 继续回退到视线方向。
        }

        let look = player.getLookAngle()
        if (look != null) return { x: look.x(), z: look.z() }
        return null
    } catch (e) {
        console.log('[风之翼] 客户端翻滚方向计算失败: ' + e)
        return null
    }
}

function windWingClientHasEquipped(player) {
    try {
        let curios = player.curiosInventory
        if (curios == null || curios.curios == null) return false
        for (let slot of curios.curios.values()) {
            for (let stack of slot.getStacks().getAllItems()) {
                if (stack.getId().toString() === WIND_WING_CLIENT_ITEM_ID) return true
            }
        }
    } catch (e) {
        // 客户端饰品栏尚未同步时按未佩戴处理。
    }
    return false
}

// 服务端 CombatRollEvent 不带方向；翻滚开始瞬间把真实方向发给服务端。
function windWingSendRollDirection(player, direction, seq) {
    try {
        if (direction == null) return false
        player.sendData(WIND_WING_DIRECTION_CHANNEL, {
            dx: direction.x,
            dz: direction.z,
            seq: seq
        })
        return true
    } catch (e) {
        console.log('[风之翼] 上报翻滚方向失败: ' + e)
        return false
    }
}

// 只回补一次：availableRolls + 1，并重置充能进度。
function windWingClientRefundCharge(manager) {
    try {
        let availableField = windWingFindField(manager.getClass(), 'availableRolls')
        let maxField = windWingFindField(manager.getClass(), 'maxRolls')
        let progressField = windWingFindField(manager.getClass(), 'currentCooldownProgress')
        if (availableField == null || maxField == null) return false

        let available = availableField.getInt(manager)
        let max = maxField.getInt(manager)
        if (available >= max) return false

        availableField.setInt(manager, available + 1)
        if (progressField != null) progressField.setInt(manager, 0)
        return true
    } catch (e) {
        console.log('[风之翼] 回补翻滚充能失败: ' + e)
        return false
    }
}

// 服务端判定背风后回发 ack；只在本轮翻滚刚发生时接受，避免旧包误补。
NetworkEvents.dataReceived(WIND_WING_REFUND_CHANNEL, event => {
    try {
        let player = Client.player
        if (player == null) return
        if (windWingPendingRollAge < 0 || windWingPendingRollAge > WIND_WING_REFUND_WINDOW) return
        let mcPlayer = windWingLocalPlayer(player)
        let manager = windWingGetRollManager(mcPlayer)
        if (manager == null) return
        // 只在本轮翻滚窗口内补一次：成功后 pendingRollAge = -1，后续 ack 直接忽略。
        // 翻滚冷却 80 tick，20 tick 窗口不可能串到下一次翻滚。
        if (windWingClientRefundCharge(manager)) {
            windWingPendingRollAge = -1
            // 背风回补成功 = 本次翻滚被风托住：背部风翼扇动一次。
            windWingFlapTicks = WIND_WING_FLAP_TICKS
        }
    } catch (e) {
        console.log('[风之翼] 处理充能回补失败: ' + e)
    }
})

ClientEvents.tick(event => {
    try {
        if (windWingFlapTicks > 0) windWingFlapTicks--

        if (windWingPendingRollAge >= 0) {
            windWingPendingRollAge++
            if (windWingPendingRollAge > WIND_WING_REFUND_WINDOW) windWingPendingRollAge = -1
        }

        let player = event.player
        if (player == null) player = Client.player
        if (player == null) return

        let mcPlayer = windWingLocalPlayer(player)
        let manager = windWingGetRollManager(mcPlayer)
        if (manager == null) return

        let availableField = windWingFindField(manager.getClass(), 'availableRolls')
        if (availableField == null) return
        let available = availableField.getInt(manager)
        let rolling = false
        try {
            rolling = manager.isRolling()
        } catch (e) {
            rolling = false
        }

        // 新翻滚：可用次数减少，或从非翻滚态进入翻滚态。
        let started = false
        if (windWingLastAvailableRolls != null && available < windWingLastAvailableRolls) started = true
        if (windWingLastRolling != null && rolling && !windWingLastRolling) started = true
        windWingLastAvailableRolls = available
        windWingLastRolling = rolling
        if (!started) return

        if (!windWingClientHasEquipped(player)) return

        let direction = windWingClientRollDirection(player)
        windWingRollSeq++
        windWingSendRollDirection(player, direction, windWingRollSeq)
        windWingPendingRollAge = 0
    } catch (e) {
        console.log('[风之翼] 客户端翻滚监听失败: ' + e)
    }
})

CuriosJSEvents.registerRenderer(event => {
    event.register('rainbow:wind_wing', context => {
        try {
            let {
                stack,
                slotContext,
                matrixStack,
                renderTypeBuffer,
                light,
                ageInTicks
            } = context
            let { modelManager } = Client
            let entity = slotContext.entity()
            // 背部使用独立模型：图标物品是 wind_wing，翼面由隐藏载体物品 wind_wing_wings 承载。
            // ModelManager.getModel 只查注册物品的 #inventory 烘焙表，所以必须通过载体物品取，
            // 直接取 wind_wing_back#inventory 会拿到 missing model（黑紫块）。
            let leftModel = modelManager.getModel(new ModelResourceLocation('rainbow:wind_wing_wings_left', 'inventory'))
            let rightModel = modelManager.getModel(new ModelResourceLocation('rainbow:wind_wing_wings_right', 'inventory'))

            matrixStack.pushPose()
            try {
                CuriosRenderer.translateIfSneaking(matrixStack, entity)
                // 与 curios_render.js 里其它背部饰品完全同一基准：正 Z 为背后。
                // 实体渲染位姿栈已翻转，rotateZ(180) 把模型转正，否则翅膀会上下颠倒。
                matrixStack.translate(0.0, 0.3, 0.3)
                matrixStack.mulPose(new Quaternionf().rotateZ(JavaMath.toRadians(180)))
                // 轻微呼吸/风摆，避免整对翅膀完全静止。
                matrixStack.mulPose(RotationAxis.YP.deg(Math.sin(ageInTicks * 0.07) * 2.0))
                // 模型 fixed 缩放为 0.5，这里放大 2 倍，最终等效原版 1 倍大小。
                matrixStack.scale(2.0, 2.0, 2.0)

                // 扇动幅度：0 = 静止；成功后一个正弦周期完成“向上张开 → 收回”。
                // 符号约定（已用 Docs/Evidence/20261214-wind-wing-split/simulate_flap.py 验证）：
                //   左翼 +deg / 右翼 -deg => 翼尖向上、向外张开；负值会向下收拢。
                let flapDeg = 0.0
                if (windWingFlapTicks > 0) {
                    let progress = 1.0 - windWingFlapTicks / WIND_WING_FLAP_TICKS
                    flapDeg = Math.sin(progress * 3.141592653589793) * 30.0
                }

                // 枢轴在“中间偏上”的翼根处：模型坐标 (8, 12, 8)。
                // ItemRenderer(FIXED) 先 translate(-0.5) 再 scale(0.5)，所以模型坐标
                // m 在枢轴空间的落点是 m/32 - 0.25：模型中心 m=8 -> 0，顶边 m=16 -> +0.25。
                // y=12 对应 +0.125（离顶边 1/4 处），即屏幕上的中间偏上。
                let pivotX = 8.0 / 32.0 - 0.25
                let pivotY = 12.0 / 32.0 - 0.25
                matrixStack.pushPose()
                try {
                    matrixStack.translate(pivotX, pivotY, 0.0)
                    matrixStack.mulPose(RotationAxis.ZP.deg(flapDeg))
                    matrixStack.translate(-pivotX, -pivotY, 0.0)
                    Client.itemRenderer.render(
                        stack,
                        'fixed',
                        false,
                        matrixStack,
                        renderTypeBuffer,
                        light,
                        OverlayTexture.NO_OVERLAY,
                        leftModel
                    )
                } finally {
                    matrixStack.popPose()
                }

                matrixStack.pushPose()
                try {
                    matrixStack.translate(pivotX, pivotY, 0.0)
                    matrixStack.mulPose(RotationAxis.ZP.deg(-flapDeg))
                    matrixStack.translate(-pivotX, -pivotY, 0.0)
                    Client.itemRenderer.render(
                        stack,
                        'fixed',
                        false,
                        matrixStack,
                        renderTypeBuffer,
                        light,
                        OverlayTexture.NO_OVERLAY,
                        rightModel
                    )
                } finally {
                    matrixStack.popPose()
                }
            } finally {
                matrixStack.popPose()
            }
        } catch (e) {
            console.error('[风之翼] Curios 渲染失败: ' + e)
        }
    })
})
