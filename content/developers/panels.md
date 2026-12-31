---
title: 开发业务面板
description: 用静态HTML或ZIP交付电脑与手机业务页面，通过window.hivePanel接入业务API、跨面板跳转、带上下文问AI与地图导航，并完成跨域配置与版本发布。
section: developers
order: 70
updated: '2026-12-31'
sources:
  - docs/11-手册/07-业务系统集成手册/04-业务面板对接指南.md
  - docs/02-设计/02-能力设计/CAP-013-业务面板与个人定制/CAP-013-业务面板与个人定制.md
  - docs/02-设计/02-能力设计/CAP-013-业务面板与个人定制/CAP-013-06-移动端业务面板.md
  - docs/02-设计/02-能力设计/CAP-022-业务系统公共属性与统一身份.md
  - packages/http-contracts/src/panel-resources.ts
  - packages/http-contracts/src/panel-frame-bridge.ts
  - packages/http-contracts/src/panel-navigation.ts
  - packages/employee-shared/src/panels/panel-ask-ai.ts
  - packages/employee-shared/src/panels/panel-navigation-map.ts
  - docs/11-手册/03-管理员控制台操作手册/04-业务系统与企业资源.md
---

业务面板把员工高频查看的数据看板或操作入口封装成可直接打开的网页。打开已发布的企业面板或个人面板时，无需启动聊天对话、模型或员工Runtime，加载迅速且交互直观。

业务面板常见的数据来源有两类，可以单独使用，也可以在同一个面板中组合使用：

1. **调用企业业务API**：页面在浏览器中通过短期业务Token直接请求业务网关（本篇重点介绍）。
2. **读取并预览工作空间报表文件**：直接列出、搜索和预览聊天或Skill在工作空间中生成的HTML、PDF、Word、Excel和图片文件（详见[在面板中预览工作空间报表](/docs/developers/panel-files/)）。

蜂巢负责页面版本托管、静态文件交付和受控的员工上下文桥接；业务网关负责逐次核验身份，业务系统负责实际的数据与操作权限。面板属于静态前端交付形态，不运行服务端后端代码。

## 1.准备面板包与PANEL.md

多文件面板按以下结构打包为ZIP（也可以只上传单个HTML文件，再在表单中补齐说明和接口文档）：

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

### 包结构与体积规范

- **唯一入口HTML**：包内必须且只能包含一个HTML文件（文件名不强制为`index.html`）。如果使用Vue、React等前端工程开发，请先在本地构建为静态产物再打包，蜂巢不执行`npm install`或构建脚本。
- **说明文件`PANEL.md`**：既可以直接写普通Markdown正文，说明面板用途、操作步骤与业务影响；如果面板还需要读取工作空间里的报表目录，则在文件顶部补充YAML前置元数据声明`file_directories`（写法见[在面板中预览工作空间报表](/docs/developers/panel-files/)）。
- **接口文档`api.json`**：有效的JSON对象，供研发工程师和智能体查阅面板依赖的业务接口约定（不是由蜂巢代为执行的代理协议）。
- **体积与路径限制**：ZIP上传上限51MiB；解压后单文件上限10MiB、总大小上限50MiB、最多512个文件项（含`PANEL.md`和`api.json`）。支持自动剥离一层统一外层目录；不要打包`node_modules`、隐藏目录、软链接或多份HTML。
- **一律使用相对路径引用静态资源**：

```html
<link rel="stylesheet" href="./css/style.css">
<script src="./js/app.js" defer></script>
<img src="./images/workorders.svg" alt="工单示意">
```

CSS中的图片或字体路径相对于CSS文件本身（如`url('../images/workorders.svg')`）。**不要使用以`/`开头的绝对路径**，否则会指向蜂巢站点根目录导致404；文件名大小写须完全一致。

## 2.通过window.hivePanel获取业务上下文

业务面板运行在隔离环境中，不能读取工作台登录Cookie，而是通过异步桥接方法获取指定系统的公共属性和5分钟短期业务Token：

```javascript
const context = await window.hivePanel.getSystemContext('workorders');
```

|返回字段|含义与使用约束|
|---|---|
|`system_key`|本次目标业务系统标识|
|`revision`|该系统公共属性的当前修订号|
|`properties`|字符串键值组成的公共配置，例如双方约定的`api_base_url`|
|`access_token`|5分钟有效的短期业务Token，**仅在内存中用于当次请求**|
|`expires_at`|ISO 8601格式过期时间；无可用Token时为`null`|

