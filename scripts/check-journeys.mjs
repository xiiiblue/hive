import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkJourneys(page, go) {
  const initial = page.viewportSize();
  try {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await go('/');
      const hero = page.locator('.hero-actions');
      assert.equal(await hero.getByText('员工入门').getAttribute('href'), '/hive/docs/product/get-started/');
      if (width === 390) {
        const opener = page.locator('#handover [data-image-zoom]');
        await opener.click();
        await page.waitForFunction(() => document.querySelector('.lightbox-body').scrollLeft > 200);
        const frame = page.locator('.lightbox-body');
        for (const name of ['查看全图', '放大周报']) {
          await page.getByRole('button', { name }).click();
          assert.equal(await frame.evaluate(el => el.scrollLeft === 0), name === '查看全图');
        }
        await page.keyboard.press('Escape');
        assert(await opener.evaluate(el => document.activeElement === el));
      }
      await hero.getByText('了解部署条件').click();
      await page.waitForURL('**/hive/enterprise/');
      for (const id of ['model','business','files']) {
        const tab = page.locator('#topic-' + id);
        await tab.click();
        assert.equal(await tab.getAttribute('aria-selected'), 'true');
        assert.equal(await page.locator('[role=tabpanel]:visible').count(), 1);
        assert(await page.locator('#route-' + id).isVisible());
        assert.equal(await page.locator('#route-' + id + ' h3').evaluate(el => getComputedStyle(el).color), 'rgb(250, 250, 250)');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await page.locator('#route-files a').click();
      await page.waitForURL('**/hive/docs/architecture/workspace/');
      await page.goBack();
      await page.locator('#route-files').waitFor({ state:'visible', timeout:5000 });
      await page.locator('#topic-files').press('ArrowRight');
      assert(await page.locator('#route-model').isVisible());
      await page.locator('a[href="#pilot"]').click();
      await page.locator('#pilot input').first().check();
      assert.match(await page.locator('#pilot output').textContent(), /已核对1 \/ 6项/);
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export]').click()]);
      const list = await readFile(await download.path(), 'utf8');
      assert.match(list, /\[已核对\] 部署环境.*单节点/);
      assert.equal(list.match(/\[待核对\]/g).length, 5);

      await go('/architecture/');
      for (const selector of ['.flow-sources small','.core-service p']) {
        assert(await page.locator('.system-atlas ' + selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 14));
      }
      await go('/videos/');
      await page.locator('#role-picks summary').click();
      const opener = page.locator('#role-work-orders');
      await opener.click();
      const track = page.locator('dialog video track');
      assert.equal(await track.getAttribute('src'), '/hive/captions/work-orders.vtt');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement?.id === 'role-work-orders' && !history.state?.hiveFilm);
      await page.locator('[data-filter] input').fill('工单表');
      assert(await page.locator('#jump-work-orders-0').isVisible());
      await page.locator('[data-filter] input').fill('工单周报助手');
      assert.equal(await page.locator('[data-chapter-start]:visible').count(), 1);
      assert(await page.locator('#jump-work-orders-78').isVisible());

      await go('/videos/work-orders/?t=51');
      const video = page.locator('[data-player] video');
      await page.locator('#transcript summary').click();
      assert.equal(await video.getAttribute('src'), null, '阅读文字稿不会加载正片');
      await page.waitForFunction(() => document.querySelector('#transcript .lines').scrollTop > 0, null, {timeout:5000});
      const cue = page.locator('[data-transcript-start="51"] [data-cue]').first();
      const start = Number(await cue.getAttribute('data-cue'));
      await cue.click();
      await page.waitForFunction(t => {
        const player = document.querySelector('video');
        return !player.paused && player.currentTime >= t && player.currentTime < t + 4;
      }, start, {timeout: 8000});
      await video.evaluate(el => { el.pause(); el.textTracks[0].mode = 'showing'; });
      await page.waitForFunction(() => document.querySelector('video track').readyState === 2, null, {timeout: 5000});
      assert.equal(await video.evaluate(el => el.textTracks[0].cues.length), await page.locator('[data-cue]').count());
      assert.equal(await page.locator('.exercise').getAttribute('href'), '/hive/practice/');
    }
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
}
