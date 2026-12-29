---
title: 将MCP工具接入蜂巢
description: 按Streamable HTTP规范提供只读MCP服务，配置认证请求头与执行超时，并完成真实员工调用验证。
section: developers
order: 60
updated: '2026-12-29'
sources:
  - docs/02-设计/02-能力设计/CAP-015-MCP统一配置.md
  - packages/provider-contracts/src/mcp.ts
  - providers/hive-pi/src/mcp.ts
  - docs/11-手册/03-管理员控制台操作手册/05-Skill市场与MCP.md
  - docs/11-手册/04-员工工作台操作手册/05-业务系统工具与消息渠道.md
---

MCP（Model Context Protocol）让智能体直接发现远程服务提供的工具并发起调用。如果你的团队已经有稳定的工具服务，并希望同时提供给Hive Pi和OpenCode使用，适合通过MCP接入；如果交付物主要是一段业务脚本、模板和核对步骤，也可以先从[编写和分发Skill](/docs/developers/skills/)入手。

## 1.Streamable HTTP单端点协议要求

蜂巢通过**Streamable HTTP单端点**接入远程只读MCP服务，不提供旧式HTTP+SSE回退，也不会跟随HTTP重定向。服务端开发需满足以下基本要求：

- **单一合法端点地址**：仅支持`http://`或`https://`（例如`https://mcp.example.invalid/mcp`），地址中不得包含账号密码、查询参数（`?`）或片段（`#`），并且能被员工运行环境网络直达。
- **标准MCP能力**：在单端点上支持`initialize`、`tools/list`与`tools/call`。工具名称（支持字母、数字及`_.-`，最长128字符）、描述和参数结构应清晰稳定，方便模型准确调用。
- **服务端强制只读**：当前接入面向只读查询工具。只读边界必须由MCP服务本身或底层只读服务账号强制保证，不能依靠工具说明或提示词中的“请勿修改”来限制写入。
- **安全输出**：工具返回内容在模型看来只是业务数据；认证失败须明确拒绝（不降级为匿名），错误返回中不得回显请求凭据、Token或内部调试堆栈。

## 2.三种认证模式与HTTP请求头

管理员登记MCP时可在三种认证模式中选择其一，蜂巢执行引擎按模式发出对应的HTTP请求头：

|认证模式|蜂巢发出的请求头|适用场景与业务侧要求|
|---|---|---|
|无认证（`none`）|不发送`Authorization`请求头|业务方明确允许匿名读取的公开或内网只读数据；服务端自行控制匿名访问范围|
|固定Token（`bearer`）|`Authorization: Bearer <固定Token>`|使用独立只读服务账号的场景；由管理员在管理台加密填写固定Token，服务端校验该令牌并限制只读权限|
|蜂巢身份（`hive`）|`Authorization: Bearer <短期业务Token>`|需要按当前蜂巢员工映射到业务账号和细粒度数据权限的场景；必须绑定**单个**已启用统一身份客户端的业务系统，服务端按[统一身份指南](/docs/developers/identity/)在线核验|

> **提醒**：不要在工具参数里要求员工或模型手工传递Token。采用“蜂巢身份”模式时，执行引擎会自动为当前员工获取目标业务系统的5分钟短期业务Token并放入`Authorization: Bearer`请求头，复用同一套`/identity/introspect`在线核验机制，无需额外搭建OAuth授权页。

### 服务端鉴权与工具处理最小示例

下面以“蜂巢身份”模式为例，展示Node.js服务端如何在收到`POST /mcp`请求时先提取Bearer Token、调用[统一身份指南](/docs/developers/identity/)中的`verifyBusinessToken`完成在线核验，再映射业务账号并执行只读工具：

