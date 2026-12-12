type RecordItem = { title: string; description: string; section: string; url: string; content: string };

const dialog = document.querySelector<HTMLDialogElement>('#site-search')!;
const input = dialog.querySelector<HTMLInputElement>('#site-query')!;
const results = dialog.querySelector<HTMLElement>('#search-results')!;
const status = dialog.querySelector<HTMLElement>('#search-status')!;
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
let index: Promise<RecordItem[]> | undefined;
let selected = -1;

function loadIndex(): Promise<RecordItem[]> {
  index ??= fetch(base + '/search-index.json').then(response => {
    if (!response.ok) throw Error('无法读取文档索引');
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
  label.textContent = item.section;
  const title = document.createElement('strong');
  highlight(title, item.title, terms);
  const summary = document.createElement('p');
  const at = item.content.toLowerCase().indexOf(terms[0]);
  highlight(summary, at < 0 ? item.description : item.content.slice(Math.max(0, at - 28), at + 110), terms);
  link.append(label, title, summary);
  return link;
}

async function search() {
  const query = input.value.trim().toLowerCase();
  selected = -1;
  results.scrollTop = 0;
  if (!query) {
    results.innerHTML = '<p class="search-hint">输入功能名、操作步骤或接口路径。多个关键词之间用空格分隔。</p>';
    status.textContent = '搜索范围为全部文档';
    return;
  }
  results.replaceChildren();
  status.textContent = '正在检索…';
  try {
    const records = await loadIndex();
    if (input.value.trim().toLowerCase() !== query) return;
    const terms = [...new Set(query.split(/\s+/))];
    const matches = records.map(item => {
      const [title, description, body] = [item.title, item.description, item.content].map(s => s.toLowerCase());
      let score = 0;
      for (const term of terms) {
        const points = (title.includes(term) ? 20 : 0) + (description.includes(term) ? 8 : 0) + (body.includes(term) ? 1 : 0);
        if (!points) return { item, score: 0 };
        score += points;
      }
      return { item, score };
    }).filter(match => match.score).sort((a, b) => b.score - a.score);
    status.textContent = '找到' + matches.length + '篇相关文档';
    if (matches.length) results.replaceChildren(...matches.map(({item}) => resultLink(item, terms)));
    else results.innerHTML = '<div class="search-empty"><strong>没有找到相关内容</strong><p>试试功能名称、按钮文字或更短的关键词。</p></div>';
  } catch {
    if (input.value.trim().toLowerCase() !== query) return;
    results.innerHTML = '<div class="search-empty"><strong>暂时无法读取文档</strong><p>请重新输入关键词，或从文档中心按分类阅读。</p></div>';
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
  links[selected].scrollIntoView({block: 'nearest'});
});
