"""对白、字幕断点及原创音乐。只读取本片的本地录音。"""

from voice import folder, lines
import wave
import subprocess
import numpy as np

root = folder.parents[1]
rate = 48000
length = 64
beats = [0, 8, 17, 23, 29, 36, 44, 53]
# 各段相对时间，根据离线识别和停顿拆句。画面字幕和VTT采用同一时间轴。
breaks = [
    (0.40, 3.94, 7.35),
    (0.40, 2.75, 5.80, 8.22),
    (0.29, 1.60, 5.53),
    (0.30, 1.80, 5.45),
    (0.75, 2.03, 4.40, 6.50),
    (0.28, 4.03, 7.60),
    (0.38, 3.36, 5.32, 8.40),
    (0.33, 2.70, 4.40, 7.50),
]


def split_lines(n):
    a, b = lines[n]
    if n == 1:
        return a, "告诉智能体，按订单号逐行比对，", "标出差异，保留原表。"
    if n in (4, 6):
        x, y = b.split("，", 1)
        return a, x + "，", y
    if n == 7:
        x, y = a.rsplit("，", 1)
        return x + "，", y, b
    return a, b


cues = []
for i, (start, cuts) in enumerate(zip(beats, breaks)):
    strings = split_lines(i)
    assert "".join(strings) == "".join(lines[i]) and len(cuts) == len(strings) + 1
    cues.extend(
        (start + x, start + y, text) for x, y, text in zip(cuts, cuts[1:], strings)
    )


def stamp(t):
    return f"00:{int(t) // 60:02d}:{t % 60:06.3f}"


def captions():
    blocks = [f"{stamp(a)} --> {stamp(b)}\n{s}" for a, b, s in cues]
    vtt = root / "public/captions/reconcile.vtt"
    vtt.parent.mkdir(parents=True, exist_ok=True)
    vtt.write_text("WEBVTT\n\n" + "\n\n".join(blocks) + "\n")
    (folder / "reconcile.srt").write_text(
        "\n".join(
            f"{i}\n{block.replace('.', ',')}\n" for i, block in enumerate(blocks, 1)
        )
    )


def mix():
    # 区分声道并给人声留出中央位置。和弦每两秒一次，强拍对齐表格、包裹和片尾。
    bus = np.zeros((length * rate, 2), dtype="float32")
    rng = np.random.default_rng(941)

    def put(t, y, pan):
        p = round(rate * t)
        v = y[: len(bus) - p]
        bus[p : p + len(v), 0] += v * (1 - pan)
        bus[p : p + len(v), 1] += v * (1 + pan)

    def note(start, pitch, vol, sustain=2.5, pan=0, soft=False):
        clock = np.arange(round(rate * sustain), dtype="float32") / rate
        w = 2 * np.pi * 440 * 2 ** ((pitch - 69) / 12) * clock
        attack = 0.12 if soft else 0.008
        env = (
            np.minimum(1, clock / attack)
            * np.exp(-4.9 * clock / sustain)
            * np.minimum(1, (sustain - clock) * 15)
        )
        z = 0.54 * np.sin(w) + 0.38 * np.sin(w * 1.0015) + 0.14 * np.sin(w * 2.002)
        if not soft:
            z += 0.18 * np.sin(3.003 * w) * np.exp(-7 * clock) + 0.065 * np.sin(
                6.02 * w
            ) * np.exp(-18 * clock)
        put(start, z * env * vol, pan)

    chords = [
        (38, 57, 61, 66, 76),
        (42, 57, 61, 64, 73),
        (35, 54, 57, 62, 73),
        (31, 54, 59, 62, 69),
        (40, 55, 59, 62, 71),
        (33, 54, 59, 64, 73),
        (38, 54, 57, 61, 69),
        (33, 52, 57, 62, 71),
    ]
    for m in range(32):
        bass, *pad, high = chords[m % 8 if m < 30 else 0]
        vel = 0.72 if 8 <= m < 18 else 1
        note(m * 2, bass, 0.11 * vel, 2.75, soft=True)
        for j, pitch in enumerate(pad):
            note(m * 2 + 0.03 * j, pitch, 0.033 * vel, 3.4, (j - 1) * 0.55, True)
        if m != 31:
            note(m * 2, high, 0.049 * vel, 1.92, -0.26)
            note(m * 2 + 0.75, pad[-1], 0.034 * vel, 1.4, 0.38)
            note(m * 2 + 1.5, pad[1], 0.035 * vel, 1.1, -0.32)
        if 4 <= m < 30 and m not in (17, 21):
            # 低频轻扣及木质击打。
            for k in (0, 1.25):
                t = np.arange(rate // 5) / rate
                put(
                    m * 2 + k,
                    0.06 * np.sin(2 * np.pi * (68 * t - 92 * t * t)) * np.exp(-31 * t),
                    0.02,
                )
            t = np.arange(rate // 8) / rate
            put(m * 2 + 1, 0.008 * rng.normal(size=len(t)) * np.exp(-86 * t), 0.66)
    for cue in [2.0, 8, 17, 23, 29, 36, 40, 44, 53, 61]:
        # 纸张翻过时的短促柔声。
        t = np.arange(rate // 2) / rate
        noise = np.convolve(rng.normal(size=len(t)), np.ones(21) / 21, mode="same")
        put(cue - 0.28, 0.066 * noise * np.sin(t * np.pi * 2) ** 3, 0.22)
    for cue in [
        2.25,
        4.3,
        8.7,
        9.45,
        12.15,
        19.9,
        26.3,
        33.55,
        36.6,
        38.1,
        39,
        45,
        46,
        47,
        55.85,
        58.75,
    ]:
        note(cue, 81, 0.046, 0.48, 0.08)
    for i, k in enumerate([69, 74, 78, 81]):
        note(61 + 0.18 * i, k, 0.078, 2.6, 0.3 - i * 0.18)
    for delay, gain in [(0.31, 0.16), (0.47, 0.08)]:
        n = round(delay * rate)
        bus[n:, :] += gain * bus[:-n, ::-1]
    bus[-rate:] *= np.linspace(1, 0, rate)[:, None]
    bus *= 0.70
    for k, start in enumerate(beats, 1):
        clip = np.frombuffer(
            subprocess.check_output(
                [
                    "ffmpeg",
                    "-loglevel",
                    "error",
                    "-i",
                    folder / f"{k:02d}.wav",
                    "-ac",
                    "1",
                    "-ar",
                    str(rate),
                    "-af",
                    "highpass=f=75",
                    "-f",
                    "f32le",
                    "-",
                ]
            ),
            dtype="<f",
        )
        if abs(len(clip) / rate - breaks[k - 1][-1]) > 0.65:
            raise RuntimeError(f"请核对第{k}段配音长度与字幕断点")
        active = clip[np.abs(clip) > 0.012]
        gain = min(0.122 / np.sqrt(np.mean(active**2)), 0.79 / np.max(np.abs(clip)))
        put(start, clip * gain, 0)
    bus *= 0.88 / np.abs(bus).max()
    with wave.open(str(folder / "master.wav"), "wb") as f:
        f.setparams((2, 2, rate, 0, "NONE", "not compressed"))
        f.writeframes((32767 * bus).astype("<i2").tobytes())


if __name__ == "__main__":
    folder.mkdir(parents=True, exist_ok=True)
    captions()
    mix()
