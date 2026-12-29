const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const helperPath = path.join(__dirname, '..', 'client_scripts', 'rainbow_accessory_tooltips', 'main.js')

function makeComponent(value, color) {
  return {
    value,
    color,
    getString() {
      return this.value
    },
    getStyle() {
      const styleColor = color
      return {
        getColor() {
          if (styleColor == null) return null
          return {
            getValue() {
              return styleColor
            }
          }
        }
      }
    },
    append(other) {
      this.value += other.getString()
      return this
    },
    white() {
      this.color = 0xffffff
      return this
    }
  }
}

function loadHelper() {
  const context = {
    console,
    Text: {
      of: value => makeComponent(value),
      gold: value => makeComponent(value, 0xffaa00),
      gray: value => makeComponent(value, 0xaaaaaa),
      aqua: value => makeComponent(value, 0x55ffff),
      red: value => makeComponent(value, 0xff5555),
      lightPurple: value => makeComponent(value, 0xff55ff),
      darkGray: value => makeComponent(value, 0x555555)
    }
  }
  context.global = context
  vm.createContext(context)
  vm.runInContext(fs.readFileSync(helperPath, 'utf8'), context, { filename: helperPath })
  return context
}

function makeTarget() {
  const lines = [makeComponent('测试物品')]
  return {
    lines,
    add(first, second) {
      if (arguments.length === 1) {
        lines.push(first)
        return
      }
      lines.splice(first, 0, second)
    }
  }
}

function makeLegacyEvent() {
  const handlers = {}
  const rawEvent = {
    shift: false,
    addAdvanced(filter, callback) {
      handlers[filter] = callback
    }
  }
  return {
    handlers,
    rawEvent,
    wrapper: null
  }
}

test('旧提示会转换成默认卡片和 SHIFT 完整卡片', () => {
  const context = loadHelper()
  const harness = makeLegacyEvent()
  harness.wrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent(harness.rawEvent)
  harness.wrapper.addAdvanced('rainbow:dice', (item, advanced, text) => {
    text.add(1, context.Text.gray('按[SHIFT]查看详细'))
    if (!harness.wrapper.shift) return
    text.remove(1)
    text.add(1, context.Text.aqua('击杀生物时，有概率缩短其他物品的剩余冷却 0%~25%'))
    text.add(2, context.Text.aqua('触发后冷却 5 秒'))
    text.add(3, context.Text.aqua('暴击时，缩短比例翻倍'))
    text.add(4, context.Text.aqua('当前连击：3 / 5'))
    text.add(5, context.Text.darkGray('搏一搏，单车变宝马！'))
  })

  const normal = makeTarget()
  harness.handlers['rainbow:dice']({}, false, normal)
  const normalLines = normal.lines.slice(1).map(line => line.getString())
  assert.deepEqual(normalLines, ['[触发] 击杀生物时，有概率缩短其他物品的剩余冷却 0%~25%', '', '[当前状态] 当前连击：3 / 5', '按[SHIFT]查看详细'])

  harness.rawEvent.shift = true
  const expanded = makeTarget()
  harness.handlers['rainbow:dice']({}, false, expanded)
  const expandedLines = expanded.lines.slice(1)
  const expandedText = expandedLines.map(line => line.getString()).join('\n')
  assert.match(expandedText, /^\[触发\] /)
  assert.match(expandedText, /\[冷却\] 5 秒/)
  assert.match(expandedText, /\[当前状态\] 当前连击：3 \/ 5/)
  assert.match(expandedText, /搏一搏，单车变宝马！/)
  assert.doesNotMatch(expandedText, /【/)
  assert.doesNotMatch(expandedText, /按\[SHIFT\]查看详细/)
  assert.equal(expandedLines.find(line => line.getString().startsWith('[触发] ')).color, 0xffaa00)
  assert.equal(
    expandedLines.find(line => line.getString() === '[冷却] 5 秒').color,
    0xaaaaaa
  )
  assert.equal(
    expandedLines.find(line => line.getString() === '[当前状态] 当前连击：3 / 5').color,
    0x55ffff
  )
  assert.equal(expandedLines.find(line => line.getString() === '搏一搏，单车变宝马！').color, 0x555555)
})

test('主动饰品使用中文栏位名并保留动态当前状态', () => {
  const context = loadHelper()
  const harness = makeLegacyEvent()
  harness.wrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent(harness.rawEvent)
  harness.wrapper.addAdvanced('rainbow:homeward_compass', (item, advanced, text) => {
    text.add(1, context.Text.gray('按[SHIFT]查看详细'))
    if (!harness.wrapper.shift) return
    text.remove(1)
    text.add(1, context.Text.lightPurple('主动技能：传送到重生点'))
    text.add(2, context.Text.gray('冷却 60 秒'))
    text.add(3, context.Text.aqua('当前状态：已就绪'))
  })

  const target = makeTarget()
  harness.handlers['rainbow:homeward_compass']({}, false, target)
  const output = target.lines.slice(1).map(line => line.getString()).join('\n')
  assert.equal(
    output,
    '[主动] 传送到重生点\n[冷却] 60 秒\n\n[当前状态] 已就绪'
  )
})

