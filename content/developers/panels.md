---
title: 开发业务面板
description: 用HTML或ZIP交付业务页面，调用业务API，预览和下载聊天生成的报表。
section: developers
order: 70
updated: '2026-12-21'
sources:
  - docs/11-手册/07-业务系统集成手册/04-业务面板对接指南.md
  - examples/panels/report-center/PANEL.md
  - examples/skills/report-sample/SKILL.md
  - docs/02-设计/02-能力设计/CAP-013-业务面板与个人定制.md
  - docs/02-设计/02-能力设计/CAP-022-业务系统公共属性与统一身份.md
  - packages/http-contracts/src/panel-resources.ts
  - packages/http-contracts/src/panel-frame-bridge.ts
  - docs/12-交流材料/20260921-业务面板对接/蜂巢业务面板对接手册.md
  - docs/11-手册/03-管理员控制台操作手册/04-业务系统与企业资源.md
---

# 开发业务面板

业务面板把经常查看的数据或操作入口做成员工可直接打开的页面。正常打开企业面板或已保存个人面板，不需要启动聊天、模型或员工Runtime；页面通过浏览器访问自己的业务API。

蜂巢负责页面版本、文件交付和当前员工的上下文；业务网关负责身份检查，业务系统负责数据与操作权限。面板不是一个能上传任意后端程序的应用托管环境。

想把聊天生成的月报放进面板？下方第6节提供[经营报表面板](/examples/report-center.zip)和[生成示例月报Skill](/examples/report-sample.zip)，两个ZIP分别上传。请先核对工作台是否支持`window.hivePanel.files`。

## 1.准备页面包

```text
workorders-panel.zip
├── index.html
├── PANEL.md
├── api.json
├── js/
│   └── app.js
├── css/
│   └── style.css
└── images/
    └── workorders.svg
```

包内只有一个HTML入口，名称不一定是`index.html`。`PANEL.md`描述用途、操作步骤和影响；`api.json`是有效JSON对象，供工程师和智能体阅读，不是蜂巢替业务API执行的协议。也可以单独上传HTML，再在表单补齐两份说明。

可以去掉一个统一外层目录；不要把开发依赖、多份HTML或本机目录一起打包。ZIP上传最多51MiB。解压后单文件最多10MiB、总量50MiB、最多512项，说明和API文档也计入。包内请使用正常的相对路径和普通文件。蜂巢不执行npm安装、构建或服务端代码，前端项目应先自行构建为静态文件。

包内资源使用相对引用：

```html
<link rel="stylesheet" href="./css/style.css">
<script src="./js/app.js" defer></script>
<img src="./images/workorders.svg" alt="工单示意">
```

CSS中的路径相对CSS文件，例如`url('../images/workorders.svg')`。以`/`开头的路径会指向蜂巢站点根目录，不是包内目录。文件名大小写必须一致，不拼接临时文件授权地址。

## 2.异步取得业务上下文

```javascript
const context = await window.hivePanel.getSystemContext('workorders');
```

|字段|用途|
|---|---|
|`system_key`|本次目标系统标识|
|`revision`|公共属性修订号|
|`properties`|字符串值组成的公共配置，如双方约定的`api_base_url`|
|`access_token`|短期业务Token，仅在内存中用于调用|
|`expires_at`|ISO格式过期时间；没有Token时为`null`|

缺少或停用身份客户端时，公共属性仍可读取，但`access_token`和`expires_at`为`null`。需要认证的面板应停止调用并提示检查配置，不能发送`Bearer null`。

旧的`window.hivePanel.apiBaseUrl`和`requestHeaders`不再使用。不要打印、展示或序列化整个`context`；需要调试时只选择不含身份的字段，并检查公共属性是否适合展示。

面板只能取得当前适用且员工获准系统的上下文。通用面板需要明确选择获准系统，不能静默选择目录第一项。系统资格和面板资源资格必须同时满足。

## 3.按按钮发起只读查询

以下假设业务方约定`GET /api/workorders`返回`{"items":[{"title":"..."}]}`；这不是蜂巢固定接口，应替换成实际业务契约。把按钮和脚本放入HTML，或移入随包的JavaScript。

