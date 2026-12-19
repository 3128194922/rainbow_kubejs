// 验证 11 件冒险饰品：注册/贴图、RunicLib 效果触发、冷却与主动技能。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const startupPath = path.join(root, 'startup_scripts/adventure_curios/main.js')
const serverPath = path.join(root, 'server_scripts/adventure_curios/main.js')
const tooltipPath = path.join(root, 'client_scripts/adventure_curios/main.js')

const EXPECTED = [
    { id: 'rainbow:tidewalker', name: '潮汐行者', texture: 'rainbow:item/tidewalker', slot: 'curios:charm' },
    { id: 'rainbow:lava_walker_emblem', name: '熔岩行者徽记', texture: 'rainbow:item/lava_walker_emblem', slot: 'curios:charm' },
    { id: 'rainbow:witch_hunters_lens', name: '猎巫透镜', texture: 'rainbow:item/witch_hunters_lens', slot: 'curios:head' },
    { id: 'rainbow:homeward_compass', name: '归乡罗盘', texture: 'rainbow:item/homeward_compass', slot: 'curios:charm' },
    { id: 'rainbow:stasis_hourglass', name: '时滞沙漏', texture: 'rainbow:item/stasis_hourglass', slot: 'curios:charm' },
    { id: 'rainbow:haste_hourglass', name: '疾时沙漏', texture: 'rainbow:item/haste_hourglass', slot: 'curios:charm' },
    { id: 'rainbow:ember_heart', name: '余烬之心', texture: 'rainbow:item/ember_heart', slot: 'curios:charm' },
    { id: 'rainbow:bloodletting_fang', name: '放血獠牙', texture: 'rainbow:item/bloodletting_fang', slot: 'curios:charm' },
    { id: 'rainbow:viper_fang', name: '蝰蛇獠牙', texture: 'rainbow:item/viper_fang', slot: 'curios:charm' },
    { id: 'rainbow:spleen_spike', name: '裂脾钉', texture: 'rainbow:item/spleen_spike', slot: 'curios:charm' },
    { id: 'rainbow:vengeance_crown', name: '复仇棘冠', texture: 'rainbow:item/vengeance_crown', slot: 'curios:head' }
]

function createHarness() {
    const logs = []
    const items = {}
    const skills = {}
    const registry = {}
    const clock = { now: 1000 }
    let hurtHandler = null

    const categories = {
        'runiclib:water_walking': 'beneficial',
        'runiclib:lava_walking': 'beneficial',
        'runiclib:brimstone_vision': 'beneficial',
        'runiclib:perception': 'beneficial',
        'runiclib:traversal': 'beneficial',
        'runiclib:chronos': 'neutral',
        'runiclib:tempus': 'neutral',
        'runiclib:pyromaniac': 'beneficial',
        'runiclib:bleeding': 'harmful',
        'runiclib:venom': 'harmful',
        'runiclib:shatterspleen': 'harmful',
        'runiclib:retaliation': 'beneficial',
        'runiclib:burning_thorns': 'beneficial',
        'minecraft:speed': 'beneficial',
        'minecraft:poison': 'harmful'
    }
    for (const id of Object.keys(categories)) {
        registry[id] = {
            id,
            getCategory() { return categories[id] }
        }
    }

    function makeCapability() {
        const capability = {}
        for (const method of ['canUnequip', 'canEquip', 'curioTick']) {
            capability[method] = callback => {
                capability[method] = callback
                return capability
            }
        }
        return capability
    }

    function makeItemBuilder(id) {
        const data = { id, tags: [] }
        const builder = {
            displayName(name) { data.name = name; return builder },
            texture(texture) { data.texture = texture; return builder },
            rarity(rarity) { data.rarity = rarity; return builder },
            maxStackSize(size) { data.maxStack = size; return builder },
            tag(tag) { data.tags.push(tag); return builder },
            attachCuriosCapability(capability) {
                data.capability = capability
                items[id] = data
                return builder
            }
        }
        return builder
    }

    const sandbox = {
        console: {
            log: (...args) => logs.push(args.join(' ')),
            error: (...args) => logs.push(args.join(' '))
        },
        global: {
            curioStatus(player, message) {
                player.messages.push(String(message))
            }
        },
        Math,
        ForgeRegistries: {
            MOB_EFFECTS: {
                getValue(location) {
                    return registry[location.id] || null
                }
            }
        },
        ResourceLocation: class ResourceLocation {
            constructor(namespace, pathValue) {
                this.id = pathValue === undefined ? namespace : namespace + ':' + pathValue
            }
        },
        MobEffectCategory: {
            BENEFICIAL: 'beneficial',
            HARMFUL: 'harmful',
            NEUTRAL: 'neutral'
        },
        hasCurios: (entity, id) => entity.curios[id] === true,
        isEnemy: (player, target) => target.id !== player.id && target.team !== player.team,
        canUnequipNotOnCooldown: () => true,
        CuriosJSCapabilityBuilder: { create: makeCapability },
        StartupEvents: {
            registry(type, callback) {
                if (type === 'item') callback({ create: makeItemBuilder })
            }
        },
        registerSkill(id, callback) {
            skills[id] = callback
        },
        EntityEvents: {
            hurt(callback) {
                hurtHandler = callback
            }
        }
    }
    const context = vm.createContext(sandbox)
    vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath })
    vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath })

    return {
        items,
        skills,
        clock,
        logs,
        getHurtHandler: () => hurtHandler
    }
}

