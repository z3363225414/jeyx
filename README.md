# 我的世界小游戏起源 EP03：饥饿游戏的起源

《我的世界小游戏起源》第三期：饥饿游戏（Hunger Games / Survival Games）是从哪来的。
和第二期空岛战争一样**边打一局边讲历史**（第一人称实况）；画面是 Three.js 现搭的方块世界，旁白、配乐、音效都由代码生成。
这一期把重点放在**动作的流畅度**上：移动、跳跃、视角晃动、放方块都按原版的规则逐 tick 模拟，而不是手摆关键帧。

| 成片 | 时长 | 规格 |
|------|------|------|
| [`ep03-hungergames/out/ep03-hungergames-1080p.mp4`](ep03-hungergames/out/ep03-hungergames-1080p.mp4) | 3:23 | 1080p 60 帧，H.264 + AAC，约 81 MB |

封面：`ep03-hungergames/out/cover.png`（16:9）、`cover-4x3.png`（4:3）；字幕：`out/subtitles.srt`；B 站物料：`ep03-hungergames/publish.md`。

- 制作进度、断点续做：[`ep03-hungergames/PROGRESS.md`](ep03-hungergames/PROGRESS.md)
- 用户的要求和避雷清单：[`FEEDBACK.md`](FEEDBACK.md)
- 前两期：起床战争在 `z3363225414/xiaotian`，空岛战争在 `z3363225414/sucai`

| 路径 | 内容 |
|------|------|
| `ep03-hungergames/src/` | 3D 场景代码（`scenes.js` 分镜，`motion.js` 动作系统，其余模块和前两期同源） |
| `ep03-hungergames/assets/voice/narrator_ref.wav` | 旁白参考音色（第一期按文字描述设计出来的播音员声音，不是真人录音） |
| `tools/` | 配音 `tts.py`、混音 `audio.py`、渲染 `render.mjs`、分段渲染 `render_parts.sh` 等 |
