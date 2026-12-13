"""逐帧绘制《两张表，为什么对不上？》。无网络、无真实业务界面或录屏。"""

from math import sin, cos
from functools import lru_cache
import subprocess
import sys
from PIL import Image

from voice import kit, folder
from sound import cues, root, length

sys.path.insert(0, str(kit / "libs"))
import skia as sk

W, H, FPS = 1920, 1080, 25
ink, navy, muted, white = "0d2940", "13364d", "526b7b", "ffffff"
gold, sea, red, teal = "ffc12f", "85dfea", "b65825", "107377"
colors = ("f6a927", "15b8af", "4485bc")
products = ("铅笔", "胶带", "信封")
surface = sk.Surface(W, H)
cv = surface.getCanvas()
fonts = sk.FontMgr.RefDefault()
r = sk.Rect.MakeXYWH
logo = sk.Image.open(str(root / "public/media/hive-logo.png"))


def ease(t, start, dur=0.6):
    v = min(1, max(0, (t - start) / dur))
    return v * v * (3 - 2 * v)


def col(c, alpha=1):
    return int(c, 16) | (round(min(1, max(0, alpha)) * 255) << 24)


def paint(c, alpha=1, w=0):
    p = sk.Paint(AntiAlias=True)
    if isinstance(c, str):
        p.setColor(col(c, alpha))
    else:
        p.setShader(c)
        p.setAlphaf(alpha)
    if w:
        p.setStyle(sk.Paint.kStroke_Style)
        p.setStrokeWidth(w)
        p.setStrokeCap(sk.Paint.kRound_Cap)
        p.setStrokeJoin(sk.Paint.kRound_Join)
    return p


def grad(x, y, u, v, *cs):
    return sk.GradientShader.MakeLinear([(x, y), (u, v)], [col(c) for c in cs])


def box(x, y, w, h, c, rad=0, a=1, stroke=0, blur=0):
    p = paint(c, a, stroke)
    if blur:
        p.setMaskFilter(sk.MaskFilter.MakeBlur(sk.kNormal_BlurStyle, blur))
    cv.drawRoundRect(r(x, y, w, h), rad, rad, p)


def circle(x, y, radius, c, a=1, w=0):
    cv.drawCircle(x, y, max(radius, 0), paint(c, a, w))


def poly(points, c, a=1, w=0):
    path = sk.Path()
    path.moveTo(*points[0])
    for p in points[1:]:
        path.lineTo(*p)
    if not w:
        path.close()
    cv.drawPath(path, paint(c, a, w))


def line(x, y, u, v, c, w=2, a=1):
    cv.drawLine(x, y, u, v, paint(c, a, w))


@lru_cache(maxsize=200)
def face(size, b):
    f = sk.Font(
        fonts.matchFamilyStyle(
            "PingFang SC", sk.FontStyle(b, 5, sk.FontStyle.kUpright_Slant)
        ),
        size,
    )
    f.setSubpixel(True)
    f.setEdging(sk.Font.Edging.kAntiAlias)
    return f


def label(s, x, y, size, c=ink, b=600, center=False, a=1):
    f = face(size, b)
    if center:
        x -= f.measureText(s) / 2
    cv.drawString(s, x, y, f, paint(c, a))


def at(x, y, k=1, angle=0):
    cv.save()
    cv.translate(x, y)
    cv.rotate(angle)
    cv.scale(k, k)


def mark(x, y, k=1, dark=True):
    at(x, y, k)
    if dark:
        poly([(0, 22), (36, 2), (72, 22), (72, 31), (36, 12), (0, 31)], "ffb900")
        poly([(0, 33), (10, 39), (10, 56), (34, 70), (34, 81), (0, 61)], white)
        poly([(72, 33), (62, 39), (62, 56), (38, 70), (38, 81), (72, 61)], white)
        poly([(36, 20), (55, 31), (55, 51), (36, 62), (17, 51), (17, 31)], "ffbb00")
    else:
        cv.drawImageRect(
            logo, r(-10, -3, 92, 92), sk.SamplingOptions(sk.FilterMode.kLinear)
        )
    cv.restore()


