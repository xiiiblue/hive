// 静态网站浏览器验证。运行方法见docs/内容维护.md。
import { checkJourneys } from './check-journeys.mjs';
import { checkPractice } from './check-practice.mjs';
import { checkHomeMotion } from './check-home-motion.mjs';
import { checkVideo } from './check-video.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const playwrightPath = process.env.HIVE_SITE_PLAYWRIGHT;
const chromePath = process.env.HIVE_SITE_CHROME;
if (!playwrightPath || !chromePath) {
  throw new Error('请设置HIVE_SITE_PLAYWRIGHT和HIVE_SITE_CHROME，分别指向Playwright模块和Chrome可执行文件。');
}
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const origin = process.env.HIVE_SITE_PREVIEW ?? 'http://127.0.0.1:4328';
const output = resolve('.verification');
const errors = [];
const requests = [];
const checks = [];
const filmPages = (await readdir('dist/videos', { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(entry => ['/videos/' + entry.name + '/', 'film-' + entry.name]);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1050 },
  locale: 'zh-CN',
  reducedMotion: 'reduce',
  colorScheme: 'light',
});
const page = await context.newPage();
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => {
  if (response.status() >= 400) requests.push({ status: response.status(), url: response.url() });
});

async function shot(name) {
  await page.screenshot({ path: resolve(output, name + '-viewport.png'), fullPage: false, animations: 'disabled' });
  await page.screenshot({ path: resolve(output, name + '.png'), fullPage: true, animations: 'disabled' });
}

async function go(path) {
  const response = await page.goto(origin + '/hive' + path, { waitUntil: 'networkidle' });
  assert(response?.ok(), '可以打开：' + path);
  await page.locator('main h1').first().waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面无横向溢出：' + path);
}

async function checkPlainSides(locator) {
  const { left, right, shadow } = await locator.first().evaluate(element => {
    const style = getComputedStyle(element);
    return { left: style.borderLeft, right: style.borderRight, shadow: style.boxShadow };
  });
  assert.equal(left, right, locator + '两侧边框应一致');
  assert(!shadow.includes('inset'), locator + '不使用内阴影标记选中项或引用');
}

