const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function loadScript(file, context) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInNewContext(source, context, { filename: file });
}

test('悬赏脚本和 GUIJS 演示无模组绑定时也不会注册事件或执行逻辑', () => {
  const global = {};
  const context = { global, RainbowHuntingQuestGuildCore: null };
  for (const file of [
    'startup_scripts/bounty_system/config.js',
    'server_scripts/bounty_system/logic.js',
    'server_scripts/bounty_system/gateways.js',
    'server_scripts/bounty_system/main.js',
    'server_scripts/guijs_examples.js',
    'server_scripts/guijs_full_demo.js'
  ]) {
    loadScript(file, context);
  }
  assert.deepEqual(Object.keys(global), []);
  assert.deepEqual(Object.keys(context), ['global', 'RainbowHuntingQuestGuildCore']);
});

test('只有服务端主手右键傻子村民时才打开 Hunting Quest 原生任务板', () => {
  const calls = [];
  const player = {};
  let interact;
  loadScript('server_scripts/bounty_system/main.js', {
    ItemEvents: {
      entityInteracted(callback) { interact = callback; }
    },
    ForgeRegistries: {
      VILLAGER_PROFESSIONS: { getKey: profession => profession }
    },
    RainbowHuntingQuestGuildCore: {
      openQuestBoard(targetPlayer) { calls.push(targetPlayer); }
    }
  });

  function click({ client = false, hand = 'MAIN_HAND', type = 'minecraft:villager', profession = 'minecraft:nitwit' } = {}) {
    interact({
      getLevel: () => ({ isClientSide: () => client }),
      getHand: () => hand,
      getTarget: () => ({
        type,
        getVillagerData: () => ({ getProfession: () => profession })
      }),
      getPlayer: () => player,
      cancel: () => calls.push('cancel')
    });
  }

  click({ client: true });
  click({ hand: 'OFF_HAND' });
  click({ type: 'minecraft:wandering_trader' });
  click({ profession: 'minecraft:farmer' });
  assert.deepEqual(calls, []);

  click();
  assert.deepEqual(calls, [player, 'cancel']);
});

test('保留 GUIJS 演示方块及旧槽位，启动时无需 GUIJS，也不会注册刷新或烧制回调', () => {
  const inventories = {};
  const context = {
    Ingredient: { of: id => id },
    StartupEvents: {
      registry(type, callback) {
        assert.equal(type, 'block');
        callback({
          create(id, builderType) {
            assert.equal(builderType, 'basic');
            return {
              hardness() { return this; },
              blockEntity(configure) {
                configure({
                  inventory(rows, columns, filter) {
                    inventories[id] = { rows, columns, filter };
                  }
                });
                return this;
              }
            };
          }
        });
      }
    }
  };
  loadScript('startup_scripts/guijs_custom_guis.js', context);
  loadScript('startup_scripts/guijs_full_demo.js', context);
  assert.deepEqual(inventories, {
    tiny_chest: { rows: 1, columns: 1, filter: 'minecraft:iron_ore' },
    mini_furnace: { rows: 1, columns: 3, filter: undefined },
    redstone_machine: { rows: 1, columns: 2, filter: '#forge:ingots' },
    js_barrel: { rows: 3, columns: 4, filter: '#minecraft:logs' }
  });
});

test('保留已有委托书的物品 ID，且注册不依赖悬赏配置', () => {
  let contract;
  loadScript('startup_scripts/bounty_system/main.js', {
    StartupEvents: {
      registry(type, callback) {
        assert.equal(type, 'item');
        callback({
          create(id, builderType) {
            contract = { id, builderType };
            return {
              displayName(name) { contract.name = name; return this; },
              texture(texture) { contract.texture = texture; return this; },
              maxStackSize(maxStackSize) { contract.maxStackSize = maxStackSize; return this; }
            };
          }
        });
      }
    }
  });
  assert.deepEqual(contract, {
    id: 'rainbow:bounty_contract',
    builderType: 'basic',
    name: '悬赏委托书',
    texture: 'rainbow:item/bounty_contract',
    maxStackSize: 1
  });
});

test('悬赏猎人进度文件只保留停用版本', () => {
  const file = path.join(root, 'data/rainbow/advancements/combat/bounty.json');
  assert.equal(fs.existsSync(file), false);
  const archived = JSON.parse(fs.readFileSync(path.join(root, 'tools/advancements/bounty.json.disabled'), 'utf8'));
  assert.equal(archived.display.icon.item, 'rainbow:bounty_contract');
});