@lru_cache(maxsize=4)
def backdrop(kind):
    """重复使用静态材质，减少渲染开销。"""
    light = kind == "day"
    cover = kind == "poster"
    cx = 1440 if kind in ("poster", "hero") else 950
    box(
        0,
        0,
        W,
        H,
        grad(0, 0, 0, H, *(["f1f6fa", "fbfaf5"] if light else ["102b41", "081724"])),
    )
    radial = sk.GradientShader.MakeRadial(
        (cx, 540), 1080, [col("ffedd3" if light else "327c8e", 0.46), col("137177", 0)]
    )
    box(0, 0, W, H, radial)
    for x in range(0, W, 41):
        for y in range(4, H, 41):
            opacity = 0.14 * min(1, max(0, (x - 680) / 500)) if cover else 0.077
            circle(x, y, 1.5, ink if light else sea, opacity)
    if kind in ("poster", "hero"):
        for i in (355, 425, 495):
            circle(cx, 540, i, sea, 0.17, 1.25)
    return surface.makeImageSnapshot()


def header(t, light):
    mark(82, 54, 0.72, not light)
    label("泰华智能体蜂巢", 158, 99, 36, ink if light else white)
    label(
        "采购对账   /   模拟数据演绎", 1454, 99, 31, muted if light else "b4d9de", 500
    )
    box(78, 1038, (W - 156) * t / length, 4, "e4a629" if light else gold, 2)


def carton(x, y, k, i):
    """三种纸箱的等轴投影、封箱带、条码及物品图案。"""
    at(x, y, k)
    top, l1, l2, r1, r2 = [
        ("fff0b7", "ffd673", "ffb631", "ec9317", "cf6912"),
        ("bdf6eb", "75e1d0", "39bcaa", "25a79e", "087371"),
        ("e5f1ff", "abdcfa", "76baf3", "5798cd", "36649a"),
    ][i]
    poly(
        [(0, -151), (150, -76), (0, 0), (-150, -76)],
        grad(-146, -95, 140, -60, white, top, l1),
    )
    poly([(-150, -76), (0, 0), (0, 164), (-150, 87)], grad(-129, -65, -3, 152, l1, l2))
    poly([(0, 0), (150, -76), (150, 87), (0, 164)], grad(122, -110, 14, 177, r1, r2))
    poly([(-150, -76), (0, 0), (150, -76)], white, 0.55, 2)
    poly([(-95, -104), (-54, -124), (96, -48), (54, -27)], navy, 0.28)
    poly(
        [(54, -27), (96, -48), (96, 24), (84, 24), (74, 35), (63, 34), (54, 43)],
        ink,
        0.43,
    )
    line(-74, -114, 74, -37, ink, 2, 0.38)
    line(74, -37, 74, 31, ink, 2, 0.46)
    # 仓储标签
    cv.save()
    cv.skew(0, -0.504)
    box(34, 91, 85, 45, "fffdf2", 4)
    for j, n in enumerate([2, 4, 1, 5, 3, 2, 4, 2, 1, 3, 5, 1, 3]):
        box(41 + j * 5.4, 99, n * 0.83, 26, ink)
    cv.restore()
    cv.save()
    cv.skew(0, 0.504)
    cv.translate(-76, 77)
    circle(0, 0, 48, white, 0.8)
    if i == 0:
        poly([(-28, 29), (-24, 9), (13, -28), (28, -13), (-9, 24)], ink)
        line(9, -18, 18, -9, white, 3)
        poly([(-15, 9), (-8, 16), (-20, 21)], gold)
    elif i == 1:
        circle(-4, -3, 26, teal)
        circle(-4, -3, 11, white)
        poly([(-4, 23), (30, 23), (30, 9), (8, 9)], teal)
    else:
        box(-30, -20, 60, 40, ink, 4)
        poly([(-29, -17), (0, 4), (29, -17)], white, 1, 4)
    cv.restore()
    cv.restore()


