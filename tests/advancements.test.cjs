const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const {
  DATA_DIR,
  TARGET_DIR,
  buildAdvancements,
  buildSuppressedAdvancement,
  loadExternalAdvancements,
} = require('../tools/advancements/generate.cjs')

const KUBEJS_ROOT = path.resolve(__dirname, '..')

function loadGeneratedEntries() {
  return buildAdvancements().map((entry) => {
    const filePath = path.join(TARGET_DIR, entry.relativePath)
    return {
      ...entry,
      filePath,
      diskJson: fs.existsSync(filePath)
        ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
        : null,
    }
  })
}

test('advancement files match the declarative generator output', () => {
  const entries = loadGeneratedEntries()
  assert.equal(entries.length, 113)
  assert.ok(entries.every((entry) => entry.relativePath !== 'combat/bounty.json'))
  assert.ok(entries.every((entry) => entry.diskJson !== null))
  assert.deepEqual(entries[0].diskJson, entries[0].json)
  assert.deepEqual(entries.at(-1).diskJson, entries.at(-1).json)

  const files = []
  function walk(directory) {
    for (const name of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, name.name)
      if (name.isDirectory()) walk(fullPath)
      else if (name.name.endsWith('.json')) files.push(fullPath)
    }
  }
  walk(TARGET_DIR)

  const expected = new Set(entries.map((entry) => path.resolve(entry.filePath)))
  assert.equal(files.length, entries.length)
  assert.ok(files.every((filePath) => expected.has(path.resolve(filePath))))
})

test('every external route root is hidden and every child is silent', () => {
  const external = loadExternalAdvancements()
  assert.equal(external.length, 919)

  const namespaces = new Set(external.map((entry) => entry.namespace))
  assert.equal(namespaces.size, 33)
  assert.equal(namespaces.has('rainbow'), false)

  const roots = external.filter((entry) => !entry.parent)
  assert.equal(roots.length, 25)

  for (const entry of external) {
    const outputPath = path.join(
      DATA_DIR,
      entry.namespace,
      'advancements',
      `${entry.path}.json`,
    )
    assert.equal(fs.existsSync(outputPath), true, entry.path)
    const json = JSON.parse(fs.readFileSync(outputPath, 'utf8'))
    assert.deepEqual(json, buildSuppressedAdvancement(entry))
    assert.equal(json.rewards, undefined)
    if (entry.parent) {
      assert.equal(json.parent, entry.parent)
      assert.equal(json.display.hidden, false)
      assert.equal(json.display.show_toast, false)
      assert.equal(json.display.announce_to_chat, false)
    } else {
      assert.equal(json.parent, undefined)
      assert.equal(json.display, undefined)
      assert.deepEqual(Object.keys(json.criteria), ['disabled'])
      assert.equal(json.criteria.disabled.trigger, 'minecraft:impossible')
    }
  }
})

test('no external visible root or toast survives outside the two Rainbow roots', () => {
  const visibleRoots = []
  const hiddenNodes = []
  const noisyChildren = []
  for (const namespaceDir of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
    if (!namespaceDir.isDirectory()) continue
    if (namespaceDir.name === 'rainbow') continue
    const advancementsDir = path.join(DATA_DIR, namespaceDir.name, 'advancements')
    if (!fs.existsSync(advancementsDir)) continue

    function walk(directory) {
      for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
        const fullPath = path.join(directory, item.name)
        if (item.isDirectory()) {
          walk(fullPath)
          continue
        }
        if (!item.name.endsWith('.json')) continue
        const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
        if (!json.parent && json.display) visibleRoots.push(fullPath)
        if (json.display && json.display.hidden === true) hiddenNodes.push(fullPath)
        if (json.display && (json.display.show_toast || json.display.announce_to_chat)) {
          noisyChildren.push(fullPath)
        }
      }
    }
    walk(advancementsDir)
  }
  assert.deepEqual(visibleRoots, [])
  assert.deepEqual(hiddenNodes, [])
  assert.deepEqual(noisyChildren, [])
})

