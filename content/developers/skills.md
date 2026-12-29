---
title: 编写和分发Skill
description: 用SKILL.md、脚本和模板沉淀业务工作方法，正确接入业务身份并按个人、企业或市场方式分发。
section: developers
order: 50
updated: '2026-12-29'
sources:
  - docs/11-手册/01-产品技术手册/07-Skill凭据与业务系统.md
  - docs/02-设计/02-能力设计/CAP-002-Skill与包治理.md
  - packages/provider-contracts/src/skill-display-metadata.ts
  - packages/provider-contracts/src/skill-business-scope.ts
  - deploy/images/runtime-lib/hive-system.mjs
  - docs/11-手册/04-员工工作台操作手册/04-技能广场与技能管理.md
  - docs/11-手册/03-管理员控制台操作手册/04-业务系统与企业资源.md
---

Skill把一套成熟的工作方法整理成智能体可读的说明文件，并可随包附带脚本、模板和参考资料。比如把“核对工单并生成周报”的步骤、口径和查询脚本封装成Skill后，员工下次只需换一批数据或时间范围，就能按同一标准复现结果。

Skill本身不授予额外业务权限，也不是独立安全容器。脚本在员工当前工作空间中运行，使用该员工已获授权的业务资格，因此编写时要明确输入条件、输出结果、只读或写入边界以及失败处理。

## 1.组织Skill目录与SKILL.md

一个典型的只读业务Skill目录结构如下：

```text
workorder-summary/
├── SKILL.md
├── query.mjs
└── templates/
    └── report.md
```

`SKILL.md`示例：

```markdown
---
name: workorder-summary
description: 查询本人可访问的工单，按状态汇总并生成待核对清单。
metadata:
  display_name: 工单汇总助手
  example_prompt: 请汇总本周工单，按状态列出数量和待办，不修改工单。
  tags: [工单, 周报]
  business_system_keys: [workorders]
---

先确认查询时间范围，再运行本目录的query.mjs。
只读取工单，不修改业务记录。缺失数据标为待核对，不猜测。
将结果另存为新的Markdown文件，并返回文件位置和统计口径。
账号未关联或权限不足时停止，说明需要用户处理的事项。
不读取、打印或保存身份Token，不要求用户在对话中提供业务密码。
```

### SKILL.md前置元数据字段

|字段|是否必填|规则与说明|
|---|---|---|
|`name`|必填|稳定英文标识，仅使用小写字母、数字、点、下划线或连字符|
|`description`|必填|简述技能用途；正文再写明适用时机、步骤、依赖与结果核对口径|
|`metadata.display_name`|启用前必填|技能展示名称（个人Skill启用前须含中文），最多128字符|
|`metadata.example_prompt`|启用前必填|非空示例提问，供试用时预填输入框，最多2000字符|
|`metadata.tags`|启用前必填|1～20个标签，每个最多32字符|
|`metadata.business_system_keys`|可选|声明适用业务系统`system_key`，最多20项；省略或空数组表示通用。**声明适用范围不会自动授予员工该系统的访问资格**|

编写正文时不要把某一次查询的真实客户数据写进长期指令；个人Skill创建或导入后，须由员工核对信息并在工作台确认启用。

## 2.在脚本内部获取业务身份

调用企业业务API前，请先完成[接入业务系统与统一身份](/docs/developers/identity/)。下面假定业务方提供只读接口`GET /api/workorders`并返回`{"items":[]}`（实际对接时替换为你的真实业务接口）：

```javascript
import { getSystemContext } from '/opt/hive/lib/hive-system.mjs';

class SafeUserError extends Error {}

async function main() {
  const context = await getSystemContext('workorders');
  const base = context.properties.api_base_url;
  if (!base || !context.access_token) {
    throw new SafeUserError('业务系统公共属性或统一身份客户端尚未就绪，请联系管理员核对配置。');
  }

  const response = await fetch(`${base.replace(/\/$/, '')}/api/workorders`, {
    headers: { Authorization: `Bearer ${context.access_token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new SafeUserError('业务接口拒绝访问，请检查账号关联状态与业务权限。');
  }
  if (!response.ok) {
    throw new SafeUserError(`工单查询未完成（HTTP ${response.status}），请稍后重试或联系业务管理员。`);
  }

  const result = await response.json();
  if (!Array.isArray(result.items)) {
    throw new SafeUserError('业务接口返回结构不符合约定，请联系开发核对响应格式。');
  }
  console.log(JSON.stringify({ items: result.items }));
}

