"""Music Atlas local plugin. Registered by the private stdio Worker, never by the web server."""

import json
from pathlib import Path
from typing import Literal

from pydantic import StrictBool

# Load native libraries before the Windows MCP stdio reader starts.
import cover_render
import recording_check


def methods(query="", method_id=None):
    rows = json.loads(Path(__file__).with_name("workflows.json").read_text("utf8"))
    tokens = query.casefold().split()
    matches = [
        row
        for row in rows
        if (method_id is None or row["id"] == method_id)
        and all(t in json.dumps(row, ensure_ascii=False).casefold() for t in tokens)
    ]
    if method_id and not matches:
        raise ValueError("未找到该方法，请用空查询查看所有方法")
    return {"workflows": matches, "count": len(matches)}


def register(mcp, library, run_worker):
    @mcp.tool()
    def search_music_workflows(query: str = "", method_id: str | None = None) -> dict:
        """查制作方法、输入、步骤、工具与验收条件。只读，不扫描档案。用 method_id=voice-cover 查询整曲换声。"""
        return methods(query, method_id)

    @mcp.tool()
    def check_voice_recordings(voice: str, authorized: StrictBool) -> dict:
        """用户同意检查该档案后，按 RVC 训练规则预估本机录音的有效分片数、音量和有声音高。只读，不训练、不上传。"""
        if authorized is not True:
            raise ValueError("请先确认录音使用权限和预检范围")
        return recording_check.check_recordings(library, voice)

    @mcp.tool()
    def inspect_cover_project(project: str) -> dict:
        """检查 local-tracks/<project> 下的导唱、时长、速度与可用伴奏 ID。只读，不返回音频。"""
        return cover_render.inspect(library.ROOT, project)

    @mcp.tool()
    def render_voice_cover(
        project: str,
        voice: str,
        authorized: StrictBool,
        scope: Literal["preview", "full"] = "preview",
        backings: list[str] | None = None,
        first_bar: int | None = None,
    ) -> dict:
        """本机 RVC 换声。先检查工程和声线，用户确认素材、声线及任务使用权限后才可执行。
        默认取有声的 4 小节，可选从第 first_bar 小节开始。full 渲染全曲。backings 最多 3 个 ID，
        省略时优先只用 original。每种伴奏输出原调和强化版、干声、WAV、MP3、响度报告和本机 A/B 页面。
        同步执行，不上传。长曲请为客户端设置足够的工具超时。
        """
        if authorized is not True:
            raise ValueError("请先确认目标声线、导唱和伴奏的使用权限")
        if not library.inspect_profile(voice)["ready"]:
            raise ValueError("目标档案缺少 RVC 模型或检索特征")
        return cover_render.render(library, run_worker, project, voice, scope, backings, first_bar)
