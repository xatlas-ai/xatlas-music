"""Read-only waveform and pitch preflight for the local RVC training pipeline."""

import math
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile


def check_recordings(library, voice):
    profile = library.inspect_profile(voice)
    folder = library.profile(voice) / "data" / "recordings"
    if folder.resolve() != folder:
        raise ValueError("不支持链接目录")
    files = sorted(folder.glob("*.wav"))
    if not files:
        raise ValueError("请先在我的声音中导入本人或授权训练录音")
    if len(files) > 250:
        raise ValueError("单次预检最多支持 250 条录音")
    totals = dict(usable=0, quiet=0, low_voicing=0, peak_warning=0)
    details = []
    for i, path in enumerate(files, 1):
        row = inspect_file(path)
        for key in totals:
            totals[key] += row[key]
        details.append(dict(number=i, **row))
    frozen = bool(profile["prepared"] or profile["resume"] or profile["model"])
    return dict(
        files=len(files),
        seconds=round(sum(d["seconds"] for d in details), 2),
        **totals,
        minimum=12,
        enough_clips=totals["usable"] >= 12,
        can_add_recordings=not frozen,
        details=details,
        note="只预估分片数量，不能判定底噪、串音或训练效果。训练前以实际特征提取为准。",
    )


def inspect_file(path: Path):
    import parselmouth as pm

    if path.resolve() != path or not path.is_file() or path.stat().st_size > 64 * 1024**2:
        raise ValueError("录音不符合本机导入格式")
    rate, x = wavfile.read(path)
    if (
        x.dtype != np.int16
        or x.ndim not in (1, 2)
        or (x.ndim == 2 and x.shape[1] != 2)
        or not 8000 <= rate <= 96000
        or not 3 <= len(x) / rate <= 1800
    ):
        raise ValueError("请导入 3 至 1800 秒的 16 位 PCM WAV")
    x = x.astype("f") / 32768
    if x.ndim == 2:
        x = x.mean(1)
    row = dict(
        seconds=round(len(x) / rate, 2),
        usable=0,
        quiet=0,
        low_voicing=0,
        peak_warning=int(np.abs(x).max() > 0.99),
    )
    # Same frame sizes and gates as the private prepare.py, without HuBERT or GPU work.
    if rate != 40000:
        gcd = math.gcd(rate, 40000)
        x = signal.resample_poly(x, 40000 // gcd, rate // gcd)
    x = signal.sosfilt(signal.butter(4, 60, fs=40000, btype="highpass", output="sos"), x).astype("f")
    for start in range(0, len(x) - 80000, 200000):
        y = x[start : start + 200000]
        y = y[: len(y) // 400 * 400]
        if y.std() < 0.029:
            row["quiet"] += 1
            continue
        y = y * (0.9 / max(np.abs(y).max(), 0.34))
        data = signal.resample_poly(y, 2, 5)
        pitch = pm.Sound(data.astype(float), 16000).to_pitch_ac(
            time_step=0.01, pitch_floor=68, pitch_ceiling=540, voicing_threshold=0.55
        )
        freq = np.interp(
            np.arange(len(data) // 160) * 0.01,
            pitch.xs(),
            pitch.selected_array["frequency"],
            left=0,
            right=0,
        )
        row["usable" if (freq >= 68).mean() >= 0.22 else "low_voicing"] += 1
    return row
