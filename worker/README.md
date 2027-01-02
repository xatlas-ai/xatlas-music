# Music Atlas 本机换声扩展

这是已有 atlas-music-worker 的 Python 扩展。签名版 Music Advisor 提供工程与制作规划。只安装 Advisor 可以查看方法和生成制作方案，实际转换还需要自己的本机 Worker、RVC 推理环境与已获授权的声线。本目录不包含私有 Worker 主程序、权重或音频。

## 接入

在 Worker 的 Python 3.10+ 环境中准备 numpy、scipy、soundfile、imageio-ffmpeg、pydantic、praat-parselmouth 和 MCP SDK。把 cover_tools.py、cover_render.py、cover_player.html、recording_check.py、workflows.json 放到本机 Worker 入口脚本旁。在启动 stdio 前注册一次并重启服务。

```python
import cover_tools
cover_tools.register(mcp, library, run_worker)
```

宿主需提供 FastMCP 实例，以及下列接口。

- `library.ROOT` 指向本地绝对路径。宿主的 `inspect_profile(voice)` 和 `profile(voice)` 须校验声线 ID 和路径边界，分别返回带 ready 的字典和档案目录 Path。
- `library.inspect_music_runtime("infer")` 返回带 runnable 的字典。由 `library.create_private(path)` 创建私有目录。
- `run_worker("infer", 600, voice, take)` 读取档案下 takes/&lt;take&gt;/guide.wav（16 kHz 单声道），输出等时长的 RVC-light-vocal.wav 和 RVC-vocal.wav（40 kHz 单声道，原调和强化 +1.3 半音），成功时返回 `{"last":{"status":"done"}}`。每次调用使用独立临时目录。

## 自己录制训练素材

从[照稿录音](https://xatlas-ai.github.io/xatlas-music/#record)逐段录制或下载中文稿。方法库和本机 `search_music_workflows({"method_id":"voice-record"})` 返回相同的十段文本。RVC 使用音频训练，无需提交逐字稿。希望做说唱或旋律换声时，可增加相应的真实演唱录音。

公开页面只在标签页内暂存素材。下载合并的 24 kHz 单声道 16 位 PCM WAV 后，通过本机「我的声音」导入新档案。已配对的离线版支持直接导入。音量过小或爆音时请重录。

用户授权检查后调用 `check_voice_recordings({"voice":"myvoice","authorized":true})`。宿主需提供安全的 profile 路径，inspect_profile 返回 prepared、resume、model 字段。工具仅检查指定档案下 data/recordings/*.wav，统计 5 秒切片中音量过低或有声音高比例不足的数量。不发送音频，不启动训练。达到 12 个预估有效片段后，再由用户确认档案和训练步数。实际分片由本机训练程序确定。

## 工程

在本机 ROOT/local-tracks/demo/ 放入以下文件。项目 ID 和伴奏 ID 使用字母、数字、下划线或连字符，以字母或数字开头，至多 48 个字符。音频也可用 MP3。

- project.json 写入 `{"bpm":120}`，速度范围为 40 至 240，按 4/4 从时间零开始计拍。
- dry.wav 为授权导唱。支持 3 至 600 秒、8 至 192 kHz、单声道或立体声。
- backing.wav 或 drums、bass、keys、lead 四条同格式分轨构成 original。可另放 backings/alt.wav 等已对齐伴奏，至少要有一套可用伴奏。时长误差上限为 50 毫秒，首拍和段落需要另行核对。

## Agent 调用顺序

1. 安装完整签名包并通过 Advisor 调用 `music_projects({})`。验证失败即停止。用 `music_scenario({"intent":"已有歌曲换声翻唱"})` 查看工序。
2. 在 Worker 调用 `search_music_workflows({"method_id":"voice-cover"})`、`list_voices({})`、`inspect_music_runtime({"job":"infer"})` 和 `inspect_cover_project({"project":"demo"})`。
3. 用户确认声线、素材权限与用途后，才可传 authorized=true。示例 `render_voice_cover({"project":"demo","voice":"myvoice","authorized":true,"backings":["original","alt"]})`。默认试唱 4 小节，可用 first_bar 指定从第几小节开始。用户要求整曲时再传 `"scope":"full"`，省略 first_bar。长任务请留足客户端同步超时。
4. 每次最多选择 3 套已有伴奏。按返回的 player 和 report 路径在本机检查试听页和响度报告。每套伴奏生成两版 WAV 和 MP3。报告的 LUFS-I 和真峰值测量自导出的 MP3。音频、声线与结果均保存在本机，网页方法库不读取档案。

在仓库根目录运行 `python -m unittest discover -s worker` 可用合成信号和模拟推理器验证拼接、工程检查与导出。
