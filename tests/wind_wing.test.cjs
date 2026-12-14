// 执行真实风之翼脚本，验证风向判定、饥饿回补、ack 与 Curios 注册。
// 架构：Forge 事件监听在 startup（KubeJS 只在该类型绑定 ForgeEvents），
// 方向包入口在 server，二者通过 global.windWingHandleDirection 共享状态。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const startupPath = path.join(__dirname, '..', 'startup_scripts', 'wind_wing', 'main.js');
const serverPath = path.join(__dirname, '..', 'server_scripts', 'wind_wing', 'main.js');
const ITEM_ID = 'rainbow:wind_wing';
const DIRECTION_CHANNEL = 'wind_wing_roll';
const REFUND_CHANNEL = 'wind_wing_refund';

function makeWind(strength, directionDegrees) {
  const radians = directionDegrees * Math.PI / 180;
  const windX = -Math.sin(radians) * strength;
  const windZ = Math.cos(radians) * strength;
  return {
    strength: () => strength,
    windX: () => windX,
    windZ: () => windZ,
  };
}

function makePlayer(options = {}) {
  const food = { exhaustion: options.exhaustion || 0 };
  const sent = [];
  const player = {
    level: { isClientSide: () => false, getTime: () => options.now || 100 },
    blockPosition: () => ({}),
    isPlayer: () => true,
    getUuid: () => ({ toString: () => options.uuid || 'player-1' }),
    getFoodData: () => ({
      addExhaustion(value) { food.exhaustion += value; },
      getExhaustionLevel() { return food.exhaustion; },
    }),
    sendData(channel, data) { sent.push({ channel, data }); },
    _food: food,
    _sent: sent,
  };
  return player;
}

function loadScript({ hasWing = true, wind = makeWind(0.5, 0), config = { exhaust_on_roll: 0.1 } } = {}) {
  const captured = {
    itemId: null,
    texture: null,
    parentModel: null,
    items: {},
    modelProperties: {},
    capability: null,
    canEquip: null,
    rollEvent: null,
    channels: {},
  };
  const windState = { current: wind };

  let builder = null;
  builder = new Proxy({}, {
    get(target, prop) {
      if (prop === 'then') return undefined;
      return (...args) => {
        if (prop === 'canEquip') captured.canEquip = args[0];
        if (prop === 'canUnequip') captured.canUnequip = args[0];
        return builder;
      };
    },
  });

  const context = vm.createContext({
    console,
    global: {},
    CombatRoll: { config },
    LivingWindApi: { getAt: () => windState.current },
    hasCurios: () => hasWing,
    canUnequipNotOnCooldown: () => true,
    CuriosJSCapabilityBuilder: { create: () => builder },
    NetworkEvents: {
      dataReceived(channel, callback) {
        captured.channels[channel] = callback;
      },
    },
    StartupEvents: {
      registry(_type, callback) {
        callback({
          create(itemId) {
            captured.itemId = itemId;
            captured.items[itemId] = { texture: null, parentModel: null };
            const itemBuilder = {
              displayName() { return itemBuilder; },
              texture(value) {
                captured.texture = value;
                captured.items[itemId].texture = value;
                return itemBuilder;
              },
              parentModel(value) {
                captured.parentModel = value;
                captured.items[itemId].parentModel = value;
                return itemBuilder;
              },
              rarity() { return itemBuilder; },
              maxStackSize() { return itemBuilder; },
              tag() { return itemBuilder; },
              attachCuriosCapability(capability) { captured.capability = capability; },
            };
            return itemBuilder;
          },
        });
      },
    },
    ItemEvents: {
      modelProperties(callback) {
        callback({
          register(itemId, name, getter) {
            captured.modelProperties[`${itemId}:${name}`] = getter;
          },
        });
      },
    },
    ForgeEvents: {
      onEvent(eventId, callback) {
        captured.rollEvent = callback;
      },
    },
  });

  vm.runInContext(fs.readFileSync(startupPath, 'utf8'), context, { filename: startupPath });
  vm.runInContext(fs.readFileSync(serverPath, 'utf8'), context, { filename: serverPath });
  return { context, captured, windState };
}

function directionEvent(player, dx, dz, seq = 1) {
  return {
    player,
    data: {
      getDouble: key => (key === 'dx' ? dx : dz),
      getInt: () => seq,
    },
  };
}

