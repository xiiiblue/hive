# 蜂巢网站

蜂巢的产品展示与公开文档网站，目标地址为[www.bluexiii.com/hive](https://www.bluexiii.com/hive/)。源码独立于蜂巢产品，放在`code/public/hive-os-site/`，与博客和ACDL网站并列；GitHub仓库为[xiiiblue/hive](https://github.com/xiiiblue/hive)。

首页主推一分钟的《认识蜂巢》，下方精选城市照明、知识库、定时任务、用量与预算四支演示。交班示例可以点选地图或工单查看负责人，也可以原地观看《从工单到周报》。向下滚动可切换五层功能图、查看工作台实景，再比较查工单、查知识库和刷新面板的请求路径。首页底部保留泰华智慧的《城市如常》和《灯火之下》。

顶栏分为产品、影片和文档。点“影片”随时进入影片库，点片名看全片，点章节从该处播放。全站搜索覆盖站内页面、各平台下载入口、影片章节和台词、具体功能和文档正文。系统架构图可按访问路径查看，功能目录可按角色和关键词筛选。文档支持章节导航、图片放大和打印。页面静态生成，阅读不依赖蜂巢后端或外部模型服务。

## 当前内容

|区域|内容|
|---|---|
|影片库|城市专题可按剧照选片，海报与列表可切换。16支影片共68章，支持按角色选片、检索台词、查看文字稿和下载字幕|
|企业部署与数据|单节点适用范围、模型与业务系统权限、文件保存和可下载的试点核对清单|
|练习|下载工单样表、复制请求、对照参考周报。采购对账影片另附两张模拟表|
|产品|认识蜂巢、员工数字分身、日常场景、首次使用、常见问题和功能架构与目录|
|使用专题|共5篇，包括[聊天里能直接问蜂巢什么？](https://www.bluexiii.com/hive/docs/tutorials/ask-hive/)、[聊天学习与经验复用](https://www.bluexiii.com/hive/docs/tutorials/chat-learning/)、[定时与邮件自动化](https://www.bluexiii.com/hive/docs/tutorials/automation-and-email/)、[个人业务面板与AI副驾](https://www.bluexiii.com/hive/docs/tutorials/personal-panels/)和[知识库与多渠道接入](https://www.bluexiii.com/hive/docs/tutorials/knowledge-and-connectors/)|
|架构|总体结构、任务生命周期、工作空间、模型网关、安全边界和HivePulse监控，共6篇|
|操作手册|员工与管理员各一册导读及10章，配有现行界面截图|
|开发对接|快速开始、开放API、异步任务、统一身份、Skill、MCP、业务面板、报表预览、批量发布和排查，共10篇|
|下载|HiveMobile（Android下载、iOS网页版说明和项目）、HiveDesktop和HiveBridge|
|研发实践|ACDL、HiveFlow、HiveFDE、HiveLaunch及设计取舍、工单教学例子等交流文章|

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

构建输出在`dist/`。`npm run check`执行Astro类型检查、静态构建及站点测试，核对影片和封面、站内链接、图片、锚点、规范URL、章节导航、完整正文搜索索引和公开内容中的敏感信息形状。依赖检查使用`npm audit --omit=dev --registry=https://registry.npmjs.org`。

本站只在SVGO的依赖范围内锁定`css-select`和`css-what`，让SVG选择器使用已修复的解析库。升级SVGO时，先在分支中移除这两项限制，检查依赖树、审计结果和构建页面，再决定是否仍需保留。

浏览器检查方法见[内容维护](docs/内容维护.md)。本地截图、失败日志和检查记录保存在`.verification/`，不进入Git。静态检查不代替浏览器或真实业务联调。

## 增补内容

- `src/lib/films.json`登记影片和章节。字幕与文字稿来源见[影片字幕](docs/影片字幕.md)。首项为首页主片，首页精选按影片标识指定。新增影片、分享章节和检查播放的方法见[内容维护](docs/内容维护.md#视频合集)。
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

`section`使用`product`、`tutorials`、`architecture`、`employee`、`admin`、`developers`或`insights`，与目录一致。`order`决定同组阅读顺序，预留数字间隔便于插入。站内正文链接使用`/docs/architecture/overview/`这种不带`/hive`的路径，渲染时统一加前缀；图片使用`/media/...`。已经公开的文件名即URL，不随标题改名而变化。

更多来源、公开化处理与更新规则见[内容维护](docs/内容维护.md)。

## GitHub Pages

`.github/workflows/pages.yml`在`main`推送后安装锁定依赖、检查并上传`dist/`，再发布GitHub Pages。仓库Pages来源使用GitHub Actions。

项目路径固定为`/hive`，继承账号用户站点的`www.bluexiii.com`域名，无需单独CNAME，不修改博客和ACDL仓库。后续迁移域名时，同时修改`astro.config.mjs`、`src/lib/content.ts`中的基础路径、规范URL、分享图地址、`public/robots.txt`与测试中的站点身份，再核对全部站内链接。

这项配置遵循[GitHub项目站点继承用户域名](https://docs.github.com/zh/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)和[Astro的GitHub Pages发布说明](https://docs.astro.build/en/guides/deploy/github/)。发布结果与实际检查记录在[建设与上线记录](docs/建设与上线记录.md)。