def pile(t, center=1410):
    cv.drawOval(r(center - 371, 735, 742, 116), paint("060f18", 0.44))
    for w in [790, 690, 580]:
        cv.drawOval(r(center - w / 2, 795 - w / 8, w, w / 4), paint(sea, 0.28, 1.5))
    # 错开落位，落下后不反向播放。
    for i, (dx, dy, k) in enumerate(
        [(156, 477, 1.04), (-139, 573, 1.19), (115, 686, 0.87)]
    ):
        f = ease(t, 0.10 + i * 0.43, 0.88)
        if f:
            carton(center + dx, dy - 940 * (1 - f) ** 2, k, i)
    for j in range(3):
        angle = t * 0.4 + j * 2.08
        circle(
            center + 425 * cos(angle),
            540 + 425 * sin(angle),
            5,
            gold if j == 1 else sea,
        )


def poster():
    cv.drawImage(backdrop("poster"), 0, 0)
    mark(109, 87)
    label("泰华智能体蜂巢", 210, 148, 48, white)
    label("16", 1707, 152, 70, "ffe698")
    label("业务场景     /     采购对账", 114, 369, 47, sea)
    label("两张表，", 109, 548, 124, white)
    label("为什么对不上？", 109, 734, 119, gold)
    # 两本账册和一枚放大镜，沿用片库深蓝、青色线条及右侧图标。
    for x, y in [(1290, 304), (1202, 389)]:
        box(x + 12, y + 13, 379, 341, "051e2d", 22, 0.79)
        box(x, y, 379, 341, "173951", 22)
        box(x, y, 379, 341, "81cddf", 22, 1, 5)
        for i in range(3):
            dy = y + 82 + 86 * i
            line(x + 126, dy, x + 328, dy, sea, 9)
            poly([(x + 43, dy), (x + 61, dy + 18), (x + 87, dy - 20)], gold, 1, 10)
    line(1619, 670, 1734, 785, ink, 48)
    line(1619, 670, 1734, 785, gold, 29)
    circle(1555, 605, 119, "0e2c41", 0.97)
    circle(1555, 605, 105, gold, 1, 14)
    label("?", 1554, 651, 131, white, 600, True)


def intro(t):
    pile(t)
    label("采购对账", 132, 306, 47, sea, 500)
    line(365, 290, 504, 290, gold, 4)
    switch = ease(t, 3.66, 0.58)
    if switch < 1:
        for j, name in enumerate(("采购单", "收货记录")):
            y = 499 + 184 * j
            alpha = ease(t, -0.45 + j * 0.62, 0.62) * (1 - switch)
            label(name, 132 - switch * 52, y, 81, white, 600, False, alpha)
            amount = ease(t, 1.59 + j * 0.35, 0.62)
            label(
                "30",
                614 - switch * 52,
                y + 6,
                135,
                gold if j else sea,
                600,
                False,
                alpha * amount,
            )
            label("箱", 817 - switch * 52, y, 54, white, 500, False, alpha * amount)
    if switch:
        label("两张表，", 124, 498 + 60 * (1 - switch), 118, white, 600, False, switch)
        start = ease(t, 4.14, 0.68)
        label(
            "为什么对不上？", 124, 688 + 55 * (1 - start), 115, gold, 600, False, start
        )


def paper(x, y, w, h):
    box(x + 10, y + 24, w - 20, h - 8, "23415a", 26, 0.10, blur=24)
    box(x, y, w, h, white, 26)
    box(x, y, w, h, "bdcfd3", 26, 0.47, 2)


