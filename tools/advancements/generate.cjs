const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const TARGET_DIR = path.resolve(__dirname, '../../data/rainbow/advancements')
const DATA_DIR = path.resolve(__dirname, '../../data')
const EXTERNAL_SCAN_SCRIPT = path.join(
  __dirname,
  'scan-external-advancements.ps1',
)

let externalAdvancementsCache = null

function loadExternalAdvancements() {
  if (externalAdvancementsCache) return externalAdvancementsCache
  const output = execFileSync(
    'pwsh',
    ['-NoProfile', '-File', EXTERNAL_SCAN_SCRIPT],
    {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    },
  )
  const normalized = output.replace(/^\uFEFF/, '').trim()
  const parsed = JSON.parse(normalized || '[]')
  externalAdvancementsCache = Array.isArray(parsed) ? parsed : [parsed]
  return externalAdvancementsCache
}

function buildSuppressedAdvancement(entry) {
  if (!entry.parent) {
    return {
      criteria: {
        disabled: {
          trigger: 'minecraft:impossible',
        },
      },
    }
  }

  const advancement = JSON.parse(JSON.stringify(entry.data || {}))
  advancement.parent = entry.parent
  delete advancement.rewards
  advancement.display = {
    ...(advancement.display || {}),
    show_toast: false,
    announce_to_chat: false,
    hidden: false,
  }
  return advancement
}

const COLORS = {
  combat: {
    completed_line_color: '#D99A2B',
    uncompleted_line_color: '#6B6560',
    completed_icon_color: '#FFD166',
    uncompleted_icon_color: '#D8D2C4',
    completed_title_color: '#FFD166',
    uncompleted_title_color: '#E8E3D5',
  },
  items: {
    completed_line_color: '#31B7A0',
    uncompleted_line_color: '#52605D',
    completed_icon_color: '#7CE3C9',
    uncompleted_icon_color: '#CAD7D3',
    completed_title_color: '#7CE3C9',
    uncompleted_title_color: '#E0ECE9',
  },
}

function obtainCriterion(itemId) {
  return {
    trigger: 'minecraft:inventory_changed',
    conditions: {
      items: [{ items: [itemId] }],
    },
  }
}

function killCriterion(entityId) {
  return {
    trigger: 'minecraft:player_killed_entity',
    conditions: {
      entity: { type: entityId },
    },
  }
}

function visitCriterion(structureId) {
  return {
    trigger: 'minecraft:location',
    conditions: {
      player: [
        {
          condition: 'minecraft:entity_properties',
          entity: 'this',
          predicate: {
            location: { structure: structureId },
          },
        },
      ],
    },
  }
}

function dimensionCriterion(dimensionId) {
  return {
    trigger: 'minecraft:changed_dimension',
    conditions: { to: dimensionId },
  }
}

function buildCriteria(specs) {
  const criteria = {}
  const requirements = []

  for (const spec of specs) {
    if (spec.group) {
      const group = []
      for (const entry of spec.group) {
        criteria[entry.key] = entry.criterion
        group.push(entry.key)
      }
      requirements.push(group)
      continue
    }
    if (spec.all) {
      for (const entry of spec.all) {
        criteria[entry.key] = entry.criterion
        requirements.push([entry.key])
      }
      continue
    }
    criteria[spec.key] = spec.criterion
    requirements.push([spec.key])
  }

  return { criteria, requirements }
}

function visit(key, structureId) {
  return { key, criterion: visitCriterion(structureId) }
}

function kill(key, entityId) {
  return { key, criterion: killCriterion(entityId) }
}

function obtain(key, itemId) {
  return { key, criterion: obtainCriterion(itemId) }
}

function all(...entries) {
  return { all: entries }
}

function any(...entries) {
  return { group: entries }
}

function makeAdvancement(definition) {
  const { criteria, requirements } = buildCriteria(definition.criteria)
  const display = {
    icon: { item: definition.icon },
    title: { text: definition.title },
    description: { text: definition.description },
    frame: definition.frame || 'task',
    show_toast: definition.root !== true,
    announce_to_chat: definition.root !== true,
    hidden: false,
    ...COLORS[definition.kind],
    draw_direct_lines: false,
  }

  if (definition.background) display.background = definition.background

  const advancement = {
    display,
    criteria,
  }

  if (definition.parent) advancement.parent = definition.parent
  if (definition.reward) advancement.rewards = { experience: definition.reward }
  if (requirements.length > 0) advancement.requirements = requirements

  if (definition.tab) {
    advancement.better_tab = {
      title: definition.tab.title,
      background: definition.tab.background,
      bg_width: 16,
      bg_height: 16,
      static_background: true,
      index: definition.tab.index,
      background_rules: '[]',
    }
  }

  return {
    id: `rainbow:${definition.id}`,
    relativePath: `${definition.id}.json`,
    json: advancement,
  }
}

function combatRoot() {
  return makeAdvancement({
    kind: 'combat',
    id: 'combat/root',
    title: '战斗主线',
    description: '踏上强敌猎场：从第一只骷髅到灾变八王与五条怪猎巨龙。',
    icon: 'minecraft:netherite_sword',
    frame: 'goal',
    root: true,
    background: 'minecraft:textures/block/deepslate_tiles.png',
    tab: {
      title: '战斗主线',
      background: 'minecraft:textures/block/deepslate_tiles.png',
      index: 0,
    },
    criteria: [{ key: 'awake', criterion: { trigger: 'minecraft:tick' } }],
  })
}

function itemRoot() {
  return makeAdvancement({
    kind: 'items',
    id: 'items/root',
    title: '万物图鉴',
    description: '认识 Rainbow Power 的装备、奇物、工业、美食与终局战利品。',
    icon: 'rainbow:the_field_guide',
    frame: 'goal',
    root: true,
    background: 'minecraft:textures/block/bookshelf.png',
    tab: {
      title: '万物图鉴',
      background: 'minecraft:textures/block/bookshelf.png',
      index: 1,
    },
    criteria: [{ key: 'awake', criterion: { trigger: 'minecraft:tick' } }],
  })
}

function combatAdvancement(definition) {
  return makeAdvancement({
    kind: 'combat',
    parent: 'rainbow:combat/root',
    ...definition,
  })
}

function itemAdvancement(definition) {
  return makeAdvancement({
    kind: 'items',
    parent: 'rainbow:items/root',
    ...definition,
  })
}

