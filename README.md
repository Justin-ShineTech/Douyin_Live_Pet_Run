# 晨光森林跑团 · Morning Grove Pet Run

原创 2.5D 抖音互动跑团游戏。**v0.5.2** 支持三种免费角色、五区域冒险、满员互动和断线补显。项目使用 Phaser 3、React、Node/TypeScript、SQLite 和 WebSocket。互动事件来自本地 Mock。

## 接力开发 / 换账号

**先阅读 [长期交接入口 docs/HANDOFF.md](docs/HANDOFF.md)**。所有已确认决策、当前进度、平台限制、素材位置、下一步与测试证据均在仓库中。

## Windows 启动
要求 Node.js 24+。v0.5 已在 Windows Node 26.13.0 上验证。RTX 5070 直播机与直播伴侣验收待做。
```sh
npm ci
npm run build
npm start
```
打开 **http://127.0.0.1:8765** 主播台；点击「打开直播画面」或打开 **http://127.0.0.1:8765/game** 获取独立 9:16 游戏输出。端口可通过 PORT 环境变量设置。程序仅在本机 loopback 监听。

### 快速体验
1. 在主播台点击「弹幕加入」，或选择「狐狸」「兔子」「云朵」免费入队。已入队成员切换角色时保留围巾和跑团记录。
2. 点击「开始 / 继续」，队伍沿五个连续区域前进。镜头跟随真实世界坐标，角色自动经过木桥、踏石、岩阶、晶簇及云台。每区域 3600 逻辑像素，领跑员每区域轮换。
3. 点击「礼物 · 薄荷围巾」模拟入队和换装。满员时，队外的送礼者会点亮围巾展示或团队欢呼。互动日志记录模拟事件是否已经在画面显示。
4. 点击「＋ 10 位测试成员」增加队伍人数。队伍最多 100 人，画面同时展示最多 16 人。领跑员和刚互动的成员优先展示。
5. 主播可指定领跑、暂停、开启下一轮、关闭自动下一轮。围巾本场有效，主播可结束本场并开启新场。成员记录按中国标准时间月初清空。重启恢复本地场次和偏好，默认使用 `data/mock.sqlite`。
6. 在互动日志旁可导出匿名 QA 汇总。前台直播画面优先接收互动，单开主播台时由前台预览接收。未显示互动在同一场内可从 SQLite 恢复，最长等待 5 分钟。

可通过 `?renderer=canvas` 强制 Phaser Canvas 渲染，用于兼容诊断。默认使用 Phaser AUTO。

## 验证
```sh
npm run verify
```
包含 TypeScript 类型检查、前端构建、Node 单元测试和本地 HTTP+WS 集成测试。浏览器验收及运行命令见 [检查点](docs/checkpoint.md)。

## 目录
- docs/decisions.md：批准的产品决策与外部待确认项
- docs/development-plan.md / docs/art-bible.md：原开发计划及美术规范
- docs/checkpoint.md：进展、测试、已知限制及下一步
- packages/protocol/ / packages/game-engine/：内部 Mock 合同、事务业务核心
- services/live-gateway/：本地 HTTP、WS、自动 tick 及 Mock 事件
- apps/game-client/：Phaser 游戏、React 主播台与独立输出
- assets/original/：AI 原创概念稿、动画预览和经过固定网格打包的原型素材
- scripts/assets/build-preview.sh：ImageMagick 预览素材可重复格式转换（无需运行即可使用已提交的 runtime）
- tests/：业务、事件、路线几何与实时接口测试

角色和围巾使用预合成图集。Windows 免安装测试包内含本地 Node.js 运行时。见 [Windows 打包与验收](docs/windows-packaging.md)。CosyVoice3 实际部署、直播伴侣回采和正式平台接入还需单独验收。

审核准备见 [抖音审核材料底稿](docs/review-materials.md)。

在主播台点击「启用本页语音」和「试听」可试用 Windows 普通话 SAPI，也可配置 CosyVoice3 bridge。环境声和跳跃、落地、庆祝音效有独立开关与音量。自动下一轮为完成播报留出最多 18 秒。见 [本地声音规范](docs/audio-voice-spec.md)。

### 玩法评估演示录制（纯 Mock）

`scripts/capture-proposal-demo.cjs` 在本机/CI 的 Chromium Canvas 画面中连续录制一整轮，使用独立、空白的内存数据库和虚构昵称，并检查所有演示互动的 renderer ACK。可通过 GitHub Actions 的 **Proposal demo (mock only)** 手动运行，成功后下载短期保留的 `proposal-demo` artifact（MP4 + 测试记录）。不连接真实直播，不使用密钥。