function createEntity(harness, options = {}) {
    const dataStore = new Map()
    const cooldownStore = new Map()
    const effects = []
    const player = {
        id: options.id || 1,
        team: options.team || 'alpha',
        curios: options.curios || {},
        messages: [],
        age: 0,
        fire: false,
        lava: false,
        effects,
        persistentData: {
            getLong(key) { return dataStore.get(key) || 0 },
            putLong(key, value) { dataStore.set(key, value) },
            getInt(key) { return dataStore.get(key) || 0 },
            putInt(key, value) { dataStore.set(key, value) }
        },
        cooldowns: {
            isOnCooldown(id) { return cooldownStore.has(id) },
            addCooldown(id, ticks) { cooldownStore.set(id, ticks) },
            map: cooldownStore,
            clear() { cooldownStore.clear() }
        },
        level: {
            isClientSide: () => false,
            getTime: () => harness.clock.now,
            playSound: () => {}
        },
        isPlayer: () => options.player !== false,
        isLiving: () => true,
        isAlive: () => true,
        getId: () => player.id,
        isOnFire: () => player.fire,
        isInLava: () => player.lava,
        getX: () => 0,
        getY: () => 64,
        getZ: () => 0,
        getActiveEffects() {
            return effects.map(effect => ({
                getEffect: () => registryFor(effect.id),
                getDuration: () => effect.duration,
                getAmplifier: () => effect.amplifier
            }))
        },
        hasEffect(id) {
            return effects.some(effect => effect.id === id)
        },
        potionEffects: {
            add(effect, duration, amplifier) {
                effects.push({ id: effect.id, duration, amplifier })
            }
        }
    }

    function registryFor(id) {
        return {
            id,
            getCategory() {
                const known = {
                    'minecraft:speed': 'beneficial',
                    'minecraft:poison': 'harmful',
                    'runiclib:bleeding': 'harmful',
                    'runiclib:venom': 'harmful',
                    'runiclib:shatterspleen': 'harmful',
                    'runiclib:retaliation': 'beneficial',
                    'runiclib:burning_thorns': 'beneficial'
                }
                return known[id] || 'neutral'
            }
        }
    }
    return player
}

function addEffect(entity, id) {
    entity.effects.push({ id, duration: 200, amplifier: 0 })
}

function tickItem(harness, itemId, player) {
    harness.items[itemId].capability.curioTick({ entity: () => player }, { id: itemId })
}

function assertEffect(player, id, duration, amplifier = 0) {
    const effect = player.effects.find(candidate => candidate.id === id)
    assert.ok(effect, `missing effect ${id}`)
    assert.equal(effect.duration, duration)
    assert.equal(effect.amplifier, amplifier)
}

test('注册 11 件冒险饰品，名称、槽位、贴图和 16x16 PNG 完整', () => {
    const harness = createHarness()
    assert.equal(Object.keys(harness.items).length, EXPECTED.length)
    for (const expected of EXPECTED) {
        const item = harness.items[expected.id]
        assert.ok(item, `missing item ${expected.id}`)
        assert.equal(item.name, expected.name)
        assert.equal(item.texture, expected.texture)
        assert.equal(item.rarity, expected.id === 'rainbow:tidewalker' ? 'rare' : item.rarity)
        assert.equal(item.maxStack, 1)
        assert.ok(item.tags.includes(expected.slot), `${expected.id} missing slot ${expected.slot}`)

        const file = expected.texture.substring('rainbow:item/'.length) + '.png'
        const bytes = fs.readFileSync(path.join(root, 'assets/rainbow/textures/item', file))
        assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
        assert.equal(bytes.readUInt32BE(16), 16, `${file} width`)
        assert.equal(bytes.readUInt32BE(20), 16, `${file} height`)
    }
})

