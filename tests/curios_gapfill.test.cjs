// 执行补充饰品真实脚本，验证注册、槽位、事件绑定和关键结算。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'curios_gapfill', 'main.js')
const serverPath = path.join(__dirname, '..', 'server_scripts', 'curios_gapfill', 'main.js')

const ITEMS = {
  'rainbow:beastmaster_collar': 'curios:charm',
  'rainbow:pack_sigil': 'curios:charm',
  'rainbow:guardian_echo': 'curios:charm',
  'rainbow:sanctuary_ward': 'curios:back',
  'rainbow:horn_of_plenty': 'curios:charm',
  'rainbow:scavenger_magnet': 'curios:charm',
  'rainbow:tidal_gills': 'curios:charm',
  'rainbow:molten_ward': 'curios:charm',
  'rainbow:dawn_ring': 'curios:charm',
  'rainbow:dusk_ring': 'curios:charm',
  'rainbow:storm_barometer': 'curios:head',
  'rainbow:ember_echo': 'curios:charm',
  'rainbow:pack_hunter': 'curios:charm',
  'rainbow:hunters_mark': 'curios:head',
  'rainbow:terrain_weaver': 'curios:charm',
  'rainbow:arcane_prism': 'curios:charm',
  'rainbow:two_handed_oath': 'curios:charm',
  'rainbow:void_anchor': 'curios:charm'
}

function makeData() {
  const store = new Map()
  return {
    getInt: key => Number(store.get(key) || 0),
    putInt: (key, value) => store.set(key, value),
    getLong: key => Number(store.get(key) || 0),
    putLong: (key, value) => store.set(key, value),
    getDouble: key => Number(store.get(key) || 0),
    putDouble: (key, value) => store.set(key, value),
    getString: key => String(store.get(key) || ''),
    putString: (key, value) => store.set(key, String(value)),
    contains: key => store.has(key)
  }
}

class AttributeModifier {
  constructor(uuid, name, amount, operation) {
    this.uuid = String(uuid)
    this.name = name
    this.amount = amount
    this.operation = operation
  }
  getAmount() { return this.amount }
  getOperation() { return this.operation }
}

function makeAttribute() {
  const modifiers = new Map()
  return {
    getModifier(uuid) { return modifiers.get(String(uuid)) || null },
    addTransientModifier(modifier) { modifiers.set(String(modifier.uuid), modifier) },
    removeModifier(uuid) { modifiers.delete(String(uuid)) }
  }
}

function makePlayer(options = {}) {
  const effects = []
  const attributes = {}
  for (const id of [
    'minecraft:generic.armor',
    'minecraft:generic.attack_damage',
    'minecraft:generic.attack_speed',
    'minecraft:generic.movement_speed',
    'minecraft:generic.luck',
    'attributeslib:crit_chance',
    'attributeslib:crit_damage',
    'attributeslib:armor_pierce',
    'attributeslib:arrow_velocity',
    'attributeslib:arrow_damage'
  ]) attributes[id] = makeAttribute()

  const level = {
    isClientSide: () => false,
    getTime: () => 1000,
    dayTime: () => options.dayTime === undefined ? 1000 : options.dayTime,
    isRaining: () => options.raining === true,
    isThundering: () => options.thundering === true,
    getEntitiesWithin: () => options.entities || [],
    spawnParticles: () => {},
    playSound: () => {},
    dimension: () => ({ location: () => ({ toString: () => 'minecraft:overworld' }) })
  }

  const player = {
    id: options.id || 1,
    age: options.age === undefined ? 20 : options.age,
    level,
    server: options.server || null,
    curious: new Set(options.curios || []),
    attributes,
    ambient: [],
    persistentData: makeData(),
    cooldownTicks: new Map(),
    messages: [],
    getUuid() { return { toString: () => 'player-uuid' } },
    getId() { return this.id },
    isPlayer() { return true },
    isLiving() { return true },
    isAlive() { return true },
    isInWater() { return options.inWater === true },
    onGround() { return options.onGround !== false },
    getAttribute(id) { return this.attributes[id] || null },
    getX() { return 0 },
    getY() { return 64 },
    getZ() { return 0 },
    getBbHeight() { return 1.8 },
    getEyePosition() { return { x: 0, y: 65.6, z: 0 } },
    getLookAngle() { return { x: 0, y: 0, z: 1 } },
    getDeltaMovement() { return { x: 0, y: 0, z: 0 } },
    setDeltaMovement() {},
    setStatusMessage(message) { this.messages.push(message) },
    heal() {},
    teleportTo() {},
    boundingBox: { inflate: () => ({}) },
    potionEffects: {
      add(type, duration, amplifier) { effects.push({ type, duration, amplifier }) }
    },
    mainHandItem: options.mainHand || { isEmpty: () => true, hasTag: () => false },
    offhandItem: options.offHand || { isEmpty: () => true, hasTag: () => false }
  }
  player.cooldowns = {
    isOnCooldown: id => player.cooldownTicks.has(id),
    addCooldown: (id, ticks) => player.cooldownTicks.set(id, ticks),
    removeCooldown: id => player.cooldownTicks.delete(id)
  }
  player.effects = effects
  return player
}

