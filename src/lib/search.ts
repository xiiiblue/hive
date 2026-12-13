type RecordItem = {
  title: string; description: string; section: string; url: string; content: string;
  aliases?: string[];
  chapters?: { start: number; transcript: string }[];
};

const dialog = document.querySelector<HTMLDialogElement>('#site-search')!;
const input = dialog.querySelector<HTMLInputElement>('#site-query')!;
const results = dialog.querySelector<HTMLElement>('#search-results')!;
const status = dialog.querySelector<HTMLElement>('#search-status')!;
const selection = dialog.querySelector<HTMLElement>('#search-selection')!;
const hint = results.querySelector<HTMLElement>('.search-hint')!;
const initialStatus = status.textContent;
const countList = new Intl.ListFormat('zh-CN');
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
let index: Promise<RecordItem[]> | undefined;
let selected = -1;

function loadIndex(): Promise<RecordItem[]> {
  index ??= fetch(base + '/search-index.json').then(response => {
    if (!response.ok) throw Error('无法读取搜索索引');
    return response.json();
  }).catch(error => {
    index = undefined;
    throw error;
  });
  return index;
}

const synonyms = [
  ['企微', '企业微信'], ['安卓', 'android'], ['视频', '影片'],
  ['技能', 'skill'], ['单点登录', 'sso'], ['登录', '登陆'],
];

function queryTerms(query: string) {
  const terms = [...new Set(query.split(/\s+/))];
  return terms.map(term => [term, ...(synonyms.find(group => group.includes(term)) ?? []).filter(word => word !== term)]);
}

function match(item: RecordItem, groups: string[][]) {
  const title = item.title.toLowerCase();
  const aliases = item.aliases?.map(alias => alias.toLowerCase()) ?? [];
  const description = item.description.toLowerCase();
  const body = item.content.toLowerCase();
  function relevance(term: string) {
    if (title === term) return 100;
    if (aliases.includes(term)) return 90;
    if (item.section === '下载' && aliases.includes(term.replace(/^下载|下载$/g, ''))) return 90;
    if (title.includes(term)) return 40;
    if (description.includes(term)) return 16;
    if (item.section.includes(term)) return 8;
    if (body.includes(term)) return 4;
    if (item.chapters?.some(chapter => chapter.transcript.toLowerCase().includes(term))) return 2;
    return 0;
  }
  const terms: string[] = [];
  let score = 0;
  for (const group of groups) {
    // 多个词必须全部命中。原词和同义词只计一次，标题和明确的导航名称排在正文之前。
    let best = 0;
    let hit = '';
    for (const term of group) {
      const value = relevance(term) * (term === group[0] ? 1 : .75);
      if (value > best) { best = value; hit = term; }
    }
    if (!best) return;
    score += best;
    terms.push(hit);
  }
  return { item, terms, score };
}

function highlight(element: HTMLElement, value: string, terms: string[]) {
  const pattern = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const chunks = value.split(new RegExp('(' + pattern + ')', 'ig'));
  chunks.forEach((part, i) => {
    if (i % 2 === 0) element.append(part);
    else {
      const mark = document.createElement('mark');
      mark.textContent = part;
      element.append(mark);
    }
  });
}

function snippet(text: string, terms: string[]) {
  const lower = text.toLowerCase();
  for (const term of terms) {
    const at = lower.indexOf(term);
    if (at < 0) continue;
    const start = Math.max(0, at - 28);
    const end = at + Math.max(80, term.length);
    return (start ? '…' : '') + text.slice(start, end) + (text.length > end ? '…' : '');
  }
}

function filmResult(item: RecordItem, terms: string[]) {
  const [topic, ...lines] = item.content.split('\n');
  const containsAll = (text: string) => terms.every(term => text.toLowerCase().includes(term));
  const wholeFilm = { href: item.url, excerpt: containsAll(topic) ? topic + ' · ' + item.description : item.description };
  // 搜片名、跨章节或同时命中多章时保留整片入口。只有唯一命中的章节才带起点。
  if (!item.chapters || containsAll(item.title)) return wholeFilm;
  const details = item.chapters.map((chapter, i) => ({ ...chapter, line: lines[i] }));
  let hits = details.filter(chapter => containsAll(chapter.line));
  if (hits.length === 1) return { href: item.url + '?t=' + hits[0].start, excerpt: hits[0].line };
  if (hits.length > 1) return wholeFilm;
  hits = details.filter(chapter => containsAll(chapter.line + ' ' + chapter.transcript));
  if (hits.length !== 1) return wholeFilm;
  const { start, line, transcript } = hits[0];
  return { href: item.url + '?t=' + start, excerpt: line + ' · ' + snippet(transcript, terms) };
}

