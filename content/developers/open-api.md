---
title: 调用蜂巢开放API
description: 使用服务端API Key提交智能体任务，掌握同步JSON、SSE流式输出、SDK复用与幂等控制。
section: developers
order: 20
updated: '2026-12-29'
sources:
  - apps/hive-core/src/mainline/server.ts
  - apps/hive-core/src/mainline/open-api/postgres-open-api.ts
  - docs/02-设计/02-能力设计/CAP-018-开放智能体API.md
  - docs/11-手册/03-管理员控制台操作手册/07-统一身份与开放API.md
---

开放API让你的业务后端直接提交自然语言任务，由蜂巢在指定员工的工作空间中执行，并自动沿用该员工的模型、工具资格、业务范围与容量限制。每次新请求都会生成可追溯的对话和执行记录。

智能体任务可能需要数分钟甚至更久。如果调用链路无法长期保持HTTP连接，建议改用[提交和管理异步长任务](/docs/developers/async-runs/)；本篇介绍保持连接等待完整JSON或接收SSE流式输出的方式。

## 1.接入前准备

1. 管理员在控制台“集成与接入→开放API”创建API Key，并为其绑定一名普通员工、执行引擎、业务范围及可选任务时限。
2. 核对所选引擎已有可用模型；如任务需要访问业务资料、Skill或MCP，在员工所属能力组中勾选对应系统和资源。
3. 将API Key存入后端安全配置（如环境变量`HIVE_API_KEY`），严禁写入前端页面或公开代码库。
4. 先用一个只读、结果易核对的任务跑通首次调用。

API Key创建时即固定员工、执行引擎和业务范围，调用请求不能覆盖这些绑定。每次新请求默认创建独立对话，但同一员工的多次调用共享个人工作空间文件与依赖。

## 2.同步JSON调用与响应示例

在已注入`HIVE_API_KEY`的服务端环境中发起请求（域名替换为你的蜂巢实际地址）：

```bash
curl --silent --show-error --fail-with-body \
  'https://hive.example.invalid/api/openai/v1/chat/completions' \
  -H "Authorization: Bearer ${HIVE_API_KEY}" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: sample-report-20261229-001' \
  --data '{
    "model": "hive-agent",
    "messages": [
      {
        "role": "user",
        "content": "请列出整理一份周报需要核对的三项信息，不调用业务写入工具。"
      }
    ],
    "stream": false
  }'
```

### 同步成功响应（HTTP 200）

响应头包含`x-hive-conversation-id`和`x-hive-run-id`，建议连同业务请求号一并记录以便追踪：

```json
{
  "id": "chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345",
  "object": "chat.completion",
  "created": 1798530000,
  "model": "model-catalog-entry-id",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "整理周报前建议核对三项信息：\n1. 本周统计周期与数据截止时间；\n2. 重点事项的当前进度与责任人；\n3. 需要同步的风险阻塞项与下周计划。",
        "reasoning_content": "",
        "tool_activity": []
      },
      "finish_reason": "stop"
    }
  ]
}
```

字段说明：

- `model`：实际执行的蜂巢模型目录ID，不一定是请求中传入的`hive-agent`。
- `choices[0].message.content`：智能体最终回答正文。
- `choices[0].message.reasoning_content`：引擎返回的原生思考过程，没有时为空字符串。
- `choices[0].message.tool_activity`：本轮执行过的工具调用快照数组（每项含`call_id`、`name`、`status`、`input`、`output`等字段）。
- `choices[0].finish_reason`：正常结束为`"stop"`；达到引擎输出上限被截断时为`"length"`，调用方应检查回答是否完整。响应不包含虚构的`usage`字段。

## 3.请求字段约束与OpenAI SDK复用

### 允许传入的请求字段

|字段|要求|
|---|---|
|`model`|必填。传默认别名`hive-agent`，或Key绑定引擎当前已发布的蜂巢模型目录ID（注意不是上游模型厂商名称）|
|`messages`|必填。仅允许包含恰好1条消息，不支持提交多轮历史|
|`messages[0].role`|必填，必须为`"user"`|
|`messages[0].content`|必填，纯字符串，不接受图片或多模态内容数组|
|`stream`|可选，默认`false`；设为`true`时返回SSE事件流|
|`conversation_title`|可选。去除首尾空白后须为1～200个字符，不能包含换行符或控制字符|
|`conversation_group_name`|可选。仅当员工在当前业务范围内存在唯一同名分组时生效；否则对话建在根目录|

### 能否直接复用OpenAI官方SDK？

**可以复用客户端，但必须避开不支持的参数。**

- 将官方SDK的`base_url`设为`https://hive.example.invalid/api/openai/v1`，`api_key`设为`HIVE_API_KEY`，即可直接调用`chat.completions.create(...)`。
- **切勿传入采样或工具参数**：如`temperature`、`top_p`、`max_tokens`、`tools`、`response_format`等。蜂巢对未知字段会直接返回HTTP 400，且不提供由调用方执行工具的回调协议。
- 需要传`Idempotency-Key`时通过SDK的自定义请求头透传；需要传`conversation_title`或`conversation_group_name`时可通过`extra_body`传入，或直接使用标准HTTP客户端发起请求。