test('三行介绍完整显示，超过三行才折叠', () => {
  const context = loadHelper()
  const harness = makeLegacyEvent()
  harness.wrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent(harness.rawEvent)
  harness.wrapper.addAdvanced('rainbow:sisyphus_stone', (item, advanced, text) => {
    text.add(1, context.Text.aqua('攻击实体时恢复 10 点生命值'))
    text.add(2, context.Text.gray('触发后冷却 10 秒'))
    text.add(3, context.Text.gray('冷却期间无法卸下'))
  })

  const target = makeTarget()
  harness.handlers['rainbow:sisyphus_stone']({}, false, target)
  const output = target.lines.slice(1).map(line => line.getString()).join('\n')
  assert.match(output, /^\[触发\] /)
  assert.match(output, /攻击实体时恢复 10 点生命值/)
  assert.match(output, /\[冷却\] 10 秒/)
  assert.match(output, /• 冷却期间无法卸下/)
  assert.doesNotMatch(output, /按\[SHIFT\]查看详细/)
})

test('旧 ALT 详情会并入统一详情且不再显示旧按键提示', () => {
  const context = loadHelper()
  const harness = makeLegacyEvent()
  harness.wrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent(harness.rawEvent)
  harness.wrapper.addAdvanced('rainbow:amber_bee', (item, advanced, text) => {
    text.add(1, context.Text.gray('按 [ALT] 查看详细'))
    if (!harness.wrapper.alt) return
    text.remove(1)
    text.add(1, context.Text.gray('当前基因：AB'))
    text.add(2, context.Text.aqua('显性 A，隐性 B'))
  })

  const target = makeTarget()
  harness.handlers['rainbow:amber_bee']({}, false, target)
  const output = target.lines.slice(1).map(line => line.getString()).join('\n')
  assert.match(output, /^\[被动\]\n/)
  assert.match(output, /\[当前状态\] 当前基因：AB/)
  assert.doesNotMatch(output, /\[ALT\]/)
  assert.doesNotMatch(output, /按\[SHIFT\]查看详细/)
})

test('非饰品提示保持原样并支持同一饰品的多段旧提示合并', () => {
  const context = loadHelper()
  const harness = makeLegacyEvent()
  harness.wrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent(harness.rawEvent)

  harness.wrapper.addAdvanced('minecraft:diamond_sword', (item, advanced, text) => {
    text.add(context.Text.gold('原版自定义提示'))
  })
  const plain = makeTarget()
  harness.handlers['minecraft:diamond_sword']({}, false, plain)
  assert.match(plain.lines.map(line => line.getString()).join('\n'), /原版自定义提示/)

  harness.wrapper.addAdvanced('rainbow:automatic_bullet_box', (item, advanced, text) => {
    text.add(context.Text.aqua('每 2 秒检查一次并自动装弹'))
  })
  const secondWrapper = context.RainbowAccessoryTooltip.wrapLegacyEvent({
    shift: false,
    addAdvanced() {}
  })
  secondWrapper.addAdvanced('rainbow:automatic_bullet_box', (item, advanced, text) => {
    text.add(context.Text.aqua('已储存弹药：128 / 256'))
  })

  const merged = makeTarget()
  harness.handlers['rainbow:automatic_bullet_box']({}, false, merged)
  const mergedText = merged.lines.map(line => line.getString()).join('\n')
  assert.match(mergedText, /自动装弹/)
  assert.match(mergedText, /\[当前状态\] 已储存弹药：128 \/ 256/)
  assert.equal((mergedText.match(/\[被动\]/g) || []).length, 1)
  assert.doesNotMatch(mergedText, /按\[SHIFT\]查看详细/)
})

