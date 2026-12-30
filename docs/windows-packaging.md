# Windows 测试包复现说明

## v0.5.2 EXE 测试包

在 Windows x64 的干净 Git 工作树上执行 `npm ci` 后，用下方命令打包。编译启动器使用 Windows .NET Framework 4.x 所带的 C# 编译器。目标机器需要 Windows x64、可用的 .NET Framework 4.x 和浏览器，Node.js 已随包提供。

归档结构为 `MorningGrove_0.5.2.zip` → `MorningGrove_0.5.2/Start_Game.exe`。包内 `RELEASE.json` 和 ZIP 外的 SHA-256 文件用于校验来源。把整个 ZIP 解压后运行 `Start_Game.exe`。主播台为 127.0.0.1:8765，独立画面为 `/game`。端口可通过 `PET_RUN_PORT` 指定，`PET_RUN_NO_BROWSER=1` 用于自动化测试。保持启动窗口，Ctrl+C 结束。

这是离线模拟包，EXE 只允许无参数启动。抖音直播伴侣调试时会传入房间凭证，需正式版客户端就绪后才可联调。真实 EXE 上传、版本审核和小魔盒发布按授权流程执行。 [玩法客户端包体要求](https://developer.open-douyin.com/docs/resource/zh-CN/interaction/jierushuoming/pingtaijichu/zipmanage)

## v0.5.1 构建和运行

测试包内含 Windows x64 Node.js、已编译前端、Mock 网关、运行时依赖与第三方许可证。构建前进入干净的 Git 工作树并执行 `npm ci`。下载 Node 24 的 `node-v…-win-x64.zip` 和同一版本的 `SHASUMS256.txt`。官方取包入口见 [Node.js 24.24.0](https://nodejs.org/en/blog/release/v24.24.0)。

```powershell
pwsh -File scripts/windows/package.ps1 -Destination $env:TEMP -NodeZip $nodeZip -NodeChecksums $officialChecksums
```

参数使用已下载文件的路径。脚本核对 Node 发行包校验值、运行测试并输出 ZIP、同名 SHA-256 文件及包内 `RELEASE.json`。将 ZIP 完整解压到新目录，双击 `Start_Game.cmd`。主播台默认在 127.0.0.1:8765，独立画面用 `/game`。测试多份解压包时可设置 `PET_RUN_PORT`，在关闭启动窗口前可持续访问。旧版本的本地数据库请另行备份和迁移。

实测包为 `Morning_Grove_Pet_Run_Windows_Test_v0.5.1.zip`，源码 `0a4eb46e505830661833b772a3d5168f1b2ff795`，44,245,704 bytes，SHA-256 `09617ea990be8c8106c8f12b7307a6e6337628a7f62f8abc1d208f3460942a16`。内置 Windows x64 Node 24.24.0，启动、试听、画面确认、匿名导出和解压目录内的重启恢复已在 Windows 11 实测。证据见 [检查点](checkpoint.md)。

## v0.4 历史记录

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
