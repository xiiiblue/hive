---
title: "管理员控制台操作手册"
description: "从人员与能力配置到模型、任务和恢复管理，理解控制台各项功能的用途、步骤和影响。"
section: admin
order: 0
updated: '2026-12-29'
sources:
  - "docs/11-手册/03-管理员控制台操作手册/README.md"
---

新员工要开始用蜂巢查工单，先建账号再放进对应能力组；员工反馈定时周报没出来，先看计划有没有触发再查任务和模型记录——这类面向全企业的配置、授权与值守排查，都在管理员控制台完成。

如果是**首次部署上线**，建议按下面五步顺序搭建，少走回头路：

1. 登录控制台，按需设置企业名称与欢迎语（[第01章](/docs/admin/01-start/)）。
2. 先接通至少一个系统模型渠道，并在执行引擎里启用（[第06章](/docs/admin/06-models-and-costs/)）——否则员工登录后无法对话。
3. 建立部门树和第一批员工账号（[第02章](/docs/admin/02-people/)）。
4. 按需登记业务系统、企业Skill、业务面板、知识库和MCP工具（[第04章](/docs/admin/04-systems-and-resources/)、[第05章](/docs/admin/05-skills-and-mcp/)）。
5. 建好岗位能力组并分配员工，再用测试账号首登验收（[第03章](/docs/admin/03-capabilities-and-rules/)、[第10章](/docs/admin/10-admin-workflows/)）。

手边有具体问题时，按下面目录直达对应章节：

|我现在要做什么|打开哪一章|
|---|---|
|登录控制台、找菜单入口、改企业展示或发员工公告|[01 入门与控制台导航](/docs/admin/01-start/)|
|建部门、开员工账号、绑单点登录、办理调岗、停用或改密|[02 组织与人员](/docs/admin/02-people/)|
|按岗位配能力组、推荐手机面板、写企业工作规范|[03 员工能力与工作规范](/docs/admin/03-capabilities-and-rules/)|
|登记业务系统、设健康监测、发布企业Skill/面板、建知识库|[04 业务系统与企业资源](/docs/admin/04-systems-and-resources/)|
|审核同事分享的技能、管技能版本、接入和测试MCP工具|[05 技能审核、技能版本与MCP](/docs/admin/05-skills-and-mcp/)|
|接通系统模型与语音、设价格预算、查调用账单与并发限制|[06 执行引擎、模型与费用](/docs/admin/06-models-and-costs/)|
|配统一身份与开放API Key、接飞书连接器、管面板与消息渠道|[07 统一身份、开放API与接入](/docs/admin/07-identity-and-api/)|
|查运行中任务与定时计划、管员工工作空间与团队共享目录|[08 任务与工作空间](/docs/admin/08-tasks-and-workspaces/)|
|值守监控、回复员工反馈、手工备份恢复与查审计记录|[09 平台运行、备份与排查](/docs/admin/09-operations-and-recovery/)|
|按首次上线、入职、调岗离职、换模型与排障走通跨页流程|[10 按场景完成管理工作](/docs/admin/10-admin-workflows/)|

## 图片与使用范围

本册截图来自真实管理员控制台界面，里面的人员、业务、状态和金额均为演示数据；实际可见菜单与功能以所在企业的部署版本和账号授权为准。管理台使用独立的管理员账号，员工日常操作见[员工工作台操作手册](/docs/employee/overview/)。
