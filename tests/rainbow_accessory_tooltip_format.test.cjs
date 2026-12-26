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
    text.add(3, context.Text.aqua('当前连击：3 / 5'))
    text.add(4, context.Text.darkGray('搏一搏，单车变宝马！'))
  })

  const normal = makeTarget()
  harness.handlers['rainbow:dice']({}, false, normal)
  const normalText = normal.lines.map(line => line.getString()).join('\n')
  assert.match(normalText, /\[触发\]/)
  assert.match(normalText, /当前连击：3 \/ 5/)
  assert.doesNotMatch(normalText, /搏一搏/)

  harness.rawEvent.shift = true
  const expanded = makeTarget()
  harness.handlers['rainbow:dice']({}, false, expanded)
  const expandedText = expanded.lines.map(line => line.getString()).join('\n')
  assert.match(expandedText, /【限制】/)
  assert.match(expandedText, /【当前状态】/)
  assert.match(expandedText, /【说明】/)
  assert.doesNotMatch(expandedText, /按\[SHIFT\]查看详细/)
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
  const output = target.lines.map(line => line.getString()).join('\n')
  assert.match(output, /\[主动\] 传送到重生点/)
  assert.match(output, /冷却 60 秒/)
  assert.match(output, /当前状态：已就绪/)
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
  const output = target.lines.map(line => line.getString()).join('\n')
  assert.match(output, /当前基因：AB/)
  assert.doesNotMatch(output, /\[ALT\]/)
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
  assert.match(mergedText, /已储存弹药：128 \/ 256/)
  assert.equal((mergedText.match(/\[被动\]/g) || []).length, 1)
})
