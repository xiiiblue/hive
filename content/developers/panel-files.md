---
title: "在面板中预览工作空间报表"
description: "在业务面板中列出、搜索和预览蜂巢工作空间里的HTML、PDF、Word、Excel和图片文件。"
section: developers
order: 75
updated: '2026-12-31'
sources:
  - docs/11-手册/07-业务系统集成手册/04-业务面板对接指南.md
  - examples/panels/report-center/PANEL.md
  - examples/skills/report-sample/SKILL.md
---

除了调用外部业务API，业务面板还可以直接浏览、搜索、预览和下载蜂巢工作空间里的报表文件——例如员工在聊天中用Skill生成的交互式HTML月报、Excel明细表、Word文档、PDF或图片。

本能力通过`window.hivePanel.files`提供，既可以独立做成报表中心面板，也可以与[开发业务面板](/docs/developers/panels/)中的业务API能力组合使用。

## 1.用两个示例ZIP快速跑通

我们先提供了一套完整的模拟示例包，下载后直接上传即可体验“对话生成报表 → 面板即时浏览预览与下载”的闭环：

- [下载经营报表面板（report-center.zip）](/examples/report-center.zip)
- [下载生成示例月报Skill（report-sample.zip）](/examples/report-sample.zip)

按以下4步跑通体验：

1. **上传并授权**：管理员将`report-center.zip`上传为业务面板，将`report-sample.zip`上传为企业Skill；核对面板声明的只读目录无误后发布两个包，并在能力组中把对应业务系统、面板和Skill分配给测试员工。
2. **生成示例月报**：员工在聊天中发送“请使用report-sample生成2026年12月模拟销售报表”（示例脚本仅依赖Python标准库，所有金额均为模拟数据）；在支持AI副驾的面板中也可以直接点击“生成示例月报”发起对话。
3. **浏览预览与下载**：等待对话提示生成完成后，打开“经营报表”面板或点击“刷新”。可以切换HTML报表里的金额与占比视图、点开Excel的“说明”工作表，并点击下载原件。重复生成会另存为新一组文件。
4. **替换为你自己的报表**：让你的生成脚本与面板指向同一个工作空间目录；脚本应先写完临时文件再移入目标目录，避免面板读到半成品。面板每次刷新都会实时读取最新文件，无需重新发布面板包。

## 2.在PANEL.md中声明只读目录与安全边界

要让面板访问工作空间文件，必须在面板ZIP根目录的`PANEL.md`顶部通过YAML前置元数据声明`file_directories`：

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

只需访问个人目录时，删掉`team`一行即可；需要访问团队共享目录时，将`<共享目录ID>`替换为管理员提供的实际共享目录ID。

### 目录声明规则与安全边界

- **路径语义**：`~`指向当前登录员工在蜂巢中的个人主目录；`/shared/<共享目录ID>/...`指向团队共享目录，且要求当前员工是该共享目录成员。
- **专用子目录限制**：必须指向专门存放报表或产物的子目录，**不能声明整个个人主目录、隐藏根目录或个人技能目录**。
- **别名与数量上限**：目录别名须以小写字母开头，可包含小写字母、数字、下划线和连字符，最长32个字符；单个面板最多声明16个目录。
- **仅已发布上传面板开放**：目录读取能力仅对**已发布的上传面板**开放。管理端静态预览、本地跳转示例、外部网页、个人面板与未发布草稿均不提供工作空间目录访问。
- **发布前严格核对范围**：面板脚本无法通过修改调用参数越权读取未声明目录，但面板自身脚本及其引用的第三方脚本都可以读取已声明目录及其子目录内的全部文件，发布前请务必确认目录边界与第三方依赖来源。

## 3.window.hivePanel.files接口参考

### 特性检测与最小预览示例

在HTML中为预览器预留一个有明确高度的容器。调用前先检测`window.hivePanel?.files`是否可用，以便在管理端预览或不支持目录访问的模式下给出清晰提示：

```html
<button id="save" disabled>下载原件</button>
<div id="preview" style="height: 70vh"></div>
<script type="module">
  const preview = document.querySelector('#preview');
  const save = document.querySelector('#save');
  const files = window.hivePanel?.files;

  if (!files) {
    preview.textContent = '当前打开方式不支持工作空间文件预览，请从员工工作台打开已发布面板。';
  } else {
    const root = 'sales';
    try {
      const page = await files.list({ root, path: '', sort: 'modified_desc' });
      const file = page.entries.find((item) => item.previewType);
      if (file) {
        await files.preview(file.path, preview, { root });
        save.disabled = false;
        save.onclick = () => files.download(file.path, { root });
      } else {
        preview.textContent = '当前页暂无可预览报表';
      }
    } catch {
      preview.textContent = '文件加载失败，请检查目录是否已创建、面板是否已发布及当前文件权限。';
    }
  }
</script>
```

### 方法总览

所有方法均返回`Promise`。如果`PANEL.md`只声明了1个目录，调用时可省略`root`参数；`path`始终相对于所选目录根路径，直接传包含中文、空格的原始路径字符串即可，**无需做URL编码**。

|方法|用途与返回值|
|---|---|
|`files.list(params)`|列举单个目录层级，返回`{ entries, nextCursor }`，支持关键词筛选、排序与游标翻页|
|`files.preview(path, container, options)`|在指定DOM元素或CSS选择器容器内渲染预览，返回预览实例（支持`open(path)`、`refresh()`、`destroy()`）；同一容器再次预览会自动替换前一份|
|`files.download(path, { root })`|触发浏览器下载文件原件到员工电脑（预览类型为空的文件同样支持下载）|
|`files.readText(path, { root })`|以UTF-8字符串读取文件内容，上限1MiB（例如结合`JSON.parse`自行绘制图表）|
|`files.readBlob(path, { root })`|以二进制`Blob`读取文件内容，上限100MiB（适用于自定义渲染图片或二进制数据）|