async function checkArchitecture() {
  const map = page.locator('.system-atlas');
  assert.equal(await map.locator('.atlas-title').evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
  for (const key of ['run', 'model', 'knowledge', 'business', 'panel', 'pulse', 'all']) {
    const radio = map.locator('input[value="' + key + '"]');
    await radio.locator('+ span').click();
    assert(await radio.isChecked());
    assert(await page.locator('#layer-panel-' + key).isVisible());
    assert.equal(await map.locator('.route-explanation section:visible').count(), 1);
    assert.equal(await map.locator('.pulse-flow').isVisible(), key === 'pulse' || key === 'all');
    assert.equal(await map.locator('.atlas-flow').isVisible(), key !== 'pulse');
    const path = {model: '.to-model', knowledge: '.to-knowledge', business: '.to-business', panel: '.flow-bypass'}[key];
    if (path) {
      assert.equal(await map.locator(path).evaluate(el => getComputedStyle(el).opacity), '1', '选中的路径应清晰可见');
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
}

async function openDirectory() {
  const diagram = page.locator('main .capabilities-sheet');
  assert.equal(await page.locator('iframe, .doc-sidebar, .doc-toc').count(), 0);
  assert.equal(await page.locator('main h1').count(), 1);
  assert.equal(await page.locator('.desktop-nav a[aria-current=page]').textContent(), '功能目录');
  assert(await diagram.evaluate(node => getComputedStyle(node).backgroundColor === getComputedStyle(document.body).backgroundColor),
    '功能页沿用官网底色');
  const title = diagram.locator('.page-intro h1');
  const figure = diagram.locator('.architecture');
  assert(Math.abs((await title.boundingBox()).x - (await figure.boundingBox()).x) < 1,
    '功能页标题与功能架构图共用内容边距');
  assert.deepEqual(await diagram.locator('.architecture > .layer > h2 label > span').allTextContents(), [
    '使用入口', '员工应用', '企业管理', '系统接入', '平台支撑',
  ]);
  for (const name of ['使用入口','企业管理','系统接入','平台支撑','员工应用']) {
    await figure.locator('.layer-label span').filter({ hasText: name }).click();
    assert(await figure.getByRole('radio', { name, exact: true }).isChecked());
    assert.equal(await figure.locator('.module:visible').count(), 1);
    assert.equal(await figure.locator('.module:visible h3').evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
    const example = figure.locator('.module:visible details').first();
    await example.locator('summary').click();
    assert(await example.locator('p').isVisible());
    await example.locator('summary').click();
  }
  const query = diagram.getByRole('searchbox', { name: '按关键词搜索' });
  const role = diagram.getByRole('combobox', { name: '按角色筛选' });
  await query.waitFor();
  const all = await diagram.locator('.entry:visible').count();
  await query.fill('HivePulse');
  const monitor = diagram.locator('.entry:visible');
  assert.equal(await monitor.count(), 1);
  await monitor.locator('summary').click();
  assert.equal(await monitor.locator('a').getAttribute('href'), 'https://www.bluexiii.com/hive/docs/architecture/hive-pulse/');
  await monitor.locator('summary').click();
  await query.fill('知识库');
  await role.selectOption('admin');
  const matches = diagram.locator('.entry:visible');
  const count = await matches.count();
  assert(count > 0 && count < all);
  assert.equal(await matches.locator('xpath=self::li[contains(@data-roles, "admin")]').count(), count);
  assert.match(await diagram.getByRole('status').textContent(), /显示\d+项功能/);
  await diagram.locator('.capability-guide a').first().click();
  await page.waitForURL('**/docs/employee/02-conversations/');
  await page.goBack();
  await page.waitForFunction(expected => document.querySelectorAll('.entry:not([hidden])').length === expected, count);
  assert.equal(await query.inputValue(), '知识库');
  assert.equal(await role.inputValue(), 'admin');
  await diagram.getByRole('button', { name: '清除筛选' }).click();
  assert.equal(await query.inputValue(), '');
  assert.equal(await role.inputValue(), '');
  assert.equal(await matches.count(), all);
  const guide = diagram.getByRole('region', { name: '按任务查操作手册' });
  assert.deepEqual(await guide.getByRole('heading', { level: 3 }).allTextContents(), ['员工工作台', '管理员控制台', '开发对接']);
  const catalog = await diagram.locator('.catalog').boundingBox();
  const lastGroup = await diagram.locator('.catalog .bucket:visible').last().boundingBox();
  const guideBounds = await guide.boundingBox();
  assert(Math.abs(catalog.x - guideBounds.x) < 1 && Math.abs(catalog.width - guideBounds.width) < 1, '功能目录和手册入口左右对齐');
  assert(Math.abs(catalog.width - lastGroup.width) < 1, '最后一组功能铺满整行');
  await diagram.getByRole('link', { name: '查找详细功能' }).click();
  assert.equal(new URL(page.url()).hash, '#features');
  await diagram.getByRole('link', { name: '返回页首' }).click();
  assert.equal(new URL(page.url()).hash, '#top');
  const noOverflow = await query.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert(noOverflow, '功能目录宽度随阅读区适配');
  await page.emulateMedia({ media: 'print' });
  assert(await figure.isVisible());
  assert.equal(await figure.locator('.module:visible').count(), 5, '打印时五层同时可读');
  assert.equal(await diagram.locator('.diagram-actions').isVisible(), false);
  assert.equal(await query.isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
}

try {
  for (const [path, name] of [
    ['/', 'home'], ['/product/', 'product'], ['/architecture/', 'architecture'],
    ['/handbooks/', 'handbooks'], ['/developers/', 'developers'], ['/docs/', 'docs'],
    ['/downloads/', 'downloads'], ['/library/', 'library'], ['/enterprise/', 'enterprise'], ['/practice/', 'practice'], ['/demo/', 'demo'], ['/practice/reconcile/', 'reconcile-practice'], ['/videos/', 'videos'], ...filmPages,
    ['/docs/employee/02-conversations/', 'employee'], ['/docs/admin/overview/', 'admin'],
    ['/docs/developers/open-api/', 'api'], ['/capabilities/', 'capabilities'],
  ]) {
    await go(path);
    await shot(name + '-desktop');
    if (path === '/') await checkPlainSides(page.locator('.work-copy blockquote'));
    if (path === '/practice/') await checkPlainSides(page.locator('.request'));
    for (const width of [320, 768, 961, 1151]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        width + 'px下无横向滚动：' + path);
    }
    await page.setViewportSize({ width: 1440, height: 1050 });

  }
  await openDirectory();
  await page.goto(origin + '/hive/docs/product/capabilities/?from=bookmark#features');
  await page.waitForURL('**/hive/capabilities/?from=bookmark#features');
  await page.locator('#features:target').waitFor();
  checks.push('桌面首页、手册、文档、架构、开发对接与功能目录');
  await go('/product/');
  const desktopNav = page.getByRole('navigation', { name: '主导航' });
  assert.deepEqual(await desktopNav.locator('summary,.film-nav,.trial-nav').evaluateAll(nodes =>
    nodes.map(node => node.textContent.trim())), ['产品', '影片', '文档', '在线体验']);
  const productMenu = desktopNav.locator('summary').first();
  const docsMenu = desktopNav.locator('summary').last();
  const overview = desktopNav.getByRole('link', { name: '产品概览' });
  const deployment = desktopNav.getByRole('link', { name: '企业部署' });
  const docCenter = desktopNav.getByRole('link', { name: '文档中心' });
  await productMenu.hover();
  await overview.waitFor();
  const titleBox = await productMenu.boundingBox();
  const panelBox = await desktopNav.locator('.nav-panel:visible').boundingBox();
  const bridgeY = (titleBox.y + titleBox.height + panelBox.y) / 2;
  await page.mouse.move(titleBox.x + titleBox.width / 2, bridgeY);
  assert(await desktopNav.locator('.nav-group[open]:hover').count(), '标题与下拉框之间可连续滑入');
  await deployment.hover();
  const currentBox = await overview.boundingBox();
  const hoveredBox = await deployment.boundingBox();
  assert(hoveredBox.y - currentBox.y - currentBox.height >= 4, '当前页面和悬停项的高亮之间留有空隙');
  await page.screenshot({ path: resolve(output, 'nav-hover.png'), clip: {
    x: panelBox.x - 20, y: 0, width: panelBox.width + 40, height: panelBox.y + panelBox.height + 24,
  } });
  await docsMenu.hover();
  await docCenter.waitFor();
  assert(!await overview.isVisible(), '悬停文档时收起产品');
  await desktopNav.locator('.trial-nav').hover();
  await docCenter.waitFor({ state: 'hidden', timeout: 2000 });
  await productMenu.click();
  assert(await desktopNav.getByRole('link', { name: '功能目录' }).isVisible());
  await page.keyboard.press('Escape');
  assert(!await desktopNav.getByRole('link', { name: '功能目录' }).isVisible());
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert(await overview.evaluate(link => link === document.activeElement));
  await page.keyboard.press('Escape');
  assert(await productMenu.evaluate(summary => summary === document.activeElement));
  await desktopNav.locator('.film-nav').hover();
  await productMenu.hover();
  await overview.waitFor();
  await desktopNav.locator('.film-nav').hover();
  await overview.waitFor({ state: 'hidden', timeout: 2000 });
  checks.push('主导航悬停展开、连续滑入、高亮间距、切换与移出收起、点击和键盘操作');
  assert.equal(await desktopNav.locator('[aria-current=page]').textContent(), '产品概览');
  await desktopNav.getByRole('link', { name: '下载客户端', exact: true }).click();
  await page.waitForURL(origin + '/hive/downloads/');
  assert.equal((await desktopNav.locator('[aria-current=page]').textContent()).trim(), '下载客户端');
  assert.equal(await page.getByRole('link', { name: '查看iOS项目' }).getAttribute('href'), 'https://github.com/xiiiblue/hive-ios');
  assert(await page.getByText('iOS暂无公开安装包', { exact: true }).isVisible());
  assert(await page.getByRole('link', { name: '网页版登录指南' }).isVisible());
  assert.match(await page.locator('#download-note').textContent(), /GitHub.*Assets/);
  for (const [id, repo] of [['desktop', 'hive-desktop'], ['android', 'hive-android'], ['bridge', 'hive-bridge']]) {
    assert.equal(await page.locator('#' + id + ' .button').getAttribute('href'), 'https://github.com/xiiiblue/' + repo + '/releases/latest');
  }
  for (const [device, expected] of [['Android', 'android'], ['iPhone', 'ios'], ['Macintosh', 'ios'], ['Windows NT', 'desktop']]) {
    // iPad的桌面模式呈现Macintosh标识，同时支持多点触控。
    const client = await browser.newPage({
      viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (' + device + ')', hasTouch: true,
    });
    try {
      if (device === 'Macintosh') {
        await client.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }));
      }
      await client.goto(origin + '/hive/downloads/');
      assert.equal(await client.locator('.downloads-grid article').count(), 4);
      const first = client.locator('.downloads-grid article').first();
      assert.equal(await first.getAttribute('id'), expected);
      assert(await first.getByText('当前设备').isVisible());
      assert(await first.locator('.button').evaluate(link => link.getBoundingClientRect().bottom <= innerHeight));
      if (expected === 'ios') assert.equal(await first.locator('.button').getAttribute('href'), '/hive/docs/employee/01-start/#在手机上使用工作台');
    } finally {
      await client.close();
    }
  }
  await desktopNav.locator('summary').last().click();
  await desktopNav.getByRole('link', { name: '研发实践', exact: true }).click();
  await page.waitForURL(origin + '/hive/library/');
  assert.equal(await desktopNav.locator('[aria-current=page]').textContent(), '研发实践');
  assert.equal(await page.getByRole('main').getByRole('link', { name: /查看ACDL手册/ }).getAttribute('href'), 'https://www.bluexiii.com/acdl/');
  assert.equal(await page.getByRole('main').getByRole('link', { name: /查看HiveFlow案例/ }).getAttribute('href'), 'https://www.bluexiii.com/flow/');
  for (const [name, path] of [['HiveFDE', 'fde'], ['HiveLaunch', 'launch']]) {
    const href = 'https://www.bluexiii.com/' + path + '/';
    assert.equal(await page.locator('main .practice-projects a').filter({ hasText: name }).getAttribute('href'), href);
    assert.equal(await page.locator('footer').getByRole('link', { name, exact: true }).getAttribute('href'), href);
  }
  const pulse = page.locator('.pulse-sample');
  await pulse.getByText('切换后', { exact: true }).click();
  assert(await pulse.getByText('无需补发').isVisible());
  assert(await pulse.getByText('已告警').isVisible());
  await pulse.getByText('切换中', { exact: true }).click();
  assert(await pulse.getByText('暂缓提醒').isVisible());
  const desktopHome = page.getByRole('link', { name: 'HiveOS蜂巢首页', exact: true });
  await desktopHome.click();
  await page.waitForURL(origin + '/hive/');
  assert.equal(await desktopHome.getAttribute('aria-current'), 'page');
  assert(await page.locator('#examples').isVisible(), '工作台实景无需展开');
  assert.equal(await page.getByRole('tablist', { name: '工作场景' }).getAttribute('aria-orientation'), 'horizontal');
  await page.getByRole('tab', { name: '复用文件' }).click();
  assert(await page.locator('#example-files').isVisible());
  await page.keyboard.press('ArrowRight');
  assert(await page.locator('#example-panels').isVisible());
  await go('/architecture/');
  await checkArchitecture();
  checks.push('首页场景和架构职责切换');

  await go('/');
  await page.getByRole('button', { name: '搜索全站' }).click();
  const search = page.getByRole('searchbox', { name: '搜索全站' });
  await search.fill('绑定');
  await page.locator('.search-result').first().waitFor();
  await shot('search-results');
  assert(await page.locator('.search-result').count() > 3);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.search-result.is-selected').count(), 1);
  await checkPlainSides(page.locator('.search-result.is-selected'));
  await search.fill('不存在的蜂巢检索词ZZZZ');
  await page.locator('.search-empty strong').getByText('没有找到相关内容', {exact:true}).waitFor();
  for (const [term, path] of [
    ['HivePulse', 'docs/architecture/hive-pulse/'],
    ['下载客户端', 'downloads/'], ['快速开始', 'docs/product/get-started/'], ['架构图', 'architecture/'],
    ['功能目录', 'capabilities/'], ['企业部署', 'enterprise/'], ['工单练习', 'practice/'],
    ['HiveDesktop', 'downloads/#desktop'], ['Android', 'downloads/#android'], ['安卓', 'downloads/#android'],
    ['HiveMobile', 'downloads/#android'], ['安卓下载', 'downloads/#android'], ['iOS', 'downloads/#ios'], ['HiveBridge', 'downloads/#bridge'],
    ['从工单到周报', 'videos/work-orders/'], ['核对原表', 'videos/work-orders/?t=51'],
    ['工单周报助手', 'videos/work-orders/?t=78'], ['全景和近景', 'videos/knowledge/?t=99'],
  ]) {
    await search.fill(term);
    assert.equal(await page.locator('.search-result').first().getAttribute('href'), '/hive/' + path, term);
  }
  await search.fill('企微');
  assert(await page.locator('.search-result[href="/hive/videos/wecom-water/"]').isVisible());
  await search.fill('api_base_url');
  assert(await page.locator('.search-result mark').filter({ hasText: /^api_base_url$/ }).count() > 0);
  await search.fill('刚才那个会话为什么报错了');
  await page.locator('.search-result[href="/hive/docs/tutorials/ask-hive/"]').waitFor();
  await search.fill('积水 上报');
  const filmResult = page.locator('.search-result[href="/hive/videos/wecom-water/?t=74"]');
  await filmResult.waitFor();
  assert.equal(await filmResult.locator('.search-result-group').textContent(), '影片');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#site-search').isVisible(), false);
  await page.keyboard.press('Meta+k');
  await page.locator('#site-search').waitFor();
  await search.fill('Idempotency-Key');
  await page.locator('.search-result').first().waitFor();
  await search.fill('核对原表');
  await search.press('ArrowDown');
  assert.match(await page.locator('#search-selection').textContent(), /从工单到周报/);
  await search.press('Enter');
  await page.waitForURL(origin + '/hive/videos/work-orders/?t=51');
  await page.locator('.chapters [data-start="51"][aria-current]').first().waitFor();
  checks.push('搜索站点、平台、字幕和文档，验证无结果、快捷键与影片章节定位');

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await go('/docs/#tutorials');
    await page.locator('#tutorials .entry[href$="/chat-learning/"]').click();
    const guide = page.locator('[data-learning-guide]');
    const choices = guide.locator('table').first().getByRole('link');
    assert.equal(await choices.count(), 9);
    assert.equal(await guide.locator('blockquote button').count(), 8);
    assert(await guide.locator('table').evaluateAll(tables => tables.every(t => t.scrollWidth <= t.clientWidth + 1)));
    await guide.getByRole('link', { name: '使用经验', exact: true }).click();
    await guide.locator('h3:target').waitFor();
    assert.equal(await guide.locator('h3:target').textContent(), '给只读技能保存使用经验');
    await guide.locator('img[src$="/04-learn-save.png"]').click();
    await page.locator('#image-lightbox').waitFor();
    assert.match(await page.locator('#lightbox-image').getAttribute('src'), /04-learn-save\.png$/);
    await page.keyboard.press('Escape');
    await page.locator('#image-lightbox').waitFor({ state: 'hidden' });
    const lesson = page.locator('[data-lesson]');
    const action = name => lesson.locator('[data-action="' + name + '"]:visible');
    const result = lesson.locator('[data-result]');
    for (let i = 0; i < 3; i++) await action('next').click();
    await lesson.locator('input[value="number"]').check();
    assert(await action('save').isDisabled());
    await lesson.locator('input[value="rule"]').check();
    await action('save').click();
    assert.equal(await result.textContent(), '5次报警，涉及3盏灯。');
    await action('inspect').click();
    assert(await lesson.locator('#tutorial-rule').isVisible());
    await checkPlainSides(lesson.locator('#tutorial-rule'));
    assert.match(await lesson.locator('#tutorial-rule').textContent(), /设备编号去重/);
    await action('scope').click();
    assert.equal(await result.textContent(), '共5次报警。');
    assert.equal(await lesson.locator('[data-load]').textContent(), '已加载我的1条经验');
    await action('switch').click();
    assert(!await lesson.locator('#tutorial-rule').isVisible());
    assert.equal(await result.textContent(), '共5次报警。');
    await action('switch').click();
    assert.equal(await result.textContent(), '5次报警，涉及3盏灯。');
    await action('reset').click();
    assert(await lesson.locator('[data-stage="0"]').isVisible());

    await go('/docs/employee/04-skills/');
    const screenshots = page.locator('.prose img[src*="/04-learn-"]');
    assert.equal(await screenshots.count(), 6);
    const saved = screenshots.nth(3);
    assert((await saved.boundingBox()).width <= 410);
    await saved.click();
    await page.locator('#image-lightbox').waitFor();
    assert.match(await page.locator('#lightbox-image').getAttribute('src'), /04-learn-saved\.png$/);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: '使用专题 · 聊天学习与经验复用' }).click();
    await page.locator('[data-learning-guide]').waitFor();

    for (const [slug, minQuotes] of [
      ['automation-and-email', 5],
      ['personal-panels', 4],
      ['knowledge-and-connectors', 6],
      ['ask-hive', 16],
    ]) {
      await go('/docs/tutorials/' + slug + '/');
      const tGuide = page.locator('[data-tutorial-guide]');
      assert(await tGuide.locator('blockquote button').count() >= minQuotes, slug + '应提供可复制提问按钮');
      assert(await tGuide.locator('table').evaluateAll(tables => tables.every(t => t.scrollWidth <= t.clientWidth + 1)), slug + '表格无横向溢出');
    }
    await go('/docs/tutorials/automation-and-email/');
    const autoDemo = page.locator('[data-automation-lesson]');
    await autoDemo.locator('input[name="auto-s0"][value="schedule"]').check();
    assert(await autoDemo.locator('[data-auto-action="next0"]').isDisabled());
    await autoDemo.locator('input[name="auto-s0"][value="email"]').check();
    await autoDemo.locator('[data-auto-action="next0"]').click();
    await autoDemo.locator('input[name="auto-s1"][value="and"]').check();
    assert(await autoDemo.locator('[data-auto-action="next1"]').isDisabled());
    await autoDemo.locator('input[name="auto-s1"][value="or"]').check();
    await autoDemo.locator('[data-auto-action="next1"]').click();
    assert.equal(await autoDemo.locator('.dryrun li').count(), 3);
    await autoDemo.locator('[data-auto-action="next2"]').click();
    await autoDemo.locator('input[name="auto-s3"][value="rebind"]').check();
    assert.match(await autoDemo.locator('[data-auto-tip="3"]').textContent(), /取消并重选|重选保存/);
    await autoDemo.locator('[data-auto-action="reset"]').click();
    assert(await autoDemo.locator('[data-auto-stage="0"]').isVisible());
  }
  checks.push('员工手册第04章的六张手机原图、保存回执放大和专题链接');
  checks.push('手机和电脑核对九项用法、页内跳转、复制入口、样表宽度和截图放大');
  checks.push('手机和电脑从使用专题进入模拟对话，辨别统计方法、换数据核对、临时改要求、停用和恢复');
  checks.push('手机和电脑核对新增三篇P0专题的表格适配、复制按钮及自动化试判演练');
  await page.setViewportSize({ width: 1440, height: 1050 });

  await go('/docs/product/scenarios/');
  const selected = page.locator('.sidebar-section a[aria-current="page"]');
  await checkPlainSides(selected);
  await checkPlainSides(page.locator('.doc-toc nav'));
  await checkPlainSides(page.locator('.prose blockquote'));
  const padding = await page.locator('.sidebar-section[open] nav a').evaluateAll(links =>
    links.map(link => getComputedStyle(link).paddingInlineStart));
  assert(padding.length > 1 && new Set(padding).size === 1, '当前章节与其他章节的文字对齐');
  checks.push('章节、搜索、引用、上手练习和使用经验均不显示单侧强调条');

  await go('/docs/employee/02-conversations/');
  const zoom = page.locator('[data-image-zoom]').first();
  await zoom.click();
  await page.locator('#image-lightbox').waitFor();
  assert((await page.locator('#lightbox-image').getAttribute('src'))?.includes('/hive/media/'));
  const actualSize = page.getByRole('button', { name: '原始尺寸' });
  await actualSize.click();
  assert.equal(await actualSize.getAttribute('aria-pressed'), 'true');
  await actualSize.click();
  assert.equal(await actualSize.getAttribute('aria-pressed'), 'false');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#image-lightbox').isVisible(), false);
  assert(await zoom.evaluate(node => document.activeElement === node));
  await page.locator('.doc-toc nav a').first().click();
  assert(await page.evaluate(() => location.hash.length > 0));
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.site-header').isVisible(), false);
  assert.equal(await page.locator('.doc-sidebar').isVisible(), false);
  assert(await page.locator('.doc-content').isVisible());
  await page.emulateMedia({ media: 'screen' });
  checks.push('图片适屏和原始尺寸、关闭后焦点返回、固定目录定位和打印正文');

  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 1000 });
    await go('/');
    await page.screenshot({ path: resolve(output, 'home-width-' + width + '.png'), fullPage: true, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [
    ['/', 'home'], ['/architecture/', 'architecture'], ['/handbooks/', 'handbooks'],
    ['/docs/', 'docs'], ['/product/', 'product'], ['/developers/', 'developers'],
    ['/downloads/', 'downloads'], ['/library/', 'library'], ['/enterprise/', 'enterprise'], ['/practice/', 'practice'], ['/videos/', 'videos'], ...filmPages,
    ['/docs/employee/02-conversations/', 'employee'], ['/docs/developers/identity/', 'identity'],
    ['/capabilities/', 'capabilities'],
  ]) {
    await go(path);
    await shot(name + '-mobile');
  }
  await go('/');
  assert(await page.locator('#examples').isVisible(), '工作台实景无需展开');
  assert.equal(await page.getByRole('tablist', { name: '工作场景' }).getAttribute('aria-orientation'), 'horizontal');
  await go('/architecture/');
  await checkArchitecture();
  await go('/capabilities/');
  await openDirectory();
  await go('/docs/employee/02-conversations/');
  await page.locator('.mobile-doc-nav summary').click();
  assert(await page.locator('.mobile-doc-nav a[aria-current=page]').isVisible());
  await page.locator('.mobile-doc-nav summary').click();
  await page.locator('.compact-toc summary').click();
  await page.locator('.compact-toc nav a').first().click();
  assert(await page.evaluate(() => location.hash.length > 0));
  assert.equal(await page.locator('.compact-toc').getAttribute('open'), null);
  checks.push('390px移动阅读、紧凑章节与本页目录、320/768/1024px首页、桌面和移动端目录筛选');

  await go('/product/');
  const menu = page.getByRole('button', { name: '展开导航' });
  await menu.click();
  const mobileNav = page.getByRole('navigation', { name: '手机导航' });
  assert(await mobileNav.getByRole('link', { name: '功能目录', exact: true }).isVisible());
  await mobileNav.getByRole('link', { name: '下载客户端', exact: true }).click();
  await page.waitForURL(origin + '/hive/downloads/');
  await menu.click();
  await mobileNav.getByRole('link', { name: '研发实践', exact: true }).click();
  await page.waitForURL(origin + '/hive/library/');
  await menu.click();
  const mobileHome = mobileNav.getByRole('link', { name: '首页', exact: true });
  assert.equal(await mobileHome.getAttribute('aria-current'), null);
  await mobileHome.click();
  await page.waitForURL(origin + '/hive/');
  await menu.click();
  assert.equal(await mobileHome.getAttribute('aria-current'), 'page');
  await shot('mobile-navigation');
  await page.getByRole('button', { name: '收起导航' }).click();
  await menu.click();
  await page.keyboard.press('Escape');
  assert(await menu.isVisible() && !await mobileNav.isVisible());
  checks.push('桌面与手机均可进入下载和研发实践，iOS指向项目仓库，四套方法论直达官网');
  await page.evaluate(() => localStorage.setItem('hive-site-theme', 'dark'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  assert.equal(await page.getByRole('button', { name: '切换明暗主题' }).count(), 0);
  assert.equal(await page.locator('html').evaluate(node => getComputedStyle(node).colorScheme), 'light',
    '手机在深色系统和旧主题设置下仍使用官网固定配色');
  await shot('home-mobile-fixed-palette');
  await page.setViewportSize({ width: 1440, height: 1050 });
  await go('/docs/architecture/security/');
  assert.equal(await page.getByRole('button', { name: '切换明暗主题' }).count(), 0);
  assert.equal(await page.locator('html').evaluate(node => getComputedStyle(node).colorScheme), 'light');
  await go('/capabilities/');
  assert.equal(await page.locator('.capabilities-sheet').evaluate(node => getComputedStyle(node).colorScheme), 'light');
  for (const file of ['capabilities', 'system-architecture', 'employee-digital-twin', 'workspace-continuity']) {
    await go('/media/diagrams/' + file + '.html');
    const colors = await page.locator('body').evaluate(node => {
      const style = getComputedStyle(node);
      return { scheme: style.colorScheme, background: style.backgroundColor };
    });
    assert.deepEqual(colors, {
      scheme: 'light',
      background: file === 'capabilities' ? 'rgb(242, 246, 252)' : 'rgb(234, 240, 247)',
    }, '独立打开原图时保持浅底阅读配色');
  }
  await page.emulateMedia({ colorScheme: 'light' });
  checks.push('桌面与手机返回首页、深色系统和旧设置下官网及独立架构图配色一致');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const previousScene = page.getByRole('button', { name: '上一个工作场景' });
  const nextScene = page.getByRole('button', { name: '下一个工作场景' });
  const scenePosition = page.locator('[data-tab-position]');
  const scenePhoto = page.locator('.work-panel:not([hidden]) .work-screen img');
  const sceneLayout = () => page.locator('.work-panels').evaluate(panels => {
    const screen = panels.querySelector('.work-panel:not([hidden]) .work-screen');
    return {
      height: panels.offsetHeight,
      screenTop: screen.getBoundingClientRect().top - panels.getBoundingClientRect().top,
    };
  });
  const sceneAnimation = () => scenePhoto.evaluate(node => getComputedStyle(node).animationName);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1050 });
    await go('/');
    const visual = page.locator('.hero-visual');
    assert(await visual.evaluate(image => image.complete && image.naturalWidth > 0), '首页主图已加载');
    assert.equal(await page.locator('.work-screen img[src*="/media/manuals/"]').count(), 3);
    assert.equal(await page.locator('.guides a').count(), 3);
    const bounds = await visual.boundingBox();
    const title = await page.locator('#home-title').boundingBox();
    assert(bounds.width >= width - 1 && title.y >= 0 && title.x + title.width <= width, '主图铺满，标题留在视口内');
    const action = await page.locator('.hero [data-watch]').boundingBox();
    assert(action.y + action.height < 844, '首屏能看见播放入口');
    const distances = await visual.evaluate(stage => {
      const top = stage.getBoundingClientRect().top;
      const scrollStart = window.scrollY;
      window.scrollBy(0, 280);
      return {
        page: window.scrollY - scrollStart,
        stage: top - stage.getBoundingClientRect().top,
      };
    });
    assert.equal(distances.page, 280, width + 'px宽度下立即完成普通滚动');
    assert(Math.abs(distances.stage - distances.page) < 1, '首屏插图随页面移动');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto',
      '页面采用自然滚动，独立的内容渐显不会延迟滚动');
    assert(await page.locator('#examples').isVisible(), '工作台实景无需展开');
    const initialLayout = await sceneLayout();
    await nextScene.click();
    assert(await page.locator('#example-files').isVisible(), '切换后立即显示所选场景');
    assert.equal(await scenePosition.textContent(), '2 / 3');
    assert.equal(await page.locator('#example-files').getAttribute('data-slide-from'), 'right');
    assert.equal(await sceneAnimation(), 'work-image-enter');
    assert.deepEqual(await sceneLayout(), initialLayout, '切换时截图外框和场景区域的位置稳定');
    await previousScene.click();
    assert(await page.locator('#example-report').isVisible());
    assert.equal(await page.locator('#example-report').getAttribute('data-slide-from'), 'left');
    assert.equal(await sceneAnimation(), 'work-image-enter');
    await page.locator('.supplement summary').last().click();
    assert.equal(await page.locator('.continuity-output:visible').count(), 3, '展开后展示三次对账结果');
  }
  await previousScene.click();
  assert(await page.locator('#example-panels').isVisible(), '从首项向左切换可回到末项');
  assert.equal(await scenePosition.textContent(), '3 / 3');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await nextScene.click();
  assert(await page.locator('#example-report').isVisible());
  assert.equal(await sceneAnimation(), 'none', '减少动态效果时直接换图');
  checks.push('桌面、窄窗口和手机首页的自然滚动、截图左右切换、布局稳定及减少动态效果');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await go('/');
  const showcase = page.locator('#examples');
  const demo = page.getByRole('link', { name: '场景演示' });
  const play = showcase.getByRole('button', {name: '播放轮播'});
  const pause = showcase.getByRole('button', {name: '暂停轮播'});
  assert(await showcase.isVisible(), '工作台实景直接展示');
  assert(await play.isVisible(), '主动播放前保留第一张截图');
  await demo.click();
  await page.waitForURL('**/hive/#examples');
  assert(await pause.isVisible());
  const initialBounds = await showcase.boundingBox();
  const files = showcase.getByRole('button', { name: '放大员工工作台的文件管理页面' });
  await files.waitFor({ timeout: 11000 });
  assert.deepEqual(await showcase.boundingBox(), initialBounds, '场景播放时保持尺寸和位置不变');
  await files.click();
  assert(await page.locator('#image-lightbox').isVisible());
  assert.match(await page.locator('#lightbox-image').getAttribute('src'), /07-files\.png$/);
  await page.keyboard.press('Escape');
  assert(await play.isVisible(), '查看图片时暂停轮播');
  await play.click();
  await pause.click();
  assert(await play.isVisible());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go('/');
  await demo.click();
  assert(await play.isVisible(), '减少动态效果时点击演示也不自动切换');
  assert(await page.locator('#example-report').isVisible());
  const faq = page.locator('#faq-heading');
  assert.equal(await faq.getAttribute('href'), '/hive/docs/product/faq/');
  assert.equal(await page.locator('.common-questions,.questions').count(), 0);
  await faq.click();
  await page.waitForURL('**/hive/docs/product/faq/');
  assert.equal(await page.locator('article .prose h2').count(), 5);
  assert(await page.getByRole('link', { name: '查看登录步骤' }).isVisible());
  checks.push('主动播放演示、放大暂停、减少动态效果与文档中心常见问题');

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await go('/docs/');
    await page.getByRole('navigation', { name: '跳到文档主题' }).getByRole('link', { name: /员工手册/ }).click();
    assert.equal(new URL(page.url()).hash, '#employee');
    assert(await page.getByRole('heading', {name: '员工工作台手册'}).isVisible());
    await page.locator('.open-search').click();
    await search.fill('员工');
    await page.waitForFunction(() => document.querySelectorAll('.search-result').length > 20);
    const matches = await page.locator('.search-result').count();
    const pages = await page.locator('.search-result-group').filter({ hasText: /^页面/ }).count();
    const films = await page.locator('.search-result[href^="/hive/videos/"]:not([href="/hive/videos/"])').count();
    const features = await page.locator('.search-result[href^="/hive/capabilities/#"]').count();
    const docCount = matches - pages - films - features;
    assert(pages > 0 && films > 0 && features > 0 && docCount > 20);
    assert.equal(await page.locator('#search-status').textContent(), '找到' + pages + '个页面、' + films + '支影片、' + features + '项功能和' + docCount + '篇文档');
    await search.press('ArrowUp');
    assert(await page.locator('.search-result').last().evaluate(link => link.classList.contains('is-selected')));
    await search.fill('知识库 绑定');
    await page.waitForFunction(() => document.querySelectorAll('.search-result').length < 20);
    await page.locator('.search-result').first().waitFor();
    await search.fill('飞书文档与日历连接器');
    await page.locator('.search-result').filter({ hasText: '飞书文档与日历连接器' }).first().click();
    await page.locator('.entry:target details[open] p').waitFor();
    assert.match(await page.locator('.entry:target p').textContent(), /主日历/);
    assert(!(await page.locator('#site-search').isVisible()));
    await go('/handbooks/');
    if (width < 760) {
      await page.getByRole('navigation', { name: '选择手册' }).getByText('管理员手册').click();
      assert.equal(new URL(page.url()).hash, '#admin');
    }
    assert.equal(await page.locator('.handbook-chapters a').count(), 20);
    await go('/');
    await page.getByRole('navigation', { name: '按角色开始' }).getByRole('link', {name: /员工手册/}).click();
    await page.waitForURL('**/hive/docs/employee/overview/');
  }
  checks.push('手机与电脑从角色入口打开手册、切换文档主题、检索超过20篇、多关键词和手册章节');

  for (const id of ['examples', 'workspace-continuity']) {
    await go('/product/');
    await go('/#' + id);
    const target = page.locator('#' + id);
    assert(await target.isVisible(), '历史首页链接直接展开' + id);
    const bounds = await target.boundingBox();
    assert(bounds.y < 170 && bounds.y >= 58, '标题未被固定导航遮挡');
  }
  await checkHomeMotion(page, go);
  checks.push('首页光效、五层功能、请求路径、键盘与手动暂停、减少动态效果和车流循环');
  await checkJourneys(page, go);
  checks.push('企业试点清单与数据流向、手机工单特写、角色选片、台词检索、字幕加载和跳播');
  await checkPractice(page, origin);
  checks.push('六个案例与对应账号入口、两题样表、复制请求、工单筛选与参考成果');
  await checkVideo(page, go);
  checks.push('桌面和手机视频按需加载、进度跳转、关闭续播、章节选择和返回合集');

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  await writeFile(resolve(output, 'browser-result.json'), JSON.stringify({ result: 'passed', checks, errors, requests }, null, 2));
  console.log('浏览器检查通过');
} catch (error) {
  await writeFile(resolve(output, 'browser-result.json'), JSON.stringify({ result: 'failed', checks, errors, requests, failure: String(error) }, null, 2));
  throw error;
} finally {
  await browser.close();
}