// 执行正式四个入口；保留真实表循环和同一 ID 的多次回调，避免只测模拟句子。
function loadPack() {
  const context = loadHelper()
  const handlers = {}
  const errors = []
  context.console = { log: (...args) => errors.push(args.join(' ')) }
  context.Client = { player: null }
  context.BulletContainerContents = null
  for (const name of ['green', 'white', 'yellow', 'darkRed']) context.Text[name] = context.Text.of
  const event = { shift: false, addAdvanced(id, cb) { handlers[id] = cb }, add() {} }
  context.ItemEvents = { tooltip: fn => fn(event) }
  for (const file of ['tooltips', 'curios_gapfill/tooltips', 'adventure_curios/main', 'cac_curios/tooltips']) {
    const source = path.join(__dirname, '../client_scripts', file + '.js')
    vm.runInContext(fs.readFileSync(source, 'utf8'), context, { filename: source })
  }
  function render(id, shift = false, nbt = null) {
    event.shift = shift
    const target = makeTarget()
    handlers[id]({ id, nbt, getNbt: () => nbt }, false, target)
    return target.lines.slice(1).map(x => x.getString())
  }
  return { render, errors }
}

test('正式饰品清单均有首句，展开后保留首句、代价和状态，不泄露实现用语', () => {
  const { render, errors } = loadPack()
  const ids = new Set(fs.readFileSync(helperPath, 'utf8').match(/rainbow:\w+/g))
  for (const id of ['rainbow:amber_bee', 'rainbow:purified_cloth', 'rainbow:soul_diamond_ctroller_detention']) ids.delete(id)
  assert.ok(ids.size >= 192)
  assert.ok(ids.has('rainbow:ice_tea'), '通过服务端标签加入护符栏的物品也需有提示')
  for (const id of ids) {
    const normal = render(id)
    const full = render(id, true)
    assert.match(normal[0] || '', /^\[(主动|被动|触发)\] \S/, id)
    assert.equal(full[0], normal[0], id)
    assert.doesNotMatch(full.join('\n'), /§|按\[|charm|tick|NBT|兜底|低频执行|上下文|佩戴于|(?:undefined|NaN)/i, id)
    assert.equal(full.filter(x => /^\[(主动|被动|触发)\]/.test(x)).length, 1, id)
    for (const line of full.filter(x => /^\[(代价|当前状态)\]/.test(x))) assert.ok(normal.includes(line), id + ' ' + line)
    if (normal.includes('按[SHIFT]查看详细')) assert.ok(full.some(x => !normal.includes(x)), id)
  }
  assert.deepEqual(errors, [])
})

test('首屏保留多项负面效果、实际 NBT 数值和冷却，状态不决定类型', () => {
  const { render } = loadPack()
  assert.deepEqual(render('rainbow:heavy_bullet'), [
    '[被动] 子弹伤害提高 15%', '[代价] 射速降低 10%', '[代价] 子弹速度降低 5%', '按[SHIFT]查看详细'
  ])
  assert.deepEqual(render('rainbow:borrowed_wind').slice(0, 2), [
    '[主动] 立即恢复 1 次翻滚充能', '[代价] 消耗 3 格饥饿值'
  ])
  assert.ok(render('rainbow:borrowed_wind', true).includes('[冷却] 30 秒'))
  for (const shift of [false, true]) {
    const skull = render('rainbow:ancient_skull', shift, { getFloat: () => 17.5 })
    assert.ok(skull.includes('[当前状态] 当前债务：17.5'))
    assert.ok(skull.some(x => x.startsWith('[代价]') && x.includes('无法卸下')))
  }
  assert.match(render('rainbow:forehead_guard')[0], /^\[被动\]/)
  assert.match(render('rainbow:wine_gourd')[0], /^\[触发\]/)
  assert.ok(render('rainbow:chronos').includes('[冷却] 时停 120 秒，回溯 20 秒'))
  assert.ok(render('rainbow:automatic_bullet_box').includes('[当前状态] 已储存弹药：0 / 256'))
  assert.ok(render('rainbow:dice', true).at(-1).includes('搏一搏'))
})

// 栏位可以在服务端后置授予，单看 Registry_curios.js 会漏掉冰红茶等物品。
test('服务端直写 Curios 标签和注册脚本直挂栏位的饰品都进入渲染器', () => {
  const context = loadHelper()
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  const ids = new Set()
  for (const match of read('server_scripts/Tag.js').matchAll(/event\.add\(['"]curios:\w+['"],\s*\[([^\]]*)\]/g)) {
    for (const id of match[1].match(/rainbow:\w+/g) || []) ids.add(id)
  }
  assert.ok(ids.has('rainbow:ice_tea'))
  for (const file of ['Registry_item', 'Registry_curios']) {
    for (const block of read('startup_scripts/Registry/' + file + '.js').split('event.create(')) {
      const item = block.match(/^['"](rainbow:\w+)['"]/)
      if (!item || !/\.tag\(['"]curios:/.test(block)) continue
      ids.add(item[1])
      assert.doesNotMatch(block, /\.tooltip\(/, item[1] + ' 有重复的注册阶段提示')
    }
  }
  for (const id of ids) assert.ok(context.RainbowAccessoryTooltip.resolveSlot(id), id)
})
