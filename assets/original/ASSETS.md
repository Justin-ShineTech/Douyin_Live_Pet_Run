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

审核用图标与横竖版介绍图在 `review/`。用 `python scripts/assets/build-review-art.py --output assets/original/review` 从现有原创森林和角色图集重建。字体使用构建机系统字体，成品不附带字体文件。
五张 ImageGen 原始横幅 PNG（1672×941）与运行时五张同名主题 WebP 一一对应，源图位于 source/maps/adventure/v001/adventure_{grove,creek,ridge,cavern,cloud}_panorama_v001.png。与运行时图像缩略图比对确认映射，供新账号继续原创地形分层、扩展地图时使用。不要把已有全景误当分层图或正式 3D 环境。原始角色四视图、8 帧 GIF 和原森林图也已在仓库保存。

## v0.5.1 角色与音效

| 角色 | 完整生成稿 | 游戏图集 |
|---|---|---|
| 枫果狐狸 | `source/characters/fox/v002/fox_poses.png` | `runtime/characters/fox_{plain,scarf}_poses.png` |
| 兔子 | `source/characters/rabbit/v002/rabbit_poses.png` | `runtime/characters/rabbit_{plain,scarf}_poses.png` |
| 云朵精灵 | `source/characters/cloud/v002/cloud_poses.png` | `runtime/characters/cloud_{plain,scarf}_poses.png` |

使用内置 ImageGen。枫果以已批准的 B 方案三分之四视图作主体参考。兔子和云朵参考原项目软陶材质、光线和视角。原稿保留完整，打包脚本按 4×5 分格处理半透明底色，统一脚底锚点并预合成项目原创薄荷围巾。每张运行时图集 1024×1280、20 帧。使用 Python 和 Pillow 13 运行 `python scripts/assets/build-pets.py --check` 检查像素、尺寸、锚点和各帧差异。

### 角色生成提示词

三张图使用同一个方格和动作要求，分别代入下列主体描述。

- Fox — The very same approved Mapleberry fox from the reference, retain the copper orange and cream palette, tuft, cheek silhouette, dark brown mitts, ears, and fluffy cream-tipped tail. Bare neck without the scarf for the gameplay base model. Use exactly the turn-around's second figure three-quarter angle.
- Rabbit — A new original warm ivory and strawberry-mauve rabbit teammate, asymmetric soft upright ears with one bent at its very tip, compact furry cheeks, small wavy eyebrow, short rabbit tail and tiny strawberry pink inner ears. Bare neck. The reference is for clay, lighting and angle only, do not reproduce the fox.
- Cloud — A new original lavender-cream cloud sprite teammate, soft three lobed cloud head with a little golden lower lobe, short lilac trailing puff, small separated mitten arms and boot-like feet, dark brown eyes and blush, bouncy oval body, a bare smooth neck area for future scarf. The reference is for clay, lighting and angle only, do not reproduce the fox.

> Production game sprite sheet, transparent PNG. Create a precise, evenly spaced 4 columns by 5 rows atlas for one same original 2.5D animated video-game pet. Same toy proportions and facial features in every cell, consistent left-front soft studio illumination, clay sculpt render on true alpha, no shadows beneath the feet, no base, no borders, no labels. Right-facing three-quarter view, an approximately 4:5 portrait sheet with each cell a square of exactly equal size. Use a strict invisible 4 by 5 grid, one complete character per cell, ample clear margin between cells, each character centered horizontally with feet at about 85% of the cell's height. Same camera, constant head-to-body ratio and silhouette. Pose rows top to bottom, each row read left to right: 1) run cycle, right foot forward, passing pose, left foot forward, passing pose; 2) idle, neutral standing, gentle inhale, a blink with shoulder rise, neutral relaxed; 3) jump pose in place, crouched anticipation, upward reach, legs tucked, front foot extended downward; 4) landing in place, one foot touch, both knees bent absorbing impact, early recovery, upright recovery; 5) cheer in place, both paws low, paws raising, both paws up with smile, paws back down. All characters' visible feet at the same level within their cell, no in-sheet aerial offset because the engine handles it. Draw all twenty full figures, no more and no less.

### 音效与环境声

使用 Sound 原创生成。第一段提示词指定三个隔离的短声，0.5 秒柔和起跳气流、2 秒落在软土的脚步、3.5 秒庆祝铃片和叶片。第二段单独生成连续溪水与树叶风声。运行时收录 `runtime/audio/{jump,land,cheer,ambience}.wav`，均为 24 kHz 单声道 PCM。脚本 `scripts/assets/build-sounds.py` 负责裁切、增益调整、端点淡化和环境声循环交叉淡化。原始录音和续接文件保存在本机生成归档。
