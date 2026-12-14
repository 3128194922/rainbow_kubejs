// 校验所有 startup 自定义饰品只使用 charm/back/head 三类 Curios 栏位。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const startupDir = path.join(root, 'startup_scripts')
const allowed = new Set(['charm', 'back', 'head'])
const slotTagPattern = /\.tag\(\s*(['"])curios:([a-z_]+)\1\s*\)/g

function listScripts(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listScripts(target))
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(target)
  }
  return files
}

function stripComments(source) {
  let output = ''
  let quote = null
  let escaped = false
  let blockComment = false
  let lineComment = false

  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    const next = source[i + 1]

    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        i++
      } else if (char === '\n') {
        output += '\n'
      }
      continue
    }
    if (lineComment) {
      if (char === '\n') {
        lineComment = false
        output += '\n'
      }
      continue
    }
    if (quote != null) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = null
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      i++
      continue
    }
    if (char === '/' && next === '/') {
      lineComment = true
      i++
      continue
    }
    if (char === "'" || char === '"' || char === '`') quote = char
    output += char
  }
  return output
}

test('startup 自定义饰品不得使用 charm/back/head 之外的栏位', () => {
  const violations = []
  for (const file of listScripts(startupDir)) {
    const source = stripComments(fs.readFileSync(file, 'utf8'))
    let match
    while ((match = slotTagPattern.exec(source)) != null) {
      const slot = match[2]
      if (allowed.has(slot)) continue
      const line = source.slice(0, match.index).split('\n').length
      violations.push(path.relative(root, file) + ':' + line + ' -> curios:' + slot)
    }
  }
  assert.deepEqual(violations, [])
})
