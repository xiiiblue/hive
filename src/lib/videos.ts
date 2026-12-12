import type { ImageMetadata } from 'astro';
import { url } from './content';
import meetHive from '../assets/videos/meet-hive.webp';
import cityLighting from '../assets/videos/city-lighting.webp';
import workOrders from '../assets/videos/work-orders.webp';

export interface Film {
  slug: string;
  title: string;
  topic: string;
  description: string;
  poster: ImageMetadata;
  seconds: number;
  chapters: { start: number; title: string; summary: string }[];
}

// 第一项为首页主推片。已发布的slug同时用于分享页和影片地址，调整顺序时保持不变。
export const films: Film[] = [
  {
    slug: 'meet-hive',
    title: '认识蜂巢',
    topic: '产品速览',
    description: '用一分钟看看蜂巢怎样帮员工整理工单、查阅团队指引、定时生成周报，出门后还能用手机接着问。',
    poster: meetHive,
    seconds: 60,
    chapters: [
      { start: 0, title: '认识员工的智能工作空间', summary: '从找资料、核数字和写报告说起，看看部署在企业内网的蜂巢。' },
      { start: 17, title: '从工单里找出待办', summary: '把工单表整理成一页周报，查看待跟进的问题和负责人。' },
      { start: 27, title: '查指引，复用团队经验', summary: '到知识库查交班要求，试用同事分享的技能，设置每周五的定时任务。' },
      { start: 44, title: '到现场用手机接着问', summary: '打开原来的对话，确认滨江路的工单由谁跟进。' },
    ],
  },
  {
    slug: 'city-lighting',
    title: '当AI接入城市照明',
    topic: '城市照明',
    description: '全市亮灯率99.4%，早班该先查哪段路？用模拟数据演示怎样从照明看板找到异常路段，再让蜂巢对比两晚的记录，整理巡查建议。',
    poster: cityLighting,
    seconds: 123,
    chapters: [
      { start: 0, title: '昨晚的路灯运行得怎么样？', summary: '在定制演示面板上查看全市亮灯率，发现一万盏路灯中有60盏未亮。' },
      { start: 37, title: '未亮的灯集中在哪里？', summary: '按片区查看分布，找到滨江路上连续未亮的24盏灯。' },
      { start: 59, title: '和前一晚相比有什么变化？', summary: '对比同一时刻的记录，查看新增未亮的数量，导出滨江路两晚的数据。' },
      { start: 76, title: '早班先查哪段路？', summary: '把记录交给蜂巢，找出连续两晚未亮的灯杆，整理交班清单。故障原因还要到现场核实。' },
    ],
  },
  {
    slug: 'work-orders',
    title: '从工单到周报',
    topic: '照明运维',
    description: '周五交班，12张工单里还有3张待跟进。用蜂巢整理周报、核对原表，再到现场用手机查负责人。',
    poster: workOrders,
    seconds: 145,
    chapters: [
      { start: 0, title: '从12张工单到一页周报', summary: '筛出待跟进的工单，上传原表，按路段、问题和负责人整理。' },
      { start: 51, title: '交班前核对原表', summary: '逐条比对工单编号、处理状态和负责人，再查知识库里的交接要求。' },
      { start: 78, title: '每周五自动整理', summary: '沿用团队的周报模板，把每周五上午9点设为执行时间。' },
      { start: 118, title: '到现场用手机接着问', summary: '打开同一条对话，查滨江路的工单由谁跟进。' },
    ],
  },
];

const seen = new Set<string>();
for (const film of films) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(film.slug) || seen.has(film.slug)) {
    throw new Error('视频地址无效或重复：' + film.slug);
  }
  seen.add(film.slug);
  if (!Number.isInteger(film.seconds) || film.seconds <= 0 || film.chapters[0]?.start !== 0 ||
    film.chapters.some(({ start }, i) => !Number.isInteger(start) || start >= film.seconds ||
      (i > 0 && start <= film.chapters[i - 1].start))) {
    throw new Error('视频章节时间有误：' + film.slug);
  }
}

export const filmPage = (film: Film) => url('/videos/' + film.slug + '/');
export const filmFile = (film: Film) => url('/films/' + film.slug + '.mp4');
export const timestamp = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
