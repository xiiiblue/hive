import { verifyFilmClips } from '../scripts/check-film-clips.mjs';
import films from '../src/lib/films.json' with { type: 'json' };
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const content = path.join(root, 'content');
const origin = 'https://www.bluexiii.com';
const base = '/hive/';
const mainRoutes = ['/', '/enterprise/', '/practice/', '/practice/reconcile/', '/practice/owner/', '/practice/night/', '/practice/repair/', '/practice/energy/', '/demo/', '/product/', '/capabilities/', '/architecture/', '/handbooks/', '/developers/', '/downloads/', '/library/', '/docs/'];
let documents;
let publicFiles;
let htmlPages;
let searchEntries;

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  }));
  return nested.flat();
}

function decodeEntities(value) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (match, entity) => {
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? match;
    const number = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return Number.isFinite(number) && number <= 0x10ffff ? String.fromCodePoint(number) : match;
  });
}

function attributes(source) {
  const result = {};
  for (const match of source.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

function tags(html) {
  // 保留script的src属性，但不把JavaScript字符串里的HTML当成页面标签。
  const markup = html.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?(<\/script\s*>)/gi, '$1$2');
  return [...markup.matchAll(/<([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)]
    .map((match) => ({ name: match[1].toLowerCase(), attrs: attributes(match[2]) }));
}

function visibleText(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function scalar(frontmatter, key, source) {
  const raw = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]?.trim();
  assert.ok(raw, `${source}缺少${key}`);
  if (raw.startsWith('"')) {
    try { return JSON.parse(raw); } catch { assert.fail(`${source}的${key}不是有效字符串`); }
  }
  if (raw.startsWith("'")) return raw.slice(1, -1).replace(/''/g, "'");
  return raw;
}

async function readDocument(file) {
  const source = await readFile(file, 'utf8');
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  const slug = path.relative(content, file).replaceAll(path.sep, '/').replace(/\.md$/, '');
  assert.ok(match, `${slug}缺少frontmatter`);
  const title = scalar(match[1], 'title', slug);
  const description = scalar(match[1], 'description', slug);
  const section = scalar(match[1], 'section', slug);
  const order = Number(scalar(match[1], 'order', slug));
  assert.ok(Number.isFinite(order), `${slug}的顺序无效`);
  assert.match(scalar(match[1], 'updated', slug), /^\d{4}-\d{2}-\d{2}$/, `${slug}的更新日期无效`);
  assert.match(match[1], /^sources:[ \t]*(?:\[[^\n]*\]|\n(?:[ \t]+- .+\n?)+)/m, `${slug}缺少来源数组`);
  assert.equal(slug.split('/')[0], section, `${slug}的section与目录不符`);
  return { slug, title, description, section, order, body: match[2], route: slug === 'product/capabilities' ? base + 'capabilities/' : `${base}docs/${slug}/` };
}

function routeForHtml(file) {
  const relative = path.relative(dist, file).replaceAll(path.sep, '/');
  if (relative === 'index.html') return base;
  if (relative === '404.html' || relative.startsWith('media/')) return base + relative;
  if (relative.endsWith('/index.html')) return base + relative.slice(0, -'index.html'.length);
  return base + relative.replace(/\.html$/, '') + '/';
}

function routeFile(route) {
  assert.ok(route.startsWith(base), `站内地址缺少${base}基础路径`);
  const pathname = decodeURIComponent(route.slice(base.length));
  const file = path.resolve(dist, pathname);
  assert.ok(file === dist || file.startsWith(dist + path.sep), '站内地址越过站点目录');
  return file;
}

async function resolvePublicFile(url) {
  let file = routeFile(url.pathname);
  let info;
  try { info = await stat(file); } catch { return undefined; }
  if (info.isDirectory()) {
    file = path.join(file, 'index.html');
    try { info = await stat(file); } catch { return undefined; }
  }
  return info.isFile() ? file : undefined;
}

function internalUrl(target, pageRoute) {
  if (/^(?:data:|blob:|mailto:|tel:|about:)/i.test(target)) return undefined;
  assert.ok(!/^javascript:/i.test(target), '公开页面不能包含javascript链接');
  const url = new URL(target, origin + pageRoute);
  if (url.origin !== origin) return undefined;
  // 完整博客或ACDL网址是外部站点入口；站内相对地址则必须留在/hive/下。
  if (/^https?:\/\//i.test(target) && !url.pathname.startsWith(base)) return undefined;
  assert.ok(url.pathname.startsWith(base), `站内地址缺少${base}基础路径：${url.pathname}`);
  return url;
}

function searchableText(markdown) {
  let fence;
  const lines = markdown.split(/\r?\n/).map((line) => {
    const delimiter = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (delimiter && !fence) { fence = { marker: delimiter[1][0], length: delimiter[1].length }; return ''; }
    if (delimiter && delimiter[1][0] === fence.marker && delimiter[1].length >= fence.length && !delimiter[2].trim()) { fence = undefined; return ''; }
    // 示例代码中的链接样式是代码本身，不能把其中的地址当成Markdown格式删掉。
    return fence ? line : line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
  });
  return lines.join('\n');
}

function normalizeSearchText(value) {
  return decodeEntities(value).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

function pagination(html) {
  for (const match of html.matchAll(/<nav\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/nav>/gi)) {
    const attrs = attributes(match[1]);
    if (attrs['aria-label'] === '前后章节' || /(?:^|\s)(?:doc-pagination|page-nav|chapter-nav|prev-next)(?:\s|$)/.test(attrs.class ?? '')) return match[2];
  }
  return undefined;
}

before(async () => {
  try { await stat(dist); } catch { assert.fail('缺少dist/，请先运行npm run build'); }
  documents = await Promise.all((await walk(content)).filter((file) => file.endsWith('.md')).map(readDocument));
  publicFiles = await walk(dist);
  htmlPages = new Map(await Promise.all(publicFiles.filter((file) => file.endsWith('.html')).map(async (file) => [file, await readFile(file, 'utf8')])));
  searchEntries = JSON.parse(await readFile(path.join(dist, 'search-index.json'), 'utf8'));
});

test('内容完整，首页和各主入口已生成', async () => {
  assert.ok(documents.length >= 42, `当前只有${documents.length}篇正文，本期至少应有42篇`);
  assert.equal(new Set(documents.map((doc) => doc.slug)).size, documents.length, '正文slug重复');
  for (const route of mainRoutes) {
    const url = new URL(base + route.replace(/^\//, ''), origin);
    const file = await resolvePublicFile(url);
    assert.ok(file && htmlPages.has(file), `主入口未生成：${url.pathname}`);
  }
  for (const doc of documents) {
    assert.ok(await resolvePublicFile(new URL(doc.route, origin)), `正文页面未生成：${doc.slug}`);
  }
});

test('首页、架构页和产品页展示手册原图的完整正文与样式', () => {
  for (const [file, pages] of [
    ['workspace-continuity.html', ['index.html']],
    ['system-architecture.html', ['architecture/index.html']],
    ['employee-digital-twin.html', ['product/index.html']],
  ]) {
    const figureText = (html) => {
      const figures = html.match(/<figure\b[^>]*class="hive-atlas [^"]+"[^>]*>[\s\S]*?<\/figure>/gi) ?? [];
      assert.equal(figures.length, 1);
      return visibleText(figures[0]);
    };
    const original = htmlPages.get(path.join(dist, 'media/diagrams', file));
    assert.ok(original, `缺少手册原图：${file}`);
    const text = figureText(original);
    for (const page of pages) {
      const html = htmlPages.get(path.join(dist, page));
      assert.equal(figureText(html), text, `${page}与${file}的原图正文不一致`);
      assert.ok(html.includes(`href="/hive/media/diagrams/${file}"`));
      assert.ok(html.includes('href="/hive/media/diagrams/diagram-atlas.css"'));
    }
  }
});

test('首页、影片库和文档页的页头与页脚按背景使用蜂巢Logo', () => {
  const light = base + 'media/hive-logo.png';
  const dark = base + 'media/hive-logo-dark.png';
  for (const [page, expected] of [
    ['index.html', [dark, light]],
    ['videos/index.html', [dark, dark]],
    ['docs/index.html', [light, light]],
  ]) {
    const marks = tags(htmlPages.get(path.join(dist, page)))
      .filter(tag => tag.name === 'img' && tag.attrs.class?.split(/\s+/).includes('brand-mark'));
    assert.deepEqual(marks.map(tag => tag.attrs.src), expected, page);
  }
});

test('所有HTML的站内href和src均能解析，页面片段和图片存在', async () => {
  const ids = new Map();
  const fragmentChecks = [];
  let checkedLinks = 0;
  let checkedImages = 0;
  for (const [file, html] of htmlPages) {
    const route = routeForHtml(file);
    for (const tag of tags(html)) {
      for (const attribute of ['href', 'src']) {
        if (!(attribute in tag.attrs)) continue;
        const target = tag.attrs[attribute];
        assert.ok(target, `${route}的${tag.name}.${attribute}为空`);
        const url = internalUrl(target, route);
        if (!url) continue;
        const destination = await resolvePublicFile(url);
        assert.ok(destination, `${route}中的${tag.name}.${attribute}目标不存在：${url.pathname}`);
        checkedLinks += 1;
        if (tag.name === 'img' && attribute === 'src') {
          checkedImages += 1;
          assert.match(destination, /\.(?:png|jpe?g|gif|webp|avif|svg)$/i, `${route}的图片没有指向图片文件`);
          assert.ok(tag.attrs.alt?.trim(), `${route}有图片缺少说明文字`);
        }
        if (url.hash && /\.(?:html|svg)$/i.test(destination)) fragmentChecks.push({ route, url, destination });
      }
    }
  }
  for (const check of fragmentChecks) {
    if (!ids.has(check.destination)) {
      const text = htmlPages.get(check.destination) ?? await readFile(check.destination, 'utf8');
      ids.set(check.destination, new Set(tags(text).map((tag) => tag.attrs.id).filter(Boolean)));
    }
    const fragment = decodeURIComponent(check.url.hash.slice(1));
    assert.ok(ids.get(check.destination).has(fragment), `${check.route}指向不存在的片段：${check.url.pathname}#${fragment}`);
  }
  assert.ok(checkedLinks > documents.length, '没有检查到足够的站内链接');
  assert.ok(checkedImages > 0, '没有检查到任何图片');
});

test('公开页面使用唯一的HTTPS规范URL和正确的/hive/基础路径', () => {
  for (const [file, html] of htmlPages) {
    const elements = tags(html);
    const canonicals = elements.filter((tag) => tag.name === 'link' && tag.attrs.rel?.split(/\s+/).includes('canonical'));
    const route = routeForHtml(file);
    assert.equal(canonicals.length, 1, `${route}应有且只有一个canonical`);
    const canonical = new URL(canonicals[0].attrs.href);
    assert.equal(canonical.origin, origin, `${route}的canonical域名或协议错误`);
    const expectedRoute = route === base + 'docs/product/capabilities/' ? base + 'capabilities/' : route;
    assert.equal(canonical.pathname, expectedRoute, `${route}的canonical路径错误`);
    assert.equal(canonical.search + canonical.hash, '', `${route}的canonical不能包含查询或片段`);
    assert.ok(!canonical.pathname.includes('/hive/hive/'), `${route}重复添加了基础路径`);
    const ogUrl = elements.find((tag) => tag.name === 'meta' && tag.attrs.property === 'og:url');
    assert.equal(ogUrl?.attrs.content, canonical.href, `${route}的分享URL与canonical不一致`);
  }
});

test('搜索索引覆盖站内页面、下载平台、功能锚点、影片章节、字幕及每篇Markdown的完整正文和代码示例', async () => {
  assert.ok(Array.isArray(searchEntries), '搜索索引应是数组');
  const directory = htmlPages.get(path.join(dist, 'capabilities/index.html'));
  const features = tags(directory).filter(tag => tag.name === 'li' && tag.attrs.class?.split(/\s+/).includes('entry'));
  assert.ok(features.length >= 77, '功能目录至少应保留77项');
  assert.equal(new Set(features.map(tag => tag.attrs.id)).size, features.length, '功能锚点必须唯一');
  const pages = ['', 'product/', 'architecture/', 'videos/', 'docs/', 'handbooks/', 'developers/', 'library/', 'enterprise/', 'practice/', 'practice/reconcile/', 'practice/owner/', 'practice/night/', 'practice/repair/', 'practice/energy/', 'demo/', 'downloads/'];
  for (const route of pages) {
    assert.equal(searchEntries.find(item => item.url === base + route)?.section, '页面', '缺少站内页面：' + route);
    assert.ok(htmlPages.has(path.join(dist, route, 'index.html')), '搜索中的页面不存在：' + route);
  }
  const platforms = { desktop: 'HiveDesktop', android: 'Android', ios: 'iOS', bridge: 'HiveBridge' };
  const downloadPage = htmlPages.get(path.join(dist, 'downloads/index.html'));
  for (const [id, name] of Object.entries(platforms)) {
    const item = searchEntries.find(entry => entry.url === base + 'downloads/#' + id);
    assert.equal(item?.section, '下载', '缺少下载入口：' + name);
    assert.ok(item.aliases.includes(name));
    assert.ok(tags(downloadPage).some(tag => tag.attrs.id === id), '下载页缺少锚点：' + id);
  }
  for (const [route, name] of [['capabilities/', '功能目录'], ['docs/product/get-started/', '快速开始']]) {
    assert.ok(searchEntries.find(entry => entry.url === base + route)?.aliases.includes(name), '缺少导航别名：' + name);
  }
  assert.equal(searchEntries.length, pages.length + Object.keys(platforms).length + documents.length + films.length + features.length,
    '索引需覆盖所有入口、文档、影片和功能');
  assert.equal(new Set(searchEntries.map((entry) => entry.url)).size, searchEntries.length, '搜索索引URL重复');
  for (const { attrs: { id } } of features) {
    assert.match(id, /^功能-.+/);
    const record = searchEntries.find(item => item.url === base + 'capabilities/#' + id);
    assert.equal(record?.section, '功能', id + '未进入搜索索引');
    const entry = directory.split('id="' + id + '"')[1].split('</li>')[0];
    const title = visibleText(entry.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)[1]);
    const description = visibleText(entry.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)[1]);
    assert.equal(record.title, title);
    assert.equal(record.description, description);
    assert.equal(record.content, description);
  }
  for (const film of films) {
    const record = searchEntries.find(item => item.url === base + 'videos/' + film.slug + '/');
    assert.equal(record?.section, '影片');
    assert.equal(record.title, film.title);
    assert.equal(record.description, film.description);
    assert.deepEqual(record.chapters.map(chapter => chapter.start), film.chapters.map(chapter => chapter.start));
    for (const chapter of film.chapters) {
      assert.ok(record.content.includes(chapter.title) && record.content.includes(chapter.summary));
    }
    const vtt = await readFile(path.join(dist, 'captions', film.slug + '.vtt'), 'utf8');
    const transcript = vtt.trim().split(/\r?\n\r?\n/).slice(1).map(block => block.split(/\r?\n/).slice(1).join(' ').trim()).join(' ');
    assert.ok(transcript && transcript === record.chapters.map(chapter => chapter.transcript).filter(Boolean).join(' '),
      '字幕未完整收录：' + film.slug);
  }
  assert.ok(searchEntries.find(entry => entry.url === base + 'docs/developers/skills/').content.includes('context.properties.api_base_url'),
    '代码中的下划线须保持原样');
  for (const doc of documents) {
    const entry = searchEntries.find((item) => item.url === doc.route);
    assert.ok(entry, `${doc.slug}没有搜索索引`);
    assert.equal(entry.title, doc.title, `${doc.slug}搜索标题错误`);
    assert.equal(entry.description, doc.description, `${doc.slug}搜索摘要错误`);
    assert.equal(typeof entry.content, 'string', `${doc.slug}搜索正文无效`);
    assert.ok(entry.section?.trim(), `${doc.slug}缺少搜索分区`);
    const expected = normalizeSearchText(searchableText(doc.body));
    const actual = normalizeSearchText(entry.content);
    assert.ok(expected.length > 0, `${doc.slug}正文为空`);
    // 只报告路径，不将整段正文或可能存在的凭据打印到测试日志。
    assert.ok(actual === expected, `${doc.slug}的搜索索引缺失或改变了正文；不能只收录摘要，也不能丢弃代码段`);
  }
});

test('各文档页标题正确，前后章节按同一分区的顺序连接', async () => {
  const sections = Map.groupBy(documents, (doc) => doc.section);
  for (const docs of sections.values()) docs.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  for (const doc of documents) {
    const file = await resolvePublicFile(new URL(doc.route, origin));
    const html = htmlPages.get(file);
    assert.ok(html, `${doc.slug}没有HTML`);
    const title = visibleText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    assert.ok(title.includes(doc.title), `${doc.slug}的浏览器标题与正文不一致`);
    const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => visibleText(match[1]));
    assert.deepEqual(headings, [doc.title], `${doc.slug}应有一个与frontmatter一致的一级标题`);
    if (doc.slug === 'product/capabilities') {
      assert.ok(!pagination(html), '独立功能图应使用官网导航');
      assert.deepEqual(tags(html).filter(tag => tag.name === 'iframe'), []);
      const source = htmlPages.get(path.join(dist, 'media/diagrams/capabilities.html'));
      const originalMap = source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)[1].trim();
      assert.ok(html.includes(originalMap), '独立页面应完整沿用手册原图和详细目录');
      continue;
    }
    const peers = sections.get(doc.section);
    if (peers.length < 2) continue;
    const nav = pagination(html);
    assert.ok(nav, `${doc.slug}缺少前后章节导航`);
    const links = tags(nav).filter((tag) => tag.name === 'a').map((tag) => internalUrl(tag.attrs.href, doc.route)?.pathname).filter(Boolean);
    const current = peers.findIndex((peer) => peer.slug === doc.slug);
    const previous = peers[current - 1];
    const next = peers[current + 1];
    if (previous) assert.ok(links.includes(previous.route), `${doc.slug}没有连接上一章${previous.slug}`);
    if (next) assert.ok(links.includes(next.route), `${doc.slug}没有连接下一章${next.slug}`);
    for (const peerLink of links.filter((link) => link.startsWith(base + 'docs/'))) {
      assert.ok([previous?.route, next?.route].includes(peerLink), `${doc.slug}的前后导航连接了错误章节`);
    }
  }
});

const trialUrl = 'http://10.10.50.220/try/';
const sceneNames = { orders:'工单周报', reconcile:'采购对账', owner:'业主周报', night:'昨夜照明', repair:'维修回单复核', energy:'道路用电分析' };
const trialPaths = new Map(Object.keys(sceneNames).map(key => [
  key === 'orders' ? 'practice/index.html' : 'practice/' + key + '/index.html', key
]));

test('六个教程分别只链接一次对应的内网账号页，公开站点不含凭据、其他内网地址或私有源码链接', async () => {
  const patterns = [
    ['模拟工号', /\b(?:cc(?:lab|qa)\d+|cd[1-5]0[1-3])\b/i],
    ['本机用户路径', /\/Users\/[^\s/]+|[A-Z]:\\Users\\|\/(?:private\/)?var\/folders\/|\/home\/(?!employee(?:[\s`/"'<]|$))[^\s/"'<]+/i],
    ['内网或回环IPv4', /(?<![\d.])(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.(?:\d{1,3}\.){2}\d{1,3}|0\.0\.0\.0)(?![\d.])/],
    ['GitHub凭据格式', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/],
    ['API或云平台凭据格式', /\b(?:sk-[A-Za-z0-9_-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{20,})\b/],
    ['JWT凭据格式', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
    ['私钥', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
    ['私有hive-os源码链接', /(?:https?:\/\/[^\s"'<>]+\/hive-os(?:[/?#]|\b)|(?:href|src)\s*=\s*["'][^"']*hive-os(?:[/?#]|\b))/i],
  ];
  function stringValues(value) {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(stringValues);
    if (value && typeof value === 'object') return Object.values(value).flatMap(stringValues);
    return [];
  }
  const scanned = publicFiles.filter((file) => /\.(?:html|json|svg)$/i.test(file));
  assert.ok(scanned.length > documents.length, '公开内容扫描范围不完整');
  for (const file of scanned) {
    const relative = path.relative(dist, file).replaceAll(path.sep, '/');
    let source = await readFile(file, 'utf8');
    if (trialPaths.has(relative)) {
      const links = tags(source).filter(t => t.name === 'a');
      const url = trialUrl + '#' + trialPaths.get(relative);
      const anchors = links.filter(t => 'data-trial' in t.attrs);
      assert.equal(anchors.length, 1);
      const { attrs } = anchors[0];
      assert.equal(attrs.href, url);
      assert.equal(attrs.target, '_blank');
      assert.equal(attrs.rel, 'noopener noreferrer');
      assert(!('ping' in attrs || 'data-astro-prefetch' in attrs));
      // 只排除核对过的完整href，脚本、裸IP和额外链接仍须拒绝。
      assert.equal(source.split(url).length - 1, 1);
      source = source.replaceAll('href="' + url + '"', 'href=""');
    }
    // JSON解码后再检查，覆盖转义斜杠；不扫描压缩JavaScript或二进制图片。
    const texts = file.endsWith('.json') ? [source, ...stringValues(JSON.parse(source))] : [decodeEntities(source)];
    for (const [name, pattern] of patterns) {
      assert.ok(!texts.some((text) => pattern.test(text)), `${relative}含${name}，请在本机检查；日志不输出匹配内容`);
    }
  }
});

test('首页入口、场景与文档中心对应实际内容', () => {
  const home = htmlPages.get(path.join(dist, 'index.html'));
  const elements = tags(home);
  assert.equal(elements.filter(tag => tag.name === 'h1').length, 1);
  const destinations = elements.filter(tag => tag.name === 'a').map(tag => tag.attrs.href);
  for (const route of ['docs/product/get-started/', 'docs/employee/overview/', 'docs/admin/overview/', 'developers/']) {
    assert.ok(destinations.includes(base + route));
  }
  assert.ok(destinations.includes('#examples'));
  const tabs = elements.filter(tag => tag.attrs.role === 'tab');
  assert.equal(tabs.length, 3);
  assert.equal(tabs.filter(tab => tab.attrs['aria-selected'] === 'true').length, 1);
  for (const { attrs } of tabs) {
    const panel = elements.find(tag => tag.attrs.id === attrs['aria-controls']);
    assert.equal(panel?.attrs.role, 'tabpanel');
    assert.equal(panel.attrs['aria-labelledby'], attrs.id);
  }
  const photos = elements.filter(tag => tag.attrs.src?.startsWith(base + 'media/manuals/'));
  assert.equal(photos.length, tabs.length);
  assert.equal(new Set(photos.map(photo => photo.attrs.src)).size, tabs.length);
  const hub = htmlPages.get(path.join(dist, 'docs/index.html'));
  assert.ok(visibleText(hub).includes('搜索' + documents.length + '篇文档'));
  const entries = tags(hub).filter(tag => tag.attrs.class?.split(/\s+/).includes('entry')).map(tag => tag.attrs.href);
  assert.deepEqual(entries.sort(), documents.map(doc => doc.route).sort());
});

test('从文档中心、对应员工手册章节及搜索都能找到使用专题', () => {
  const links = file => tags(htmlPages.get(path.join(dist, file, 'index.html'))).filter(tag => tag.name === 'a');
  assert.ok(links('').some(tag => tag.attrs.href === base + 'docs/#tutorials'));
  const mappings = [
    ['tutorials/ask-hive', ['docs', 'docs/employee/02-conversations', 'docs/employee/10-workflows-and-troubleshooting'], ['聊天提问速查', '推送回执', '剩余空间', '计划预览']],
    ['tutorials/chat-learning', ['docs', 'docs/employee/04-skills', 'docs/employee/09-settings-and-memory'], ['聊天学习', '经验复用', '保存为使用经验']],
    ['tutorials/automation-and-email', ['docs', 'docs/employee/03-automation'], ['定时任务', '邮件触发', '试判']],
    ['tutorials/personal-panels', ['docs', 'docs/employee/06-panels'], ['个人面板', 'AI副驾', '手机底栏']],
    ['tutorials/knowledge-and-connectors', ['docs', 'docs/employee/05-systems-and-channels'], ['飞书日历', '企微文档', '连接器']],
  ];
  for (const [slug, sources, phrases] of mappings) {
    const route = base + 'docs/' + slug + '/';
    for (const file of sources) {
      const expected = file === 'docs' ? 'entry' : 'doc-notice';
      assert.ok(links(file).some(tag => tag.attrs.href === route && tag.attrs.class?.split(/\s+/).includes(expected)), file + ' -> ' + slug);
    }
    const entry = searchEntries.find(item => item.url === route);
    assert.equal(entry?.section, '使用专题');
    for (const phrase of phrases) assert.ok(entry.aliases.includes(phrase), slug + ':' + phrase);
  }
});

test('聊天学习专题列出九种用法，换表检验时新增和完成的编号不能混淆', async () => {
  const html = htmlPages.get(path.join(dist, 'docs/tutorials/chat-learning/index.html'));
  const table = html.match(/<table>[\s\S]*?<\/table>/)?.[0] ?? '';
  const names = [...table.matchAll(/<a href="#[^"]+">([^<]+)<\/a>/g)].map(match => match[1]);
  assert.deepEqual(names, ['个人记忆', '学习建议', '对话创建Skill', '聊天改进已有Skill', '使用经验',
    '企业Skill个人版', '历史对话检索', '会话诊断', '技能市场']);
  const figures = tags(html).filter(tag => tag.attrs.src?.includes('/04-learn-'));
  assert.equal(figures.length, 6);
  assert.ok(figures.every(tag => tag.attrs.alt));
  const handbook = htmlPages.get(path.join(dist, 'docs/employee/04-skills/index.html'));
  const manualImages = tags(handbook).filter(tag => tag.attrs.src?.includes('/04-learn-'));
  const sources = images => images.map(image => image.attrs.src);
  assert.equal(new Set(sources(figures)).size, 6);
  assert.deepEqual(sources(manualImages), sources(figures), '技能手册和专题共用同一组六张原图');
  const csv = tags(html).find(tag => tag.attrs.download === 'weekly-check.csv');
  assert.equal(csv?.attrs.href, base + 'examples/weekly-check.csv');
  const data = await readFile(routeFile(csv.attrs.href), 'utf8');
  const rows = data.trim().split(/\r?\n/).slice(1).map(line => line.split(','));
  const withinWeek = date => date >= '2026-12-14' && date <= '2026-12-20';
  const list = predicate => rows.filter(predicate).map(row => row[0]);
  assert.deepEqual(list(row => withinWeek(row[1])), ['乙', '丙']);
  assert.deepEqual(list(row => withinWeek(row[2])), ['甲', '乙']);
  assert.deepEqual(list(row => !row[2] && row[3] === '已完成'), ['丁']);
  assert.ok(visibleText(html).includes('新增2单（乙、丙），完成2单（甲、乙），另有1单待核实（丁）'));
});

test('官网介绍插图有明确来源，构建保留原图', async () => {
  const directory = path.join(root, 'src/assets/illustrations');
  const names = ['admin', 'developer', 'devices', 'employee', 'hero'];
  assert.deepEqual((await readdir(directory)).sort(), names.map(name => name + '.webp'));
  for (const name of names) {
    const page = name === 'devices' ? 'downloads/index.html' : name === 'hero' ? 'product/index.html' : 'index.html';
    const original = await readFile(path.join(directory, name + '.webp'));
    const image = tags(htmlPages.get(path.join(dist, page))).find(tag =>
      tag.name === 'img' && tag.attrs.src?.includes('/_astro/' + name + '.'));
    assert.ok(image, '缺少插图：' + name);
    const asset = await resolvePublicFile(new URL(image.attrs.src, origin));
    assert.ok(asset && original.equals(await readFile(asset)), '插图与来源不符：' + name);
  }
});


test('首页沿用手册中的五层功能、详细入口和三种请求路径', () => {
  const home = htmlPages.get(path.join(dist, 'index.html'));
  const entries = tags(home);
  const inputs = name => entries.filter(tag => tag.name === 'input' && tag.attrs.name === name);
  const layerMap = htmlPages.get(path.join(dist, 'media/diagrams/capabilities.html'));
  const routes = htmlPages.get(path.join(dist, 'media/diagrams/system-architecture.html'));
  assert.deepEqual(inputs('home-layer').map(t => t.attrs.value), ['access', 'employee', 'admin', 'connect', 'platform']);
  assert.deepEqual(inputs('home-route').map(t => t.attrs.value), ['business', 'knowledge', 'panel']);
  assert.equal(entries.filter(t => 'data-motion-control' in t.attrs).length, 4);
  for (const name of ['home-layer', 'home-route']) {
    assert.equal(inputs(name).filter(t => 'checked' in t.attrs).length, 1);
    for (const {attrs} of inputs(name)) assert.ok(entries.some(t => t.attrs.id === attrs['aria-controls']));
  }
  const links = html => tags(html).filter(t => t.name === 'a' && t.attrs.href?.includes('#功能-')).map(t => t.attrs.href);
  assert.deepEqual(links(home), links(layerMap).map(hash => base + 'capabilities/' + hash));
  assert.equal(entries.filter(t => t.attrs.class === 'stratum').length, 5);
  for (const {attrs} of inputs('home-route')) {
    const heading = routes.match(new RegExp('<section class="explain-' + attrs.value + '"[^>]*><h2>([^<]+)</h2>'))[1];
    assert.ok(home.includes(heading));
  }
});

test('视频合集、独立页与首页主推片一致，影片按需加载，封面和原片完整', async () => {
  const home = tags(htmlPages.get(path.join(dist, 'index.html')));
  const list = tags(htmlPages.get(path.join(dist, 'videos/index.html')));
  const links = list.filter(tag => tag.name === 'a' && 'data-terms' in tag.attrs && /^\/hive\/videos\/[\w-]+\/$/.test(tag.attrs.href));
  assert.ok(links.length > 0);
  const paths = links.map(tag => tag.attrs.href);
  const picks = home.filter(tag => 'data-watch' in tag.attrs);
  assert.equal(picks[0].attrs.href, paths[0]);
  assert.deepEqual(paths, films.map(film => base + 'videos/' + film.slug + '/'));
  const featured = home.filter(t => t.attrs['data-preview']).map(t => t.attrs.href);
  assert.deepEqual(featured, ['city-lighting', 'knowledge', 'schedules', 'usage-budget'].map(slug => base + 'videos/' + slug + '/'));
  assert.ok(!home.some(t => 'data-topic' in t.attrs), '首页只保留精选，分类集中在影片库');
  assert.equal(picks.filter(a => a.attrs.href === base + 'videos/work-orders/').length, 1);
  for (const page of [home, list]) {
    const nav = page.find(t => t.attrs.class === 'film-nav');
    assert.equal(nav.attrs.href, base + 'videos/');
  }
  const jumps = list.filter(t => 'data-chapter-start' in t.attrs);
  assert.deepEqual(jumps.map(t => t.attrs.href),
    films.flatMap((film, i) => film.chapters.map(chapter => paths[i] + '?t=' + chapter.start)));
  assert.ok(jumps.every(t => t.attrs['aria-haspopup'] === 'dialog' && t.attrs['data-chapter-start'] === t.attrs.href.split('?t=')[1]));
  assert.equal(new Set(jumps.map(t => t.attrs.id)).size, jumps.length);
  assert.ok(links.every(link => 'data-watch' in link.attrs && link.attrs['aria-haspopup'] === 'dialog'));
  for (const page of [home, list, tags(htmlPages.get(path.join(dist, 'product/index.html')))]) {
    assert.equal(page.filter(t => t.name === 'dialog' && 'data-player' in t.attrs).length, 1);
    const data = page.filter(t => 'data-film-info' in t.attrs);
    assert.deepEqual(data.map(t => t.attrs['data-page']), paths);
    for (const {attrs} of page.filter(t => 'data-watch' in t.attrs)) {
      const pagePath = attrs.href.split('?')[0];
      assert.ok(paths.includes(pagePath));
      assert.equal(attrs['data-source'], base + 'films/' + pagePath.split('/').at(-2) + '.mp4');
    }
  }
  const previews = list.filter(t => t.attrs['data-preview']);
  const files = (await readdir(path.join(root, 'public/media/previews'))).filter(file => file.endsWith('.mp4'));
  assert.equal(previews.length, files.length);
  const clips = await verifyFilmClips(dist);
  assert.deepEqual(clips, new Set(['/media/telchina/rain.mp4', ...files.map(file => '/media/previews/' + file)]));
  for (const { attrs } of previews) {
    const file = attrs.href.split('/').at(-2) + '.mp4';
    assert.ok(files.includes(file));
    assert.equal(attrs['data-preview'], base + 'media/previews/' + file);
    const preview = await readFile(routeFile(attrs['data-preview']));
    assert.ok(preview.length < 250000 && preview.indexOf('moov') > 0 && preview.indexOf('moov') < preview.indexOf('mdat'));
    assert.ok(preview.includes('vide') && !preview.includes('soun'), '预览没有音轨');
  }
  const hero = home.find(t => t.attrs.class === 'hero-visual');
  assert.ok(hero?.attrs.src.includes('/_astro/hive-glass.'));
  const heroAsset = await readFile(routeFile(hero.attrs.src));
  assert.ok(heroAsset.length < 200000 && heroAsset.equals(await readFile(path.join(root,'src/assets/scenes/hive-glass.webp'))));
  const order = ['films', 'handover', 'layers', 'examples', 'routes', 'learn-title', 'faq-heading', 'telchina'].map(id => home.findIndex(tag => tag.attrs.id === id));
  assert.ok(order.every((i, n) => i >= 0 && (!n || i > order[n - 1])), '影片、交班、功能图、工作台实景、访问路径和指南依次展示');
  assert.equal(home[order[6]].attrs.href, base + 'docs/product/faq/');
  assert.equal(home.filter(tag => 'data-ticket' in tag.attrs).length, 6);
  assert.deepEqual(home.filter(tag => 'data-result' in tag.attrs).map(tag => tag.attrs['data-result']), ['LD-103','LD-107','LD-110']);
  const [rain] = home.filter(tag => tag.name === 'video' && 'data-rain' in tag.attrs);
  assert.equal(rain.attrs['data-rain'], base + 'media/telchina/rain.mp4');
  assert.equal(rain.attrs.preload, 'none');
  assert.ok(!('src' in rain.attrs || 'autoplay' in rain.attrs));
  assert.ok(['loop', 'muted', 'playsinline'].every(key => key in rain.attrs));
  const loop = await readFile(routeFile(rain.attrs['data-rain']));
  assert.ok(loop.length < 1_000_000 && loop.indexOf('moov') > 0 && loop.indexOf('moov') < loop.indexOf('mdat'));
  const modal = home.filter(tag => tag.name === 'dialog' && 'data-player' in tag.attrs);
  assert.equal(modal.length, 1);
  const originals = (await readdir(path.join(root, 'public/films'))).filter(name => name.endsWith('.mp4')).sort();
  assert.deepEqual(originals, paths.map(href => href.split('/').at(-2) + '.mp4').sort());
  for (const [index, href] of paths.entries()) {
    const slug = href.split('/').at(-2);
    const page = tags(htmlPages.get(routeFile(href + 'index.html')));
    const captions = base + 'captions/' + slug + '.vtt';
    const track = page.find(tag => tag.name === 'track').attrs;
    assert.equal(track.kind, 'captions');
    assert.equal(track.srclang, 'zh-CN');
    assert.equal(track.src, captions);
    assert.ok(page.some(tag => tag.name === 'a' && tag.attrs.href === captions && 'download' in tag.attrs));
    assert.ok(page.some(tag => 'data-cue' in tag.attrs));
    const recommendation = page.filter(tag => 'data-stories' in tag.attrs);
    const cityStory = ['city-lighting','wecom-water'].includes(slug);
    assert.equal(recommendation.length, cityStory ? 1 : 0);
    if (cityStory) {
      assert.ok('hidden' in recommendation[0].attrs);
      assert.ok(page.some(t => t.attrs.href === base + 'videos/city-as-usual/'));
    }
    const related = page.filter(tag => tag.name === 'a' && paths.includes(tag.attrs.href) && !('data-source' in tag.attrs));
    assert.equal(related.length, 3);
    assert.equal(new Set(related.map(tag => tag.attrs.href)).size, 3);
    assert.ok(related.every(tag => tag.attrs.href !== href));
    const guide = page.find(tag => tag.name === 'a' && tag.attrs.class === 'guide').attrs.href;
    if (slug === 'city-as-usual' || slug === 'city-lighting') {
      assert.ok(related.some(tag => tag.attrs.href === base + 'videos/xihe/'));
    }
    if (slug === 'xihe') {
      assert.ok(home.some(t => t.attrs.href === href));
      assert.ok(related.some(t => t.attrs.href === base + 'videos/city-as-usual/'));
    }
    if (slug === 'city-as-usual' || slug === 'xihe') assert.equal(guide, 'https://www.telchina.com.cn/gywm');
    else assert.ok(guide.startsWith(base+'docs/') && guide.endsWith('?from=' + slug));
    const source = base + 'films/' + slug + '.mp4';
    if (index === 0) assert.equal(modal[0].attrs['data-file'], source);
    assert.equal(page.find(tag => 'data-player' in tag.attrs).attrs['data-file'], source);
    const original = await readFile(path.join(root, 'public/films', slug + '.mp4'));
    assert.ok(original.equals(await readFile(routeFile(source))), slug + '原片未完整复制');
    assert.equal(original.toString('ascii', 4, 8), 'ftyp');
    assert.ok(original.indexOf('moov') > 0 && original.indexOf('moov') < original.indexOf('mdat'), 'MP4索引应位于视频内容前');
    const poster = new URL(page.find(tag => tag.attrs.property === 'og:image').attrs.content);
    assert.equal(poster.origin, origin);
    assert.ok(page.some(tag => tag.name === 'img' && tag.attrs.src === poster.pathname));
    const cover = await readFile(routeFile(poster.pathname));
    assert.ok(cover.length < 100_000, '视频封面需小于100KB');
    assert.ok(cover.equals(await readFile(path.join(root, 'src/assets/videos', slug + '.webp'))));
    const starts = page.filter(tag => 'data-start' in tag.attrs).map(tag => Number(tag.attrs['data-start']));
    assert.equal(starts[0], 0);
    assert.ok(starts.every((start, i) => !i || start > starts[i - 1]));
    for (const elements of [home, list, page]) {
      const videos = elements.filter(tag => tag.name === 'video' && tag !== rain);
      assert.equal(videos.length, 1);
      const attrs = videos[0].attrs;
      assert.ok('controls' in attrs && 'playsinline' in attrs);
      assert.equal(attrs.preload, 'none');
      assert.ok(!('src' in attrs || 'autoplay' in attrs));
      assert.ok(!elements.some(tag => tag.name === 'source' || (tag.name === 'link' && tag.attrs.as === 'video')));
    }
  }
});

test('视频片单按分类连续展示，编号唯一，全部章节均可从页面找到', async () => {
  const catalog = JSON.parse(await readFile(path.join(root, 'src/lib/films.json'), 'utf8'));
  const groups = [...new Set(catalog.map(f => f.category))];
  assert.deepEqual(groups, ['产品介绍', '业务场景', '核心能力', '企业管理', '关于泰华智慧']);
  assert.deepEqual(groups.flatMap(label => catalog.filter(f => f.category === label)), catalog);
  assert.equal(new Set(catalog.map(f => f.num)).size, catalog.length);
  const list = tags(htmlPages.get(path.join(dist, 'videos/index.html')));
  const anchors = list.filter(t => t.name === 'a' && t.attrs.href?.startsWith('#collection-'));
  assert.equal(anchors.length, groups.length);
  for (const a of anchors) assert.ok(list.some(t => t.attrs.id === a.attrs.href.slice(1)));
  for (const film of catalog) {
    const page = tags(htmlPages.get(path.join(dist, 'videos', film.slug, 'index.html')));
    assert.deepEqual(page.filter(t => 'data-start' in t.attrs).map(t => Number(t.attrs['data-start'])),
      film.chapters.map(c => c.start));
  }
});

test('手册使用统一翻页，首页、页脚和影片给出对应的下一步', () => {
  const home = htmlPages.get(path.join(dist, 'index.html'));
  assert.doesNotMatch(home, /busuanzi|全站访客|全站浏览/);
  const hero = home.match(/<div class="hero-actions"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.deepEqual(tags(hero).filter(t => t.name === 'a').map(t => t.attrs.href),
    ['videos/meet-hive/', 'enterprise/', 'docs/product/get-started/'].map(p => base + p));
  for (const doc of documents.filter(doc => doc.section === 'employee')) {
    assert.doesNotMatch(doc.body, /\[(下一章|继续学习)|重拍步骤见维护说明/);
  }
  for (const file of ['index.html','videos/work-orders/index.html','docs/product/get-started/index.html']) {
    const body = htmlPages.get(path.join(dist, file)).match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
    assert.ok(tags(body).some(t => t.attrs.href === base + 'practice/'), file + '缺少练习入口');
  }
});

test('六项练习使用模拟资料，不索要凭据。保留原始登记、核对方向和待查状态', async () => {
  const load = file => readFile(path.join(dist,file),'utf8');
  const weeklyFile = await load('practice/weekly-report.htm');
  assert.match(weeklyFile, /^<!doctype html>/i);
  assert.match(weeklyFile, /@media print/);
  assert.match(weeklyFile, /模拟数据/);
  assert.doesNotMatch(weeklyFile, /下班前/);
  assert.doesNotMatch(weeklyFile, /<script|<iframe/i);
  assert.equal(weeklyFile.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g).length, 12);
  assert.equal(weeklyFile.match(/<li>/g).length, 3);
  const workbook = await readFile(path.join(dist,'practice/reconciliation.xlsx'));
  for (const file of ['xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) {
    assert.ok(workbook.includes(Buffer.from(file)));
  }
  const hub = await load('demo/index.html');
  const banner = tags(hub.match(/<header class="welcome"[^>]*>([\s\S]*?)<\/header>/)[1]).find(t => t.name === 'img');
  assert.ok(banner?.attrs.src.includes('/_astro/demo-streetlights.'), '在线体验使用独立的路灯街景横幅');
  const bannerAsset = await readFile(routeFile(banner.attrs.src));
  assert.ok(bannerAsset.length < 200000 && !bannerAsset.equals(await readFile(path.join(root,'src/assets/scenes/hive-glass.webp'))));
  const cards = tags(hub).filter(t => 'data-case' in t.attrs);
  assert.deepEqual(cards.map(t => t.attrs['data-case']), Object.keys(sceneNames));
  assert.match(hub,/通用办公[\s\S]*智慧照明/);
  assert.match(hub,/登录工作台需连接公司内网/);
  assert.doesNotMatch(hub, /<form\b|type="password"|<iframe\b|内部演示|自助体验|data-trial|data-presenter|申请体验账号/);
  for (const [file, key] of trialPaths) {
    const target = base + file.replace('index.html', '');
    assert.equal(cards.find(t => t.attrs['data-case'] === key).attrs.href, target);
    assert.ok(hub.includes(sceneNames[key]));
    const page = await load(file);
    assert.match(page,/data-trial[^>]*>\s*进入工作台/);
    assert.doesNotMatch(page,/获取体验账号|提示连接业务系统/);
    const prompts = JSON.parse(await readFile('src/lib/trial-questions.json','utf8'));
    assert.equal(page.match(/<p[^>]*data-practice-prompt[^>]*>(.*?)<\/p>/)[1], prompts[key]);
    assert.match(page,/仅限公司内网[\s\S]*同账号使用者可见/);
    assert.match(page, /data-copy-prompt/);
    assert.match(page, /data-image-zoom/);
    assert.match(page, /再问一句/);
    if (key === 'owner') assert.match(page, /用户主目录[\s\S]*180字以内[\s\S]*另存一份修订稿/);
    if (key === 'night') assert.match(page, /滨江路101至124号[\s\S]*两晚均未亮的灯杆全域共13盏[\s\S]*早班巡查建议/);
    if (key === 'repair') assert.match(page, /松林路18号[\s\S]*松林路19号[\s\S]*暂不能结案[\s\S]*不应直接判为逾期/);
    if (key === 'night') assert.match(prompts[key], /两晚灯杆采样\.csv.*连续两晚未亮.*体验成果/);
    if (key === 'repair') assert.match(prompts[key], /原报修登记\.csv.*夜间复测.*跟进清单.*不用新建文件/);
    if (['orders', 'reconcile', 'energy'].includes(key)) assert.match(page, /预览区的“下载”/);
    assert.doesNotMatch(page, /<details[^>]+open[^>]*data-report|<form\b|type="password"|<iframe\b/);
    if (!['orders','reconcile'].includes(key)) {
      assert.ok(page.match(/<p[^>]*data-practice-prompt[^>]*>(.*?)<\/p>/)[1].startsWith('【在线体验·' + sceneNames[key] + '】'));
      if (['owner','night','energy'].includes(key)) assert.match(page,/个人目录“体验成果”/);
      assert.match(page,/查看参考结果/);
      assert.doesNotMatch(page,/data-download-sample/);
    }
  }
  for (const [film,key] of [['city-lighting','night'], ['knowledge','repair'], ['energy-board','energy']]) {
    assert.ok((await load('videos/' + film + '/index.html')).includes('href="' + base + 'practice/' + key + '/"'));
  }
  const compare = await load('practice/reconcile/index.html');
  const [orders, receipts] = await Promise.all(['purchase','receipts'].map(async id =>
    (await load('practice/' + id + '.csv')).trim().split(/\r?\n/).slice(1).map(row => row.split(','))));
  assert.equal(orders.length,3);
  assert.equal(receipts.filter(r=>r[0]==='R21').length,2);
  for (const [id,name,units] of orders) {
    const n = receipts.filter(r=>r[1]===id).reduce((total,r)=>total+Number(r[3]),0);
    const delta=n-Number(units);
    const change=(delta>0?'+':'−')+Math.abs(delta);
    const row = compare.match(/<tr>[\s\S]*?<\/tr>/g)?.find(entry => entry.includes('<td>'+id+'</td>'));
    assert.ok(row, id);
    assert.deepEqual(Array.from(row.matchAll(/<td\b[^>]*>([^<]+)<\/td>/g), cell => cell[1]),
      [id, name, units, String(n), change]);
  }
  assert.match(hub,/联系泰华智慧/);
  assert.match(compare,/<summary\b[^>]*>查看参考对账稿/);
  assert.match(compare,/不要替我补猜到货情况/);
  assert.match(compare,/两行都保留待核/);
  assert.match(compare,/不能确认货物全部到齐/);
  const weekly = await load('practice/index.html');
  assert.match(weekly, /另存为“工单周报\.html”/);
  assert.match(compare,/采购对账\.xlsx/);
  assert.match(weekly, /未标具体杆号/);
  assert.match(weekly, /原表未记录具体处置方案/);
  assert.doesNotMatch(weekly, /读原片参考稿时请留意/);
  assert.doesNotMatch(compare, /读原片参考稿时请留意/);
});