def sheet(t, receipt):
    transition = ease(t, 7.68 + 0.22 * receipt, 0.73)
    x = 115 + 867 * receipt
    at(x, 177 + (1 - transition) * 80)
    paper(0, 0, 815, 482)
    color = teal if receipt else navy
    box(45, 49, 12, 47, colors[receipt], 6)
    label("收货记录" if receipt else "采购单", 82, 92, 53, color)
    label("合计  30 箱", 548, 86, 39, color)
    cols = [45, 229, 430, 628] if receipt else [45, 308, 604]
    data = (
        [
            ["收货单号", "订单号", "品名", "箱数"],
            ["R21", "P101", "铅笔", "10"],
            ["R21", "P101", "铅笔", "10"],
            ["R23", "P103", "信封", "10"],
        ]
        if receipt
        else [
            ["订单号", "品名", "箱数"],
            ["P101", "铅笔", "10"],
            ["P102", "胶带", "8"],
            ["P103", "信封", "12"],
        ]
    )
    for j, row in enumerate(data):
        y = 183 + j * 82
        if j:
            line(42, y - 54, 765, y - 54, "dbe6e9")
        for x, labeltext in zip(cols, row):
            label(
                labeltext, x, y, 40 if j else 33, ink if j else muted, 550 if j else 450
            )
    focus = ease(t, 11.8, 0.62)
    box(cols[receipt] - 14, 128, 162, 329, "eaad18", 13, focus, 4)
    cv.restore()


def request(t):
    sheet(t, 0)
    sheet(t, 1)
    start = ease(t, 9.9, 0.63)
    at(115, 718 + (1 - start) * 409)
    box(0, 0, 1682, 156, navy, 24)
    label("向蜂巢提问", 46, 94, 44, sea)
    prompt = "按订单号逐行比对，标出差异，保留原表。"
    step = min(len(prompt), round(max(0, t - 10.68) * 5.1))
    label(prompt[:step], 337, 95, 53, white)
    if step < len(prompt):
        box(343 + step * 53, 49, 4, 58, gold, 2)
    cv.restore()


def comparison(t):
    # 订单作横向基准，三行差异逐步落入同一张对账表。
    v = ease(t, 22.70, 0.77) + ease(t, 28.78, 0.77)
    card = ease(t, 16.96, 0.72)
    at(105, 244 + 88 * (1 - card))
    label("采购对账表", 0, -18, 63)
    label("收货记录 − 采购单", 1194, -23, 43, muted, 500)
    paper(0, 38, 1710, 599)
    for x, name in zip(
        [58, 290, 552, 855, 1376], ["订单号", "品名", "采购单", "收货记录", "表上差额"]
    ):
        label(name, x, 125, 40, muted, 500)
    box(18, 166 + v * 150, 1674, 145, "fff3c8", 19)
    box(18, 166 + v * 150, 1674, 145, "ebb728", 19, 1, 3.5)
    for i, (goods, start, stamp) in enumerate(
        zip(products, [17, 23, 29], [19.80, 26.12, 33.31])
    ):
        y = 256 + i * 150
        show = ease(t, start, 0.56)
        reveal = ease(t, stamp, 0.63)
        compare = ease(t, stamp - 1.05, 0.64)
        label(f"P10{i + 1}", 57, y, 52)
        carton(319, y - 23, 0.292, i)
        label(goods, 394, y, 49)
        label(["10 箱", "8 箱", "12 箱"][i], 554, y, 55)
        if show:
            item = ["R21   10 箱", "未找到记录", "R23   10 箱"][i]
            label(item, 858 + 32 * (1 - compare), y, 47, teal, 600, False, compare)
            if not i:
                label(
                    "R21   10 箱",
                    1113 + 25 * (1 - reveal),
                    y,
                    46,
                    red,
                    600,
                    False,
                    reveal,
                )
            label(
                ["+10 箱", "−8 箱", "−2 箱"][i],
                1379,
                y + 20 * (1 - reveal),
                55,
                red,
                600,
                False,
                reveal,
            )
        else:
            line(860, y - 19, 1046, y - 19, "d2dfe1", 7)
    cv.restore()


