(function () {
    // Iron's Artifice JS: 将所有内置枪械的原生配件槽统一限制为 1。
    const IRONS_ARTIFICE_JS_GUN_IDS = [
        'irons_artifice:flintlock',
        'irons_artifice:musket',
        'irons_artifice:blackpowder_revolver',
        'irons_artifice:six_shooter',
        'irons_artifice:blunderbuss',
        'irons_artifice:arquebus',
        'irons_artifice:clockwork_rifle'
    ]

    for (let index = 0; index < IRONS_ARTIFICE_JS_GUN_IDS.length; index++) {
        let gunId = IRONS_ARTIFICE_JS_GUN_IDS[index]
        try {
            IronArtificeJS.gun(gunId).setModifierSlots(1)
        } catch (error) {
            console.error('[IronsArtificeJS] 设置配件槽失败: ' + gunId + ' -> ' + error)
        }
    }
})()
