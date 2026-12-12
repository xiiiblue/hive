import assert from 'node:assert/strict';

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
  const waitForPlayback = async (seconds = 0) => {
    await page.waitForFunction(start => {
      const video = document.querySelector('[data-player] video');
      return video && !video.paused && !video.seeking && video.currentTime > start && video.readyState >= 2;
    }, seconds, { timeout: 20000 });
    assert(await movie.evaluate(video => !video.error && video.videoWidth > 0 && video.videoHeight > 0));
  };

  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      requests.length = 0;
      await go('/');
      const hero = page.locator('.hero [data-watch]');
      const cover = page.locator('.premiere [data-watch]:visible');
      assert.notEqual(await hero.getAttribute('href'), await cover.getAttribute('href'));
      assert.equal(requests.length, 0, '进入首页时不下载影片');
      await hero.click();
      await dialog.waitFor();
      await waitForPlayback();
      assert(requests.length > 0);
      const seconds = await movie.evaluate(video => Math.floor(video.duration));
      assert((await hero.innerText()).includes(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')));
      await movie.evaluate(video => { video.currentTime = video.duration / 2; });
      await waitForPlayback(seconds / 2);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[data-player] video').hasAttribute('src'));
      assert(await movie.evaluate(video => video.paused));
      assert(await hero.evaluate(node => document.activeElement === node), '关闭视频焦点回到原入口');
      for (const pick of await page.locator('[data-pick]').all()) {
        await pick.click();
        assert.equal(await pick.getAttribute('href'), await cover.getAttribute('href'));
        await cover.click();
        await waitForPlayback();
        assert.equal(await movie.getAttribute('src'), await cover.getAttribute('data-source'));
        assert.equal(await dialog.locator('.film-bar a').evaluate(a => a.href), await pick.evaluate(a => a.href));
        assert(await movie.evaluate(video => video.currentTime < 5));
        const story = /\/(city-lighting|wecom-water)\/$/.test(await pick.getAttribute('href'));
        await movie.evaluate(video => { video.currentTime = video.duration - .18; });
        await page.waitForFunction(() => document.querySelector('[data-player] video').ended);
        const recommend = dialog.locator('[data-stories] a');
        assert.equal(await recommend.isVisible(), story);
        if (story) {
          await recommend.click();
          await waitForPlayback();
          assert.equal(await movie.getAttribute('src'), '/hive/films/city-as-usual.mp4');
          assert.equal(await dialog.getAttribute('aria-label'), '城市如常');
          assert(!await recommend.isVisible());
        }
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('[data-player] video').hasAttribute('src'));
      }
      await hero.click();
      await waitForPlayback(seconds / 2);
      await page.getByRole('button', { name: '关闭视频' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.querySelector('[data-player] video').hasAttribute('src'));
      const brand = page.locator('#telchina [data-watch]');
      const rain = page.locator('#telchina video');
      await brand.scrollIntoViewIfNeeded();
      assert.equal(await rain.getAttribute('src'), null, '减少动态效果时保持海报');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => document.querySelector('[data-rain]').currentTime > 0);
      assert(await rain.evaluate(video => video.muted && video.loop));
      await page.getByRole('button', {name:'暂停背景动画'}).click();
      assert(await rain.evaluate(video => video.paused));
      await page.getByRole('button', {name:'继续背景动画'}).click();
      await brand.click();
      await waitForPlayback();
      assert.equal(await movie.getAttribute('src'), '/hive/films/city-as-usual.mp4');
      assert(await rain.evaluate(video => video.paused));
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await page.emulateMedia({ reducedMotion: 'reduce' });
      requests.length = 0;
      await go('/videos/');
      const input = page.getByRole('searchbox', { name:'搜索视频' });
      await input.fill('积水 上报');
      assert.equal(await page.locator('[data-terms]:visible').count(), 1);
      await input.fill('泰华 羲和');
      assert.deepEqual(await page.locator('[data-terms]:visible').evaluateAll(cards => cards.map(a => a.getAttribute('href'))),
        ['/hive/videos/city-as-usual/', '/hive/videos/xihe/']);
      await input.fill('羲和 单灯离线');
      assert.equal(await page.locator('[data-terms]:visible').getAttribute('href'), '/hive/videos/xihe/');
      await input.fill('xyznotfound');
      assert.equal(await page.locator('[data-terms]:visible').count(), 0);
      await input.clear();
      assert.equal(await page.locator('[data-terms]:visible').count(), 15);
      await page.locator('.film-list a').first().click();
      await page.locator('[data-start]').first().waitFor();
      assert.equal(requests.length, 0, '合集和播放页在播放前不下载影片');
      const chapter = page.locator('[data-start]').last();
      const start = Number(await chapter.getAttribute('data-start'));
      await chapter.click();
      await waitForPlayback(start);
      assert.equal(await chapter.getAttribute('aria-current'), 'time');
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
