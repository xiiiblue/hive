---
title: 提交和管理异步长任务
description: 异步提交耗时较长的智能体任务，保存任务ID后轮询状态与结果，并正确处理取消与超时重查。
section: developers
order: 30
updated: '2026-12-29'
sources:
  - docs/11-手册/03-管理员控制台操作手册/07-统一身份与开放API.md
  - apps/hive-core/src/mainline/server.ts
  - apps/hive-core/src/mainline/open-api/postgres-open-api.ts
  - docs/02-设计/02-能力设计/CAP-018-开放智能体API.md
---

当任务需要运行数分钟、调用链路经过短超时网关，或业务后端不适合长时间挂起HTTP连接时，应使用异步任务接口。提交后立即返回任务ID，之后用同一枚API Key按需轮询结果；断开提交连接、暂停轮询或关闭业务页面都不会取消已在运行的任务。

接入前请先按[调用蜂巢开放API](/docs/developers/open-api/)准备好服务端API Key、员工模型与能力组授权。异步接口与同步接口共用同一套员工并发配额、业务范围和任务总时限。

## 1.提交异步任务（HTTP 202）

```bash
curl --silent --show-error --fail-with-body \
  'https://hive.example.invalid/api/open/v1/runs' \
  -H "Authorization: Bearer ${HIVE_API_KEY}" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: sample-async-report-20261229-001' \
  --data '{
    "model": "hive-agent",
    "messages": [
      {
        "role": "user",
        "content": "请整理一份周报检查清单，不修改外部业务数据。"
      }
    ]
  }'
```