test('同一饰品不可重复佩戴，主动技能与 tooltip 均已接线', () => {
    const harness = createHarness()
    const player = createEntity(harness)
    const itemId = 'rainbow:tidewalker'
    const capability = harness.items[itemId].capability
    assert.equal(capability.canEquip({ entity: () => player }, { id: itemId }), true)
    player.curios[itemId] = true
    assert.equal(capability.canEquip({ entity: () => player }, { id: itemId }), false)

    assert.equal(typeof harness.skills['rainbow:homeward_compass'], 'function')
    assert.equal(typeof harness.skills['rainbow:stasis_hourglass'], 'function')
    assert.equal(typeof harness.skills['rainbow:haste_hourglass'], 'function')
    const tooltipSource = fs.readFileSync(tooltipPath, 'utf8')
    for (const expected of EXPECTED) assert.ok(tooltipSource.includes(expected.id), expected.id)

    const tagSource = fs.readFileSync(path.join(root, 'server_scripts/Tag.js'), 'utf8')
    for (const id of ['rainbow:homeward_compass', 'rainbow:stasis_hourglass', 'rainbow:haste_hourglass']) {
        assert.ok(tagSource.includes(id), `${id} missing from skillwheel tags`)
    }
})

test('潮汐行者与熔岩行者按 10 tick 刷新，熔岩中追加熔岩视野', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    player.age = 10
    tickItem(harness, 'rainbow:tidewalker', player)
    assertEffect(player, 'runiclib:water_walking', 30)

    player.effects.length = 0
    player.age = 11
    tickItem(harness, 'rainbow:tidewalker', player)
    assert.equal(player.effects.length, 0)

    player.age = 10
    player.lava = false
    tickItem(harness, 'rainbow:lava_walker_emblem', player)
    assertEffect(player, 'runiclib:lava_walking', 30)
    assert.equal(player.hasEffect('runiclib:brimstone_vision'), false)

    player.effects.length = 0
    player.age = 20
    player.lava = true
    tickItem(harness, 'rainbow:lava_walker_emblem', player)
    assertEffect(player, 'runiclib:lava_walking', 30)
    assertEffect(player, 'runiclib:brimstone_vision', 60)
})

test('猎巫透镜每 200 tick 发出 60 tick 感知', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    player.age = 199
    tickItem(harness, 'rainbow:witch_hunters_lens', player)
    assert.equal(player.effects.length, 0)

    player.age = 200
    tickItem(harness, 'rainbow:witch_hunters_lens', player)
    assertEffect(player, 'runiclib:perception', 60)
})

test('余烬之心在着火触发 5 秒浴火并遵守 12 秒冷却', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    player.age = 5
    player.fire = true
    harness.clock.now = 1000
    tickItem(harness, 'rainbow:ember_heart', player)
    assertEffect(player, 'runiclib:pyromaniac', 100)
    assert.equal(player.messages.length, 1)

    player.effects.length = 0
    player.age = 10
    harness.clock.now = 1239
    tickItem(harness, 'rainbow:ember_heart', player)
    assert.equal(player.hasEffect('runiclib:pyromaniac'), false)

    player.age = 15
    harness.clock.now = 1240
    tickItem(harness, 'rainbow:ember_heart', player)
    assertEffect(player, 'runiclib:pyromaniac', 100)
})

test('归乡罗盘施加 traversal 并进入 60 秒冷却', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    harness.skills['rainbow:homeward_compass'](null, player, null, false, 0, false)
    assertEffect(player, 'runiclib:traversal', 1)
    assert.equal(player.cooldowns.isOnCooldown('rainbow:homeward_compass'), true)

    player.effects.length = 0
    harness.skills['rainbow:homeward_compass'](null, player, null, false, 0, false)
    assert.equal(player.effects.length, 0)
})

