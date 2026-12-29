# 晨光森林跑团 · Morning Grove Pet Run

原创 2.5D 抖音互动跑团游戏。**v0.5 首批增量**改进了竖屏编队、五区域路线和结算语音。项目使用 Phaser 3、React、Node/TypeScript、SQLite 和 WebSocket。互动事件来自本地 Mock。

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
1. 点击「弹幕加入」，昵称对应的原创枫果出现。
2. 点击「开始 / 继续」，队伍沿五个连续区域前进。镜头跟随真实世界坐标，角色自动经过木桥、踏石、岩阶、晶簇及云台。每区域 3600 逻辑像素，领跑员每区域轮换。
3. 点击「礼物 · 薄荷围巾」：模拟新成员加入或现有角色换装，再显示感谢反馈。确认标记只表示本地 mock 画面已渲染，不是抖音履约。
4. 点击「＋ 10 位测试成员」增加队伍人数。队伍最多 100 人，画面同时展示最多 16 人。领跑员和刚互动的成员优先展示。
5. 可暂停、开启下一轮、关闭自动下一轮。重启恢复 mock SQLite 状态；程序默认使用 data/mock.sqlite。本月记录与装扮按中国时区月初重置（仅本地 Mock）。备份、删除测试数据前请确认。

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

正式角色模型/独立配件图层/待机动画、正式地图及更多物种、CosyVoice 权重与实际推理部署、抖音获授权 Adapter、官方履约、Windows EXE、直播伴侣合成与平台审核仍需完成。不依赖付费竞赛；诚实、原创、测试与实况隔离。音效及音乐还未加入。

在主播台点击「启用本页语音」和「试听」可试用本地语音。默认使用 Windows 普通话 SAPI，可选 CosyVoice3 bridge。自动开启下一轮时会给完成播报留出时间，本轮结算等待最多 18 秒。配置及降级见 [本地语音规范](docs/audio-voice-spec.md)。

### 玩法评估演示录制（纯 Mock）

`scripts/capture-proposal-demo.cjs` 在本机/CI 的 Chromium Canvas 画面中连续录制一整轮，使用独立、空白的内存数据库和虚构昵称，并检查所有演示互动的 renderer ACK。可通过 GitHub Actions 的 **Proposal demo (mock only)** 手动运行，成功后下载短期保留的 `proposal-demo` artifact（MP4 + 测试记录）。不连接真实直播，不使用密钥。