```html
<button id="load">查询工单</button>
<p id="notice" role="status"></p>
<ul id="results"></ul>
<script>
const button = document.querySelector('#load');
const notice = document.querySelector('#notice');
const results = document.querySelector('#results');
button.addEventListener('click', async () => {
  button.disabled = true;
  results.replaceChildren();
  notice.textContent = '正在查询……';
  try {
    const context = await window.hivePanel.getSystemContext('workorders');
    const base = context.properties.api_base_url;
    if (!base || !context.access_token) throw new Error('系统尚未准备好');
    const response = await fetch(`${base.replace(/\/$/, '')}/api/workorders`, {
      credentials: 'omit',
      headers: { Authorization: `Bearer ${context.access_token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('查询未完成');
    const result = await response.json();
    if (!Array.isArray(result.items)) throw new Error('格式不符合约定');
    for (const item of result.items) {
      const row = document.createElement('li');
      row.textContent = String(item.title ?? '未命名工单');
      results.append(row);
    }
    notice.textContent = `已读取${result.items.length}条工单`;
  } catch {
    notice.textContent = '查询未完成，请检查系统资格、账号关联、权限与跨域设置';
  } finally {
    button.disabled = false;
  }
});
</script>
```

使用同次上下文中的业务地址和Token，读取结果用`textContent`，不把业务文本拼成HTML。长时间打开的面板在后续操作前重新取得临近过期的上下文；Token不进入URL、文件、localStorage、sessionStorage或日志。

## 4.业务网关配置跨域

面板在单层`sandbox="allow-scripts"`的iframe中运行，没有`allow-same-origin`。浏览器业务请求通常带`Origin: null`，Authorization头触发OPTIONS预检。

以只读GET为例，业务网关需允许适用的预检：

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: null
Access-Control-Allow-Methods: GET, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type
Vary: Origin
```

实际业务响应和错误响应也要带适用跨域头。OPTIONS不执行业务操作，随后真正的请求必须逐次核验Token和业务权限。`Origin:null`不是可信身份，其它页面也能构造；面板使用`credentials:'omit'`，不依赖业务Cookie。

面板代码以及它加载的远程脚本可以读取交给面板的短期Token。远程脚本不受面板包摘要保护，因此代码来源和外部依赖需要由面板提供方维护。iframe隔离不代表业务页面能安全执行任意不可信代码。

## 5.交付、更新与验证

首次接入时在管理台建立面板并分配给员工。日常从本机更新一个或多个已有面板，见[用HiveBridge发布面板、Skill和知识库文档](/docs/developers/hive-bridge/)，可以先离线演练，再选环境发布。

1. 管理员上传业务面板，核对标识、名称、说明、适用系统与包内文件。
2. 保存后检查草稿，发布版本，再确认测试员工所属能力组同时包含该系统和面板。
3. 从员工工作台打开，核对相对资源、上下文、真实查询、未关联、无权限、过期和撤权。
4. 业务方修改页面后上传完整新版并发布；员工重新打开或刷新读取当前版本。

管理端预览会执行脚本但不提供员工上下文；普通浏览器单独打开HTML也没有蜂巢身份桥接。界面可用合成数据单独调试，身份与CORS仍须在实际隔离面板中验证。

员工可保存个人副本后“聊天修改”。副本独立维护，企业更新不会覆盖；关闭编辑保留草稿，保存与历史恢复生成新版本。**员工预览使用真实身份，可能产生真实业务操作**，不要在页面加载时自动发出写请求。

只撤销面板资源不会收回员工已有系统资格，已交付Token最多仍可能有效5分钟；需要立即停止该系统业务身份，应撤销系统资格。出现错误时按[接入排查](/docs/developers/troubleshooting/)定位，不能把“预览已打开”当成业务成功。

## 6.展示工作空间中的报表

[下载经营报表面板](/examples/report-center.zip) · [下载配套Skill](/examples/report-sample.zip)

### 从聊天生成第一份月报

1. 管理员将经营报表ZIP上传为业务面板，将生成示例月报ZIP上传为企业Skill。核对面板的只读目录，发布两个包并把业务系统、面板和Skill分配给测试员工。
2. 员工在聊天中发送“请使用report-sample生成2026年12月模拟销售报表”。示例仅使用Python标准库，所有金额均为模拟数据。也可以在支持AI副驾的面板中点击“生成示例月报”发起对话。
3. 等待聊天回复生成成功，打开“经营报表”或点击“刷新”。切换网页里的金额与占比，点开Excel的“说明”工作表，再下载原件。重复生成会另存一组文件。
4. 接入自己的报表时，让生成脚本和面板使用同一目录。文件写完后再移入目录。面板每次刷新都重新读取，无需重新发布。

### 声明只读目录

在ZIP根目录的`PANEL.md`开头填写以下内容。只需要个人目录时删掉`team`一行。使用团队目录时将占位符替换为实际共享目录ID。

```yaml
---
name: report-center
display_name: 经营报表
description: 查看聊天生成的月报
file_directories:
  sales: ~/reports/sales
  team: /shared/<共享目录ID>/reports/sales
---
```

`~`指登录员工在蜂巢中的主目录。共享目录还要求当前员工是成员。使用专门存放报表的子目录，不能填整个主目录、隐藏根目录或个人技能目录。别名以小写字母开头，可含小写字母、数字、下划线和连字符，最长32个字符，最多16个目录。