function makeMob(options = {}) {
  return {
    id: options.id || 2,
    level: options.level,
    persistentData: makeData(),
    owner: options.owner || null,
    server: options.server || null,
    getId() { return this.id },
    isPlayer() { return false },
    isLiving() { return true },
    isAlive() { return true },
    getOwner() { return this.owner },
    setSecondsOnFire() {}
  }
}

function makeEvent(victim, amount, source, attacker) {
  let current = amount
  return {
    canceled: false,
    isCanceled() { return this.canceled },
    getEntity() { return victim },
    getSource() { return source },
    getAmount() { return current },
    setAmount(value) { current = value },
    finalAmount() { return current }
  }
}

function loadScripts() {
  const captured = {
    items: new Map(),
    events: new Map(),
    skills: new Map(),
    rightClicks: new Map(),
    serverTick: null,
    itemTags: new Map()
  }
  const globalObject = {}
  let currentTag = null

  const capability = () => {
    const cap = {}
    for (const name of ['curioTick', 'onUnequip', 'onEquip', 'canEquip', 'canUnequip']) {
      cap[name] = callback => { cap[name] = callback; return cap }
    }
    cap.attributes = []
    cap.addAttribute = (...args) => { cap.attributes.push(args); return cap }
    return cap
  }

  const context = vm.createContext({
    console,
    global: globalObject,
    Math,
    UUID: { fromString: value => String(value) },
    AttributeModifier,
    AttributeModifierOperation: { ADDITION: 'ADDITION', MULTIPLY_TOTAL: 'MULTIPLY_TOTAL' },
    ForgeRegistries: { ATTRIBUTES: { getValue: () => null } },
    ResourceLocation: class ResourceLocation { constructor(id) { this.id = id } },
    ItemEntity: class ItemEntity {},
    Vec3: class Vec3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z } },
    DamageTypeTags: { IS_FIRE: 'IS_FIRE' },
    Item: { of: (item, count) => ({ item, count }) },
    hasCurios: (player, id) => player.curious != null && player.curious.has(id),
    getCuriosItem: () => null,
    canUnequipNotOnCooldown: () => true,
    CuriosJSCapabilityBuilder: { create: capability },
    StartupEvents: {
      registry(_type, callback) {
        callback({
          create(id) {
            const builder = {
              displayName() { return builder },
              texture() { return builder },
              rarity() { return builder },
              maxStackSize() { return builder },
              tag(tag) { currentTag = tag; return builder },
              attachCuriosCapability(cap) {
                captured.items.set(id, { slot: currentTag, cap })
              }
            }
            return builder
          }
        })
      }
    },
    ForgeEvents: {
      onEvent(id, callback) { captured.events.set(id, callback) }
    },
    ServerEvents: {
      tick(callback) { captured.serverTick = callback },
      tags(_type, callback) {
        callback({
          add(tag, items) { captured.itemTags.set(tag, items) }
        })
      }
    },
    ItemEvents: {
      rightClicked(id, callback) { captured.rightClicks.set(id, callback) }
    },
    registerSkill(id, callback) { captured.skills.set(id, callback) }
  })

  // startup_scripts 与 server_scripts 在游戏内是两个独立作用域；测试里也用 IIFE 隔离，
  // 避免两边同名的 CGF_* 常量被当成同一脚本重复声明。
  const startupSource = fs.readFileSync(startupPath, 'utf8')
  const serverSource = fs.readFileSync(serverPath, 'utf8')
  vm.runInContext('(function(){\n' + startupSource + '\n})()', context, { filename: startupPath })
  vm.runInContext('(function(){\n' + serverSource + '\n})()', context, { filename: serverPath })
  return { context, captured, globalObject }
}

