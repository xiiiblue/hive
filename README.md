# 蜂巢网站

蜂巢的产品展示与公开文档网站，目标地址为[www.bluexiii.com/hive](https://www.bluexiii.com/hive/)。源码独立于蜂巢产品，放在`code/public/hive-os-site/`，与博客和ACDL网站并列；GitHub仓库为[xiiiblue/hive](https://github.com/xiiiblue/hive)。

首页主推一分钟的《认识蜂巢》。访客可按场景看影片、跳到某一章，或查看对应操作指南。在影片下方的交班示例中，点选地图或工单就能看到谁在跟进。常见问题收录在文档中心，首页的“使用指南”旁保留入口。顶栏按产品、影片和文档组织内容，搜索覆盖影片章节、具体功能和文档正文。系统架构图可以按访问路径查看，功能架构图支持切换五个图层，功能目录可以按关键词和角色筛选，文档支持全文搜索、章节导航、图片放大及打印。页面静态生成，阅读不依赖蜂巢后端或外部模型服务。

## 当前内容

|区域|内容|
|---|---|
|影片库|按主题或关键词查找演示，分章节观看后查阅操作指南|
|产品|认识蜂巢、员工数字分身、日常场景、首次使用和功能架构与目录|
|架构|总体结构、任务生命周期、工作空间、模型网关、安全边界，共5篇|
|操作手册|员工与管理员各一册导读及10章，配有现行界面截图|
|开发对接|快速开始、开放API、异步任务、统一身份、Skill、MCP、业务面板、批量发布和排查，共9篇|
|下载|HiveMobile（Android下载、iOS项目）、HiveDesktop和HiveBridge|
|研发实践|ACDL、HiveFlow及设计取舍、工单教学例子等交流文章|

操作图片使用真实Vue界面与合成数据；开放接口示例使用不可用域名与环境变量，不包含真实业务凭据或内部联调地址。产品仍按单企业内网、单节点与受控验证范围介绍，不宣称生产就绪。

## 本地运行

使用`.nvmrc`中的Node.js版本及npm，在网站目录执行：

```bash
npm ci
npm run dev
```

开发入口为`http://127.0.0.1:4327/hive/`。生成和检查：

```bash
npm run check
npm run preview -- --port 4328
```

构建输出在`dist/`。`npm run check`执行Astro类型检查、静态构建及11组站点测试，核对影片和封面、站内链接、图片、锚点、规范URL、章节导航、完整正文搜索索引和公开内容中的敏感信息形状。依赖检查使用`npm audit --omit=dev --registry=https://registry.npmjs.org`。

浏览器检查方法见[内容维护](docs/内容维护.md)。本地截图、失败日志和检查记录保存在`.verification/`，不进入Git。静态检查不代替浏览器或真实业务联调。

## 增补内容

- `src/lib/films.json`登记视频，首项为首页一分钟介绍，下方可按业务场景、核心能力和企业管理切换演示。首页底部和影片库的“关于泰华智慧”收录企业形象片《城市如常》和羲和照明智能体专题片《灯火之下》。增加视频和检查播放的方法见[内容维护](docs/内容维护.md#视频合集)。
- `content/`保存Markdown正文。新增文章会自动生成稳定的`/docs/{目录}/{文件名}/`路径，并进入文档目录、全文搜索、站点地图与前后篇导航。
- `src/pages/`保存产品展示页面，`src/components/`保存导航、概念图、架构图和阅读组件，`src/styles/global.css`定义通用样式，`src/styles/home.css`定义首页构图。新版视觉约定见[视觉设计](docs/视觉设计.md)。
- `public/media/`保存公开配图。原图与文案需要一起核对，不能仅靠文字扫描判定图片无敏感内容。
- `scripts/import-manuals.mjs`从产品仓库导入两册操作手册的公开章节、操作截图、HTML图表及样式、真实Logo、标签页图标和分享封面。默认读取`../../telchina/hive-os`，可设置`HIVE_MANUAL_SOURCE`指定产品工作树。运行`npm run import:manuals`前先核对来源。

新文章使用以下前置信息，正文从段落或二级标题开始：

```yaml
---
title: 文章标题
description: 说明文章为读者解决什么问题。
section: product
order: 50
updated: '2026-10-16'
sources:
  - docs/对应的来源材料.md
---
```

`section`使用`product`、`architecture`、`employee`、`admin`、`developers`或`insights`，与目录一致。`order`决定同组阅读顺序，预留数字间隔便于插入。站内正文链接使用`/docs/architecture/overview/`这种不带`/hive`的路径，渲染时统一加前缀；图片使用`/media/...`。已经公开的文件名即URL，不随标题改名而变化。

更多来源、公开化处理与更新规则见[内容维护](docs/内容维护.md)。

## GitHub Pages

`.github/workflows/pages.yml`在`main`推送后安装锁定依赖、检查并上传`dist/`，再发布GitHub Pages。仓库Pages来源使用GitHub Actions。

项目路径固定为`/hive`，继承账号用户站点的`www.bluexiii.com`域名，无需单独CNAME，不修改博客和ACDL仓库。后续迁移域名时，同时修改`astro.config.mjs`、`src/lib/content.ts`中的基础路径、规范URL、分享图地址、`public/robots.txt`与测试中的站点身份，再核对全部站内链接。

这项配置遵循[GitHub项目站点继承用户域名](https://docs.github.com/zh/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)和[Astro的GitHub Pages发布说明](https://docs.astro.build/en/guides/deploy/github/)。发布结果与实际检查记录在[建设与上线记录](docs/建设与上线记录.md)。
