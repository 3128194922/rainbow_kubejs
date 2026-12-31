// 古圣头骨（rainbow:ancient_skull）债务结算实机探针（临时验证用）。
// 由 client_scripts/agent_test/ancient_skull_probe.js 在隔离桌面测试中调用。
// 验证：受击免疫并转为债务（12.55→12.5）、每 20 tick 结算、严格 10% 且一位小数向下截断、
// 按实际结算值扣债、截断为 0 时造成 0 伤害且债务不变。
(function () {
    let active = false
    let targetUuid = ''
    let phase = 0
    let tickCount = 0
    let phaseTicks = 0
    let lastDebt = 0
    let lastHealth = 0
    let phaseStartHealth = 0
    let phaseSettlements = 0
    let lastPayAge = -1
    let initialHealth = 0
    let attackHealth = 0
    let attackDebt = 0
    let attackApplied = false
    let phase1Count = 0
    let failures = []
    let stats = { phase1: [], phase2: [], phase3: [] }
    let armorBaselineHistory = []

    function round4(v) {
        return Math.round(v * 10000) / 10000
    }

    function trunc1(v) {
        if (!(v > 0)) return 0
        return Math.floor(v * 10 + 1e-6) / 10
    }

    function tell(player, msg) {
        try {
            player.tell(msg)
        } catch (e) {
            console.log('[skull_probe] tell failed: ' + e)
        }
    }

    function fail(player, msg) {
        failures.push(msg)
        console.log('[skull_probe] FAIL: ' + msg)
    }

    function currentStack(player) {
        return getCuriosItem(player, 'rainbow:ancient_skull')
    }

    function probeGetDebt(stack) {
        try {
            if (stack == null || stack.isEmpty()) return 0
            let nbt = stack.nbt
            if (nbt == null || !nbt.contains('AncientSkullDebt')) return 0
            return nbt.getFloat('AncientSkullDebt')
        } catch (e) {
            console.log('[skull_probe] read debt failed: ' + e)
            return 0
        }
    }

    function probeSetDebt(stack, debt) {
        try {
            if (stack == null || stack.isEmpty()) return
            let tag = stack.getOrCreateTag()
            if (debt <= 0.01) {
                tag.remove('AncientSkullDebt')
            } else {
                tag.putFloat('AncientSkullDebt', debt)
            }
        } catch (e) {
            console.log('[skull_probe] write debt failed: ' + e)
        }
    }

    function finishProbe(player) {
        active = false
        try {
            if (!(attackDebt == 12.5)) fail(player, 'incoming 12.55 truncation expected debt 12.5, got ' + round4(attackDebt))
            if (Math.abs(initialHealth - attackHealth) > 0.001) {
                fail(player, 'player took direct damage: hp ' + round4(initialHealth) + ' -> ' + round4(attackHealth))
            }
            if (phase1Count < 6) fail(player, 'phase1 settlements < 6: ' + phase1Count)
            let stack = currentStack(player)
            let endingDebt = stack == null ? -1 : probeGetDebt(stack)
            if (Math.abs(endingDebt - 0.9) > 0.001) fail(player, 'zero-damage phase debt changed to ' + round4(endingDebt))
            if (Math.abs(phaseStartHealth - player.getHealth()) > 0.001) {
                fail(player, 'zero-damage phase still hurt player: ' + round4(phaseStartHealth) + ' -> ' + round4(player.getHealth()))
            }
            let status = failures.length == 0 ? 'PASS' : 'FAIL'
            let detail = 'SKULL_PROBE_DONE ' + status +
                ' attackDebt=' + round4(attackDebt) +
                ' hp=' + round4(initialHealth) + '->' + round4(attackHealth) +
                ' applied=' + attackApplied +
                ' p1=' + stats.phase1.join(',') +
                ' p2=' + stats.phase2.join(',') +
                ' p3ticks=' + phaseTicks +
                ' endDebt=' + round4(endingDebt)
            console.log('[skull_probe] ' + detail)
            if (failures.length > 0) console.log('[skull_probe] failures=' + failures.join('; '))
            tell(player, detail.length > 240 ? detail.substring(0, 240) : detail)
        } catch (e) {
            console.log('[skull_probe] finish error: ' + e)
            tell(player, 'SKULL_PROBE_DONE FAIL finish-error ' + e)
        }
    }

    function checkSettlement(player, previousDebt, newDebt, previousHealth, newHealth, settlementAge) {
        let payment = round4(previousDebt - newDebt)
        let hpLoss = round4(previousHealth - newHealth)
        let previousTenths = Math.round(previousDebt * 10)
        let expectedPaymentTenths = Math.floor(previousTenths / 10)
        let expectedPayment = expectedPaymentTenths / 10
        let expectedDebt = (previousTenths - expectedPaymentTenths) / 10
        if (Math.abs(payment - expectedPayment) > 0.011) {
            fail(player, 'pay ' + payment + ' != expected ' + expectedPayment + ' (debt ' + round4(previousDebt) + ')')
        }
        if (Math.abs(newDebt - expectedDebt) > 0.011) {
            fail(player, 'debt ' + newDebt + ' != expected ' + expectedDebt + ' after paying ' + payment)
        }
        if (Math.abs(hpLoss - payment) > 0.05) {
            fail(player, 'hpLoss ' + hpLoss + ' != payment ' + payment)
        }
        if (lastPayAge >= 0 && (settlementAge - lastPayAge) != 20) {
            fail(player, 'settlement interval ' + (settlementAge - lastPayAge) + ' != 20')
        }
        lastPayAge = settlementAge
        console.log('[skull_probe] settle phase=' + phase + ' age=' + settlementAge +
            ' debt=' + round4(previousDebt) + '->' + round4(newDebt) +
            ' payment=' + payment + ' hp=' + round4(previousHealth) + '->' + round4(newHealth))
        return payment
    }

    function runBaseline(player) {
        player.setHealth(player.getMaxHealth())
        try { player.setAbsorptionAmount(0) } catch (e) { }
        player.invulnerableTime = 0
        let before = player.getHealth()
        let applied = player.attack(player.damageSources().generic(), 12.55)
        let after = player.getHealth()
        let damage = before - after
        armorBaselineHistory.push(damage)
        player.setHealth(player.getMaxHealth())
        player.invulnerableTime = 0
        console.log('[skull_probe] baseline applied=' + applied + ' hp=' + round4(before) + '->' + round4(after) +
            ' damage=' + round4(damage) + ' history=' + armorBaselineHistory.map(round4).join(','))
        tell(player, 'SKULL_PROBE_BASELINE damage=' + round4(damage))
    }

    function runArmorCheck(player) {
        let stack = currentStack(player)
        if (stack == null) {
            tell(player, 'SKULL_PROBE_CHECK FAIL no-skull-equipped')
            return
        }
        probeSetDebt(stack, 0)
        player.setHealth(player.getMaxHealth())
        try { player.setAbsorptionAmount(0) } catch (e) { }
        player.invulnerableTime = 0
        let before = player.getHealth()
        let applied = player.attack(player.damageSources().generic(), 12.55)
        let after = player.getHealth()
        let debt = probeGetDebt(stack)
        let baseline = armorBaselineHistory.length == 0 ? -1 : armorBaselineHistory[armorBaselineHistory.length - 1]
        let expected = baseline > 0 ? trunc1(baseline) : -1
        let ok = applied && Math.abs(before - after) < 0.001 && baseline > 0.1 && baseline < 12.0 &&
            armorBaselineHistory[0] < 12.0 && Math.abs(debt - expected) <= 0.011 && debt > 0
        if (armorBaselineHistory.length >= 2) {
            let prev = armorBaselineHistory[armorBaselineHistory.length - 2]
            if (!(baseline < prev - 0.001)) {
                ok = false
                console.log('[skull_probe] defense baseline did not decrease: ' + round4(prev) + ' -> ' + round4(baseline))
            }
        }
        console.log('[skull_probe] armorCheck ' + (ok ? 'PASS' : 'FAIL') + ' baseline=' + round4(baseline) +
            ' debt=' + round4(debt) + ' expected=' + round4(expected) + ' hp=' + round4(before) + '->' + round4(after))
        tell(player, 'SKULL_PROBE_CHECK ' + (ok ? 'PASS' : 'FAIL') + ' baseline=' + round4(baseline) +
            ' debt=' + round4(debt) + ' expected=' + round4(expected) + ' hp=' + round4(before) + '->' + round4(after))
    }

    ServerEvents.commandRegistry(event => {
        const { commands: Commands } = event
        event.register(Commands.literal('skull_debt_probe')
            .requires(source => source.hasPermission(0))
            .then(Commands.literal('baseline').executes(ctx => {
                try {
                    runBaseline(ctx.source.playerOrException)
                    return 1
                } catch (e) {
                    console.log('[skull_probe] baseline error: ' + e)
                    return 0
                }
            }))
            .then(Commands.literal('check').executes(ctx => {
                try {
                    runArmorCheck(ctx.source.playerOrException)
                    return 1
                } catch (e) {
                    console.log('[skull_probe] check error: ' + e)
                    return 0
                }
            }))
            .executes(ctx => {
            try {
                let player = ctx.source.playerOrException
                let stack = currentStack(player)
                if (stack == null) {
                    tell(player, 'SKULL_PROBE_DONE FAIL no-skull-equipped')
                    return 0
                }
                active = false
                failures = []
                stats = { phase1: [], phase2: [], phase3: [] }
                phase = 1
                tickCount = 0
                phaseTicks = 0
                phaseSettlements = 0
                phase1Count = 0
                lastPayAge = -1
                targetUuid = String(player.getUuid())
                probeSetDebt(stack, 0)
                player.removeAllEffects()
                try {
                    player.setAbsorptionAmount(0)
                } catch (e) {
                    console.log('[skull_probe] clear absorption failed: ' + e)
                }
                player.setHealth(player.getMaxHealth())
                player.invulnerableTime = 0
                initialHealth = player.getHealth()
                lastDebt = 0
                lastHealth = initialHealth

                attackApplied = player.attack(player.damageSources().generic(), 12.55)
                attackHealth = player.getHealth()
                attackDebt = probeGetDebt(stack)
                lastDebt = attackDebt
                lastHealth = attackHealth
                if (attackDebt > 0) {
                    lastPayAge = -1
                }
                console.log('[skull_probe] attack applied=' + attackApplied + ' age=' + player.age +
                    ' hp=' + round4(initialHealth) + '->' + round4(attackHealth) + ' debt=' + round4(attackDebt))
                tell(player, 'SKULL_PROBE_STARTED debt=' + round4(attackDebt) + ' hp=' + round4(attackHealth))
                active = true
                return 1
            } catch (e) {
                console.log('[skull_probe] start error: ' + e)
                try {
                    ctx.source.playerOrException.tell('SKULL_PROBE_DONE FAIL start-error ' + e)
                } catch (ignored) {
                }
                return 0
            }
        }))
    })

    PlayerEvents.tick(event => {
        if (!active) return
        try {
            let player = event.player
            if (player == null) return
            if (String(player.getUuid()) != targetUuid) return
            tickCount++
            phaseTicks++
            let stack = currentStack(player)
            if (stack == null) {
                fail(player, 'skull disappeared at phase ' + phase)
                finishProbe(player)
                return
            }
            let debt = probeGetDebt(stack)
            let health = player.getHealth()

            if (phase == 1) {
                if (Math.abs(debt - lastDebt) > 0.0001 || Math.abs(health - lastHealth) > 0.0001) {
                    if (debt < lastDebt - 0.0001) {
                        let payment = checkSettlement(player, lastDebt, debt, lastHealth, health, player.age)
                        stats.phase1.push(round4(payment))
                        phase1Count++
                        phaseSettlements++
                    } else if (debt > lastDebt + 0.0001) {
                        fail(player, 'debt increased ' + round4(lastDebt) + '->' + round4(debt))
                    }
                }
                if (phaseSettlements >= 6) {
                    // 进入阶段2：直接写入 1.5 债务，验证 10%=0.15 截断为 0.1（而非四舍五入 0.2）
                    probeSetDebt(stack, 1.5)
                    lastDebt = 1.5
                    lastHealth = player.getHealth()
                    phaseStartHealth = lastHealth
                    phase = 2
                    phaseTicks = 0
                    phaseSettlements = 0
                    lastPayAge = -1
                    console.log('[skull_probe] phase2 start age=' + player.age + ' debt=1.5 hp=' + round4(lastHealth))
                } else if (phaseTicks >= 170) {
                    fail(player, 'phase1 timeout, settlements=' + phaseSettlements + ' debt=' + round4(debt))
                    finishProbe(player)
                }
                lastDebt = probeGetDebt(stack)
                lastHealth = health
                return
            }

            if (phase == 2) {
                if (Math.abs(debt - lastDebt) > 0.0001 || Math.abs(health - lastHealth) > 0.0001) {
                    if (debt < lastDebt - 0.0001) {
                        let payment = checkSettlement(player, lastDebt, debt, lastHealth, health, player.age)
                        stats.phase2.push(round4(payment))
                        phaseSettlements++
                    } else if (debt > lastDebt + 0.0001) {
                        fail(player, 'phase2 debt increased ' + round4(lastDebt) + '->' + round4(debt))
                    }
                }
                if (phaseSettlements >= 2) {
                    // 进入阶段3：写入 0.9 债务，10%=0.09 截断为 0，应 0 伤害且债务不变
                    probeSetDebt(stack, 0.9)
                    lastDebt = 0.9
                    lastHealth = player.getHealth()
                    phaseStartHealth = lastHealth
                    phase = 3
                    phaseTicks = 0
                    phaseSettlements = 0
                    lastPayAge = -1
                    console.log('[skull_probe] phase3 start age=' + player.age + ' debt=0.9 hp=' + round4(lastHealth))
                } else if (phaseTicks >= 80) {
                    fail(player, 'phase2 timeout, settlements=' + phaseSettlements + ' debt=' + round4(debt))
                    finishProbe(player)
                }
                lastDebt = probeGetDebt(stack)
                lastHealth = health
                return
            }

            if (phase == 3) {
                // 等待足够覆盖两次结算周期；期间不应扣血或扣债
                if (Math.abs(health - lastHealth) > 0.0001) {
                    fail(player, 'phase3 unexpected health change ' + round4(lastHealth) + '->' + round4(health))
                }
                if (Math.abs(debt - 0.9) > 0.001) {
                    fail(player, 'phase3 unexpected debt change 0.9->' + round4(debt))
                }
                lastDebt = debt
                lastHealth = health
                if (phaseTicks >= 45) {
                    finishProbe(player)
                }
            }
        } catch (e) {
            active = false
            console.log('[skull_probe] tick error: ' + e)
        }
    })
})()