test('风之翼注册到 back 槽位并监听 CombatRollEvent', () => {
  const { captured } = loadScript();
  assert.ok(captured.items[ITEM_ID], '风之翼本体应被注册');
  assert.equal(typeof captured.capability, 'object');
  // Utils_Curios.js 晚于本文件加载，canUnequip 必须是延迟解析函数而不是直接引用。
  assert.equal(typeof captured.canUnequip, 'function');
  assert.equal(captured.canUnequip({}, {}), true);
  assert.equal(typeof captured.rollEvent, 'function');
  assert.equal(typeof captured.channels[DIRECTION_CHANNEL], 'function');
});

test('物品图标与背部翼面使用两张独立贴图', () => {
  const { captured } = loadScript();
  // 物品栏只认 16×16 图标；不能再继承 wind_wing_back 的 3D 模型。
  assert.equal(captured.items[ITEM_ID].texture, 'rainbow:item/wind_wing');
  assert.equal(captured.items[ITEM_ID].parentModel, null);
});

test('wind_wing 模型引用独立的背部翼面模型与贴图', () => {
  const itemModel = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'assets', 'rainbow', 'models', 'item', 'wind_wing.json'), 'utf8')
  );
  assert.equal(itemModel.parent, 'item/generated');
  assert.equal(itemModel.textures.layer0, 'rainbow:item/wind_wing');

  const backModel = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'assets', 'rainbow', 'models', 'item', 'wind_wing_back.json'), 'utf8')
  );
  assert.equal(backModel.textures.layer0, 'rainbow:item/wind_wing_wings');
});

test('左右单翼模型各含一片，UV 分别取翼面左右半', () => {
  for (const [file, uv] of [
    ['wind_wing_back_left.json', [0, 0, 8, 16]],
    ['wind_wing_back_right.json', [8, 0, 16, 16]],
  ]) {
    const model = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'assets', 'rainbow', 'models', 'item', file), 'utf8')
    );
    assert.equal(model.textures.layer0, 'rainbow:item/wind_wing_wings');
    assert.equal(model.elements.length, 1);
    assert.deepEqual(model.elements[0].faces.north.uv, uv);
  }
});

test('背部翼面由注册载体物品承载，保证 #inventory 被烘焙', () => {
  const startupSource = fs.readFileSync(
    path.join(__dirname, '..', 'startup_scripts', 'wind_wing', 'main.js'),
    'utf8'
  );
  const clientSource = fs.readFileSync(
    path.join(__dirname, '..', 'client_scripts', 'wind_wing', 'main.js'),
    'utf8'
  );
  // ModelManager.getModel 只查注册物品的 #inventory；必须注册载体物品，
  // 否则 wind_wing_back 只会进 overrides 缓存，渲染成 missing model（黑紫块）。
  assert.match(startupSource, /rainbow:wind_wing_wings_left/);
  assert.match(startupSource, /rainbow:wind_wing_wings_right/);
  assert.match(startupSource, /rainbow:item\/wind_wing_back_left/);
  assert.match(startupSource, /rainbow:item\/wind_wing_back_right/);
  // KubeJS 总会追加 layer0；载体物品必须显式指定翼面贴图，否则会覆盖父模型并报缺失。
  assert.match(startupSource, /\.texture\('rainbow:item\/wind_wing_wings'\)/);
  assert.match(clientSource, /rainbow:wind_wing_wings_left/);
  assert.match(clientSource, /rainbow:wind_wing_wings_right/);
});

test('背风回补成功后才播放扇动动画', () => {
  const clientSource = fs.readFileSync(
    path.join(__dirname, '..', 'client_scripts', 'wind_wing', 'main.js'),
    'utf8'
  );
  // 扇动只在 ack 回补成功后置位，普通翻滚不触发。
  assert.match(clientSource, /windWingFlapTicks = WIND_WING_FLAP_TICKS/);
  assert.match(clientSource, /WIND_WING_FLAP_TICKS/);
  assert.match(clientSource, /windWingFlapTicks > 0/);
});

test('扇动枢轴在中间偏上的翼根，左右向上张开', () => {
  const clientSource = fs.readFileSync(
    path.join(__dirname, '..', 'client_scripts', 'wind_wing', 'main.js'),
    'utf8'
  );
  // 枢轴必须用 m/32-0.25 换算（模型中心 m=8 -> 0）；用 m/16 会把枢轴顶到翼根上沿。
  assert.match(clientSource, /pivotY = 12\.0 \/ 32\.0 - 0\.25/);
  // 左翼负角、右翼正角才是两翼分别向外挥动；两处符号必须相反。
  const degMatches = [...clientSource.matchAll(/RotationAxis\.ZP\.deg\((-?)flapDeg\)/g)];
  assert.equal(degMatches.length, 2, '应有两处扇动旋转');
  assert.equal(degMatches[0][1], '-', '左翼应为 -flapDeg');
  assert.equal(degMatches[1][1], '', '右翼应为 +flapDeg');
});

