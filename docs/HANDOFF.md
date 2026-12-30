# 晨光森林跑团 · 长期项目记忆 / 开发交接
更新时间：2026-12-30（中国标准时间）。这是换 ChatGPT 账号、模型或 IDE 后的**唯一首读入口**，不是平台审核结果或商业许可声明。

## 0. 恢复工作的方法
- 仓库：Justin-ShineTech/Douyin_Live_Pet_Run（已授权公开源码与原创素材）。
- v0.5.2 开发在 `codex/v0.5-visual`，最新包体 SHA、测试和剩余事项见 [检查点](checkpoint.md)。`main` 的 v0.4 交接基线为 `ae8c7bc2301f6ffbef2eebd16907311de94039c3`。恢复工作时检查远端分支和最新提交。
- 阅读顺序：AGENTS.md（执行规则）→ 本文 → [decisions.md](decisions.md) → [checkpoint.md](checkpoint.md) → [roadmap.md](roadmap.md) → [platform-integration.md](platform-integration.md) → [development-plan.md](development-plan.md) / [art-bible.md](art-bible.md) / [audio-voice-spec.md](audio-voice-spec.md)。
- 在已有 Git 工作区从 main 同步；没有工作区：
  ```bash
  git clone https://github.com/Justin-ShineTech/Douyin_Live_Pet_Run.git
  cd Douyin_Live_Pet_Run
  npm ci
  npm run verify
  npm start
  ```
  Node.js 24+（此前使用 24.24.0）。主播台 http://127.0.0.1:8765 ，独立竖屏输出 http://127.0.0.1:8765/game ；正常 Phaser AUTO，兼容诊断加 `?renderer=canvas`。新账号没有原工作区、Library 文件、浏览器 Cookie 或平台登录状态是正常情况。
- 不重新建立项目、不复刻用户参考直播或游戏；已有技术和素材优先复用。如无法访问 GitHub 或安装依赖，如实说明，不宣称已同步。

## 1. 用户确认的产品方向
项目负责人是资深软件工程师，已确认按推荐方案执行一般开发决策，优先自主推进，重大外部事项再统一询问。直播机 Windows、RTX 5070 显卡、CPU 用户描述为 270K（具体型号/RAM 未核验）；抖音账号和开放平台玩法已经创建。
- 原创竖屏 1080×1920 萌宠群体冒险，既要能看到自己的昵称角色，也要真实沿广阔世界坐标跑动/自动越障，不接受原地踏步的循环演示。可参考通用平台冒险机制，不能复刻任何现有作品的角色、场景、关卡、音乐、界面、商标或特征性素材。
- B 方案已批准，暖铜橘、奶油色运动型狐狸「枫果」，薄荷围巾，2.5D 治愈软陶画风。v0.5.1 也提供原创兔子和云朵精灵。
- 真人主播引导活动，无人值守不是 MVP。免费弹幕即可完整参与，不设付费竞速、淘汰、抽奖、奖品、可变现道具或消费优势。礼物入队/换装/庆祝均固定确定性，严格依据平台实际授权和礼物映射，不能增加速度、里程或领跑优势。
- 本地优先、零额外付费默认、本地普通话女声（温暖活泼成年声音）；不自动调用外部 TTS、不自动下载模型/授权声音或付费购买。音效/音乐需为原创或经审查授权。
- 用户已确认公开代码及原创素材，但未授权公开真实账号信息、真实昵称、数据库、持久化认证、私人文件及飞书提交链接。

## 2. 目前已经做到
- v0.5.1 三种角色均有跑步、待机、跳跃、落地和庆祝图集，按同一脚底锚点和围巾位置导出。免费选择角色、指定领跑、匿名 QA 导出和断连后近期互动恢复已接入。SFX 可单独切换音量和开关，语音播放时音效降低。
- v0.5 首批完成五区域场景和编队改进。单人放大、密集编队昵称移到脚下、满队时固定优先展示领跑和近期互动成员。溪谷曲线水路、脚底对齐的木桥、分色路面及中景视差已在 Windows Chrome 的 Canvas 和 WebGL 浏览器画面中检查。
- 自动换轮预留完成播报窗口，最长 18 秒，手动换轮仍即时。Windows 普通话 SAPI 已能实际生成 WAV。完成播报等待、音频独占和礼物确认在浏览器用静音测试 WAV 验证。见 [本轮验收](checkpoint.md)。
- TypeScript / Node 24 / SQLite / React 19 / Phaser 3 / WebSocket / Vite。不是 Unity、Godot 或实时 3D。
- 仅本地 Mock：前端模拟加入、挥手、关注、点赞、礼物薄荷围巾/团队欢呼；满员也能触发场边展示，已识别的重复免费指令也有回应。围巾仅限模拟直播场次，游戏换轮保留；成员记录按中国时区自然月清空。回执分客户端收到、Phaser 实际渲染，SQLite 保存未确认效果供同场重启补显。
- 100 人逻辑容量，最多 16 可见，领跑和近期互动优先，同一人稳定 ID 不重复生成；每轮 5 区域、总 18000 逻辑像素、约 50 秒，领跑轮换。成员记录不按消费或里程排名。
- 5 区域为晨光林径、蘑菇溪谷、琥珀山野、萤光水晶洞和云端花原。使用真实世界坐标、连续镜头、分层场景、位移驱动步态和自动越障，包含木桥、踏石、岩阶、晶簇、云台等 8 种地形互动。
- 语音：v0.4 有本地 WAV adapter、固定文案、FIFO/优先级/合并/过期（20 条，15 秒时效，10 秒同模板合并）、礼物仅视觉 ACK 后感谢、一次仅一窗口播放、试听/音量/静音。Windows SAPI 普通话后备；CosyVoice3 Python bridge 已写但模型/权重/授权声音未部署，未实际试听，Linux CI 静音 WAV fixture 仅验证链路。
- 抖音官方提案：v0.3 实机演示已提交，最后确认「评估中」，见专门的 [平台交接](platform-integration.md)。不把 v0.4 本地增量误称为已提交的视频/已批准能力。

