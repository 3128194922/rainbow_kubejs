const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const helperPath = path.join(root, 'server_scripts/curios_feedback/main.js');

const curioMessageFiles = [
  'server_scripts/big_stomach/ItemEvents.js',
  'server_scripts/big_stomach/PlayerTick.js',
  'server_scripts/curios_skill_system/Helldivers.js',
  'server_scripts/curios_skill_system/Skillwheel.js',
  'server_scripts/fishing_curios/main.js',
  'server_scripts/rainbow/ancientaegis/main.js',
  'server_scripts/SymbiosisBadge_Server.js',
];

const diagnosticTellPatterns = [
  /技能执行出错/,
  /鸦羽骨哨无法建立个人维度/,
  /鸦羽骨哨无法创建实体传送器/,
  /鸦羽骨哨传送失败/,
  /鸦羽骨哨无法获取个人维度/,
  /心理卷轴召唤失败/,
];

function loadHelper() {
  const logs = [];
  const context = {
    global: {},
    console: { log: value => logs.push(String(value)) },
  };
  vm.runInNewContext(fs.readFileSync(helperPath, 'utf8'), context, { filename: helperPath });
  return { feedback: context.global, logs };
}

test('curioStatus 通过 statusMessage 属性写动作栏提示', () => {
  const { feedback } = loadHelper();
  const player = {};
  const message = { text: 'test' };

  assert.equal(feedback.curioStatus(player, message), true);
  assert.equal(player.statusMessage, message);
  assert.equal(feedback.curioStatus(null, message), false);
  assert.equal(feedback.curioStatus(player, null), false);
});

test('curioStatus 写入失败时只记录日志，不向调用方抛出', () => {
  const { feedback, logs } = loadHelper();
  const player = {};
  Object.defineProperty(player, 'statusMessage', {
    set() {
      throw new Error('mock failure');
    },
  });

  assert.equal(feedback.curioStatus(player, { text: 'test' }), false);
  assert.match(logs.join('\n'), /状态栏提示失败: Error: mock failure/);
});

test('自制 Curios 的短状态统一走 curioStatus，聊天栏只保留诊断异常', () => {
  const offenders = [];

  for (const relativePath of curioMessageFiles) {
    const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
    const lines = source.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index].trim();
      if (!line.startsWith('//') && /\.tell\s*\(/.test(line)) {
        if (!diagnosticTellPatterns.some(pattern => pattern.test(line))) {
          offenders.push(`${relativePath}:${index + 1} ${line}`);
        }
      }
      if (relativePath !== 'server_scripts/curios_feedback/main.js' && /\.statusMessage\s*=/.test(line)) {
        offenders.push(`${relativePath}:${index + 1} 直接写入 statusMessage`);
      }
    }
  }

  assert.deepEqual(offenders, [], '状态边界必须调用 global.curioStatus，不能直接刷聊天栏或绕开统一入口');
});

test('状态型反馈文件都实际接入 curioStatus', () => {
  for (const relativePath of curioMessageFiles.filter(file => !file.endsWith('/Helldivers.js'))) {
    const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
    assert.match(source, /global\.curioStatus\s*\(/, `${relativePath} 应使用统一状态栏入口`);
  }
});
