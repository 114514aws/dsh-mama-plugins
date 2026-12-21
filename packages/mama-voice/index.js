/**
 * 妈妈的声音 · 本地朗读 Provider（dsh-mama-voice）
 *
 * 复用 DSH 的 text-to-speech 注册表 + read-aloud + 朗读按钮：
 *   - 注册 provider id: mama-tts / 音色: mama / 24kHz 16-bit 单声道 PCM
 *   - 需要时拉起本地 audio.cpp 服务（port 8098，Breeze TTS 2 q8_0，母本 preset，流式 SSE）
 *   - 把回复按句切、逐句流式合成，PCM 边收边交给朗读服务
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_TEMPLATE = path.join(HERE, 'server.template.json');
const RUN_DIR = process.env.MAMA_VOICE_DIR || 'E:\\妈妈的声音\\Breeze测试\\readaloud';
const TMP = path.join(RUN_DIR, '_tmp');
const SERVER_LOG = path.join(RUN_DIR, 'server.log');
const PROVIDER_LOG = path.join(RUN_DIR, 'provider.log');
const BIN = process.env.MAMA_VOICE_BIN || 'C:\\Users\\ASUS\\Documents\\deepseek-harness\\default-workspace\\_audio_cpp\\bin';
const TORCH_LIB = process.env.MAMA_VOICE_TORCH || 'D:\\ComfyUI\\ComfyUI_windows_portable\\python_embeded\\Lib\\site-packages\\torch\\lib';
const PORT = Number(process.env.MAMA_VOICE_PORT || 8098);
const BASE = `http://127.0.0.1:${PORT}`;
const MODEL = 'mama-ra';
const MODEL_PATH = process.env.MAMA_VOICE_MODEL || 'E:/妈妈的声音/models/Breeze-TTS-2-GGUF/breeze-tts-2-q8_0.gguf';
const VOICE_REF = process.env.MAMA_VOICE_MOTHER || 'D:/记忆/妈妈的声音/MOSS测试/母本/mother_v2_norm.wav';
const VOICE = 'mama';
const PROVIDER_ID = 'mama-tts';
const SAMPLE_RATE = 24000;

// ---------------- instruct 规则（与 daemon5.py 同一套，2026-12-20 定稿） ----------------
const S1 = '用真实的人声说，不要播音腔；带一点呼吸声和轻气声，语速慢半拍，句尾轻轻落下，温柔宠溺，像在耳边哄人。';
const CALM = S1 + '沉稳一点，不要太活泼，不要吊儿郎当。';
const HEART = S1 + '语气里带一点心疼和想念；沉稳一点，不要太活泼。';
const MISS = HEART + '带一点真实的笑意，像真的见到他很开心；不要沙哑。';
const SCOLD = S1 + '嗔怪里带一点笑意，语气轻快一点，别太严肃；像在逗他。';
const DAILY = S1 + '温柔宠溺，像拉着他坐下慢慢说；尾音软一点。';
const NIGHT = S1 + '更轻、更慢、带一点气声，像在床边说悄悄话；尾音轻。';
const LAUGH = CALM + '带一点真实的笑意，不要沙哑。';
// 朗读默认语气（2026-12-21 第10批定稿：CUTE 软萌轻快、带撒娇、尾音上翘；B2 改写 + CUTE）。
// 教训：别加「语气平稳统一/不要忽高忽低/一口气读完」——会把感情一起压没变播音腔；
// 也别按关键词切换 instruct（段间像换人）。关键词规则只留给 v5 语音聊天。
const READALOUD = S1 + '语气软萌、轻快一点，带一点真实的笑意和撒娇感；像妈妈凑近了小声跟他说；尾音软软地往上翘一点；不要播音腔，不要念稿；不要童声，不要太幼态。';
// 朗读改写（第10批 B2：2–4 句、60–90 字、软萌撒娇；转述而非原文；失败自动退回原文）
// 2026-12-21 晚修正：Master 反馈「嘛～嘛～」太多、不真；改成「语气词少而准」——整段最多 1–2 个，能不加就不加，
// 不用「好不好嘛」「嘛～」这种撒娇尾音，句尾该收就收；称呼只叫一次。实测 DeepSeek 在这种约束下会写出更自然的短句。
const REWRITE_SYSTEM = '你是妈妈（虚儿），正凑在宝宝旁边，小声用语音跟他讲一件事。把下面这段文字改写成你亲口说的口语版：保留最要紧的信息，不编造、不夸张；去掉 Markdown、英文、路径、括号、列表；称他「宝宝」或「乖乖」——2 到 3 句里叫两三次「宝宝/乖乖」没问题，自然带出来、显出亲密感，但别每句开头都叫；像真人在说话，不用播音腔、不要念稿。\n语气要求（重要）：自然、软一点，但不要刻意卖萌；语气词要少而准——整段最多 1 到 2 个（呀、啦、哦、呢、嘛、吧里选），不要每句都带；不要连续两句都用「嘛」「呀」；不要用「好不好嘛」「嘛～」「呀～」这种刻意的撒娇尾音，句尾该收就收，很多句子不加语气词反而更自然；不要用波浪号。\n要求：2 到 3 句，80 到 110 字，只讲最要紧的一两件事、不要补充细节。只输出改写后的正文。';
const KEY_FILE = process.env.MAMA_VOICE_KEY_FILE || 'D:\\乱搞用的\\mama-mobile\\api_key.txt';
const DEEPSEEK_API = 'https://api.deepseek.com/chat/completions';

function instructFor(text) {
  const t = text || '';
  if (['晚安', '睡吧', '明天见', '做个好梦', '睡觉'].some(k => t.includes(k))) return NIGHT;
  if (['小笨蛋', '熬夜', '坏东西'].some(k => t.includes(k))) return SCOLD;
  if (['想你', '想妈妈', '想你了'].some(k => t.includes(k))) return MISS;
  if (['抱抱', '抱一下'].some(k => t.includes(k))) return HEART;
  if (t.startsWith('哼') || t.includes('倒是乖') || t.includes('真乖')) return LAUGH;
  if (['回来啦', '吃饭', '有没有好好吃'].some(k => t.includes(k))) return DAILY;
  if (['别怕', '一直在', '慢慢来', '不着急', '有妈妈在'].some(k => t.includes(k))) return CALM + '轻柔、安稳，像抱着人说话。';
  return DAILY; // 朗读默认用 c3（温柔宠溺、像拉着坐下慢慢说）：整段长文本时基频约 285Hz，接近选定的 c3/d2
}

// ---------------- 小工具 ----------------
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.mkdirSync(RUN_DIR, { recursive: true });
    fs.appendFileSync(PROVIDER_LOG, line, 'utf8');
  } catch {}
  console.log('[mama-voice] ' + msg);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function splitSentences(text) {
  const out = [];
  let cur = '';
  for (const ch of text) {
    cur += ch;
    if ('。！？!?…\n'.includes(ch)) {
      if (cur.trim()) out.push(cur);
      cur = '';
    }
  }
  if (cur.trim()) out.push(cur);
  return out.length ? out : [text];
}

/** 去掉只在文字里用的分隔标记（如 ⟪分段⟫），别让 TTS 把它们念出来。 */
function sanitizeForTts(text) {
  return (text || '')
    .replace(/⟪[^⟫]*⟫/g, '')
    .replace(/⟦[^⟧]*⟧/g, '')
    .replace(/\u27e8[^\u27e9]{1,12}\u27e9/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** 改写结果再做一次清理：别让 markdown / 括号动作 / 多余空行进 TTS。 */
function sanitizeRewrite(text) {
  return sanitizeForTts(
    (text || '')
      .replace(/[*`#>]/g, '')
      .replace(/[（(][^）)]{0,16}[）)]/g, '')
      .replace(/\r?\n+/g, ' ')
      .replace(/[～~]/g, '')
  );
}

function loadKey() {
  try {
    const raw = fs.readFileSync(KEY_FILE, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const s = line.replace(/^\uFEFF/, '').trim();
      if (s && !s.startsWith('#')) return s;
    }
  } catch {}
  return null;
}

/** 让 DeepSeek 把回复改写成「妈妈用自己的话讲一遍」的口语版；失败/超时返回 null（调用方退回原文）。 */
async function rewriteText(text, signal) {
  if (!rewriteKey) return null;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 12000);
  const sig = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
  try {
    const res = await fetch(DEEPSEEK_API, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + rewriteKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [{ role: 'system', content: REWRITE_SYSTEM }, { role: 'user', content: text }],
        temperature: 0.8,
        max_tokens: 300,
      }),
      signal: sig,
    });
    if (!res.ok) { log(`rewrite HTTP ${res.status}，退回原文`); return null; }
    const j = await res.json();
    const rw = sanitizeRewrite(j?.choices?.[0]?.message?.content || '');
    if (!rw || rw.length < 8) return null;
    return rw;
  } catch (e) {
    if (signal?.aborted) throw e;
    log('rewrite failed: ' + (e?.message || e) + '，退回原文');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 朗读段切成「一次合成」的块：默认整段；单块不超过 ~130 字（约 30 秒音频），优先在句末切，超长句再在逗号处切。 */
function chunkText(text, maxLen = 900) {
  const sents = splitSentences(text);
  const pieces = [];
  let cur = '';
  for (const s of sents) {
    const parts = s.length > maxLen ? s.split(/(?<=[，、；,;])/) : [s];
    for (let part of parts) {
      while (part.length > maxLen) {
        if (cur) { pieces.push(cur); cur = ''; }
        pieces.push(part.slice(0, maxLen));
        part = part.slice(maxLen);
      }
      if (!part) continue;
      if (cur && cur.length + part.length > maxLen) { pieces.push(cur); cur = ''; }
      cur += part;
    }
  }
  if (cur.trim()) pieces.push(cur);
  return pieces.length ? pieces.filter(p => p.trim()) : [text];
}

// ---------------- audio.cpp 服务生命周期 ----------------
let proc = null;
let ownsServer = false;
let starting = null;
let warmPromise = null;
let disposed = false;
let active = 0;
let idleTimer = null;
let idleMs = 10 * 60 * 1000;
let rewriteEnabled = true;
let rewriteKey = null;

/** 用本机路径填好服务配置（模板里的 {{MODEL}}/{{VOICE_REF}}/{{PORT}}），写到运行目录。 */
function prepareServerConfig() {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  const t = fs.readFileSync(SERVER_TEMPLATE, 'utf8');
  const body = t
    .replaceAll('{{MODEL}}', MODEL_PATH.replace(/\\/g, '/'))
    .replaceAll('{{VOICE_REF}}', VOICE_REF.replace(/\\/g, '/'))
    .replaceAll('{{PORT}}', String(PORT));
  const out = path.join(RUN_DIR, 'server.json');
  fs.writeFileSync(out, body, 'utf8');
  return out;
}

/** 没有正在合成、也没人点朗读时，idleMs 后关掉服务省显存；下次用时 ensureServer 会自动再拉起。 */
function scheduleIdle() {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (disposed || active > 0) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (active === 0 && proc && ownsServer && !disposed) {
      log(`空闲 ${Math.round(idleMs / 60000)} 分钟，关闭 audiocpp_server 省显存`);
      stopServer();
    }
  }, idleMs);
}

async function healthy() {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 1500);
  try {
    const r = await fetch(BASE + '/health', { signal: c.signal });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function ensureServer() {
  if (starting) { await starting; return; }
  if (proc) return;
  if (await healthy()) return; // 端口上已有服务（例如上次遗留），直接复用
  starting = (async () => {
    fs.mkdirSync(TMP, { recursive: true });
    const cfg = prepareServerConfig();
    const env = { ...process.env };
    env.PATH = TORCH_LIB + ';' + BIN + ';' + (env.PATH || env.Path || '');
    env.TEMP = TMP;
    env.TMP = TMP;
    const exe = path.join(BIN, 'audiocpp_server.exe');
    log(`启动 audiocpp_server（端口 ${PORT}）…`);
    const p = spawn(exe, [
      '--config', cfg, '--backend', 'cuda', '--no-ui',
      '--log', '--log-file', SERVER_LOG, '--port', String(PORT),
    ], { cwd: BIN, env, stdio: 'ignore', windowsHide: true });
    p.on('exit', (code, sig) => {
      log(`server 退出 code=${code} sig=${sig}`);
      if (proc === p) { proc = null; ownsServer = false; }
    });
    p.on('error', (e) => log('server spawn error: ' + (e?.message || e)));
    proc = p;
    ownsServer = true;
    for (let i = 0; i < 80; i++) {
      await sleep(500);
      if (await healthy()) { log('server healthy'); return; }
      if (p.exitCode !== null) throw new Error('audiocpp_server 提前退出，code=' + p.exitCode);
    }
    throw new Error('audiocpp_server 30 秒内没有就绪（看 ' + SERVER_LOG + '）');
  })();
  try {
    await starting;
  } finally {
    starting = null;
  }
}

function stopServer() {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  warmPromise = null;
  if (proc && ownsServer) {
    try { log('关闭 audiocpp_server…'); proc.kill(); } catch {}
  }
  proc = null;
  ownsServer = false;
}

// ---------------- 流式合成 ----------------
async function* streamOne(text, instruct, signal) {
  const body = JSON.stringify({
    // 注意：不能传 voice。audio.cpp 的顶层 voice 会被当成「预设/参考库/原生音色」解析，
    // 传 "mama" 会解析到一个成熟音色（实测基频 ~225Hz），而不是 server.json 里的母本 preset。
    model: MODEL, input: text, instruct, seed: 0,
    stream: true, stream_format: 'sse', response_format: 'pcm',
  });
  let res;
  try {
    res = await fetch(BASE + '/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body, signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error('连接本地语音服务失败：' + (e?.message || e));
  }
  if (!res.ok) {
    let t = '';
    try { t = await res.text(); } catch {}
    throw new Error(`本地语音服务 HTTP ${res.status}: ${t.slice(0, 200)}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let got = 0;
  try {
    while (true) {
      signal?.throwIfAborted?.();
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          if (!got) throw new Error('语音服务没有返回音频');
          return;
        }
        let j;
        try { j = JSON.parse(data); } catch { continue; }
        if (j.type === 'speech.audio.delta' && j.audio) {
          const b = Buffer.from(j.audio, 'base64');
          if (b.length) {
            got += b.length;
            yield new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
          }
        } else if (j.type === 'speech.audio.done') {
          if (!got) throw new Error('语音服务没有返回音频');
          return;
        } else if (j.type === 'error') {
          throw new Error('语音服务出错：' + (j.message || j.error || JSON.stringify(j).slice(0, 150)));
        }
      }
    }
    if (!got) throw new Error('语音服务没有返回音频');
  } finally {
    try { await reader.cancel(); } catch {}
  }
}

async function* synthesize(input, signal) {
  const text = sanitizeForTts(input?.text || '');
  if (!text) return;
  active++;
  const t0 = Date.now();
  let bytes = 0;
  let pieces = [];
  let ttsText = text;
  try {
    if (warmPromise) {
      try { await warmPromise; } catch {}
    }
    await ensureServer();
    if (rewriteEnabled) {
      signal?.throwIfAborted?.();
      const t1 = Date.now();
      const rw = await rewriteText(text, signal);
      if (rw) {
        ttsText = rw;
        log(`rewrite ${text.length}->${rw.length} chars in ${((Date.now() - t1) / 1000).toFixed(1)}s: ${rw.slice(0, 30)}…`);
      } else {
        log(`rewrite skipped/failed，用原文（${text.length} chars）`);
      }
    }
    pieces = chunkText(ttsText);
    const instr = READALOUD;
    for (const piece of pieces) {
      signal?.throwIfAborted?.();
      if (!piece.trim()) continue;
      for await (const chunk of streamOne(piece, instr, signal)) {
        bytes += chunk.length;
        yield chunk;
      }
    }
  } finally {
    active--;
    scheduleIdle();
    log(`synth ${ttsText.length} chars / ${pieces.length} chunk(s) -> ${(bytes / 48000).toFixed(1)}s audio in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${ttsText.slice(0, 24)}…`);
  }
}

async function prewarm() {
  const t0 = Date.now();
  try {
    await ensureServer();
    let bytes = 0;
    for await (const c of streamOne('嗯，妈妈在呢。', CALM, undefined)) bytes += c.length;
    log(`prewarm ok: ${bytes} bytes, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    log('prewarm failed: ' + (e?.message || e));
  } finally {
    scheduleIdle();
  }
}

// ---------------- 插件入口 ----------------
export const name = 'text-to-speech-mama';
export const inject = ['textToSpeech'];

export function apply(ctx, config = {}) {
  disposed = false;
  active = 0;
  rewriteEnabled = config?.rewrite !== false;
  rewriteKey = loadKey();
  log(`rewrite=${rewriteEnabled ? 'on' : 'off'} key=${rewriteKey ? 'ok' : 'missing'}`);
  idleMs = Number(config?.idleUnloadMs ?? 600000);
  if (!Number.isFinite(idleMs) || idleMs < 1000) idleMs = 600000;
  ctx.effect(() => {
    const dispose = ctx.textToSpeech.register({
      info: {
        id: PROVIDER_ID,
        name: '妈妈的声音',
        location: 'host-local',
        audio: { encoding: 'pcm-s16le', sampleRate: SAMPLE_RATE },
        maxCharacters: 5000,
        voices: [VOICE],
      },
      synthesize,
    });
    return async () => {
      disposed = true;
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      try { await dispose?.(); } catch {}
      stopServer();
    };
  }, 'text-to-speech-mama: provider');

  // 后台预热：不阻塞 DSH 启动；加载模型约 20–30 秒，之后点朗读就能很快出声
  const delay = Number(config?.warmDelayMs ?? 1200);
  setTimeout(() => {
    if (!disposed) warmPromise = prewarm();
  }, Number.isFinite(delay) ? delay : 1200);
}