test('注册 18 件补充饰品并绑定 charm/back/head 槽位', () => {
  const { captured } = loadScripts()
  assert.equal(captured.items.size, 18)
  for (const [id, slot] of Object.entries(ITEMS)) {
    assert.ok(captured.items.has(id), `缺少物品 ${id}`)
    assert.equal(captured.items.get(id).slot, slot, `${id} 槽位错误`)
    assert.ok(captured.items.get(id).cap != null, `${id} 未绑定 Curios capability`)
  }
  assert.ok(captured.items.get('rainbow:beastmaster_collar').cap.attributes.length >= 1)
  assert.ok(captured.items.get('rainbow:arcane_prism').cap.attributes.length >= 2)
  const voidAnchorAttributes = captured.items.get('rainbow:void_anchor').cap.attributes
  assert.equal(voidAnchorAttributes.length, 1)
  assert.equal(voidAnchorAttributes[0][0], 'minecraft:generic.knockback_resistance')
  assert.equal(voidAnchorAttributes[0][2], 0.5)
  assert.equal(voidAnchorAttributes[0][3], 'addition')
})

test('18 件补充饰品均有同名 16x16 PNG 素材', () => {
  const textureDir = path.join(__dirname, '..', 'assets', 'rainbow', 'textures', 'item')
  for (const id of Object.keys(ITEMS)) {
    const pngPath = path.join(textureDir, id.split(':')[1] + '.png')
    assert.ok(fs.existsSync(pngPath), `缺少贴图 ${pngPath}`)
    const buffer = fs.readFileSync(pngPath)
    assert.equal(buffer.toString('ascii', 1, 4), 'PNG', `${pngPath} 不是 PNG`)
    assert.equal(buffer.readUInt32BE(16), 16, `${pngPath} 宽度不是 16`)
    assert.equal(buffer.readUInt32BE(20), 16, `${pngPath} 高度不是 16`)
  }
})

test('绑定四类 Forge 事件和三个技能轮盘主动技能', () => {
  const { captured } = loadScripts()
  assert.ok(captured.events.has('net.minecraftforge.event.entity.living.LivingHurtEvent'))
  assert.ok(captured.events.has('net.minecraftforge.event.entity.living.LivingDeathEvent'))
  assert.ok(captured.events.has('com.shiledattack.event.ShieldParriedEvent'))
  assert.ok(captured.events.has('net.minecraftforge.event.level.BlockEvent$BreakEvent'))
  assert.equal(captured.skills.size, 3)
  assert.ok(captured.skills.has('rainbow:sanctuary_ward'))
  assert.ok(captured.skills.has('rainbow:hunters_mark'))
  assert.ok(captured.skills.has('rainbow:terrain_weaver'))
  assert.deepEqual(Array.from(captured.itemTags.get('skillwheel:skills')), [
    'rainbow:sanctuary_ward',
    'rainbow:hunters_mark',
    'rainbow:terrain_weaver'
  ])
})

test('守势回响在盾反时给自身和队友吸收', () => {
  const { context, globalObject } = loadScripts()
  const ally = makePlayer({ id: 3, curios: ['rainbow:guardian_echo'] })
  ally.level.getEntitiesWithin = () => [ally]
  const player = makePlayer({ id: 1, curios: ['rainbow:guardian_echo'] })
  player.level.getEntitiesWithin = () => [player, ally]
  context.CGFCurios = globalObject.CGFCurios
  globalObject.CGFCurios.onShieldParried({ player })
  assert.ok(player.effects.some(e => e.type === 'minecraft:absorption'))
  assert.ok(player.cooldownTicks.has('rainbow:guardian_echo'))
})

