import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkPractice(page, origin) {
  const viewport = page.viewportSize();
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const intro = await page.goto(origin + '/hive/demo/');
      assert(intro?.ok());
      assert.equal(await page.locator('#tasks article').count(), 2);
      assert.equal(await page.locator('main input, main form, main iframe').count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const first = page.locator('#self-service [data-trial]');
      const second = page.locator('#presenter [data-presenter]');
      const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      assert(a && b && a.y + a.height <= 844 && b.y + b.height <= 844, '两种入口首屏可见');
      assert(width > 840 ? Math.abs(a.y - b.y) < 2 && b.x > a.x : b.y > a.y, '电脑并排，手机依次展示');
      assert.equal(await page.locator('a[data-trial]').count(), 1);
      assert.equal(await page.locator('a[data-presenter]').count(), 1);
      assert.equal((await first.textContent()).trim(), '选择共享账号');
      assert.equal((await second.textContent()).trim(), '进入演示工作台');
      assert(await page.locator('main .scene').getByText('仅限公司内网', {exact:true}).isVisible());
      const help = page.locator('main .help');
      assert(await help.locator('ol').isHidden());
      await help.locator('summary').click();
      assert(await help.locator('ol').isVisible());
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await help.locator('summary').click();
      assert(await help.locator('ol').isHidden());
      assert.deepEqual(await page.locator('#tasks article .watch').evaluateAll(links => links.map(a => a.pathname)),
        ['/hive/videos/work-orders/', '/hive/videos/reconcile/']);
      // 截住新标签页的导航，检查跳转行为，不访问真实内网页面。
      for (const button of await page.locator('a[data-trial], a[data-presenter]').all()) {
        const href = await button.getAttribute('href');
        assert(href);
        const destination = new URL(href);
        const match = url => url.href === destination.href;
        const intercept = route => route.fulfill({ contentType:'text/html', body:'<!doctype html><title>练习测试页</title>' });
        await page.context().route(match,intercept);
        try {
          const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
          await popup.waitForLoadState('domcontentloaded');
          assert.equal(popup.url(),href);
          assert(await popup.evaluate(() => window.opener === null && !document.referrer));
          await popup.close();
          assert.equal(page.url(), intro.url());
        } finally {
          await page.context().unroute(match,intercept);
        }
      }
      await page.locator('#tasks article').last().getByText('打开练习').click();
      const compare = page.locator('[data-practice]');
      assert.equal(await compare.locator('.sheet table tbody tr').count(), 6);
      assert.equal(await compare.locator('[data-report][open]').count(), 0);
      assert.equal(await compare.locator('a[href="/hive/videos/reconcile/?t=8"]').count(), 1);
      const inputs = compare.locator('[data-download-sample], [data-download-report]');
      for (const [i, file] of ['purchase.csv', 'receipts.csv', 'reconciliation.md'].entries()) {
        const [d] = await Promise.all([page.waitForEvent('download'), inputs.nth(i).click()]);
        assert.deepEqual(await readFile(await d.path()), await readFile('public/practice/' + file));
        assert.equal(d.suggestedFilename(), ['采购单.csv','收货记录.csv','对账.md'][i]);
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
      for (const [key, file] of [['sample', 'work-orders.csv'], ['report', 'weekly-report.md']]) {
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
