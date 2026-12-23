// 契约：Playwright 冒烟驱动必须保持 opt-in，普通客户端和未安装该模组时不得执行。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = path.join(__dirname, '..', 'client_scripts', 'agent_test', 'main.js');
const source = fs.readFileSync(script, 'utf8');

test('没有 PlaywrightTest 绑定时脚本完整空跑', () => {
    const context = vm.createContext({});
    assert.doesNotThrow(() => vm.runInContext(source, context, { filename: script }));
});

test('驱动只通过真实菜单进入本地测试服务器并保留证据', () => {
    assert.match(source, /typeof PlaywrightTest === 'undefined'/);
    assert.match(source, /translation=menu\.multiplayer/);
    assert.match(source, /SafetyScreen/);
    assert.match(source, /translation=gui\.proceed/);
    assert.match(source, /JoinMultiplayerScreen/);
    assert.match(source, /translation=selectServer\.direct/);
    assert.match(source, /addServer\.enterIp/);
    assert.match(source, /127\.0\.0\.1:25565/);
    assert.match(source, /translation=selectServer\.select/);
    assert.match(source, /page\.status\(\)\.ready\(300000\)/);
    assert.match(source, /screenshotPath\('playwright-agent-joined'\)/);
    assert.match(source, /PlaywrightTest\.finish\('PASS'/);
    assert.match(source, /translation=menu\.singleplayer/);
    assert.match(source, /world=' \+ worldName/);
    assert.match(source, /runId\.indexOf\('pwsp-'\) === 0/);
    assert.match(source, /runId\.indexOf\('pwsp-shadowperf-'\) === 0/);
    assert.match(source, /runId\.indexOf\('pwsp-swayperf-'\) === 0/);
    assert.match(source, /runId\.indexOf\('pwsp-optperf-'\) === 0/);
    assert.doesNotMatch(source, /\?\./);
});

test('优化性能探针只在 optperf runId 下触发且不直接加载 Java 类', () => {
    const probe = path.join(__dirname, '..', 'client_scripts', 'agent_test', 'optimization_perf_probe.js');
    const probeSource = fs.readFileSync(probe, 'utf8');
    assert.match(probeSource, /probeRunId\.indexOf\('pwsp-optperf-'\) !== 0/);
    assert.match(probeSource, /Minecraft\.getInstance\(\)\.getFps\(\)/);
    assert.match(probeSource, /optimizer-config-runtime/);
    assert.match(probeSource, /optperf-nametag/);
    assert.match(probeSource, /optperf-summary/);
    assert.match(probeSource, /PlaywrightTest\.finish\('PASS'/);
    assert.doesNotMatch(probeSource, /Java\.loadClass/);
    assert.doesNotMatch(probeSource, /\?\./);
});

test('正常世界阴影对比探针只在 shadowperf runId 下触发', () => {
    const probe = path.join(__dirname, '..', 'client_scripts', 'agent_test', 'shadow_perf_probe.js');
    const probeSource = fs.readFileSync(probe, 'utf8');
    assert.match(probeSource, /probeRunId\.indexOf\('pwsp-shadowperf-'\) !== 0/);
    assert.match(probeSource, /fixedScenes\(\)/);
    assert.match(probeSource, /shadowperf-summary/);
    assert.match(probeSource, /sampleWeather\('clear'/);
    assert.match(probeSource, /sampleWeather\('rain'/);
    assert.match(probeSource, /sampleWeather\('snow-clear'/);
    assert.match(probeSource, /sampleWeather\('snow'/);
    assert.match(probeSource, /PlaywrightTest\.finish\('PASS'/);
    assert.doesNotMatch(probeSource, /\?\./);
});

test('花草摇曳对比探针只在 swayperf runId 下触发', () => {
    const probe = path.join(__dirname, '..', 'client_scripts', 'agent_test', 'sway_perf_probe.js');
    const probeSource = fs.readFileSync(probe, 'utf8');
    assert.match(probeSource, /probeRunId\.indexOf\('pwsp-swayperf-'\) !== 0/);
    assert.match(probeSource, /plantSway/);
    assert.match(probeSource, /leavesSway/);
    assert.match(probeSource, /swayperf-summary/);
    assert.match(probeSource, /minecraft:grass replace minecraft:air/);
    assert.match(probeSource, /PlaywrightTest\.finish\('PASS'/);
    assert.doesNotMatch(probeSource, /\?\./);
});
