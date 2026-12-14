import questions from './trial-questions.json';
import orders from '../assets/scenes/handover.webp';
import reconcile from '../assets/scenes/purchase-check.svg';
import owner from '../assets/scenes/knowledge.webp';
import night from '../assets/scenes/city-lighting.webp';
import repair from '../assets/scenes/memory.webp';
import energy from '../assets/scenes/energy-board.webp';

// 稳定的英文标识也用于内网账号页的片段。公开站点不保存工号和凭据。
export const cases = {
  orders: {
    title: '工单周报', feature: '文件整理', minutes: 5, image: orders, alt: '标有三处待跟进工单的地图',
    question: '周五交班，12张工单里哪些还要跟进？',
    prompt: questions.orders,
    follow: '滨江路上还有谁在跟进？请给我原表里的工单号和问题。'
  },
  reconcile: {
    title: '采购对账', feature: '多表核对', minutes: 5, image: reconcile, alt: '用放大镜逐行核对采购和收货登记',
    question: '采购和收货都是30箱，为什么还要查？',
    prompt: questions.reconcile,
    follow: '帮我写一句给仓库的询问，说明要核对哪些凭证。只起草，不发送。'
  },
  owner: {
    title: '业主周报', feature: '共享空间', minutes: 5, image: owner, alt: '存放项目组核准材料的共享文件夹',
    question: '同一份进展，给班组和给业主怎么写？',
    prompt: questions.owner,
    follow: '请把业主周报里的每项进展对应到原文，哪些还需要负责人确认？'
  },
  night: {
    title: '昨夜照明', feature: '业务面板与查询', minutes: 5, image: night, alt: '城市夜幕中沿路亮起的路灯',
    question: '亮灯率99.4%，早班该先查哪段路？',
    prompt: questions.night,
    follow: '帮我把巡查建议缩成三句话，标出哪些原因还需要现场确认。'
  },
  repair: {
    title: '维修回单复核', feature: '知识库与技能', minutes: 5, image: repair, alt: '等待复核的18号和19号路灯',
    question: '回单写着已维修，就能结案了吗？',
    prompt: questions.repair,
    follow: '把还需补交的材料列成一张现场核对清单，不要代填结果。'
  },
  energy: {
    title: '道路用电分析', feature: '生成交互看板', minutes: 8, image: energy, alt: '不同片区街道的照明分布',
    question: '总用电量降了10%，每条路都下降了吗？',
    prompt: questions.energy,
    follow: '要判断是不是节能改造的效果，还需要哪些数据？请按优先级列出。'
  },
};

export type Scene = keyof typeof cases;
export const tutorial = (key: Scene) => key === 'orders' ? '/practice/' : '/practice/' + key + '/';

export const roles = {
  owner: {
    role: '项目经理', title: '给班组和业主各写一份周报', film: '', screen: '07-shared-files', help: '在哪里找共享文件？',
    action: '打开项目组的三份摘要',
    how: '进入“工作空间”，打开文件管理器。点顶部的“选择文件目录”，切到“项目周报”，查看巡查、维修和备件三份核准摘要。点击“新建对话”，不用上传文件。',
    source: '项目周报 · 核准摘要摘录', columns: ['来源','已确认的进展','仍待确认'],
    rows: [['巡查','滨江路101至124号采样未亮','现场原因'],['维修','松林路19号已维修','夜间复测记录'],['备件','灯罩订8只，签收6只','余量到货日']],
    check: '检查两份稿件的差别',
    hint: '点开回复中的两份草稿。内部清单要能分派到人。对外稿只写已确认的进展，不泄露姓名、成本或未经核实的承诺。',
    answer: ['内部清单应写明谁来跟进滨江路复核、松林路补证和灯罩余量。', '业主稿示例｜滨江路部分灯杆采样未亮，已安排复核。松林路19号已维修，夜间复测记录待补。灯罩订购8只，已签收6只，剩余到货时间待确认。']
  },
  night: {
    role: '值班长', title: '从一万盏灯查到一段路', film: 'city-lighting', screen: '06-panel-home', help: '在哪里打开业务面板？',
    action: '从昨夜照明面板找到滨江路',
    how: '展开左侧“业务面板”，打开“昨夜照明”。依次选滨江、滨江路、101至150号段，点开111号和113号比较两晚记录。',
    scope: '点左下角头像，在“切换业务范围”里选“三只蜜蜂照明运维”，再点“新建对话”。',
    source: '12月10日21点 · 照明采样', columns: ['范围','应亮','未亮'],
    rows: [['五个片区合计','10,000','60'],['其中滨江片区','2,000','36']],
    check: '核对路段和两次采样',
    hint: '在面板中打开灯杆记录，看看哪些灯两次都没亮。采样只能说明两个时点的状态。若正在培训，面板显示B或C时请以当次样本为准。',
    answer: ['滨江占全域未亮数的60%。优先查滨江路101至124号，连续24盏未亮。','111号、112号两次均未亮，其余22盏是本次新增。不能据此断定线路故障或连续停灯时长。']
  },
  repair: {
    role: '维修质检员', title: '核对维修回单与夜间复测', film: 'knowledge', screen: '05-knowledge', help: '在哪里查看知识库？',
    action: '打开松林路维修回单',
    how: '在“工作空间”的文件管理器里打开“今天待办”，预览“松林路维修回单.csv”。比较两行的维修和复测时间，再新建普通对话。',
    source: '松林路维修回单 · 12月10日', columns: ['灯杆','维修完成','夜间复测'],
    rows: [['18号','14:20','20:15 已复亮'],['19号','15:00','未填写']],
    check: '点开回答引用的制度',
    hint: '点左下角头像，在“设置”中找到“知识库”。打开维修质量知识库里的《维修回单复核指引》第三条。核对设施编号、维修完成时间、此后的夜间复测记录和复核人。',
    answer: ['18号的复测在维修之后，有复亮记录和复核人。','19号只有维修记录。请跟进人补交维修后的夜间复测和复核信息，不能直接结案。']
  },
  energy: {
    role: '维修质检员', title: '用一张表生成用电看板', film: 'energy-board', screen: '02-answer-files', help: '在哪里打开回答中的文件？',
    action: '核对道路用电周表',
    how: '在“工作空间”的文件管理器里打开“今天待办/道路用电周表.csv”。确认有四条道路、上周和本周两列读数，单位为度。新建普通对话。',
    source: '道路用电周表 · 单位为度', columns: ['道路','上周','本周'],
    rows: [['东区 · 松林路','1,200','960'],['东区 · 清河路','800','920'],['西区 · 湖滨路','1,400','1,120'],['西区 · 云峰路','600','600']],
    check: '下载网页，筛出用电上升的道路',
    hint: '点击回答里的HTML文件下载到电脑，使用浏览器打开。选择东区，再打开“只看上升”，核对增量和增幅。',
    answer: ['四条道路合计从4,000度降至3,600度，下降10%。','清河路从800度升至920度，增加120度，上升15%。判断节能效果还要核对计量周期和亮灯时长。']
  }
};
