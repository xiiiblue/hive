---
title: 接入业务系统与统一身份
description: 通过OIDC完成员工账号绑定，并通过短期业务Token和在线核验保护每次业务接口调用。
section: developers
order: 40
updated: '2026-12-29'
sources:
  - docs/02-设计/02-能力设计/CAP-022-业务系统公共属性与统一身份.md
  - apps/hive-core/src/mainline/business-identity/oidc-provider.ts
  - apps/hive-core/src/mainline/business-identity/postgres-authority.ts
  - deploy/images/runtime-lib/hive-system.mjs
---

把企业业务系统接入蜂巢时，统一身份解决两个核心问题：蜂巢如何安全地向业务系统证明“当前操作者是哪位员工”，以及“这位员工此刻是否仍然有权使用该系统”。蜂巢不保存业务密码，也不替业务系统维护权限表；账号绑定关系与细粒度数据权限始终掌握在业务系统手中。

## 整体分工：两个阶段

|阶段|触发时机|认证协议与凭据|业务系统负责什么|
|---|---|---|---|
|阶段一：首次账号绑定|员工在蜂巢点击“管理业务账号”打开业务网页|OIDC授权码流程 + PKCE S256|核验ID Token拿到`issuer + sub`，经员工确认后写入业务账号绑定表|
|阶段二：日常接口验权|员工经由Skill、MCP或业务面板请求业务API|5分钟短期不透明业务Token（`Authorization: Bearer`）|业务网关逐次调用`POST /identity/introspect`在线验权，再查绑定表与业务权限|

## 1.先向管理员获取4项对接参数

接入前，管理员会在控制台登记业务系统（约定稳定的`system_key`，例如`workorders`）、配置公共属性和可选的账号管理页面地址，并启用该系统的统一身份保密客户端。管理员交付给业务研发的核心参数如下：

|参数|用途与保存位置|
|---|---|
|`system_key`与`system_id`|`system_key`用于Skill、面板等声明目标系统；`system_id`用于网关校验在线核验结果中的`aud`字段|
|`client_id`与`client_secret`|统一身份保密客户端凭据，**仅保存在业务后端安全配置中**（每个系统一个客户端，重置Secret后旧Secret及在线授权立即失效）|
|可信`issuer`与发现地址|如`https://hive.example.invalid`及`https://hive.example.invalid/.well-known/openid-configuration`，用于OIDC客户端加载端点和公钥|
|在线核验地址与公共属性约定|在线核验端点为`POST /identity/introspect`；公共属性（如`api_base_url`）由双方约定，**严禁写入密码或长期Token**|

完成登记后，管理员须在测试员工所属的能力组中同时勾选该业务系统以及对应的Skill、MCP或业务面板。

## 2.阶段一：账号管理页OIDC绑定

员工在工作台点击“管理业务账号”时，浏览器会直接打开业务方登记的账号管理地址。该地址不会拼接员工ID或Token，业务系统不能仅凭页面被打开就信任访问者。

### OIDC授权与绑定步骤

业务后端使用成熟的OIDC客户端库完成以下流程：

1. **读取发现文档**：从可信`issuer`的`/.well-known/openid-configuration`读取授权、令牌、JWKS和`userinfo`端点。
2. **发起授权码流程**：携带`response_type=code`、`scope=openid profile`、精确匹配的回调地址以及PKCE S256参数，并在本次浏览器会话中保存`state`、`nonce`与`code_verifier`。
3. **兑换令牌**：回调时先校验`state`，再由业务后端使用`client_secret_basic`与`code_verifier`向令牌端点兑换Token。
4. **校验ID Token**：使用发现文档中的RS256公钥验证签名，并核对`iss`、`aud`、`exp`、`nonce`（及适用的`azp`），绝不能只做Base64解码就信任声明内容。
5. **建立短期会话并确认绑定**：以`issuer + sub`唯一识别蜂巢员工，建立业务系统自己的短期网页会话（带独立Cookie与CSRF防护）；待员工在页面明确确认后，再执行账号关联、切换或解绑。

> **关键约束**：授权码有效期60秒且仅能使用一次；ID Token与OIDC access token有效期均为5分钟，不签发refresh token。提交关联、切换或解绑写操作前，业务后端须先调用`userinfo`复查当前身份仍有效且`sub`与当前会话一致；失败时应终止变更并要求重新登录。

### 推荐的业务绑定表结构

业务系统应以`hive_issuer`与`hive_sub`的组合作为唯一键关联自有账号，不要依赖登录名或姓名去匹配员工：

|字段|建议约束|用途|
|---|---|---|
|`hive_issuer`|非空，与`hive_sub`建联合唯一索引|区分来源蜂巢环境，防止多环境主体冲突|
|`hive_sub`|非空，与`hive_issuer`建联合唯一索引|稳定的蜂巢员工唯一主体标识|
|`business_user_id`|非空，关联业务用户主键|映射到的本系统业务账号ID|
|`hive_username` / `hive_display_name`|可选，仅展示用|辅助展示当前绑定的员工名，**不参与鉴权匹配**|
|`updated_at`|时间戳|记录绑定与最近变更时间，便于审计|

## 3.阶段二：业务网关在线核验Token

Skill、MCP（蜂巢身份模式）和业务面板在发起业务请求前，会按需从蜂巢取得**5分钟有效的不透明短期业务Token**，通过`Authorization: Bearer <token>`发给业务网关。业务方无法也不应尝试离线解码该Token，也不能拿OIDC access token或ID Token充当业务Token。