def offset(t):
    label("收货记录  −  采购单", 960, 228, 55, white, 600, True)
    f = ease(t, 39.84, 0.81)
    for i, (x, stamp, delta) in enumerate(
        zip([410, 958, 1510], [36, 37.52, 38.33], ["+10", "−8", "−2"])
    ):
        u = ease(t, stamp, 0.69)
        if u:
            at(x, 472 + 870 * (1 - u) ** 2 - 52 * f, 1 - 0.18 * f)
            cv.drawOval(r(-175, 142, 350, 46), paint("061a26", 0.65))
            carton(0, -13, 0.94, i)
            label(products[i], -81, 297, 52, white, 600, True)
            label(delta, 105, 302, 80, gold if i == 0 else sea, 600, True)
            cv.restore()
    if f:
        line(244, 742, 1676, 742, sea, 2, 0.62 * f)
        label("合计差额    0 箱", 960, 856 + 53 * (1 - f), 73, gold, 600, True, f)


def audit(t):
    show = ease(t, 47.24, 0.8)
    at(446 - show * 325, 181)
    paper(0, 0, 1026, 668)
    label("采购对账表", 65, 108, 62)
    label("初稿", 830, 99, 43, red)
    for i, (name, info) in enumerate(
        zip(products, ["收货单 R21 重复登记", "缺少收货记录", "收货记录少 2 箱"])
    ):
        u = ease(t, 44 + i * 0.77, 0.59)
        y = 239 + i * 147
        line(65, y - 84, 951, y - 84, "ccdede")
        label("P10" + str(i + 1), 67, y, 48, muted)
        label(name, 268, y, 49)
        label(info, 437 + 36 * (1 - u), y, 45, red, 600, False, u)
    cv.restore()
    if show:
        x = 1405 + 775 * (1 - show)
        at(x, 520, 1, -3)
        box(-248, -315, 525, 628, teal, 26)
        box(-222, -287, 474, 564, white, 17)
        box(-90, -336, 195, 78, navy, 13)
        label("签收单", 18, -133, 57, ink, 600, True)
        for j in range(4):
            line(-162, -62 + 55 * j, 180 - 64 * (j % 2), -62 + 55 * j, "cadadf", 10)
        label("待仓库核实", 9, 215, 53, red, 600, True, ease(t, 48.96, 0.55))
        cv.restore()
        lens = ease(t, 48, 0.94)
        if lens:
            at(x - 154 + lens * 65, 398 + 94 * ease(t, 49, 0.99), lens)
            line(53, 53, 159, 159, navy, 26)
            circle(0, 0, 92, sea, 0.28)
            circle(0, 0, 94, navy, 1, 16)
            circle(0, 0, 83, gold, 1, 6)
            cv.restore()


def follow(t):
    label("在新对话里接着核对", 959, 266, 75, white, 600, True)
    for i, (x, name, timing, word) in enumerate(
        zip(
            [412, 950, 1488],
            ["签收单", "对账表 · 初稿", "对账表 · 修订稿"],
            [53, 55.23, 58.38],
            ["补充凭证", "输入 @ 引用", "核实后另存"],
        )
    ):
        u = ease(t, timing, 0.68)
        if not u:
            continue
        at(x, 541 + 866 * (1 - u) ** 2)
        cv.save()
        cv.rotate([-5, 4, -3][i])
        box(-112, -147, 240, 288, "081a2b", 23)
        box(-120, -160, 240, 292, "ffeba5" if i == 2 else "f4fbfa", 18)
        for j in range(4):
            line(-74, -39 + 39 * j, 57 - 28 * (j % 2), -39 + 39 * j, "8ca3ad", 9)
        if i == 1:
            label("@", 8, -66, 75, teal, 600, True)
        else:
            box(-79, -112, 69, 30, gold if i == 0 else navy, 7)
        cv.restore()
        label(name, 0, 239, 55, white, 600, True)
        label(word, 0, 317, 43, sea if i < 2 else gold, 500, True)
        cv.restore()
        if i == 1:
            line(643, 515, 707, 515, sea, 8, u)
            line(675, 483, 675, 547, sea, 8, u)
        if i == 2:
            line(1160, 515, 1274, 515, sea, 8, u)
            poly([(1246, 485), (1274, 515), (1246, 545)], sea, u, 8)


