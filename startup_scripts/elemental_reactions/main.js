// priority: 6000
// 元素反应的状态注册与只读反馈：
// 1. TheBuff「融化易伤」固定 +50% 全属性易伤，不叠层。
// 2. 同一 tick 触发融化的那次攻击不吃刚施加的易伤。
// 3. 观察 eeeabsmobs 真正结算的超载伤害后显示文字，不重写超载。

const ELEMENTAL_REACTION_MELT_ID = 'rainbow:melting_vulnerability'
const ELEMENTAL_REACTION_MELT_VULNERABILITY = 0.5
const ELEMENTAL_REACTION_MELT_APPLIED_TICK_KEY = 'ElementalMeltAppliedTick'

const ELEMENTAL_REACTION_OVERLOAD_DAMAGE_TYPES = {
  'eeeabsmobs.overload_explode': true,
  'eeeabsmobs:overload_explode': true,
  'overload_explode': true
}

function elementalReactionIsOverloadSource(source) {
  try {
    if (source == null) return false
    let damageType = String(source.getType())
    return ELEMENTAL_REACTION_OVERLOAD_DAMAGE_TYPES[damageType] === true
  } catch (e) {
    console.log('[元素反应] 判定超载伤害失败: ' + e)
    return false
  }
}

StartupEvents.registry('thebuff:buff', event => {
  event.create(ELEMENTAL_REACTION_MELT_ID)
    .name('融化易伤')
    .color('#FFD27F')
    .category('harmful')
    .maxLevel(1)
    .applyImmediately(false)
    .showInHud(true)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
  try {
    if (event == null || event.isCanceled() || !(event.getAmount() > 0)) return
    let victim = event.getEntity()
    if (victim == null || victim.level == null || victim.level.isClientSide()) return
    if (elementalReactionIsOverloadSource(event.getSource())) return
    if (TheBuff.getInstance(victim, ELEMENTAL_REACTION_MELT_ID) == null) return

    let appliedTick = 0
    try {
      if (victim.persistentData != null
          && typeof victim.persistentData.getLong === 'function') {
        appliedTick = victim.persistentData.getLong(ELEMENTAL_REACTION_MELT_APPLIED_TICK_KEY)
      }
    } catch (tickError) {
      appliedTick = 0
    }
    let now = 0
    try {
      now = victim.level.getTime()
    } catch (timeError) {
      now = 0
    }
    if (appliedTick > 0 && appliedTick === now) return
    event.setAmount(event.getAmount() * (1.0 + ELEMENTAL_REACTION_MELT_VULNERABILITY))
  } catch (e) {
    console.log('[元素反应] 融化易伤增伤失败: ' + e)
  }
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDamageEvent', event => {
  try {
    if (event == null || event.isCanceled() || !(event.getAmount() > 0)) return
    let victim = event.getEntity()
    if (victim == null || victim.level == null || victim.level.isClientSide()) return
    if (!elementalReactionIsOverloadSource(event.getSource())) return
    if (global.showElementalReactionOverload != null) {
      global.showElementalReactionOverload(victim)
    }
  } catch (e) {
    console.log('[元素反应] 超载提示监听失败: ' + e)
  }
})
