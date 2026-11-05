# EP03 饥饿游戏 · 制作进度（断点续做用）

> 额度用完或中途停下时，下次打开会话先读这里，从“下一步”接着做。下文的命令都在仓库根目录运行。
> 每完成一步：更新本文件的进度 → 提交 → `git push origin main`。

## 目标

《我的世界小游戏起源》第三期：饥饿游戏（Hunger Games / Survival Games）是从哪来的。
形式和 EP02 空岛战争一样：**边打一局饥饿游戏，边讲它的历史**（第一人称实况，每到一步弹出原版样式的“进度达成”讲一段）。
画面是 Three.js 现搭的方块世界（不用游戏截图、不用素材库），旁白、配乐、音效都由代码生成。

**用户最在意的：流畅度。**EP02 的走路、搭方块死板、僵硬、别扭，EP03 必须明显更自然（见下面“动作系统”）。

## 代码从哪来

- `tools/`、`ep03-hungergames/src/`、`vendor/`、`assets/fonts/`、`assets/voice/` 从 EP02（`z3363225414/sucai` 分支 `claude/ep02-round4`，提交 f9b63ed）原样复制过来。
- `src/scenes.js` 目前还是 EP02 的空岛战争场景，**要整个换成饥饿游戏**；`src/motion.js`（新）是动作系统。
- `assets/fonts/` 是按 EP02 用到的字裁剪过的字体，EP03 的字幕定稿后要用 `tools/subset_font.py` 重新裁剪（否则新字显示不出来）。
- 第一期起床战争在 `z3363225414/xiaotian`，第二期在 `z3363225414/sucai`；那边的 `PROGRESS.md`、`FEEDBACK.md` 记着完整流程。

## 动作系统（流畅度的关键，src/motion.js）

EP02 僵硬的原因（详见 `FEEDBACK.md` EP03 第一轮）：镜头是手摆关键帧插值、方块按固定节拍弹出、走路晃动和脚步不同步、别的玩家匀速滑步。
EP03 改成**按原版的规则逐 tick 模拟**，镜头、手、方块、其他玩家都从模拟结果里取：

1. **移动**：原版每 tick（0.05 秒）`速度 = 速度 × 0.546 + 输入 × 加速度`（地面摩擦 0.6 × 0.91），
   走路稳定在 4.317 格/秒、疾跑 5.612、潜行 1.295；起步、停下大约 5 个 tick 的惯性，就是原版的手感。
   跳跃初速 0.42，每 tick `vy = (vy − 0.08) × 0.98`。在 120 Hz 子步上积分，结果缓存成数组，`renderAt(t)` 只做插值，仍是纯函数。
2. **意图脚本**：不写镜头关键帧，而是写“玩家想做什么”：走到某点（走 / 跑 / 蹲）、看向某物、跳、放方块、打人、开箱。
   时间都锚在旁白的字上（`wordTime`），控制器自己算出怎么走过去。
3. **视角**：转头用最小加加速度（minimum-jerk）曲线，时长按转角定（大转身 0.35–0.6 秒），带一点过冲和回正；
   走路时视线跟着路线的切线；看着某个东西时用临界阻尼弹簧跟住（目标在动也不抖）。
4. **视角晃动**：照原版 `bobView`：按“走过的距离”走相位，左右摆 `sin(d·π)·b·0.5`、上下 `−|cos(d·π)·b|`、
   侧倾 `sin(d·π)·b·3°`、俯仰 `|cos(d·π−0.2)·b|·5°`，`b` 按水平速度平滑；手的晃动用同一个相位。
5. **放方块**：原版的蹲着后退搭路：视线朝后下方，蹲着往后退，脚后跟到边缘时右键放一块；
   方块在挥手的那一帧**瞬间出现**（原版没有缩放动画），伴随放置音效和一点碎屑；物品栏数量同一帧减一。
   手的挥动照原版：6 tick，`sin(√p·π)` 的弧线。
