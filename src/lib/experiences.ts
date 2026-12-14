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
    follow: '对照三份摘要逐句核对。保留未确认事项，删去没有依据的动作，审核提醒只写在对话里。如需修改，请在原目录另存修订稿，不覆盖、不发送。'
  },
  night: {
    title: '昨夜照明', feature: '业务面板与查询', minutes: 5, image: night, alt: '城市夜幕中沿路亮起的路灯',
    question: '亮灯率99.4%，早班该先查哪段路？',
    prompt: questions.night,
    follow: '请把巡查建议缩成三句话。只保留采样能证明的路段、杆号和数量，删去没有依据的行进方向、原因和时长。'
  },
  repair: {
    title: '维修回单复核', feature: '知识库与技能', minutes: 5, image: repair, alt: '等待复核的18号和19号路灯',
    question: '回单写着已维修，就能结案了吗？',
    prompt: questions.repair,
    follow: '请根据原文判断第三、四条分别在什么情况下适用。只列回单中确实缺失的字段，把填写示例和建议单列，不新增补交材料。'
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
    how: '在文件管理器左上角点“用户主目录”旁的下拉箭头，从“团队共享目录”选“项目周报”。查看巡查、维修和备件三份核准摘要。点击“新建对话”，不用上传文件。',
    source: '项目周报 · 核准摘要摘录', columns: ['来源','已确认的进展','仍待确认'],
    rows: [['巡查','滨江路101至124号采样未亮','现场原因'],['维修','松林路19号已维修','夜间复测记录'],['备件','灯罩订8只，签收6只','余量到货日']],
    check: '检查两份稿件的差别',
    hint: '点开两份草稿。内部清单要能分派到人。业主稿含标题、日期和标点不超过180字，不含姓名、成本、内部备注或未经核实的承诺。',
    answer: ['内部清单应写明谁来跟进滨江路复核、松林路补证和灯罩余量。', '业主稿示例｜滨江路部分灯杆采样未亮，已安排复核。松林路19号已维修，夜间复测记录待补。灯罩订购8只，已签收6只，剩余到货时间待确认。']
  },
  night: {
    role: '值班长', title: '从一万盏灯查到一段路', film: 'city-lighting', screen: '06-panel-home', help: '在哪里打开业务面板？',
    action: '从昨夜照明面板找到滨江路',
    how: '模拟值班日是2026年12月11日，“昨夜”指12月10日晚。若面板显示“模拟练习B”或“模拟练习C”，正在培训换题，请稍后再试。看到“模拟数据”时，选滨江、滨江路、101至150号段，点开111号和113号比较两晚记录。若打开了别的面板，可在左侧“业务面板”中切换。',
    scope: '左上角显示“三只蜜蜂照明运维”时，点“新建对话”即可。若名称不同，先点左下角头像，在“切换业务范围”中选它。',
    source: '12月10日21点 · 照明采样', columns: ['范围','应亮','未亮'],
    rows: [['五个片区合计','10,000','60'],['其中滨江片区','2,000','36']],
    check: '核对路段和两次采样',
    hint: '点开灯杆记录，比较两个时点。再把各路未亮数加起来，核对片区合计。杆号能定位路段，不能推断东西方向。',
    answer: ['全域60盏未亮，其中滨江36盏，占60%。优先查滨江路101至124号，连续24盏未亮。','111号、112号两次均未亮，其余22盏是本次新增。不能据此断定线路故障或连续停灯时长。','分清三个范围。两晚均未亮的灯，全域有13盏，滨江片区有5盏，其中滨江路有2盏。除去滨江路的2盏，剩下11盏中仅3盏在滨江片区。']
  },
  repair: {
    role: '维修质检员', title: '核对维修回单与夜间复测', film: 'knowledge', screen: '05-knowledge', help: '在哪里查看知识库？',
    action: '打开松林路维修回单',
    how: '现在是模拟的12月11日早班。在文件管理器打开“今天待办”，预览“松林路维修回单.csv”。比较两行的维修和复测时间。按设施编号对照“岗位资料”里的“原报修登记.csv”，再点“新建对话”。',
    source: '松林路维修回单 · 12月10日', columns: ['灯杆','维修完成','夜间复测'],
    rows: [['18号','14:20','20:15 已复亮'],['19号','15:00','未填写']],
    check: '点开回答引用的制度',
    hint: '点回复里的原文链接，或从左下角头像进入“设置”里的“知识库”。对照《维修回单复核指引》第三、四条，分清“缺少复测记录”和“复测后仍未亮”。填写示例不能增加必交材料。',
    answer: ['18号按第三条核对，维修后有夜间复亮记录和复核人，资料齐全。','19号按第三条待核。请跟进人补齐维修后的复测时间、时段、结果及复核人。不能直接结案。','第四条适用于未复亮或资料版本有争议的情况。记录空白，无法判定灯是否复亮。指引没规定补交时限，不能据此判定逾期。']
  },
  energy: {
    role: '维修质检员', title: '用一张表生成用电看板', film: 'energy-board', screen: '02-answer-files', help: '在哪里打开回答中的文件？',
    action: '核对道路用电周表',
    how: '在文件管理器打开“今天待办”里的“道路用电周表.csv”。确认有四条道路、上周和本周两列读数，单位为度。新建普通对话。',
    source: '道路用电周表 · 单位为度', columns: ['道路','上周','本周'],
    rows: [['东区 · 松林路','1,200','960'],['东区 · 清河路','800','920'],['西区 · 湖滨路','1,400','1,120'],['西区 · 云峰路','600','600']],
    check: '下载网页，筛出用电上升的道路',
    hint: '点回复中的文件名，再点预览区的“下载”。若看到网页代码，下载后用浏览器打开即可。选择东区，再打开“只看上升”，核对增量和增幅。',
    answer: ['四条道路合计从4,000度降至3,600度，下降10%。','清河路从800度升至920度，增加120度，上升15%。判断节能效果还要核对计量周期和亮灯时长。']
  }
};
