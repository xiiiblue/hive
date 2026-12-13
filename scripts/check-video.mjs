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
    assert.equal(await link.getAttribute('href'), filmPath(slug));
    await link.click();
    await dialog.waitFor();
    await waitForPlayback(start);
    assert.equal(await movie.getAttribute('src'), filmFile(slug));
    assert.equal(await dialog.getAttribute('aria-label'), film.title);
    assert.equal(await details.evaluate(a => a.pathname), filmPath(slug));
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
    assert(await movie.evaluate((video, time) => video.currentTime < time + 5, start), '影片跳到所选章节');
  }

  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      requests.length = 0;
      await go('/');
      const hero = page.locator('.hero [data-watch]');
      const topics = page.locator('.premiere button[data-topic]');
      const covers = page.locator('.premiere [data-watch]:visible');
      assert.equal(await topics.count(), 3);
      assert.equal(await covers.count(), 4);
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

      const groups = ['业务场景', '核心能力', '企业管理'];
      for (const [index, category] of groups.entries()) {
        await topics.nth(index).click();
        const paths = await covers.evaluateAll(cards => cards.map(a => a.pathname));
        const expected = films.filter(film => film.category === category).map(film => filmPath(film.slug));
        assert.deepEqual([...paths].sort(), expected.sort(), '仅显示所选分类的全部影片');
        for (const [i, path] of paths.entries()) {
          const slug = path.split('/').at(-2);
          if (i !== 0 && !stories.includes(slug)) continue;
          const cover = covers.nth(i);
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
      }
      await play(hero, 'meet-hive', seconds / 2);
      await close(hero, 'button');
      // 访问手册后回到当前分组，不应跳到另一张影片页。
      await topics.nth(1).click();
      await play(covers.first(), 'knowledge');
      await lastChapter();
      await guide.click();
      await page.locator('[data-from-film="knowledge"]').click();
      await dialog.waitFor({ timeout: 5000 });
      await close(covers.first());
      assert.equal(await topics.nth(1).getAttribute('aria-pressed'), 'true');
      // 同一部影片也可从交班清单打开。检查指南往返后仍能接着核对原工单。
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
      assert.equal(await topics.nth(1).getAttribute('aria-pressed'), 'true');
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
      await go('/videos/');
      const input = page.locator('[data-filter] input');
      const matches = page.locator('[data-terms]:visible');
      await input.fill('积水 上报');
      assert.equal(await matches.count(), 1);
      assert.equal(requests.length, 0, '浏览和筛选合集时不下载影片');
      await play(matches, 'wecom-water');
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

      await input.fill('泰华 羲和');
      assert.deepEqual(await matches.evaluateAll(cards => cards.map(a => a.pathname)),
        [filmPath('city-as-usual'), filmPath('xihe')]);
      await input.fill('羲和 单灯离线');
      assert.equal(await matches.getAttribute('href'), filmPath('xihe'));
      await input.fill('xyznotfound');
      assert.equal(await matches.count(), 0);
      await input.clear();
      assert.equal(await matches.count(), films.length);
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
    }
  } finally {
    page.off('request', track);
    await page.unroute('**/*.mp4', passthrough);
    await page.setViewportSize({ width: 1440, height: 1050 });
  }
}