test('熔火护符降低火焰伤害并触发抗火冷却', () => {
  const { context, globalObject } = loadScripts()
  const player = makePlayer({ curios: ['rainbow:molten_ward'] })
  const source = {
    is: tag => tag === 'IS_FIRE',
    getType: () => 'lava',
    getActual: () => null,
    getEntity: () => null
  }
  const event = makeEvent(player, 10, source)
  globalObject.CGFCurios.onLivingHurt(event)
  assert.equal(event.finalAmount(), 5)
  assert.ok(player.effects.some(e => e.type === 'minecraft:fire_resistance'))
  assert.ok(player.cooldownTicks.has('rainbow:molten_ward'))
})

test('余烬回响在近战命中时消耗层数并造成额外伤害', () => {
  const { globalObject } = loadScripts()
  const player = makePlayer({ curios: ['rainbow:ember_echo'] })
  player.persistentData.putInt('CGFEmberStacks', 5)
  player.persistentData.putLong('CGFEmberUntil', 2000)
  const victim = makeMob({ id: 9, level: player.level })
  const source = {
    getActual: () => player,
    getImmediate: () => player,
    getDirectEntity: () => player
  }
  const event = makeEvent(victim, 10, source)
  globalObject.CGFCurios.onLivingHurt(event)
  assert.ok(event.finalAmount() > 10)
  assert.equal(player.persistentData.getInt('CGFEmberStacks'), 0)
  assert.ok(player.cooldownTicks.has('rainbow:ember_echo'))
})

test('晨昏双戒按昼夜切换属性，并在双持时给出组合加成', () => {
  const { globalObject } = loadScripts()
  const player = makePlayer({
    curios: ['rainbow:dawn_ring', 'rainbow:dusk_ring'],
    dayTime: 1000
  })
  const slotContext = { entity: () => player }
  globalObject.CGFCurios.tickDawnRing(slotContext, {})
  globalObject.CGFCurios.tickDuskRing(slotContext, {})
  assert.ok(player.attributes['minecraft:generic.attack_damage'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000011'))
  assert.ok(player.attributes['attributeslib:crit_chance'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000031'))
  assert.equal(player.attributes['attributeslib:crit_chance'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000021'), null)
})

test('风暴气压计在雨天启用箭矢属性，在雷暴追加暴击伤害', () => {
  const { globalObject } = loadScripts()
  const player = makePlayer({
    curios: ['rainbow:storm_barometer'],
    raining: true,
    thundering: true
  })
  globalObject.CGFCurios.tickStormBarometer({ entity: () => player }, {})
  assert.ok(player.attributes['attributeslib:arrow_velocity'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000043'))
  assert.ok(player.attributes['attributeslib:crit_damage'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000045'))
  assert.equal(player.attributes['minecraft:generic.movement_speed'].getModifier(
    'c1f0e3a1-0001-4a00-9000-000000000041'), null)
})

test('圣所结界开启时用 Dyeing 渲染有效范围并在结束后移除', () => {
  const commands = []
  let now = 1000
  const server = {
    runCommandSilent: command => commands.push(command),
    getTickCount: () => 20
  }
  const { captured } = loadScripts()
  const player = makePlayer({
    curios: ['rainbow:sanctuary_ward'],
    server
  })
  player.level.getTime = () => now

  captured.rightClicks.get('rainbow:sanctuary_ward')({ player, item: {} })
  assert.ok(commands.includes(
    'dyeing area add color sanctuary_ward_range player-uuid -6 -6 -6 6 8 6 50A8E8FF 90D8FFFF 1.0 20 8 remove'))

  commands.length = 0
  now = 1020
  captured.serverTick({ server })
  assert.deepEqual(commands, [])

  now = 1161
  captured.serverTick({ server })
  assert.deepEqual(commands, ['dyeing area remove player-uuid sanctuary_ward_range'])
})
