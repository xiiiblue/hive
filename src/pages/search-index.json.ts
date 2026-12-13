import { readFileSync } from 'node:fs';
import { getDocs, sections, docUrl, plainText, url } from '../lib/content';
import { films, filmPage, timestamp } from '../lib/videos';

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
  }));
  const videos = films.map(film => ({
    title: film.title,
    description: film.description,
    section: '影片',
    url: filmPage(film),
    content: [
      film.category + ' · ' + film.topic,
      ...film.chapters.map(chapter => [timestamp(chapter.start), chapter.title, chapter.summary].join(' ')),
    ].join('\n'),
  }));
  return new Response(JSON.stringify([...documents, ...videos, ...featureEntries()]), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
