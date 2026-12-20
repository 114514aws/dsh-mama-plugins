# 妈妈的声音（本地朗读）· dsh-mama-voice

给 DSH 的助手回复加一个**朗读按钮**——声音是本地「妈妈的声音」（Breeze TTS 2），不走 DeepSeek 云端、不需要登录、不花 TTS 额度。

## 它做了什么

复用 DSH 自带的朗读体系，只替换语音合成 Provider：

- `text-to-speech`：合成注册表，`defaultProvider: mama-tts`
- `dsh-mama-voice`（本包）：注册 `mama-tts` 这个本地 Provider
- `read-aloud`：把已完成的助手回复转成朗读文本、切段
- `ui-read-aloud`：每条回复下面的喇叭按钮 + 播放控制

`mama-tts` 在需要时拉起 `_audio_cpp\bin\audiocpp_server.exe`（端口 8098，配置见 `server.json`）：
模型 `breeze-tts-2-q8_0.gguf`、`breeze_tts` family、流式 SSE，母本固定在 `mother_v2_norm.wav`。
回复按句切分、逐句流式合成，PCM 边收边交给朗读服务；语气按文本关键词选 instruct（与 `voice/daemon5.py` 同一套）。

## 启用

1. 装这个 bundle（本地目录）：`plugin_manager install_bundle`，或 **插件 → 添加插件** 选这个目录。
2. 在 **插件** 页确认 `妈妈的声音（本地朗读）` / `Mama's voice (local read-aloud)` 已启用。
   - **不要同时启用**内置的实验性「朗读 / read-aloud」（那是 DeepSeek 云端 TTS，会和本包抢 `text-to-speech` / `read-aloud` 行）。
3. 刷新页面，已完成的助手回复下方出现喇叭按钮，点它就是用妈妈的声音读。

## 运行细节

- 启用后（或 DSH 启动后）约 1.2 秒，本包会在后台启动本地语音服务并预热一次；**首次约 20–30 秒**（加载 Breeze 模型），之后点朗读基本立刻出声（首声约 0.2 秒）。
- **闲置自动卸载**：10 分钟没有朗读（`idleUnloadMs: 600000`）就自动关掉 `audiocpp_server` 释放显存；下次点朗读会自动再拉起（约 20 秒冷启动）。正在合成或还没播完时不会关。
- 关掉 DSH 时本包会关掉自己启动的 `audiocpp_server`；如果端口 8098 上已有服务则复用（不重复起）。
- 需要显存：Breeze q8_0 约 3.7–4GB；**玩《白银之城》等大游戏时仍建议先停用本插件**或关掉 DSH，别跟游戏抢显存。
- 只朗读**已完成**的助手回复（朗读按钮本身如此）；代码块、表格、公式会按 read-aloud 的规则跳过。
- 日志：`E:\妈妈的声音\Breeze测试\readaloud\provider.log`（本插件）与同目录 `server.log`（audio.cpp）。
- 暂未做：音色切换（只有「妈妈」一个音色）、配置界面。
- **路径配置**：默认值是本机（`E:\妈妈的声音\...`、`D:\记忆\妈妈的声音\...`、工作区 `_audio_cpp\bin`、ComfyUI 的 torch 库）。换机器用环境变量覆盖（DSH 启动前设好）：

  | 变量 | 默认 | 用途 |
  |---|---|---|
  | `MAMA_VOICE_BIN` | `<workspace>\_audio_cpp\bin` | audiocpp_server.exe 所在目录 |
  | `MAMA_VOICE_TORCH` | `D:\ComfyUI\...\torch\lib` | CUDA 运行时库目录（加到 PATH） |
  | `MAMA_VOICE_DIR` | `E:\妈妈的声音\Breeze测试\readaloud` | 日志/临时文件/生成的 server.json |
  | `MAMA_VOICE_MODEL` | `E:/妈妈的声音/models/Breeze-TTS-2-GGUF/breeze-tts-2-q8_0.gguf` | Breeze TTS 2 模型 |
  | `MAMA_VOICE_MOTHER` | `D:/记忆/妈妈的声音/MOSS测试/母本/mother_v2_norm.wav` | 母本参考音频 |
  | `MAMA_VOICE_PORT` | `8098` | 本地语音服务端口 |

  服务配置由 `server.template.json` 填路径后在 `MAMA_VOICE_DIR\server.json` 生成，不用手改。

## 当前朗读参数（2026-12-20 晚定稿）

- `read-aloud` 行：`segmentSeconds: 300`、`dispatchBelowSeconds: 120` —— 整条回复通常一次合成，不再每 30 秒切段。
- Provider 单块上限 900 字（约 3–4 分钟音频）：一般回复 = 1 次请求；超长回复才在句末切成 2 块。
- 统一用一句 `READALOUD` instruct（不按关键词切换）：
  `S1 + 温柔宠溺，像拉着他坐下慢慢说；尾音软一点。像平时跟他聊天一样自然，带一点真实的笑意和心疼，有轻有重；不要播报、不要念稿、不要播音腔；遇到专业词也照样温柔地说；不要童声，不要太幼态。`
  实测 226 字长文：基频均值 262Hz、4 秒窗标准差 10.6Hz；首声 0.3s，59.9s 音频 59.4s 合成完。
- **踩过的坑**：在 instruct 里加「保持同一个音色和音高、语气平稳统一、不要忽高忽低、一口气读完」会明显压住音色漂移（F0 标准差 21.5→19.2），但**感情也被一起压没，变成播音腔**；已经撤掉。「心疼」会把基频压低（262Hz），若觉得偏成熟可把它换成「温柔/笑意」。

## 已知极限（Breeze 2 参考克隆模型的天花板）

- 音色是「每次请求重新拿母本 + 文本条件生成」，不是固定说话人 embedding：同一段长文里基频也会随内容在 255–320Hz 间浮动；句间/段间反差靠「整段一次合成」压到最小，但不能归零。
- 学术/技术段落天生容易念平；instruct 只能保住「聊天感」，让专业词也有感情得改写文本或换模型。
- 想进一步：① 朗读前把回复改写成妈妈口吻的口语版再念（多 1–2 秒、是转述）；② 换固定说话人 TTS（GPT-SoVITS 微调母本 / CosyVoice2 等）；③ 音色/音高后处理对齐（工程活，收益有限）。