关键使用约束：

- **校验空Token**：当目标系统未配置或停用统一身份客户端时，公共属性仍可返回，但`access_token`和`expires_at`均为`null`。需要鉴权的面板应立即停止请求并提示管理员检查配置，切勿发送`Bearer null`。
- **权限与范围校验**：面板只能获取当前适用且员工已获授权系统的上下文（员工所在能力组须同时包含该业务系统和该面板）。通用面板必须让用户明确选择已授权系统，不要静默取列表第一项。
- **禁止泄露上下文**：不要打印、展示或序列化整个`context`对象；也不要把Token存入URL、`localStorage`、`sessionStorage`或页面日志。

## 3.发起业务API只读查询示例

下面以只读接口`GET /api/workorders`（返回`{"items":[{"title":"..."}]}`）为例，演示完整的按钮触发查询、安全渲染与临近过期重取模式：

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
    if (!base || !context.access_token) {
      throw new Error('SYSTEM_NOT_READY');
    }
    const response = await fetch(`${base.replace(/\/$/, '')}/api/workorders`, {
      credentials: 'omit',
      headers: { Authorization: `Bearer ${context.access_token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);

    const result = await response.json();
    if (!Array.isArray(result.items)) throw new Error('INVALID_PAYLOAD');

    for (const item of result.items) {
      const row = document.createElement('li');
      row.textContent = String(item.title ?? '未命名工单');
      results.append(row);
    }
    notice.textContent = `已读取${result.items.length}条工单`;
  } catch {
    notice.textContent = '查询未完成，请检查系统资格、账号关联、业务权限或跨域设置';
  } finally {
    button.disabled = false;
  }
});
</script>
```

开发要点：

- 每次请求都配对使用同一次`getSystemContext`返回的`api_base_url`和`access_token`；面板长时间停留后，在下一次操作前按需重新调用`getSystemContext`刷新Token。
- 渲染业务接口返回的文本时使用`textContent`，不要直接拼装进`innerHTML`，防止XSS注入。
- 明确设置`credentials: 'omit'`，面板仅通过短期业务Token认证，不依赖业务Cookie。

## 4.面板联动能力：跨面板跳转、带信息问AI与地图导航

除了调用业务API和预览工作空间报表，蜂巢还通过`window.hivePanel`向电脑端和手机端面板提供统一的联动接口。以下方法均应在**用户主动点击按钮**后调用，禁止在页面加载时自动触发跳转、发起提问或打开地图；也不要把密码、Token、完整原始接口响应或无关员工资料塞进传参中。

### 跨面板带参跳转（`navigateTo`与`getNavigationParams`）

适用于从列表面板带着工单号、筛选条件或业务对象跳到详情面板的场景：

```javascript
// 来源面板：点击某条告警后带参数跳到目标面板
async function openAlarmDetail(alarmId) {
  await window.hivePanel.navigateTo('workorders/alarms', {
    alarmId,
    filters: { severity: ['high'] },
  });
}

// 目标面板：启动时读取参数（普通菜单进入时为空对象）
async function readAlarmParams() {
  const params = await window.hivePanel.getNavigationParams();
  return typeof params.alarmId === 'string' ? params.alarmId : null;
}
```

使用规则与限制：

- **稳定目标标识**：企业面板使用`system_key/panel_key`（如`workorders/alarms`），个人面板使用`system_key/personal/<个人面板UUID>`；不要使用显示名称、版本号、外部URL或`/panels/`前缀。目标必须在当前终端和当前用户权限范围内可访问。
- **参数上限与校验**：`params`必须是纯JSON对象，UTF-8编码上限8192字节、从根对象起最多8层嵌套、最多512个值；不接受函数、循环引用、`Date`、`undefined`、`Symbol`、稀疏数组或`__proto__`/`prototype`/`constructor`等危险键。
- **历史恢复与安全渲染**：参数保存在当前标签页的历史记录中，不写入URL；刷新与前进后退可恢复，从左侧菜单重新打开会清空参数。目标面板仍须独立检查业务权限，并用`textContent`或受控表单值渲染参数，切勿拼进`innerHTML`或直接执行。

### 带业务信息发起对话（`askAi`，双端通用）

当员工在看板上看到某条异常工单、设备告警或统计指标，想直接让智能体接着分析时，可以调用`window.hivePanel.askAi`（区分大小写）把预设问题和当前业务上下文带入新对话：

```javascript
async function askAboutOrder(order) {
  await window.hivePanel.askAi({
    target: 'copilot', // 电脑端可选 'copilot'（默认，右侧AI副驾）或 'conversation'（主聊天新对话）
    title: `工单 ${order.id}`,
    prompt: '结合这条工单的记录梳理待核对要点，只做只读分析。',
    context: {
      orderId: order.id,
      area: order.area,
      status: order.status,
    },
  });
}
```

|参数|类型|约束与说明|
|---|---|---|
|`prompt`|string|可选，预填到输入框的问题，最多2000字符；与`context`至少提供一项有效内容|
|`title`|string|可选，展示在输入框上方上下文卡片上的标题，最多120字符|
|`context`|string\|object|可选，附带的业务上下文文本或可序列化JSON对象，清洗或序列化后最多4000字符|
|`target`|string|可选，仅电脑端生效：`'copilot'`（默认）在右侧AI副驾开启新会话，`'conversation'`切到主聊天新建对话|

双端交互与安全边界：

- **电脑端**：默认展开右侧AI副驾并开启一轮新会话；传`target: 'conversation'`时会切回主聊天新建对话，并尽量切换到当前面板所属的业务范围。
- **手机端**：关闭当前面板进入AI助手新对话，预填问题并在输入框上方挂出上下文卡片；聊完后员工可一键返回原面板。若当前处于“综合”范围且会自动切向单系统范围、原面板存在未保存表单，工作台会先弹窗确认。
- **透明确认，不代发消息**：双端都只做**预填与附带上下文卡片**，不会替员工自动发出消息。员工发送前可以展开核对上下文内容、点叉移除卡片或改写问题；接口`Promise`成功仅表示工作台已受理预填，不代表模型已完成回答。
- **调用限制**：处于缓存隐藏态、编辑或预览态、或已有待处理请求时可能返回`PANEL_ASK_AI_UNAVAILABLE`；调用方应捕获异常并在原页提示用户。

### 唤起地图导航（`openNavigation`，双端通用）

适用于现场巡检、设备维修、点位排查等需要从面板一键导航到地点的场景：

```javascript
async function navigateToSite(site) {
  await window.hivePanel.openNavigation({
    lat: site.lat,
    lng: site.lng,
    coordType: 'gcj02', // 可选 'gcj02'（默认）、'wgs84'、'bd09'
    mode: 'drive',      // 可选 'drive'（默认）、'walk'、'ride'、'transit'
    name: site.name,
    address: site.address,
  });
}
```

- **坐标与换算**：`lat`（`-90`至`90`）与`lng`（`-180`至`180`）须为有限数值；`name`最多120字符，`address`最多240字符。蜂巢内置国内坐标系转换（`gcj02`/`wgs84`/`bd09`互转），无需面板自行维护多套坐标。
- **双端唤起方式**：工作台会弹出目的地选择器（展示名称、地址、出行方式及可用地图，如高德、百度、腾讯、苹果地图）。手机端按客户端原生桥接与设备支持情况优先唤起本机地图应用或打开网页地图，电脑端打开网页地图；无法直接唤起应用时会保留目的地文字方便人工核对。

## 5.适配手机与双端交付

一个企业ZIP包可以同时交付电脑端和手机端。管理员在“企业能力→业务面板”新建或更新ZIP时，按实际布局选择适用终端（电脑端、移动端或双端通用）；只修改适用终端时也须重新保存草稿并发布。嵌入外部网页和个人副本仅在电脑端展示，手机端直达路径为`/m/panels/<system_key>/<panel_key>`。

### 识别终端、主题与控制手机页面

- **读取环境**：调用`await window.hivePanel.getEnvironment()`获取`{ client: 'desktop' | 'mobile', theme: 'light' | 'dark' }`，用于适配窄屏布局与深浅色样式。不要用终端类型判断业务权限。
- **二级页面返回**：在手机面板内打开详情视图时，调用`await window.hivePanel.pushPage()`登记一级返回，并监听`hive-panel-back`事件恢复列表，避免让iframe整页跳转：

```javascript
window.addEventListener('hive-panel-back', () => showList());

async function openDetail(id) {
  await window.hivePanel.pushPage();
  showDetail(id);
}
```

- **未保存保护与容器控制**：表单发生未保存编辑时调用`window.hivePanel.setDirty(true)`，保存或放弃后调用`setDirty(false)`；工作台在刷新、关闭、切换业务范围或参数变化销毁面板前会提醒员工确认。面板还可调用`back()`、`refresh()`和`close()`控制当前视图。上述手机页面控制接口在电脑端调用时会返回`PANEL_ACTION_UNAVAILABLE`。
- **手机端缓存与边界**：手机底栏最多固定3个面板（“我的”固定在第四格），工作台最多暂存5个近期打开的企业ZIP面板页面。底栏普通切换可能保留原页，不要把切换当成自动保存；缓存里的隐藏页面不能主动触发跳转、`askAi`或地图导航。手机端不提供电脑端的`window.hivePanel.files`工作空间文件接口，也不直接控制手机硬件。

## 6.业务网关跨域（CORS）配置

蜂巢在隔离iframe中加载上传的业务面板（手机端使用`sandbox="allow-scripts"`，电脑端额外允许打开独立弹窗，两端均不授予`allow-same-origin`）。因此浏览器发往业务网关的请求会携带`Origin: null`，并且带有`Authorization`请求头，浏览器会先发起`OPTIONS`预检请求。

以只读`GET`接口为例，业务网关对预检请求应返回：

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: null
Access-Control-Allow-Methods: GET, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type
Vary: Origin
```

配置网关时的安全注意事项：

- **实际响应与错误响应都要带CORS头**：不仅`OPTIONS`预检和HTTP 200响应需要返回`Access-Control-Allow-Origin: null`，HTTP 401/403/500等错误响应也必须返回对应的CORS头，否则浏览器会直接拦成笼统的网络错误，面板无法读取业务错误码。
- **`Origin: null`不代表可信身份**：任何外部沙箱页面都能构造`Origin: null`。`OPTIONS`预检不得执行业务逻辑，真正的业务请求必须按[统一身份指南](/docs/developers/identity/)逐次调用`/identity/introspect`在线核验Token并检查业务账号权限。
- **控制第三方远程脚本**：面板代码以及页面中引入的外部CDN脚本都能接触到交给面板的短期Token，且外部脚本不受面板包摘要校验保护。建议将前端依赖直接打入ZIP包内，避免加载不可控的第三方脚本。

## 7.发布、版本更新与联调

首次接入请在管理员控制台创建面板、上传包并分配权限；日常需要在多套环境间反复更新已有面板时，推荐使用[HiveBridge桌面开发者工具](/docs/developers/hive-bridge/)，支持本机脱敏打包预览、版本核对与一键发布。

1. **上传与发布**：管理员在管理台上传ZIP或HTML，核对面板标识、名称、说明、适用系统、适用终端与包内文件，检查草稿无误后发布正式版本。
2. **能力组授权**：确认测试员工所属能力组同时包含目标业务系统和该业务面板。
3. **真实环境验证**：管理端预览（含手机尺寸预览）会运行脚本但不提供员工身份上下文，本机直接双击打开HTML也没有`window.hivePanel`桥接。界面样式和跨页跳转可结合管理台“业务面板接入”页提供的本地调试示例在本机HTTP服务预演，但身份、权限、CORS、跨面板跳转、`askAi`与`openNavigation`必须在员工工作台的真实隔离面板中分终端完成验收（覆盖正常查询、未关联账号、权限不足、Token过期、撤权以及未保存离开确认）。
4. **版本升级与个人副本**：业务方发布新版本后，员工重新打开或刷新面板即可获取新版（手机端缓存页需显式刷新复核新版）。员工若把企业面板保存为个人副本并通过“聊天修改”二次定制，该副本将独立维护、不再被企业更新覆盖。

> **重要提醒**：**员工在工作台预览或编辑面板时使用的是自己的真实业务身份，可能触发真实的业务写操作**，因此切勿在页面加载时自动发出写入请求。仅撤销面板资源不会收回员工的系统资格，已签发的短期Token最长仍可能有效5分钟；如需立即阻断该员工的业务访问，应撤销其业务系统资格。

如果面板需要展示工作空间中生成的月报、表格或PDF，请继续阅读下一篇[在面板中预览工作空间报表](/docs/developers/panel-files/)；遇到白屏、404、跨域或面板桥接异常见[接入错误与排查](/docs/developers/troubleshooting/)。