test('all external content namespaces are represented in the Rainbow routes', () => {
  const entries = loadGeneratedEntries()
  const routeText = entries
    .map((entry) => JSON.stringify(entry.json))
    .join('\n')
  const namespaces = new Set(
    loadExternalAdvancements().map((entry) => entry.namespace),
  )

  for (const namespace of namespaces) {
    if (namespace === 'fieldguide') {
      assert.match(routeText, /Field Guide/)
      continue
    }
    assert.ok(
      routeText.includes(`${namespace}:`),
      `Rainbow routes do not reference namespace ${namespace}`,
    )
  }
})

test('major KubeJS and modified-mod systems are represented in the routes', () => {
  const routeText = loadGeneratedEntries()
    .map((entry) => JSON.stringify(entry.json))
    .join('\n')

  for (const system of [
    'shiledattack',
    'MiniBoss',
    // GatewaysJS was represented by the disabled villager bounty.
    'Combat Roll',
    'MechanicianCombat',
    'TimeController',
    'MineTeam',
    'BetterVillageSystem',
    'Dyeing',
    'Helldivers',
    'Scepter of Dominion',
    'SetJS',
    'MoonJS',
    'Moreattribute',
    'BackroomRoguelike',
    'Field Guide',
  ]) {
    assert.ok(routeText.includes(system), `Rainbow routes do not reference ${system}`)
  }
})

test('legacy rainbow advancement files are fully removed', () => {
  for (const legacy of [
    'root.json',
    'super.json',
    'ccb.json',
    'democracy.json',
    'hite_player.json',
    'jiangjiang.json',
    'jiulong.json',
    'luguan.json',
    'overkill.json',
    'shejin.json',
    'theenchest.json',
    'thehuman.json',
    'whatcis.json',
  ]) {
    assert.equal(fs.existsSync(path.join(TARGET_DIR, legacy)), false, legacy)
  }
})

test('all advancement parents resolve and form two rooted acyclic trees', () => {
  const entries = loadGeneratedEntries()
  const ids = new Set(entries.map((entry) => entry.id))
  const children = new Map()
  const roots = []

  for (const entry of entries) {
    const { parent } = entry.json
    if (parent) {
      assert.ok(ids.has(parent), `${entry.id} has missing parent ${parent}`)
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(entry.id)
    } else {
      roots.push(entry.id)
    }
  }

  assert.deepEqual(roots.sort(), ['rainbow:combat/root', 'rainbow:items/root'])

  const visiting = new Set()
  const visited = new Set()
  function visit(id) {
    assert.equal(visiting.has(id), false, `cycle detected at ${id}`)
    if (visited.has(id)) return
    visiting.add(id)
    for (const childId of children.get(id) || []) visit(childId)
    visiting.delete(id)
    visited.add(id)
  }

  roots.forEach(visit)
  assert.equal(visited.size, entries.length, 'every advancement must be reachable')
})

test('criteria and requirements are internally consistent', () => {
  const entries = loadGeneratedEntries()
  const validTriggers = new Set([
    'minecraft:tick',
    'minecraft:inventory_changed',
    'minecraft:player_killed_entity',
    'minecraft:location',
    'minecraft:changed_dimension',
  ])

  for (const entry of entries) {
    const json = entry.json
    assert.match(json.display.icon.item, /^[a-z0-9_.-]+:[a-z0-9_./-]+$/)
    assert.ok(json.display.title.text)
    assert.ok(json.display.description.text)
    assert.ok(['task', 'goal', 'challenge'].includes(json.display.frame))
    assert.ok(json.criteria && Object.keys(json.criteria).length > 0)

    const criteriaKeys = Object.keys(json.criteria)
    for (const [key, criterion] of Object.entries(json.criteria)) {
      assert.ok(key.length > 0)
      assert.ok(validTriggers.has(criterion.trigger), `${entry.id}: ${key}`)
      assert.equal(typeof criterion.conditions === 'object' || criterion.trigger === 'minecraft:tick', true)
    }

    assert.ok(Array.isArray(json.requirements))
    const referenced = json.requirements.flat()
    assert.equal(new Set(referenced).size, referenced.length)
    assert.deepEqual(
      [...referenced].sort(),
      [...criteriaKeys].sort(),
      `${entry.id} requirements must reference every criterion exactly once`,
    )
  }
})

