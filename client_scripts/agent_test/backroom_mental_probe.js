/*
 * Backroom "mental pollution" event + Dyeing dynamic noise field live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-mental-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 *
 * 验证：
 *  - 进入后室后通过真实事件命令开启精神污染 → 客户端收到 type=noise_field 覆盖层；
 *  - Shader 成功加载且未降级，噪声区域实际渲染（区域数/帧数/区域签名）；
 *  - 渐入、正常、连续帧、视角旋转（view 空间）、改色、Glitch、高强度、自定义区域、多效果叠加截图；
 *  - 低/默认/高/多效果 FPS 采样对比；
 *  - 原版 type=noise 兼容、自然到期、手动停止、离开维度后完全消失；
 *  - 结束后把玩家送回主世界。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const mentalProbeRunId = String(PlaywrightTest.runId())
    if (mentalProbeRunId.indexOf('pwsp-backroom-mental-') !== 0) {
        return
    }

    const MENTAL_EVENT_ID = 'mental_pollution'
    const MENTAL_STATE_KEY = 'rainbow_backroom_events'
    const MENTAL_OVERLAY_ID = 'backroom_mental_pollution'
    const LEGACY_OVERLAY_ID = 'probe_legacy_noise'
    const MENTAL_EVENT_DURATION_TICKS = 600

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-MENTAL] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + mentalProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MENTAL] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-mental-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function ensureTestUnpaused(tag) {
        try {
            let mc = Minecraft.getInstance()
            mc.options.pauseOnLostFocus = false
            if (mc.screen != null && String(mc.screen.getClass().getName()).indexOf('PauseScreen') >= 0) {
                mc.setScreen(null)
            }
        } catch (error) {
            console.error('[PW-MENTAL] unpause error at ' + tag + ': ' + String(error))
        }
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            stage = 'open-singleplayer'
            return page.locator('translation=menu.singleplayer').click()
        }).then(function () {
            return page.gui().waitFor('SelectWorldScreen', 30000)
        }).then(function () {
            stage = 'select-agent-world'
            return page.locator('world=' + worldName).waitForVisible(30000)
        }).then(function () {
            return page.locator('world=' + worldName).click()
        }).then(function () {
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        })
    }

    function useEntryUntilBackroom(attempts) {
        return page.inventory().selectHotbar(0).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return page.status().world()
        }).then(function (world) {
            if (String(world.get('dimension')) === 'backroomroguelike:backroom') return world
            if (attempts <= 0) throw new Error('entry item did not reach backroom')
            return useEntryUntilBackroom(attempts - 1)
        })
    }

    function backroomServerLevel() {
        let server = Minecraft.getInstance().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        for (let level of server.getAllLevels()) {
            if (String(level.dimension) === 'backroomroguelike:backroom') return level
        }
        return null
    }

    function eventState(serverLevel) {
        let data = serverLevel.persistentData
        if (!data.contains(MENTAL_STATE_KEY)) data.put(MENTAL_STATE_KEY, new BackroomCompoundTagClient())
        return data.getCompound(MENTAL_STATE_KEY)
    }

    function activeEventId(serverLevel) {
        return String(eventState(serverLevel).getString('ActiveId'))
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 500 : waitMs)
        })
    }

    function shot(name) {
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    // 读取 Dyeing 噪声场渲染器状态字符串并解析为 JS 对象。
    function rendererStatus() {
        try {
            let raw = String(DyeingNoiseFieldRendererClient.statusString())
            let out = {}
            let parts = raw.split(';')
            for (let i = 0; i < parts.length; i++) {
                let part = parts[i]
                let eq = part.indexOf('=')
                if (eq > 0) out[part.substring(0, eq)] = part.substring(eq + 1)
            }
            return out
        } catch (error) {
            return { error: String(error) }
        }
    }

    function overlayData(id) {
        try {
            let player = Minecraft.getInstance().player
            if (player == null) return null
            let overlays = BackroomDyeingScreenOverlayClient.getAll(BackroomUUIDClient.fromString(String(player.uuid)))
            if (overlays == null || !overlays.containsKey(id)) return null
            return overlays.get(id)
        } catch (error) {
            console.error('[PW-MENTAL] overlay query error: ' + String(error))
            return null
        }
    }

    function noiseFieldInfo(id) {
        let data = overlayData(id)
        if (data == null) return null
        let info = { id: id, hasNoiseField: false }
        let field = null
        try {
            field = data.noiseField()
        } catch (error) {
            info.fieldError = String(error)
        }
        if (field != null) {
            info.hasNoiseField = true
            try {
                info.summary = String(field.summary())
            } catch (summaryError) {
                info.summaryError = String(summaryError)
            }
        } else {
            try {
                info.texture = String(data.texture())
                let noise = data.noise()
                info.legacyNoiseEnabled = noise.enabled()
                info.periodFrames = Number(noise.periodFrames())
            } catch (legacyError) {
                info.legacyError = String(legacyError)
            }
        }
        return info
    }

    function waitNoiseFieldPresent(id, attempts) {
        return page.waitForTimeout(250).then(function () {
            let info = noiseFieldInfo(id)
            if (info != null && info.hasNoiseField === true) return info
            if (attempts <= 0) return info
            return waitNoiseFieldPresent(id, attempts - 1)
        })
    }

    function waitOverlayGone(id, attempts) {
        return page.waitForTimeout(250).then(function () {
            if (overlayData(id) == null) return true
            if (attempts <= 0) return false
            return waitOverlayGone(id, attempts - 1)
        })
    }

    function waitRenderActive(attempts) {
        return page.waitForTimeout(250).then(function () {
            let status = rendererStatus()
            if (Number(status.renderCalls) > 0 && Number(status.lastZones) > 0) return status
            if (attempts <= 0) return status
            return waitRenderActive(attempts - 1)
        })
    }

    function waitEventEnd(serverLevel, attempts) {
        return page.waitForTimeout(500).then(function () {
            if (activeEventId(serverLevel) === '') return true
            if (attempts <= 0) return false
            return waitEventEnd(serverLevel, attempts - 1)
        })
    }

    // 采样 Minecraft 当前 FPS（每 250ms 一次），换算平均帧时间。
    function sampleFps(label, count) {
        let values = []
        let renderUsValues = []
        function step(left) {
            return page.waitForTimeout(250).then(function () {
                try {
                    values.push(Number(Minecraft.getInstance().getFps()))
                } catch (error) {
                    values.push(0)
                }
                try {
                    let status = rendererStatus()
                    let us = Number(status.renderUs)
                    renderUsValues.push(Number.isFinite(us) ? us : 0)
                } catch (statusError) {
                    renderUsValues.push(0)
                }
                if (left <= 1) {
                    let sum = 0
                    let min = 1000000
                    let max = 0
                    let usSum = 0
                    let usMax = 0
                    for (let i = 0; i < values.length; i++) {
                        let value = values[i]
                        sum += value
                        if (value < min) min = value
                        if (value > max) max = value
                    }
                    for (let i = 0; i < renderUsValues.length; i++) {
                        let us = renderUsValues[i]
                        usSum += us
                        if (us > usMax) usMax = us
                    }
                    let avg = values.length > 0 ? sum / values.length : 0
                    let avgUs = renderUsValues.length > 0 ? usSum / renderUsValues.length : 0
                    return {
                        label: label,
                        samples: values,
                        avgFps: Math.round(avg * 10) / 10,
                        minFps: min,
                        maxFps: max,
                        avgFrameMs: avg > 0 ? Math.round((1000 / avg) * 100) / 100 : 0,
                        renderUsSamples: renderUsValues,
                        avgRenderUs: Math.round(avgUs * 10) / 10,
                        maxRenderUs: usMax
                    }
                }
                return step(left - 1)
            })
        }
        return step(count)
    }

    function waitTicks(ms) {
        return page.waitForTimeout(ms)
    }

    function runScenario() {
        let summary = { perf: [], statuses: {} }
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            stage = 'prepare-entry'
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            stage = 'enter-backroom'
            return useEntryUntilBackroom(4)
        }).then(function (world) {
            ensureTestUnpaused('after-backroom')
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(1500)
        }).then(function () {
            stage = 'prepare-player'
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            stage = 'baseline-overlay'
            let before = noiseFieldInfo(MENTAL_OVERLAY_ID)
            record('baseline-overlay', JSON.stringify(before))
            assertProbe(before == null, '事件开始前不应存在精神污染覆盖层')
            return page.waitForTimeout(400)
        }).then(function () {
            return shot('01-before-event')
        }).then(function () {
            stage = 'baseline-warmup'
            return page.waitForTimeout(4000)
        }).then(function () {
            stage = 'baseline-fps'
            return sampleFps('baseline', 5)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-baseline', JSON.stringify(perf))
            stage = 'start-event'
            return command('backroomevent start mental_pollution', 300)
        }).then(function () {
            return waitNoiseFieldPresent(MENTAL_OVERLAY_ID, 30)
        }).then(function (info) {
            summary.overlay = info
            record('overlay-present', JSON.stringify(info))
            assertProbe(info != null && info.hasNoiseField === true, '事件开始后客户端未收到 noise_field 覆盖层: ' + JSON.stringify(info))
            assertProbe(info.summary != null, '无法读取 noise field 配置摘要')
            assertProbe(info.summary.indexOf('mode=mixed') >= 0, '配置 mode 异常: ' + info.summary)
            assertProbe(info.summary.indexOf('space=view') >= 0, '配置 space 异常: ' + info.summary)
            assertProbe(info.summary.indexOf('#B63C3C') >= 0, '配置颜色异常: ' + info.summary)
            assertProbe(info.summary.indexOf('durationTicks=600') >= 0, '配置时长异常: ' + info.summary)
            return shot('02-fade-in')
        }).then(function () {
            stage = 'wait-shader'
            return waitRenderActive(30)
        }).then(function (status) {
            summary.statuses.active1 = status
            record('shader-status-active1', JSON.stringify(status))
            assertProbe(status.shaderReady === 'true', 'Shader 未就绪: ' + JSON.stringify(status))
            assertProbe(status.degraded === 'false', '噪声场进入降级模式: ' + JSON.stringify(status))
            assertProbe(status.reason === '', '降级原因非空: ' + JSON.stringify(status))
            assertProbe(Number(status.lastZones) > 0, '当前帧没有渲染噪声区域: ' + JSON.stringify(status))
            assertProbe(Number(status.lastEffects) >= 1, '当前帧没有生效的噪声场: ' + JSON.stringify(status))
            stage = 'active-stages'
            return page.waitForTimeout(1800)
        }).then(function () {
            return shot('03-active-stage-1')
        }).then(function () {
            let status = rendererStatus()
            summary.statuses.active1 = status
            assertProbe(status.shaderReady === 'true' && status.degraded === 'false', '正常阶段 Shader 异常: ' + JSON.stringify(status))
            assertProbe(Number(status.lastZones) > 0, '正常阶段无区域: ' + JSON.stringify(status))
            return page.waitForTimeout(1000)
        }).then(function () {
            return shot('04-active-stage-2')
        }).then(function () {
            return page.waitForTimeout(1000)
        }).then(function () {
            return shot('05-active-stage-3')
        }).then(function () {
            let status = rendererStatus()
            summary.statuses.active3 = status
            record('status-active-dynamic', JSON.stringify(status))
            let beforeCalls = Number(summary.statuses.active1.renderCalls)
            assertProbe(Number(status.renderCalls) > beforeCalls, '渲染帧计数未增长（动画未驱动）: ' + JSON.stringify(status))
            stage = 'rotate-view'
            summary.signatureBeforeRotate = status.signature
            return command('tp @s ~ ~ ~ ~75 ~', 800)
        }).then(function () {
            let status = rendererStatus()
            summary.statuses.rotated = status
            record('view-rotated', JSON.stringify({ before: summary.signatureBeforeRotate, after: status.signature, zones: status.lastZones }))
            assertProbe(status.shaderReady === 'true' && status.degraded === 'false', '旋转视角后 Shader 异常')
            assertProbe(Number(status.lastZones) > 0, '旋转视角后无噪声区域')
            assertProbe(status.signature !== summary.signatureBeforeRotate, 'view 空间下旋转视角未改变噪声区域分布')
            return shot('06-view-rotated')
        }).then(function () {
            return command('tp @s ~ ~ ~ ~-75 ~', 500)
        }).then(function () {
            stage = 'update-color'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' color', 700)
        }).then(function () {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            summary.colorOverlay = info
            record('update-color', JSON.stringify(info))
            assertProbe(info != null && info.hasNoiseField === true, '改色后覆盖层丢失')
            assertProbe(info.summary.indexOf('#1E5AA8') >= 0, 'updateScreen 颜色未生效: ' + info.summary)
            return shot('07-color-changed')
        }).then(function () {
            stage = 'update-glitch'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' glitch', 700)
        }).then(function () {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            summary.glitchOverlay = info
            record('update-glitch', JSON.stringify(info))
            assertProbe(info != null && info.summary.indexOf('mode=glitch') >= 0, 'updateScreen mode=glitch 未生效: ' + JSON.stringify(info))
            return shot('08-glitch-mode')
        }).then(function () {
            stage = 'update-high'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' high', 700)
        }).then(function () {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            summary.highOverlay = info
            record('update-high', JSON.stringify(info))
            assertProbe(info != null && info.summary.indexOf('intensity=1.0') >= 0 && info.summary.indexOf('density=0.62') >= 0,
                'updateScreen 高强度参数未生效: ' + JSON.stringify(info))
            return shot('09-high-intensity')
        }).then(function () {
            stage = 'restore-default'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' default', 500)
        }).then(function () {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            assertProbe(info != null && info.summary.indexOf('mode=mixed') >= 0 && info.summary.indexOf('#B63C3C') >= 0,
                '恢复默认视觉失败: ' + JSON.stringify(info))
            stage = 'legacy-noise'
            return command('dyeing_noise_probe legacy on', 500)
        }).then(function () {
            let legacy = noiseFieldInfo(LEGACY_OVERLAY_ID)
            summary.legacyOverlay = legacy
            record('legacy-noise', JSON.stringify(legacy))
            assertProbe(legacy != null && legacy.hasNoiseField === false, '旧版 type=noise 覆盖层异常: ' + JSON.stringify(legacy))
            assertProbe(legacy.legacyNoiseEnabled === true && legacy.periodFrames === 12, '旧版噪点参数异常: ' + JSON.stringify(legacy))
            return shot('10-legacy-noise')
        }).then(function () {
            return command('dyeing_noise_probe legacy off', 400)
        }).then(function () {
            assertProbe(overlayData(LEGACY_OVERLAY_ID) == null, '旧版 noise 覆盖层未移除')
            stage = 'perf-default'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' default', 500)
        }).then(function () {
            return sampleFps('default', 4)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-default', JSON.stringify(perf))
            let status = rendererStatus()
            assertProbe(status.shaderReady === 'true' && status.degraded === 'false' && Number(status.lastZones) > 0,
                '默认强度渲染状态异常: ' + JSON.stringify(status))
            stage = 'perf-low'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' low', 500)
        }).then(function () {
            return sampleFps('low', 4)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-low', JSON.stringify(perf))
            let status = rendererStatus()
            assertProbe(status.shaderReady === 'true' && status.degraded === 'false' && Number(status.lastZones) > 0,
                '低强度渲染状态异常: ' + JSON.stringify(status))
            stage = 'perf-high'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' high', 500)
        }).then(function () {
            return sampleFps('high', 4)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-high', JSON.stringify(perf))
            let status = rendererStatus()
            assertProbe(status.shaderReady === 'true' && status.degraded === 'false' && Number(status.lastZones) > 0,
                '高强度渲染状态异常: ' + JSON.stringify(status))
            stage = 'custom-regions'
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' hide', 400)
        }).then(function () {
            return command('dyeing_noise_probe add probe_custom_rect probe_custom_rect', 600)
        }).then(function () {
            let custom = noiseFieldInfo('probe_custom_rect')
            summary.customOverlay = custom
            record('custom-regions', JSON.stringify(custom))
            assertProbe(custom != null && custom.hasNoiseField === true, '自定义区域覆盖层未创建')
            assertProbe(custom.summary.indexOf('space=custom') >= 0 && custom.summary.indexOf('regions=2') >= 0,
                '自定义区域配置异常: ' + custom.summary)
            return shot('11-custom-regions')
        }).then(function () {
            return command('dyeing_noise_probe remove probe_custom_rect', 400)
        }).then(function () {
            assertProbe(overlayData('probe_custom_rect') == null, '自定义区域覆盖层未移除')
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' default', 500)
        }).then(function () {
            stage = 'multiple-effects'
            return command('dyeing_noise_probe add probe_multi_blue probe_multi_blue', 300)
        }).then(function () {
            return command('dyeing_noise_probe add probe_multi_glitch probe_multi_glitch', 600)
        }).then(function () {
            let blue = noiseFieldInfo('probe_multi_blue')
            let glitch = noiseFieldInfo('probe_multi_glitch')
            let mental = noiseFieldInfo(MENTAL_OVERLAY_ID)
            assertProbe(blue != null && blue.hasNoiseField === true, '多效果叠加缺少 probe_multi_blue')
            assertProbe(glitch != null && glitch.hasNoiseField === true, '多效果叠加缺少 probe_multi_glitch')
            assertProbe(mental != null && mental.hasNoiseField === true, '多效果叠加时主精神污染覆盖层丢失')
            let status = rendererStatus()
            summary.statuses.multiple = status
            record('multiple-effects', JSON.stringify({ status: status, blue: blue.summary, glitch: glitch.summary }))
            assertProbe(Number(status.lastEffects) >= 3, '渲染器未同时渲染 3 个效果: ' + JSON.stringify(status))
            return shot('12-multiple-effects')
        }).then(function () {
            return sampleFps('multiple', 4)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-multiple', JSON.stringify(perf))
            return command('dyeing_noise_probe remove probe_multi_blue', 250)
        }).then(function () {
            return command('dyeing_noise_probe remove probe_multi_glitch', 250)
        }).then(function () {
            assertProbe(overlayData('probe_multi_blue') == null && overlayData('probe_multi_glitch') == null,
                '多效果叠加清理不完整')
            return command('dyeing_noise_probe update ' + MENTAL_OVERLAY_ID + ' default', 500)
        }).then(function () {
            stage = 'fade-out'
            let serverLevel = backroomServerLevel()
            let endTick = Number(eventState(serverLevel).getLong('ActiveEndTick'))
            let now = Number(serverLevel.getTime())
            let remain = endTick - now
            let waitMs = Math.max(0, (remain - 20) * 50)
            if (waitMs > 15000) waitMs = 15000
            record('fade-out-wait', JSON.stringify({ now: now, endTick: endTick, remain: remain, waitMs: waitMs }))
            return page.waitForTimeout(waitMs)
        }).then(function () {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            summary.beforeEndOverlay = info
            record('fade-out-overlay', JSON.stringify(info))
            assertProbe(info != null && info.hasNoiseField === true, '渐出阶段覆盖层已提前消失')
            return shot('13-fade-out')
        }).then(function () {
            stage = 'natural-end'
            let serverLevel = backroomServerLevel()
            return waitEventEnd(serverLevel, 40)
        }).then(function (ended) {
            assertProbe(ended === true, '事件未自然到期')
            return waitOverlayGone(MENTAL_OVERLAY_ID, 20)
        }).then(function (gone) {
            let info = noiseFieldInfo(MENTAL_OVERLAY_ID)
            summary.afterEndOverlay = info
            record('natural-end', JSON.stringify({ gone: gone, overlay: info }))
            assertProbe(gone === true && info == null, '自然结束后覆盖层未移除: ' + JSON.stringify(info))
            return page.waitForTimeout(400)
        }).then(function () {
            return shot('14-after-event-end')
        }).then(function () {
            stage = 'post-baseline-fps'
            return sampleFps('baseline_after', 4)
        }).then(function (perf) {
            summary.perf.push(perf)
            record('perf-baseline-after', JSON.stringify(perf))
            stage = 'manual-stop'
            return null
        }).then(function () {
            stage = 'manual-stop'
            return command('backroomevent start mental_pollution', 300)
        }).then(function () {
            return waitNoiseFieldPresent(MENTAL_OVERLAY_ID, 30)
        }).then(function (info) {
            assertProbe(info != null && info.hasNoiseField === true, '手动停止测试：事件未开启')
            return command('backroomevent stop', 400)
        }).then(function () {
            return waitOverlayGone(MENTAL_OVERLAY_ID, 20)
        }).then(function (gone) {
            record('manual-stop', JSON.stringify({ gone: gone, activeId: activeEventId(backroomServerLevel()) }))
            assertProbe(gone === true, '手动停止后覆盖层未移除')
            assertProbe(activeEventId(backroomServerLevel()) === '', '手动停止后 ActiveId 未清空')
            return shot('15-manual-stop-after')
        }).then(function () {
            stage = 'leave-dimension'
            return command('backroomevent start mental_pollution', 300)
        }).then(function () {
            return waitNoiseFieldPresent(MENTAL_OVERLAY_ID, 30)
        }).then(function (info) {
            assertProbe(info != null && info.hasNoiseField === true, '离开维度测试：事件未开启')
            return command('execute in minecraft:overworld run tp @s 0 100 0', 1800)
        }).then(function () {
            return waitOverlayGone(MENTAL_OVERLAY_ID, 20)
        }).then(function (gone) {
            record('leave-dimension', JSON.stringify({ gone: gone, overlay: noiseFieldInfo(MENTAL_OVERLAY_ID) }))
            assertProbe(gone === true, '离开后室后覆盖层未移除')
            return shot('16-left-dimension-after')
        }).then(function () {
            // 玩家离开维度后框架不会在无玩家维度里收尾：清理后室维度事件状态，避免下次进入残留过期事件。
            let serverLevel = backroomServerLevel()
            let state = eventState(serverLevel)
            state.putString('ActiveId', '')
            state.putLong('ActiveStartTick', 0)
            state.putLong('ActiveEndTick', 0)
            if (state.contains('State')) state.remove('State')
            let finalStatus = rendererStatus()
            summary.statuses.final = finalStatus
            record('final-status', JSON.stringify(finalStatus))
            assertProbe(finalStatus.shaderReady === 'true' && finalStatus.degraded === 'false', '结束时渲染器状态异常: ' + JSON.stringify(finalStatus))
            return page.waitForTimeout(500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'noise field mental pollution verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('mental-probe-started', 'PASS', 'isolated Playwright TestClient')
            runScenario().catchError(function (error) {
                fail(error)
            })
        }).catchError(function (error) {
            fail(error)
        })
    } catch (error) {
        fail(error)
    }
})()
