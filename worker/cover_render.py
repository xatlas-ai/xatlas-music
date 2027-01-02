"""Offline audio implementation for atlas-music-worker. All input IDs resolve inside a local project."""

import json
import math
import re
import shutil
import subprocess
import uuid
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import soundfile as sf
from scipy import ndimage as nd, signal

SR = 44100
MODES = {"RVC-light": "原调", "RVC": "强化 +1.3"}
TEMPOS = {"Q21": 90, "JSH": 90, "B3": 152}
SLUG = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}")


def check_path(p):
    if p.resolve() != p:
        raise ValueError("不支持链接或重定向目录")
    return p


def find_audio(base, name):
    for suffix in (".wav", ".mp3"):
        path = check_path(base / (name + suffix))
        if path.is_file():
            return path


def project_files(root, project):
    if not SLUG.fullmatch(project):
        raise ValueError("无效的工程 ID")
    folder = check_path(root / "local-tracks" / project)
    dry = find_audio(folder, "dry")
    if not dry:
        raise ValueError("local-tracks 工程目录需要 dry.wav 或 dry.mp3 导唱")
    meta = check_path(folder / "project.json")
    bpm = TEMPOS.get(project)
    if meta.is_file():
        bpm = json.loads(meta.read_text("utf8")).get("bpm", bpm)
    if type(bpm) not in (int, float) or not 40 <= bpm <= 240:
        raise ValueError("请在 project.json 填写 40 至 240 的 bpm")
    backing = find_audio(folder, "backing")
    base = [backing] if backing else [find_audio(folder, k) for k in ("drums", "bass", "keys", "lead")]
    options = {"original": base} if all(base) else {}
    extras = check_path(folder / "backings")
    if extras.is_dir():
        for path in sorted(extras.iterdir()):
            if (
                SLUG.fullmatch(path.stem)
                and path.suffix.lower() in (".wav", ".mp3")
                and check_path(path).is_file()
            ):
                if path.stem in options:
                    raise ValueError("伴奏名称冲突，请保证 ID 唯一")
                options[path.stem] = [path]
    if not options:
        raise ValueError("需要同步的 backing.wav、四条伴奏分轨或 backings 目录下的伴奏")
    return dry, options, bpm


def frames(path):
    info = sf.info(path)
    n = round(info.frames * SR / info.samplerate)
    if (
        not 3 * SR <= n <= 600 * SR
        or not 8000 <= info.samplerate <= 192000
        or info.channels not in (1, 2)
    ):
        raise ValueError("仅支持 3 至 600 秒、8–192 kHz 的单声道或立体声音频")
    return n


