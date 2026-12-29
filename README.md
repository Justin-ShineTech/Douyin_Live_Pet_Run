# 晨光森林跑团 · Morning Grove Pet Run

原创 2.5D 抖音互动跑团游戏。当前为 **v0.4 冒险与本地语音 MVP**：Phaser 3 场景 + React 主播台 + Node/TypeScript + SQLite + WebSocket。所有礼物事件都是 Mock，不连接真实抖音、不接触真实账号或交易。

## 接力开发 / 换账号

**先阅读 [长期交接入口 docs/HANDOFF.md](docs/HANDOFF.md)**。所有已确认决策、当前进度、平台限制、素材位置、下一步与测试证据均在仓库中。

## Windows 启动
要求 Node.js 24+（已在 Linux Node 24.24.0 上开发与验证；Windows 实机待测）。
```sh
npm ci
npm run build
npm start
```
打开 **http://127.0.0.1:8765** 主播台；点击「打开直播画面」或打开 **http://127.0.0.1:8765/game** 获取独立 9:16 游戏输出。端口可通过 PORT 环境变量设置。程序仅在本机 loopback 监听。

### 快速体验
1. 点击「弹幕加入」，昵称对应的原创枫果出现。
2. 点击「开始 / 继续」，角色沿真实世界坐标向右移动，镜头跟随，自动越过圆木与石头。五个连续区域（森林、溪谷、山野、水晶洞、云端花原），每区域 3600 逻辑像素，领跑员每区域轮换。
3. 点击「礼物 · 薄荷围巾」：模拟新成员加入或现有角色换装，再显示感谢反馈。确认标记只表示本地 mock 画面已渲染，不是抖音履约。
4. 点击「＋ 10 位测试成员」增加队伍人数。100 人为逻辑上限，当前可见约 16 名，近期互动优先展示。
5. 可暂停、开启下一轮、关闭自动下一轮。重启恢复 mock SQLite 状态；程序默认使用 data/mock.sqlite。本月记录与装扮按中国时区月初重置（仅本地 Mock）。备份、删除测试数据前请确认。

可通过 `?renderer=canvas` 强制 Phaser Canvas 渲染，用于兼容诊断。正常运行优先 Phaser AUTO/WebGL。此版本启动后仅模拟事件，没有真实礼物采集或无人直播。v0.4 提供可选本地语音。

## 验证
```sh
npm run verify
```
包含 TypeScript 类型检查、前端构建、Node 单元测试/本地 HTTP+WS 集成测试。浏览器端验收记录见 docs/checkpoint.md。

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

正式角色模型/独立配件图层/待机动画、正式地图及更多物种、CosyVoice 权重与实际推理部署、抖音获授权 Adapter、官方履约、Windows EXE、直播伴侣合成与平台审核仍需完成。不依赖付费竞赛；诚实、原创、测试与实况隔离。音效及音乐还未加入。

本地语音：在主播台点击「启用本页语音」和「试听」；默认 Windows 本地普通话 SAPI（需要安装中文语音），可选 CosyVoice3 bridge，单一输出窗口、声量及一键静音。具体配置见 [本地语音规范](docs/audio-voice-spec.md)。未安装可用语音时画面与互动仍正常运行。

### 玩法评估演示录制（纯 Mock）

`scripts/capture-proposal-demo.cjs` 在本机/CI 的 Chromium Canvas 画面中连续录制一整轮，使用独立、空白的内存数据库和虚构昵称，并检查所有演示互动的 renderer ACK。可通过 GitHub Actions 的 **Proposal demo (mock only)** 手动运行，成功后下载短期保留的 `proposal-demo` artifact（MP4 + 测试记录）。不连接真实直播，不使用密钥。
