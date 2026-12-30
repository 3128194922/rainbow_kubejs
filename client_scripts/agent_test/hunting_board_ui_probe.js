/*
 * 傻子村民悬赏界面（Hunting Quest / ApricityUI）实机探针。
 * 仅当 Playwright run id 以 pwsp-hq-ui- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 悬赏界面 ui-frame 尺寸铺满 Apricity 文档视口（修复前仅左上角 1/3 屏幕）；
 *   2. ESC 关闭后重新右键打开复用同一个 AUI 文档（修复前每次重建文档导致卡顿）；
 *   3. 复用文档后重新打开能回到根视图，且按钮监听器不会重复累积。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-hq-ui-') !== 0) {
        return
    }

    const PROBE_TAG = 'rainbow_hq_ui_probe'
    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-HQ-UI] ' + name + ' PASS ' + String(detail || ''))
    }

    function check(condition, detail) {
        if (!condition) throw new Error(detail)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-HQ-UI] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('hunting-board-ui-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(350)
        })
    }

    function minecraft() {
        return Minecraft.getInstance()
    }

    function screenName() {
        const screen = minecraft().screen
        return screen == null ? '' : String(screen.getClass().getName())
    }

    function waitFor(condition, remaining, message) {
        if (condition()) return page.waitForTimeout(200)
        check(remaining > 0, message + ' (screen=' + screenName() + ')')
        return page.waitForTimeout(300).then(function () {
            return waitFor(condition, remaining - 1, message)
        })
    }

    function waitForBoard(remaining) {
        if (screenName().endsWith('.QuestBoardAuiScreen')) return page.waitForTimeout(650)
        check(remaining > 0, 'Quest board screen did not open')
        if (screenName().endsWith('.QuestDialogueAuiScreen')) {
            return page.input().press('ENTER').then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                return waitForBoard(remaining - 1)
            })
        }
        return page.waitForTimeout(350).then(function () {
            return waitForBoard(remaining - 1)
        })
    }

    function linkedDocument() {
        const screen = minecraft().screen
        check(screen != null, 'screen is null')
        const document = screen.getLinkedDocument()
        check(document != null, 'linked AUI document is null')
        return document
    }

    function openBoard(villagerId) {
        return page.entity().interact(villagerId).then(function () {
            return waitForBoard(30)
        })
    }

    function rectOf(document, id) {
        const element = document.getElementById(id)
        check(element != null, 'missing element #' + id)
        const rect = element.getBoundingClientRect()
        return { left: Number(rect.left), top: Number(rect.top), width: Number(rect.width), height: Number(rect.height) }
    }

    function rectOfQuery(document, selector) {
        const element = document.querySelector(selector)
        check(element != null, 'missing element ' + selector)
        const rect = element.getBoundingClientRect()
        return { left: Number(rect.left), top: Number(rect.top), width: Number(rect.width), height: Number(rect.height) }
    }

    function clickCount(document, id) {
        const element = document.getElementById(id)
        check(element != null, 'missing element #' + id)
        return Number(element.EventListener.size())
    }

    function dismissBoardDialogue(document, remaining) {
        const message = document.getElementById('message-view')
        if (message == null || String(message.getClassName()).indexOf('dialogue-visible') < 0) {
            return page.waitForTimeout(250)
        }
        check(remaining > 0, 'quest board welcome dialogue did not dismiss')
        const continueButton = document.getElementById('dialogue-continue')
        check(continueButton != null, 'missing #dialogue-continue')
        continueButton.click()
        return page.waitForTimeout(500).then(function () {
            return dismissBoardDialogue(document, remaining - 1)
        })
    }

    function verifyFullscreen(document) {
        const viewport = document.getViewport()
        const viewportWidth = Number(viewport.layoutWidth())
        const viewportHeight = Number(viewport.layoutHeight())
        const root = rectOf(document, 'quest-root')
        const frame = rectOf(document, 'ui-frame')
        record('board:viewport', 'AUI viewport=' + viewportWidth + 'x' + viewportHeight +
            ', ui-frame=' + frame.width + 'x' + frame.height + ', quest-root=' + root.width + 'x' + root.height)
        check(viewportWidth > 0 && viewportHeight > 0, 'invalid AUI viewport')
        check(frame.left <= 1 && frame.top <= 1, 'ui-frame is offset: ' + frame.left + ',' + frame.top)
        check(Math.abs(frame.width - viewportWidth) <= 2, 'ui-frame width ' + frame.width + ' != viewport ' + viewportWidth)
        check(Math.abs(frame.height - viewportHeight) <= 2, 'ui-frame height ' + frame.height + ' != viewport ' + viewportHeight)
        check(Math.abs(root.width - viewportWidth) <= 2, 'quest-root width ' + root.width + ' != viewport ' + viewportWidth)
        check(Math.abs(root.height - viewportHeight) <= 2, 'quest-root height ' + root.height + ' != viewport ' + viewportHeight)
        const paper = rectOf(document, 'detail-panel')
        record('board:frame-fullscreen', 'ui-frame fills AUI viewport; detail-panel=' + paper.width + 'x' + paper.height)
    }

    function runScenario() {
    return page.gui().waitFor('TitleScreen', 180000).then(function () {
        return page.waitForTimeout(2500)
    }).then(function () {
        stage = 'enter-world'
        return page.locator('translation=menu.singleplayer').click()
    }).then(function () {
        return page.gui().waitFor('SelectWorldScreen', 30000)
    }).then(function () {
        stage = 'select-world'
        const worldName = String(PlaywrightTest.worldName())
        return page.locator('world=' + worldName).waitForVisible(30000)
    }).then(function () {
        return page.locator('world=' + String(PlaywrightTest.worldName())).click()
    }).then(function () {
        return page.locator('translation=selectWorld.select').click()
    }).then(function () {
        return page.status().ready(300000)
    }).then(function () {
        return page.waitForTimeout(2500)
    }).then(function () {
        stage = 'setup-villager'
        return command('gamemode creative @s')
    }).then(function () {
        return command('execute in minecraft:overworld run setblock 0 150 2 minecraft:glass keep')
    }).then(function () {
        return command('execute in minecraft:overworld run tp @s 0.5 151 2.5 180 8')
    }).then(function () {
        return command('kill @e[tag=' + PROBE_TAG + ']')
    }).then(function () {
        return command('summon minecraft:villager 0.5 151 0.5 {NoAI:1b,NoGravity:1b,Tags:["' +
            PROBE_TAG + '"],VillagerData:{profession:"minecraft:nitwit"}}')
    }).then(function () {
        return page.waitForTimeout(1400)
    }).then(function () {
        const hit = minecraft().hitResult
        check(hit != null && String(hit.getType()) === 'ENTITY', 'crosshair does not target the nitwit')
        return hit.getEntity().getId()
    }).then(function (villagerId) {
        stage = 'first-open'
        return openBoard(villagerId).then(function () {
            const document = linkedDocument()
            check(screenName().endsWith('.QuestBoardAuiScreen'), 'first open did not show QuestBoardAuiScreen')
            verifyFullscreen(document)
            return page.screenshot().capture(screenshotPath('hunting-board-ui-dialogue')).then(function () {
                record('screenshot:hunting-board-ui-dialogue', screenshotPath('hunting-board-ui-dialogue'))
                return document
            })
        }).then(function (document) {
            return dismissBoardDialogue(document, 4).then(function () {
                const rootView = document.getElementById('root-view')
                check(String(rootView.getClassName()).indexOf('active-view') >= 0, 'first open did not settle on root view')
                return page.screenshot().capture(screenshotPath('hunting-board-ui-fullscreen')).then(function () {
                    record('screenshot:hunting-board-ui-fullscreen', screenshotPath('hunting-board-ui-fullscreen'))
                })
            }).then(function () {
                return document
            })
        }).then(function (document) {
            return {
                documentUuid: String(document.getUuid()),
                mainClicks: clickCount(document, 'main-quest-button'),
                backClicks: clickCount(document, 'back-button')
            }
        })
    }).then(function (state) {
        stage = 'navigate-and-close-esc'
        const screen = minecraft().screen
        const document = screen.getLinkedDocument()
        const main = document.getElementById('main-quest-button')
        main.click()
        return page.waitForTimeout(450).then(function () {
            const rankView = document.getElementById('rank-view')
            check(String(rankView.getClassName()).indexOf('active-view') >= 0, 'main quest button did not open rank view')
            return page.input().press('ESCAPE')
        }).then(function () {
            return waitFor(function () {
                return minecraft().screen == null
            }, 20, 'ESC did not close the quest board')
        }).then(function () {
            return state
        })
    }).then(function (state) {
        stage = 'second-open'
        return command('execute in minecraft:overworld run tp @s 0.5 151 2.5 180 8').then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            const hit = minecraft().hitResult
            check(hit != null && String(hit.getType()) === 'ENTITY', 'crosshair lost the nitwit before reopen')
            return hit.getEntity().getId()
        }).then(function (villagerId) {
            return openBoard(villagerId)
        }).then(function () {
            const document = linkedDocument()
            const reusedUuid = String(document.getUuid())
            record('board:document-reuse', 'first=' + state.documentUuid + ', second=' + reusedUuid)
            check(reusedUuid === state.documentUuid, 'ESC close did not reuse the cached AUI document')
            return dismissBoardDialogue(document, 4).then(function () {
                const rootView = document.getElementById('root-view')
                check(String(rootView.getClassName()).indexOf('active-view') >= 0, 'reused board did not reset to root view')
                const detail = document.getElementById('detail-panel')
                check(String(detail.getClassName()).indexOf('hidden-detail') >= 0, 'reused board kept stale detail panel')
                const mainClicks = clickCount(document, 'main-quest-button')
                const backClicks = clickCount(document, 'back-button')
                record('board:listeners', 'main=' + state.mainClicks + '->' + mainClicks +
                    ', back=' + state.backClicks + '->' + backClicks)
                check(mainClicks === state.mainClicks, 'main-quest-button click listeners duplicated: ' +
                    state.mainClicks + ' -> ' + mainClicks)
                check(backClicks === state.backClicks, 'back-button click listeners duplicated: ' +
                    state.backClicks + ' -> ' + backClicks)
                verifyFullscreen(document)
                return page.screenshot().capture(screenshotPath('hunting-board-ui-reopened')).then(function () {
                    record('screenshot:hunting-board-ui-reopened', screenshotPath('hunting-board-ui-reopened'))
                }).then(function () {
                    const mainButton = document.getElementById('main-quest-button')
                    mainButton.click()
                    return page.waitForTimeout(450)
                }).then(function () {
                    const rank = document.querySelector('#dynamic-rank-list .rank-ribbon')
                    check(rank != null, 'reused board has no rank row')
                    rank.click()
                    return page.waitForTimeout(450)
                }).then(function () {
                    const row = document.querySelector('#dynamic-quest-list .dynamic-quest-row')
                    check(row != null, 'reused board has no quest row')
                    row.click()
                    return page.waitForTimeout(450)
                }).then(function () {
                    const title = String(document.getElementById('paper-title').getTextContent()).trim()
                    check(title !== '', 'reused board detail paper title is empty')
                    const viewport = document.getViewport()
                    const viewportWidth = Number(viewport.layoutWidth())
                    const viewportHeight = Number(viewport.layoutHeight())
                    const paper = rectOfQuery(document, '.quest-paper')
                    record('board:detail', 'title=' + title + ', viewport=' + viewportWidth + 'x' + viewportHeight +
                        ', quest-paper=' + paper.width + 'x' + paper.height)
                    check(paper.width >= viewportWidth * 0.4, 'detail paper is too narrow: ' + paper.width +
                        ' for viewport ' + viewportWidth)
                    check(paper.height >= viewportHeight * 0.7, 'detail paper is too short: ' + paper.height +
                        ' for viewport ' + viewportHeight)
                    return page.screenshot().capture(screenshotPath('hunting-board-ui-detail')).then(function () {
                        record('screenshot:hunting-board-ui-detail', screenshotPath('hunting-board-ui-detail'))
                    })
                }).then(function () {
                    const mc = minecraft()
                    const boardDocument = mc.screen.getLinkedDocument()
                    boardDocument.getElementById('chat-button').click()
                    mc.setScreen(null)
                    return waitFor(function () {
                        return screenName().endsWith('.QuestDialogueAuiScreen')
                    }, 30, 'standalone QuestDialogueAuiScreen did not open')
                }).then(function () {
                    const dialogueDocument = linkedDocument()
                    const viewport = dialogueDocument.getViewport()
                    const viewportWidth = Number(viewport.layoutWidth())
                    const viewportHeight = Number(viewport.layoutHeight())
                    const panel = rectOf(dialogueDocument, 'dialogue-panel')
                    record('dialogue-screen:fullscreen', 'viewport=' + viewportWidth + 'x' + viewportHeight +
                        ', panel=' + panel.width + 'x' + panel.height + ', top=' + panel.top)
                    check(Math.abs(panel.width - viewportWidth) <= 2, 'dialogue screen panel width ' +
                        panel.width + ' != viewport ' + viewportWidth)
                    check(panel.height >= 72, 'dialogue screen panel height is too small: ' + panel.height)
                    check(Math.abs((panel.top + panel.height) - viewportHeight) <= 2,
                        'dialogue screen panel is not anchored to the bottom: bottom=' + (panel.top + panel.height) +
                        ', viewport=' + viewportHeight)
                    return page.screenshot().capture(screenshotPath('hunting-board-ui-dialogue-screen')).then(function () {
                        record('screenshot:hunting-board-ui-dialogue-screen', screenshotPath('hunting-board-ui-dialogue-screen'))
                    }).then(function () {
                        return page.input().press('ESCAPE')
                    }).then(function () {
                        return waitFor(function () {
                            return minecraft().screen == null
                        }, 20, 'ESC did not close the standalone dialogue screen')
                    })
                })
            })
        })
    }).then(function () {
        stage = 'cleanup'
        return page.input().press('ESCAPE').then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            return command('kill @e[tag=' + PROBE_TAG + ']')
        }).then(function () {
            return command('setblock 0 150 2 minecraft:air replace')
        }).then(function () {
            return command('kubejs errors')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Hunting Quest board fills the AUI viewport and reuses its document after ESC close')
        })
    })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('hunting-board-ui-probe-started', 'PASS', 'isolated Playwright TestClient')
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