6. **其他玩家**：同一个控制器；腿的摆动照原版 `limbSwing`（摆幅按速度平滑、相位按走过的距离），
   身体朝向跟着移动方向、头先转身体后跟（偏差超过 50° 身体才跟上），不再匀速滑步。
7. **检查**：`node tools/render.mjs <ep> probe` 量镜头的角速度、加加速度、速度是否连续；渲 60 帧。

## 进度

- [x] 接入 `jeyx`，复制 EP02 的工具链和渲染代码，写好 `CLAUDE.md`、本文件、`FEEDBACK.md`
- [x] 史料检索 → `facts.md`（17 条时间线 + 没采用的说法；钩子：2012-03-23 电影上映，2017-03-23 PUBG 抢先体验，正好五年）
- [x] 分镜旁白初稿 → `script.json`（8 段 31 句，估计 3.5–4 分钟：出生台倒数 → 冲丰饶角 → 跑进树林搜箱子（MCSG、改名）→ 遭遇战 → 闪电饥饿游戏 → 夜里躲藏（大逃杀、PUBG、同一天）→ 死亡竞赛 → 赢了。配音前可以再改）
- [x] 动作系统 → `src/motion.js`（后来又加了：击退、追击 + 左右横移、传送、死亡、开箱等动作事件、任务自带视线和换物品）（已写好：移动惯性、跳跃、自动起跳、潜行不掉边、视角晃动、沿路线弧长追踪 + 看前方 3.5 格、蹲着后退搭路、原地垫高、别人的腿和身体朝向）；
  `src/scenes.js` 现在是 23 秒的动作样片（`data/timeline.json` 是样片专用的临时时间轴，写整期时会被配音生成的时间轴覆盖）。
  样片第 1 版已渲好：`out/samples/motion-sample-v1-720p60.mp4`（23 秒，60 帧），已发给用户，**等用户反馈流畅度**。
  重渲样片：`node tools/render.mjs ep03-hungergames frames --fps 60 --workers 3` → ffmpeg 60 帧 720p。
- [x] 配音（Qwen3-TTS，每句 4 遍挑最好）→ `data/tts/`、`data/timeline.json`（33 句，3:23）；H16 的 Blitz、H21 的 Brendan Greene 识别器听不准，要人耳确认
- [x] 音效点、混音（安静版 `cheer` 配乐）→ `data/cues.json`（46 个）、`assets/audio/mix.m4a`
- [x] 按真时间轴抽帧复查（修了：搭路前转身太快、赢了以后贴着金块、死亡竞赛手里还拿着木板、烟花太高看不见）；封面
- [x] 分段渲染（60 帧，11 段 × 20 秒；本机 1–3 段 + 4 个云端会话）→ 拼接：画面 202.97 秒、声音 202.95 秒，-15.2 LUFS；各台机器渲的段在每个 20 秒接缝处逐帧比过，前后连贯
- [x] 720p60 预览（39 MB）发给用户，**用户确认没问题**（2026-11-05）。1080p 成片两遍编码 3.1 Mbps 压到 81 MB 提交，分段文件已从仓库撤掉。
  （以下是当时的说明，留作参考）确认后：1080p 拼接出来是 134 MB（超过 GitHub 100 MB 上限），要用更高的 CRF 重新压到 90 MB 以内再提交（`ffmpeg -i out/ep03-hungergames-1080p.mp4 -c:v libx264 -preset slow -crf 26 -c:a copy ...`，按大小调 CRF），然后从仓库里撤掉 `out/parts/`
  2026-11-05 分工（用户同意分头渲染）：本机渲第 2–3 段（PARTS=1-2），4 个云端会话各渲两段（PARTS=3-4、5-6、7-8、9-10），各自推送到 main；
  本机最后 `git pull` 拿到全部 11 段，不带 PARTS 跑一次 `FPS=60 tools/render_parts.sh ep03-hungergames` 拼接 → 720p60 预览发给用户。
  断了怎么接：`git pull`，看 `out/parts/` 有哪些段，重跑 `FPS=60 SEG=20 COMMIT=1 WORKERS=3 tools/render_parts.sh ep03-hungergames`（已有的段跳过），全齐后自动拼接成 `out/ep03-hungergames-1080p.mp4`