function resultLink(item: RecordItem, terms: string[]) {
  const link = document.createElement('a');
  link.className = 'search-result';
  link.href = item.url;
  const label = document.createElement('span');
  label.className = 'search-result-group';
  const alias = item.aliases?.find(word => terms.includes(word.toLowerCase()) && !item.title.toLowerCase().includes(word.toLowerCase()));
  highlight(label, alias ? item.section + ' · ' + alias : item.section, terms);
  const title = document.createElement('strong');
  highlight(title, item.title, terms);
  const summary = document.createElement('p');
  let excerpt = item.description;
  if (item.section === '影片') {
    const film = filmResult(item, terms);
    link.href = film.href;
    excerpt = film.excerpt;
  } else if (item.section === '下载') {
    excerpt += (excerpt.endsWith('。') ? '' : '。') + item.content;
  } else if (item.section !== '功能' && !terms.every(term => item.title.toLowerCase().includes(term))) {
    excerpt = snippet(item.content, terms) ?? excerpt;
  }
  highlight(summary, excerpt, terms);
  link.append(label, title, summary);
  return link;
}

async function search() {
  const query = input.value.trim().toLowerCase();
  selected = -1;
  selection.textContent = '';
  results.scrollTop = 0;
  if (!query) {
    results.replaceChildren(hint);
    status.textContent = initialStatus;
    return;
  }
  results.replaceChildren();
  status.textContent = '正在检索…';
  try {
    const records = await loadIndex();
    if (input.value.trim().toLowerCase() !== query) return;
    const groups = queryTerms(query);
    const matches = records.map(item => match(item, groups)).filter(hit => hit !== undefined)
      .sort((a, b) => b.score - a.score);
    const units = { 页面: '个页面', 下载: '个平台', 影片: '支影片', 功能: '项功能', 文档: '篇文档' };
    const counts = new Map<string, number>();
    for (const { item } of matches) {
      const section = item.section in units ? item.section : '文档';
      counts.set(section, (counts.get(section) ?? 0) + 1);
    }
    const labels = Object.entries(units).flatMap(([name, unit]) => counts.has(name) ? [counts.get(name) + unit] : []);
    status.textContent = matches.length ? '找到' + countList.format(labels) : '没有找到相关内容';
    if (matches.length) results.replaceChildren(...matches.map(({ item, terms }) => resultLink(item, terms)));
    else results.innerHTML = '<div class="search-empty"><strong>没有找到相关内容</strong><p>试试平台、片名、功能名称或更短的关键词。</p></div>';
  } catch {
    if (input.value.trim().toLowerCase() !== query) return;
    results.innerHTML = '<div class="search-empty"><strong>暂时无法搜索</strong><p>请重新输入关键词，或按分类浏览影片和文档。</p></div>';
    status.textContent = '检索失败';
  }
}

function openSearch() {
  dialog.showModal();
  input.focus();
  input.select();
  void loadIndex().catch(() => {});
}

document.querySelectorAll('[data-open-search]').forEach(button => button.addEventListener('click', openSearch));
dialog.querySelector('[data-close-search]')?.addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
results.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a.search-result');
  if (!link) return;
  dialog.close();
  // 重选当前锚点时浏览器不会触发hashchange，仍需让目录清除冲突筛选并展开条目。
  if (link.href === location.href && document.querySelector('.catalog .entry:target')) {
    event.preventDefault();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
});
input.addEventListener('input', event => {
  if (!(event instanceof InputEvent && event.isComposing)) void search();
});
input.addEventListener('compositionend', () => void search());
dialog.querySelectorAll<HTMLButtonElement>('[data-search-query]').forEach(button => {
  button.addEventListener('click', () => {
    input.value = button.dataset.searchQuery ?? '';
    void search();
    input.focus();
  });
});

document.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (dialog.open) dialog.close();
    else if (!document.querySelector('dialog[open]')) openSearch();
  }
  if (dialog.open && event.key === 'Escape') {
    event.preventDefault();
    dialog.close();
  }
});
input.addEventListener('keydown', event => {
  if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
  const links = [...results.querySelectorAll<HTMLAnchorElement>('.search-result')];
  if (!links.length) return;
  event.preventDefault();
  if (event.key === 'Enter') {
    links[Math.max(0, selected)].click();
    return;
  }
  const step = event.key === 'ArrowDown' ? 1 : -1;
  selected = selected < 0 ? (step === 1 ? 0 : links.length - 1) : (selected + step + links.length) % links.length;
  links.forEach((link, i) => link.classList.toggle('is-selected', i === selected));
  const current = links[selected];
  selection.textContent = [`第${selected + 1}项，共${links.length}项`, current.querySelector('span')?.textContent, current.querySelector('strong')?.textContent].join('，');
  current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
});
