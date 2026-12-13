import type { Film } from './videos';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function seconds(time: string) {
  const [h, m, s, ms] = time.split(/[:.]/).map(Number);
  return (((h * 60 + m) * 60 + s) * 1000 + ms) / 1000;
}

// 文字稿、搜索与播放器共用一份简体中文字幕和原始时间轴。
function filmCues(slug: string) {
  const vtt = readFileSync(resolve('public/captions', slug + '.vtt'), 'utf8');
  const [header, ...blocks] = vtt.trim().split(/\r?\n\r?\n/);
  if (header !== 'WEBVTT' || !blocks.length) throw new Error(slug + ' 缺少中文字幕');
  return blocks.map(block => {
    const [timing, ...lines] = block.split(/\r?\n/);
    const [start, end] = timing.split(' --> ').map(seconds);
    const text = lines.join(' ').trim();
    if (!(start >= 0 && end > start) || !text) throw new Error(slug + ' 字幕格式错误 ' + timing);
    return {start, end, text};
  });
}

export function captionChapters(film: Film) {
  const cues = filmCues(film.slug);
  return film.chapters.map((chapter, i) => ({
    ...chapter,
    cues: cues.filter(cue => cue.start >= chapter.start && cue.start < (film.chapters[i+1]?.start ?? Infinity)),
  }));
}

export function chapterTranscripts(film: Film) {
  return captionChapters(film).map(({ start, cues }) => ({
    start, transcript: cues.map(cue => cue.text).join(' '),
  }));
}
