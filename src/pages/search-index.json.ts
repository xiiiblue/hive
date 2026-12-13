import { getDocs, sections, docUrl, plainText } from '../lib/content';
import { films, filmPage, timestamp } from '../lib/videos';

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
  return new Response(JSON.stringify([...documents, ...videos]), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
