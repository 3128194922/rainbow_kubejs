/*
 * Backroom shell block hunter-resistance probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-shell-*.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const shellProbeRunId = String(PlaywrightTest.runId())
    if (shellProbeRunId.indexOf('pwsp-backroom-shell-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-SHELL] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-SHELL] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture('test-results/backroom-shell-failure-' + shellProbeRunId + '.png').then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function ensureTestUnpaused() {
        try {
            let mc = Minecraft.getInstance()
            mc.options.pauseOnLostFocus = false
            if (mc.screen != null && String(mc.screen.getClass().getName()).indexOf('PauseScreen') >= 0) {
                mc.setScreen(null)
            }
        } catch (error) {
            console.error('[PW-SHELL] unpause error: ' + String(error))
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

    function runCommands(commands, index) {
        index = index || 0
        if (index >= commands.length) {
            return page.waitForTimeout(100)
        }
        let item = commands[index]
        let command = typeof item === 'string' ? item : item.cmd
        let delay = typeof item === 'string' ? 100 : item.delay
        stage = 'cmd:' + command
        return page.chat().command(command).then(function () {
            return page.waitForTimeout(delay == null ? 100 : delay)
        }).then(function () {
            return runCommands(commands, index + 1)
        })
    }

    function serverLevel(dimension) {
        let server = Minecraft.getInstance().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        for (let level of server.getAllLevels()) {
            if (String(level.dimension) === dimension) return level
        }
        throw new Error('missing dimension ' + dimension)
    }

    function blockId(level, x, y, z) {
        let state = level.getBlockState(new BlockPos(x, y, z))
        let forgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
        let key = forgeRegistries.BLOCKS.getKey(state.getBlock())
        return key == null ? '' : String(key)
    }

    function countBlock(level, x1, y1, z1, x2, y2, z2, targetId) {
        let count = 0
        for (let x = x1; x <= x2; x++) {
            for (let y = y1; y <= y2; y++) {
                for (let z = z1; z <= z2; z++) {
                    if (blockId(level, x, y, z) === targetId) count++
                }
            }
        }
        return count
    }

    function runScenario() {
        let oldBefore = 0
        let newBefore = 0
        let lanternBefore = 0
        let oldAfter = 0
        let newAfter = 0
        let lanternAfter = 0
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused()
            return runCommands([
                'gamerule mobGriefing true',
                'gamemode creative @s',
                'effect give @s minecraft:resistance 300 4',
                'fill -2 219 -2 4 226 4 minecraft:air',
                'fill 8 219 -2 14 226 4 minecraft:air',
                'fill 14 219 -2 20 226 4 minecraft:air',
                'fill 5 224 0 7 224 2 minecraft:stone',
                'fill -1 220 -1 3 220 3 minecraft:stone',
                'fill 9 220 -1 13 220 3 minecraft:stone',
                'fill 15 220 -1 19 220 3 minecraft:stone',
                'fill -1 221 -1 3 224 3 rainbow:bedrock_block',
                'fill 0 221 0 2 224 2 minecraft:air',
                'fill -1 225 -1 3 225 3 rainbow:bedrock_block',
                'fill 9 221 -1 13 224 3 rainbow:backroom_shell_block',
                'fill 10 221 0 12 224 2 minecraft:air',
                'fill 9 225 -1 13 225 3 rainbow:backroom_shell_block',
                'fill 15 221 -1 19 224 3 rainbow:bedrock_sea_lantern',
                'fill 16 221 0 18 224 2 minecraft:air',
                'fill 15 225 -1 19 225 3 rainbow:bedrock_sea_lantern',
                'tp @s 6.5 225 1.5 -90 20',
                'summon mutantmore:mutant_wither_skeleton 1.5 221 1.5 {PersistenceRequired:1b,Tags:["shell_probe_old"]}',
                'summon mutantmore:mutant_wither_skeleton 11.5 221 1.5 {PersistenceRequired:1b,Tags:["shell_probe_new"]}',
                'summon mutantmore:mutant_wither_skeleton 17.5 221 1.5 {PersistenceRequired:1b,Tags:["shell_probe_lantern"]}'
            ])
        }).then(function () {
            let level = serverLevel('minecraft:overworld')
            oldBefore = countBlock(level, -1, 221, -1, 3, 225, 3, 'rainbow:bedrock_block')
            newBefore = countBlock(level, 9, 221, -1, 13, 225, 3, 'rainbow:backroom_shell_block')
            lanternBefore = countBlock(level, 15, 221, -1, 19, 225, 3, 'rainbow:bedrock_sea_lantern')
            record('arena-before', JSON.stringify({
                oldBefore: oldBefore,
                newBefore: newBefore,
                lanternBefore: lanternBefore
            }))
            assertProbe(oldBefore === 89, 'old arena block count=' + oldBefore + ', expected 89')
            assertProbe(newBefore === 89, 'new arena block count=' + newBefore + ', expected 89')
            assertProbe(lanternBefore === 89, 'lantern arena block count=' + lanternBefore + ', expected 89')
            return page.waitForTimeout(1800)
        }).then(function () {
            return runCommands([
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_old,limit=1] 2 minecraft:generic',
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_new,limit=1] 2 minecraft:generic',
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_lantern,limit=1] 2 minecraft:generic'
            ])
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return runCommands([
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_old,limit=1] 2 minecraft:generic',
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_new,limit=1] 2 minecraft:generic',
                'damage @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_lantern,limit=1] 2 minecraft:generic'
            ])
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            let level = serverLevel('minecraft:overworld')
            oldAfter = countBlock(level, -1, 221, -1, 3, 225, 3, 'rainbow:bedrock_block')
            newAfter = countBlock(level, 9, 221, -1, 13, 225, 3, 'rainbow:backroom_shell_block')
            lanternAfter = countBlock(level, 15, 221, -1, 19, 225, 3, 'rainbow:bedrock_sea_lantern')
            record('arena-after', JSON.stringify({
                oldBefore: oldBefore,
                oldAfter: oldAfter,
                newBefore: newBefore,
                newAfter: newAfter,
                lanternBefore: lanternBefore,
                lanternAfter: lanternAfter
            }))
            assertProbe(oldAfter < oldBefore, 'old wall block was not broken by hunter; before=' + oldBefore + ', after=' + oldAfter)
            assertProbe(newAfter === newBefore, 'new shell block was broken by hunter; before=' + newBefore + ', after=' + newAfter)
            assertProbe(lanternAfter === lanternBefore, 'sea lantern block was broken by hunter; before=' + lanternBefore + ', after=' + lanternAfter)
            return page.screenshot().capture('test-results/backroom-shell-after-' + shellProbeRunId + '.png')
        }).then(function () {
            record('screenshot:backroom-shell-after', 'test-results/backroom-shell-after-' + shellProbeRunId + '.png')
            return runCommands([
                'kill @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_old]',
                'kill @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_new]',
                'kill @e[type=mutantmore:mutant_wither_skeleton,tag=shell_probe_lantern]',
                'fill -2 219 -2 4 226 4 minecraft:air',
                'fill 8 219 -2 14 226 4 minecraft:air',
                'fill 14 219 -2 20 226 4 minecraft:air',
                'gamemode survival @s'
            ])
        }).then(function () {
            PlaywrightTest.finish('PASS',
                'Hunter broke corridor wall rainbow:bedrock_block but could not break rainbow:backroom_shell_block or rainbow:bedrock_sea_lantern')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('shell-probe-started', 'PASS', 'isolated Playwright TestClient')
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
