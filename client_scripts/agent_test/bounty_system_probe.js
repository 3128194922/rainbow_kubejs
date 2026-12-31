/*
 * 傻子村民悬赏板（ApricityUI）实机探针。
 * 仅当 Playwright run id 以 pwsp-bounty- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 右键傻子村民打开 ApricityUI 悬赏板，悬赏板居中且四周留白并展示 5 项悬赏；
 *   2. “换一批”更新服务端悬赏板令牌并刷新页面提示；
 *   3. “接取悬赏”生成 rainbow:bounty_contract、写入进行中状态并更新右侧当前委托；
 *   4. “放弃当前委托”清空状态；再次接取后可用“关闭悬赏板”按钮关闭界面；
 *   5. 传送到目标 16 格内右键委托书，消耗委托书并生成一次性 GatewaysJS 传送门。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-bounty-') !== 0) {
        return
    }

    const PROBE_TAG = 'rainbow_bounty_probe'
    let page = null
    let stage = 'startup'

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-BOUNTY] ' + name + ' PASS ' + String(detail || ''))
    }

    function check(condition, detail) {
        if (!condition) throw new Error(detail)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-BOUNTY] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('bounty-board-failure')).then(function () {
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

    function boardDocument() {
        let screen = minecraft().screen
        if (screen == null) return null
        if (!screenName().endsWith('.ApricityScreen')) return null
        return screen.getLinkedDocument()
    }

    function offerCards() {
        let document = boardDocument()
        if (document == null) return null
        return document.querySelectorAll('.bounty-offer')
    }

    function offerCount() {
        let cards = offerCards()
        return cards == null ? 0 : Number(cards.size())
    }

    function noticeText() {
        let document = boardDocument()
        if (document == null) return ''
        let notice = document.getElementById('notice')
        return notice == null ? '' : String(notice.getTextContent())
    }

    function currentPanelText() {
        let document = boardDocument()
        if (document == null) return ''
        let panel = document.getElementById('current-panel')
        return panel == null ? '' : String(panel.getTextContent())
    }

    function readNbt() {
        return serverPlayer().getPersistentData()
    }

    function boardToken() {
        return String(readNbt().getString('RainbowBountyBoardToken'))
    }

    function activeBounty() {
        let data = readNbt()
        if (!data.contains('RainbowBountyActive')) return null
        let tag = data.getCompound('RainbowBountyActive')
        return {
            id: String(tag.getString('id')),
            status: String(tag.getString('status')),
            dimension: String(tag.getString('dimension')),
            x: Number(tag.getInt('x')),
            y: Number(tag.getInt('y')),
            z: Number(tag.getInt('z'))
        }
    }

    function contractCount() {
        let inventory = serverPlayer().getInventory()
        let count = 0
        for (let slot = 0; slot < inventory.getContainerSize(); slot++) {
            let stack = inventory.getItem(slot)
            if (stack != null && !stack.isEmpty() && String(stack.id) === 'rainbow:bounty_contract') {
                count += Number(stack.count)
            }
        }
        return count
    }

    function contractSlot() {
        let inventory = serverPlayer().getInventory()
        for (let slot = 0; slot < inventory.getContainerSize(); slot++) {
            let stack = inventory.getItem(slot)
            if (stack != null && !stack.isEmpty() && String(stack.id) === 'rainbow:bounty_contract') {
                return slot
            }
        }
        return -1
    }

    function rectOf(document, selector) {
        let element = document.querySelector(selector)
        check(element != null, 'missing element ' + selector)
        let rect = element.getBoundingClientRect()
        return {
            left: Number(rect.left),
            top: Number(rect.top),
            width: Number(rect.width),
            height: Number(rect.height)
        }
    }

    function verifyLayout(document) {
        let viewport = document.getViewport()
        let viewportWidth = Number(viewport.layoutWidth())
        let viewportHeight = Number(viewport.layoutHeight())
        let shell = rectOf(document, '.bounty-shell')
        let board = rectOf(document, '.bounty-board')
        let summary = String(document.getElementById('offer-summary').getTextContent())
        check(viewportWidth > 0 && viewportHeight > 0, 'invalid AUI viewport')
        check(shell.width >= Math.min(900, viewportWidth * 0.5), 'bounty shell is too narrow: ' + shell.width)
        check(shell.height > 200, 'bounty shell height is too small: ' + shell.height)
        check(shell.width <= viewportWidth * 0.9 && shell.height <= viewportHeight * 0.9,
            'bounty shell occupies too much of the viewport')
        check(Math.abs(shell.left * 2 + shell.width - viewportWidth) <= 4 &&
            Math.abs(shell.top * 2 + shell.height - viewportHeight) <= 4, 'bounty shell is not centered')
        check(board.width > 0 && board.height > 0, 'bounty board is not laid out')
        check(board.left >= 0 && board.top >= 0, 'bounty board is off-screen: ' + board.left + ',' + board.top)
        check(summary.indexOf('5 项悬赏') >= 0, 'offer summary did not report 5 offers: ' + summary)
        let nearby = String(document.getElementById('nearby-badge').getTextContent())
        check(nearby.indexOf('傻子村民') >= 0, 'nearby badge missing villager state: ' + nearby)
        let current = currentPanelText()
        check(current.indexOf('当前没有进行中的委托') >= 0, 'empty current panel not shown: ' + current)
        record('board:layout', 'viewport=' + viewportWidth + 'x' + viewportHeight +
            ', shell=' + shell.width + 'x' + shell.height + ', board=' + board.width + 'x' + board.height +
            ', offers=' + offerCount())
    }

    function runScenario() {
        let acceptedName = ''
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
            stage = 'setup-villager'
            return command('gamemode creative @s')
        }).then(function () {
            return command('clear @s')
        }).then(function () {
            let data = readNbt()
            data.remove('RainbowBountyActive')
            data.remove('RainbowBountyBoardToken')
            data.remove('RainbowBountyOfferCount')
            return command('kill @e[tag=' + PROBE_TAG + ']')
        }).then(function () {
            return command('execute in minecraft:overworld run setblock 0 150 2 minecraft:glass keep')
        }).then(function () {
            return command('execute in minecraft:overworld run tp @s 0.5 151 2.5 180 8')
        }).then(function () {
            return command('summon minecraft:villager 0.5 151 0.5 {NoAI:1b,NoGravity:1b,Tags:["' +
                PROBE_TAG + '"],VillagerData:{profession:"minecraft:nitwit"}}')
        }).then(function () {
            return page.waitForTimeout(1400)
        }).then(function () {
            stage = 'open-board'
            let hit = minecraft().hitResult
            check(hit != null && String(hit.getType()) === 'ENTITY', 'crosshair does not target the nitwit')
            return page.entity().interact(hit.getEntity().getId())
        }).then(function () {
            return waitUntil(function () {
                return screenName().endsWith('.ApricityScreen') && offerCount() === 5
            }, 40, 'ApricityUI bounty board did not show 5 offers')
        }).then(function () {
            let document = boardDocument()
            check(document != null, 'linked AUI document is null')
            verifyLayout(document)
            return page.waitForTimeout(800).then(function () {
                return page.screenshot().capture(screenshotPath('bounty-board-open'))
            }).then(function () {
                record('screenshot:bounty-board-open', screenshotPath('bounty-board-open'))
            })
        }).then(function () {
            stage = 'reroll'
            let oldToken = boardToken()
            check(oldToken !== '', 'board token is empty before reroll')
            boardDocument().getElementById('btn-reroll').click()
            return waitUntil(function () {
                return boardToken() !== oldToken && noticeText().indexOf('更换') >= 0 && offerCount() === 5
            }, 30, 'reroll did not refresh the board')
        }).then(function () {
            record('board:reroll', 'token updated after reroll, offers=' + offerCount())
        }).then(function () {
            stage = 'accept'
            let document = boardDocument()
            let offerName = String(document.querySelector('.bounty-offer-name').getTextContent())
            acceptedName = offerName
            document.querySelector('.bounty-accept').click()
            return waitUntil(function () {
                let active = activeBounty()
                return active != null && active.status === 'accepted' &&
                    contractCount() >= 1 && noticeText().indexOf('已接取悬赏') >= 0 &&
                    currentPanelText().indexOf(offerName) >= 0
            }, 30, 'accept did not grant the bounty contract')
        }).then(function () {
            let document = boardDocument()
            let active = activeBounty()
            check(String(document.querySelector('.bounty-current-name').getTextContent()) === acceptedName,
                'current panel name does not match accepted offer: ' + acceptedName)
            check(currentPanelText().indexOf('委托进行中') >= 0, 'current panel missing accepted status')
            let button = document.querySelector('.bounty-accept')
            check(button.isDisabled(), 'accept button should be disabled while a bounty is in progress')
            record('board:accept', 'id=' + active.id + ', contractCount=' + contractCount() +
                ', coords=' + active.x + ',' + active.y + ',' + active.z)
            return page.waitForTimeout(400).then(function () {
                return page.screenshot().capture(screenshotPath('bounty-board-accepted'))
            }).then(function () {
                record('screenshot:bounty-board-accepted', screenshotPath('bounty-board-accepted'))
            })
        }).then(function () {
            stage = 'abandon'
            boardDocument().getElementById('btn-abandon').click()
            return waitUntil(function () {
                return activeBounty() == null && noticeText().indexOf('放弃') >= 0 &&
                    currentPanelText().indexOf('当前没有进行中的委托') >= 0
            }, 30, 'abandon did not clear the active bounty')
        }).then(function () {
            record('board:abandon', 'active bounty cleared')
            return command('clear @s rainbow:bounty_contract', 500)
        }).then(function () {
            stage = 'accept-again'
            boardDocument().querySelector('.bounty-accept').click()
            return waitUntil(function () {
                let active = activeBounty()
                return active != null && active.status === 'accepted' && contractCount() >= 1
            }, 30, 'second accept failed after abandon')
        }).then(function () {
            let active = activeBounty()
            check(contractCount() === 1, 'expected exactly one contract after re-accept, got ' + contractCount())
            record('board:reaccept', 'id=' + active.id + ', coords=' + active.x + ',' + active.y + ',' + active.z)
        }).then(function () {
            stage = 'close-board'
            boardDocument().getElementById('btn-close').click()
            return waitUntil(function () {
                return minecraft().screen == null
            }, 20, 'close button did not close the ApricityUI board')
        }).then(function () {
            record('board:close', 'close button returned to the world')
        }).then(function () {
            stage = 'spawn-gateway'
            let active = activeBounty()
            check(active != null && active.status === 'accepted', 'no accepted bounty before teleport')
            return command('execute in ' + active.dimension + ' run tp @s ' +
                (active.x + 0.5) + ' ' + active.y + ' ' + (active.z + 0.5), 1400)
        }).then(function () {
            let slot = contractSlot()
            check(slot >= 0, 'contract item was not found in inventory')
            check(slot < 9, 'contract item is not in the hotbar: slot=' + slot)
            return page.inventory().selectHotbar(slot).then(function () {
                return page.inventory().use()
            })
        }).then(function () {
            return waitUntil(function () {
                let active = activeBounty()
                return active != null && active.status === 'spawned' && contractCount() === 0
            }, 40, 'contract right-click did not spawn the bounty gateway')
        }).then(function () {
            let active = activeBounty()
            record('contract:gateway', 'status=' + active.status + ', contractCount=' + contractCount() +
                ', coords=' + active.x + ',' + active.y + ',' + active.z)
        }).then(function () {
            stage = 'cleanup'
            let data = readNbt()
            data.remove('RainbowBountyActive')
            return command('execute in minecraft:overworld run tp @s 0.5 151 2.5 180 8', 600)
        }).then(function () {
            return command('clear @s')
        }).then(function () {
            return command('kill @e[tag=' + PROBE_TAG + ']')
        }).then(function () {
            return command('setblock 0 150 2 minecraft:air replace')
        }).then(function () {
            return command('kubejs errors')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'ApricityUI villager bounty board opened, rerolled, accepted, abandoned, closed and spawned its gateway')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('bounty-probe-started', 'PASS', 'isolated Playwright TestClient')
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