main().catch((error) => {
  if (error instanceof SafeUserError) {
    console.error(error.message);
  } else {
    console.error('查询过程中发生网络或运行异常，请检查业务服务状态后重试。');
  }
  process.exitCode = 1;
});
```

使用受控身份模块时的关键要点：

- **运行环境与跨语言衔接**：内置模块`/opt/hive/lib/hive-system.mjs`仅在蜂巢Runtime内提供，适用于Node.js脚本，并通过受控本地通道确认当前员工，外部机器无法靠自报员工ID获取真实身份。若核心逻辑使用Python、Shell等其他语言编写，可由一层薄Node.js入口脚本获取上下文并经内存管道（如标准输入）传给子脚本，或按相同受控本地接口衔接；**切勿把短期Token写入命令行参数或磁盘文件**。
- **按需刷新与零泄露**：业务Token有效期为5分钟。长耗时脚本在下一批请求前应重新调用`getSystemContext`，并使用同次返回的地址与Token；不要把整个`context`打印到标准输出让智能体拼接命令，也不要落盘Token或回退为业务密码/固定Key。
- **写操作幂等**：涉及业务写入且请求超时时，应先查询业务真实状态再决定是否重试，切勿盲目重发。

## 3.导入个人Skill并试用

1. **导入方式**：将目录放入个人工作空间的`~/skills`，在“个人设置→我的技能”点击“刷新工作空间技能”；或把单个Skill打成ZIP包点击“上传Skill”。
2. **ZIP包限制**：包含单一Skill根目录或根目录下的`SKILL.md`。个人上传仅支持ZIP，压缩包上限15MiB；解压后单文件上限2MiB、总量上限10MiB、最多512项，不允许越界路径或符号链接。
3. **完善并启用**：在“我创建的”列表找到草稿，打开“完善资料”或“完善并启用”，核对中文名称、示例提问、标签与适用系统后点击“保存并启用”。
4. **试用核对**：在技能广场或卡片点“试用”会打开预填好提示词的新对话（不会自动发送），检查指令后发出并核对结果文件、统计口径和失败分支。

停用的个人Skill会移至`~/disabled-skills`。业务范围决定对话可见的技能目录，但不会阻止员工主动读取自己工作空间里的文件。

## 4.选择分发方式

|分发方式|维护与使用说明|
|---|---|
|个人Skill|保存在员工自己的目录中，可随时编辑，仅本人使用|
|企业Skill|管理员在控制台“企业Skill”上传Markdown或ZIP，检查草稿后发布并加入目标能力组；日常多环境维护与目录自动打包上传推荐使用[HiveBridge](/docs/developers/hive-bridge/)|
|技能市场版本|员工在“我的技能”点击“共享到市场”提交固定版本，管理员审核通过后供其他获准员工安装|

技能市场版本安装后不会自动升级。如需在受管理安装的基础上定制修改，请使用页面的“复制为个人Skill”（副本不再跟随原市场版本），切勿直接编辑受管理安装目录。发布者本人不能安装自己发布的市场版本，继续使用原个人Skill即可。

提交市场审核前，务必检查包内全部文件，清理测试密码或敏感数据，并写清需要访问的外部业务系统。如被驳回，可按意见修改后用新版本号重新提交；作者停止共享或管理员下架后，新安装会被阻止，已安装同事仍可继续使用或自行卸载。

## 5.判断Skill为何不可用

一个Skill能出现在当前对话中，必须同时满足：**资料完整、已启用、文件解析正常、适用业务范围匹配**。企业Skill还须已经发布并分配到员工所在能力组；市场安装还须对应版本可用且包完整性有效。

遇到Skill不显示或调用失败时，请先按上述条件和当前对话的业务范围核对，不要通过重复上传同名目录来掩盖问题。涉及身份、模型或业务接口异常时，详见[接入错误与排查](/docs/developers/troubleshooting/)。
