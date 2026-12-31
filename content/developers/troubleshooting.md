---
title: 接入错误与排查
description: 按HTTP状态码、错误码与接入环节快速定位开放API、流式输出、统一身份、MCP、Skill和业务面板问题。
section: developers
order: 80
updated: '2026-12-31'
sources:
  - docs/11-手册/03-管理员控制台操作手册/07-统一身份与开放API.md
  - apps/hive-core/src/mainline/server.ts
  - apps/hive-core/src/open-api/http.ts
  - docs/02-设计/02-能力设计/CAP-018-开放智能体API.md
  - docs/02-设计/02-能力设计/CAP-022-业务系统公共属性与统一身份.md
  - docs/02-设计/02-能力设计/CAP-015-MCP统一配置.md
  - docs/02-设计/02-能力设计/CAP-013-业务面板与个人定制.md
  - docs/02-设计/02-能力设计/CAP-002-Skill与包治理.md
---

排查问题前先判断故障发生在哪一环：请求提交、任务执行、统一身份核验、业务权限校验，还是前端面板渲染。**HTTP返回成功、智能体任务结束、业务数据结果正确是三个独立检查点**；在重试任何可能产生副作用的请求前，务必先确认上一次操作是否已经生效。

## 1.先保留最小排障信息

向管理员或研发团队反馈问题时，收集以下信息即可快速定位：

- 操作发生时间、调用入口与HTTP状态码；
- 响应体中的`error.code`与`error.trace_id`；
- 同步接口响应头`x-hive-conversation-id`和`x-hive-run-id`，或异步提交返回的`agent_run_id`。

**脱敏要求**：严禁在日志、工单或聊天截图中记录`Authorization`请求头、客户端Secret、完整上下文对象、业务Token或OIDC授权码；对外分享前应移除员工标识和真实业务数据。

## 2.开放API与异步任务常见错误

程序应始终按`error.code`做分支判断，不要对中文提示文案做字符串匹配：

