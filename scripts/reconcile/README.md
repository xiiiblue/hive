# 《两张表，为什么对不上？》制作说明

这支64秒的采购对账短片使用模拟数据和原创动画。观众看到的是提问、比对和人工核实的过程示意。画面没有录制产品界面，也没有接入采购系统、改写库存或确认实际收货。

|起点|观众看到的内容|
|---|---|
|00:00|采购单和收货记录各计30箱。|
|00:08|向蜂巢提供两张表，要求按订单号逐行比对，标出差异并保留原表。|
|00:17|订单P101的10箱铅笔对应两行相同的收货记录R21。P102订了8箱胶带，缺少收货记录。P103订了12箱信封，收货记录R23只写了10箱。三个差额相加为零。|
|00:44|依据对账初稿向仓库核实签收单。在新对话里输入@引用上次的表格，补充凭证，核对后另存修订稿。|

工作空间的用法见[站内采购对账示例](../../public/media/diagrams/workspace-continuity.html)。缺少收货记录只代表在提供的表格里没有找到对应行。每笔实际收货数量都要向仓库核实。

## 本机重制

在制作机上使用Python 3.12、NumPy、Pillow、Skia、苹方简体和带libx264的FFmpeg。用环境变量指定本机已有的制作资料，不需要启动网站或调用网络。

- `HIVE_STUDIO`指向已有的配音制作工程，工程提供`scripts/voice.py`和E版音色配置。
- `HIVE_STUDIO_KIT`指向已安装的制作工具目录，包含`voiceenv`、`libs`和`asr`。
- `HIVE_STUDIO_MEDIA`指向制作媒体目录，E版使用项目自行合成的参考音。苹果芯片制作机需预先备好离线语音模型。

在站点仓库根目录执行以下命令。生产网站的构建与预览均直接读取已制成的文件，无需这些制作依赖。

```sh
export TMPDIR=/tmp PYTHONDONTWRITEBYTECODE=1
python scripts/reconcile/voice.py
python scripts/reconcile/review_voice.py
python scripts/reconcile/sound.py
python scripts/reconcile/render.py --preview
```

检查`.verification/reconcile/frames.jpg`的构图和文字，对照原声和识别结果检查数字。相同读音可能被转写成不同的字。原录音在`.verification/reconcile/01.wav`至`08.wav`，已有录音会复用。改台词后先把对应旧录音移至备份，再合成。重新合成时停顿可能变化，需核对`sound.py`中的字幕断点和`render.py`中的画面时间。

`sound.py`用正弦波、谐波和固定种子的噪声生成配乐与轻打击声，混入本地录音，同时写出站内WebVTT与检查目录下的SRT。画面中的字幕和网页文字稿共用20条时间记录。

核对关键帧后，用以下命令重制封面、场景图和影片。命令会更新对应的站点资源。

```sh
python scripts/reconcile/render.py --assets --render
ffprobe -v error -show_streams -show_format public/films/reconcile.mp4
```

输出采用1920×1080、25帧每秒、H.264和AAC，封装为可快速起播的MP4。脚本会先完整解码成片，检查索引位置，再写入站点。换片后还要在网页播放器中查看四个章节入口和字幕。