test('时滞沙漏只延长增益，有负面效果或没有增益时拒绝发动', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    harness.skills['rainbow:stasis_hourglass'](null, player, null, false, 0, false)
    assert.equal(player.hasEffect('runiclib:chronos'), false)
    assert.equal(player.cooldowns.isOnCooldown('rainbow:stasis_hourglass'), false)

    addEffect(player, 'minecraft:speed')
    addEffect(player, 'minecraft:poison')
    harness.skills['rainbow:stasis_hourglass'](null, player, null, false, 0, false)
    assert.equal(player.hasEffect('runiclib:chronos'), false)

    player.effects.splice(1, 1)
    harness.skills['rainbow:stasis_hourglass'](null, player, null, false, 0, false)
    assertEffect(player, 'runiclib:chronos', 100)
    assert.equal(player.cooldowns.isOnCooldown('rainbow:stasis_hourglass'), true)
})

test('疾时沙漏只允许在有负面效果时发动', () => {
    const harness = createHarness()
    const player = createEntity(harness)

    harness.skills['rainbow:haste_hourglass'](null, player, null, false, 0, false)
    assert.equal(player.hasEffect('runiclib:tempus'), false)

    addEffect(player, 'minecraft:poison')
    harness.skills['rainbow:haste_hourglass'](null, player, null, false, 0, false)
    assertEffect(player, 'runiclib:tempus', 60)
    assert.equal(player.cooldowns.isOnCooldown('rainbow:haste_hourglass'), true)
})

test('放血獠牙与蝰蛇獠牙对敌人施加持续减益，不重复刷新', () => {
    const harness = createHarness()
    const attacker = createEntity(harness, {
        curios: {
            'rainbow:bloodletting_fang': true,
            'rainbow:viper_fang': true
        }
    })
    const victim = createEntity(harness, { id: 2, team: 'beta', player: false })
    const hurt = harness.getHurtHandler()

    hurt({ entity: victim, source: { actual: attacker } })
    assertEffect(victim, 'runiclib:bleeding', 80)
    assertEffect(victim, 'runiclib:venom', 120)

    hurt({ entity: victim, source: { actual: attacker } })
    assert.equal(victim.effects.filter(effect => effect.id === 'runiclib:bleeding').length, 1)
    assert.equal(victim.effects.filter(effect => effect.id === 'runiclib:venom').length, 1)

    const ally = createEntity(harness, { id: 3, team: 'alpha', player: false })
    hurt({ entity: ally, source: { actual: attacker } })
    assert.equal(ally.effects.length, 0)
})

test('裂脾钉施加 3 秒易伤并遵守 15 秒冷却', () => {
    const harness = createHarness()
    const attacker = createEntity(harness, {
        curios: { 'rainbow:spleen_spike': true }
    })
    const victim = createEntity(harness, { id: 2, team: 'beta', player: false })
    const hurt = harness.getHurtHandler()
    harness.clock.now = 1000

    hurt({ entity: victim, source: { actual: attacker } })
    assertEffect(victim, 'runiclib:shatterspleen', 60)

    victim.effects.length = 0
    harness.clock.now = 1299
    hurt({ entity: victim, source: { actual: attacker } })
    assert.equal(victim.hasEffect('runiclib:shatterspleen'), false)

    harness.clock.now = 1300
    hurt({ entity: victim, source: { actual: attacker } })
    assertEffect(victim, 'runiclib:shatterspleen', 60)
})

test('复仇棘冠受击后开启 4 秒复仇态势，并遵守 10 秒冷却', () => {
    const harness = createHarness()
    const player = createEntity(harness, {
        curios: { 'rainbow:vengeance_crown': true }
    })
    const attacker = createEntity(harness, { id: 2, team: 'beta', player: false })
    const hurt = harness.getHurtHandler()
    harness.clock.now = 1000

    hurt({ entity: player, source: { actual: attacker } })
    assertEffect(player, 'runiclib:retaliation', 80)
    assertEffect(player, 'runiclib:burning_thorns', 80)

    player.effects.length = 0
    harness.clock.now = 1199
    hurt({ entity: player, source: { actual: attacker } })
    assert.equal(player.effects.length, 0)

    harness.clock.now = 1200
    hurt({ entity: player, source: { actual: attacker } })
    assertEffect(player, 'runiclib:retaliation', 80)
    assertEffect(player, 'runiclib:burning_thorns', 80)
})
