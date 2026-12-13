import type { ImageMetadata } from "astro";
import { url } from "./content";
import catalog from "./films.json";

export type Film = (typeof catalog)[number] & { poster: ImageMetadata };
const posters = import.meta.glob<{ default: ImageMetadata }>(
  "../assets/videos/*.webp",
  { eager: true },
);
export const films: Film[] = catalog.map((item) => ({
  ...item,
  poster: posters["../assets/videos/" + item.slug + ".webp"].default,
}));
export const categories = [...new Set(films.map((film) => film.category))];

const seen = new Set<string>();
for (const film of films) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(film.slug) || seen.has(film.slug)) {
    throw new Error("视频地址无效或重复：" + film.slug);
  }
  seen.add(film.slug);
  if (
    !Number.isInteger(film.seconds) ||
    film.seconds <= 0 ||
    film.chapters[0]?.start !== 0 ||
    film.chapters.some(
      ({ start }, i) =>
        !Number.isInteger(start) ||
        start >= film.seconds ||
        (i > 0 && start <= film.chapters[i - 1].start),
    )
  ) {
    throw new Error("视频章节时间有误：" + film.slug);
  }
}

export const filmPage = (film: Film) => url("/videos/" + film.slug + "/");
export const captionFile = (film: Film) => url("/captions/" + film.slug + ".vtt");
export const filmFile = (film: Film) => url("/films/" + film.slug + ".mp4");
export const timestamp = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

export function filmBySlug(slug: string) {
  const film = films.find(item => item.slug === slug);
  if (!film) throw new Error('未登记的影片 ' + slug);
  return film;
}

export const companyFilm = filmBySlug('city-as-usual');
export const xiheFilm = filmBySlug('xihe');
export const companySite = 'https://www.telchina.com.cn/gywm';
export const cityStories = ['city-lighting', 'wecom-water'].map(filmBySlug);

// 推荐顺序按任务衔接，使用稳定地址，不依赖片单排序。
const paths: Record<string, [string, string, string[]]> = {
  'meet-hive': ['product/get-started', '快速开始', ['work-orders','city-lighting','usage-budget']],
  'city-lighting': ['employee/06-panels', '使用业务面板', ['xihe','energy-board','systems']],
  'work-orders': ['employee/02-conversations', '上传文件与核对回答', ['reconcile','schedules','mobile']],
  'energy-board': ['employee/02-conversations', '用对话处理表格和生成文件', ['city-lighting','work-orders','systems']],
  'wecom-water': ['employee/05-systems-and-channels', '绑定个人机器人', ['knowledge','mobile','systems']],
  reconcile: ['employee/07-workspace', '用上次保存的文件继续核对', ['work-orders','team-skills','energy-board']],
  knowledge: ['employee/05-systems-and-channels', '查阅企业知识库', ['wecom-water','team-skills','memory']],
  memory: ['employee/09-settings-and-memory', '调整个人记忆', ['team-skills','work-orders','city-lighting']],
  'team-skills': ['employee/04-skills', '创建与分享技能', ['knowledge','memory','schedules']],
  systems: ['employee/05-systems-and-channels', '使用业务系统和工具', ['city-lighting','data-boundaries','usage-budget']],
  schedules: ['employee/03-automation', '设置自动化任务', ['work-orders','team-skills','wecom-water']],
  mobile: ['employee/01-start', '登录员工工作台', ['wecom-water','work-orders','memory']],
  'usage-budget': ['admin/06-models-and-costs', '查看用量与设置预算', ['data-boundaries','systems','team-skills']],
  'data-boundaries': ['admin/04-systems-and-resources', '管理业务系统与共享资源', ['usage-budget','systems','knowledge']],
};
export function viewingPath(film: Film) {
  if (film.slug === companyFilm.slug) {
    return { guide: companySite, label: '了解泰华智慧', next: [xiheFilm, ...cityStories] };
  }
  if (film.slug === xiheFilm.slug) {
    return { guide: companySite, label: '了解泰华智慧', next: [companyFilm, filmBySlug('city-lighting'), filmBySlug('energy-board')] };
  }
  const [path, label, next] = paths[film.slug];
  return { guide: url('/docs/' + path + '/'), label, next: next.map(filmBySlug) };
}
