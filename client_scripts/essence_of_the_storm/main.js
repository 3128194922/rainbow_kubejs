// priority: 500
// ==========================================
// 🌪️ 风暴精华 Curios 渲染
// 物品佩戴在 head 栏时渲染在玩家头部后方，并跟随 netHeadYaw / headPitch。
// 偏移方向参考同文件目录外的墨镜渲染：负 Z 为面部前方，正 Z 为脑后。
// ==========================================

CuriosJSEvents.registerRenderer(event => {
    event.register(
        'cataclysm:essence_of_the_storm',
        context => {
            try {
                let {
                    stack,
                    slotContext,
                    matrixStack,
                    renderTypeBuffer,
                    light,
                    netHeadYaw,
                    headPitch
                } = context

                let { modelManager } = Client
                let entity = slotContext.entity()
                let model = modelManager.getModel(new ModelResourceLocation(stack.id, 'inventory'))

                matrixStack.pushPose()
                try {
                    CuriosRenderer.translateIfSneaking(matrixStack, entity)
                    matrixStack.mulPose(new Quaternionf().rotateZ(JavaMath.toRadians(180)))
                    matrixStack.mulPose(RotationAxis.YP.deg(-netHeadYaw))
                    matrixStack.mulPose(RotationAxis.XP.deg(-headPitch))
                    // 放在头部后方；Y 偏移沿用现有头部饰品基准
                    matrixStack.translate(0, -0.4, 0.65)
                    matrixStack.scale(0.9, 0.9, 0.9)

                    Client.itemRenderer.render(
                        stack,
                        'head',
                        false,
                        matrixStack,
                        renderTypeBuffer,
                        light,
                        OverlayTexture.NO_OVERLAY,
                        model
                    )
                } finally {
                    matrixStack.popPose()
                }
            } catch (e) {
                console.error('[风暴精华] Curios 渲染失败: ' + e)
            }
        }
    )
})
