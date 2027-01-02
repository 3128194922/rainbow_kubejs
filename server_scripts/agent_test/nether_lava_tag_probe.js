/*
 * 下界岩浆表面探针的临时流体标签（仅 pwsp-netlava- 运行）。
 * 把 alexscaves:acid 加入 #minecraft:lava，用于验证「带 lava 标签的模组液体」不会触发岩浆结壳特效。
 * 仅在 Playwright 探针 run id 前缀命中时生效，普通游戏不加载该标签。
 */
(function () {
    let runId = ''
    try {
        runId = String(Java.loadClass('java.lang.System').getProperty('playwright.e2e.runId') || '')
    } catch (error) {
        runId = ''
    }
    if (runId.indexOf('pwsp-netlava-') !== 0) {
        return
    }
    ServerEvents.tags('fluid', function (event) {
        event.add('minecraft:lava', 'alexscaves:acid')
        event.add('minecraft:lava', 'alexscaves:flowing_acid')
        console.info('[PW-NETLAVA] fluid tag probe: minecraft:lava += alexscaves:acid, alexscaves:flowing_acid (' + runId + ')')
    })
})()
