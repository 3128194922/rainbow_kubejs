// 执行酒葫芦脚本，验证饮酒触发力量、醉酒等级映射、全酒类 1 秒冷却及中断场景。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'startup_scripts', 'rainbow', 'wine_gourd', 'main.js');
const ALCOHOL_TAG = 'brewinandchewin:fermented_drinks';
const TIPSY = 'brewinandchewin:tipsy';
const STRENGTH = 'rainbow:wine_gourd_strength';
const ALCOHOL_ITEM_IDS = [
  'brewinandchewin:beer',
  'brewinandchewin:vodka',
  'brewinandchewin:mead',
  'brewinandchewin:rice_wine',
  'brewinandchewin:egg_grog',
  'brewinandchewin:strongroot_ale',
  'brewinandchewin:saccharine_rum',
  'brewinandchewin:pale_jane',
  'brewinandchewin:salty_folly',
  'brewinandchewin:steel_toe_stout',
  'brewinandchewin:glittering_grenadine',
  'brewinandchewin:bloody_mary',
  'brewinandchewin:red_rum',
  'brewinandchewin:withering_dross',
  'brewinandchewin:kombucha',
  'brewinandchewin:dread_nog',
];

function loadScript(options = {}) {
  const listeners = {};
  const context = {
    console,
    ForgeEvents: {
      onEvent(name, callback) {
        listeners[name] = callback;
      },
    },
    buildCurioIndex(player) {
      return player.curioIndex || {};
    },
    Ingredient: {
      of(tag) {
        assert.equal(tag, '#' + ALCOHOL_TAG);
        const ids = options.alcoholIds || ALCOHOL_ITEM_IDS;
        return {
          getItemIds() {
            return {
              iterator() {
                let index = 0;
                return {
                  hasNext: () => index < ids.length,
                  next: () => ids[index++],
                };
              },
            };
          },
        };
      },
    },
  };
  context.global = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  return { listeners, context };
}

function makeItem(options = {}) {
  return {
    id: options.id === undefined ? 'brewinandchewin:beer' : options.id,
    empty: options.empty === undefined ? false : options.empty,
    alcohol: options.alcohol === undefined ? true : options.alcohol,
    isEmpty() { return this.empty; },
    hasTag(tag) { return this.alcohol && tag === ALCOHOL_TAG; },
  };
}

function makePlayer(options = {}) {
  const effects = {};
  if (options.tipsyAmplifier != null) {
    const amplifier = options.tipsyAmplifier;
    effects[TIPSY] = { getAmplifier: () => amplifier };
  }
  const player = {
    id: 1,
    uuid: options.uuid || 'wine-gourd-player-uuid',
    curioIndex: options.equipped === false ? {} : { 'rainbow:wine_gourd': {} },
    effects,
    addedEffects: [],
    cooldownCalls: [],
    isPlayer: () => true,
    getUuid() { return this.uuid; },
    getEffect(id) { return this.effects[id] == null ? null : this.effects[id]; },
    cooldowns: {
      addCooldown(itemId, ticks) {
        player.cooldownCalls.push({ itemId, ticks });
      },
    },
    potionEffects: {
      add(effect, duration, amplifier, ambient, showParticles) {
        player.addedEffects.push({ effect, duration, amplifier, ambient, showParticles });
      },
    },
    level: {
      isClientSide: () => false,
    },
  };
  return player;
}

function fireStart(listeners, player, item) {
  listeners['net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Start']({
    getEntity: () => player,
    getItem: () => item,
  });
}

function fireFinish(listeners, player, item) {
  listeners['net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Finish']({
    getEntity: () => player,
    getItem: () => makeItem({ id: item.id, empty: true }),
  });
}

function fireStop(listeners, player, item) {
  listeners['net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Stop']({
    getEntity: () => player,
    getItem: () => item,
  });
}

function drinkAlcohol(listeners, player, item, tipsyAfterDrink) {
  fireStart(listeners, player, item);
  if (tipsyAfterDrink != null) {
    player.effects[TIPSY] = { getAmplifier: () => tipsyAfterDrink };
  }
  fireFinish(listeners, player, item);
}

test('佩戴酒葫芦饮用酒类后，按醉酒等级附加力量并给所有酒类添加 1 秒冷却', () => {
  const { listeners } = loadScript();
  const player = makePlayer();
  const beer = makeItem();

  drinkAlcohol(listeners, player, beer, 2);

  assert.equal(player.addedEffects.length, 1);
  assert.deepEqual(player.addedEffects[0], {
    effect: STRENGTH,
    duration: 100,
    amplifier: 2,
    ambient: false,
    showParticles: true,
  });

  assert.equal(player.cooldownCalls.length, ALCOHOL_ITEM_IDS.length);
  for (const call of player.cooldownCalls) {
    assert.equal(call.ticks, 20);
  }
  assert.deepEqual(
    player.cooldownCalls.map(call => call.itemId).sort(),
    ALCOHOL_ITEM_IDS.slice().sort()
  );
});