**发布前核对目录范围。** 面板脚本及其引用的第三方脚本可以读取声明目录及其子目录的文件内容。此能力仅在已发布的上传面板中开放，管理端静态预览、本地跳转示例、外部网页、个人面板与草稿不提供目录访问。页面脚本不能靠修改调用参数增加目录。

### 在指定区域预览

在面板自己的HTML中预留一个有高度的容器。下面的示例打开第一个可预览文件，下载操作由员工点击按钮触发。

```html
<button id="save" disabled>下载原件</button>
<div id="preview" style="height:70vh"></div>
<script type="module">
  const files = window.hivePanel.files;
  const root = 'sales';
  const preview = document.querySelector('#preview');
  const save = document.querySelector('#save');
  try {
    const page = await files.list({ root, path: '', sort: 'modified_desc' });
    const file = page.entries.find(item => item.previewType);
    if (file) {
      await files.preview(file.path, preview, { root });
      save.disabled = false;
      save.onclick = () => files.download(file.path, { root });
    } else {
      preview.textContent = '当前页暂无可预览报表';
    }
  } catch (error) {
    preview.textContent = '请检查目录是否已创建、面板是否已发布及当前文件权限。';
  }
</script>
```

### 接口速查

所有方法返回Promise。只声明一个目录时可省略`root`。路径相对于所选目录，直接传中文、空格等原始字符，无需编码。

|调用|结果|
|---|---|
|`files.list({root, path, keyword, sort, cursor, recursiveModifiedAt})`|返回`entries`和`nextCursor`。根目录用空字符串。按名称筛选当前目录，排序可选`name`或默认的`modified_desc`。下一页沿用筛选、排序和递归时间设置，将返回的游标传给`cursor`，直到游标为空。|
|`files.preview(path, container, options)`|容器可传元素或CSS选择器。返回实例支持`open(path)`、`refresh()`和`destroy()`。同一容器再次预览会替换前一份。|
|`files.download(path, {root})`|下载原件到员工电脑。|
|`files.readText(path, {root})`|读取UTF-8字符串，最多1MiB。例如用JSON.parse处理报表数据。|
|`files.readBlob(path, {root})`|读取二进制Blob，最多100MiB。可用于自定义图表和图片。|

每项包含`name`、`path`、`kind`（FILE或DIRECTORY）、`size`（字节）、`modifiedAt`、`extension`和`previewType`。目录可用返回的路径再次列举。预览类型为空的文件仍可下载。

**按目录内最近一次修改排序**。比如将报表按月份存放，今天改了上个月目录里的日报，希望上个月排在前面，可以这样查询。

```js
const page = await files.list({ root: 'sales', path: '', sort: 'modified_desc', recursiveModifiedAt: true });
```

`recursiveModifiedAt`是可选布尔值，默认`false`，此时`modifiedAt`表示文件或目录自身的最后修改时间（UTC）。开启后，目录取自身、所有下级目录和普通文件中最新的修改时间，空目录和文件仍返回自身时间。接口只列出当前层，先列目录再列文件，`modified_desc`按返回的时间在各组内倒序排列。

个人目录和团队目录都支持此参数。每次查询都会扫描匹配目录下的所有层级，跳过符号链接，不修改磁盘时间。文件多时建议缩小查询路径。

`options`支持`root`、`toolbar`、`fileName`、`download`、`fullscreen`和`zoom`。HTML默认隐藏工具栏，其它格式默认显示。PDF、Word和图片可传初始缩放倍数，例如1.2。全屏取决于浏览器支持。

### 文件格式与限制

|格式|预览方式|
|---|---|
|HTML、HTM|每个资源最多20MiB。支持脚本、图表及同目录或下级目录的相对资源。引用脚本、样式、图片和JSON时使用相对路径。离线使用时请把依赖随报告保存。报表独立运行，不能使用面板身份接口。|
|PDF|最多100MiB。翻页、跳转、缩放和搜索。扫描件没有文字层时只能阅读。|
|DOCX|最多30MiB。展示正文、图片、表格与分页，字体和版式可能有差异。旧版DOC请下载打开。|
|XLSX、XLS、CSV、TSV|最多30MiB。切换工作表、调整列宽、搜索和复制单元格。优先显示保存的计算值，未保存结果时显示公式。生成文件时请同时写入公式与计算结果。复杂图表和透视表请查看原件。CSV、TSV使用UTF-8。|
|PNG、JPEG、GIF、WebP|最多10MiB，可缩放、拖动和旋转。|
|Markdown、文本和常见代码|最多1MiB。Markdown可切换原文，代码按扩展名高亮。|

预览不会改写文件。超限、加密或解析失败时可下载原件。目录尚未创建时先完成一次报告生成。下载或读取权限失效时，请重新打开面板并检查分配和团队成员资格。