请求体支持的字段与[同步入口请求约束](/docs/developers/open-api/#3请求字段约束与openai-sdk复用)一致，但**异步接口严禁传入`stream`字段**（即使值为`false`也会返回HTTP 400）。

### 提交成功响应（HTTP 202）

响应头会附带`Location: /api/open/v1/runs/<agent_run_id>`，响应体如下：

```json
{
  "agent_run_id": "9f8e7d6c-5b4a-4321-8765-abcdef012345",
  "conversation_id": "1a2b3c4d-5e6f-4789-abcd-0123456789ab",
  "run_status": "QUEUED",
  "deadline_at": "2026-12-29T08:30:00.000Z",
  "status_url": "/api/open/v1/runs/9f8e7d6c-5b4a-4321-8765-abcdef012345"
}
```

HTTP 202仅表示任务已被受理排队，不代表执行成功。调用方应立即持久化保存`agent_run_id`、所用的API Key标识以及本次幂等标识（`Idempotency-Key`），再进入轮询阶段。

## 2.轮询任务状态与结果（HTTP 200）

使用创建该任务的同一枚API Key调用`GET /api/open/v1/runs/{agent_run_id}`。无论任务处于排队、运行还是终态，查询接口本身都会返回HTTP 200——**是否执行成功必须以`run_status`为准，绝不能只看HTTP状态码**。

> **字段命名提醒**：异步查询接口返回的是`output_text`、`reasoning_text`和`tool_calls`，与同步接口`/api/openai/v1/chat/completions`中的`content`、`reasoning_content`、`tool_activity`字段名不同，解析响应时请勿混用。

### 轮询响应示例：运行中（RUNNING）

```json
{
  "agent_run_id": "9f8e7d6c-5b4a-4321-8765-abcdef012345",
  "conversation_id": "1a2b3c4d-5e6f-4789-abcd-0123456789ab",
  "model": "model-catalog-entry-id",
  "run_status": "RUNNING",
  "output_text": "正在整理检查清单……",
  "reasoning_text": "",
  "tool_calls": [
    {
      "call_id": "call_01",
      "name": "read_file",
      "status": "completed",
      "input": "{\"path\":\"weekly-template.md\"}",
      "output": "...",
      "input_truncated": false,
      "output_truncated": false
    }
  ],
  "terminal_reason": null,
  "cancel_requested_at": null,
  "deadline_at": "2026-12-29T08:30:00.000Z",
  "created_at": "2026-12-29T08:00:00.000Z",
  "updated_at": "2026-12-29T08:00:18.000Z",
  "finished_at": null
}
```

### 轮询响应示例：已完成（COMPLETED）

```json
{
  "agent_run_id": "9f8e7d6c-5b4a-4321-8765-abcdef012345",
  "conversation_id": "1a2b3c4d-5e6f-4789-abcd-0123456789ab",
  "model": "model-catalog-entry-id",
  "run_status": "COMPLETED",
  "output_text": "周报检查清单：\n1. 核对本周统计周期与截止时间；\n2. 核对关键工单状态与遗留阻塞；\n3. 核对下周计划与责任人。",
  "reasoning_text": "",
  "tool_calls": [],
  "terminal_reason": null,
  "cancel_requested_at": null,
  "deadline_at": "2026-12-29T08:30:00.000Z",
  "created_at": "2026-12-29T08:00:00.000Z",
  "updated_at": "2026-12-29T08:00:35.000Z",
  "finished_at": "2026-12-29T08:00:35.000Z"
}
```

### 状态与核心字段速查

|状态或字段|说明|
|---|---|
|`QUEUED`、`RUNNING`|任务尚未结束，按间隔继续轮询|
|`COMPLETED`|任务执行完成；仍需按业务规则核对输出内容与产物|
|`FAILED`、`CANCELED`|终态；结合`terminal_reason`判断失败或取消原因|
|`output_text`、`reasoning_text`、`tool_calls`|当前正文、原生思考与工具调用记录；运行中可能尚不完整|
|`deadline_at`|任务总截止时间（包含排队与执行阶段）|

### Node.js轮询参考代码

以下示例运行在支持原生`fetch`的Node.js后端，环境变量提供`HIVE_API_KEY`与`HIVE_RUN_ID`：

```javascript
const apiKey = process.env.HIVE_API_KEY;
const runId = process.env.HIVE_RUN_ID;
if (!apiKey || !runId) throw new Error('缺少API Key或任务ID');

const base = 'https://hive.example.invalid';
const terminal = new Set(['COMPLETED', 'FAILED', 'CANCELED']);

for (;;) {
  const response = await fetch(
    `${base}/api/open/v1/runs/${encodeURIComponent(runId)}`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(35000),
    },
  );
  const run = await response.json();
  if (!response.ok) {
    throw new Error(`查询失败：${run.error?.code ?? response.status}`);
  }
  if (terminal.has(run.run_status)) {
    if (run.run_status !== 'COMPLETED') {
      throw new Error(`任务未成功：${run.terminal_reason ?? run.run_status}`);
    }
    console.log(run.output_text);
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
```

示例采用2秒轮询间隔。生产环境应设置合理的退避策略与最长观察窗口；即便你的前端或业务流程暂停等待，只要保留`agent_run_id`，后续仍可继续查询。

## 3.取消任务并等待终态

```bash
curl --silent --show-error --fail-with-body \
  -X POST "https://hive.example.invalid/api/open/v1/runs/${HIVE_RUN_ID}/cancel" \
  -H "Authorization: Bearer ${HIVE_API_KEY}"
```

取消接口返回HTTP 202及当前任务快照，仅代表取消指令已登记。由于取消请求可能与任务自然完成同时发生，调用方**必须继续轮询直到`run_status`进入`COMPLETED`、`FAILED`或`CANCELED`**，不能看到HTTP 202就直接认定任务已取消。已经生成的文件或外部业务修改不会因取消而自动回滚。

## 4.断线与HTTP超时重查速查

异步接口的提交、查询和取消单次HTTP等待上限均为30秒。如果收到HTTP 504且`error.code`为`OPEN_API_REQUEST_TIMEOUT`，仅表示本次HTTP等待超时，并不代表智能体任务已超时失败（任务总时限是否到达应看`run_status`和`terminal_reason`）。

提交中途遇到断线或HTTP 504时，按以下3种情况处理：

|当前状态|推荐动作|注意事项|
|---|---|---|
|已拿到`agent_run_id`|直接轮询`GET /api/open/v1/runs/{agent_run_id}`|不要重复发起新的`POST /api/open/v1/runs`|
|没拿到`agent_run_id`，但首次请求带了幂等标识（`Idempotency-Key`）|使用**原API Key、原幂等标识和完全相同的请求体**重试提交|蜂巢会复用原任务并返回同一`agent_run_id`；改动请求体会触发HTTP 409|
|既没拿到`agent_run_id`，也没带幂等标识|先请管理员在控制台查看该Key的“使用详情”，核实是否已建单|未核实前切勿盲目重发，以免重复触发业务操作|

同步接口与异步接口的幂等空间相互隔离，不能把同步提交失败的请求改发到异步接口当作原请求重试。

## 5.归属边界与资产恢复

- **严格绑定原Key**：查询与取消必须使用创建该任务的同一枚API Key。使用同员工的另一枚Key、查询网页端对话任务或已删除会话的任务，均会返回HTTP 404；Key被撤销或员工停用后返回HTTP 401（撤销Key不会自动取消正在运行的任务）。
- **员工资产恢复失效**：若员工备份发生恢复，旧异步任务可能返回HTTP 409 `OPEN_API_REQUEST_INVALIDATED_BY_RESTORE`。蜂巢不会自动重跑该任务，调用方也不要自动换一个幂等标识重发；请先核对外部业务系统的真实状态，再由业务决定是否重新发起。
- **当前查询模式**：异步接口提供按ID轮询，不提供任务列表查询、Webhook回调或自动续跑。

更多错误码与排障流程见[接入错误与排查](/docs/developers/troubleshooting/)。