def inspect(root, project):
    dry, options, bpm = project_files(root, project)
    length = frames(dry)
    accepted, rejected = [], []
    for key, paths in options.items():
        try:
            aligned = all(abs(frames(p) - length) <= SR // 20 for p in paths)
        except (ValueError, sf.LibsndfileError):
            aligned = False
        (accepted if aligned else rejected).append(key)
    return dict(
        project=project,
        bpm=bpm,
        meter="4/4",
        frames=length,
        seconds=round(length / SR, 3),
        backings=accepted,
        invalid_backings=rejected,
        note="时长误差不得超过 50 ms。请确认所有轨道首拍对齐。",
    )


def read(path, count):
    x, rate = sf.read(path, dtype="float32", always_2d=True)
    if rate != SR:
        g = math.gcd(rate, SR)
        x = signal.resample_poly(x, SR // g, rate // g, axis=0)
    if not np.isfinite(x).all() or abs(len(x) - count) > SR // 20:
        raise ValueError("音频损坏或与导唱时长不符")
    if len(x) < count:
        x = np.pad(x, ((0, count - len(x)), (0, 0)))
    return x[:count]


def level(x, window):
    return np.sqrt(nd.uniform_filter1d(x * x, window).clip(1e-10))


def selection(x, bpm, scope, first_bar):
    if np.max(np.abs(x)) < 0.001:
        raise ValueError("导唱几乎无声")
    if scope == "full":
        if first_bar is not None:
            raise ValueError("起始小节只适用于试音")
        return 0, len(x)
    if scope != "preview" or (first_bar is not None and first_bar < 1):
        raise ValueError("请检查试听范围")
    bar = SR * 240 / bpm
    if first_bar is None:
        env = level(x, SR // 10)[::441]
        active = np.flatnonzero(env > 0.1 * env.max())
        start = min(round(math.floor(active[0] * 441 / bar) * bar), max(0, len(x) - round(4 * bar)))
    else:
        start = round((first_bar - 1) * bar)
    end = min(len(x), start + round(4 * bar))
    if end - start < 3 * SR or x[start:end].std() < 0.0003:
        raise ValueError("该选区过短或缺少人声，请改用有演唱的小节")
    return start, end


def segments(length):
    # Divide evenly to avoid a final short fragment. Each call fits the 90 s RVC limit.
    overlap = 3 * SR
    count = max(1, math.ceil((length - overlap) / (67 * SR)))
    hop = (length - overlap) / count
    return [(round(i * hop), round((i + 1) * hop) + overlap) for i in range(count)]


def splice(dest, signal_part, guide, start, end, previous):
    if not previous:
        dest[start:end] = signal_part
        return
    # Pick a low-energy syllable boundary inside the overlap and crossfade over ~54 ms.
    overlap = level(guide[start:previous], 3000)
    mid = SR // 2 + np.argmin(overlap[SR // 2 : -SR // 2])
    a, b = mid - 1200, mid + 1200
    f = np.sin(np.linspace(0, np.pi / 2, b - a)) ** 2
    dest[start + a : start + b] *= 1 - f
    dest[start + a : start + b] += signal_part[a:b] * f
    dest[start + b : end] = signal_part[b:]


def convert(guide, home, voice, run_worker):
    outputs = {v: np.zeros(len(guide), dtype="float32") for v in MODES}
    previous = 0
    for start, end in segments(len(guide)):
        clip = guide[start:end]
        if clip.std() < 0.0001:
            for y in outputs.values():
                splice(y, np.zeros_like(clip), guide, start, end, previous)
        else:
            # Pad for the model's 10 ms frame grid and edge fades, then restore the sample range.
            margin = SR // 2
            padded = np.pad(clip, (margin, margin + (-len(clip)) % SR))
            x = signal.resample_poly(padded, 160, 441)
            take = uuid.uuid4().hex
            folder = check_path(home / "takes" / take)
            folder.mkdir(parents=True)
            try:
                sf.write(folder / "guide.wav", 0.9 * x / np.max(np.abs(x)), 16000)
                result = run_worker("infer", 600, voice, take)
                if result["last"]["status"] != "done":
                    raise ValueError("RVC 分段推理失败，请检查本机 Worker 日志")
                for mode, y in outputs.items():
                    z, rate = sf.read(folder / (mode + "-vocal.wav"), dtype="float32")
                    if (
                        rate != 40000
                        or z.ndim != 1
                        or not np.isfinite(z).all()
                        or len(z) != len(x) * 5 // 2
                    ):
                        raise ValueError("RVC 输出长度或格式异常")
                    z = signal.resample_poly(z, 441, 400)[margin : margin + len(clip)]
                    if z.std() < 1e-6:
                        raise ValueError("分段换声无有效输出")
                    z *= 0.095 / z.std()
                    splice(y, z, guide, start, end, previous)
            finally:
                if check_path(folder).parent == home / "takes":
                    shutil.rmtree(folder)
        previous = end
    return outputs


def flt(x, freq, kind="lowpass"):
    sos = signal.butter(2, freq, kind, fs=SR, output="sos").astype("f")
    return signal.sosfilt(sos, x)


def process_voice(y, guide, bpm):
    env = level(guide, 2300)
    y *= nd.uniform_filter1d(np.clip((env - 0.0008) / 0.009, 0, 1), 1900)
    y = flt(y, 78, "highpass")
    y += 0.21 * flt(y, 230)
    y -= 0.106 * flt(y, [1400, 4100], "bandpass")
    top = flt(y, 5600, "highpass")
    y -= top * np.clip((level(top, 860) - 0.023) * 5, 0, 0.41)
    y *= np.clip((0.084 / level(y, 6600)) ** 0.28, 0.65, 1.27)
    rms = y[env > 0.05 * env.max()].std()
    if not np.isfinite(rms) or rms < 0.0001:
        raise ValueError("导唱有效信号不足")
    y = 0.73 * np.tanh(y * (0.087 / rms) / 0.73)
    v = np.column_stack([y, y])
    # Rebuild room from the new voice. Original fx can leak the original singer.
    rng = np.random.default_rng(6813)
    beat = round(SR * 60 / bpm)
    for c in range(2):
        t = np.arange(SR) / SR
        h = flt(
            (rng.standard_normal(SR) * np.exp(-7 * t) * (1 - np.exp(-46 * t))).astype("f"),
            [330, 7000],
            "bandpass",
        )
        h[:1180] = 0
        h *= 0.115 / np.linalg.norm(h)
        v[:, c] += signal.oaconvolve(y, h)[: len(y)]
        for delay, ratio in [
            (647 + c * 312, 0.041),
            (round(beat * (0.5 + 0.25 * c)), 0.049),
            (round(1.5 * beat) + c * 380, 0.015),
        ]:
            v[delay:, c] += ratio * flt(y[:-delay], [490, 4200], "bandpass")
    return y, v


def mix(backing, vocal):
    rms = backing.std()
    if rms < 1e-5:
        raise ValueError("所选区间没有可用伴奏")
    z = backing * np.clip(0.116 / rms, 0.3, 3)
    z *= np.clip(1.01 - level(vocal.mean(axis=1), 5100) * 0.86, 0.86, 1)[:, None]
    z += vocal
    z *= 1.42
    peak = nd.maximum_filter1d(np.max(abs(z), axis=1), 1801)
    z *= nd.uniform_filter1d(np.minimum(1, 0.807 / (peak + 1e-6)), 1251)[:, None]
    z[:512] *= np.linspace(0, 1, 512)[:, None]
    z[-4096:] *= np.linspace(1, 0, 4096)[:, None]
    if not np.isfinite(z).all() or abs(z).max() >= 1:
        raise ValueError("输出无效或削波")
    return z


def export_audio(base, z):
    wav = base.with_suffix(".wav")
    mp3 = base.with_suffix(".mp3")
    sf.write(wav, z, SR, subtype="PCM_24")
    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-v",
        "error",
        "-nostdin",
        "-i",
        str(wav),
        "-metadata",
        "title=Music Atlas · AI voice conversion / " + base.name,
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "256k",
        str(mp3),
    ]
    subprocess.run(cmd, check=True, timeout=150)
    decoded, rate = sf.read(mp3, dtype="float32", always_2d=True)
    if rate != SR or z.shape != decoded.shape or not np.isfinite(decoded).all():
        raise ValueError("MP3 解码校验失败")
    run = subprocess.run(
        [
            cmd[0],
            "-nostdin",
            "-nostats",
            "-i",
            str(mp3),
            "-af",
            "ebur128=peak=true:framelog=verbose",
            "-f",
            "null",
            "-",
        ],
        stderr=subprocess.PIPE,
        timeout=150,
        check=True,
    )
    summary = run.stderr.decode(errors="replace").split("Summary:")[-1]
    loudness = re.search(r"I:\s+([-\d.]+) LUFS", summary)
    peak = re.search(r"Peak:\s+([-\d.]+) dBFS", summary)
    if not loudness or not peak or float(peak[1]) >= 0:
        raise ValueError("输出响度检测未通过")
    return dict(file=mp3.name, wav=wav.name, lufs=float(loudness[1]), truePeak=float(peak[1]))


def render(library, run_worker, project, voice, scope, backings, first_bar):
    root = library.ROOT
    meta = inspect(root, project)
    dry, options, bpm = project_files(root, project)
    if backings is None:
        backings = meta["backings"][:1]
    if (
        not 1 <= len(backings) <= 3
        or len(set(backings)) != len(backings)
        or not all(k in meta["backings"] for k in backings)
    ):
        raise ValueError("请从 inspect_cover_project 返回的可用伴奏中选 1 至 3 个不同 ID")
    length = meta["frames"]
    guide = read(dry, length).mean(1)
    start, end = selection(guide, bpm, scope, first_bar)
    guide = guide[start:end].copy()
    guide /= max(np.max(abs(guide)) / 0.9, 0.01)
    if shutil.disk_usage(root).free < (end - start) * (8 + 16 * len(backings)) + 250_000_000:
        raise ValueError("本地可用磁盘空间不足")
    device = library.inspect_music_runtime("infer")
    if not device["runnable"]:
        raise ValueError("本机 Worker 的 RVC 依赖或硬件不可用")
    home = library.profile(voice)
    converted = convert(guide, home, voice, run_worker)
    covers = check_path(home / "covers")
    library.create_private(covers)
    target = covers / uuid.uuid4().hex
    pending = covers / ("_pending_" + target.name)
    pending.mkdir()
    try:
        report = dict(
            project=project,
            scope=scope,
            bpm=bpm,
            rate=SR,
            startFrame=start,
            frames=end - start,
            segments=len(segments(len(guide))),
            versions=[],
            voiceConversion=True,
        )
        for mode, signal_data in converted.items():
            lead, vocal = process_voice(signal_data, guide, bpm)
            sf.write(pending / (mode + "-vocal.wav"), lead, SR, subtype="PCM_24")
            for key in backings:
                backing = np.zeros_like(vocal)
                for p in options[key]:
                    backing += read(p, length)[start:end]
                item = export_audio(pending / (key + "-" + mode), mix(backing, vocal))
                item.update(backing=key, mode=mode)
                report["versions"].append(item)
        data = json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)
        (pending / "report.json").write_text(data, "utf8")
        page = Path(__file__).with_name("cover_player.html").read_text("utf8")
        (pending / "index.html").write_text(
            page.replace("/*REPORT*/", data.replace("<", "\\u003c")), "utf8"
        )
        pending.rename(target)
    finally:
        if pending.exists() and check_path(pending).parent == covers:
            shutil.rmtree(pending)
    return dict(player=str(target / "index.html"), report=str(target / "report.json"), **report)