### files.list参数与递归修改时间排序

|参数|类型|说明|
|---|---|---|
|`root`|string|目录别名（来自`PANEL.md`的`file_directories`）；仅声明1个目录时可省略|
|`path`|string|相对子目录路径，列举根目录时传空字符串`""`|
|`keyword`|string|可选，按文件名关键词筛选当前目录|
|`sort`|string|可选，默认`'modified_desc'`（按修改时间倒序），也可传`'name'`（按名称升序）或`'name_desc'`（按名称倒序）|
|`limit`|number|可选，指定每页最多返回条数，取1至500的整数，默认500|
|`cursor`|string|可选，翻页游标；请求下一页时保持筛选、排序与`recursiveModifiedAt`参数不变，传入上一页返回的`nextCursor`直到其为空|
|`recursiveModifiedAt`|boolean|可选，默认`false`。为`false`时`modifiedAt`取文件或目录自身的最后修改时间（UTC）；设为`true`时，目录取自身及全部下级目录与普通文件中最新的修改时间（空目录和文件仍返回自身时间）|

返回数组`entries`中的每一项包含：`name`、`path`、`kind`（`FILE`或`DIRECTORY`）、`size`（字节数）、`modifiedAt`、`extension`和`previewType`。遇到`kind === 'DIRECTORY'`的条目，可用其`path`继续调用`files.list`展开下级目录。

**按名称倒序只取最新一期日报**：例如`日报`下的子目录均按`YYYY-MM-DD`命名（月份和日期补齐两位），直接按名称倒序取第1条即可，事后补改旧日报也不会改变顺序：

```javascript
const { entries } = await files.list({
  root: 'sales',
  path: '日报',
  sort: 'name_desc',
  limit: 1,
});
const latestDir = entries[0]?.kind === 'DIRECTORY' ? entries[0].path : null;
```

**按目录内最新更新时间排序示例**：例如报表按月份分目录存放，今天更新了上个月目录中的某份日报，希望上个月目录排到最前面：

```javascript
const page = await files.list({
  root: 'sales',
  path: '',
  sort: 'modified_desc',
  recursiveModifiedAt: true,
});
```

关于`recursiveModifiedAt`的行为与性能说明：

- 无论是否开启该参数，接口都只返回当前这一层的条目，并按**先目录、再文件**分组，在各组内按`modified_desc`倒序排列。
- 个人目录与团队共享目录均支持该参数；查询时会自动跳过符号链接，且不会修改磁盘上的文件时间戳。
- 开启后每次查询都会扫描匹配目录下的所有子层级；**文件数量较多时建议先缩小`path`查询范围**，避免根目录全量深扫拖慢首屏。

### files.preview预览配置（options）

`files.preview(path, container, options)`中的`container`支持直接传DOM元素或CSS选择器字符串，第三个参数`options`支持以下配置项：

|选项|说明|
|---|---|
|`root`|目标目录别名（单目录面板可省略）|
|`toolbar`|是否显示预览工具栏；HTML文件默认隐藏工具栏，其他格式默认显示|
|`fileName`|自定义工具栏中展示的文件名称|
|`download`|是否在工具栏提供下载按钮|
|`fullscreen`|是否提供全屏切换按钮（实际全屏能力取决于浏览器支持）|
|`zoom`|初始缩放倍数，适用于PDF、Word与图片预览，例如`1.2`|

调用成功后返回的预览实例提供三个控制方法：`open(nextPath)`切换预览另一份文件、`refresh()`重新拉取并渲染当前文件、`destroy()`销毁预览器并释放资源。

## 4.支持预览的文件格式与大小限制

|文件格式|单文件大小上限|内置预览能力与制作建议|
|---|---|---|
|HTML、HTM|每个资源最多20MiB|支持脚本、图表以及同目录或下级目录的相对资源（JS/CSS/图片/JSON均须用相对路径）。需离线使用时请把依赖随报告一并保存；报表在独立沙箱中运行，不能调用面板身份接口|
|PDF|最多100MiB|支持翻页、页码跳转、缩放与全文搜索；无文字层的扫描件仅支持阅读|
|DOCX|最多30MiB|展示正文、图片、表格与分页，字体和版式可能与桌面Word略有差异；旧版`.doc`格式请下载打开|
|XLSX、XLS、CSV、TSV|最多30MiB|支持切换工作表、调整列宽、搜索与复制单元格。优先展示保存的计算值，未保存结果时展示公式——**脚本生成表格时请同时写入公式与计算结果**；复杂图表和透视表建议下载原件查看；CSV/TSV须使用UTF-8编码|
|PNG、JPEG、GIF、WebP|最多10MiB|支持缩放、拖动和旋转|
|Markdown、纯文本与常见代码|最多1MiB|Markdown支持原文与渲染视图切换，代码按扩展名高亮|

使用注意事项：

- 预览操作严格只读，不会修改工作空间中的原始文件。
- 当文件超过大小上限、受密码加密保护或格式解析失败时，可引导员工改用`files.download`下载原件查看。
- 如果目录尚未创建，先在对话中完成一次报表生成再刷新面板；若遇到下载或读取权限失效，请重新打开面板并核对能力组分配及团队共享目录成员资格，更多排障见[接入错误与排查](/docs/developers/troubleshooting/)。
