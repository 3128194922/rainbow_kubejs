// priority: 6000
// 元素反应的状态注册与只读反馈：
// 1. TheBuff「融化易伤」固定 +50% 全属性易伤，不叠层。
// 2. 同一 tick 触发融化的那次攻击不吃刚施加的易伤。
// 3. 观察 eeeabsmobs 真正结算的超载伤害后显示文字，不重写超载。

const ELEMENTAL_REACTION_MELT_ID = 'rainbow:melting_vulnerability'
const ELEMENTAL_REACTION_MELT_VULNERABILITY = 0.5
const ELEMENTAL_REACTION_MELT_APPLIED_TICK_KEY = 'ElementalMeltAppliedTick'
const ELEMENTAL_REACTION_SHATTER_ID = 'rainbow:vulnerability'
const ELEMENTAL_REACTION_SHATTER_VULNERABILITY_PER_LEVEL = 0.1
const ELEMENTAL_REACTION_SHATTER_APPLIED_TICK_KEY = 'FreezeShatterVulnerabilityTick'
const ELEMENTAL_REACTION_PRE_ATTACK_TICK_KEY = 'ElementalFirePreAttackTick'
const ELEMENTAL_REACTION_PRE_ATTACK_ATTACKER_KEY = 'ElementalFirePreAttackAttacker'
const ELEMENTAL_REACTION_PRE_ATTACK_SHOCK_KEY = 'ElementalFirePreAttackShock'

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

function elementalReactionCapturePreAttackState(victim, source) {
  try {
    if (victim == null || source == null || victim.level == null
        || victim.level.isClientSide()) return
    if (!source.is(DamageTypeTags.IS_FIRE)) return
    let actual = source.getActual()
    if (victim.persistentData == null) return
    let data = victim.persistentData
    data.putLong(ELEMENTAL_REACTION_PRE_ATTACK_TICK_KEY, victim.level.getTime())
    data.putInt(
      ELEMENTAL_REACTION_PRE_ATTACK_ATTACKER_KEY,
      actual != null ? actual.getId() : -1
    )
    data.putBoolean(
      ELEMENTAL_REACTION_PRE_ATTACK_SHOCK_KEY,
      victim.hasEffect('eeeabsmobs:electrified_effect')
    )
  } catch (e) {
    console.log('[元素反应] 记录火伤命中前状态失败: ' + e)
  }
}

function elementalReactionWasAppliedThisTick(victim, key) {
  try {
    let appliedTick = 0
    if (victim.persistentData != null
        && typeof victim.persistentData.getLong === 'function') {
      appliedTick = victim.persistentData.getLong(key)
    }
    let now = victim.level.getTime()
    return appliedTick > 0 && appliedTick === now
  } catch (e) {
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

global.captureElementalReactionPreAttackState = function (event) {
  try {
    if (event == null || event.isCanceled()) return
    elementalReactionCapturePreAttackState(event.getEntity(), event.getSource())
  } catch (e) {
    console.log('[元素反应] LivingAttackEvent 快照失败: ' + e)
  }
}

global.applyElementalReactionVulnerability = function (event) {
  try {
    if (event == null || event.isCanceled() || !(event.getAmount() > 0)) return
    let victim = event.getEntity()
    if (victim == null || victim.level == null || victim.level.isClientSide()) return

    let meltBonus = 0
    if (TheBuff.getInstance(victim, ELEMENTAL_REACTION_MELT_ID) != null
        && !elementalReactionWasAppliedThisTick(
          victim,
          ELEMENTAL_REACTION_MELT_APPLIED_TICK_KEY
        )) {
      meltBonus = ELEMENTAL_REACTION_MELT_VULNERABILITY
    }

    let shatterBonus = 0
    let shatter = TheBuff.getInstance(victim, ELEMENTAL_REACTION_SHATTER_ID)
    if (shatter != null
        && !elementalReactionWasAppliedThisTick(
          victim,
          ELEMENTAL_REACTION_SHATTER_APPLIED_TICK_KEY
        )) {
      let level = Math.max(1, shatter.amplifier + 1)
      shatterBonus = level * ELEMENTAL_REACTION_SHATTER_VULNERABILITY_PER_LEVEL
    }

    if (meltBonus <= 0 && shatterBonus <= 0) return
    // 融化和破冰同属加法易伤乘区；超载派生伤害同样结算融化易伤。
    event.setAmount(event.getAmount() * (1.0 + meltBonus + shatterBonus))
  } catch (e) {
    console.log('[元素反应] 加法易伤结算失败: ' + e)
  }
}

global.showElementalReactionOverloadFromDamage = function (event) {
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
}

// 正式启动由 priority 10000 的 ForgeEvents/main.js 统一分发；单独加载本模块时保留原三监听。
if (global.__rainbowElementalReactionHooksMerged !== true) {
  ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingAttackEvent', event => {
    global.captureElementalReactionPreAttackState(event)
  })
  ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    global.applyElementalReactionVulnerability(event)
  })
  ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDamageEvent', event => {
    global.showElementalReactionOverloadFromDamage(event)
  })
}
