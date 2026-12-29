# 原创美术资产来源及状态

这些资产为本项目独立创作方向，经过用户选定 B 主角。生成自 ChatGPT ImageGen，原始概念板、转面稿、基础/围巾版跑步 GIF、森林概念背景均保留用于溯源，不使用参考直播画面或其音轨、角色、布局和音乐。

- source/characters/fox/v001：概念板和四视图；建模参考，不是已验证正交模型。
- previews：两套 8 帧 GIF；基础无围巾/薄荷围巾预合成。动画是预览，角色比例、脚底锚点及换装的模型级一致性未完全固定。
- source/maps/morning_grove/v001：原创森林跑道概念稿（竖屏），用于当前静态环境渲染。
- runtime/characters：每帧原始 440×440 GIF 统一缩放至 208×208 再固定扩展到 256×256，4×2 PNG 图集，由 ImageMagick coalesce/resize/montage 转换，不逐帧裁剪。
- runtime/maps：背景转换为 1080×1920 WebP。当前仅一个完整静态背景，未拆多图层和真实循环地图。

公开 GitHub 同步获用户确认；具体商用发布、第三方模型/语音及字体许可需另行核验。仓库暂无对外授权许可声明，不假定第三方可任意商用。

## v0.3 原创冒险全景
- runtime/maps/adventure_grove.webp、adventure_creek.webp、adventure_ridge.webp、adventure_cavern.webp、adventure_cloud.webp：五个独立 ImageGen 原创横幅全景，使用 ImageMagick WebP 压缩；完整生成原图已归档至 source/maps/adventure/v001/。这些不是第三方游戏贴图，不含任何现有角色、商标、文字或界面。
- 圆木、石头、植物、路线标识与连续地形由原创 Phaser Graphics 画法在世界坐标中渲染。远景与前景独立；尚非正式拆层素材。

## 长期素材归档
五张 ImageGen 原始横幅 PNG（1672×941）与运行时五张同名主题 WebP 一一对应，源图位于 source/maps/adventure/v001/adventure_{grove,creek,ridge,cavern,cloud}_panorama_v001.png。与运行时图像缩略图比对确认映射，供新账号继续原创地形分层、扩展地图时使用。不要把已有全景误当分层图或正式 3D 环境。原始角色四视图、8 帧 GIF 和原森林图也已在仓库保存。
