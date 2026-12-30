/*
 * Docker 控制面板（ApricityUI）实机探针。
 * 仅当 Playwright run id 以 pwsp-docker- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 右键 rainbow:docker 打开 ApricityUI 控制面板，展示 6 种模式与方块状态；
 *   2. “绑定到我”写入方块绑定 UUID 并刷新页面状态；
 *   3. “清空缓存物品”清空方块库存；
 *   4. 点击模式按钮切换 persistentData.mode 并清空库存；
 *   5. “解除绑定”清除 UUID，“关闭面板”关闭界面。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-docker-') !== 0) {
        return
    }

    const BLOCK_X = 0
    const BLOCK_Y = 150
    const BLOCK_Z = 2
    const DockerBlockPos = Java.loadClass('net.minecraft.core.BlockPos')

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-DOCKER] ' + name + ' PASS ' + String(detail || ''))
    }

    function check(condition, detail) {
        if (!condition) throw new Error(detail)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-DOCKER] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('docker-panel-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 350 : waitMs)
        })
    }

    function minecraft() {
        return Minecraft.getInstance()
    }

    function server() {
        let integrated = minecraft().getSingleplayerServer()
        if (integrated == null) throw new Error('integrated server is null')
        return integrated
    }

    function serverPlayer() {
        let player = server().getPlayerList().getPlayer(minecraft().player.uuid)
        if (player == null) throw new Error('server player is null')
        return player
    }

    function overworldLevel() {
        for (let level of server().getAllLevels()) {
            if (String(level.dimension) === 'minecraft:overworld') return level
        }
        throw new Error('overworld level not found')
    }

    function dockerBlockEntity() {
        let level = overworldLevel()
        let pos = new DockerBlockPos(BLOCK_X, BLOCK_Y, BLOCK_Z)
        let be = level.getChunkAt(pos).getBlockEntity(pos)
        if (be != null) return be
        return level.getBlockEntity(pos)
    }

    function screenName() {
        let screen = minecraft().screen
        return screen == null ? '' : String(screen.getClass().getName())
    }

    function waitUntil(condition, attempts, message) {
        if (condition()) return page.waitForTimeout(150)
        check(attempts > 0, message + ' (screen=' + screenName() + ')')
        return page.waitForTimeout(300).then(function () {
            return waitUntil(condition, attempts - 1, message)
        })
    }

    function panelDocument() {
        let screen = minecraft().screen
        if (screen == null) return null
        if (!screenName().endsWith('.ApricityScreen')) return null
        return screen.getLinkedDocument()
    }

    function panelText(selector) {
        let document = panelDocument()
        if (document == null) return ''
        let element = document.querySelector(selector)
        return element == null ? '' : String(element.getTextContent())
    }

    function modeCardCount() {
        let document = panelDocument()
        if (document == null) return 0
        let cards = document.querySelectorAll('.docker-mode')
        return cards == null ? 0 : Number(cards.size())
    }

    function modeCardByIndex(index) {
        let document = panelDocument()
        if (document == null) return null
        let cards = document.querySelectorAll('.docker-mode')
        if (cards == null) return null
        for (let i = 0; i < cards.size(); i++) {
            let card = cards.get(i)
            let button = card.querySelector('.docker-mode-switch')
            if (button != null && i === index) return card
        }
        return null
    }

    function readBlockState() {
        let be = dockerBlockEntity()
        if (be == null) return null
        let mode = -1
        let persistent = be.persistentData
        if (persistent != null) {
            let value = persistent.mode
            if (value == null) value = persistent.getInt('mode')
            mode = Number(value)
        }
        let uuid = ''
        let data = be.data
        if (data != null) {
            let value = data.uuid
            if (value == null) value = data.getString('uuid')
            uuid = value == null ? '' : String(value)
        }
        let stackEmpty = true
        let inventory = be.inventory
        if (inventory != null) {
            stackEmpty = inventory.getStackInSlot(0).isEmpty()
        }
        return { mode: mode, uuid: uuid, stackEmpty: stackEmpty }
    }

    function insertDockerStack() {
        let be = dockerBlockEntity()
        check(be != null, 'docker block entity is null')
        be.inventory.setStackInSlot(0, Item.of('minecraft:stone'))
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
            return page.locator('world=' + String(PlaywrightTest.worldName())).waitForVisible(30000)
        }).then(function () {
            return page.locator('world=' + String(PlaywrightTest.worldName())).click()
        }).then(function () {
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            stage = 'setup-block'
            return command('gamemode creative @s')
        }).then(function () {
            return command('clear @s')
        }).then(function () {
            return command('execute in minecraft:overworld run tp @s 0.5 150 3.5 180 35', 1200)
        }).then(function () {
            return command('execute in minecraft:overworld run fill 0 149 2 0 149 3 minecraft:glass replace', 600)
        }).then(function () {
            return command('execute in minecraft:overworld run setblock 0 150 2 minecraft:air replace', 400)
        }).then(function () {
            return command('execute in minecraft:overworld run setblock 0 150 2 rainbow:docker replace', 800)
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            let level = overworldLevel()
            let pos = new DockerBlockPos(BLOCK_X, BLOCK_Y, BLOCK_Z)
            let block = level.getBlock(pos)
            let be = dockerBlockEntity()
            record('setup:debug', 'block=' + String(block == null ? 'null' : block.id) +
                ', be=' + String(be == null ? 'null' : be.getClass().getName()))
            check(block != null && String(block.id) === 'rainbow:docker', 'docker block was not placed')
            check(be != null, 'docker block entity was not created')
            check(readBlockState().mode === 0, 'fresh docker mode should be 0')
        }).then(function () {
            stage = 'open-panel'
            return page.block().interact({ x: BLOCK_X, y: BLOCK_Y, z: BLOCK_Z }, 'south')
        }).then(function () {
            return waitUntil(function () {
                return screenName().endsWith('.ApricityScreen') && modeCardCount() === 6
            }, 40, 'ApricityUI docker panel did not show 6 modes')
        }).then(function () {
            let document = panelDocument()
            check(document != null, 'linked AUI document is null')
            let summary = panelText('#mode-summary')
            check(summary.indexOf('末影箱转移') >= 0, 'mode summary missing current mode: ' + summary)
            let status = panelText('#status-panel')
            check(status.indexOf('未绑定') >= 0, 'status panel missing unbound state: ' + status)
            check(status.indexOf('0 / 27') >= 0, 'status panel missing empty inventory: ' + status)
            let power = panelText('#power-badge')
            check(power.indexOf('未激活') >= 0, 'power badge should show inactive: ' + power)
            record('panel:open', 'modes=6, summary=' + summary)
            return page.waitForTimeout(600).then(function () {
                return page.screenshot().capture(screenshotPath('docker-panel-open'))
            }).then(function () {
                record('screenshot:docker-panel-open', screenshotPath('docker-panel-open'))
            })
        }).then(function () {
            stage = 'bind'
            panelDocument().getElementById('btn-bind').click()
            return waitUntil(function () {
                let state = readBlockState()
                return state != null && state.uuid === String(serverPlayer().getStringUuid()) &&
                    panelText('#notice').indexOf('已绑定') >= 0 &&
                    panelText('#status-panel').indexOf('（你）') >= 0
            }, 30, 'bind action did not bind the docker block to the player')
        }).then(function () {
            record('panel:bind', 'uuid=' + readBlockState().uuid)
            return page.waitForTimeout(400).then(function () {
                return page.screenshot().capture(screenshotPath('docker-panel-bound'))
            }).then(function () {
                record('screenshot:docker-panel-bound', screenshotPath('docker-panel-bound'))
            })
        }).then(function () {
            stage = 'clear'
            insertDockerStack()
            check(readBlockState().stackEmpty === false, 'stone was not inserted into docker inventory')
            panelDocument().getElementById('btn-clear').click()
            return waitUntil(function () {
                let state = readBlockState()
                return state != null && state.stackEmpty === true &&
                    panelText('#notice').indexOf('已清空') >= 0 &&
                    panelText('#status-panel').indexOf('0 / 27') >= 0
            }, 30, 'clear action did not empty the docker inventory')
        }).then(function () {
            record('panel:clear', 'inventory cleared, usedSlots=0')
        }).then(function () {
            stage = 'switch-mode'
            insertDockerStack()
            let card = modeCardByIndex(3)
            check(card != null, 'mode card 3 not found')
            card.querySelector('.docker-mode-switch').click()
            return waitUntil(function () {
                let state = readBlockState()
                return state != null && state.mode === 3 && state.stackEmpty === true &&
                    panelText('#notice').indexOf('已切换至模式') >= 0 &&
                    panelText('#mode-summary').indexOf('背包代理') >= 0
            }, 30, 'switch action did not change mode to 3')
        }).then(function () {
            record('panel:switch', 'mode=' + readBlockState().mode)
            return page.waitForTimeout(400).then(function () {
                return page.screenshot().capture(screenshotPath('docker-panel-mode3'))
            }).then(function () {
                record('screenshot:docker-panel-mode3', screenshotPath('docker-panel-mode3'))
            })
        }).then(function () {
            stage = 'unbind'
            panelDocument().getElementById('btn-unbind').click()
            return waitUntil(function () {
                let state = readBlockState()
                return state != null && state.uuid === '' &&
                    panelText('#notice').indexOf('已解除绑定') >= 0 &&
                    panelText('#status-panel').indexOf('未绑定') >= 0
            }, 30, 'unbind action did not clear the bound uuid')
        }).then(function () {
            record('panel:unbind', 'uuid cleared')
        }).then(function () {
            stage = 'close-panel'
            panelDocument().getElementById('btn-close').click()
            return waitUntil(function () {
                return minecraft().screen == null
            }, 20, 'close button did not close the docker panel')
        }).then(function () {
            record('panel:close', 'close button returned to the world')
        }).then(function () {
            stage = 'cleanup'
            return command('execute in minecraft:overworld run setblock 0 150 2 minecraft:air replace')
        }).then(function () {
            return command('execute in minecraft:overworld run fill 0 149 2 0 149 3 minecraft:air replace')
        }).then(function () {
            return command('execute in minecraft:overworld run tp @s 0.5 151 0.5 180 8')
        }).then(function () {
            return command('clear @s')
        }).then(function () {
            return command('kubejs errors')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'ApricityUI docker panel opened, bound, cleared, switched mode, unbound and closed')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('docker-probe-started', 'PASS', 'isolated Playwright TestClient')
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