def outro(t):
    u = ease(t, 60.95, 0.69)
    k = 2.45 + 0.3 * u
    mark(960 - 36 * k, 260 + 16 * (1 - u), k)
    label("泰华智能体蜂巢", 960, 647, 94, white, 600, True, u)
    line(896, 728, 1024, 728, gold, 4, u)
    label(
        "企业内网的智能体工作平台",
        960,
        831,
        44,
        "bfd5e0",
        450,
        True,
        ease(t, 61.48, 0.71),
    )


def frame(t, clean=False):
    shot = t + 0.26
    kind = (
        "hero" if shot < 8 else "day" if 8 <= shot < 36 or 44 <= shot < 53 else "night"
    )
    cv.drawImage(backdrop(kind), 0, 0)
    scene = next(
        fn
        for end, fn in [
            (8, intro),
            (17, request),
            (36, comparison),
            (44, offset),
            (53, audit),
            (61, follow),
            (65, outro),
        ]
        if shot < end
    )
    cv.save()
    cv.clipRect(r(0, 0, W, 926))
    scene(t)
    cv.restore()
    if shot < 61 and not clean:
        header(t, kind == "day")
        for start, end, text in cues:
            if start <= t < end:
                label(text, 960, 988, 48, ink if kind == "day" else white, 500, True)
                break
    for cut in (8, 17, 36, 44, 53, 61):
        if cut - 0.52 < t < cut:
            u = ease(t, cut - 0.52, 0.52)
            for off, c in [(-138, gold), (0, navy)]:
                z = u * 4580 - 2220 + off
                poly([(z, 0), (z + 2180, 0), (z + 2030, H), (z - 150, H)], c)


def still():
    return Image.fromarray(
        surface.toarray(colorType=sk.ColorType.kRGBA_8888_ColorType)
    ).convert("RGB")


def assets():
    poster()
    cover = root / "src/assets/videos/reconcile.webp"
    still().save(cover, quality=86, method=6)
    assert cover.stat().st_size < 100000
    frame(42, True)
    still().resize((672, 378), Image.Resampling.LANCZOS).save(
        root / "src/assets/scenes/reconcile.webp", quality=88, method=6
    )


def preview():
    sheet = Image.new("RGB", (1599, 1200))
    times = [2.98, 6, 14, 21, 27, 34.6, 39.7, 41.5, 46.9, 50.8, 59.5, 63]
    for n, t in enumerate(times):
        frame(t)
        pic = still()
        pic.save(folder / f"{n:02}-frame.png")
        sheet.paste(
            pic.resize((533, 300), Image.Resampling.LANCZOS),
            ((n % 3) * 533, n // 3 * 300),
        )
    sheet.save(folder / "frames.jpg", quality=94)


def render():
    out = folder / "reconcile.mp4"
    target = root / "public/films/reconcile.mp4"
    ff = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        "1920x1080",
        "-framerate",
        str(FPS),
        "-i",
        "pipe:0",
        "-i",
        folder / "master.wav",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "17",
        "-threads",
        "5",
        "-pix_fmt",
        "yuv420p",
        "-g",
        str(FPS * 2),
        "-vf",
        "scale=out_color_matrix=bt709",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        out,
    ]
    with subprocess.Popen(ff, stdin=subprocess.PIPE) as job:
        for n in range(FPS * length):
            frame(n / FPS)
            job.stdin.write(
                surface.toarray(colorType=sk.ColorType.kRGBA_8888_ColorType)
            )
        job.stdin.close()
        if job.wait():
            raise RuntimeError("视频编码失败")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-xerror", "-i", out, "-f", "null", "-"], check=True
    )
    raw = out.read_bytes()
    assert 0 < raw.index(b"ftyp") < raw.index(b"moov") < raw.index(b"mdat")
    target.write_bytes(raw)


if __name__ == "__main__":
    folder.mkdir(parents=True, exist_ok=True)
    if "--preview" in sys.argv:
        preview()
    if "--assets" in sys.argv:
        assets()
    if "--render" in sys.argv:
        render()