### 请求POST /identity/introspect

业务网关收到受保护请求后，携带自身客户端HTTP Basic凭据向蜂巢发起表单提交：

```http
POST /identity/introspect HTTP/1.1
Host: hive.example.invalid
Authorization: Basic <base64(urlencode(client_id) + ":" + urlencode(client_secret))>
Content-Type: application/x-www-form-urlencoded

token=<请求中收到的短期业务Token>
```

**有效响应示例（HTTP 200）**：

```json
{
  "active": true,
  "iss": "https://hive.example.invalid",
  "sub": "emp_0194b1c2-3d4e-7f8a-9b0c-123456789abc",
  "aud": "sys_0194workorders",
  "exp": 1798531200,
  "username": "zhangsan",
  "name": "张三"
}
```

**无效、过期、跨系统或已撤权响应示例（HTTP 200）**：

```json
{
  "active": false
}
```

其中`aud`为管理员交付的目标业务系统`system_id`（实际值以部署为准）。网关验权通过后，须继续用`iss + sub`查询业务绑定表，再按对应业务账号校验本次数据范围与操作权限。

### Node.js网关在线核验参考代码

以下函数供业务后端调用，客户端配置通过环境变量注入，不打印任何Token、Secret或原始响应：

```javascript
const issuer = 'https://hive.example.invalid';
const clientId = process.env.HIVE_IDENTITY_CLIENT_ID;
const clientSecret = process.env.HIVE_IDENTITY_CLIENT_SECRET;
const systemId = process.env.HIVE_SYSTEM_ID;

// 按RFC 6749第2.3.1节要求，HTTP Basic拼接前先对client_id与client_secret做form-urlencoded编码，
// 避免凭据中含有特殊字符时导致客户端认证失败。
const formEncode = (value) => new URLSearchParams({ v: value }).toString().slice(2);

export async function verifyBusinessToken(accessToken) {
  if (!clientId || !clientSecret || !systemId || !accessToken) {
    throw new Error('业务身份配置或请求身份缺失');
  }
  const basic = Buffer.from(
    `${formEncode(clientId)}:${formEncode(clientSecret)}`,
  ).toString('base64');

  const response = await fetch(`${issuer}/identity/introspect`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ token: accessToken }),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('无法确认当前业务身份');

  const claims = await response.json();
  if (
    claims.active !== true ||
    claims.iss !== issuer ||
    claims.aud !== systemId ||
    typeof claims.sub !== 'string' ||
    typeof claims.exp !== 'number' ||
    claims.exp <= Date.now() / 1000
  ) {
    throw new Error('业务身份无效');
  }
  return { issuer: claims.iss, subject: claims.sub };
}
```

## 4.各接入形态如何获取短期Token

业务侧统一按上述方式在线核验即可，蜂巢侧不同能力的取Token入口分别如下：

- **[编写和分发Skill](/docs/developers/skills/)**：在Runtime内导入`/opt/hive/lib/hive-system.mjs`，调用`getSystemContext(system_key)`。
- **[开发业务面板](/docs/developers/panels/)**：在隔离面板中调用`window.hivePanel.getSystemContext(system_key)`。
- **[将MCP工具接入蜂巢](/docs/developers/mcp/)**：配置为“蜂巢身份”模式后，执行引擎自动获取短期Token并通过`Authorization: Bearer`发往MCP服务。

如果目标系统未配置或停用了统一身份客户端，上述上下文仍会返回公共属性，但`access_token`与`expires_at`为`null`。需要鉴权的调用遇到`null`应立即停止并提示配置异常，切勿发出`Bearer null`。

## 5.上线前安全自检清单

上线或联调验收前，请逐项核对以下检查项：

- **禁止缓存核验结果**：不要缓存`active: true`。遇到HTTP 401（客户端认证失败）、429（限流）、503（服务不可用）或请求超时，一律拒绝受保护请求，绝不降级为匿名访问。
- **逐项校验全部声明**：必须同时核对`active === true`、`iss`等于可信`issuer`、`aud`等于本系统`system_id`、`exp`未过期，并以`iss + sub`查绑定表，不以登录名或姓名认领账号。
- **明确区分两类业务错误码**：员工身份有效但尚未在业务系统完成绑定时，建议返回`ACCOUNT_LINK_REQUIRED`，提示员工前往蜂巢已登记的“管理业务账号”入口完成关联；已绑定但缺少该记录或操作权限时，建议返回`BUSINESS_PERMISSION_DENIED`提示联系业务管理员。调用端不要自动跳转或打开错误响应体里附带的任意URL。
- **完整覆盖负向用例**：除正常访问外，至少实测“未绑定账号、业务权限不足、Token过期、员工撤权后重授（旧Token不可复活）、客户端停用、身份服务故障”6类场景；接入业务面板时还需在真实浏览器中核验跨域配置。
- **零泄露底线**：所有业务Token、OIDC令牌与客户端Secret均不得进入URL查询参数、浏览器本地存储（`localStorage`/`sessionStorage`）、面板静态文件、模型对话文本或普通运行日志。
- **会话与长任务独立管控**：蜂巢退出登录不承诺同步注销业务网页会话，页面Cookie不能替代`userinfo`复查或接口Token核验；已进入业务系统的后台长任务仍需由业务方管理取消与权限复核。