test('翻滚方向与风向相反 45° 内判定为背风', () => {
  const { context } = loadScript();
  const north = makeWind(0.5, 0);

  assert.equal(context.windWingIsDownwind({ x: 0, z: -1 }, north), true);
  assert.equal(context.windWingIsDownwind({ x: -0.7, z: -0.7 }, north), true);
  assert.equal(context.windWingIsDownwind({ x: 0.8, z: -0.6 }, north), false);
  assert.equal(context.windWingIsDownwind({ x: 1, z: 0 }, north), false);
  assert.equal(context.windWingIsDownwind({ x: 0, z: 1 }, north), false);
});

test('无风或风向强度低于阈值时不触发', () => {
  const { context } = loadScript();
  assert.equal(context.windWingIsDownwind({ x: 0, z: -1 }, makeWind(0, 0)), false);
  assert.equal(context.windWingIsDownwind({ x: 0, z: -1 }, makeWind(0.005, 0)), false);
});

test('翻滚事件后收到背风方向包，回补饥饿并回发带序号的 ack', () => {
  const { captured } = loadScript({ wind: makeWind(0.5, 0) });
  const player = makePlayer();
  player._food.exhaustion = 0.1;

  captured.rollEvent({ getPlayer: () => player });
  captured.channels[DIRECTION_CHANNEL](directionEvent(player, 0, -1, 7));

  assert.ok(Math.abs(player._food.exhaustion) < 1e-9);
  assert.equal(player._sent.length, 1);
  assert.equal(player._sent[0].channel, REFUND_CHANNEL);
  assert.equal(player._sent[0].data.seq, 7);
});

test('方向包先到、事件后到时仍按本轮翻滚回补', () => {
  const { captured } = loadScript({ wind: makeWind(0.5, 0) });
  const player = makePlayer({ uuid: 'player-2' });
  player._food.exhaustion = 0.1;

  captured.channels[DIRECTION_CHANNEL](directionEvent(player, 0, -1, 3));
  assert.ok(Math.abs(player._food.exhaustion - 0.1) < 1e-9);
  assert.equal(player._sent.length, 0);

  captured.rollEvent({ getPlayer: () => player });
  assert.ok(Math.abs(player._food.exhaustion) < 1e-9);
  assert.equal(player._sent.length, 1);
  assert.equal(player._sent[0].data.seq, 3);
});

test('非背风、未佩戴或重复方向包不会重复回补', () => {
  const { captured } = loadScript({ wind: makeWind(0.5, 90) });
  const player = makePlayer();
  player._food.exhaustion = 0.1;
  captured.rollEvent({ getPlayer: () => player });
  captured.channels[DIRECTION_CHANNEL](directionEvent(player, 0, -1));
  assert.ok(Math.abs(player._food.exhaustion - 0.1) < 1e-9);
  assert.equal(player._sent.length, 0);

  const withoutWing = loadScript({ hasWing: false, wind: makeWind(0.5, 0) });
  const other = makePlayer();
  other._food.exhaustion = 0.1;
  withoutWing.captured.rollEvent({ getPlayer: () => other });
  withoutWing.captured.channels[DIRECTION_CHANNEL](directionEvent(other, 0, -1));
  assert.ok(Math.abs(other._food.exhaustion - 0.1) < 1e-9);
  assert.equal(other._sent.length, 0);

  const repeated = loadScript({ wind: makeWind(0.5, 0) });
  const third = makePlayer({ uuid: 'player-3' });
  third._food.exhaustion = 0.1;
  repeated.captured.rollEvent({ getPlayer: () => third });
  repeated.captured.channels[DIRECTION_CHANNEL](directionEvent(third, 0, -1, 1));
  repeated.captured.channels[DIRECTION_CHANNEL](directionEvent(third, 0, -1, 2));
  assert.ok(Math.abs(third._food.exhaustion) < 1e-9);
  assert.equal(third._sent.length, 1);
});

test('方向包与事件跨 tick 超过窗口时不再回补', () => {
  const { captured } = loadScript({ wind: makeWind(0.5, 0) });
  const player = makePlayer({ now: 100 });
  player._food.exhaustion = 0.1;

  captured.rollEvent({ getPlayer: () => player });
  player.level.getTime = () => 121;
  captured.channels[DIRECTION_CHANNEL](directionEvent(player, 0, -1));

  assert.ok(Math.abs(player._food.exhaustion - 0.1) < 1e-9);
  assert.equal(player._sent.length, 0);
});
