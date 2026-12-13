#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../', import.meta.url));
const source = process.env.HIVE_FILM_SOURCE;
assert(source, '请把HIVE_FILM_SOURCE设置为影片制作工程根目录');
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 1 && args[0] === '--check'), '仅支持--check');
const check = args.includes('--check');
const films = JSON.parse(await readFile(join(site, 'src/lib/films.json'), 'utf8'));
const works = JSON.parse(await readFile(join(source, 'series/works.json'), 'utf8'));
const output = join(site, 'public/captions');

async function verified(path, expected, label) {
  const data = await readFile(path);
  assert.equal(createHash('sha256').update(data).digest('hex'), expected, label + '与成片索引不符');
  return data;
}

function milliseconds(time) {
  const [h, m, s, ms] = time.split(/[:,]/).map(Number);
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

function convert(data, film) {
  const srt = new TextDecoder('utf-8', { fatal: true }).decode(data).replaceAll('\r\n', '\n');
  const time = /^\d{2}:[0-5]\d:[0-5]\d,\d{3}$/;
  let previousEnd = 0;
  const cues = srt.trim().split(/\n{2,}/).map((block, i) => {
    const label = `${film.slug}第${i + 1}条字幕`;
    const lines = block.split('\n');
    assert(lines.length === 3 && lines[0] === String(i + 1), label + '需要连续编号和单行正文');
    const [, timing, text] = lines;
    const times = timing.split(' --> ');
    assert(times.length === 2 && times.every(t => time.test(t)), label + '时间格式错误');
    const [start, end] = times.map(milliseconds);
    assert(start >= previousEnd && end > start && end <= film.seconds * 1000, label + '时间重叠或越界');
    previousEnd = end;
    assert(text.trim() && !/[<>&\0]/.test(text), label + '需要可直接展示的纯文本');
    return timing.replaceAll(',', '.') + '\n' + text;
  });
  return 'WEBVTT\n\n' + cues.join('\n\n') + '\n';
}

// 全部核对通过后再写入，避免把不同剪辑版的字幕混进同一次导入。
const files = new Map();
for (const film of films) {
  const { slug } = film;
  assert(/^[a-z0-9-]+$/.test(slug) && !files.has(slug), '影片标识无效或重复');
  // 这支片由本站工程直接生成影片和字幕，不覆盖它的时间轴。
  if (slug === 'reconcile') continue;
  const matching = works.filter(work => work.slug === slug);
  assert.equal(matching.length, 1, slug + '需要唯一的成片记录');
  const [{ subtitle, subtitle_sha256, web_sha256 }] = matching;
  const path = subtitle.startsWith('~/') ? join(homedir(), subtitle.slice(2)) : resolve(source, subtitle);
  await verified(join(site, 'public/films', slug + '.mp4'), web_sha256, slug + '官网影片');
  files.set(slug, convert(await verified(path, subtitle_sha256, slug + '字幕'), film));
}
if (!check) await mkdir(output, { recursive: true });
for (const [slug, vtt] of files) {
  const path = join(output, slug + '.vtt');
  if (check) assert.equal(await readFile(path, 'utf8'), vtt, slug + '字幕需要重新导入');
  else await writeFile(path, vtt);
}
console.log(`已${check ? '核对' : '导入'}${files.size}支影片的字幕`);
