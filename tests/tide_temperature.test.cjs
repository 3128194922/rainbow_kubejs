// Tide 温度 helper：加载实际 server_scripts/temperature.js，只替换 Java 边界。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'server_scripts', 'temperature.js'), 'utf8');

function harness(tideUtils) {
    class ServerLevel {}
    const context = vm.createContext({
        console,
        global: {},
        ServerLevel,
        TideUtils: tideUtils
    });
    vm.runInContext(SCRIPT, context, { filename: 'temperature.js' });
    return { context, ServerLevel };
}

test('getTideRawTemperature 返回 Tide 原始温度并夹到 -1..1', () => {
    let sampled = 0.25;
    const h = harness({ getTemperatureAt: () => sampled });
    const level = new h.ServerLevel();

    assert.equal(h.context.global.getTideRawTemperature({}, level), 0.25);

    sampled = 2;
    assert.equal(h.context.global.getTideRawTemperature({}, level), 1);

    sampled = -2;
    assert.equal(h.context.global.getTideRawTemperature({}, level), -1);
});

test('getTideRawTemperature 在 Tide 缺失或 Level 非服务端时返回 null', () => {
    const missing = harness(null);
    assert.equal(missing.context.global.getTideRawTemperature({}, new missing.ServerLevel()), null);

    const h = harness({ getTemperatureAt: () => 0.5 });
    assert.equal(h.context.global.getTideRawTemperature({}, {}), null);
});

test('getTideTemperatureCelsius 使用原始值公式，不依赖客户端华氏配置', () => {
    let sampled = 0;
    const h = harness({ getTemperatureAt: () => sampled });
    const level = new h.ServerLevel();

    const neutral = h.context.global.getTideTemperatureCelsius({}, level);
    assert.ok(Math.abs(neutral - 14.866) < 0.01);

    sampled = 1;
    const hot = h.context.global.getTideTemperatureCelsius({}, level);
    assert.ok(Math.abs(hot - 50.022) < 0.01);

    sampled = -1;
    const cold = h.context.global.getTideTemperatureCelsius({}, level);
    assert.ok(Math.abs(cold - (-35.469)) < 0.01);
});

test('getTideTemperature 保持原有字符串 API', () => {
    const h = harness({ getTemperatureAt: () => 0 });
    const player = { blockPosition: () => ({}) };
    assert.equal(h.context.global.getTideTemperature(player, new h.ServerLevel()), '14.9');
});