function buildAdvancements() {
  const entries = [combatRoot(), itemRoot()]

  entries.push(
    combatAdvancement({
      id: 'combat/awakening',
      parent: 'rainbow:combat/root',
      icon: 'minecraft:iron_sword',
      title: '第一滴血',
      description: '击败僵尸或骷髅。先熟悉翻滚、盾反与 MiniBoss 精英词条的基础战斗节奏。',
      reward: 50,
      criteria: [
        any(
          kill('zombie', 'minecraft:zombie'),
          kill('skeleton', 'minecraft:skeleton'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/parry',
      parent: 'rainbow:combat/awakening',
      icon: 'minecraft:shield',
      title: '以盾还击',
      description: '制作盾牌，练习 shiledattack 的瞬时格挡与盾反。',
      reward: 50,
      criteria: [obtain('shield', 'minecraft:shield')],
    }),
    combatAdvancement({
      id: 'combat/nether',
      parent: 'rainbow:combat/parry',
      icon: 'minecraft:flint_and_steel',
      title: '越过火海',
      description: '进入下界，开始追踪下界要塞与灾变遗迹。',
      frame: 'goal',
      reward: 80,
      criteria: [
        {
          key: 'enter_nether',
          criterion: dimensionCriterion('minecraft:the_nether'),
        },
      ],
    }),
    combatAdvancement({
      id: 'combat/fortress',
      parent: 'rainbow:combat/nether',
      icon: 'minecraft:wither_skeleton_skull',
      title: '下界要塞',
      description: '找到下界要塞，并击败一只凋灵骷髅。',
      frame: 'goal',
      reward: 100,
      criteria: [
        all(
          visit('fortress', 'minecraft:fortress'),
          kill('wither_skeleton', 'minecraft:wither_skeleton'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/wither',
      parent: 'rainbow:combat/fortress',
      icon: 'minecraft:nether_star',
      title: '凋灵陨落',
      description: '击败凋灵。强化版凋灵还会带来激光、冲锋与弹反压力。',
      frame: 'challenge',
      reward: 200,
      criteria: [kill('wither', 'minecraft:wither')],
    }),
    combatAdvancement({
      id: 'combat/trials',
      parent: 'rainbow:combat/parry',
      icon: 'minecraft:copper_block',
      title: '试炼密室',
      description: '寻找回移植的试炼密室，体验试炼刷怪笼、钥匙与宝库。',
      frame: 'goal',
      reward: 100,
      criteria: [visit('trial_chambers', 'minecraft:trial_chambers')],
    }),
    combatAdvancement({
      id: 'combat/end_city',
      parent: 'rainbow:combat/nether',
      icon: 'minecraft:shulker_shell',
      title: '末地城',
      description: '抵达末地城并击败潜影贝，开始收集鞘翅与终局物资。',
      frame: 'goal',
      reward: 100,
      criteria: [
        all(
          visit('end_city', 'minecraft:end_city'),
          kill('shulker', 'minecraft:shulker'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/ender_dragon',
      parent: 'rainbow:combat/end_city',
      icon: 'minecraft:dragon_egg',
      title: '屠龙者',
      description: '击败末影龙，打开终局追猎与高级灾变结构的大门。',
      frame: 'challenge',
      reward: 250,
      criteria: [kill('ender_dragon', 'minecraft:ender_dragon')],
    }),
    combatAdvancement({
      id: 'combat/mutant_lab',
      parent: 'rainbow:combat/parry',
      icon: 'mutantmore:mutant_wither_skeleton_skull',
      title: '废弃实验体',
      description: '找到突变生物模组的废弃实验室，并击败突变凋灵骷髅。',
      frame: 'goal',
      reward: 120,
      criteria: [
        all(
          visit('derelict_laboratory', 'mutantmore:derelict_laboratory'),
          kill('mutant_wither_skeleton', 'mutantmore:mutant_wither_skeleton'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/bounty',
      parent: 'rainbow:combat/parry',
      icon: 'rainbow:bounty_contract',
      title: '悬赏猎人',
      description: '从傻子村民处取得悬赏委托书，挑战 GatewaysJS 波次传送门与 MiniBoss 词条怪。',
      reward: 60,
      criteria: [obtain('bounty_contract', 'rainbow:bounty_contract')],
    }),
  )

  entries.push(
    combatAdvancement({
      id: 'combat/cataclysm/citadel',
      parent: 'rainbow:combat/ender_dragon',
      icon: 'cataclysm:void_core',
      title: '末地废城',
      description: '在末地找到毁坏城塞，并击败镇守外层的末影傀儡。',
      frame: 'goal',
      reward: 150,
      criteria: [
        all(
          visit('ruined_citadel', 'cataclysm:ruined_citadel'),
          kill('ender_golem', 'cataclysm:ender_golem'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/ender_guardian',
      parent: 'rainbow:combat/cataclysm/citadel',
      icon: 'cataclysm:gauntlet_of_guard',
      title: '守卫者陨落',
      description: '深入毁坏城塞，击败灾变 Boss 末影守卫者。',
      frame: 'challenge',
      reward: 250,
      criteria: [kill('ender_guardian', 'cataclysm:ender_guardian')],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/burning_arena',
      parent: 'rainbow:combat/nether',
      icon: 'cataclysm:burning_ashes',
      title: '燃烧竞技场',
      description: '在下界寻找燃烧竞技场，并击败点燃的亡魂。',
      frame: 'goal',
      reward: 150,
      criteria: [
        all(
          visit('burning_arena', 'cataclysm:burning_arena'),
          kill('ignited_revenant', 'cataclysm:ignited_revenant'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/ignis',
      parent: 'rainbow:combat/cataclysm/burning_arena',
      icon: 'cataclysm:bulwark_of_the_flame',
      title: '焰魔',
      description: '击败燃烧竞技场深处的 Ignis，取得火焰壁垒。',
      frame: 'challenge',
      reward: 250,
      criteria: [kill('ignis', 'cataclysm:ignis')],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/blacksmith',
      parent: 'rainbow:combat/nether',
      icon: 'cataclysm:infernal_forge',
      title: '灵魂铁匠铺',
      description: '找到灵魂铁匠铺，并击败下界合金巨兽。',
      frame: 'challenge',
      reward: 250,
      criteria: [
        all(
          visit('soul_black_smith', 'cataclysm:soul_black_smith'),
          kill('netherite_monstrosity', 'cataclysm:netherite_monstrosity'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/pyramid',
      parent: 'rainbow:combat/parry',
      icon: 'cataclysm:remnant_skull',
      title: '诅咒金字塔',
      description: '在沙漠寻找诅咒金字塔，并击败远古遗魂。',
      frame: 'challenge',
      reward: 250,
      criteria: [
        all(
          visit('cursed_pyramid', 'cataclysm:cursed_pyramid'),
          kill('ancient_remnant', 'cataclysm:ancient_remnant'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/prison',
      parent: 'rainbow:combat/parry',
      icon: 'cataclysm:cursed_tombstone',
      title: '冰封监狱',
      description: '找到冰封监狱，并击败执政官 Maledictus。',
      frame: 'challenge',
      reward: 250,
      criteria: [
        all(
          visit('frosted_prison', 'cataclysm:frosted_prison'),
          kill('maledictus', 'cataclysm:maledictus'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/sunken_city',
      parent: 'rainbow:combat/parry',
      icon: 'cataclysm:tidal_claws',
      title: '沉没之城',
      description: '潜入深海寻找沉没之城，并击败利维坦。',
      frame: 'challenge',
      reward: 250,
      criteria: [
        all(
          visit('sunken_city', 'cataclysm:sunken_city'),
          kill('leviathan', 'cataclysm:the_leviathan'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/acropolis',
      parent: 'rainbow:combat/ender_dragon',
      icon: 'cataclysm:chitin_claw',
      title: '末地卫城',
      description: '进入末地卫城，击败巨钳守卫 Clawdian。',
      frame: 'goal',
      reward: 150,
      criteria: [
        all(
          visit('acropolis', 'cataclysm:acropolis'),
          kill('clawdian', 'cataclysm:clawdian'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/scylla',
      parent: 'rainbow:combat/cataclysm/acropolis',
      icon: 'cataclysm:essence_of_the_storm',
      title: '风暴塞拉',
      description: '击败卫城深处的风暴支配者 Scylla，取得风暴精华。',
      frame: 'challenge',
      reward: 300,
      criteria: [kill('scylla', 'cataclysm:scylla')],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/ancient_factory',
      parent: 'rainbow:combat/parry',
      icon: 'cataclysm:witherite_ingot',
      title: '远古工厂',
      description: '找到远古工厂，并击败凋零先驱 The Harbinger。',
      frame: 'challenge',
      reward: 300,
      criteria: [
        all(
          visit('ancient_factory', 'cataclysm:ancient_factory'),
          kill('harbinger', 'cataclysm:the_harbinger'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/apex',
      parent: 'rainbow:combat/cataclysm/scylla',
      icon: 'cataclysm:music_disc_the_cataclysmfarer',
      title: '灾变八王',
      description: '击败灾变主线八位主要 Boss：守卫者、焰魔、巨兽、遗魂、执政官、利维坦、塞拉与先驱。',
      frame: 'challenge',
      reward: 500,
      criteria: [
        all(
          kill('ender_guardian', 'cataclysm:ender_guardian'),
          kill('ignis', 'cataclysm:ignis'),
          kill('netherite_monstrosity', 'cataclysm:netherite_monstrosity'),
          kill('ancient_remnant', 'cataclysm:ancient_remnant'),
          kill('maledictus', 'cataclysm:maledictus'),
          kill('leviathan', 'cataclysm:the_leviathan'),
          kill('scylla', 'cataclysm:scylla'),
          kill('harbinger', 'cataclysm:the_harbinger'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/warped_ignis',
      parent: 'rainbow:combat/cataclysm/ignis',
      icon: 'warped_cataclysm:warped_ignis_shield_icon',
      title: '扭曲焰魔',
      description: '击败未知灾变拓展中的扭曲 Ignis。',
      frame: 'challenge',
      reward: 300,
      criteria: [kill('warped_ignis', 'warped_cataclysm:warped_ignis')],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/warped_remnant',
      parent: 'rainbow:combat/cataclysm/pyramid',
      icon: 'warped_cataclysm:remnant_scout_icon',
      title: '下界遗魂',
      description: '击败未知灾变拓展中的下界遗魂 Nether Remnant。',
      frame: 'challenge',
      reward: 300,
      criteria: [kill('nether_remnant', 'warped_cataclysm:nether_remnant')],
    }),
    combatAdvancement({
      id: 'combat/cataclysm/angelic_revenant',
      parent: 'rainbow:combat/cataclysm/burning_arena',
      icon: 'cataclysm:cursed_tombstone',
      title: '堕天使亡魂',
      description: '击败未知灾变拓展中的 Angelic Revenant。',
      frame: 'challenge',
      reward: 300,
      criteria: [
        kill('angelic_revenant', 'warped_cataclysm:angelic_revenant'),
      ],
    }),
  )

  entries.push(
    combatAdvancement({
      id: 'combat/eeeabs/altar',
      parent: 'rainbow:combat/parry',
      icon: 'eeeabsmobs:heart_of_pagan',
      title: '血肉祭坛',
      description: '找到 EEEAB 血肉祭坛，并击败死尸术士 Corpse Warlock。',
      frame: 'goal',
      reward: 160,
      criteria: [
        all(
          visit('bloody_altar', 'eeeabsmobs:bloody_altar'),
          kill('corpse_warlock', 'eeeabsmobs:corpse_warlock'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/eeeabs/coreforge',
      parent: 'rainbow:combat/eeeabs/altar',
      icon: 'eeeabsmobs:chainsword',
      title: '核心熔炉遗址',
      description: '探索核心熔炉遗址，并击败遗迹歼灭者。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          visit('coreforge_ruins', 'eeeabsmobs:coreforge_ruins'),
          kill('relic_annihilator', 'eeeabsmobs:relic_annihilator'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/eeeabs/realm_warden',
      parent: 'rainbow:combat/eeeabs/coreforge',
      icon: 'eeeabsmobs:doombolt_battleaxe',
      title: '界域戍卫',
      description: '击败遗迹军团最强守门者 Realm Warden，取得末日战斧。',
      frame: 'challenge',
      reward: 300,
      criteria: [kill('realm_warden', 'eeeabsmobs:realm_warden')],
    }),
    combatAdvancement({
      id: 'combat/alexscaves/primordial',
      parent: 'rainbow:combat/parry',
      icon: 'alexscaves:tectonic_shard',
      title: '原始洞穴之王',
      description: '找到原始洞穴的恐龙坑，并击败地震龙 Luxtructosaurus。',
      frame: 'challenge',
      reward: 260,
      criteria: [
        all(
          visit('dino_bowl', 'alexscaves:dino_bowl'),
          kill('luxtructosaurus', 'alexscaves:luxtructosaurus'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/alexscaves/forlorn',
      parent: 'rainbow:combat/parry',
      icon: 'alexscaves:immortal_embryo',
      title: '遗弃之地的守望者',
      description: '进入被遗忘的深渊，击败 Forlorn Hollows 的 Forsaken。',
      frame: 'challenge',
      reward: 260,
      criteria: [
        all(
          visit('forlorn_bridge', 'alexscaves:forlorn_bridge'),
          kill('forsaken', 'alexscaves:forsaken'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/alexscaves/abyssal',
      parent: 'rainbow:combat/parry',
      icon: 'alexscaves:sweet_tooth',
      title: '深渊甜牙',
      description: '找到深渊遗迹，并击败巨型糖虫 Gum Worm。',
      frame: 'goal',
      reward: 220,
      criteria: [
        all(
          visit('abyssal_ruins', 'alexscaves:abyssal_ruins'),
          kill('gum_worm', 'alexscaves:gum_worm'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/behemoth',
      parent: 'rainbow:combat/parry',
      icon: 'behemoths:behemoth_heart',
      title: '巨兽猎手',
      description: '探索巨兽领地并击杀任意巨兽，取得巨兽之心；Hollowborne 可用灵魂沙驯服。',
      frame: 'challenge',
      reward: 220,
      criteria: [obtain('behemoth_heart', 'behemoths:behemoth_heart')],
    }),
  )

  entries.push(
    combatAdvancement({
      id: 'combat/monster/skrythe',
      parent: 'rainbow:combat/parry',
      icon: 'monsterexpansion:skrythe_frill',
      title: '猎杀 Skrythe',
      description: '找到 Skrythe 的巢穴结构，并击败这条声波巨龙。',
      frame: 'goal',
      reward: 150,
      criteria: [
        all(
          visit('skrythe_structure', 'monsterexpansion:skrythe_structure'),
          kill('skrythe', 'monsterexpansion:skrythe'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/monster/leivekilth',
      parent: 'rainbow:combat/monster/skrythe',
      icon: 'monsterexpansion:leivekilth_tusk',
      title: '猎杀 Leivekilth',
      description: '找到冰原巨龙 Leivekilth 的巢穴，并完成断尾与破部位狩猎。',
      frame: 'goal',
      reward: 170,
      criteria: [
        all(
          visit(
            'leivekilth_structure',
            'monsterexpansion:leivekilth_structure',
          ),
          kill('leivekilth', 'monsterexpansion:leivekilth'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/monster/rhyza',
      parent: 'rainbow:combat/monster/leivekilth',
      icon: 'monsterexpansion:rhyza_claw',
      title: '猎杀 Rhyza',
      description: '深入 Rhyza 的领地，击败这只迅捷的掠食巨龙。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          visit('rhyza_structure', 'monsterexpansion:rhyza_structure'),
          kill('rhyza', 'monsterexpansion:rhyza'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/monster/rakoth',
      parent: 'rainbow:combat/monster/rhyza',
      icon: 'monsterexpansion:rakoth_horn',
      title: '猎杀 Rakoth',
      description: '找到岩甲巨龙 Rakoth 的巢穴，并击碎它的护甲。',
      frame: 'goal',
      reward: 200,
      criteria: [
        all(
          visit('rakoth_structure', 'monsterexpansion:rakoth_structure'),
          kill('rakoth', 'monsterexpansion:rakoth'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/monster/ignathos',
      parent: 'rainbow:combat/monster/rakoth',
      icon: 'monsterexpansion:ignathos_talon',
      title: '猎杀 Ignathos',
      description: '追踪最危险的控火巨龙 Ignathos，并带回它的爪与甲。',
      frame: 'challenge',
      reward: 250,
      criteria: [
        all(
          visit('ignathos_structure', 'monsterexpansion:ignathos_structure'),
          kill('ignathos', 'monsterexpansion:ignathos'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/monster/all',
      parent: 'rainbow:combat/monster/ignathos',
      icon: 'monsterexpansion:skrythe_chestplate',
      title: '五大巨龙',
      description: '完成 Monster Expansion 的五龙狩猎：Skrythe、Leivekilth、Rhyza、Rakoth 与 Ignathos。',
      frame: 'challenge',
      reward: 600,
      criteria: [
        all(
          kill('skrythe', 'monsterexpansion:skrythe'),
          kill('leivekilth', 'monsterexpansion:leivekilth'),
          kill('rhyza', 'monsterexpansion:rhyza'),
          kill('rakoth', 'monsterexpansion:rakoth'),
          kill('ignathos', 'monsterexpansion:ignathos'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/clanging/nest',
      parent: 'rainbow:combat/parry',
      icon: 'clanginghowl:extraterrestrial_steel_ingot',
      title: '天外血肉巢',
      description: '寻找大型天外巢穴，并击败血肉少女、天外收割者或血肿之一。',
      frame: 'goal',
      reward: 200,
      criteria: [
        visit('large_nest', 'clanginghowl:large_extraterrestrial_nest'),
        any(
          kill('flesh_maiden', 'clanginghowl:flesh_maiden'),
          kill('extraterrestrial_reaper', 'clanginghowl:extraterrestrial_reaper'),
          kill('hematoma', 'clanginghowl:hematoma'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/ydtwo/twisted_warden',
      parent: 'rainbow:combat/wither',
      icon: 'minecraft:sculk_catalyst',
      title: '扭曲监守者',
      description: '深入深暗之域，击败 Yazz 地牢续作中的 Twisted Warden。',
      frame: 'challenge',
      reward: 300,
      criteria: [kill('twisted_warden', 'ydtwo:twisted_warden')],
    }),
    combatAdvancement({
      id: 'combat/boss_slayer',
      parent: 'rainbow:combat/monster/all',
      icon: 'minecraft:dragon_egg',
      title: '终焉猎场',
      description: '完成整合包主要 Boss 图鉴：灾变八王、遗迹军团、五条怪猎巨龙与两大洞穴巨头。',
      frame: 'challenge',
      reward: 1000,
      criteria: [
        all(
          kill('ender_guardian', 'cataclysm:ender_guardian'),
          kill('ignis', 'cataclysm:ignis'),
          kill('netherite_monstrosity', 'cataclysm:netherite_monstrosity'),
          kill('ancient_remnant', 'cataclysm:ancient_remnant'),
          kill('maledictus', 'cataclysm:maledictus'),
          kill('leviathan', 'cataclysm:the_leviathan'),
          kill('scylla', 'cataclysm:scylla'),
          kill('harbinger', 'cataclysm:the_harbinger'),
          kill('corpse_warlock', 'eeeabsmobs:corpse_warlock'),
          kill('relic_annihilator', 'eeeabsmobs:relic_annihilator'),
          kill('realm_warden', 'eeeabsmobs:realm_warden'),
          kill('luxtructosaurus', 'alexscaves:luxtructosaurus'),
          kill('forsaken', 'alexscaves:forsaken'),
          kill('skrythe', 'monsterexpansion:skrythe'),
          kill('leivekilth', 'monsterexpansion:leivekilth'),
          kill('rhyza', 'monsterexpansion:rhyza'),
          kill('rakoth', 'monsterexpansion:rakoth'),
          kill('ignathos', 'monsterexpansion:ignathos'),
        ),
      ],
    }),
  )

  entries.push(
    itemAdvancement({
      id: 'items/gear_duel',
      parent: 'rainbow:items/root',
      icon: 'rainbow:duel',
      title: '决斗细剑',
      description: '取得 rainbow:duel：连续命中同一目标会叠加连击伤害，闪避时还能回复生命。',
      reward: 60,
      criteria: [obtain('duel', 'rainbow:duel')],
    }),
    itemAdvancement({
      id: 'items/gear_slime_rod',
      parent: 'rainbow:items/gear_duel',
      icon: 'rainbow:slime_rod',
      title: '黏液棒',
      description: '取得 rainbow:slime_rod：右键铺黏液平台、潜行右键放救生罩，左键可脱装备。',
      reward: 60,
      criteria: [obtain('slime_rod', 'rainbow:slime_rod')],
    }),
    itemAdvancement({
      id: 'items/gear_frostium',
      parent: 'rainbow:items/gear_slime_rod',
      icon: 'rainbow:frostium_pickaxe',
      title: '霜冻金属镐',
      description: '取得 rainbow:frostium_pickaxe：切换范围挖掘模式，清理冰原与深层矿脉。',
      reward: 60,
      criteria: [obtain('frostium_pickaxe', 'rainbow:frostium_pickaxe')],
    }),
    itemAdvancement({
      id: 'items/gear_luban',
      parent: 'rainbow:items/gear_frostium',
      icon: 'rainbow:luban_lock',
      title: '鲁班锁',
      description: '取得 rainbow:luban_lock：空手右键收纳上方 3×3×3 结构与方块实体。',
      reward: 80,
      criteria: [obtain('luban_lock', 'rainbow:luban_lock')],
    }),
    itemAdvancement({
      id: 'items/gear_industry',
      parent: 'rainbow:items/gear_duel',
      icon: 'rainbow:super_mechanism',
      title: '超级工业件',
      description: '取得超精密构件与自动装弹盒，把 MechanicianCombat 枪械与 Create 接入自动化。',
      reward: 100,
      criteria: [
        all(
          obtain('super_mechanism', 'rainbow:super_mechanism'),
          obtain('automatic_bullet_box', 'rainbow:automatic_bullet_box'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/gear_democracy',
      parent: 'rainbow:items/gear_industry',
      icon: 'rainbow:democracy_chestplate',
      title: '民主战甲',
      description: '集齐 Helldiver 民主套装的四个部位，体验空投与增援风格的个人护甲。',
      frame: 'goal',
      reward: 160,
      criteria: [
        all(
          obtain('helmet', 'rainbow:democracy_helmet'),
          obtain('chestplate', 'rainbow:democracy_chestplate'),
          obtain('leggings', 'rainbow:democracy_leggings'),
          obtain('boots', 'rainbow:democracy_boots'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/curio_dice',
      parent: 'rainbow:items/root',
      icon: 'rainbow:dice',
      title: '赌徒骰子',
      description: '取得 rainbow:dice：击杀生物有概率刷新主副手物品冷却。',
      reward: 50,
      criteria: [obtain('dice', 'rainbow:dice')],
    }),
    itemAdvancement({
      id: 'items/curio_chronos',
      parent: 'rainbow:items/curio_dice',
      icon: 'rainbow:chronos',
      title: '发条怀表',
      description: '取得 rainbow:chronos：记录最近 5 秒的位置、血量与饱食度，右键倒带逃生。',
      reward: 80,
      criteria: [obtain('chronos', 'rainbow:chronos')],
    }),
    itemAdvancement({
      id: 'items/curio_gravity',
      parent: 'rainbow:items/curio_chronos',
      icon: 'rainbow:gravity_core',
      title: '重力核心',
      description: '取得 rainbow:gravity_core：空中潜行快速砸地，落地造成范围伤害。',
      reward: 70,
      criteria: [obtain('gravity_core', 'rainbow:gravity_core')],
    }),
    itemAdvancement({
      id: 'items/curio_giants',
      parent: 'rainbow:items/curio_gravity',
      icon: 'rainbow:giants_ring',
      title: '巨人戒指',
      description: '取得 rainbow:giants_ring：配合 Moreattribute 体型属性，放大体型并冲刺践踏。',
      reward: 70,
      criteria: [obtain('giants_ring', 'rainbow:giants_ring')],
    }),
    itemAdvancement({
      id: 'items/curio_mini_moon',
      parent: 'rainbow:items/curio_giants',
      icon: 'rainbow:mini_moon',
      title: '迷你月球',
      description: '取得 rainbow:mini_moon：牵引或推开生物，并联动 MoonJS 触发流星雨彩蛋。',
      reward: 70,
      criteria: [obtain('mini_moon', 'rainbow:mini_moon')],
    }),
    itemAdvancement({
      id: 'items/curio_lilith',
      parent: 'rainbow:items/curio_mini_moon',
      icon: 'rainbow:lilith_hug',
      title: '莉莉丝之拥',
      description: '取得 rainbow:lilith_hug：化身为吸血鬼，并与大师球联动灵魂替死。',
      reward: 90,
      criteria: [obtain('lilith_hug', 'rainbow:lilith_hug')],
    }),
    itemAdvancement({
      id: 'items/curio_eye',
      parent: 'rainbow:items/curio_lilith',
      icon: 'rainbow:eye_of_satori',
      title: '觉之瞳',
      description: '取得 rainbow:eye_of_satori：读心标记怪物，开启或关闭增幅模式。',
      reward: 90,
      criteria: [obtain('eye_of_satori', 'rainbow:eye_of_satori')],
    }),
    itemAdvancement({
      id: 'items/curio_field_guide',
      parent: 'rainbow:items/curio_eye',
      icon: 'rainbow:the_field_guide',
      title: '大图鉴',
      description: '取得 rainbow:the_field_guide：按图鉴收集进度获得多档探索成长。',
      reward: 100,
      criteria: [obtain('the_field_guide', 'rainbow:the_field_guide')],
    }),
    itemAdvancement({
      id: 'items/curio_four_guides',
      parent: 'rainbow:items/curio_field_guide',
      icon: 'rainbow:field_guide_boss',
      title: '图鉴四篇',
      description: '集齐植物、动物、怪物与 Boss 四篇图鉴饰品，分别强化治疗、宠物、输出与闪避。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          obtain('plant', 'rainbow:field_guide_plant'),
          obtain('animal', 'rainbow:field_guide_animal'),
          obtain('monster', 'rainbow:field_guide_monster'),
          obtain('boss', 'rainbow:field_guide_boss'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/curio_frost',
      parent: 'rainbow:items/curio_dice',
      icon: 'rainbow:permafrost_crown',
      title: '寒霜套组',
      description: '集齐霜咬指环、永冻王冠、霜纹披风、霜心护符与恒温护符，掌握冻结与冰伤联动。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          obtain('ring', 'rainbow:frostbite_ring'),
          obtain('crown', 'rainbow:permafrost_crown'),
          obtain('cloak', 'rainbow:frostweave_cloak'),
          obtain('amulet', 'rainbow:frostheart_amulet'),
          obtain('ward', 'rainbow:thermal_ward'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/curio_wind',
      parent: 'rainbow:items/curio_dice',
      icon: 'rainbow:wind_eye_compass',
      title: '风之奇物',
      description: '集齐气压、静风、风蚀、风眼、迎风盾与风语披风，学会借风战斗与翻滚。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          obtain('pressure', 'rainbow:wind_pressure_charm'),
          obtain('still_air', 'rainbow:still_air_pendant'),
          obtain('erosion', 'rainbow:wind_erosion_charm'),
          obtain('eye', 'rainbow:wind_eye_compass'),
          obtain('shield', 'rainbow:headwind_shield'),
          obtain('cloak', 'rainbow:windwhisper_cloak'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/curio_roll',
      parent: 'rainbow:items/curio_dice',
      icon: 'rainbow:rift_prism',
      title: '翻滚奇物',
      description: '集齐惯性核心、借风、回击坠饰、裂隙棱镜与暗影踏痕，强化 Combat Roll。',
      frame: 'goal',
      reward: 200,
      criteria: [
        all(
          obtain('inertia', 'rainbow:inertia_core'),
          obtain('borrowed_wind', 'rainbow:borrowed_wind'),
          obtain('retort', 'rainbow:retort_pendant'),
          obtain('prism', 'rainbow:rift_prism'),
          obtain('shade', 'rainbow:shade_tread'),
        ),
      ],
    }),
  )

  entries.push(
    itemAdvancement({
      id: 'items/industry_create',
      parent: 'rainbow:items/root',
      icon: 'create:mechanical_press',
      title: '第一台压机',
      description: '制作机械动力压机与黄铜手，开启应力、传动与自动化生产。',
      reward: 70,
      criteria: [
        all(
          obtain('mechanical_press', 'create:mechanical_press'),
          obtain('brass_hand', 'create:brass_hand'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/industry_experience',
      parent: 'rainbow:items/industry_create',
      icon: 'create_enchantment_industry:experience_bucket',
      title: '液态经验',
      description: '取得附魔工业的经验桶，把等级变成可泵送、可储存的工业资源。',
      reward: 90,
      criteria: [
        obtain(
          'experience_bucket',
          'create_enchantment_industry:experience_bucket',
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/industry_printer',
      parent: 'rainbow:items/industry_experience',
      icon: 'create_enchantment_industry:printer',
      title: '附魔打印',
      description: '取得附魔打印机，利用液态经验批量复制附魔书。',
      reward: 100,
      criteria: [obtain('printer', 'create_enchantment_industry:printer')],
    }),
    itemAdvancement({
      id: 'items/industry_void',
      parent: 'rainbow:items/industry_create',
      icon: 'createutilities:void_chest',
      title: '虚空物流',
      description: '制作虚空箱与虚空马达，构建不占实体空间的物流回收系统。',
      reward: 100,
      criteria: [
        all(
          obtain('void_chest', 'createutilities:void_chest'),
          obtain('void_motor', 'createutilities:void_motor'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/industry_factory',
      parent: 'rainbow:items/industry_printer',
      icon: 'create:factory_gauge',
      title: '全自动工厂',
      description: '同时备齐压机、黄铜手、经验桶、打印机与虚空箱，进入量产阶段。',
      frame: 'goal',
      reward: 220,
      criteria: [
        all(
          obtain('mechanical_press', 'create:mechanical_press'),
          obtain('brass_hand', 'create:brass_hand'),
          obtain(
            'experience_bucket',
            'create_enchantment_industry:experience_bucket',
          ),
          obtain('printer', 'create_enchantment_industry:printer'),
          obtain('void_chest', 'createutilities:void_chest'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/life_farmers',
      parent: 'rainbow:items/root',
      icon: 'farmersdelight:cooking_pot',
      title: '农夫乐事',
      description: '制作烹饪锅，了解切菜板、刀具与多模组食材组成的料理体系。',
      reward: 60,
      criteria: [obtain('cooking_pot', 'farmersdelight:cooking_pot')],
    }),
    itemAdvancement({
      id: 'items/life_brewing',
      parent: 'rainbow:items/life_farmers',
      icon: 'brewinandchewin:beer',
      title: '饮酒作乐',
      description: '酿出第一杯酒，尝试发酵、奶酪与下酒菜的生活玩法。',
      reward: 80,
      criteria: [obtain('beer', 'brewinandchewin:beer')],
    }),
    itemAdvancement({
      id: 'items/life_fish',
      parent: 'rainbow:items/root',
      icon: 'tide:fishing_journal',
      title: '百鱼全书',
      description: '取得 Tide 百鱼全书与 Star Dew 品质浮标，同时体验图鉴收集和钓鱼小游戏。',
      reward: 90,
      criteria: [
        all(
          obtain('fishing_journal', 'tide:fishing_journal'),
          obtain('quality_bobber', 'stardew_fishing:quality_bobber'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/life_heart',
      parent: 'rainbow:items/life_fish',
      icon: 'heart_crystals:heart_crystal',
      title: '生命水晶',
      description: '找到生命水晶，用它永久增加生命上限并探索心之灯笼。',
      frame: 'goal',
      reward: 100,
      criteria: [obtain('heart_crystal', 'heart_crystals:heart_crystal')],
    }),
    itemAdvancement({
      id: 'items/life_fieldguide',
      parent: 'rainbow:items/root',
      icon: 'minecraft:spyglass',
      title: '生物百科图鉴',
      description: '制作望远镜，开始用 Field Guide 扫描方块与生物，自动解锁图鉴条目。',
      reward: 70,
      criteria: [obtain('spyglass', 'minecraft:spyglass')],
    }),
    itemAdvancement({
      id: 'items/life_backroom',
      parent: 'rainbow:items/root',
      icon: 'backroomroguelike:backroom_entry',
      title: '后室通行证',
      description: '取得后室通行证与电台呼叫器，准备进入 BackroomRoguelike 的 20 分钟搜打撤副本。',
      frame: 'goal',
      reward: 120,
      criteria: [
        all(
          obtain('entry', 'backroomroguelike:backroom_entry'),
          obtain('radio_caller', 'backroomroguelike:radio_caller'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/life_music',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'etched:blank_music_disc',
      title: '刻录音乐',
      description: '取得空白唱片，在 Etched 蚀刻台制作可播放、可分享的自定义唱片。',
      reward: 70,
      criteria: [obtain('blank_music_disc', 'etched:blank_music_disc')],
    }),
    itemAdvancement({
      id: 'items/life_waystone',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'waystones:warp_stone',
      title: '传送网络',
      description: '取得传送石，建立可跨队共享的 Waystones 回城与探索网络。',
      reward: 80,
      criteria: [obtain('warp_stone', 'waystones:warp_stone')],
    }),
    itemAdvancement({
      id: 'items/life_lootr',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'lootr:lootr_chest',
      title: '各搜各的',
      description: '认识 Lootr 的个人战利品机制：多人开同一宝箱，奖励按玩家独立生成。',
      reward: 70,
      criteria: [obtain('lootr_chest', 'lootr:lootr_chest')],
    }),
    itemAdvancement({
      id: 'items/life_rainbow_meal',
      parent: 'rainbow:items/life_farmers',
      icon: 'rainbow:tengzou_noodles',
      title: '滕州大肉面与冰茶',
      description: '尝到本包自制料理：滕州大肉面与冰茶。',
      reward: 90,
      criteria: [
        all(
          obtain('noodles', 'rainbow:tengzou_noodles'),
          obtain('ice_tea', 'rainbow:ice_tea'),
        ),
      ],
    }),
  )

  entries.push(
    itemAdvancement({
      id: 'items/spoils_mystic',
      parent: 'rainbow:items/root',
      icon: 'mysticartifacts:blood_demon_sword',
      title: '奇器玄兵',
      description: '获得任意一件 MysticArtifacts 奇物：血魔剑、直死之魔眼、雷电瓶或饕餮之锅。',
      frame: 'goal',
      reward: 140,
      criteria: [
        any(
          obtain('blood_demon_sword', 'mysticartifacts:blood_demon_sword'),
          obtain('death_eye', 'mysticartifacts:death_eye'),
          obtain('lightning_bottle', 'mysticartifacts:lightning_bottle'),
          obtain('eldritch_pan', 'mysticartifacts:eldritch_pan'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/spoils_cataclysm',
      parent: 'rainbow:items/spoils_mystic',
      icon: 'cataclysm:the_incinerator',
      title: '灾变兵器',
      description: '获得任意一件灾变 Boss 兵器：炎葬、潮汐利爪或守卫者护手。',
      frame: 'goal',
      reward: 170,
      criteria: [
        any(
          obtain('incinerator', 'cataclysm:the_incinerator'),
          obtain('tidal_claws', 'cataclysm:tidal_claws'),
          obtain('gauntlet', 'cataclysm:gauntlet_of_guard'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/spoils_dragon',
      parent: 'rainbow:items/spoils_cataclysm',
      icon: 'monsterexpansion:skrythe_chestplate',
      title: '龙猎材料',
      description: '获得任意一种怪猎巨龙素材：Skrythe 龙牙、Ignathos 龙爪或 Rakoth 龙角。',
      frame: 'goal',
      reward: 170,
      criteria: [
        any(
          obtain('skrythe_fang', 'monsterexpansion:skrythe_fang'),
          obtain('ignathos_talon', 'monsterexpansion:ignathos_talon'),
          obtain('rakoth_horn', 'monsterexpansion:rakoth_horn'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/spoils_behemoth',
      parent: 'rainbow:items/spoils_dragon',
      icon: 'behemoths:magnalyth_sword',
      title: '巨兽锻造',
      description: '获得 Magnalyth 武器或锭，把巨兽材料锻成终局装备。',
      frame: 'goal',
      reward: 180,
      criteria: [
        any(
          obtain('sword', 'behemoths:magnalyth_sword'),
          obtain('ingot', 'behemoths:magnalyth_ingot'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/spoils_warped',
      parent: 'rainbow:items/spoils_behemoth',
      icon: 'warped_cataclysm:warped_ember',
      title: '扭曲灾变',
      description: '取得扭曲余烬或归葬，接触未知灾变拓展的终局材料。',
      frame: 'goal',
      reward: 190,
      criteria: [
        any(
          obtain('warped_ember', 'warped_cataclysm:warped_ember'),
          obtain('guizang', 'warped_cataclysm:guizang'),
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/collector_apex',
      parent: 'rainbow:items/spoils_warped',
      icon: 'rainbow:the_field_guide',
      title: 'Rainbow 博物志',
      description: '完成横跨自制奇物、工业、生活、钓鱼与各大模组战利品的综合收藏。',
      frame: 'challenge',
      reward: 800,
      criteria: [
        all(
          obtain('chronos', 'rainbow:chronos'),
          obtain('super_mechanism', 'rainbow:super_mechanism'),
          obtain('printer', 'create_enchantment_industry:printer'),
          obtain('fishing_journal', 'tide:fishing_journal'),
          obtain('blood_demon_sword', 'mysticartifacts:blood_demon_sword'),
          obtain('incinerator', 'cataclysm:the_incinerator'),
          obtain('skrythe_fang', 'monsterexpansion:skrythe_fang'),
          obtain('magnalyth_sword', 'behemoths:magnalyth_sword'),
          obtain('warped_ember', 'warped_cataclysm:warped_ember'),
        ),
      ],
    }),
  )

  entries.push(
    combatAdvancement({
      id: 'combat/royal_crown',
      parent: 'rainbow:combat/parry',
      icon: 'royalvariations:spiritual_crown',
      title: '皇家加冕',
      description: '击败任意皇家变种（皇家僵尸、骷髅、苦力怕或末影人），收集灵冠碎片。',
      frame: 'goal',
      reward: 140,
      criteria: [
        any(
          kill('royal_zombie', 'royalvariations:royal_zombie'),
          kill('royal_skeleton', 'royalvariations:royal_skeleton'),
          kill('royal_creeper', 'royalvariations:royal_creeper'),
          kill('royal_enderman', 'royalvariations:royal_enderman'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/griefer',
      parent: 'rainbow:combat/parry',
      icon: 'savage_and_ravage:griefer_helmet',
      title: '爆破手',
      description: '击败掠夺者拓展的 Griefer，开始收集爆破手护甲与地雷战利品。',
      frame: 'goal',
      reward: 130,
      criteria: [kill('griefer', 'savage_and_ravage:griefer')],
    }),
    combatAdvancement({
      id: 'combat/wildscapes_abomination',
      parent: 'rainbow:combat/parry',
      icon: 'wildscapes:abomination_tongue',
      title: '女巫憎恶',
      description: '找到 Wildscapes 女巫营地，并击败憎恶 Abomination。',
      frame: 'challenge',
      reward: 220,
      criteria: [kill('abomination', 'wildscapes:abomination')],
    }),
    combatAdvancement({
      id: 'combat/netherexp_sanctum',
      parent: 'rainbow:combat/nether',
      icon: 'netherexp:sanctum_compass',
      title: '下界圣所',
      description: '使用圣所罗盘找到 Nether Expansion 圣所，并击败其中的幽灵。',
      frame: 'goal',
      reward: 180,
      criteria: [
        all(
          visit('sanctum', 'netherexp:sanctum'),
          kill('apparition', 'netherexp:apparition'),
        ),
      ],
    }),
    combatAdvancement({
      id: 'combat/endergetic_brood',
      parent: 'rainbow:combat/ender_dragon',
      icon: 'endergetic:eetle_egg',
      title: '末地虫巢',
      description: '深入末地虫巢，击败育巢 Eetle，收集末地拓展生态材料。',
      frame: 'goal',
      reward: 150,
      criteria: [kill('brood_eetle', 'endergetic:brood_eetle')],
    }),
    combatAdvancement({
      id: 'combat/alexscavesrevitalized',
      parent: 'rainbow:combat/alexscaves/primordial',
      icon: 'alexscavesrevitalized:radblade',
      title: '新生古兽',
      description: '击败 Alex 洞穴复兴扩展的 Shaftosaurus，体验新时期古生物与辐射装备。',
      frame: 'challenge',
      reward: 240,
      criteria: [
        kill('shaftosaurus', 'alexscavesrevitalized:shaftosaurus'),
      ],
    }),
    combatAdvancement({
      id: 'combat/species_trooper',
      parent: 'rainbow:combat/parry',
      icon: 'species:cracked_wraptor_egg',
      title: '生灵驯养',
      description: '击败或驯服一只果立怕 Trooper，开始 Species 的孵化、驯养与骑乘线。',
      frame: 'goal',
      reward: 140,
      criteria: [kill('trooper', 'species:trooper')],
    }),
    combatAdvancement({
      id: 'combat/alexsmobs_farseer',
      parent: 'rainbow:combat/ender_dragon',
      icon: 'alexsmobs:animal_dictionary',
      title: '远见者',
      description: '击败 Alex 的生物中的 Farseer，完成从动物图鉴到末地首领的探索。',
      frame: 'challenge',
      reward: 220,
      criteria: [kill('farseer', 'alexsmobs:farseer')],
    }),
    itemAdvancement({
      id: 'items/life_alexsmobs',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'alexsmobs:animal_dictionary',
      title: 'Alex 生物图鉴',
      description: '取得动物图鉴，认识 Alex 的生物并查看驯服、掉落与栖息地信息。',
      reward: 80,
      criteria: [
        obtain('animal_dictionary', 'alexsmobs:animal_dictionary'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_species',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'species:cracked_wraptor_egg',
      title: '孵育生灵',
      description: '取得破裂的诡恐鸟蛋，开始 Species 的孵化、喂养与古代物种收集。',
      reward: 80,
      criteria: [
        obtain('cracked_wraptor_egg', 'species:cracked_wraptor_egg'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_atmospheric',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'atmospheric:aloe_gel_bottle',
      title: '雨林凝胶',
      description: '取得芦荟凝胶瓶，探索 Atmospheric 的雨林、沙丘、食物与胭脂虫。',
      reward: 70,
      criteria: [
        obtain('aloe_gel_bottle', 'atmospheric:aloe_gel_bottle'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_environmental',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'environmental:truffle',
      title: '自然建筑师',
      description: '取得松露，体验 Environmental 的鹿、鸭子、锦鲤与自然生态探索。',
      reward: 70,
      criteria: [
        obtain('truffle', 'environmental:truffle'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_spawn',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'spawn:tuna_roll',
      title: '生机料理',
      description: '制作金枪鱼卷，了解 Spawn 的仓鼠、蜗牛、海马与渔业料理链。',
      reward: 80,
      criteria: [obtain('tuna_roll', 'spawn:tuna_roll')],
    }),
    itemAdvancement({
      id: 'items/life_wildscapes',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'wildscapes:illusionist_necklace',
      title: '荒野幻术',
      description: '取得幻术师项链，探索 Wildscapes 女巫营地、药剂与幻术装备。',
      reward: 90,
      criteria: [
        obtain('illusionist_necklace', 'wildscapes:illusionist_necklace'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_endergetic',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'endergetic:booflo_vest',
      title: '浮跃背心',
      description: '取得 Booflo 背心，体验末地拓展的浮空气球与 Poise 森林探索。',
      reward: 90,
      criteria: [obtain('booflo_vest', 'endergetic:booflo_vest')],
    }),
    itemAdvancement({
      id: 'items/life_netherexp',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'netherexp:shotgun_fist',
      title: '霰弹重拳',
      description: '取得霰弹手，体验下界拓展的圣所罗盘、霰弹枪与锻造改装。',
      reward: 90,
      criteria: [obtain('shotgun_fist', 'netherexp:shotgun_fist')],
    }),
    itemAdvancement({
      id: 'items/life_dungeons',
      parent: 'rainbow:items/life_farmers',
      icon: 'dungeonsdelight:arcane_chili',
      title: '地牢盛宴',
      description: '取得奥术辣肉酱炖豆，体验 Dungeon’s Delight 的怪物食材与地牢料理。',
      reward: 80,
      criteria: [
        obtain('arcane_chili', 'dungeonsdelight:arcane_chili'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_creaturefeature',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'creaturefeature:sleeping_powder',
      title: '怪诞标本',
      description: '取得催眠粉，认识 CreatureFeature 的 Sinister、毒气与怪诞装备。',
      reward: 80,
      criteria: [
        obtain('sleeping_powder', 'creaturefeature:sleeping_powder'),
      ],
    }),
    itemAdvancement({
      id: 'items/life_quark',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'quark:ancient_tome',
      title: '矩阵与古卷',
      description: '取得远古卷轴，体验 Quark 的矩阵附魔、箱子搜索、矮人哨与工具变种。',
      reward: 90,
      criteria: [obtain('ancient_tome', 'quark:ancient_tome')],
    }),
    itemAdvancement({
      id: 'items/gear_oreganized',
      parent: 'rainbow:items/gear_industry',
      icon: 'oreganized:electrum_ingot',
      title: '琥珀金工坊',
      description: '取得琥珀金锭，体验 Oreganized 的铅银矿脉、熔炼与 SetJS 琥珀金套装。',
      reward: 90,
      criteria: [obtain('electrum_ingot', 'oreganized:electrum_ingot')],
    }),
    itemAdvancement({
      id: 'items/gear_caverns',
      parent: 'rainbow:items/gear_industry',
      icon: 'caverns_and_chasms:necromium_chestplate',
      title: '冥铜工坊',
      description: '取得冥铜胸甲，探索洞穴拓展的铜傀儡、银矿、宝石与锻造线。',
      reward: 90,
      criteria: [
        obtain('necromium_chestplate', 'caverns_and_chasms:necromium_chestplate'),
      ],
    }),
    itemAdvancement({
      id: 'items/gear_irons_artifice',
      parent: 'rainbow:items/gear_industry',
      icon: 'irons_artifice:flintlock',
      title: '燧发枪',
      description: '取得燧发枪，体验 Iron’s Artifice 的弹药、配件与枪械改装系统。',
      reward: 100,
      criteria: [obtain('flintlock', 'irons_artifice:flintlock')],
    }),
    itemAdvancement({
      id: 'items/gear_savage',
      parent: 'rainbow:items/gear_industry',
      icon: 'savage_and_ravage:griefer_helmet',
      title: '爆破手护甲',
      description: '取得爆破手头盔，收集 Savage & Ravage 的爆炸防护与地雷装备。',
      reward: 90,
      criteria: [
        obtain('griefer_helmet', 'savage_and_ravage:griefer_helmet'),
      ],
    }),
    itemAdvancement({
      id: 'items/curio_royal',
      parent: 'rainbow:items/curio_dice',
      icon: 'royalvariations:royal_knight_helmet',
      title: '皇家骑士',
      description: '取得皇家骑士头盔，体验灵冠加冕与 SetJS 皇家骑士套装。',
      frame: 'goal',
      reward: 130,
      criteria: [
        obtain('royal_knight_helmet', 'royalvariations:royal_knight_helmet'),
      ],
    }),
    itemAdvancement({
      id: 'items/industry_dragons',
      parent: 'rainbow:items/industry_create',
      icon: 'create_dragons_plus:white_dye_bucket',
      title: '批量染色',
      description: '取得白色染料桶，体验 Create: Dragons Plus 的批量染色与龙息处理产线。',
      reward: 90,
      criteria: [
        obtain('white_dye_bucket', 'create_dragons_plus:white_dye_bucket'),
      ],
    }),
    itemAdvancement({
      id: 'items/system_time',
      parent: 'rainbow:items/life_fieldguide',
      icon: 'minecraft:clock',
      title: '时之沙漏',
      description: '取得时钟，体验 TimeController 的时缓、时停与个人时间隔离。',
      reward: 80,
      criteria: [obtain('clock', 'minecraft:clock')],
    }),
    itemAdvancement({
      id: 'items/system_team',
      parent: 'rainbow:items/system_time',
      icon: 'minecraft:white_banner',
      title: '彩色阵营',
      description: '取得白色旗帜，体验 MineTeam 的建队、PvP 标记、盟友与宠物归属。',
      reward: 80,
      criteria: [obtain('white_banner', 'minecraft:white_banner')],
    }),
    itemAdvancement({
      id: 'items/system_village',
      parent: 'rainbow:items/system_team',
      icon: 'minecraft:emerald',
      title: '村庄声望',
      description: '取得绿宝石，体验 BetterVillageSystem 的村庄声望、折扣与声望事件。',
      reward: 80,
      criteria: [obtain('emerald', 'minecraft:emerald')],
    }),
    itemAdvancement({
      id: 'items/system_dye',
      parent: 'rainbow:items/system_team',
      icon: 'minecraft:yellow_dye',
      title: '世界的油漆桶',
      description: '取得黄色染料，体验 Dyeing 的实体轮廓、技能预警与染色特效。',
      reward: 80,
      criteria: [obtain('yellow_dye', 'minecraft:yellow_dye')],
    }),
    itemAdvancement({
      id: 'items/system_helldivers',
      parent: 'rainbow:items/system_team',
      icon: 'helldivers:magic_book',
      title: '战略配备',
      description: '取得魔法书，录入法术并练习 Helldivers 的 WASD 战备序列。',
      reward: 100,
      criteria: [obtain('magic_book', 'helldivers:magic_book')],
    }),
    itemAdvancement({
      id: 'items/system_dominion',
      parent: 'rainbow:items/system_team',
      icon: 'scepterofdominion:scepter_of_dominion',
      title: '统御之杖',
      description: '取得统御权杖，体验 Scepter of Dominion 对已驯服生物的编队与指挥。',
      reward: 100,
      criteria: [
        obtain(
          'scepter_of_dominion',
          'scepterofdominion:scepter_of_dominion',
        ),
      ],
    }),
    itemAdvancement({
      id: 'items/system_mechanician',
      parent: 'rainbow:items/system_helldivers',
      icon: 'tkgun:combat_backpack',
      title: '机械师战备',
      description: '取得战斗背包，体验 MechanicianCombat 的枪械、护甲与技能连段。',
      reward: 120,
      criteria: [obtain('combat_backpack', 'tkgun:combat_backpack')],
    }),
  )

  return entries
}

function generate() {
  const entries = buildAdvancements()
  fs.rmSync(TARGET_DIR, { recursive: true, force: true })
  for (const entry of entries) {
    const outputPath = path.join(TARGET_DIR, entry.relativePath)
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    fs.writeFileSync(outputPath, `${JSON.stringify(entry.json, null, 2)}\n`, 'utf8')
  }

  const suppressed = loadExternalAdvancements()
  for (const entry of suppressed) {
    const outputPath = path.join(
      DATA_DIR,
      entry.namespace,
      'advancements',
      `${entry.path}.json`,
    )
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    fs.writeFileSync(
      outputPath,
      `${JSON.stringify(buildSuppressedAdvancement(entry), null, 2)}\n`,
      'utf8',
    )
  }

  return entries
}

if (require.main === module) {
  const entries = generate()
  const suppressed = loadExternalAdvancements()
  process.stdout.write(
    `generated ${entries.length} Rainbow advancements and suppressed ${suppressed.length} external advancements\n`,
  )
}

module.exports = {
  DATA_DIR,
  TARGET_DIR,
  buildAdvancements,
  buildSuppressedAdvancement,
  generate,
  loadExternalAdvancements,
}
