// 强盗围巾（rainbow:dismas_scarf）反击：
//   极限闪避（ExtremeEvasion）触发 12 点反击伤害（入口在 startup_scripts/ForgeEvents.js）；
//   被动闪避（Apothic Attributes 闪避成功）触发 6 点反击伤害（本文件监听 ApothicDodgeEvent）。
// 伤害均使用自定义伤害类型 rainbow:dismas_scarf（标签注册见 server_scripts/rainbow/dismas_scarf.js）。
const DISMAS_SCARF_ID = 'rainbow:dismas_scarf'
const DISMAS_SCARF_EXTREME_DODGE_DAMAGE = 12
const DISMAS_SCARF_PASSIVE_DODGE_DAMAGE = 6

// 以 rainbow:dismas_scarf 伤害类型反击攻击者，并播放横扫反馈；攻击者无效时跳过。
function dismasScarfCounterAttack(player, attacker, damage) {
    try {
        if (player == null || attacker == null) return false
        if (attacker.getId() == player.getId()) return false
        if (!attacker.isLiving() || !attacker.isAlive()) return false

        // 1.20.1 中 DamageSource 无 setBypassArmor/setBypassMagic，需使用自定义伤害类型
        // （DamageSource / Registries / ResourceKey / ResourceLocation 已在 startup_scripts/CONST.js 定义为 const）
        let registry = player.getLevel().registryAccess().registryOrThrow(Registries.DAMAGE_TYPE)
        let holder = registry.getHolderOrThrow(ResourceKey.create(Registries.DAMAGE_TYPE, new ResourceLocation('rainbow', 'dismas_scarf')))
        let source = new DamageSource(holder, player, player)
        attacker.attack(source, damage)

        // 反击命中反馈：在攻击者位置生成横扫粒子 + 播放横扫音效
        let ax = attacker.getX()
        let ay = attacker.getY() + attacker.getBbHeight() * 0.5
        let az = attacker.getZ()
        let server = player.server
        // sweep_attack 粒子第一个 delta 为横扫弧度（1.0≈57°），0 0 0 速度、0 数量
        server.runCommandSilent(`/particle minecraft:sweep_attack ${ax} ${ay} ${az} 1.0 0.0 0.0 0.0 0`)
        server.runCommandSilent(`/playsound minecraft:entity.player.attack.sweep player @a ${ax} ${ay} ${az} 0.8 1.0`)
        return true
    } catch (e) {
        console.log('[强盗围巾] 反击失败: ' + e)
        return false
    }
}

// 被动闪避（Apothic Attributes 闪避成功）同样触发反击，固定 6 点伤害。
ForgeEvents.onEvent('com.morecallback.event.ApothicDodgeEvent', event => {
    try {
        let player = event.getTarget()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let curioIndex = buildCurioIndex(player)
        if (curioIndex == null || curioIndex[DISMAS_SCARF_ID] == null) return

        let attacker = null
        try {
            let source = event.getDamageSource()
            if (source != null) attacker = source.getActual()
        } catch (e) {
            attacker = null
        }
        if (attacker == null) {
            try { attacker = event.getAttackEntity() } catch (e) { attacker = null }
        }
        // 被动闪避来自投射物时 event.getDamageSource() 为 null，改反击投射物的所有者（射手）。
        try {
            if (attacker != null && !attacker.isLiving() && attacker.getOwner != null) {
                let owner = attacker.getOwner()
                if (owner != null) attacker = owner
            }
        } catch (e) {
            console.log('[强盗围巾] 解析被动闪避攻击者失败: ' + e)
        }
        if (attacker == null) return

        dismasScarfCounterAttack(player, attacker, DISMAS_SCARF_PASSIVE_DODGE_DAMAGE)
    } catch (e) {
        console.log('[强盗围巾] 被动闪避反击处理出错: ' + e)
    }
})