test('roots expose two Reliable Advancements tabs', () => {
  const entries = loadGeneratedEntries()
  const roots = entries.filter((entry) => !entry.json.parent)
  assert.equal(roots.length, 2)

  for (const root of roots) {
    assert.equal(root.json.better_tab.title, root.json.display.title.text)
    assert.equal(root.json.display.background, root.json.better_tab.background)
    assert.equal(root.json.display.show_toast, false)
    assert.equal(root.json.display.announce_to_chat, false)
    assert.deepEqual(JSON.parse(root.json.better_tab.background_rules), [])
    assert.equal(root.json.display.draw_direct_lines, false)
  }

  assert.equal(roots.find((entry) => entry.id === 'rainbow:combat/root').json.better_tab.index, 0)
  assert.equal(roots.find((entry) => entry.id === 'rainbow:items/root').json.better_tab.index, 1)
})

test('combat tree covers structures, kills, and OR semantics', () => {
  const entries = new Map(
    loadGeneratedEntries().map((entry) => [entry.id, entry.json]),
  )

  const awakening = entries.get('rainbow:combat/awakening')
  assert.deepEqual(awakening.requirements, [['zombie', 'skeleton']])

  const citadel = entries.get('rainbow:combat/cataclysm/citadel')
  assert.equal(citadel.criteria.ruined_citadel.conditions.player[0].predicate.location.structure, 'cataclysm:ruined_citadel')
  assert.equal(citadel.criteria.ender_golem.conditions.entity.type, 'cataclysm:ender_golem')

  const monsterAll = entries.get('rainbow:combat/monster/all')
  assert.equal(monsterAll.criteria.ignathos.conditions.entity.type, 'monsterexpansion:ignathos')
  assert.equal(monsterAll.requirements.length, 5)

  const clanging = entries.get('rainbow:combat/clanging/nest')
  assert.equal(clanging.requirements.length, 2)
  assert.equal(clanging.requirements[1].length, 3)
})

test('item tree covers all five collection lines and OR rewards', () => {
  const entries = new Map(
    loadGeneratedEntries().map((entry) => [entry.id, entry.json]),
  )

  for (const id of [
    'rainbow:items/gear_duel',
    'rainbow:items/curio_chronos',
    'rainbow:items/industry_create',
    'rainbow:items/life_backroom',
    'rainbow:items/spoils_mystic',
    'rainbow:items/collector_apex',
  ]) {
    assert.ok(entries.has(id), id)
  }

  const mystic = entries.get('rainbow:items/spoils_mystic')
  assert.equal(mystic.requirements.length, 1)
  assert.equal(mystic.requirements[0].length, 4)
  assert.deepEqual(
    mystic.requirements[0].map((key) => mystic.criteria[key].conditions.items[0].items[0]).sort(),
    [
      'mysticartifacts:death_eye',
      'mysticartifacts:eldritch_pan',
      'mysticartifacts:katana',
      'mysticartifacts:lightning_bottle',
    ],
  )
})

test('source files stay independent from unrelated dirty worktree files', () => {
  assert.equal(fs.existsSync(path.join(KUBEJS_ROOT, 'data/rainbow/advancements/combat/root.json')), true)
  assert.equal(fs.existsSync(path.join(KUBEJS_ROOT, 'data/rainbow/advancements/items/root.json')), true)
})
