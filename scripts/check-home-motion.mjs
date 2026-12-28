// 首页的动态检查要在浏览器中实际播放，静态截图无法覆盖暂停和恢复。
import assert from 'node:assert/strict';

export async function checkHomeMotion(page, go) {
  const running = async (selector, expected = true) => {
    await page.waitForFunction(([target, active]) => document.querySelector(target).hasAttribute('data-running') === active,
      [selector, expected], { timeout: 3000 });
  };
  const center = selector => page.locator(selector).evaluate(el => el.scrollIntoView({ block:'center' }));
  const toggle = selector => page.locator(selector + ' [data-motion-control]').click();
  const reduced = value => page.emulateMedia({ reducedMotion: value ? 'reduce' : 'no-preference' });
  const visibleLayer = () => page.locator('#layers input:checked').getAttribute('value');
  const rain = page.locator('[data-rain]');
  const layers = page.locator('#layers');
  await reduced(false);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height:844 });
    await go('/');
    await running('.hero');
    const beam = page.locator('.lighting path').first();
    assert.equal(await beam.evaluate(el => getComputedStyle(el).animationPlayState), 'running');
    await toggle('.hero');
    await running('.hero', false);
    assert.equal(await beam.evaluate(el => getComputedStyle(el).animationPlayState), 'paused');
    assert.equal(await rain.getAttribute('src'), null);
    await center('#layers');
    await running('#layers');
    assert.equal(await visibleLayer(), 'employee');
    // 轻扫起手不应把图层定格在半空，主动暂停时各层应立即展开。
    await layers.locator('.stack').dispatchEvent('pointerdown', { pointerType:'touch' });
    assert.equal(await layers.getAttribute('data-paused'), null);
    await toggle('#layers');
    await running('#layers', false);
    assert.equal(await layers.locator('.stratum').first().evaluate(el => getComputedStyle(el).animationName), 'none');
    await toggle('#layers');
    await running('#layers');
    // 快进进度线，实际走完一次图层切换。
    await layers.evaluate(el => {
      const timer = el.getAnimations({subtree:true}).find(a => a.animationName === 'layer-clock');
      timer.finish();
    });
    await page.waitForFunction(() => document.querySelector('#layers input:checked').value === 'admin');
    const initialHeight = (await layers.boundingBox()).height;
    for (const id of ['platform', 'access', 'connect', 'admin', 'employee']) {
      await layers.locator('[value="' + id + '"] + .name').click();
      assert.equal(await visibleLayer(), id);
      await running('#layers', false);
      assert.equal(await layers.locator('.panel:visible').count(), 1);
      const links = layers.locator('#layer-info-' + id + ' a:visible');
      assert.equal(await links.count(), id === 'platform' ? 5 : 4);
      if (id === 'platform') {
        assert.equal(await links.filter({ hasText: 'HivePulse多环境监控' }).getAttribute('href'),
          '/hive/capabilities/#功能-HivePulse多环境监控');
      }
      assert.equal((await layers.boundingBox()).height, initialHeight);
    }
    await layers.locator('input:checked').focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await visibleLayer(), 'admin', '键盘可以逐层切换');
    await center('#routes');
    await running('#routes');
    for (const id of ['knowledge', 'panel', 'business']) {
      await page.locator('label[for="route-' + id + '"]').click();
      const stage = page.locator('#steps-' + id);
      assert(await stage.isVisible());
      assert.equal(await stage.locator('li').count(), id === 'panel' ? 2 : 4);
      assert.equal(await stage.locator('use[href="#diagram-runtime"]').count(), id === 'panel' ? 0 : 1);
      assert.equal(await stage.locator('.wire i').first().evaluate(el => getComputedStyle(el).animationPlayState), 'running');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await page.keyboard.press('Control+k');
    await running('#routes', false);
    await page.keyboard.press('Escape');
    await running('#routes');
    await center('#layers');
    await running('#layers', false);
    assert.equal(await visibleLayer(), 'admin');
    await toggle('#layers');
    await running('#layers');
    await reduced(true);
    await running('#layers', false);
    assert.equal(await page.locator('[data-motion-control]:visible').count(), 0);
    await center('#telchina');
    assert.equal(await rain.getAttribute('src'), null);
    await reduced(false);
    await page.waitForFunction(() => document.querySelector('[data-rain]').currentTime > 0);
    assert.equal(await rain.evaluate(video => video.duration), 5.4);
    await rain.evaluate(video => { video.currentTime = video.duration - .25; });
    await page.waitForFunction(() => {
      const video = document.querySelector('[data-rain]');
      return !video.paused && video.currentTime > 0 && video.currentTime < 1;
    });
    await center('.hero');
    await running('#telchina', false);
    assert(await rain.evaluate(video => video.paused));
    await running('.hero', false);
    assert(await page.locator('.hero').evaluate(el => el.hasAttribute('data-paused')));
  }
  await reduced(true);
  await page.setViewportSize({ width:1440, height:1050 });
}