|HTTP与错误码|常见原因|推荐处理动作|
|---|---|---|
|400 `OPEN_API_REQUEST_INVALID`|传入了不支持的字段（如`temperature`、`tools`），或异步接口传入了`stream`|仅保留`model`、单条字符串`user`消息及同步入口可选`stream`；异步入口完全移除`stream`|
|400 `OPEN_API_CONVERSATION_TITLE_INVALID`|`conversation_title`长度超出1～200字符或含换行/控制字符|清洗首尾空白、换行及控制字符后再提交|
|400 `MODEL_ROUTE_INPUT_INVALID`|显式传入的模型ID格式有误|使用`hive-agent`或管理员确认的蜂巢模型目录ID，不填上游厂商模型名|
|400 `OPEN_API_IDEMPOTENCY_KEY_INVALID`|幂等标识（`Idempotency-Key`）格式不符|改为8～128个字符，字母或数字开头，其余仅用字母、数字及`._:-`|
|401 `OPEN_API_UNAUTHORIZED`|API Key无效、已撤销或绑定员工不可用|停止盲目重试，检查后端Key配置与该员工账号状态|
|404 `OPEN_API_RUN_NOT_FOUND`|任务不存在、会话已删除或查询所用Key不是创建原Key|核对`agent_run_id`与创建Key（同一员工的另一枚Key同样无权查询）|
|409 `MODEL_SELECTION_UNAVAILABLE`|所选模型未向Key绑定引擎开放或当前不可用|核对管理台模型目录与Key绑定引擎，不自动切换员工或越权降级|
|409 `CLIENT_COMMAND_ID_CONFLICT`|相同幂等标识被用于内容不同的请求|追溯原业务请求；切勿把改写后的请求当作原请求重试|
|409 `OPEN_API_REQUEST_INVALIDATED_BY_RESTORE`|员工备份恢复使旧请求记录失效|先核对外部业务系统的实际结果，确认后再决定是否用新幂等标识发起新任务|
|409 `OPEN_API_RUN_CANCELED`|同步执行在完成前被取消|核对已产出的部分结果与外部业务状态，不默认视为“从未执行”|
|429 `AGENT_RUN_QUEUE_LIMIT_EXCEEDED`|绑定员工的待处理任务数达到队列上限|降低并发并退避后，使用原幂等标识重试；不要绕过改用其他员工Key|
|502 `OPEN_API_RUN_FAILED`|智能体执行失败|查看对应任务记录中的模型、Skill、工具或业务错误，修正后再提交新任务|
|504 `OPEN_API_TIMEOUT`|同步任务达到总时限，正在停止|检查任务与外部业务实际状态；超时不会回滚已执行的业务写入|
|504 `OPEN_API_REQUEST_TIMEOUT`|异步提交/查询/取消的30秒HTTP等待超时|按[异步长任务断线重查表](/docs/developers/async-runs/#4断线与http超时重查速查)处理：有ID直接查，没ID但带幂等标识则原样重试，否则先查Key“使用详情”|

## 3.SSE流式输出常见异常

|现象|常见原因|检查动作|
|---|---|---|
|初始返回HTTP 200，但后续没有收到`[DONE]`就中断|流中途发生执行错误发送了`error`块、连接被代理切断或达到总时限|检查是否收到含`error`的JSON块；未收到完成块与`[DONE]`一律按异常核对任务，不标记为成功；长耗时任务改用[异步长任务](/docs/developers/async-runs/)|
|SSE JSON解析报错或事件被截断|按单次网络读取拆包，或未忽略`: heartbeat`心跳注释行|改用标准SSE空行边界解析器，支持单次读取多条事件、跨包拼接并忽略冒号开头的心跳行|
|回答正文中混入了工具调用信息或客户端误尝试执行工具|未按字段区分`delta.content`、`delta.reasoning_content`和`delta.tool_activity`|仅把`delta.content`拼入正文，`delta.tool_activity`按`call_id`更新展示快照，不由调用方执行工具|
|客户端短超时断开后任务异常中止|同步接口下调用方或网关提前断开会触发服务端取消|调大客户端与代理超时至覆盖任务目标时长，或改用[异步长任务](/docs/developers/async-runs/)|

## 4.统一身份与业务鉴权失败

完整协议细节见[接入业务系统与统一身份](/docs/developers/identity/)：

|现象|常见原因|检查动作|
|---|---|---|
|`POST /identity/introspect`返回HTTP 401|业务后端`client_id`/`client_secret`配置错误、未做RFC 6749编码或Secret已被重置|核对环境变量配置、`formEncode`后拼接Basic认证，并确认客户端处于启用状态|
|`introspect`返回`{"active": false}`|Token超过5分钟有效期、员工已撤权、跨系统误用Token，或误传了OIDC令牌/API Key|区分四类凭据用途；Token过期时调用方按需重新获取上下文，禁止降级为匿名访问或缓存旧的`active: true`|
|身份核验通过，但业务返回`ACCOUNT_LINK_REQUIRED`|该蜂巢员工（`iss + sub`）尚未在业务系统中绑定业务账号|引导员工前往蜂巢中登记的“管理业务账号”页完成OIDC绑定；不要按登录名或姓名自动认领|
|身份核验通过，但业务返回`BUSINESS_PERMISSION_DENIED`|已绑定的业务账号在业务系统内缺少对应数据或操作权限|引导员工联系业务系统管理员授权，不要求重新输入蜂巢密码|
|`introspect`返回429、503或超时|请求触发限流、网络抖动或身份服务临时不可用|直接拒绝本次受保护业务请求，不缓存历史成功结果放行，排查网络与服务端健康状态|

## 5.业务面板与工作空间文件预览异常

业务API面板规范见[开发业务面板](/docs/developers/panels/)，工作空间报表预览规范见[在面板中预览工作空间报表](/docs/developers/panel-files/)：

|现象|常见原因|检查动作|
|---|---|---|
|面板白屏，控制台报脚本/样式/图片404|使用了以`/`开头的绝对路径，或ZIP内文件名大小写不一致|改为相对路径（`./js/...`、`../images/...`），核对ZIP解压后的路径和大小写|
|`window.hivePanel`未定义或取上下文失败|在本地直接双击打开HTML、使用了管理端静态预览，或员工缺少对应系统/面板授权|在员工工作台打开已发布面板；核对能力组同时勾选了该业务系统与面板|
|上下文中`access_token`为`null`|目标业务系统未配置或停用了统一身份客户端|面板应提示配置异常并停止调用，切勿发送`Bearer null`；联系管理员启用该系统的统一身份客户端|
|浏览器仅报笼统网络失败（Failed to fetch）|业务网关未正确处理`OPTIONS`预检、`Origin: null`或`Authorization`允许头，或错误响应缺失CORS头|检查预检与实际响应（含401/403/500）是否均带`Access-Control-Allow-Origin: null`和允许的请求头，确认前端已设`credentials: 'omit'`|
|`window.hivePanel.files`不可用或目录读取报错|使用了管理端预览/草稿/个人面板，或未在`PANEL.md`的`file_directories`声明目录、目录越界|确认从员工工作台打开**已发布**的上传面板；核对`PANEL.md`中的目录别名与允许范围（不可填整个主目录、隐藏根目录或个人技能目录）|
|报表目录列举为空或提示目录不存在|目标子目录尚未生成任何文件，或员工不是团队共享目录成员|先通过对话或Skill生成一次报表文件创建目录；团队目录须核对当前员工的共享目录成员资格，失效时重新打开面板|
|特定文件无法预览或提示解析失败|文件超出单格式大小上限、带密码加密、为旧版`.doc`或CSV非UTF-8编码|对照[格式与大小限制表](/docs/developers/panel-files/#4支持预览的文件格式与大小限制)核查，并引导员工调用`files.download`下载原件查看|
|跨面板跳转报错（`PANEL_NAVIGATION_*`）|目标标识格式错误（误含`/panels/`或URL）、目标在当前终端不可访问、参数超8192字节/8层/512值或含非法类型|改用`system_key/panel_key`或`system_key/personal/<UUID>`，核对目标终端与能力组授权，精简纯JSON参数并在原页提示错误|
|面板调用`askAi`或`openNavigation`报错|字段超长/缺少有效内容、经纬度或坐标系非法、在缓存隐藏页/编辑预览态调用，或已有待处理请求|核对参数范围（`prompt`≤2000、`title`≤120、`context`≤4000，`lat`/`lng`为有效数值），仅在用户主动点击时调用并在失败时保留原页提示|
|调用`pushPage`/`setDirty`/`back`/`close`/`refresh`报`PANEL_ACTION_UNAVAILABLE`，或手机端报`PANEL_FILE_UNAVAILABLE`|手机容器控制接口仅在移动端生效；工作空间文件接口仅对电脑端已发布上传面板开放|先用`window.hivePanel.getEnvironment()`识别`client`再按终端分支处理，不在电脑端依赖手机容器动作，也不在手机端调用`files`接口|

## 6.MCP或Skill未出现在对话中

详细规则见[编写和分发Skill](/docs/developers/skills/)与[将MCP工具接入蜂巢](/docs/developers/mcp/)：

|现象|常见原因|检查动作|
|---|---|---|
|Skill未出现在当前对话可用列表|对话所选业务范围与`business_system_keys`不匹配，个人Skill仍处草稿未启用，或企业Skill未发布/未进能力组|核对当前业务范围、能力组授权与个人启用状态；市场安装请核对对应版本是否可用与包完整性（不要手工修改受管理安装目录，需要定制时用“复制为个人Skill”）|
|MCP连接测试失败或调用报错|服务端仍为旧式HTTP+SSE、URL含查询参数/片段/重定向，或初始化超过5秒限制|改为单端点Streamable HTTP，去掉URL参数与重定向；确认5秒内完成`initialize`与`tools/list`|
|MCP蜂巢身份模式没有“测试连接”按钮|管理员无法代员工发身份请求，该模式仅支持真实员工任务验收|用已授权员工账号新建对话，指定该MCP发起只读查询并核对调用结果|
|MCP执行大查询频繁超时|工具耗时超过默认5秒执行上限|在管理台为该MCP调整服务默认超时或按单个工具配置超时覆盖（支持1～120秒）|
|修改MCP配置后正在进行的任务中断|变更了认证方式、访问范围、能力组或启停状态触发了运行环境重同步|维护前先评估在途任务影响，排查期间避免反复切换认证或范围开关|

## 7.最后务必核对真实业务结果

任务状态变为`COMPLETED`只代表执行流程正常结束，仍应核对目标对象范围、统计时间口径、记录数量与输出文件内容。对于失败、超时或被取消的任务，也要排查是否已经留下部分产物或已发出的业务动作——取消任务、撤销API Key或关闭面板页面，均不会自动回滚外部业务系统中的更改。