```javascript
import http from 'node:http';
import { verifyBusinessToken } from './hive-identity.mjs';
import { findBusinessUser, listReadableTickets } from './business-service.mjs';

function extractBearerToken(req) {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/mcp') {
    return sendJson(res, 404, { error: 'NOT_FOUND' });
  }

  // 1. 提取并在线核验蜂巢短期业务Token（固定Token模式改为校验服务端配置令牌）
  const token = extractBearerToken(req);
  let identity;
  try {
    identity = await verifyBusinessToken(token);
  } catch {
    return sendJson(res, 401, { error: 'UNAUTHORIZED' });
  }

  // 2. 映射到本系统业务账号（按issuer + sub查找，不可用姓名匹配）
  const user = await findBusinessUser(identity.issuer, identity.subject);
  if (!user) {
    return sendJson(res, 403, { error: 'ACCOUNT_LINK_REQUIRED' });
  }

  // 3. 解析JSON-RPC请求并分发MCP方法（实际项目也可直接挂载官方MCP SDK的Streamable HTTP传输层）
  let body = '';
  for await (const chunk of req) body += chunk;
  const rpc = JSON.parse(body);

  if (rpc.method === 'initialize') {
    return sendJson(res, 200, {
      jsonrpc: '2.0',
      id: rpc.id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'workorders-mcp', version: '1.0.0' },
      },
    });
  }

  if (rpc.method === 'tools/list') {
    return sendJson(res, 200, {
      jsonrpc: '2.0',
      id: rpc.id,
      result: {
        tools: [
          {
            name: 'list_my_tickets',
            description: '只读查询当前员工有权查看的工单列表',
            inputSchema: {
              type: 'object',
              properties: { status: { type: 'string', enum: ['open', 'closed'] } },
            },
          },
        ],
      },
    });
  }

  if (rpc.method === 'tools/call' && rpc.params?.name === 'list_my_tickets') {
    try {
      const tickets = await listReadableTickets(user, rpc.params.arguments?.status);
      return sendJson(res, 200, {
        jsonrpc: '2.0',
        id: rpc.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ items: tickets }) }],
        },
      });
    } catch {
      return sendJson(res, 200, {
        jsonrpc: '2.0',
        id: rpc.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: '工单查询失败，请稍后重试或联系业务管理员。' }],
        },
      });
    }
  }

  return sendJson(res, 200, {
    jsonrpc: '2.0',
    id: rpc.id,
    error: { code: -32601, message: 'Method not found' },
  });
}).listen(8080);
```

## 3.超时配置与容量上限

设计MCP工具响应耗时时，请对照以下平台限制合理规划，避免慢查询直接触发超时：

|控制项|当前规则与数值|说明|
|---|---|---|
|管理台“测试连接”总时限|5秒|在隔离环境中完成初始化和工具发现，不调用模型也不执行业务工具|
|工具单次执行默认超时|5秒（5000ms）|未做特殊配置时，每次`tools/call`的默认时限|
|可配置执行超时范围|1～120秒|管理员可在管理台设置服务默认超时，或为慢查询工具配置单工具超时覆盖（常用扩展档30秒，单服务最多128条工具超时规则）|
|单轮任务挂载上限|最多16个MCP服务|单次对话任务同时指定的MCP超过16个时会明确拒绝|

## 4.登记、分配与验收步骤

1. **管理台登记**：管理员在“MCP管理”新增服务，填写名称、用途、标签、端点地址、适用业务范围、认证方式及必要的执行超时规则。固定Token加密保存且不回显（编辑时留空保留原值，切换为无认证或蜂巢身份会清除原Token）；**已建服务的目标URL不可修改**，需要更换地址时应新建MCP并重新分配。
2. **能力组授权**：在“能力与资源→能力组”中为测试员工所在组勾选该MCP；若MCP限定了业务系统（或使用蜂巢身份模式），同一能力组也必须勾选对应业务系统。
3. **区分连接测试与真实任务验收**：
   - 无认证和固定Token模式可在管理台点击“测试连接”核验初始化与工具清单，但通过测试仅证明当时可达，不代表业务权限与结果正确。
   - **蜂巢身份模式不提供管理员连接测试**（管理员没有员工身份，也不能匿名探测），须直接用已获授权的员工账号完成端到端验证：确认员工在“个人设置→系统工具”未停用该服务 → 新建对话并在“添加文件与工具”中选中该MCP → 发起明确只读查询 → 核对工具调用记录与业务结果，并同步测试未绑定、无权限、Token过期与撤权时的拒访表现。

在对话中指定MCP仅表达本轮优先使用意图，不会赋予员工额外权限，也不代表系统撤销了其余已授权工具。

## 5.配置变更的影响

在生产环境中调整MCP配置前，请注意不同字段变更对在途任务的影响：

- **无中断变更**：仅修改标签，或保存实际未变化的配置，不会中断正在执行的员工任务；仅修改名称或用途会推进常规同步，当前已运行的任务可能继续看到旧说明。
- **会触发环境重置的变更**：修改认证方式或Token、业务访问范围、能力组授权、员工个人启停、关联系统资格，或删除该MCP，会使旧运行环境配置失效并重新同步，**可能导致员工正在执行中的任务中断**。

此外，目录中展示的最近测试记录不是实时健康状态。遇到工具未显示、连接失败或权限报错时，见[接入错误与排查](/docs/developers/troubleshooting/)。
