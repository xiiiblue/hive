type RecordItem = { title: string; description: string; section: string; url: string; content: string };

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

function resultLink(item: RecordItem, terms: string[]) {
  const link = document.createElement('a');
  link.className = 'search-result';
  link.href = item.url;
  const label = document.createElement('span');
  label.className = 'search-result-group';
  highlight(label, item.section, terms);
  const title = document.createElement('strong');
  highlight(title, item.title, terms);
  const summary = document.createElement('p');
  let excerpt = item.description;
  if (item.section === '影片') {
    // 每章独占一行，搜索命中时显示完整时间和内容，便于在播放器中定位。
    const [topic, ...chapters] = item.content.split('\n');
    const matchesTerm = (line: string) => terms.some(term => line.toLowerCase().includes(term));
    const chapter = chapters.find(line => terms.every(term => line.toLowerCase().includes(term)))
      ?? chapters.find(matchesTerm);
    if (chapter) excerpt = chapter;
    else if (matchesTerm(topic)) excerpt = topic + ' · ' + item.description;
  } else if (item.section !== '功能') {
    const at = item.content.toLowerCase().indexOf(terms[0]);
    if (at >= 0) excerpt = item.content.slice(Math.max(0, at - 28), at + 110);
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
    const terms = [...new Set(query.split(/\s+/))];
    const matches = records.map(item => {
      const [title, description, section, body] = [item.title, item.description, item.section, item.content].map(s => s.toLowerCase());
      // 功能说明既是摘要也是全文，只计算一次。完整功能名优先直达对应条目。
      const feature = section === '功能';
      let score = feature && title === query ? 20 : 0;
      for (const term of terms) {
        const points = (title.includes(term) ? 20 : 0) + (!feature && description.includes(term) ? 8 : 0)
          + (section.includes(term) ? 4 : 0) + (body.includes(term) ? 1 : 0);
        if (!points) return { item, score: 0 };
        score += points;
      }
      return { item, score };
    }).filter(match => match.score).sort((a, b) => b.score - a.score);
    const filmCount = matches.filter(({ item }) => item.section === '影片').length;
    const featureCount = matches.filter(({ item }) => item.section === '功能').length;
    const docCount = matches.length - filmCount - featureCount;
    const counts = [];
    if (filmCount) counts.push(filmCount + '支影片');
    if (featureCount) counts.push(featureCount + '项功能');
    if (docCount) counts.push(docCount + '篇文档');
    status.textContent = matches.length ? '找到' + countList.format(counts) : '没有找到相关内容';
    if (matches.length) results.replaceChildren(...matches.map(({item}) => resultLink(item, terms)));
    else results.innerHTML = '<div class="search-empty"><strong>没有找到相关内容</strong><p>试试片名、功能名称或更短的关键词。</p></div>';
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
input.addEventListener('input', () => void search());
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
  selection.textContent = [current.querySelector('span')?.textContent, current.querySelector('strong')?.textContent].join('，');
  current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
});
