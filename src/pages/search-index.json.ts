import { roles, cases, tutorial } from '../lib/experiences';
import { readFileSync } from 'node:fs';
import { getDocs, sections, docUrl, plainText, url } from '../lib/content';
import { films, filmPage, timestamp } from '../lib/videos';
import { chapterTranscripts } from '../lib/captions';
import { downloads } from '../lib/downloads';

const pages = [
  ['首页', '/', '观看蜂巢宣传片，了解员工数字分身如何协助日常工作。', '蜂巢官网', 'HiveOS', '主页'],
  ['产品概览', '/product/', '从工作场景了解蜂巢、个人工作空间和业务权限。', '产品介绍', '产品', '为什么选择蜂巢'],
  ['系统架构', '/architecture/', '查看任务的执行过程，了解权限检查和数据保存位置。', '架构图', '系统架构图', '产品架构', '产品架构图', '技术架构', '架构'],
  ['影片库', '/videos/', '浏览影片、章节和文字稿，按场景选择演示。', '视频', '影片', '视频库', '宣传片', '演示视频'],
  ['文档中心', '/docs/', '浏览产品介绍、操作手册、开发指南和常见问题。', '文档', '帮助中心'],
  ['操作手册', '/handbooks/', '按角色查阅员工工作台和管理员控制台的操作步骤。', '手册', '使用手册'],
  ['开发对接', '/developers/', '了解开放API、身份接入、业务面板和企业技能的开发方式。', '开发者指南', '开发者', '开发文档'],
  ['研发实践', '/library/', '蜂巢四套公开工程方法论（ACDL、HiveFlow、HiveFDE、HiveLaunch）与HivePulse多环境监控案例。', '方法论', '工程方法论', '研发方法', 'ACDL', 'HiveFlow', 'HiveFDE', 'HiveLaunch', '持续集成', 'CI/CD'],
  ['企业部署与数据', '/enterprise/', '了解内网单节点部署、数据去向和访问权限，下载试点核对清单。', '企业部署', '部署', '试点清单', '数据安全', '私有化部署', '内网部署', '联系我们', '联系泰华智慧', '试点核对清单', '部署条件'],
  ['在线体验', '/demo/', '任选六个案例之一，试试通用办公和智慧照明。登录工作台需要公司内网。', '上手练习', '试用', '体验账号', '三只蜜蜂有限公司', '在线体验'],
  ...(Object.keys(roles) as (keyof typeof roles)[]).map(key => [
    cases[key].title + '练习', tutorial(key), roles[key].title, cases[key].title, cases[key].feature, roles[key].role, '在线体验',
  ]),
  ['采购逐单核对', '/practice/reconcile/', '下载采购和收货两张表，检查逐单差额和重复登记。', '上手练习', '采购对账', '签收', '仓库', '收货记录'],
  ['工单周报练习', '/practice/', '下载工单样表，用12张模拟工单练习生成周报，核对处理状态和待跟进事项。', '工单练习', '周报练习', '样例工单', '参考周报', '工单样表', '样表', '上手练习', '工单样表', 'CSV'],
  ['下载客户端', '/downloads/', '按设备选择蜂巢客户端，查看网页版登录指南与开发工具。', '下载', '下载中心', '客户端下载', '客户端', '安装包', '网页版', '网页登录'],
].map(([title, path, description, ...aliases]) => ({
  section: '页面', title, url: url(path), description, aliases, content: '',
}));

// 已有文档作为入口时，共用正文和唯一地址。
const docAliases: Record<string, string[]> = {
  'product/capabilities': ['功能目录', '功能图', '产品功能图', '功能列表', '产品功能'],
  'product/get-started': ['快速开始', '快速上手', '员工入门', '新手入门'],
  'product/faq': ['FAQ', '常见问题解答'],
  'tutorials/chat-learning': ['使用专题', '聊天学习', '经验复用', '这次终于改对了，下次还要再教吗？', '聊天改进已有Skill', '历史对话检索', '技能经验复用', '跨周工单', '保存为使用经验', '我的使用经验', '技能经验', '记住我的做法', '下次还要再教吗', '学习建议', '怎么让蜂巢记住'],
  'tutorials/automation-and-email': ['使用专题', '自动化专题', '定时任务', '邮件触发', '来信规则', '试判', '结果推送', '启动重试', '周报自动跑', '漏推排查'],
  'tutorials/personal-panels': ['使用专题', '业务面板专题', '个人面板', 'AI副驾', '聊天改面板', '从对话新建个人面板', '草稿预览', '手机底栏'],
  'tutorials/knowledge-and-connectors': ['使用专题', '连接器', '连接器专题', '企业知识库', '飞书文档', '飞书日历', '企微文档', '微信机器人', '企业微信机器人', '个人邮箱'],
  'tutorials/ask-hive': ['使用专题', '聊天提问速查', '聊天能做什么', '刚才那个会话为什么报错了', '今天早上的定时任务结果是什么', '跨会话接着做', '晨报没收到', '推送回执', '未读消息', '故障告警', '个人用量', '剩余空间', '计划预览'],
  'employee/overview': ['员工手册', '员工操作手册'],
  'admin/overview': ['管理员手册', '管理手册'],
  'architecture/hive-pulse': ['HivePulse', 'Hive Pulse', '多环境监控', '运维监控', '额度告警', '自动维护'],
  'developers/open-api': ['开放API', 'OpenAPI', 'API文档'],
};

function featureEntries() {
  // 标题中的标点和原图锚点可能不同，直接使用手册给出的地址。
  const source = readFileSync('public/media/diagrams/capabilities.html', 'utf8');
  const entries = source.matchAll(/<li\b(?=[^>]*\bclass="entry")([^>]*)>([\s\S]*?)<\/li>/g);
  return Array.from(entries, ([, attributes, body]) => {
    const id = attributes.match(/\bid="(功能-[^"]+)"/)?.[1];
    const title = body.match(/<summary>([^<]+)<\/summary>/)?.[1].trim();
    const description = body.match(/<p>([^<]+)<\/p>/)?.[1].trim();
    if (!id || !title || !description) throw new Error('功能目录条目缺少锚点、标题或说明');
    return { title, description, section: '功能', url: url('/capabilities/#' + id), content: description };
  });
}

export function GET() {
  const documents = getDocs().map(doc => ({
    title: doc.title,
    description: doc.description,
    section: sections.find(section => section.id === doc.section)!.label,
    url: docUrl(doc),
    content: plainText(doc.body),
    aliases: docAliases[doc.slug],
  }));
  const videos = films.map(film => {
    return {
      title: film.title,
      description: film.description,
      section: '影片',
      url: filmPage(film),
      content: [
        film.category + ' · ' + film.topic,
        ...film.chapters.map(chapter => [timestamp(chapter.start), chapter.title, chapter.summary].join(' ')),
      ].join('\n'),
      // 直接使用播放器校验过的章节起点，避免从展示用的时间字符串推算。
      chapters: chapterTranscripts(film),
    };
  });
  const platforms = downloads.map(({ id, app, platform, description, packageHint, keywords }) => ({
    title: app + ' · ' + platform,
    section: '下载',
    description,
    content: packageHint,
    aliases: [...keywords, ...(id === 'bridge' ? [] : ['客户端'])],
    url: url('/downloads/#' + id),
  }));
  return new Response(JSON.stringify([...pages, ...platforms, ...videos, ...documents, ...featureEntries()]), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
