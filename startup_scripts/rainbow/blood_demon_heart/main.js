// 血魔心脏（rainbow:blood_demon_heart）：
// 佩戴在 charm 栏位时，玩家实际获得的每一次治疗都会对周围 5 格内的敌人造成等量 AOE 伤害。
// 通过 Forge 原生 LivingHealEvent 捕获 heal()、自然恢复、再生与瞬间治疗；
// 实际治疗量按当前缺失生命值截断（与 damage_indicators 治疗粒子口径一致）。
// AOE 伤害本身可能触发“造成伤害回血”类效果（如狂怒面具），使用重入标记阻止递归触发。
const BLOOD_DEMON_HEART_ID = 'rainbow:blood_demon_heart'
const BLOOD_DEMON_HEART_AOE_RADIUS = 5
let bloodDemonHeartAoeActive = false

// 判断实体是否为血魔心脏 AOE 的可伤害目标：存活生物，排除玩家自身、同队、宠物/召唤物。
function bloodDemonHeartIsEnemy(player, entity) {
    if (entity == null || !entity.isLiving() || !entity.isAlive()) return false
    if (entity.getId() == player.getId()) return false
    try {
        if (player.team != null && entity.team != null && player.team.getName() == entity.team.getName()) return false
    } catch (e) {
        console.log('[血魔心脏] 队伍判定失败: ' + e)
    }
    try {
        if (entity.owner != null && entity.owner.getId() == player.getId()) return false
    } catch (e) {
        console.log('[血魔心脏] 宠物主人判定失败: ' + e)
    }
    try {
        let ownerName = entity.persistentData.getString('OwnerName')
        if (ownerName != null && ownerName != '' && ownerName == String(player.getUuid())) return false
    } catch (e) {
        console.log('[血魔心脏] 召唤物归属判定失败: ' + e)
    }
    return true
}

// 以玩家攻击伤害源对半径内敌人结算一次等量范围伤害；返回命中数量。
function bloodDemonHeartAoeDamage(player, healAmount) {
    if (bloodDemonHeartAoeActive) return 0
    bloodDemonHeartAoeActive = true
    let hitCount = 0
    try {
        let centerX = player.getX()
        let centerY = player.getY() + player.getBbHeight() * 0.5
        let centerZ = player.getZ()
        let radiusSq = BLOOD_DEMON_HEART_AOE_RADIUS * BLOOD_DEMON_HEART_AOE_RADIUS
        let area = player.boundingBox.inflate(BLOOD_DEMON_HEART_AOE_RADIUS)
        let source = player.damageSources().playerAttack(player)
        player.level.getEntitiesWithin(area).forEach(entity => {
            if (!bloodDemonHeartIsEnemy(player, entity)) return
            let dx = entity.getX() - centerX
            let dy = entity.getY() - centerY
            let dz = entity.getZ() - centerZ
            if (dx * dx + dy * dy + dz * dz > radiusSq) return
            // 每次治疗都应独立结算 AOE：临时清零无敌帧并恢复 lastHurt，
            // 避免 handleNonWeaponMeleeIFrame 补足的 20 tick 无敌帧吞掉后续治疗触发的伤害。
            let lastHurtField = null
            try {
                if (typeof getUnholyCrossLastHurtField === 'function') {
                    lastHurtField = getUnholyCrossLastHurtField(entity)
                }
            } catch (e) {
                lastHurtField = null
            }
            let previousLastHurt = null
            if (lastHurtField != null) {
                try {
                    previousLastHurt = lastHurtField.getFloat(entity)
                } catch (e) {
                    console.log('[血魔心脏] 读取 lastHurt 失败: ' + e)
                }
            }
            let previousInvulnerableTime = entity.invulnerableTime
            try {
                entity.invulnerableTime = 0
                entity.attack(source, healAmount)
            } finally {
                entity.invulnerableTime = previousInvulnerableTime
                if (lastHurtField != null && previousLastHurt != null) {
                    try {
                        lastHurtField.setFloat(entity, previousLastHurt)
                    } catch (e) {
                        console.log('[血魔心脏] 恢复 lastHurt 失败: ' + e)
                    }
                }
            }
            hitCount++
        })
    } catch (e) {
        console.log('[血魔心脏] AOE伤害结算失败: ' + e)
    } finally {
        bloodDemonHeartAoeActive = false
    }
    return hitCount
}

// 玩家受到治疗时触发：按实际恢复量对周围敌人造成等量伤害。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHealEvent', event => {
    try {
        if (bloodDemonHeartAoeActive) return
        let player = event.getEntity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let requestedAmount = Number(event.getAmount())
        if (!isFinite(requestedAmount) || requestedAmount <= 0) return
        let missingHealth = Number(player.getMaxHealth()) - Number(player.getHealth())
        if (!isFinite(missingHealth) || missingHealth <= 0) return
        let actualHeal = Math.min(requestedAmount, missingHealth)
        if (actualHeal <= 0) return

        let curioIndex = buildCurioIndex(player)
        if (curioIndex == null || curioIndex[BLOOD_DEMON_HEART_ID] == null) return

        bloodDemonHeartAoeDamage(player, actualHeal)
    } catch (e) {
        console.log('[血魔心脏] 治疗事件处理失败: ' + e)
    }
})
