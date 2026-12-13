"""可选离线核对台词和停顿，不会发布或传输音频。"""

import sys
import subprocess
from voice import kit, folder, lines
import numpy as np

sys.path.insert(0, str(kit / "libs"))
import sherpa_onnx as asr

engine = asr.OfflineRecognizer.from_paraformer(
    paraformer=str(kit / "asr/model.int8.onnx"),
    tokens=str(kit / "asr/tokens.txt"),
    num_threads=3,
)
for i, line in enumerate(lines, 1):
    path = folder / f"{i:02}.wav"
    if not path.exists():
        continue
    a = np.frombuffer(
        subprocess.check_output(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-i",
                path,
                "-ar",
                "16000",
                "-ac",
                "1",
                "-f",
                "f32le",
                "-",
            ]
        ),
        dtype="<f",
    )
    stream = engine.create_stream()
    stream.accept_waveform(16000, a)
    engine.decode_stream(stream)
    p = np.sqrt(np.mean(a[: len(a) // 320 * 320].reshape(-1, 320) ** 2, axis=1)) < 0.008
    pauses = np.where(np.diff(np.r_[0, p, 0]))[0].reshape(-1, 2) / 50
    print(i, round(len(a) / 16000, 2), stream.result.text, " / ".join(line))
    print(" ", [(float(s), float(e)) for s, e in pauses if e - s > 0.12])