## 4.SSE流式调用与事件解析

将请求体中的`stream`改为`true`（使用`curl`调试时加`--no-buffer`），并更换新的幂等标识，服务端会返回`Content-Type: text/event-stream; charset=utf-8`与响应头`x-hive-conversation-id`、`x-hive-run-id`。

### SSE事件流片段示例

```text
data: {"id":"chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345","object":"chat.completion.chunk","created":1798530000,"model":"model-catalog-entry-id","choices":[{"index":0,"delta":{"role":"assistant"},"finish_reason":null}]}

data: {"id":"chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345","object":"chat.completion.chunk","created":1798530000,"model":"model-catalog-entry-id","choices":[{"index":0,"delta":{"reasoning_content":"先梳理周报核对要点"},"finish_reason":null}]}

data: {"id":"chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345","object":"chat.completion.chunk","created":1798530000,"model":"model-catalog-entry-id","choices":[{"index":0,"delta":{"tool_activity":{"call_id":"call_01","name":"read_file","status":"completed","input":"...","output":"...","input_truncated":false,"output_truncated":false}},"finish_reason":null}]}

data: {"id":"chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345","object":"chat.completion.chunk","created":1798530000,"model":"model-catalog-entry-id","choices":[{"index":0,"delta":{"content":"整理周报前建议核对三项信息："},"finish_reason":null}]}

: heartbeat

data: {"id":"chatcmpl-9f8e7d6c-5b4a-4321-8765-abcdef012345","object":"chat.completion.chunk","created":1798530000,"model":"model-catalog-entry-id","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: [DONE]
```

解析SSE时务必按空行边界拆分事件（不要假设一次网络读取恰好是一个完整事件），并按以下规则消费：

|事件内容|处理方式|
|---|---|
|`choices[0].delta.content`|追加展示回答正文|
|`choices[0].delta.reasoning_content`|按需展示原生思考增量|
|`choices[0].delta.tool_activity`|按`call_id`更新工具状态快照，不拼入正文，也不由客户端执行工具|
|`: heartbeat`等冒号开头行|连接保活心跳注释，直接忽略|
|`finish_reason`为`"stop"`或`"length"`的块|记录完成原因并检查是否截断|
|`data: [DONE]`|确认成功流完整结束|

**注意**：即便初始HTTP状态为HTTP 200，流传输途中仍可能收到包含`error`对象的错误块（此时不再发送完成块和`[DONE]`）。如果流中报错或在收到`[DONE]`前断连，必须按异常状态核对任务结果，不能视为成功。

## 5.幂等标识、超时与重试

- **幂等标识（`Idempotency-Key`）**：虽为可选请求头，但生产对接**强烈建议每次请求都传**。格式要求：8～128个字符，以字母或数字开头，其余字符仅限字母、数字及`._:-`。
- **重试与冲突语义**：使用同一API Key、同一幂等标识且请求体一致时，重试会复用原执行而不会重复建单；若幂等标识相同但请求内容有变化，返回HTTP 409。不要在多个不同业务操作间复用同一个固定标识；更换另一枚API Key不会命中原Key的幂等记录。
- **任务时限与断连取消**：平台默认任务总时限为30分钟（可配置1～120分钟，单个Key可单独覆盖），时限同时包含排队与执行，重试不会重置截止时间。同步连接若被调用方或网关代理提前断开，蜂巢会尝试取消该任务；但**取消与超时都不会回滚已经发生的外部业务写操作**。

## 6.错误响应与Key轮换

当请求参数有误、认证失败或运行异常时，接口返回统一的错误JSON（包含`error.code`、`error.message`和`error.trace_id`）：

```json
{
  "error": {
    "message": "所选模型当前不可用，请重新选择。",
    "type": "invalid_request_error",
    "code": "MODEL_SELECTION_UNAVAILABLE",
    "trace_id": "trc-0194b1c2-3d4e-7f8a-9b0c-123456789abc"
  }
}
```

程序判断错误类型时请始终以`error.code`为准，不要依赖中文提示语做字符串匹配。重点处理HTTP 401（认证失效）、400（参数或标题不支持）、409（幂等冲突或模型不可用）、429（并发或排队名额已满）和504（超时），完整排障表见[接入错误与排查](/docs/developers/troubleshooting/)。

需要轮换API Key或变更绑定范围时，先创建新Key并更新后端配置，验证正常后再由管理员撤销旧Key。管理员在控制台可查看已创建的完整Key（查看会记录审计）；撤销旧Key会立即阻止后续API请求（包括用旧Key查询或取消异步任务），但不会终止已经启动的执行。
