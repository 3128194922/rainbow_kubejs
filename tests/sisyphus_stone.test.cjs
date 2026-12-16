// 执行真实攻击饰品处理器，验证西西弗石的恢复量与 10 秒冷却。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function loadHarness() {
  const cooldowns = new Map();
  const context = vm.createContext({
    console,
    global: {},
    SecoundToTick: seconds => Math.round(seconds * 20),
  });

  const tables = fs.readFileSync(path.join(root, 'startup_scripts', 'ForgeEvents', 'tables.js'), 'utf8');
  const handler = fs.readFileSync(path.join(root, 'startup_scripts', 'ForgeEvents', 'handleAttackCurios.js'), 'utf8');
  vm.runInContext(tables, context, { filename: 'startup_scripts/ForgeEvents/tables.js' });
  vm.runInContext(handler, context, { filename: 'startup_scripts/ForgeEvents/handleAttackCurios.js' });

  return { context, cooldowns };
}

function makePlayer(cooldowns) {
  const player = {
    healed: [],
    isPlayer: () => true,
    heal: amount => player.healed.push(amount),
    cooldowns: {
      isOnCooldown: id => cooldowns.has(id),
      addCooldown: (id, ticks) => cooldowns.set(id, ticks),
    },
  };
  return player;
}

function attack(context, player, equipped) {
  const curioIndex = {};
  if (equipped) curioIndex['rainbow:sisyphus_stone'] = {};
  context.handleAttackCurios({}, player, {}, { attackerCurioIndex: curioIndex });
}

test('西西弗石攻击时恢复 10 点生命并写入 200 tick 冷却', () => {
  const { context, cooldowns } = loadHarness();
  const player = makePlayer(cooldowns);

  attack(context, player, true);

  assert.deepEqual(player.healed, [10]);
  assert.equal(cooldowns.get('rainbow:sisyphus_stone'), 200);
});

test('西西弗石冷却期间攻击不会再次恢复生命', () => {
  const { context, cooldowns } = loadHarness();
  const player = makePlayer(cooldowns);

  attack(context, player, true);
  attack(context, player, true);

  assert.deepEqual(player.healed, [10]);
});

test('未佩戴西西弗石时攻击不会恢复生命', () => {
  const { context, cooldowns } = loadHarness();
  const player = makePlayer(cooldowns);

  attack(context, player, false);

  assert.deepEqual(player.healed, []);
  assert.equal(cooldowns.size, 0);
});

test('西西弗石注册了中文名称且语言文件有兜底译文', () => {
  const registry = fs.readFileSync(
    path.join(root, 'startup_scripts', 'Registry', 'Registry_curios.js'),
    'utf8'
  );
  const registration = registry.slice(registry.indexOf("event.create('rainbow:sisyphus_stone')"));
  const block = registration.slice(0, registration.indexOf('\n})'));

  const captured = {};
  const builder = {
    displayName(name) { captured.displayName = name; return builder; },
    texture() { return builder; },
    rarity() { return builder; },
    maxStackSize() { return builder; },
    tag(tag) { captured.tag = tag; return builder; },
    attachCuriosCapability(capability) { captured.capability = capability; return builder; },
  };
  const capability = {
    canUnequip() { return capability; },
    canEquip(fn) { captured.canEquip = fn; return capability; },
  };
  vm.runInNewContext(
    'StartupEvents.registry("item", event => {\n' +
      "  event.create('rainbow:sisyphus_stone')\n" +
      block.slice(block.indexOf('.displayName')) +
      '\n});',
    {
      StartupEvents: { registry(_type, callback) { callback({ create: () => builder }); } },
      CuriosJSCapabilityBuilder: { create: () => capability },
      canUnequipNotOnCooldown: () => true,
      hasCurios: () => false,
    }
  );
  assert.equal(captured.displayName, '西西弗石');

  // 游戏内用 Gson 宽松解析，允许 // 注释；测试里先剥掉整行注释再按标准 JSON 校验。
  const langText = fs.readFileSync(path.join(root, 'assets', 'rainbow', 'lang', 'zh_cn.json'), 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const lang = JSON.parse(langText);
  assert.equal(lang['item.rainbow.sisyphus_stone'], '西西弗石');
});

test('西西弗石在 tooltips.js 中声明治疗、冷却与卸下限制提示', () => {
  const source = fs.readFileSync(path.join(root, 'client_scripts', 'tooltips.js'), 'utf8');
  const start = source.indexOf("event.addAdvanced('rainbow:sisyphus_stone'");
  assert.notEqual(start, -1, '缺少 rainbow:sisyphus_stone tooltip 声明');
  const endMarker = '\n    })';
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, '无法截取西西弗石 tooltip 回调');
  const block = source.slice(start, end + endMarker.length);

  let registeredId = null;
  let handler = null;
  const text = {
    aqua(value) { return value; },
  };
  vm.runInNewContext(block, {
    event: {
      addAdvanced(id, callback) {
        registeredId = id;
        handler = callback;
      },
    },
    Text: text,
  });
  assert.equal(registeredId, 'rainbow:sisyphus_stone');

  const lines = [];
  handler({}, false, {
    add(index, line) { lines[index] = line; },
  });
  const tooltip = lines.join('\n');
  assert.match(tooltip, /charm 栏位/);
  assert.match(tooltip, /攻击实体时恢复 10 点生命值/);
  assert.match(tooltip, /触发后冷却 10 秒/);
  assert.match(tooltip, /冷却期间无法卸下/);
});
