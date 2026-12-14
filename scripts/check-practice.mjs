import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkPractice(page, origin) {
  const viewport = page.viewportSize();
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const intro = await page.goto(origin + '/hive/demo/');
      assert(intro?.ok());
      const scenes = ['orders','reconcile','owner','night','repair','energy'];
      const cards = page.locator('[data-case]');
      assert.equal(await cards.count(), scenes.length);
      assert.equal(await page.locator('main input, main form, main iframe, [data-trial], [data-presenter]').count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const [a,b] = await Promise.all([cards.first().boundingBox(), cards.nth(1).boundingBox()]);
      assert(a && b && a.y + a.height <= 844);
      assert(width > 840 ? Math.abs(a.y - b.y) < 2 && b.x > a.x : b.y > a.y);
      for (const scene of scenes) {
        await page.locator('[data-case="' + scene + '"]').click();
        const tutorial = origin + '/hive/practice/' + (scene === 'orders' ? '' : scene + '/');
        await page.waitForURL(tutorial);
        assert.equal(await page.locator('a[data-trial]').count(), 1);
        const button = page.locator('a[data-trial]');
        assert.equal((await button.textContent()).trim(), '进入工作台');
        assert.equal(await page.locator('[data-report][open]').count(), 0);
        assert(await page.locator('[data-copy-prompt]').isVisible());
        await page.locator('.help summary').click();
        await page.locator('.help img').evaluate(img => img.decode());
        await page.locator('.help summary').click();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        // 锚点仅由浏览器处理。拦截实际发出的请求，避免访问内网。
        const href = await button.getAttribute('href');
        assert.equal(href, 'http://10.10.50.220/try/#' + scene);
        const destination = new URL(href);
        const match = url => url.origin === destination.origin && url.pathname === destination.pathname;
        const intercept = route => route.fulfill({ contentType:'text/html', body:'<!doctype html><title>练习测试页</title>' });
        await page.context().route(match,intercept);
        try {
          const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
          // 新窗口可能先报告空白页加载完成，等到目标地址后再核对。
          await popup.waitForURL(href, { waitUntil: 'domcontentloaded' });
          assert.equal(popup.url(),href);
          assert(await popup.evaluate(() => window.opener === null && !document.referrer));
          await popup.close();
          assert.equal(page.url(), tutorial);
        } finally {
          await page.context().unroute(match,intercept);
        }
        await page.locator('a[href="#report"]').click();
        await page.locator('[data-report][open]').waitFor();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.locator('#report a[href="/hive/demo/"]').click();
        await page.waitForURL(intro.url());
      }
      await page.locator('[data-case="reconcile"]').click();
      const compare = page.locator('[data-practice]');
      assert.equal(await compare.locator('.sheet table tbody tr').count(), 6);
      assert.equal(await compare.locator('[data-report][open]').count(), 0);
      assert.equal(await compare.locator('a[href="/hive/videos/reconcile/?t=8"]').count(), 1);
      const inputs = compare.locator('[data-download-sample], [data-download-report]');
      for (const [i, file] of ['purchase.csv', 'receipts.csv', 'reconciliation.xlsx'].entries()) {
        const [d] = await Promise.all([page.waitForEvent('download'), inputs.nth(i).click()]);
        assert.deepEqual(await readFile(await d.path()), await readFile('public/practice/' + file));
        assert.equal(d.suggestedFilename(), ['采购单.csv','收货记录.csv','采购对账.xlsx'][i]);
      }
      await compare.locator('.help summary').click();
      await compare.locator('.help button').click();
      await page.locator('#image-lightbox[open]').waitFor();
      await page.keyboard.press('Escape');
      await compare.locator('a[href="#report"]').click();
      await compare.locator('[data-report][open]').waitFor();
      assert.equal(await compare.locator('[data-report] tbody tr').count(), 3);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const response = await page.goto(origin + '/hive/practice/');
      assert(response?.ok());
      const exercise = page.locator('[data-practice]');
      const rows = exercise.locator('[data-orders] tbody tr:visible');
      assert.equal(await rows.count(), 12);
      assert.equal(await exercise.locator('a[href="/hive/videos/work-orders/?t=51"]').count(), 1);
      for (const [key, file] of [['sample', 'work-orders.csv'], ['report', 'weekly-report.htm']]) {
        const [download] = await Promise.all([
          page.waitForEvent('download'), exercise.locator('[data-download-' + key + ']').click(),
        ]);
        assert.deepEqual(await readFile(await download.path()), await readFile('public/practice/' + file));
      }

      // 临时接收复制文本，不写系统剪贴板。手机端模拟浏览器拒绝自动复制。
      const prompt = await exercise.locator('[data-practice-prompt]').textContent();
      const copied = await exercise.locator('[data-copy-prompt]').evaluate((button, mobile) => {
        let result;
        const clipboard = mobile ? undefined : { writeText: async text => { result = text; } };
        const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        const command = Object.getOwnPropertyDescriptor(document, 'execCommand');
        try {
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
          Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
          button.click();
          return result;
        } finally {
          if (original) Object.defineProperty(navigator, 'clipboard', original);
          else delete navigator.clipboard;
          if (command) Object.defineProperty(document, 'execCommand', command);
          else delete document.execCommand;
        }
      }, width === 390);
      await exercise.locator('[data-copy-status]:not(:empty)').waitFor();
      assert.equal(width === 390 ? await page.evaluate(() => getSelection().toString()) : copied, prompt);

      await exercise.locator('[data-filter="pending"]').click();
      assert.deepEqual(await rows.locator('td:first-child').allTextContents(), ['LD-103', 'LD-107', 'LD-110']);
      await exercise.locator('[data-filter="all"]').click();
      assert.equal(await rows.count(), 12);
      await exercise.locator('a[href="#report"]').click();
      await exercise.locator('[data-report][open]').waitFor();
      assert.equal(await exercise.locator('[data-report] tbody tr:visible').count(), 15);
      await page.waitForFunction(() => {
        const note = document.querySelector('#report .source-note')?.getBoundingClientRect();
        const summary = document.querySelector('[data-report] summary')?.getBoundingClientRect();
        return note && summary && note.top >= 55 && summary.bottom < innerHeight;
      });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '练习页应无横向溢出');
    }
  } finally {
    if (viewport) await page.setViewportSize(viewport);
  }
}
