import type { ImageMetadata } from 'astro';
import { url } from './content';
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
