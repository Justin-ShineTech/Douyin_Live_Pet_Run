# Windows 测试包复现说明
v0.4 免安装测试包的代码基线：0bd8f40897350179dbc1defaeffe9787c6c1a164。已生成包 `Morning_Grove_Pet_Run_Windows_Test_v0.4.zip`，38,229,782 bytes，SHA-256 `f76f1f1590bc2d85060e1b5b9e0d50ff37b49e6ed8f5c500fb06f43d4f88f48b`。旧包属于原 ChatGPT 账号私有 Library，无法跨账号直接访问；用户可自行下载/转交或者根据下面步骤重建。不将 Windows node.exe 或 ZIP 提交到 Git。

1. 在仓库使用 Node.js 24+：npm ci → npm run verify；dist/ 为生产 Vite 构建。
2. 从可信官方 Node.js 发行包获取 Windows x64 node.exe（v0.4 用 24.24.0）。复核官方 SHA-256/许可，不从未知网站下载、不关闭证书校验。
3. 在全新 staging 目录复制 dist/、packages/、services/、docs/、README.md；只复制必要运行时 node_modules/ws（其他前端依赖已打包），不复制 data/、.env、.git 或原账号文件。
4. 复制 scripts/windows/launcher.mjs 和 scripts/windows/Start_Game.cmd 至包根目录；将 node.exe 放在 runtime/node.exe。写最小 package.json：name morning-grove-pet-run-windows-test、version 与实际源码一致、private true、type module、Node >=24。
5. 收集 Node、ws、Phaser、React、ReactDOM、scheduler、eventemitter3 等随附许可文件至 licenses/。不要附带 CosyVoice 依赖、模型、私人参考声源或未授权素材。
6. 解压包中的 Start_Game.cmd 双击；默认 http://127.0.0.1:8765 ，/game 独立画面；保持启动窗口，Ctrl+C 结束。新版本请完整解压到新目录，不覆盖旧库。
7. 打包前测试使用临时 `MOCK_DB_PATH=:memory:` 直接启动 server.ts（launcher 正常启动时固定新解压路径 data/mock.sqlite）；检查 /api/state、/game、静态图集、模拟礼物、语音状态/降级；ZIP 校验及哈希；最后在目标 Windows 实机测 GPU、普通话/直播伴侣音频。原 v0.4 仅做了 Linux host Node 冒烟，不声称 Windows node.exe 已实际运行。
8. 记录 Git commit SHA、版本、文件校验及限制，勿上传私密测试数据库。可通过 GitHub Actions 的 Proposal demo (mock only) 手动运行相同 Mock 流程复现 MP4 及 QA，artifact 保留时间短。

普通开发无需免安装包：Windows 已有 Node 24 使用 README 的命令即可。
