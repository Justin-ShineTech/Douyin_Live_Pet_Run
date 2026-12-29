# 本地语音互动 · 实现与部署
## 当前已有
- 固定普通话文案 10 条：试听、入队、围巾、加油、开始、四段到达、完成。不播报原始评论、昵称、消费金额或付费催促。
- 服务器只在模拟 ACK（实际渲染后）后发出对应礼物话术；开始和路线进度依据游戏状态。每房间只允许一个已点击启用的浏览器窗口播放，切轮或断连清空语音。没有自动开启音频权限。
- 20 条有界客户端队列、优先级、15 秒有效期、同一模板 10 秒去重、句间隔 2 秒；漏播仅影响声音。当前没有动态昵称读取、多音色混音、音乐或正式履约。
- 本地服务固定在 127.0.0.1，无远程 TTS、无自动模型下载。游戏 HTTP 访问本地音频时只接受白名单片段 ID。服务内单次合成，固定片段在进程内缓存；不缓存个人信息。
- v0.5 结算时优先播完成语音，并丢弃待播的出发和途中进度播报。画面至少停留 4 秒。若当时有语音输出窗口，自动下一轮会在该窗口的完成播报结束、失败、清空、静音或断开后继续，等待上限为结算起 18 秒。手动「下一轮」即时切换。结算语音的播放回报只控制本地等待时间。
- v0.5.1 可独立打开环境声与动作音效，并调节音效音量。声音由取得语音输出权的窗口统一播放。主播台和独立画面共享同浏览器的音效设置，全局静音同时停止播报和音效。语音播放期间音效自动压低。多人同时跳跃时，跳跃和落地给领跑员配音效，团队庆祝音效在当前画面显示后触发。

## 最快试用（Windows）
1. Windows 设置 → 时间和语言 → 语音 / 语言和区域，确保已安装支持 **zh-CN 普通话的桌面 SAPI** 语音。Windows Narrator 自然声音不一定暴露给 SAPI；如无法试听，不表示游戏出错。
2. 正常启动游戏，点击「启用本页语音」→「试听」，查看状态。Windows PowerShell System.Speech 本地合成 WAV，优先可用普通话女声；若无该语音则尝试普通话其他声音。该后备音色不是 CosyVoice，自然度以目标机器试听为准。
3. 需要在独立直播窗口输出时，先关闭主播台语音，然后在 /game 右上角启用。只有一个窗口可以播放。主播台可调整音量、清空、静音。直播伴侣音频采集与回采需实际验证。

## 更高品质：本地 CosyVoice3
此仓库的桥接代码已实现，但**不包含模型权重、Python/CUDA 依赖、或授权参考声源**，并未在 RTX 5070 上运行验证。不要将任何未知来源声源用于公开直播。
- 官方项目 https://github.com/FunAudioLLM/CosyVoice ，先按照官方安装说明，在单独 Python 环境准备对应版本与本地已下载、校验过的模型目录。请记录实际安装版本/哈希、模型许可证、参考声源的使用权限。
- 选取自己拥有录音使用/合成授权的普通话成年声音；提供短 WAV 与精确匹配的转写文本。无需把声源上传任何平台。
- 在已安装 CosyVoice 的终端设置以下变量（PowerShell 示例；路径换为本机实际值）：
```powershell
$env:COSYVOICE_REPO = 'D:\CosyVoice'
$env:COSYVOICE_MODEL_DIR = 'D:\CosyVoice\pretrained_models\Fun-CosyVoice3-0.5B'
$env:COSYVOICE_REFERENCE_WAV = 'D:\private\authorized-voice.wav'
$env:COSYVOICE_REFERENCE_TEXT = '参考录音的准确转写'
$env:TTS_LOCAL_PORT = '50000'
python services/local-voice/cosyvoice_bridge.py
```
- 看到 bridge ready 后，在**另外一个**终端运行游戏：
```powershell
$env:TTS_COSYVOICE_ENABLED = '1'
$env:TTS_LOCAL_PORT = '50000'
npm start
```
  Windows 免安装包也可在设置变量后执行 Start_Game.cmd。默认不发起 CosyVoice 请求；启用后固定回环端口、6 秒合成超时，出错降级到 Windows SAPI；都不可用则保持无声继续跑步。冷启动、缓存与硬件性能必须实测，首次模型加载需在桥接进程中完成后再启用。
- 本地探针：GET http://127.0.0.1:50000/health；游戏状态：GET http://127.0.0.1:8765/api/voice/status；音频仅限 GET /api/voice/<白名单 clip>。
- 推理参考：CosyVoice3 官方 example.py 调用 AutoModel、inference_zero_shot 及 endofprompt 格式。本项目 Python bridge 语法已检查，真实模型加载、torchaudio 写 WAV、语速、GPU 兼容性需在安装环境再测。

## 测试、发行边界
- 单元测试采用人工构造的静音 WAV，检查并发、固定文案、缓存、失败降级；不是语音音质验收。
- 所有数据仍为 Mock，无真实礼物读取、真实官方 ACK、实物奖励、外部云 TTS。
- 音频服务停止不影响业务和渲染；触发高频事件时语音允许合并和过期，真实送礼效果仍需后续容量策略、可靠履约和平台授权。
