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
export const filmFile = (film: Film) => url("/films/" + film.slug + ".mp4");
export const timestamp = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