## 3. 代码及资产索引
| 模块 | 主要位置 | 责任 |
|---|---|---|
| 入口与主播台 | apps/game-client/main.tsx、styles.css | 9:16 预览、控制、Mock 按钮、语音面板 |
| 地图与渲染 | apps/game-client/adventure.ts、world-art.ts、scene.ts | 五区域、分层地图与地形、编队、镜头、可见效果 POST_RENDER 确认 |
| 声音客户端 | apps/game-client/voice.ts、sounds.ts | AudioContext、独占窗口、旧轮语音取消、环境与动作音效 |
| 实时协议 | packages/protocol/events.ts、realtime.ts | Mock 合同、事件及 ACK 消息 |
| 游戏规则 | packages/game-engine/engine.ts、renderer-ack.ts | SQLite、房间隔离、月与场次重置、去重、回合和两段确认 |
| 音频引擎 | packages/audio-engine/catalog.ts、queue.ts | 固定安全普通话、去重/优先/时效 |
| 网关 | services/live-gateway/server.ts、mock.ts | loopback HTTP/WS、tick、语音 owner/ACK gate |
| TTS | services/local-voice/provider.ts、cosyvoice_bridge.py | Windows SAPI/可选本地 CosyVoice bridge |
| 测试 | tests/*.test.ts、scripts/smoke-visual.cjs、scripts/smoke-voice.cjs、scripts/smoke-pets.cjs、scripts/soak-browser.cjs | 单测、HTTP/WS、竖屏、动作和音效、浏览器长时压测 |
| 美术 | assets/original/ASSETS.md、source/、previews/、runtime/ | 概念、转面、GIF、完整全景源图、现成预览图集 |

原始设计素材、运行时 PNG/WebP、原型 GIF 与原创音效 WAV 均位于仓库资产目录。当前角色是预合成二维图集。素材来源及导出方式见 [ASSETS.md](../assets/original/ASSETS.md)。

## 4. 验证与发布证据
- v0.5 的 Windows 本地验证和后续工作见 [最新检查点](checkpoint.md)。下面保留 v0.4 的基线证据。
- 代码：`npm run verify`，20/20 Node 单元/HTTP+WS 检查通过。
- GitHub Actions 运行 [52490013318](https://github.com/Justin-ShineTech/Douyin_Live_Pet_Run/actions/runs/52490013318)：v0.4 浏览器静音 WAV、独占、ACK gate，页面异常 0；65.07 秒 540×960 无音轨 H.264 实机录屏，5 区域结算，10/10 POST_RENDER Mock ACK。
- HTTP 内存库短时压力：100 人、10 并发，1100/1100 请求成功，P50 15.6 ms、P95 47.0 ms、max 101.4 ms。不含真实接口/图像 FPS/实际语音推理/长时压力。QA 摘要在 docs/qa/。
- Windows v0.4 测试包打包与 ZIP 校验、Linux host Node 启动冒烟通过；未在 Windows RTX 5070 实机测试。启动器/包装复现见 [windows-packaging.md](windows-packaging.md)。
- 原账号 Library 中保存了 v0.3 提案录屏、v0.4 演示和 Windows v0.4 ZIP。原账号私有文件不会因 GitHub 共享自动转至新账号；用户可自行下载并传给新账号。如未保留，源码/CI 工作流可重新构建。CI artifact 仅短期保存，不把其临时 URL 当长期下载地址。
- 当前游戏和语音仅本地模拟，不能据此宣称已上线或真实履约。

## 5. 接着做什么
下一次按 [审核底稿](review-materials.md) 核验软著、原玩法评估结果和官方权限，在 RTX 5070 直播机测试免安装包、直播伴侣竖屏和音频回采。CosyVoice3 需要本地模型及许可明确的音色。真实互动、礼物履约、平台账号和提交沿用 [平台交接](platform-integration.md) 的授权范围。完整状态见 [路线图](roadmap.md)。
每次完成：运行测试，检查实际画面/音频（若设备不可用标注）、补充 checkpoint 和对应文档、同步 GitHub。任何限额/切换账号都以已提交的仓库为交接点。不要用 "自动化全通过" 代替真实视觉、音质或授权验收。
