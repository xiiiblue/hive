"""从本地hive-studio的E版合成参考音生成配音。绝不调用在线语音服务。"""

import os
from pathlib import Path
import subprocess

folder = Path(__file__).resolve().parents[2] / ".verification/reconcile"
kit = Path(os.environ["HIVE_STUDIO_KIT"])


# 分句即字幕断点，旁白使用中文数字。
lines = [
    ("采购单和收货记录，合计都是三十箱。", "可这两张表，真的对得上吗？"),
    ("在蜂巢里，上传两张表。", "告诉智能体，按订单号逐行比对，标出差异，保留原表。"),
    ("先看铅笔。", "同一张收货单，十箱铅笔，登记了两次。"),
    ("再看胶带。", "订了八箱，却找不到对应的收货记录。"),
    ("还有信封。", "采购单写着十二箱，收货表只记了十箱。"),
    ("多记的十箱，刚好抵消了少记的八箱和两箱。", "所以，只看合计，发现不了问题。"),
    (
        "这份对账初稿，列出了三处疑点。",
        "到底收了多少，还得请仓库拿出签收单，一一核实。",
    ),
    ("拿到凭证，开个新对话，引用上次的表格。", "核对清楚，再另存一份修订稿。"),
]

if __name__ == "__main__":
    studio = Path(os.environ["HIVE_STUDIO"])
    folder.mkdir(parents=True, exist_ok=True)
    for n, line in enumerate(lines, start=1):
        path = folder / f"{n:02d}.wav"
        if path.is_file():
            continue
        subprocess.run(
            [
                kit / "voiceenv/bin/python",
                studio / "scripts/voice.py",
                "".join(line),
                path,
            ],
            env={
                **os.environ,
                "TMPDIR": "/tmp",
                "HF_HUB_OFFLINE": "1",
                "TOKENIZERS_PARALLELISM": "false",
                "PYTHONDONTWRITEBYTECODE": "1",
                "TRANSFORMERS_OFFLINE": "1",
            },
            check=True,
        )
