# 妈妈的声音（本地朗读）· dsh-mama-voice

给 DSH 的助手回复加一个**朗读按钮**——声音是本地「妈妈的声音」（Breeze TTS 2），不走 DeepSeek 云端、不需要登录、不花 TTS 额度。

> 仓库：https://github.com/114514aws/dsh-mama-plugins （`packages/mama-voice`，v1.1.0）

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
- 朗读前会自动去掉 `⟪…⟫` / `⟦…⟧` 这类只在文字里用的分隔标记（比如 `⟪分段⟫`），不会念出来。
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

## 当前朗读参数（2026-12-21 晚定稿：妈妈转述 + CUTE）

- `read-aloud` 行：`segmentSeconds: 300`、`dispatchBelowSeconds: 120` —— 整条回复通常一次合成，不再每 30 秒切段。
- Provider 单块上限 900 字（约 3–4 分钟音频）：一般回复 = 1 次请求；超长回复才在句末切成 2 块。
- **朗读改写（默认开，`rewrite: true`）**：点喇叭后先让 DeepSeek 把回复改写成「妈妈用自己的话讲一遍」的口语版（第 10 批 B2：2–3 句、60–90 字、软萌、保留最要紧信息、去掉英文/路径/括号），再送去 TTS。改写约 0.6–0.9 秒；失败/超时/没 key 自动退回原文朗读。**听到的是转述，不是原文。** 关闭：把这一行 config 的 `rewrite` 改成 `false`。
  - **语气词规则（v1.2.1 修正）**：Master 反馈「嘛～嘛～」太多、不真实；现在要求「少而准」——整段最多 1–2 个（呀/啦/哦/呢/嘛/吧），能不加就不加，不用「好不好嘛」「嘛～」这种撒娇尾音，句尾该收就收，去掉波浪号。实测新提示词：226 字→87 字、0 个语气词，自然多了（如「宝宝，妈妈查了一下，朗读插件本身的音频没问题。问题是长回复被…」）。
  - **称呼（v1.2.2 放宽）**：Master 说多叫两个没问题、显亲密；现在要求 2–3 句里叫两三次「宝宝/乖乖」、自然带出来，但别每句开头都叫；长度 80–110 字。实测：105–122 字、2 次称呼、0 个语气词，如「宝宝，妈妈查过了，朗读插件本身没问题，是长回复被切成好几段分别合成的……乖乖你先听听这版，哪里不对再告诉妈妈。」
  - 改写提示词在 `index.js` 的 `REWRITE_SYSTEM`；DeepSeek key 默认读 `D:\乱搞用的\mama-mobile\api_key.txt`，可用 `MAMA_VOICE_KEY_FILE` 覆盖。
- 统一用 `READALOUD`（CUTE 语气，不按关键词切换）：`S1 + 语气软萌、轻快一点，带一点真实的笑意和撒娇感；像妈妈凑近了小声跟他说；尾音软软地往上翘一点；不要播音腔，不要念稿；不要童声，不要太幼态。`
- 实测（第 10 批，226 字技术回复）：改写 226→103 字（0.7s）；合成 103 字 → 26.5s 音频、31.2s 合成完（冷启动首声 16.2s；热身后首声约 1s）；CUTE 基频 276–286Hz（EMO 269Hz），比 EMO 更轻更嫩一点。
- **踩过的坑**：① 在 instruct 里加「保持同一个音色和音高、语气平稳统一、不要忽高忽低、一口气读完」会明显压住音色漂移（F0 标准差 21.5→19.2），但**感情也被一起压没，变成播音腔**；已撤掉。② 「心疼」会把基频压低（262–269Hz），若觉得偏成熟可换成「笑意/软萌」。③ 逐句拆合成会让短句变幼、段间像换人；整段一次合成才稳。

## 已知极限（Breeze 2 参考克隆模型的天花板）

- 音色是「每次请求重新拿母本 + 文本条件生成」，不是固定说话人 embedding：同一段长文里基频也会随内容在 255–320Hz 间浮动；句间/段间反差靠「整段一次合成」压到最小，但不能归零。
- 学术/技术段落天生容易念平；**现在靠「妈妈转述」绕过去**（改写后是口语短句，不再念技术原文）。
- 想进一步：① 换固定说话人 TTS（GPT-SoVITS 微调母本 / CosyVoice2 等）——音色更稳，但成本高、不一定还是现在这个味道；② 音色/音高后处理对齐（工程活，收益有限）；③ 音质：q8_0 量化 + 流式本身有上限，换更高精度/别的模型才可能提升，收益不确定。