test('没有醉酒效果时按力量 I 结算，醉酒等级与力量等级同步', () => {
  const { listeners } = loadScript();
  const player = makePlayer();
  drinkAlcohol(listeners, player, makeItem(), null);
  assert.equal(player.addedEffects.length, 1);
  assert.equal(player.addedEffects[0].amplifier, 0);
  assert.equal(player.addedEffects[0].duration, 100);

  const player2 = makePlayer({ uuid: 'wine-gourd-player-2' });
  drinkAlcohol(listeners, player2, makeItem(), 4);
  assert.equal(player2.addedEffects[0].amplifier, 4);
});

test('未佩戴酒葫芦时饮用酒类不触发力量也不添加冷却', () => {
  const { listeners } = loadScript();
  const player = makePlayer({ equipped: false });
  const beer = makeItem();

  drinkAlcohol(listeners, player, beer, 1);

  assert.equal(player.addedEffects.length, 0);
  assert.equal(player.cooldownCalls.length, 0);
});

test('非酒类物品不会触发酒葫芦，也不会添加酒类冷却', () => {
  const { listeners } = loadScript();
  const player = makePlayer();
  const apple = makeItem({ id: 'minecraft:apple', alcohol: false });

  fireStart(listeners, player, apple);
  player.effects[TIPSY] = { getAmplifier: () => 1 };
  fireFinish(listeners, player, apple);

  assert.equal(player.addedEffects.length, 0);
  assert.equal(player.cooldownCalls.length, 0);
});

test('饮用中断（Stop）不会触发酒葫芦效果与冷却', () => {
  const { listeners } = loadScript();
  const player = makePlayer();
  const beer = makeItem();

  fireStart(listeners, player, beer);
  fireStop(listeners, player, beer);
  player.effects[TIPSY] = { getAmplifier: () => 1 };
  fireFinish(listeners, player, beer);

  assert.equal(player.addedEffects.length, 0);
  assert.equal(player.cooldownCalls.length, 0);
});

test('酒葫芦注册了 charm 栏位、中文名、tooltip 与饰品提示条目', () => {
  const registry = fs.readFileSync(path.join(root, 'startup_scripts', 'Registry', 'Registry_curios.js'), 'utf8');
  const registrationStart = registry.indexOf("event.create('rainbow:wine_gourd')");
  assert.notEqual(registrationStart, -1);
  const registration = registry.slice(registrationStart, registrationStart + 800);
  assert.match(registration, /\.tag\("curios:charm"\)/);
  assert.match(registration, /hasCurios\(entity, 'rainbow:wine_gourd'\)/);

  const lang = fs.readFileSync(path.join(root, 'assets', 'rainbow', 'lang', 'zh_cn.json'), 'utf8');
  assert.match(lang, /"item\.rainbow\.wine_gourd": "酒葫芦"/);
  assert.match(lang, /"effect\.rainbow\.wine_gourd_strength\.description": "每级增加 3% 攻击力"/);

  const tooltips = fs.readFileSync(path.join(root, 'client_scripts', 'tooltips.js'), 'utf8');
  assert.match(tooltips, /event\.addAdvanced\('rainbow:wine_gourd'[\s\S]*?每级醉酒使攻击力 \+3%/);

  const accessoryTooltips = fs.readFileSync(
    path.join(root, 'client_scripts', 'rainbow_accessory_tooltips', 'main.js'),
    'utf8'
  );
  assert.match(accessoryTooltips, /'rainbow:wine_gourd'/);
});

test('酒葫芦专属力量每级提高 3% 总攻击伤害，并使用饰品图标', () => {
  const effect = fs.readFileSync(path.join(root, 'startup_scripts', 'rainbow', 'wine_gourd', 'effect.js'), 'utf8');
  const iconPath = path.join(root, 'assets', 'rainbow', 'textures', 'mob_effect', 'wine_gourd_strength.png');
  assert.match(effect, /rainbow:wine_gourd_strength/);
  assert.match(effect, /\.modifyAttribute\(\s*'minecraft:generic\.attack_damage',\s*'wine_gourd_strength',\s*0\.03,\s*'multiply_total'\s*\)/);
  assert.equal(fs.existsSync(iconPath), true);
  assert.deepEqual(
    fs.readFileSync(iconPath),
    fs.readFileSync(path.join(root, 'assets', 'rainbow', 'textures', 'item', 'wine_gourd.png'))
  );
});