- [x] 封面、字幕、`publish.md`（章节时间点已填）

## 下一步

**现状（2026-11-04 晚）**：用户认可了样片 v1 的流畅度；旁白第二版（绝地求生部分按用户要求复查改写，H21、H24 各拆成两句，共 33 句）。
`src/scenes.js` 已经按 `script.json` 写好整期（一局：出生台 → 丰饶角开箱 → 树林开箱 → 峡谷搭路 → 遭遇战 → 闪电之星 → 夜里垫高 → 传送死亡竞赛 → 胜利），
动作全部由 motion.js 模拟；按估计时间轴抽帧检查过（`tools/fake_timeline.py` 生成估计时间轴，配音出来后被真时间轴覆盖，画面自动跟着对齐）。

1. **配音（已完成，3:23）**：`tools/tts_batches.sh ep03-hungergames 6`——每 6 句一批、每批念完自动提交推送 `data/tts/`；
   断了重跑同一条命令（已有的句子跳过）。最后一步不带 `--only` 跑 `python3 tools/tts.py ep03-hungergames`，写出 `data/timeline.json`、`narration.flac`、`out/subtitles.srt`。
   需要环境变量：`GIT_TRAILERS`（提交署名行，可选）。
2. 真时间轴出来后：`node tools/render.mjs ep03-hungergames stills <时间点>` 抽帧复查（尤其各个箱子、搭路、打架、传送）；
   `node tools/render.mjs ep03-hungergames probe` 量镜头最快转身。
3. 字体：已按 EP03 的字重新裁剪（2026-11-04）。改了 `script.json` 或 `src/` 里的文字后要重裁：
   源字体 Noto Sans/Serif SC 从 `raw.githubusercontent.com/notofonts/noto-cjk/main/{Sans,Serif}/SubsetOTF/SC/` 下，Fusion Pixel 用 `github.com/TakWolf/fusion-pixel-font/releases/download/2026.09.25/fusion-pixel-font-12px-proportional-ttf-v2026.09.25.zip`；
   `python3 tools/subset_font.py ep03-hungergames --pixel <...zh_hans.ttf> --noto <目录> --serif <目录>`。
4. 音效、混音：`node tools/render.mjs ep03-hungergames cues` → `python3 tools/audio.py ep03-hungergames`（`script.json` 已设安静版 cheer 配乐）。
   注意：`audio.py` 的音效名要有 `place`、`hit`、`chest`、`tick`、`ding`、`whoosh`、`win`，没有的要补。
5. 渲染：`FPS=60 SEG=20 COMMIT=1 WORKERS=3 tools/render_parts.sh ep03-hungergames`（每段渲完自动推送）→ 720p60 预览发用户 → 确认后提交 1080p（控制在 90 MB 以内）。
6. 封面、`publish.md`、README 更新。

## 环境（新会话要先装好）

```bash
pip install "sherpa-onnx>=1.12" numpy soundfile scipy fonttools brotli
pip install --index-url https://download.pytorch.org/whl/cpu torch torchaudio && pip install qwen-tts
python3 tools/hf_download.py Qwen/Qwen3-TTS-12Hz-1.7B-Base      # 需要环境放行 huggingface.co；断了重跑会续传
mkdir -p models && cd models    # 不进仓库（.gitignore）
R=https://github.com/k2-fsa/sherpa-onnx/releases/download
curl -LO $R/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2   # SenseVoice：回听校对
for f in *.tar.bz2; do tar xjf $f && rm $f; done
```

渲染需要 playwright 和 Chromium（云端容器里已经预装）。
