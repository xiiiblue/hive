import assert from 'node:assert/strict';
import films from '../src/lib/films.json' with { type: 'json' };

const filmPath = slug => '/hive/videos/' + slug + '/';
const filmFile = slug => '/hive/films/' + slug + '.mp4';
const stories = ['city-lighting', 'wecom-water'];

export async function checkVideo(page, go) {
  const requests = [];
  const track = request => {
    if (new URL(request.url()).pathname.endsWith('.mp4')) requests.push(request.url());
  };
  // 透传真实请求并关闭本轮浏览器缓存，避免手机检查沿用桌面已播放的短片。
  const passthrough = route => route.continue();
  await page.route('**/*.mp4', passthrough);
  page.on('request', track);
  const movie = page.locator('[data-player] video');
  const dialog = page.locator('dialog[data-player]');
  const details = dialog.locator('[data-film-page]');
  const guide = dialog.locator('[data-film-guide]');
  const waitForPlayback = async (seconds = 0) => {
    await page.waitForFunction(start => {
      const video = document.querySelector('[data-player] video');
      return video && !video.paused && !video.seeking && video.currentTime > start && video.readyState >= 2;
    }, seconds, { timeout: 20000 });
    assert(await movie.evaluate(video => !video.error && video.videoWidth > 0 && video.videoHeight > 0));
  };

  async function play(link, slug, start = 0) {
    const film = films.find(item => item.slug === slug);
    const chapter = await link.getAttribute('data-chapter-start');
    assert.equal(await link.getAttribute('href'), filmPath(slug) + (chapter === null ? '' : '?t=' + chapter));
    await link.click();
    await dialog.waitFor();
    await waitForPlayback(chapter === null ? start : Number(chapter));
    if (chapter !== null) {
      assert(await movie.evaluate((v, time) => v.currentTime < time + 4, Number(chapter)));
      assert.equal(await dialog.locator('[aria-current=time]').getAttribute('data-start'), chapter);
    }
    assert.equal(await movie.getAttribute('src'), filmFile(slug));
    assert.equal(await movie.locator('track').getAttribute('src'), '/hive/captions/' + slug + '.vtt');
    assert.equal(await dialog.getAttribute('aria-label'), film.title);
    assert.equal(await details.evaluate(a => a.pathname), filmPath(slug));
    assert.equal(await details.evaluate(a => a.search), chapter === null ? '' : '?t=' + chapter);
    assert(await dialog.locator('[data-copy-film]').isVisible());
    const chapters = await dialog.locator('[data-start]').evaluateAll(buttons =>
      buttons.map(button => [Number(button.dataset.start), button.querySelector('strong').textContent]));
    assert.deepEqual(chapters, film.chapters.map(chapter => [chapter.start, chapter.title]), '播放时显示当前影片的全部章节');
    if (film.category === '关于泰华智慧') {
      assert.equal(await guide.evaluate(a => a.href), 'https://www.telchina.com.cn/gywm');
      assert.equal(await guide.getAttribute('target'), '_blank');
    } else {
      assert.equal(await guide.evaluate(a => new URL(a.href).searchParams.get('from')), slug);
    }
  }

  async function close(link, action = 'escape') {
    if (action === 'button') await dialog.locator('[data-dismiss]').click();
    else if (action === 'back') await page.goBack();
    else await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !history.state?.hiveFilm && !document.querySelector('[data-player] video').hasAttribute('src'));
    assert(await movie.evaluate(video => video.paused));
    assert(await link.evaluate(node => document.activeElement === node), '关闭视频焦点回到原入口');
  }

  async function lastChapter() {
    const chapter = page.locator('[data-player] [data-start]').last();
    const start = Number(await chapter.getAttribute('data-start'));
    assert(start > 0);
    await chapter.click();
    await waitForPlayback(start);
    assert.equal(await chapter.getAttribute('aria-current'), 'time');
    if (await dialog.isVisible()) assert.equal(await details.evaluate(a => a.search), '?t=' + start);
    assert(await movie.evaluate((video, time) => video.currentTime < time + 5, start), '影片跳到所选章节');
  }

  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      requests.length = 0;
      await go('/');
      const hero = page.locator('.hero [data-watch]');
      const covers = page.locator('.premiere [data-watch]:visible');
      assert.deepEqual(await covers.evaluateAll(links => links.map(a => a.pathname)),
        ['city-lighting', 'knowledge', 'schedules', 'usage-budget'].map(filmPath));
      for (const nav of ['.film-nav', '.mobile-shortcuts a[href$="/videos/"]', '.all-films']) {
        assert.equal(await page.locator(nav).getAttribute('href'), '/hive/videos/');
      }
      assert.equal(requests.length, 0, '进入首页时不下载影片');
      if (width === 1440) {
        await covers.first().hover();
        await page.waitForTimeout(500);
        assert.equal(requests.length, 0, '减少动态效果时不加载预览');
        await page.mouse.move(0, 0);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await covers.first().hover();
        await page.waitForFunction(() => document.querySelector('.reel video')?.currentTime > 0);
        assert(await covers.first().locator('video').evaluate(v => v.muted && v.duration <= 4.1 && !v.loop));
        assert.ok(requests.every(r => r.endsWith('/media/previews/city-lighting.mp4')));
        await page.mouse.move(0, 0);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.locator('.reel video').count(), 0);
        requests.length = 0;
      }
      await play(hero, 'meet-hive');
      await page.screenshot({ path: '.verification/player-' + width + '.png' });
      assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1));
      if (width === 390) {
        await page.setViewportSize({ width: 844, height: 390 });
        assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1));
        await page.setViewportSize({ width: 390, height: 844 });
      }
      assert(requests.length > 0);
      const seconds = await movie.evaluate(video => Math.floor(video.duration));
      assert((await hero.innerText()).includes(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')));
      await movie.evaluate(video => { video.currentTime = video.duration / 2; });
      await waitForPlayback(seconds / 2);
      await close(hero);

      async function playToEnd(cover, slug) {
        await play(cover, slug);
        assert(await movie.evaluate(video => video.currentTime < 5));
        await lastChapter();
        await movie.evaluate(video => { video.currentTime = video.duration - .18; });
        await page.waitForFunction(() => document.querySelector('[data-player] video').ended);
        const recommend = dialog.locator('[data-stories] a');
        assert.equal(await recommend.isVisible(), stories.includes(slug));
        if (stories.includes(slug)) {
          await play(recommend, 'city-as-usual');
          assert(!await recommend.isVisible());
        }
        await close(cover);
      }
      for (const [i, slug] of ['city-lighting', 'knowledge', 'schedules', 'usage-budget'].entries()) {
        await playToEnd(covers.nth(i), slug);
      }
      await play(hero, 'meet-hive', seconds / 2);
      await close(hero, 'button');
      // 从指南返回时焦点回到原来的精选片。
      await play(covers.nth(1), 'knowledge');
      await lastChapter();
      await guide.click();
      await page.locator('[data-from-film="knowledge"]').click();
      await dialog.waitFor({ timeout: 5000 });
      await close(covers.nth(1));
      // 从交班清单进入影片和指南，返回后仍能接着核对原工单。
      const handover = page.locator('#handover');
      for (const [id, road, owner] of [['LD-103', '湖滨路', '周宁'], ['LD-107', '文昌路', '林悦'], ['LD-110', '滨江路', '方凯']]) {
        const marker = handover.locator('.marker[data-ticket="' + id + '"]');
        const row = handover.locator('.tickets [data-ticket="' + id + '"]');
        await (id === 'LD-107' ? marker : row).click();
        assert.equal(await marker.getAttribute('aria-pressed'), 'true');
        assert.equal(await row.getAttribute('aria-pressed'), 'true');
        assert.equal(await handover.locator('[aria-pressed=true]').count(), 2);
        const info = await handover.locator('[data-result]:visible').innerText();
        assert(info.includes(owner) && info.includes(road) && info.includes(id));
      }
      const zoom = handover.locator('[data-image-zoom]');
      await zoom.click();
      await page.locator('#image-lightbox').waitFor();
      assert.match(await page.locator('#lightbox-image').getAttribute('src'), /02-answer-files\.png$/);
      await page.keyboard.press('Escape');
      assert(await zoom.evaluate(button => document.activeElement === button));
      const handoverFilm = handover.locator('[data-watch]');
      await play(handoverFilm, 'work-orders');
      await guide.click();
      await page.locator('[data-from-film="work-orders"]').click();
      await dialog.waitFor({ timeout: 5000 });
      await close(handoverFilm, 'button');
      assert(await handover.locator('[data-result="LD-110"]').isVisible());
      const brand = page.locator('#telchina .watch[data-watch]');
      const xihe = page.locator('#telchina .xihe[data-watch]');
      const rain = page.locator('#telchina video');
      await brand.scrollIntoViewIfNeeded();
      assert.equal(await rain.getAttribute('src'), null, '减少动态效果时保持海报');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => document.querySelector('[data-rain]').currentTime > 0);
      assert(await rain.evaluate(video => video.muted && video.loop));
      await page.getByRole('button', { name: '暂停背景动画' }).click();
      assert(await rain.evaluate(video => video.paused));
      await page.getByRole('button', { name: '继续背景动画' }).click();
      await play(brand, 'city-as-usual');
      assert(await rain.evaluate(video => video.paused));
      await close(brand);
      await play(xihe, 'xihe');
      await close(xihe);
      await page.emulateMedia({ reducedMotion: 'reduce' });

      requests.length = 0;
      await page.locator('.all-films').click();
      await page.waitForURL('**/hive/videos/');
      const picks = page.locator('.spotlight [data-pick]');
      const feature = page.locator('.spotlight [data-watch]:visible');
      const input = page.locator('[data-filter] input');
      const matches = page.locator('[data-terms]:visible');
      const moving = page.locator('.spotlight[data-running]');
      const toggle = page.locator('.spotlight [data-motion-control]');
      async function checkPick(slug) {
        assert.equal(await page.locator('.spotlight [data-pick][aria-pressed=true]').getAttribute('data-pick'), slug);
        assert.equal(await feature.getAttribute('id'), 'feature-' + slug);
        assert.equal(await feature.getAttribute('href'), filmPath(slug));
      }
      assert.deepEqual(await picks.evaluateAll(buttons => buttons.map(b => b.dataset.pick)),
        ['xihe', 'energy-board', 'work-orders', 'city-as-usual']);
      await checkPick('xihe');
      assert(!await toggle.isVisible(), '减少动态效果时只显示静态剧照');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await moving.waitFor({ timeout: 3000 });
      await toggle.click();
      assert.equal(await moving.count(), 0);
      await toggle.click();
      await moving.waitFor({ timeout: 3000 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await input.fill('核对原表');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      const start = await feature.boundingBox();
      await picks.nth(1).click();
      await checkPick('energy-board');
      assert(Math.abs((await feature.boundingBox()).y - start.y) < 1, '长片名不挤走播放键');
      await picks.nth(1).press('ArrowRight');
      await checkPick('work-orders');
      await picks.nth(1).click();
      assert.equal(requests.length, 0, '切换剧照不加载视频');
      await play(feature, 'energy-board');
      await guide.click();
      await page.locator('[data-from-film="energy-board"]').click();
      await dialog.waitFor({timeout:5000});
      await close(feature);
      await checkPick('energy-board');
      assert.equal(await input.inputValue(), '核对原表');
      assert.equal(await matches.count(), 1);
      assert(await page.locator('#jump-work-orders-51').isVisible(), '从专题的操作指南返回后保留片单内的章节搜索');
      await picks.first().click();
      await input.fill('');
      await page.mouse.move(0, 0);
      requests.length = 0;

      for (const [index, view] of ['posters', 'rows', 'posters'].entries()) {
        if (index > 0) await page.locator('[data-layout="' + view + '"]').click();
        assert.equal(await page.locator('[data-layout][aria-pressed=true]').getAttribute('data-layout'), view);
        assert.equal(await page.locator('.directory').getAttribute('data-view'), view);
      }
      const categories = page.locator('[data-category]');
      const groups = [...new Set(films.map(film => film.category))];
      for (const [index, category] of groups.entries()) {
        await categories.nth(index + 1).click();
        assert.deepEqual(await matches.evaluateAll(links => links.map(a => a.pathname)),
          films.filter(film => film.category === category).map(film => filmPath(film.slug)));
        assert.equal(new URL(page.url()).hash, '#collection-' + (index + 1));
      }
      await categories.first().click();
      assert.equal(await matches.count(), films.length);
      assert.equal(requests.length, 0, '影片分类筛选不加载视频');

      // 轻点章节可覆盖整片进度。从手册返回时恢复原分类、展开项与该章的焦点。
      await categories.nth(2).click();
      const work = page.locator('article:has(#play-work-orders)');
      const jump = page.locator('#jump-work-orders-51');
      if (width === 390) {
        assert(!await jump.isVisible());
        await work.locator('.expand').click();
      }
      await play(jump, 'work-orders');
      assert.equal(await dialog.locator('[data-copy-film]').innerText(), '复制章节链接');
      await guide.click();
      await page.locator('[data-from-film="work-orders"]').click();
      await dialog.waitFor({timeout:5000});
      assert.equal(await details.evaluate(a => a.search), '?t=51');
      await close(jump, 'button');
      assert(await jump.isVisible());
      assert.equal(new URL(page.url()).hash, '#collection-2');
      await play(page.locator('#jump-work-orders-0'), 'work-orders');
      await close(page.locator('#jump-work-orders-0'));
      await categories.first().click();

      requests.length = 0;
      await input.fill('交班 核对原表');
      assert.equal(await page.locator('[data-chapter-start]:visible').count(), 1);
      assert(await jump.isVisible());
      await input.fill('预算 80%');
      assert(await page.locator('#jump-usage-budget-86').isVisible());
      await input.fill('积水 上报');
      const water = page.locator('#jump-wecom-water-74');
      assert(await water.isVisible());
      assert.equal(await page.locator('[data-chapter-start]:visible').count(), 1);
      assert.equal(await matches.count(), 1);
      assert.equal(requests.length, 0, '搜索章节时不下载影片');
      await play(water, 'wecom-water');
      await close(water);
      await play(matches, 'wecom-water', 74);
      await lastChapter();
      await close(matches, 'back');
      assert.equal(await input.inputValue(), '积水 上报');
      assert.equal(await matches.getAttribute('href'), filmPath('wecom-water'), '返回后保留原搜索结果');

      await play(matches, 'wecom-water');
      const atGuide = await movie.evaluate(video => video.currentTime);
      await guide.click();
      await page.waitForURL(url => url.pathname === '/hive/docs/employee/05-systems-and-channels/'
        && url.searchParams.get('from') === 'wecom-water');
      const back = page.locator('[data-from-film]:visible');
      await back.waitFor();
      assert.equal(await back.getAttribute('href'), filmPath('wecom-water'));
      assert((await back.innerText()).includes('返回《在企业微信里，直接指挥蜂巢》'));
      requests.length = 0;
      await back.click();
      await page.waitForURL('**/hive/videos/', {timeout: 5000});
      await dialog.waitFor();
      await page.waitForFunction(at => {
        const v = document.querySelector('[data-player] video');
        return v.paused && v.currentTime >= at - 1 && v.currentTime < at + 5;
      }, atGuide, {timeout:5000});
      await close(matches, 'button');
      assert.equal(await input.inputValue(), '积水 上报', '从指南返回后保留原影片和搜索条件');
      await go('/docs/employee/05-systems-and-channels/?from=wecom-water');
      await back.click();
      await page.waitForURL('**' + filmPath('wecom-water'));
      assert.equal(await movie.getAttribute('src'), null, '直接分享的指南可回到对应独立页，不会自动播放');
      await page.locator('.film-meta a').click();
      await page.waitForURL('**/hive/videos/');

      await input.fill('泰华 照明');
      assert.deepEqual(await matches.evaluateAll(cards => cards.map(a => a.pathname)),
        [filmPath('city-lighting'), filmPath('city-as-usual'), filmPath('xihe')]);
      await input.fill('济南 26万');
      assert.equal(await matches.getAttribute('href'), filmPath('city-as-usual'));
      assert.deepEqual(await page.locator('.film-list article:visible [data-chapter-start]:not([hidden])')
        .evaluateAll(links => links.map(link => link.dataset.chapterStart)), ['44']);
      await input.fill('泰华 羲和');
      assert.deepEqual(await matches.evaluateAll(cards => cards.map(a => a.pathname)), [filmPath('xihe')]);
      await input.fill('羲和 单灯离线');
      assert.equal(await matches.getAttribute('href'), filmPath('xihe'));
      await input.fill('xyznotfound');
      assert.equal(await matches.count(), 0);
      await page.locator('.empty button').click();
      assert.equal(await input.inputValue(), '');
      assert.equal(await matches.count(), films.length);
      await playToEnd(page.locator('#play-wecom-water'), 'wecom-water');
      await play(matches.first(), 'meet-hive');
      await details.click();
      await page.waitForURL('**' + filmPath('meet-hive'));
      await page.locator('[data-start]').first().waitFor();
      assert.equal(await movie.getAttribute('src'), null, '独立页在点击播放前不加载影片');
      assert.equal(await page.locator('.guide').getAttribute('href'), '/hive/docs/product/get-started/?from=meet-hive');
      await lastChapter();
      const bounds = await movie.boundingBox();
      const header = await page.locator('.site-header').boundingBox();
      assert(bounds.y >= header.height - 1 && bounds.y + bounds.height <= 845, '切换章节后影片完整可见');
      await page.locator('[data-start]').first().click();
      await page.waitForFunction(() => document.querySelector('[data-player] video').currentTime < 2);
      await waitForPlayback();
      await page.locator('.film-meta a').click();
      await page.waitForURL('**/hive/videos/');

      requests.length = 0;
      await go('/videos/knowledge/?t=55');
      assert.equal(requests.length, 0, '分享章节不会提前请求视频');
      assert.equal(await page.locator('[data-start][aria-current=time]').getAttribute('data-start'), '55');
      assert.equal(await page.locator('.cue').innerText(), '从0:55开始播放');
      await page.locator('.film-stage > [data-watch]').click();
      await waitForPlayback(55);
      assert(await movie.evaluate(v => v.currentTime < 60));
    }
  } finally {
    page.off('request', track);
    await page.unroute('**/*.mp4', passthrough);
    await page.setViewportSize({ width: 1440, height: 1050 });
  }
}
